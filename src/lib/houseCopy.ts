export const SAMPLE_ADDRESS = 'bc1q77sdvedqmzyx4hhe764lt4u82nckkx27tlez5u';
export const SAMPLE_XPUB = 'xpub661MyMwAqRbcFtXgS5sYJABqqG9YLmC4Q1Rdap9gSE8NqtwybGhePY2gZ29ESFjqJoCu1Rupje8YtGqsefD265TMg7usUDFdp6W1EGMcet8';

export const HOUSE = {
  title: 'Addresses & XPUBs',
  intro: 'Look inside one house or follow a wallet’s branches to a whole family of addresses.',
  paste: 'Paste a Bitcoin address or xpub / ypub / zpub',
  open: 'Explore',
  invalid: 'Enter a mainnet Bitcoin address, XPUB, YPUB or ZPUB.',
  caution: 'Public keys only. Never paste a seed phrase or private key.',
  sampleAddress: 'Try a sample address',
  sampleWallet: 'Try a sample XPUB',
  master: 'XPUB',
  prefixes: { p2wpkh: 'bc1q', p2tr: 'bc1p', 'p2sh-p2wpkh': '3…', p2pkh: '1…' },
  seal: 'Derived privately in your browser. Your key never leaves this device.',
  confirmed: 'Confirmed · Inside the house',
  pending: 'Pending · At the porch',
  unavailable: 'Unavailable',
  stopped: 'Scan stopped.',
  range: '{first} to {second}',
  next: 'Next Halving',
  height: '#{height}',
  pace: 'How we estimate the date',
} as const;
