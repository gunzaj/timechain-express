import { describe, expect, it } from 'vitest';
import { classifyTx } from '../src/lib/classify';
import { bytesToHex, getInputMultisig, getLegacyRedeemHex, getTaprootSpendItems, parseScript } from '../src/lib/script';
import type { Tx, TxIn } from '../src/lib/types';

const P2WPKH_SCRIPT = '0014' + '11'.repeat(20);
const PUBKEY = '02' + '22'.repeat(32);

describe('parseScript push lengths (live audit regression)', () => {
  it('clamps a 32-bit push length with the high bit set and terminates', () => {
    // 0x4e OP_PUSHDATA4, little-endian length 0xffffff00: the old signed bit-shift
    // made the cursor move backwards and loop until out of memory.
    const ops = parseScript('4e00ffffff' + 'aa'.repeat(8));
    expect(ops).toHaveLength(1);
    expect(ops[0].op).toBe(0x4e);
    expect(ops[0].data).toBeInstanceOf(Uint8Array);
    // The declared length is billions of bytes; it must clamp to what is left.
    expect(bytesToHex(ops[0].data!)).toBe('aa'.repeat(8));
  });

  it('reads a normal OP_PUSHDATA4 payload and keeps parsing after it', () => {
    const ops = parseScript('4e04000000deadbeef51');
    expect(ops).toHaveLength(2);
    expect(bytesToHex(ops[0].data!)).toBe('deadbeef');
    expect(ops[1].op).toBe(0x51);
  });

  it('clamps oversized OP_PUSHDATA2 and OP_PUSHDATA1 lengths to the end of the script', () => {
    const ops2 = parseScript('4dffff' + 'aabbcc');
    expect(ops2).toHaveLength(1);
    expect(bytesToHex(ops2[0].data!)).toBe('aabbcc');
    const ops1 = parseScript('4cff' + 'ab');
    expect(ops1).toHaveLength(1);
    expect(bytesToHex(ops1[0].data!)).toBe('ab');
  });
});

describe('script roles are scoped to the previous output type (live audit regression)', () => {
  it('does not treat a P2PKH public key as a redeem script', () => {
    // A 33-byte pubkey whose bytes look like OP_2 OP_1 OP_CHECKMULTISIG etc.
    const fakeKey = '025251ae5251' + '33'.repeat(27);
    const txIn: TxIn = {
      txid: 'a'.repeat(64),
      vout: 0,
      sequence: 0xffffffff,
      scriptsig: '21' + fakeKey,
      prevout: {
        value: 1000,
        scriptpubkey: '76a914' + '44'.repeat(20) + '88ac',
        scriptpubkey_type: 'p2pkh',
      },
    };
    expect(getLegacyRedeemHex(txIn)).toBeNull();
    expect(getInputMultisig(txIn)).toBeNull();
  });

  it('does not parse a P2WPKH signature witness item as a taproot script', () => {
    // The witness signature starts with OP_PUSHDATA4 + a high-bit length, the
    // exact byte shape that used to loop in parseScript via getTaprootSpendItems.
    const txIn: TxIn = {
      txid: 'b'.repeat(64),
      vout: 0,
      sequence: 0xfffffffd,
      witness: ['4e00ffffff' + '00'.repeat(24), PUBKEY],
      prevout: { value: 1229, scriptpubkey: P2WPKH_SCRIPT, scriptpubkey_type: 'v0_p2wpkh' },
    };
    expect(getTaprootSpendItems(txIn)).not.toBeNull(); // the raw helper still slices witness items
    expect(getInputMultisig(txIn)).toBeNull();
  });

  it('classifies the Runes claim shape from the live sample without hanging or phantom badges', () => {
    const sig = '30440220' + '4e00ffffff' + '00'.repeat(36);
    const tx: Tx = {
      txid: '6e6dfad80c1bbfa141f2224b36f5c1f17bbc342b02c696a4418ece6a6a146f36',
      version: 2,
      locktime: 0,
      size: 206,
      weight: 500,
      fee: 22,
      vin: [
        {
          txid: 'c'.repeat(64),
          vout: 0,
          sequence: 4294967293,
          witness: [sig, PUBKEY],
          prevout: {
            value: 1229,
            scriptpubkey: P2WPKH_SCRIPT,
            scriptpubkey_type: 'v0_p2wpkh',
            scriptpubkey_address: 'bc1qxxyzf8g335qhjhcm2tare4hye7he83zpae6wya',
          },
        },
      ],
      vout: [
        {
          value: 1207,
          scriptpubkey: P2WPKH_SCRIPT,
          scriptpubkey_type: 'v0_p2wpkh',
          scriptpubkey_address: 'bc1qxxyzf8g335qhjhcm2tare4hye7he83zpae6wya',
        },
        { value: 0, scriptpubkey: '6a5d0414011400', scriptpubkey_type: 'op_return' },
      ],
      status: { confirmed: true, block_height: 980767, block_time: 1797664600 },
    };
    const started = Date.now();
    const c = classifyTx(tx, { units: 'btc', price: 90000, now: 1797664600_000 });
    expect(Date.now() - started).toBeLessThan(1000);
    expect(c.kind).toBe('runes');
    expect(c.badges).not.toContain('multisig');
    expect(c.badges).not.toContain('timelock');
  });
});
