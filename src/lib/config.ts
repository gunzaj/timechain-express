// One place for app-wide configuration values.
export const APP_NAME = 'Timechain Express';
export const TAGLINE = 'Bitcoin blocks, explained as delivery trucks';

export const API_BASE = 'https://mempool.space/api';
export const ESPLORA_BASE = 'https://blockstream.info/api';
export const WS_URL = 'wss://mempool.space/api/v1/ws';
export const COINGECKO_BASE = 'https://api.coingecko.com/api/v3';

export const LOCALE = 'en-GB';
export const CURRENCIES = ['USD', 'EUR', 'GBP'] as const;
export type Currency = typeof CURRENCIES[number];
export const DEFAULT_CURRENCY: Currency = 'USD';
export const SYMBOLS: Record<Currency, string> = { USD: '$', EUR: '€', GBP: '£' };

export const BLOCK_CAPACITY_VB = 1_000_000;
export const GENESIS_TIMESTAMP = 1231006505; // 3 Jan 2009 18:15:05 UTC
export const HALVING_INTERVAL = 210_000;
export const SATS_PER_BTC = 100_000_000;
export const OLD_TRUCK_MS = 24 * 60 * 60 * 1000;

export const FEE_CARD_VB = 140;
export const RATE_POLL_MS = 30_000;
export const RATE_MIN_GAP_MS = 25_000;
export const POLL_MS = 30_000;
export const PRICE_TTL_MS = 60_000;
export const DIFFICULTY_TTL_MS = 5 * 60_000;
export const RATE_LIMIT_BASE_MS = 60_000;
export const RATE_LIMIT_MAX_MS = 300_000;

export const STORAGE_KEYS = {
  currency: 'pp.currency',
  learn: 'pp.learn',
  nerd: 'pp.nerd',
  units: 'pp.units',
  tokens: 'pp.tokens',
  sound: 'pp.sound',
  theme: 'pp.theme',
  market: 'pp.market',
  moments: 'pp.moments',
  discoveries: 'pp.discoveries',
  paint: 'pp.paint',
} as const;

export type Units = 'btc' | 'sats';
export type TokensSetting = 'show' | 'collapse' | 'hide';
export type Theme = 'paper';
export const THEMES: readonly Theme[] = ['paper'];
export type Tier = 'cheap' | 'normal' | 'rushed';
export const SAMPLE_PARCEL = '034077c91b1c1d7c73e59331144ed058eafdb06cba1dea23efea997ccf57f0b9';

export const TIER_SHADES: Record<Tier, { fill: string; edge: string }> = {
  cheap: { fill: '#6EA179', edge: '#2C2621' },
  normal: { fill: '#E5B96B', edge: '#2C2621' },
  rushed: { fill: '#C9533B', edge: '#2C2621' },
};

export const SENTENCE_COLOURS = {
  amount: { fg: '#1F5FD1', bg: '#E4EDFC' },
  fee: { fg: '#B4540A', bg: '#FDE9D0' },
  recipients: { fg: '#157A53', bg: '#DAF1E6' },
  change: { fg: '#7B3FC0', bg: '#EDE2F8' },
  stamps: { fg: '#C9372C', bg: '#FBE0DC' },
} as const;

export const FEE_ANCHORS = [
  { max: 0.3, phrase: 'less than a postage stamp' },
  { max: 1.5, phrase: 'about a stamp' },
  { max: 4, phrase: 'a coffee' },
  { max: 15, phrase: 'a sandwich lunch' },
  { max: 60, phrase: 'a nice dinner' },
  { max: Infinity, phrase: 'a real shopping trip' },
] as const;

export const STORY_FACTS = [
  { height: 0, timestamp: Date.UTC(2009, 0, 3, 18, 15, 5) / 1000 },
  { height: 1, timestamp: Date.UTC(2009, 0, 9, 2, 54, 25) / 1000 },
  { height: 170, timestamp: Date.UTC(2009, 0, 12, 3, 30, 25) / 1000 },
  { height: 57043, timestamp: Date.UTC(2010, 4, 22, 18, 16, 31) / 1000 },
  { height: 210000, timestamp: Date.UTC(2012, 10, 28, 15, 24, 38) / 1000 },
  { height: 420000, timestamp: Date.UTC(2016, 6, 9, 16, 46, 13) / 1000 },
  { height: 481824, timestamp: Date.UTC(2017, 7, 24, 1, 57, 37) / 1000 },
  { height: 630000, timestamp: Date.UTC(2020, 4, 11, 19, 23, 43) / 1000 },
  { height: 709632, timestamp: Date.UTC(2021, 10, 14, 5, 15, 27) / 1000 },
  { height: 840000, timestamp: Date.UTC(2024, 3, 20, 0, 9, 27) / 1000 },
] as const;

export const SAMPLE_ADDRESS = 'bc1q77sdvedqmzyx4hhe764lt4u82nckkx27tlez5u';
export const SAMPLE_XPUB = 'xpub661MyMwAqRbcFtXgS5sYJABqqG9YLmC4Q1Rdap9gSE8NqtwybGhePY2gZ29ESFjqJoCu1Rupje8YtGqsefD265TMg7usUDFdp6W1EGMcet8';
