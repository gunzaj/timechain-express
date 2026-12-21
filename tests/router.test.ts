import { describe, expect, it } from 'vitest';
import { parseHash } from '../src/lib/router';
import { SAMPLE_ADDRESS, SAMPLE_XPUB } from '../src/lib/houseCopy';
import { parseAddress } from '../src/lib/address';
import { parseExtendedPublicKey } from '../src/lib/xpub';
import { lookupHash } from '../src/lib/lookup';

describe('route parameter decoding', () => {
  it.each(['#/address', '#/address/'])('opens the blank address lookup at %s', (hash) => {
    expect(parseHash(hash)).toEqual({ name: 'address', address: '' });
  });

  it('links to valid samples without changing key casing', () => {
    expect(parseAddress(SAMPLE_ADDRESS)?.kind).toBe('p2wpkh');
    expect(parseExtendedPublicKey(SAMPLE_XPUB)?.scripts).toHaveLength(4);
    expect(parseHash(lookupHash('address', SAMPLE_ADDRESS))).toEqual({ name: 'address', address: SAMPLE_ADDRESS });
    expect(parseHash(lookupHash('wallet', SAMPLE_XPUB))).toEqual({ name: 'wallet', key: SAMPLE_XPUB });
  });

  it.each(['/truck/%', '/tx/%GG', '/truck/%E0%A4', '/tx/%FF'])(
    'routes malformed URI %s to not found',
    (raw) => {
      expect(parseHash(`#${raw}`)).toEqual({ name: 'notfound', raw });
    },
  );

  it('still decodes valid escapes before parsing heights and normalizing transaction IDs', () => {
    expect(parseHash('#/truck/%34%32')).toEqual({ name: 'truck', height: 42, raw: '42' });
    expect(parseHash('#/tx/%41B')).toEqual({ name: 'tx', txid: 'ab' });
  });

  it('routes malformed address and wallet escapes to not found', () => {
    expect(parseHash('#/address/%')).toEqual({ name: 'notfound', raw: '/address/%' });
    expect(parseHash('#/wallet/%GG')).toEqual({ name: 'notfound', raw: '/wallet/%GG' });
  });
});
