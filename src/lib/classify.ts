import { COPY, fillCopy } from './copy';
import {
  formatBytes,
  formatDateLong,
  formatDurationWords,
  formatRate,
  formatGapWords,
  amountParts,
  feeChipText,
  feeValueText,
  shortId,
} from './format';
import type { Units } from './config';
import type { Tx, TxIn, TxOut } from './types';
import { TYPES_BY_ID, type Confidence } from './typesTable';
import {
  findOrdEnvelope,
  getInputMultisig,
  getTimelockInfo,
  is2of2P2WSH,
  isBareMultisigOutput,
  isLightningScriptShape,
  isOpReturn,
  isReplaceable,
  isRunestoneOutput,
  isSpendableOutput,
  noteTextFromTx,
  parseBrc20,
  parseOpReturnData,
  parseRunes,
  scriptTypeOf,
  isValidTextBytes,
  bytesToUtf8,
  type Brc20Info,
  type OrdEnvelope,
  type RunesInfo,
  type TimelockInfo,
} from './script';

export type ChipKind = 'amount' | 'fee' | 'recipients' | 'change' | 'stamps';
export type Segment =
  | { t: 'text'; text: string }
  | { t: ChipKind; label: string; sub?: string; tip?: string };

export interface BlockRow {
  txid: string;
  fee?: number;
  vsize?: number;
  rate?: number;
  position?: number;
}

export type BlockCtx =
  | BlockRow[]
  | Map<string, BlockRow>
  | Record<string, BlockRow>;

export interface ClassifyCtx {
  units?: Units;
  price?: number | null;
  block?: BlockCtx;
  now?: number;
  locale?: string;
}

export interface ChangeGuess {
  confidence: 'high' | 'medium' | 'low' | 'none';
  index: number | null;
  amount: number;
  reason: string;
}

export interface OutputInfo {
  index: number;
  value: number;
  address: string | null;
  type: string;
  custom: boolean;
  opReturn: boolean;
}

export interface InputInfo {
  index: number;
  address: string | null;
  value: number;
  type: string;
  coinbase: boolean;
}

export interface InscriptionDetail {
  contentType: string | null;
  body: Uint8Array;
  size: number;
}

export interface ClassifyDetails {
  amountSent: number;
  recipients: number;
  recipientOutputs: OutputInfo[];
  changeAmount: number;
  totalSpendable: number;
  totalOutput: number;
  fee: number;
  vsize: number;
  rate: number;
  outputs: OutputInfo[];
  spendableOutputs: OutputInfo[];
  inputs: InputInfo[];
  missingInputs: boolean;
  customRecipient: boolean;
  inscription?: InscriptionDetail;
  runes?: RunesInfo;
  brc20?: Brc20Info;
  noteText?: string | null;
  equalAmount?: number;
  batchRecipients?: OutputInfo[];
}

export interface Classification {
  kind: string;
  typeConf: Confidence;
  segments: Segment[];
  change: ChangeGuess;
  badges: string[];
  badgeDetails: {
    multisig?: { m: number; n: number };
    timelock?: TimelockInfo;
  };
  details: ClassifyDetails;
}

export function text(t: string): Segment {
  return { t: 'text', text: t };
}

export function renderTemplate(
  template: string,
  vars: Record<string, string | number | Segment | Segment[]>,
): Segment[] {
  const out: Segment[] = [];
  const re = /\{(\w+)\}/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(template))) {
    if (m.index > last) out.push(text(template.slice(last, m.index)));
    const key = m[1];
    const val = vars[key];
    if (val == null) {
      out.push(text(m[0]));
    } else if (typeof val === 'string' || typeof val === 'number') {
      out.push(text(String(val)));
    } else if (Array.isArray(val)) {
      out.push(...val);
    } else {
      out.push(val);
    }
    last = m.index + m[0].length;
  }
  if (last < template.length) out.push(text(template.slice(last)));
  return out;
}

export function segmentsToText(segments: Segment[]): string {
  return segments
    .map((s) => (s.t === 'text' ? s.text : s.sub ? `${s.label} (${s.sub})` : s.label))
    .join('');
}

export function plainSegmentsText(segments: Segment[]): string {
  return segments
    .map((s) => (s.t === 'text' ? s.text : s.label))
    .join('');
}

function inputScriptType(txIn: TxIn): string {
  if (!txIn.prevout) return 'unknown';
  return scriptTypeOf(txIn.prevout);
}

function outInfo(o: TxOut, index: number): OutputInfo {
  const opReturn = isOpReturn(o);
  const address = o.scriptpubkey_address ?? null;
  return {
    index,
    value: o.value ?? 0,
    address,
    type: scriptTypeOf(o),
    custom: !address && !opReturn,
    opReturn,
  };
}

function mostCommonInputType(tx: Tx): string | null {
  const counts = new Map<string, number>();
  for (const v of tx.vin) {
    if (v.is_coinbase || !v.prevout) continue;
    const t = inputScriptType(v);
    counts.set(t, (counts.get(t) ?? 0) + 1);
  }
  let best: string | null = null;
  let bestN = 0;
  for (const [t, n] of counts) {
    if (n > bestN) {
      best = t;
      bestN = n;
    }
  }
  return best;
}

export function computeChange(
  tx: Tx,
  spendable: OutputInfo[],
  inputAddrs: Set<string>,
): ChangeGuess {
  const none = (reason = COPY.parcel.changeReasons.none): ChangeGuess => ({
    confidence: 'none',
    index: null,
    amount: 0,
    reason,
  });
  if (spendable.length === 0) return none();

  // 1. High: an output pays an address that also appears among the inputs, and not all outputs do.
  const matching = spendable.filter((o) => o.address && inputAddrs.has(o.address));
  if (matching.length > 0 && matching.length < spendable.length) {
    const pick = [...matching].sort((a, b) => b.value - a.value || a.index - b.index)[0];
    return {
      confidence: 'high',
      index: pick.index,
      amount: pick.value,
      reason: COPY.parcel.changeReasons.high,
    };
  }

  if (spendable.length === 2) {
    // 2. Medium: exactly one output has the same script type as the majority of inputs.
    const majority = mostCommonInputType(tx);
    if (majority) {
      const a = spendable[0];
      const b = spendable[1];
      const aMatch = a.type === majority;
      const bMatch = b.type === majority;
      if (aMatch !== bMatch) {
        const pick = aMatch ? a : b;
        return {
          confidence: 'medium',
          index: pick.index,
          amount: pick.value,
          reason: COPY.parcel.changeReasons.medium,
        };
      }
    }
    // 3. Low: exactly one is a round multiple of 100,000 sats; the non-round one is the guess.
    const a = spendable[0];
    const b = spendable[1];
    const aRound = a.value > 0 && a.value % 100000 === 0;
    const bRound = b.value > 0 && b.value % 100000 === 0;
    if (aRound !== bRound) {
      const pick = aRound ? b : a;
      return {
        confidence: 'low',
        index: pick.index,
        amount: pick.value,
        reason: COPY.parcel.changeReasons.low,
      };
    }
  }

  return none();
}

function blockMap(ctx: ClassifyCtx): Map<string, BlockRow> {
  const out = new Map<string, BlockRow>();
  if (!ctx.block) return out;
  if (ctx.block instanceof Map) {
    for (const [k, v] of ctx.block) out.set(k, v);
    return out;
  }
  if (Array.isArray(ctx.block)) {
    ctx.block.forEach((row, i) => {
      out.set(row.txid, { ...row, position: row.position ?? i });
    });
    return out;
  }
  for (const [k, row] of Object.entries(ctx.block)) {
    out.set(k, row);
  }
  return out;
}

function rowRate(row: BlockRow): number {
  if (typeof row.rate === 'number' && Number.isFinite(row.rate)) return row.rate;
  if (row.fee != null && row.vsize) return row.fee / row.vsize;
  return 0;
}

function checkCpfp(tx: Tx, rate: number, ctx: ClassifyCtx): boolean {
  if (!ctx.block) return false;
  const map = blockMap(ctx);
  if (map.size === 0) return false;
  const me = map.get(tx.txid);
  const myPos = me?.position;
  for (const txIn of tx.vin) {
    if (!txIn.txid) continue;
    const parent = map.get(txIn.txid);
    if (!parent) continue;
    if (myPos != null && parent.position != null && parent.position >= myPos) continue;
    const parentRate = rowRate(parent);
    if (parentRate <= 0) continue;
    if (parentRate < 5 && rate >= 2 * parentRate && rate >= 3) return true;
  }
  return false;
}

function hasNoteBadge(tx: Tx, kind: string, isCoinbase: boolean): boolean {
  if (isCoinbase || kind === 'note') return false;
  for (const o of tx.vout) {
    if (!isOpReturn(o) || isRunestoneOutput(o)) continue;
    const bytes = parseOpReturnData(o.scriptpubkey ?? '');
    if (bytes.length > 0 && bytes.length <= 200 && isValidTextBytes(bytes)) return true;
  }
  return false;
}

function formatTimelockAdvance(info: TimelockInfo): string | null {
  if (info.advanceDateTs != null) {
    return formatDateLong(info.advanceDateTs, 'UTC');
  }
  if (info.waitLabel) return info.waitLabel;
  return null;
}

function inscriptionKind(contentType: string | null): string {
  const t = (contentType ?? '').toLowerCase();
  if (t.startsWith('image/')) return 'picture';
  if (t.startsWith('text/') || t.includes('json')) return 'text note';
  return 'file';
}

export function classifyTx(tx: Tx, ctx: ClassifyCtx = {}): Classification {
  const units: Units = ctx.units ?? 'btc';
  const price: number | null = ctx.price ?? null;
  const rawNow = ctx.now ?? Math.floor(Date.now() / 1000);
  // Screens historically passed Date.now() milliseconds. Unix seconds stay below 1e12 until year 33658.
  const now = rawNow > 1e12 ? Math.floor(rawNow / 1000) : rawNow;
  const fee = Math.max(0, tx.fee ?? 0);
  const weight = tx.weight && tx.weight > 0 ? tx.weight : (tx.size ?? 0) * 4;
  const vsize = Math.max(1, Math.ceil(weight / 4));
  const rate = fee / vsize;

  const outputs: OutputInfo[] = tx.vout.map((o, i) => outInfo(o, i));
  const spendable = outputs.filter((o, i) => isSpendableOutput(tx.vout[i]));
  const totalSpendable = spendable.reduce((s, o) => s + o.value, 0);
  const totalOutput = tx.vout.reduce((s, o) => s + (o.value ?? 0), 0);

  const inputAddrs = new Set<string>();
  const inputTypes = new Map<string, number>();
  let missingInputs = false;
  const inputs: InputInfo[] = tx.vin.map((v, i) => {
    const cb = !!v.is_coinbase || (v.txid ?? '').replace(/0/g, '') === '' && v.vout === 0xffffffff;
    if (!cb && (!v.prevout || !v.prevout.scriptpubkey)) missingInputs = true;
    const address = v.prevout?.scriptpubkey_address ?? null;
    const type = v.prevout ? scriptTypeOf(v.prevout) : 'unknown';
    if (address) inputAddrs.add(address);
    if (!cb && v.prevout) inputTypes.set(type, (inputTypes.get(type) ?? 0) + 1);
    return { index: i, address, value: v.prevout?.value ?? 0, type, coinbase: cb };
  });

  const isCoinbase =
    tx.vin.length > 0 &&
    (!!tx.vin[0].is_coinbase ||
      ((tx.vin[0].txid === null ||
        (tx.vin[0].txid ?? '').replace(/0/g, '') === '') &&
        tx.vin[0].vout === 0xffffffff) ||
      (tx.vin[0].txid ?? '').startsWith('0000000000000000000000000000000000000000000000000000000000000000'));

  const envelope: OrdEnvelope | null = findOrdEnvelope(tx);
  const runes = parseRunes(tx);
  const brc20 = envelope ? parseBrc20(envelope.body) : null;
  const bareMultisigCount = tx.vout.filter(isBareMultisigOutput).length;
  const hasAnchorSpend = tx.vin.some((v) => {
    if (!v.prevout) return false;
    const hex = (v.prevout.scriptpubkey ?? '').toLowerCase();
    return hex === '51024e73' || hex.startsWith('51024e73') || scriptTypeOf(v.prevout) === 'anchor';
  });

  // CoinJoin group: equal outputs must go to different addresses (a split that
  // sends the same amount to one address several times is not a mix).
  let coinjoinCount = 0;
  let coinjoinAmount = 0;
  let coinjoinOutputs: OutputInfo[] = [];
  if (tx.vin.length >= 3) {
    const byValue = new Map<number, OutputInfo[]>();
    for (const o of spendable) {
      if (!o.address) continue;
      const list = byValue.get(o.value) ?? [];
      list.push(o);
      byValue.set(o.value, list);
    }
    for (const [val, list] of byValue) {
      const distinctAddrs = new Set(list.map((o) => o.address));
      if (distinctAddrs.size < 3) continue;
      // One output per distinct address counts for the mix group.
      const group: OutputInfo[] = [];
      const seen = new Set<string>();
      for (const o of list) {
        if (o.address && !seen.has(o.address)) {
          seen.add(o.address);
          group.push(o);
        }
      }
      if (
        group.length > coinjoinCount ||
        (group.length === coinjoinCount && val > coinjoinAmount)
      ) {
        coinjoinCount = group.length;
        coinjoinAmount = val;
        coinjoinOutputs = group;
      }
    }
  }
  const dustOutputs = tx.vout.filter((o, i) => isSpendableOutput(o) && (o.value ?? 0) <= 1000);
  const splitBack = spendable.filter((o) => o.address && inputAddrs.has(o.address)).length;
  const selfTransfer =
    inputAddrs.size > 0 &&
    spendable.length > 0 &&
    spendable.every((o) => !!o.address && inputAddrs.has(o.address));

  let kind = 'unknown';
  let early = false;

  // Ordered rules 1-16 (the plain payment rules come after change detection).
  if (isCoinbase) {
    kind = 'coinbase';
    early = true;
  } else if (
    tx.vin.some((v) => {
      if (!is2of2P2WSH(v)) return false;
      const seq = v.sequence ?? 0xffffffff;
      return Math.floor(tx.locktime / 0x1000000) === 0x20 && Math.floor(seq / 0x1000000) === 0x80;
    })
  ) {
    kind = 'ln-force-close';
    early = true;
  } else if (tx.vin.some((v) => isLightningScriptShape(v))) {
    kind = 'ln-sweep';
    early = true;
  } else if (runes) {
    kind = 'runes';
    early = true;
  } else if (brc20) {
    kind = 'brc20';
    early = true;
  } else if (envelope) {
    kind = 'inscription';
    early = true;
  } else if (bareMultisigCount >= 1) {
    kind = 'data-multisig';
    early = true;
  } else if (hasAnchorSpend) {
    kind = 'anchor-bump';
    early = true;
  } else if (tx.vin.length >= 3 && coinjoinCount >= 3) {
    kind = 'coinjoin';
    early = true;
  } else if (dustOutputs.length >= 5) {
    kind = 'dust-spray';
    early = true;
  } else if (spendable.length >= 5 && splitBack / spendable.length >= 0.6) {
    kind = 'split';
    early = true;
  } else if (spendable.length >= 10) {
    kind = 'batch';
    early = true;
  } else if (tx.vin.length >= 5 && tx.vout.length <= 2) {
    kind = 'consolidation';
    early = true;
  } else if (
    tx.vin.length === 1 &&
    is2of2P2WSH(tx.vin[0]) &&
    tx.locktime === 0 &&
    (tx.vin[0].sequence ?? 0xffffffff) === 0xffffffff &&
    tx.vout.length <= 2
  ) {
    kind = 'ln-coop';
    early = true;
  } else if (selfTransfer) {
    kind = 'self-transfer';
    early = true;
  } else if (spendable.length === 0 && tx.vout.length > 0 && tx.vout.some(isOpReturn)) {
    kind = 'note';
    early = true;
  }

  const tokenGroupKinds = new Set(['coinbase', 'coinjoin', 'runes', 'brc20', 'inscription', 'data-multisig']);
  let change: ChangeGuess;
  if (early) {
    if (tokenGroupKinds.has(kind) || missingInputs) {
      change = {
        confidence: 'none',
        index: null,
        amount: 0,
        reason: missingInputs ? COPY.parcel.missingInputs : COPY.parcel.changeReasons.none,
      };
    } else {
      change = computeChange(tx, spendable, inputAddrs);
    }
  } else {
    change = missingInputs
      ? {
          confidence: 'none',
          index: null,
          amount: 0,
          reason: COPY.parcel.missingInputs,
        }
      : computeChange(tx, spendable, inputAddrs);
  }

  const changeIdx = change.confidence !== 'none' ? change.index : null;
  const nonChange = changeIdx != null ? spendable.filter((o) => o.index !== changeIdx) : spendable;
  const sentAmount = nonChange.reduce((s, o) => s + o.value, 0);

  if (!early) {
    if (nonChange.length >= 1 && sentAmount > 0 && sentAmount < 10000 && spendable.length <= 9) {
      kind = 'tiny';
    } else if (spendable.length === 1) {
      kind = 'single';
    } else if (spendable.length >= 2 && spendable.length <= 9) {
      kind = nonChange.length >= 1 ? 'payment' : 'unknown';
    } else {
      kind = 'unknown';
    }
  }

  // Amount and recipients for the sentence and tiles.
  let amountSent = totalSpendable;
  let recipients = spendable.length;
  let recipientOutputs: OutputInfo[] = spendable;
  let customRecipient = false;
  let equalAmount: number | undefined;

  switch (kind) {
    case 'coinbase':
      amountSent = totalOutput;
      recipients = spendable.length;
      recipientOutputs = spendable;
      break;
    case 'ln-force-close':
    case 'ln-sweep':
    case 'ln-coop':
    case 'self-transfer':
    case 'data-multisig':
    case 'anchor-bump':
    case 'inscription':
    case 'brc20':
    case 'runes':
    case 'split':
    case 'consolidation':
    case 'batch':
      // When a change output was guessed, report what went to the other outputs.
      amountSent = changeIdx != null ? sentAmount : totalSpendable;
      recipients = changeIdx != null ? nonChange.length : spendable.length;
      recipientOutputs = changeIdx != null ? nonChange : spendable;
      break;
    case 'coinjoin': {
      const group = coinjoinOutputs.length > 0 ? coinjoinOutputs : spendable.filter((o) => o.value === coinjoinAmount).slice(0, coinjoinCount);
      amountSent = coinjoinAmount;
      recipients = group.length;
      recipientOutputs = group;
      equalAmount = coinjoinAmount;
      break;
    }
    case 'dust-spray': {
      const outs = dustOutputs.map((o, i) => outInfo(o, tx.vout.indexOf(o)));
      amountSent = dustOutputs.reduce((s, o) => s + (o.value ?? 0), 0);
      recipients = dustOutputs.length;
      recipientOutputs = outs;
      break;
    }
    case 'note':
      amountSent = 0;
      recipients = 0;
      recipientOutputs = [];
      break;
    case 'tiny':
    case 'payment':
      amountSent = sentAmount;
      recipients = nonChange.length;
      recipientOutputs = nonChange;
      break;
    case 'single':
      amountSent = spendable[0]?.value ?? 0;
      recipients = 1;
      recipientOutputs = spendable;
      break;
    case 'unknown':
    default:
      amountSent = totalSpendable;
      recipients = spendable.length;
      recipientOutputs = spendable;
      break;
  }
  customRecipient = recipients === 1 && recipientOutputs.length === 1 && recipientOutputs[0]?.custom === true;

  // Build chip helpers.
  const amountVar = (sats: number): Segment => {
    const p = amountParts(sats, units, price, ctx.locale);
    return { t: 'amount', label: p.label, sub: p.sub };
  };
  const changeVar = (sats: number): Segment => {
    const p = amountParts(sats, units, price, ctx.locale);
    return { t: 'change', label: p.label, sub: p.sub };
  };
  const feePhraseVar = (): Segment[] => [
    text('a '),
    { t: 'fee', label: feeChipText(fee, price, units, ctx.locale) },
  ];
  const feeVar = (): Segment => ({ t: 'fee', label: feeValueText(fee, price, units, ctx.locale) });
  const recipientsVar = (count: number): Segment => {
    const label = customRecipient
      ? COPY.sentences.customOutput
      : fillCopy(count === 1 ? COPY.sentences.recipientsOne : COPY.sentences.recipientsMany, { count });
    return { t: 'recipients', label, tip: COPY.sentences.tooltipRecipients };
  };

  let template: string = COPY.sentences.unknown;
  const vars: Record<string, string | number | Segment | Segment[]> = {
    amount: amountVar(amountSent),
    fee: feeVar(),
    feePhrase: feePhraseVar(),
    recipients: recipientsVar(recipients),
    change: changeVar(change.amount),
    n: tx.vin.length,
    m: tx.vout.length,
  };

  switch (kind) {
    case 'coinbase':
      template = COPY.sentences.coinbase;
      break;
    case 'ln-force-close':
      template = COPY.sentences.lnForceClose;
      break;
    case 'ln-sweep':
      template = COPY.sentences.lnSweep;
      break;
    case 'runes': {
      if (runes) {
        if (runes.action === 'create') {
          if (runes.name) {
            template = COPY.sentences.runesCreate;
            vars.name = runes.name;
          } else {
            template = COPY.sentences.runesCreateNoName;
          }
        } else if (runes.action === 'claim') {
          template = COPY.sentences.runesClaim;
        } else {
          template = COPY.sentences.runesMove;
        }
      }
      break;
    }
    case 'brc20':
      template = COPY.sentences.brc20;
      vars.op = brc20?.op ?? 'instruction';
      vars.ticker = brc20?.ticker ?? '';
      break;
    case 'inscription':
      template = COPY.sentences.inscription;
      vars.kind = inscriptionKind(envelope?.contentType ?? null);
      vars.size = formatBytes(envelope?.body.length ?? 0);
      break;
    case 'data-multisig':
      template = COPY.sentences.dataMultisig;
      vars.count = bareMultisigCount;
      break;
    case 'anchor-bump':
      template = COPY.sentences.anchorBump;
      break;
    case 'coinjoin':
      template = COPY.sentences.coinjoin;
      break;
    case 'dust-spray':
      template = COPY.sentences.dustSpray;
      break;
    case 'split':
      template = COPY.sentences.split;
      vars.count = spendable.length;
      break;
    case 'batch':
      template = COPY.sentences.batch;
      break;
    case 'consolidation':
      template = COPY.sentences.consolidation;
      vars.count = tx.vin.length;
      break;
    case 'ln-coop':
      template = COPY.sentences.lnCoop;
      break;
    case 'self-transfer':
      template = COPY.sentences.selfTransfer;
      break;
    case 'note':
      template = COPY.sentences.note;
      break;
    case 'tiny':
      template = recipients === 1 ? COPY.sentences.tinyOne : COPY.sentences.tinyMany;
      break;
    case 'single':
      template = COPY.sentences.single;
      break;
    case 'payment':
      template = change.confidence !== 'none' && change.index != null
        ? COPY.sentences.payment
        : COPY.sentences.paymentNoChange;
      break;
    case 'unknown':
    default:
      template = COPY.sentences.unknown;
      break;
  }

  const segments: Segment[] = [];
  if (missingInputs && kind === 'unknown') {
    segments.push(...renderTemplate(COPY.sentences.missingInputs, vars));
  } else {
    if (missingInputs) segments.push(text(COPY.parcel.missingInputs + ' '));
    segments.push(...renderTemplate(template, vars));
  }

  // Badges.
  const badgeSet = new Set<string>();
  if (hasNoteBadge(tx, kind, isCoinbase)) badgeSet.add('note');
  let multisigInfo: { m: number; n: number } | undefined;
  for (const txIn of tx.vin) {
    const info = getInputMultisig(txIn);
    if (info && info.n >= 2) {
      multisigInfo = info;
      badgeSet.add('multisig');
      break;
    }
  }
  const timelockInfo = kind === 'coinbase' ? null : getTimelockInfo(tx, now);
  if (timelockInfo) badgeSet.add('timelock');
  const cpfp = !isCoinbase && checkCpfp(tx, rate, ctx);
  if (cpfp) badgeSet.add('cpfp');
  const rbf = isReplaceable(tx);
  if (rbf) badgeSet.add('rbf');

  const typeInfo = TYPES_BY_ID[kind] ?? TYPES_BY_ID.unknown;
  const group = typeInfo.group;
  const feeOverAllowed =
    (group === 'pay' || group === 'ln') && kind !== 'dust-spray';
  const feeOverBase = kind === 'single' || kind === 'batch' ? amountSent : amountSent;
  const feeOver = feeOverAllowed && fee > feeOverBase;
  if (feeOver) badgeSet.add('fee-over');
  // "Very large" is about the size of the money moved, including any change output.
  const big = feeOverAllowed && totalSpendable >= 10_000_000_000;
  if (big) badgeSet.add('big');

  const BADGE_ORDER = ['note', 'multisig', 'timelock', 'cpfp', 'rbf', 'fee-over', 'big'];
  const badges = BADGE_ORDER.filter((b) => badgeSet.has(b));

  // Sentence tails, in the order note, keys, time lock, push, fee-over, very large.
  if (badgeSet.has('note')) {
    segments.push(text(' ' + COPY.sentences.tailNote));
  }
  if (multisigInfo) {
    segments.push(
      text(
        ' ' +
          fillCopy(COPY.sentences.tailMultisig, { m: multisigInfo.m, n: multisigInfo.n }),
      ),
    );
  }
  if (timelockInfo) {
    if (timelockInfo.waitSeconds != null) {
      segments.push(
        text(
          ' ' +
            fillCopy(COPY.sentences.tailTimelockWait, {
              wait: formatDurationWords(timelockInfo.waitSeconds),
            }),
        ),
      );
    } else {
      const date = formatTimelockAdvance(timelockInfo);
      if (date) {
        segments.push(text(' ' + fillCopy(COPY.sentences.tailTimelockAdvance, { date })));
      }
    }
  }
  if (cpfp) {
    segments.push(text(' ' + COPY.sentences.tailCpfp));
  }
  if (feeOver) {
    segments.push(text(' ' + COPY.sentences.tailFeeOver));
  }
  if (big) {
    segments.push(text(' ' + COPY.sentences.tailBig));
  }

  const inscriptionDetail: InscriptionDetail | undefined = envelope
    ? { contentType: envelope.contentType, body: envelope.body, size: envelope.body.length }
    : undefined;
  const noteText = kind === 'note' || badges.includes('note') ? noteTextFromTx(tx) : undefined;

  return {
    kind,
    typeConf: typeInfo.confidence,
    segments,
    change,
    badges,
    badgeDetails: { multisig: multisigInfo, timelock: timelockInfo ?? undefined },
    details: {
      amountSent,
      recipients,
      recipientOutputs,
      changeAmount: change.confidence !== 'none' ? change.amount : 0,
      totalSpendable,
      totalOutput,
      fee,
      vsize,
      rate,
      outputs,
      spendableOutputs: spendable,
      inputs,
      missingInputs,
      customRecipient,
      inscription: inscriptionDetail,
      runes: runes ?? undefined,
      brc20: brc20 ?? undefined,
      noteText,
      equalAmount,
      batchRecipients: kind === 'batch' ? spendable.slice(0, 5) : undefined,
    },
  };
}

export function nerdSentenceLine(classified: Classification, tx: Tx): string {
  const d = classified.details;
  return fillCopy(COPY.parcel.nerdLine, {
    sats: d.fee,
    vsize: d.vsize,
    rate: formatRate(d.rate),
    ins: tx.vin.length,
    outs: tx.vout.length,
    shortId: shortId(tx.txid),
  });
}

export function formatGapForTests(seconds: number): string {
  return formatGapWords(seconds);
}
