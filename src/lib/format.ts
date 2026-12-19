import { LOCALE, SATS_PER_BTC, type Units } from './config';
import { currencySymbol } from './currency';

const numFmtCache = new Map<string, Intl.NumberFormat>();
const dateFmtCache = new Map<string, Intl.DateTimeFormat>();

function getNumberFormat(locale: string, opts?: Intl.NumberFormatOptions): Intl.NumberFormat {
  const key = opts
    ? `${locale}|${opts.minimumFractionDigits ?? ''}|${opts.maximumFractionDigits ?? ''}|${opts.useGrouping ?? ''}`
    : locale;
  let fmt = numFmtCache.get(key);
  if (!fmt) {
    if (numFmtCache.size > 64) numFmtCache.clear();
    fmt = new Intl.NumberFormat(locale, opts);
    numFmtCache.set(key, fmt);
  }
  return fmt;
}

function getDateFormat(locale: string, opts: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = `${locale}|${opts.timeZone ?? ''}|${opts.year ?? ''}|${opts.month ?? ''}|${opts.day ?? ''}|${opts.hour ?? ''}|${opts.minute ?? ''}|${opts.hour12 ?? ''}`;
  let fmt = dateFmtCache.get(key);
  if (!fmt) {
    if (dateFmtCache.size > 64) dateFmtCache.clear();
    fmt = new Intl.DateTimeFormat(locale, opts);
    dateFmtCache.set(key, fmt);
  }
  return fmt;
}

export const intlNumber = (locale = LOCALE) => getNumberFormat(locale);

export function formatSats(sats: number, locale = LOCALE): string {
  const n = Math.round(sats);
  return `${getNumberFormat(locale).format(n)} sats`;
}

export function formatBtc(sats: number, locale = LOCALE): string {
  const btc = sats / SATS_PER_BTC;
  let maxFrac: number;
  let minFrac = 2;
  if (btc >= 1000) {
    maxFrac = 2;
  } else if (btc >= 1) {
    maxFrac = 4;
  } else if (btc >= 0.001) {
    maxFrac = 5;
  } else {
    maxFrac = 8;
  }
  const num = getNumberFormat(locale, {
    minimumFractionDigits: minFrac,
    maximumFractionDigits: maxFrac,
    useGrouping: true,
  }).format(btc);
  return `${num} BTC`;
}

export function formatAmount(sats: number, units: Units, locale = LOCALE): string {
  return units === 'sats' ? formatSats(sats, locale) : formatBtc(sats, locale);
}

/** Fiat value with no symbol. 100+ has no decimals, 0.01..100 has two. */
function formatFiatNumber(eur: number, locale = LOCALE): string {
  const decimals = eur >= 100 ? 0 : 2;
  return getNumberFormat(locale, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(eur);
}

export function formatFiat(value: number, locale = LOCALE): string {
  return `${currencySymbol()}${formatFiatNumber(value, locale)}`;
}

export function satsToFiat(sats: number, price: number | null | undefined): number | null {
  if (!price || price <= 0) return null;
  return (sats / SATS_PER_BTC) * price;
}

/** Amount label with optional "about €x" / "less than a cent" sub label. */
export function amountParts(
  sats: number,
  units: Units,
  price: number | null | undefined,
  locale = LOCALE,
): { label: string; sub?: string } {
  const label = formatAmount(sats, units, locale);
  const value = satsToFiat(sats, price);
  if (value == null) return { label };
  return { label, sub: value < 0.01 ? feeFiat(value, locale) : `about ${formatFiat(value, locale)}` };
}

export function feeFiat(value: number, locale = LOCALE): string {
  if (value < 0.01) return `under ${formatFiat(0.01, locale)}`;
  return formatFiat(value, locale);
}

/** Fee chip text: "€1.20 fee", "fee under €0.01", or "0.99 BTC fee" when no price. */
export function feeChipText(
  sats: number,
  price: number | null | undefined,
  units: Units,
  locale = LOCALE,
): string {
  const value = satsToFiat(sats, price);
  if (value == null) return `${formatAmount(sats, units, locale)} fee`;
  if (value < 0.01) return `fee ${feeFiat(value, locale)}`;
  return `${formatFiat(value, locale)} fee`;
}

/** Standalone fee value for "the fee was {fee}" / "Fee: {fee}". */
export function feeValueText(
  sats: number,
  price: number | null | undefined,
  units: Units,
  locale = LOCALE,
): string {
  const value = satsToFiat(sats, price);
  return value == null ? formatAmount(sats, units, locale) : feeFiat(value, locale);
}

export function feePhraseParts(
  sats: number,
  price: number | null | undefined,
  units: Units,
  locale = LOCALE,
): { label: string } {
  return { label: feeChipText(sats, price, units, locale) };
}

export function feeEverydayPhrase(eur: number, anchors: readonly { max: number; phrase: string }[]): string {
  for (const a of anchors) if (eur <= a.max) return a.phrase;
  return anchors[anchors.length - 1]?.phrase ?? '';
}

export function shortId(id: string, head = 8, tail = 6): string {
  if (id.length <= head + tail + 1) return id;
  return `${id.slice(0, head)}…${id.slice(-tail)}`;
}

export function formatDateTimeLocal(ts: number, tz?: string, locale = LOCALE): string {
  const d = new Date(ts * 1000);
  const opts: Intl.DateTimeFormatOptions = {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  };
  if (tz) opts.timeZone = tz;
  return getDateFormat(locale, opts).format(d);
}

export function formatDateLong(ts: number, tz?: string, locale = LOCALE): string {
  const d = new Date(ts * 1000);
  const opts: Intl.DateTimeFormatOptions = { year: 'numeric', month: 'long', day: 'numeric' };
  if (tz) opts.timeZone = tz;
  return getDateFormat(locale, opts).format(d);
}

export function formatDateMedium(ts: number, tz?: string, locale = LOCALE): string {
  const d = new Date(ts * 1000);
  const opts: Intl.DateTimeFormatOptions = { year: 'numeric', month: 'short', day: 'numeric' };
  if (tz) opts.timeZone = tz;
  return getDateFormat(locale, opts).format(d);
}

export function formatTime(ts: number, tz?: string, locale = LOCALE): string {
  const d = new Date(ts * 1000);
  const opts: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit', hour12: false };
  if (tz) opts.timeZone = tz;
  return getDateFormat(locale, opts).format(d);
}

export function formatMonthYear(ms: number, locale = LOCALE): string {
  return getDateFormat(locale, { month: 'long', year: 'numeric' }).format(new Date(ms));
}

export function formatUtcStamp(ts: number): string {
  const d = new Date(ts * 1000);
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())} UTC`;
}

export function formatPercent(ratio: number, digits = 1): string {
  return `${(ratio * 100).toFixed(digits)}%`;
}

export function formatRate(rate: number): string {
  if (!isFinite(rate)) return '0';
  if (rate >= 10) return String(Math.round(rate));
  if (rate >= 1) {
    const r = Math.round(rate * 10) / 10;
    return Number.isInteger(r) ? String(r) : r.toFixed(1);
  }
  const r = Math.round(rate * 10) / 10;
  return r.toFixed(1).replace(/\.0$/, '') || '0';
}

export function formatBytes(bytes: number): string {
  if (bytes < 1000) return `${bytes} bytes`;
  if (bytes < 1_000_000) return `${(bytes / 1000).toFixed(1)} KB`;
  return `${(bytes / 1_000_000).toFixed(1)} MB`;
}

export function formatGapWords(seconds: number): string {
  const abs = Math.abs(Math.round(seconds));
  const dir = seconds >= 0 ? 'after' : 'before';
  if (abs === 0) return 'exactly at your moment';
  if (abs < 60) return `${abs} second${abs === 1 ? '' : 's'} ${dir} your moment`;
  if (abs < 3600) {
    const m = Math.round(abs / 60);
    return `${m} minute${m === 1 ? '' : 's'} ${dir} your moment`;
  }
  if (abs < 86400) {
    const h = abs / 3600;
    const rounded = Math.round(h * 10) / 10;
    const label = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
    return `${label} hour${rounded === 1 ? '' : 's'} ${dir} your moment`;
  }
  const d = Math.round((abs / 86400) * 10) / 10;
  const label = Number.isInteger(d) ? String(d) : d.toFixed(1);
  return `${label} day${d === 1 ? '' : 's'} ${dir} your moment`;
}

export function formatDurationWords(seconds: number): string {
  if (seconds < 60) return `about ${Math.max(0, Math.round(seconds))} seconds`;
  if (seconds < 3600) {
    const m = Math.round(seconds / 60);
    return `about ${m} minute${m === 1 ? '' : 's'}`;
  }
  if (seconds < 86400) {
    const h = Math.round((seconds / 3600) * 10) / 10;
    return `about ${h} hour${h === 1 ? '' : 's'}`;
  }
  const d = Math.round((seconds / 86400) * 10) / 10;
  return `about ${d} day${d === 1 ? '' : 's'}`;
}

export function formatYears(seconds: number): string {
  const y = seconds / (365.25 * 86400);
  if (y < 1) {
    const m = Math.round(seconds / (30.44 * 86400));
    return `about ${m} month${m === 1 ? '' : 's'}`;
  }
  return `about ${y.toFixed(2)} years`;
}

export function rewardForHeight(height: number): number {
  const era = Math.floor(height / 210000);
  return 50 / Math.pow(2, era);
}

export function formatRewardBtc(btc: number): string {
  return btc.toLocaleString('en-GB', { maximumFractionDigits: 8 });
}


export function formatInt(n: number): string {
  return getNumberFormat(LOCALE, { maximumFractionDigits: 0 }).format(Math.round(n));
}

export function rateUnit(rate: number): string {
  return `${formatRate(rate)} sat/vB`;
}

export function formatFullness(ratio: number): string {
  if (!Number.isFinite(ratio)) return '0%';
  const clamped = Math.max(0, Math.min(1.2, ratio));
  return formatPercent(clamped, clamped < 0.1 && clamped > 0 ? 1 : 0);
}

/** "€1.20" or "under €0.01" for a fee-sized euro amount. */
export function euroFeeWords(eur: number, locale = LOCALE): string {
  return feeFiat(eur, locale);
}

export function capitalize(s: string): string {
  if (!s) return s;
  return s[0].toUpperCase() + s.slice(1);
}

export function formatParcels(count: number, locale = LOCALE): string {
  if (count === 1) return '1 parcel';
  return `${getNumberFormat(locale).format(count)} parcels`;
}
