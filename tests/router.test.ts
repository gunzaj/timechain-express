import { describe, expect, it } from 'vitest';
import { parseHash } from '../src/lib/router';

describe('route parameter decoding', () => {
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
