// Independent re-check of each parcel's type and badges from raw fields only
// (spec sections 7A, 13 M3 and 14 criterion 9).
//
// This file deliberately does NOT import the classifier or its script helpers:
// it reads the raw Esplora-shaped transaction fields and applies the written
// rules again, then compares with classifyTx() on every bundled real fixture.
//
// Usage:
//   npm run audit
//   npm run audit -- --file path/to/extra-txs.json   (array or {txs: {...}})
//   npm run audit -- --live 20 [--per-block 100]     (sample live mempool.space trucks)
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { classifyTx } from '../src/lib/classify';
import type { Tx, TxIn, TxOut } from '../src/lib/types';

// --- tiny raw-field helpers (independent of src/lib/script.ts) -------------

function hexBytes(hex: string): number[] {
  const out: number[] = [];
  const h = (hex ?? '').toLowerCase();
  for (let i = 0; i + 1 < h.length; i += 2) out.push(parseInt(h.slice(i, i + 2), 16));
  return out;
}

function hexOf(bytes: number[]): string {
  return bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
}

interface Op {
  op: number;
  push?: boolean;
  data?: number[];
}

function ops(hex: string): Op[] {
  const b = hexBytes(hex);
  const out: Op[] = [];
  let i = 0;
  while (i < b.length) {
    const op = b[i++];
    if (op === 0) out.push({ op, push: true, data: [] });
    else if (op >= 1 && op <= 75) {
      out.push({ op, push: true, data: b.slice(i, i + op) });
      i += op;
    } else if (op === 0x4c) {
      const len = b[i++] ?? 0;
      out.push({ op, push: true, data: b.slice(i, i + len) });
      i += len;
    } else if (op === 0x4d) {
      const len = (b[i] ?? 0) | ((b[i + 1] ?? 0) << 8);
      i += 2;
      out.push({ op, push: true, data: b.slice(i, i + len) });
      i += len;
    } else if (op === 0x4e) {
      const len = (b[i] ?? 0) | ((b[i + 1] ?? 0) << 8) | ((b[i + 2] ?? 0) << 16);
      i += 3;
      out.push({ op, push: true, data: b.slice(i, i + len) });
      i += len;
    } else out.push({ op });
  }
  return out;
}

function utf8(bytes: number[]): string {
  try {
    return new TextDecoder('utf-8', { fatal: false }).decode(new Uint8Array(bytes));
  } catch {
    return '';
  }
}

function isText(bytes: number[]): boolean {
  if (bytes.length === 0) return false;
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(bytes));
  } catch {
    return false;
  }
  for (const b of bytes) {
    if (b < 32 && b !== 9 && b !== 10 && b !== 13) return false;
  }
  return true;
}

function outHex(o: TxOut | null | undefined): string {
  return (o?.scriptpubkey ?? '').toLowerCase();
}

function outType(o: TxOut | null | undefined): string {
  if (!o) return 'unknown';
  const t = (o.scriptpubkey_type ?? '').toLowerCase();
  if (t) return t;
  const h = outHex(o);
  if (h.startsWith('6a')) return 'op_return';
  if (h.startsWith('0020') && h.length === 68) return 'v0_p2wsh';
  if (h.startsWith('5120') && h.length === 68) return 'v1_p2tr';
  return 'unknown';
}

function isOpReturn(o: TxOut): boolean {
  return outType(o) === 'op_return' || outHex(o).startsWith('6a');
}

function isRunestone(o: TxOut): boolean {
  return outHex(o).startsWith('6a5d');
}

function spendableOutputs(tx: Tx): Array<{ index: number; value: number; address: string | null; out: TxOut }> {
  const list: Array<{ index: number; value: number; address: string | null; out: TxOut }> = [];
  tx.vout.forEach((o, index) => {
    if (isOpReturn(o)) return;
    list.push({ index, value: o.value ?? 0, address: o.scriptpubkey_address ?? null, out: o });
  });
  return list;
}

function inputAddrs(tx: Tx): Set<string> {
  const s = new Set<string>();
  for (const v of tx.vin) {
    const a = v.prevout?.scriptpubkey_address;
    if (a) s.add(a);
  }
  return s;
}

function isCoinbase(tx: Tx): boolean {
  const v = tx.vin[0];
  if (!v) return false;
  return (
    !!v.is_coinbase ||
    (((v.txid ?? '').replace(/0/g, '') === '') && v.vout === 0xffffffff) ||
    (v.txid ?? '').startsWith('0'.repeat(64))
  );
}

function pushData(hex: string): number[] {
  const out: number[] = [];
  for (const op of ops(hex)) {
    if (op.push && op.data) out.push(...op.data);
  }
  return out;
}

function ordEnvelope(tx: Tx): { contentType: string | null; body: number[] } | null {
  for (const v of tx.vin) {
    const w = [...(v.witness ?? [])];
    if (w.length < 2) continue;
    if ((w[w.length - 1] ?? '').toLowerCase().startsWith('50')) w.pop();
    if (w.length < 2) continue;
    const scriptHex = w[w.length - 2] ?? '';
    if (!scriptHex.toLowerCase().includes('0063036f7264')) continue;
    const list = ops(scriptHex);
    for (let i = 0; i + 2 < list.length; i++) {
      const a = list[i];
      const b = list[i + 1];
      const c = list[i + 2];
      if (a.op === 0 && b.op === 0x63 && c.push && utf8(c.data ?? []) === 'ord') {
        let j = i + 3;
        let contentType: string | null = null;
        const body: number[] = [];
        let inBody = false;
        while (j < list.length && list[j].op !== 0x68) {
          const op = list[j];
          if (inBody) {
            if (op.push && op.data) body.push(...op.data);
            j += 1;
            continue;
          }
          if (op.op === 0 || (op.push && (!op.data || op.data.length === 0))) {
            inBody = true;
            j += 1;
            continue;
          }
          let tag: number | null = null;
          if (op.push && op.data && op.data.length >= 1 && op.data.length <= 4) tag = op.data[0] ?? 0;
          else if (op.op >= 0x51 && op.op <= 0x60) tag = op.op - 0x50;
          if (tag == null) {
            j += 1;
            continue;
          }
          const valOp = list[j + 1];
          if (!valOp) break;
          const valBytes: number[] = valOp.push && valOp.data ? valOp.data : [];
          if (tag === 1) contentType = utf8(valBytes);
          j += 2;
        }
        return { contentType: contentType || null, body };
      }
    }
  }
  return null;
}

function hasRunestone(tx: Tx): boolean {
  return tx.vout.some((o) => outHex(o).startsWith('6a5d'));
}

function isBrc20(tx: Tx, env: { body: number[] } | null): boolean {
  if (!env) return false;
  const text = utf8(env.body).trim();
  try {
    const j = JSON.parse(text) as { p?: string };
    return typeof j.p === 'string' && j.p.toLowerCase() === 'brc-20';
  } catch {
    return false;
  }
}

function bareMultisigCount(tx: Tx): number {
  return tx.vout.filter((o) => outType(o) === 'multisig').length;
}

function tupleToTx(tx: Tx): TxIn[] {
  return tx.vin;
}

function witnessScriptHex(txIn: TxIn): string | null {
  const t = outType(txIn.prevout);
  if (txIn.witness && txIn.witness.length > 0 && t === 'v0_p2wsh') {
    return txIn.witness[txIn.witness.length - 1] || null;
  }
  if (txIn.inner_witnessscript_asm) return scriptFromAsm(txIn.inner_witnessscript_asm);
  return null;
}

function scriptFromAsm(asm: string): string {
  const parts: number[] = [];
  const tokens = asm.trim().split(/\s+/).filter(Boolean);
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t === 'OP_0') parts.push(0);
    else if (t === 'OP_1NEGATE') parts.push(0x4f);
    else if (/^OP_PUSHNUM_\d+$/.test(t)) parts.push(0x50 + Number(t.slice('OP_PUSHNUM_'.length)));
    else if (/^OP_PUSHBYTES_\d+$/.test(t)) {
      const len = Number(t.slice('OP_PUSHBYTES_'.length));
      parts.push(len);
      parts.push(...hexBytes(tokens[i + 1] ?? ''));
      i += 1;
    } else if (t === 'OP_RETURN') parts.push(0x6a);
    else if (t === 'OP_IF') parts.push(0x63);
    else if (t === 'OP_NOTIF') parts.push(0x64);
    else if (t === 'OP_ELSE') parts.push(0x67);
    else if (t === 'OP_ENDIF') parts.push(0x68);
    else if (t === 'OP_DROP') parts.push(0x75);
    else if (t === 'OP_IFDUP') parts.push(0x73);
    else if (t === 'OP_EQUAL') parts.push(0x87);
    else if (t === 'OP_EQUALVERIFY') parts.push(0x88);
    else if (t === 'OP_HASH160') parts.push(0xa9);
    else if (t === 'OP_SHA256') parts.push(0xa8);
    else if (t === 'OP_HASH256') parts.push(0xaa);
    else if (t === 'OP_CHECKSIG') parts.push(0xac);
    else if (t === 'OP_CHECKSIGVERIFY') parts.push(0xad);
    else if (t === 'OP_CHECKMULTISIG') parts.push(0xae);
    else if (t === 'OP_CHECKLOCKTIMEVERIFY' || t === 'OP_CLTV') parts.push(0xb1);
    else if (t === 'OP_CHECKSEQUENCEVERIFY' || t === 'OP_CSV') parts.push(0xb2);
    else if (t === 'OP_CHECKSIGADD') parts.push(0xba);
    else if (t === 'OP_NUMEQUAL') parts.push(0x9c);
  }
  return hexOf(parts);
}

function legacyRedeemHex(txIn: TxIn): string | null {
  if (txIn.inner_redeemscript_asm) return scriptFromAsm(txIn.inner_redeemscript_asm);
  const t = outType(txIn.prevout);
  if (t !== 'p2sh' && t !== 'unknown') return null;
  if (txIn.scriptsig) {
    const list = ops(txIn.scriptsig);
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i].push && list[i].data && list[i].data!.length > 20) return hexOf(list[i].data!);
    }
  }
  return null;
}

function isTaprootOut(o: TxOut | null | undefined): boolean {
  return outType(o) === 'v1_p2tr' || outHex(o).startsWith('5120');
}

function executedScriptHex(txIn: TxIn): string | null {
  if (isTaprootOut(txIn.prevout)) {
    const w = [...(txIn.witness ?? [])];
    if (w.length >= 2) {
      if ((w[w.length - 1] ?? '').toLowerCase().startsWith('50')) w.pop();
      if (w.length >= 2) return w[w.length - 2] || null;
    }
    return null;
  }
  if (outType(txIn.prevout) === 'v0_p2wsh' && txIn.witness && txIn.witness.length > 0) {
    return txIn.witness[txIn.witness.length - 1] || null;
  }
  if (txIn.scriptsig && (outType(txIn.prevout) === 'p2sh' || outType(txIn.prevout) === 'unknown')) {
    return legacyRedeemHex(txIn);
  }
  return null;
}

function allSpendScripts(txIn: TxIn): string[] {
  const list: string[] = [];
  const w = witnessScriptHex(txIn);
  if (w) list.push(w);
  const ex = executedScriptHex(txIn);
  if (ex && ex !== w) list.push(ex);
  if (txIn.inner_redeemscript_asm || outType(txIn.prevout) === 'p2sh') {
    const leg = legacyRedeemHex(txIn);
    if (leg && !list.includes(leg)) list.push(leg);
  }
  return list;
}

function multisigFromScript(scriptHex: string): { m: number; n: number } | null {
  const list = ops(scriptHex);
  const cms = list.findIndex((o) => o.op === 0xae || o.op === 0xaf);
  if (cms < 0) return null;
  // Standard: OP_m <keys...> OP_n OP_CHECKMULTISIG. Find first OP_m and the OP_n right before cms.
  let m: number | null = null;
  for (let i = 0; i < cms; i++) {
    const op = list[i].op;
    if (op >= 0x51 && op <= 0x60) {
      m = op - 0x50;
      break;
    }
  }
  const prev = list[cms - 1]?.op ?? 0;
  const n = prev >= 0x51 && prev <= 0x60 ? prev - 0x50 : 0;
  if (m == null || n < 1) return null;
  return { m, n };
}

function inputMultisig(txIn: TxIn): { m: number; n: number } | null {
  for (const s of allSpendScripts(txIn)) {
    const info = multisigFromScript(s);
    if (info && info.n >= 2) return info;
  }
  const asm = [txIn.inner_witnessscript_asm, txIn.inner_redeemscript_asm].join(' ');
  if (asm.includes('OP_CHECKMULTISIG') && outType(txIn.prevout) === 'p2sh') {
    const m = /OP_PUSHNUM_(\d+)/.exec(asm);
    if (m) return { m: Number(m[1]), n: Number(m[1]) + 1 };
  }
  return null;
}

function is2of2P2WSH(txIn: TxIn): boolean {
  if (outType(txIn.prevout) !== 'v0_p2wsh' && !outHex(txIn.prevout).startsWith('0020')) return false;
  const info = inputMultisig(txIn);
  return !!info && info.m === 2 && info.n === 2;
}

function lightningSweepShape(txIn: TxIn): boolean {
  const prevHex = outHex(txIn.prevout);
  if (prevHex.startsWith('51024e73') || outType(txIn.prevout) === 'anchor') return false;
  const asm = [txIn.inner_witnessscript_asm, txIn.inner_redeemscript_asm].join(' ');
  const scriptHex = executedScriptHex(txIn);
  const list = scriptHex ? ops(scriptHex) : [];
  const set = new Set(list.map((o) => o.op));
  const hasCsv = set.has(0xb2) || /OP_CSV|OP_CHECKSEQUENCEVERIFY/.test(asm);
  const hasCltv = set.has(0xb1) || /OP_CLTV|OP_CHECKLOCKTIMEVERIFY/.test(asm);
  const hasDrop = set.has(0x75) || asm.includes('OP_DROP');
  const hasHash = set.has(0xa9) || set.has(0xa8) || set.has(0xaa) || /OP_HASH160|OP_SHA256|OP_HASH256/.test(asm);
  const hasEqual = set.has(0x87) || set.has(0x88) || /OP_EQUAL/.test(asm);
  const keyCount = list.filter((o) => o.push && o.data && (o.data.length === 32 || o.data.length === 33)).length;
  if (scriptHex && list.length > 0) {
    const elseIdx = list.findIndex((o) => o.op === 0x67);
    const endifIdx = list.findIndex((o) => o.op === 0x68);
    if (
      list[0].op === 0x63 &&
      elseIdx > 0 &&
      endifIdx > elseIdx &&
      list[list.length - 1].op === 0xac &&
      list.slice(elseIdx, endifIdx).some((o) => o.op === 0xb2) &&
      hasDrop
    ) {
      return true;
    }
    const n = list.length;
    if (
      n >= 4 &&
      list[n - 1].op === 0xb2 &&
      (list[n - 2].op === 0x51 || list[n - 2].op === 0x01) &&
      list[n - 3].op === 0xad
    ) {
      return true;
    }
  }
  if (set.has(0xac) && set.has(0x73) && set.has(0x64) && hasCsv && set.has(0x68)) return true;
  if (hasHash && hasEqual && (hasCsv || hasCltv) && keyCount >= 3) return true;
  if (!scriptHex && asm) {
    const keyMatches = asm.match(/OP_PUSHBYTES_(32|33)/g) ?? [];
    if (asm.includes('OP_CHECKSIGVERIFY') && asm.includes('OP_CSV')) return true;
    if (asm.includes('OP_IFDUP') && asm.includes('OP_NOTIF') && asm.includes('OP_CSV')) return true;
    if (
      asm.includes('OP_HASH160') &&
      asm.includes('OP_EQUAL') &&
      keyMatches.length >= 3 &&
      asm.includes('OP_CSV')
    ) {
      return true;
    }
  }
  return false;
}

function hasAnchorSpend(tx: Tx): boolean {
  return tx.vin.some((v) => {
    const h = outHex(v.prevout);
    return h === '51024e73' || h.startsWith('51024e73') || outType(v.prevout) === 'anchor';
  });
}

function hasNoteBadge(tx: Tx, kind: string): boolean {
  if (isCoinbase(tx) || kind === 'note') return false;
  for (const o of tx.vout) {
    if (!isOpReturn(o) || isRunestone(o)) continue;
    const b = pushData(outHex(o));
    if (b.length > 0 && b.length <= 200 && isText(b)) return true;
  }
  return false;
}

function isReplaceable(tx: Tx): boolean {
  if (tx.status?.confirmed) return false;
  return tx.vin.some((v) => (v.sequence ?? 0xffffffff) < 0xfffffffe);
}

function hasTimelock(tx: Tx): boolean {
  if (tx.version === undefined) tx.version = 1;
  const version = tx.version ?? 1;
  const obscured =
    Math.floor((tx.locktime ?? 0) / 0x1000000) === 0x20 &&
    tx.vin.some((v) => Math.floor((v.sequence ?? 0) / 0x1000000) === 0x80);
  if (obscured) return false;
  for (const v of tx.vin) {
    const seq = v.sequence ?? 0xffffffff;
    if (version >= 2 && seq > 0 && seq < 0x80000000 && (seq & 0xffff) > 0) return true;
  }
  for (const v of tx.vin) {
    const scripts = allSpendScripts(v);
    for (const s of scripts) {
      const list = ops(s);
      const hasCsv = list.some((o) => o.op === 0xb2);
      const hasCltv = list.some((o) => o.op === 0xb1);
      const seq = v.sequence ?? 0xffffffff;
      if (hasCsv && version >= 2 && seq > 0 && seq < 0x80000000) return true;
      if (hasCltv && tx.locktime > 0) return true;
    }
    // Fallback for fixtures that only carry the asm form, never when a real
    // script was available (a branch may contain CSV/CLTV without being used).
    if (scripts.length === 0) {
      const asm = [v.inner_witnessscript_asm, v.inner_redeemscript_asm].join(' ');
      const seq = v.sequence ?? 0xffffffff;
      if (/OP_(CSV|CHECKSEQUENCEVERIFY)/.test(asm) && version >= 2 && seq > 0 && seq < 0x80000000) return true;
      if (/OP_(CLTV|CHECKLOCKTIMEVERIFY)/.test(asm) && tx.locktime > 0) return true;
    }
  }
  if (tx.locktime >= 500000000) {
    const ref = tx.status?.block_time ?? Math.floor(Date.now() / 1000);
    if (tx.locktime < ref && ref - tx.locktime >= 86400) return true;
  }
  return false;
}

function isRbfReplaceable(tx: Tx): boolean {
  return isReplaceable(tx);
}

/** Independent type + badge classifier straight from the written rules. */
function independentAudit(tx: Tx): { kind: string; badges: string[] } {
  const spend = spendableOutputs(tx);
  const inAddrs = inputAddrs(tx);
  const env = ordEnvelope(tx);
  const addrsOfOuts = spend.map((o) => o.address);
  const distinct = new Map<number, Set<string>>();
  for (const o of spend) {
    if (!o.address) continue;
    const set = distinct.get(o.value) ?? new Set<string>();
    set.add(o.address);
    distinct.set(o.value, set);
  }
  let coinjoinGroup = 0;
  for (const set of distinct.values()) if (set.size >= 3) coinjoinGroup = Math.max(coinjoinGroup, set.size);
  const dust = spend.filter((o) => o.value <= 1000);
  const back = spend.filter((o) => o.address && inAddrs.has(o.address)).length;
  const selfTransfer = inAddrs.size > 0 && spend.length > 0 && spend.every((o) => !!o.address && inAddrs.has(o.address));

  let kind = 'unknown';
  if (isCoinbase(tx)) kind = 'coinbase';
  else if (
    tx.vin.some((v) => {
      if (!is2of2P2WSH(v)) return false;
      const seq = v.sequence ?? 0xffffffff;
      return Math.floor((tx.locktime ?? 0) / 0x1000000) === 0x20 && Math.floor(seq / 0x1000000) === 0x80;
    })
  )
    kind = 'ln-force-close';
  else if (tx.vin.some((v) => lightningSweepShape(v))) kind = 'ln-sweep';
  else if (hasRunestone(tx)) kind = 'runes';
  else if (isBrc20(tx, env)) kind = 'brc20';
  else if (env) kind = 'inscription';
  else if (bareMultisigCount(tx) >= 1) kind = 'data-multisig';
  else if (hasAnchorSpend(tx)) kind = 'anchor-bump';
  else if (tx.vin.length >= 3 && coinjoinGroup >= 3) kind = 'coinjoin';
  else if (dust.length >= 5) kind = 'dust-spray';
  else if (spend.length >= 5 && back / spend.length >= 0.6) kind = 'split';
  else if (spend.length >= 10) kind = 'batch';
  else if (tx.vin.length >= 5 && tx.vout.length <= 2) kind = 'consolidation';
  else if (
    tx.vin.length === 1 &&
    is2of2P2WSH(tx.vin[0]) &&
    (tx.locktime ?? 0) === 0 &&
    (tx.vin[0].sequence ?? 0xffffffff) === 0xffffffff &&
    tx.vout.length <= 2
  )
    kind = 'ln-coop';
  else if (selfTransfer) kind = 'self-transfer';
  else if (spend.length === 0 && tx.vout.length > 0 && tx.vout.some(isOpReturn)) kind = 'note';
  else {
    // Change guess (rules 1-3; token, coinjoin and coinbase skip guessing).
    const skipChange = ['coinbase', 'coinjoin', 'runes', 'brc20', 'inscription', 'data-multisig'].includes(kind);
    let changeIndex: number | null = null;
    if (!skipChange) {
      const missing = tx.vin.some((v) => !v.is_coinbase && (!v.prevout || !v.prevout.scriptpubkey));
      if (missing) {
        changeIndex = null;
      } else {
        // High: an output pays an input address and not all do.
        const high = spend.filter((o) => o.address && inAddrs.has(o.address));
        if (high.length > 0 && high.length < spend.length) changeIndex = high[0].index;
        if (changeIndex == null) {
          // Medium: exactly 2 outputs, exactly one same script type as majority inputs.
          if (spend.length === 2) {
            const types = new Map<string, number>();
            for (const v of tx.vin) {
              const t = outType(v.prevout);
              types.set(t, (types.get(t) ?? 0) + 1);
            }
            const majority = [...types.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
            if (majority) {
              const same = spend.filter((o) => outType(o.out) === majority);
              if (same.length === 1) changeIndex = same[0].index;
            }
            // Low: exactly one round multiple of 100,000 sats; the other is change.
            if (changeIndex == null) {
              const round = spend.filter((o) => o.value > 0 && o.value % 100000 === 0);
              const nonRound = spend.filter((o) => !(o.value > 0 && o.value % 100000 === 0));
              if (round.length === 1 && nonRound.length === 1) changeIndex = nonRound[0].index;
            }
          }
        }
      }
    }
    const nonChange = spend.filter((o) => o.index !== changeIndex);
    const sent = nonChange.reduce((s, o) => s + o.value, 0);
    if (!spend.some((o) => o.address && inAddrs.has(o.address) && false)) {
      if (nonChange.length >= 1 && sent > 0 && sent < 10000 && spend.length <= 9) kind = 'tiny';
      else if (spend.length === 1) kind = 'single';
      else if (spend.length >= 2 && spend.length <= 9 && nonChange.length >= 1) kind = 'payment';
      else kind = 'unknown';
    }
  }

  const badges: string[] = [];
  if (hasNoteBadge(tx, kind)) badges.push('note');
  if (tx.vin.some((v) => inputMultisig(v))) badges.push('multisig');
  if (kind !== 'coinbase' && hasTimelock(tx)) badges.push('timelock');
  if (isRbfReplaceable(tx)) badges.push('rbf');

  const tokenKinds = ['runes', 'brc20', 'inscription', 'data-multisig'];
  const feeOverAllowedGroup = ['pay', 'ln'].includes(
    kind === 'batch' || kind === 'consolidation' || kind === 'split' || kind === 'self-transfer' || kind === 'tiny' || kind === 'single' || kind === 'payment'
      ? 'pay'
      : kind === 'ln-force-close' || kind === 'ln-sweep' || kind === 'ln-coop'
        ? 'ln'
        : 'other',
  );
  if (!tokenKinds.includes(kind) && kind !== 'dust-spray') {
    // amount sent: when change is known, exclude it; coinjoin uses group amount.
    let amount = 0;
    if (kind === 'coinjoin') {
      // the repeated equal output value
      const counts = new Map<number, number>();
      for (const o of spend) counts.set(o.value, (counts.get(o.value) ?? 0) + 1);
      amount = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
    } else {
      let changeIndex: number | null = null;
      // recompute guessed change using the same simple high/medium/low logic
      if (!['coinbase', 'note', 'unknown'].includes(kind)) {
        const missing = tx.vin.some((v) => !v.is_coinbase && (!v.prevout || !v.prevout.scriptpubkey));
        if (!missing) {
          const high = spend.filter((o) => o.address && inAddrs.has(o.address));
          if (high.length > 0 && high.length < spend.length) changeIndex = high[0].index;
          if (changeIndex == null && spend.length === 2) {
            const types = new Map<string, number>();
            for (const v of tx.vin) types.set(outType(v.prevout), (types.get(outType(v.prevout)) ?? 0) + 1);
            const majority = [...types.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
            if (majority) {
              const same = spend.filter((o) => outType(o.out) === majority);
              if (same.length === 1) changeIndex = same[0].index;
            }
            if (changeIndex == null) {
              const round = spend.filter((o) => o.value > 0 && o.value % 100000 === 0);
              const nonRound = spend.filter((o) => !(o.value > 0 && o.value % 100000 === 0));
              if (round.length === 1 && nonRound.length === 1) changeIndex = nonRound[0].index;
            }
          }
        }
      }
      const nonChange = spend.filter((o) => o.index !== changeIndex);
      amount = nonChange.reduce((s, o) => s + o.value, 0);
      if (['ln-force-close', 'ln-coop', 'ln-sweep', 'data-multisig', 'anchor-bump', 'split', 'consolidation', 'batch', 'self-transfer'].includes(kind)) {
        amount = nonChange.reduce((s, o) => s + o.value, 0);
      }
    }
    if (feeOverAllowedGroup && (tx.fee ?? 0) > amount) badges.push('fee-over');
    const totalSpendable = spend.reduce((s, o) => s + o.value, 0);
    if (feeOverAllowedGroup && totalSpendable >= 100_00000000) badges.push('big');
  }
  if (kind === 'dust-spray') {
    const totalSpendable = spend.reduce((s, o) => s + o.value, 0);
    if (totalSpendable >= 100_00000000) badges.push('big');
  }
  if (['pay', 'ln'].includes(kindGroup(kind)) && spend.reduce((s, o) => s + o.value, 0) >= 100_00000000) {
    if (!badges.includes('big')) badges.push('big');
  }
  return { kind, badges };
}

function kindGroup(kind: string): string {
  if (['ln-force-close', 'ln-sweep', 'ln-coop'].includes(kind)) return 'ln';
  if (['split', 'batch', 'consolidation', 'self-transfer', 'tiny', 'single', 'payment'].includes(kind)) return 'pay';
  return 'other';
}

// --- audit runner ----------------------------------------------------------

interface FixturesShape {
  txs: Record<string, Tx>;
}

function loadTxFile(path: string): Tx[] {
  const raw = JSON.parse(readFileSync(path, 'utf8')) as unknown;
  if (Array.isArray(raw)) return raw as Tx[];
  if (raw && typeof raw === 'object' && 'txs' in raw) {
    const txs = (raw as FixturesShape).txs;
    return Array.isArray(txs) ? (txs as unknown as Tx[]) : Object.values(txs);
  }
  throw new Error(`No transactions found in ${path}`);
}

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return (await res.json()) as T;
}

/** Fetch recent real transactions from the newest `blocks` trucks on mempool.space. */
async function loadLiveSample(blocks: number, perBlock: number): Promise<{ label: string; txs: Tx[] }> {
  const base = 'https://mempool.space/api';
  const want = Math.max(1, blocks);
  // /v1/blocks returns up to 15 trucks; page further back with /v1/blocks/:height for a 20-truck sample.
  const byHeight = new Map<number, { id: string; height: number; tx_count: number }>();
  let page = await fetchJson<Array<{ id: string; height: number; tx_count: number }>>(`${base}/v1/blocks`);
  while (page.length > 0 && byHeight.size < want) {
    for (const b of page) byHeight.set(b.height, b);
    if (byHeight.size >= want) break;
    const oldest = Math.min(...page.map((b) => b.height));
    if (oldest <= 0) break;
    await new Promise((r) => setTimeout(r, 120));
    page = await fetchJson<Array<{ id: string; height: number; tx_count: number }>>(`${base}/v1/blocks/${oldest - 1}`);
  }
  const sample = [...byHeight.values()].sort((a, b) => b.height - a.height).slice(0, want);
  const txs: Tx[] = [];
  for (const block of sample) {
    let start = 0;
    while (start < perBlock && start < block.tx_count) {
      const page = await fetchJson<Tx[]>(`${base}/block/${block.id}/txs/${start}`);
      if (!Array.isArray(page) || page.length === 0) break;
      txs.push(...page.slice(0, Math.max(0, perBlock - start)));
      start += page.length;
      if (page.length < 25) break;
      await new Promise((r) => setTimeout(r, 120));
    }
    console.log(`  fetched truck #${block.height}: ${Math.min(perBlock, block.tx_count)} of ${block.tx_count} parcels`);
  }
  return { label: `live sample (${sample.length} trucks, up to ${perBlock} parcels each)`, txs };
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const fileIdx = args.indexOf('--file');
  const liveIdx = args.indexOf('--live');
  const perBlockIdx = args.indexOf('--per-block');
  const perBlock = perBlockIdx >= 0 && args[perBlockIdx + 1] ? Number(args[perBlockIdx + 1]) : 100;
  const sources: Array<{ label: string; txs: Tx[] }> = [];

  const base = loadTxFile(resolve(import.meta.dirname, '../src/lib/fixtures.json'));
  sources.push({ label: 'bundled fixtures', txs: base });
  if (fileIdx >= 0 && args[fileIdx + 1]) {
    const p = resolve(process.cwd(), args[fileIdx + 1]);
    sources.push({ label: p, txs: loadTxFile(p) });
  }
  if (liveIdx >= 0 && args[liveIdx + 1]) {
    const n = Number(args[liveIdx + 1]);
    if (!Number.isFinite(n) || n <= 0) throw new Error('--live needs a positive number of trucks');
    console.log(`Fetching live sample: ${n} truck(s), up to ${perBlock} parcels each...`);
    sources.push(await loadLiveSample(n, Number.isFinite(perBlock) && perBlock > 0 ? perBlock : 100));
  }

  let total = 0;
  let typeAgree = 0;
  let badgeAgree = 0;
  let failures = 0;

  for (const src of sources) {
    console.log(`\nAuditing ${src.label}: ${src.txs.length} parcels`);
    for (const tx of src.txs) {
      total += 1;
      const c = classifyTx(tx, { units: 'btc', price: 90000 });
      const ind = independentAudit(tx);
      const actual = c.kind;
      const expected = ind.kind;
      if (actual === expected) {
        typeAgree += 1;
      } else {
        failures += 1;
        console.error(`  TYPE  ${tx.txid}  classifier=${actual}  independent=${expected}`);
      }
      // cpfp needs the truck's fee list, which a standalone tx does not carry.
      const aBadges = c.badges.filter((b) => b !== 'cpfp').slice().sort();
      const iBadges = ind.badges.slice().sort();
      if (aBadges.join(',') === iBadges.join(',')) {
        badgeAgree += 1;
      } else {
        failures += 1;
        console.error(`  BADGE ${tx.txid}  classifier=[${aBadges.join(',')}]  independent=[${iBadges.join(',')}]`);
      }
    }
  }

  console.log(`\nTotal parcels: ${total}`);
  console.log(`Type agreement:  ${typeAgree}/${total}`);
  console.log(`Badge agreement: ${badgeAgree}/${total}`);
  if (failures > 0 || total === 0) {
    console.error(`\nAudit found ${failures} disagreement(s).`);
    process.exit(1);
  }
  console.log('\nAudit passed: independent rules agree on every parcel.');
}

main().catch((err) => {
  console.error('audit failed:', err);
  process.exit(1);
});
