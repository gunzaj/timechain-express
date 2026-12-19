import { DEFAULT_CURRENCY, SYMBOLS, type Currency } from './config';

// Low-level formatters and data sources cannot import store.ts (it creates the sources).
export let activeCurrency: Currency = DEFAULT_CURRENCY;
export function setCurrency(currency: Currency) {
  activeCurrency = currency;
}

export function currencySymbol() {
  return SYMBOLS[activeCurrency];
}

export function examplePrice() {
  return { USD: 100_000, EUR: 90_000, GBP: 80_000 }[activeCurrency];
}
