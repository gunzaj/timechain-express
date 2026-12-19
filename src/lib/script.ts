import type { Tx, TxIn, TxOut } from './types';

export interface ScriptOp {
  op: number;
  data?: Uint8Array;
  push?: boolean;
}

export function hexToBytes(hex: string): Uint8Array {
  const clean = hex.startsWith('0x') ? hex.slice(2) : hex;
  const out = new Uint8Array(Math.floor(clean.length / 2));
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16) || 0;
  }
  return out;
}

export function bytesToHex(bytes: Uint8Array | number[]): string {
  let s = '';
  for (const b of bytes) s += b.toString(16).padStart(2, '0');
  return s;
}

export function bytesToUtf8(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  } catch {
    return '';
  }
}

export function parseScript(hex: string): ScriptOp[] {
  const b = hexToBytes(hex);
  const ops: ScriptOp[] = [];
  let i = 0;
  while (i < b.length) {
    const op = b[i++];
    if (op === 0) {
      ops.push({ op, data: new Uint8Array(0), push: true });
    } else if (op >= 1 && op <= 75) {
      const len = op;
      const data = b.slice(i, i + len);
      i += len;
      ops.push({ op, data, push: true });
    } else if (op === 0x4c) {
      const len = b[i++] ?? 0;
      const data = b.slice(i, i + len);
      i += len;
      ops.push({ op, data, push: true });
    } else if (op === 0x4d) {
      const raw = (b[i] ?? 0) + ((b[i + 1] ?? 0) << 8);
      i += 2;
      // Never read past the end of the script: a truncated push must not make
      // the cursor move backwards (the 32-bit form below could go negative).
      const len = Math.max(0, Math.min(raw, b.length - i));
      const data = b.slice(i, i + len);
      i += len;
      ops.push({ op, data, push: true });
    } else if (op === 0x4e) {
      // Little-endian uint32, kept as a positive number (bit shifts would make
      // values >= 2^31 negative). Clamp to what is actually left in the script.
      const raw =
        (b[i] ?? 0) + (b[i + 1] ?? 0) * 256 + (b[i + 2] ?? 0) * 65536 + (b[i + 3] ?? 0) * 16777216;
      i += 4;
      const len = Math.max(0, Math.min(raw, b.length - i));
      const data = b.slice(i, i + len);
      i += len;
      ops.push({ op, data, push: true });
    } else {
      ops.push({ op });
    }
  }
  return ops;
}

export function scriptHexFromAsm(asm: string): string {
  // Esplora asm is human-readable; we mainly use it through regex helpers below.
  const parts: number[] = [];
  const tokens = asm.trim().split(/\s+/);
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t === 'OP_0') parts.push(0);
    else if (t === 'OP_1NEGATE') parts.push(0x4f);
    else if (t.startsWith('OP_PUSHNUM_')) {
      const n = Number(t.slice('OP_PUSHNUM_'.length));
      if (n >= 1 && n <= 16) parts.push(0x50 + n);
    } else if (t.startsWith('OP_PUSHBYTES_')) {
      const len = Number(t.slice('OP_PUSHBYTES_'.length));
      parts.push(len);
      const hex = tokens[i + 1] ?? '';
      i += 1;
      for (const byte of hexToBytes(hex)) parts.push(byte);
    } else if (t === 'OP_RETURN') parts.push(0x6a);
    else if (t === 'OP_IF') parts.push(0x63);
    else if (t === 'OP_NOTIF') parts.push(0x64);
    else if (t === 'OP_ELSE') parts.push(0x67);
    else if (t === 'OP_ENDIF') parts.push(0x68);
    else if (t === 'OP_DROP') parts.push(0x75);
    else if (t === 'OP_DUP') parts.push(0x76);
    else if (t === 'OP_IFDUP') parts.push(0x73);
    else if (t === 'OP_EQUAL') parts.push(0x87);
    else if (t === 'OP_EQUALVERIFY') parts.push(0x88);
    else if (t === 'OP_HASH160') parts.push(0xa9);
    else if (t === 'OP_SHA256') parts.push(0xa8);
    else if (t === 'OP_HASH256') parts.push(0xaa);
    else if (t === 'OP_CHECKSIG') parts.push(0xac);
    else if (t === 'OP_CHECKSIGVERIFY') parts.push(0xad);
    else if (t === 'OP_CHECKMULTISIG') parts.push(0xae);
    else if (t === 'OP_CHECKMULTISIGVERIFY') parts.push(0xaf);
    else if (t === 'OP_CHECKLOCKTIMEVERIFY' || t === 'OP_CLTV') parts.push(0xb1);
    else if (t === 'OP_CHECKSEQUENCEVERIFY' || t === 'OP_CSV') parts.push(0xb2);
    else if (t === 'OP_CHECKSIGADD') parts.push(0xba);
    else if (t === 'OP_NUMEQUAL') parts.push(0x9c);
  }
  return bytesToHex(parts);
}

export function isOpReturn(o: TxOut): boolean {
  const t = (o.scriptpubkey_type ?? '').toLowerCase();
  if (t === 'op_return') return true;
  return (o.scriptpubkey ?? '').toLowerCase().startsWith('6a');
}

export function isSpendableOutput(o: TxOut): boolean {
  if (isOpReturn(o)) return false;
  const t = (o.scriptpubkey_type ?? '').toLowerCase();
  if (t === 'anchor') return true; // still an output, no address
  return true;
}

export function scriptTypeOf(o: TxOut): string {
  if (o.scriptpubkey_type) return o.scriptpubkey_type;
  const h = (o.scriptpubkey ?? '').toLowerCase();
  if (h.startsWith('6a')) return 'op_return';
  if (h.startsWith('76a914') && h.endsWith('88ac')) return 'p2pkh';
  if (h.startsWith('a914') && h.endsWith('87')) return 'p2sh';
  if (h.startsWith('0014') && h.length === 44) return 'v0_p2wpkh';
  if (h.startsWith('0020') && h.length === 68) return 'v0_p2wsh';
  if (h.startsWith('5120') && h.length === 68) return 'v1_p2tr';
  if (h === '51024e73' || h === '51204e73' || h.startsWith('51024e73')) return 'anchor';
  return 'unknown';
}

export function isP2WSH(out: TxOut | null | undefined): boolean {
  if (!out) return false;
  const t = scriptTypeOf(out);
  if (t === 'v0_p2wsh') return true;
  return (out.scriptpubkey ?? '').toLowerCase().startsWith('0020');
}

export function isTaproot(out: TxOut | null | undefined): boolean {
  if (!out) return false;
  return scriptTypeOf(out) === 'v1_p2tr' || (out.scriptpubkey ?? '').toLowerCase().startsWith('5120');
}

/** Witness script hex for P2WSH / P2SH-wrapped witness scripts. */
export function getWitnessScriptHex(txIn: TxIn): string | null {
  const prev = txIn.prevout;
  const t = prev ? scriptTypeOf(prev) : '';
  if (txIn.witness && txIn.witness.length > 0) {
    if (t === 'v0_p2wsh' || txIn.inner_witnessscript_asm) {
      return txIn.witness[txIn.witness.length - 1] || null;
    }
  }
  if (txIn.inner_witnessscript_asm) return scriptHexFromAsm(txIn.inner_witnessscript_asm);
  return null;
}

/** Last pushed redeem script from a legacy scriptsig (P2SH multisig etc). */
export function getLegacyRedeemHex(txIn: TxIn): string | null {
  if (txIn.inner_redeemscript_asm) return scriptHexFromAsm(txIn.inner_redeemscript_asm);
  // Only P2SH spends carry a redeem script. In a P2PKH scriptsig the last push
  // is a public key, and parsing that as a script yields phantom opcodes.
  const prevType = txIn.prevout ? scriptTypeOf(txIn.prevout) : 'unknown';
  if (prevType !== 'p2sh' && prevType !== 'unknown') return null;
  if (txIn.scriptsig) {
    const ops = parseScript(txIn.scriptsig);
    for (let i = ops.length - 1; i >= 0; i--) {
      if (ops[i].push && ops[i].data && ops[i].data!.length > 0) {
        const hex = bytesToHex(ops[i].data!);
        // A plausible redeem script is longer than a signature/key.
        if (ops[i].data!.length > 20) return hex;
      }
    }
    if (txIn.scriptsig_asm) return scriptHexFromAsm(txIn.scriptsig_asm);
  }
  return null;
}

/** Script the spend executes (witness script, redeem script or taproot script). */
export function getExecutedScriptHex(txIn: TxIn): string | null {
  if (isTaproot(txIn.prevout)) {
    const w = getTaprootSpendItems(txIn);
    if (w) return w.scriptHex;
  }
  if (txIn.inner_witnessscript_asm || (txIn.witness && txIn.witness.length > 0 && isP2WSH(txIn.prevout))) {
    return getWitnessScriptHex(txIn);
  }
  if (txIn.inner_redeemscript_asm || (txIn.scriptsig && txIn.scriptsig !== '')) {
    return getLegacyRedeemHex(txIn);
  }
  return null;
}

export interface TaprootSpend {
  scriptHex: string;
  controlHex: string;
  stack: string[];
}

export function getTaprootSpendItems(txIn: TxIn): TaprootSpend | null {
  const w = txIn.witness ?? [];
  if (w.length < 2) return null;
  const items = [...w];
  // Annex: last item starts with 0x50; remove it first.
  if ((items[items.length - 1] ?? '').toLowerCase().startsWith('50')) {
    items.pop();
  }
  if (items.length < 2) return null;
  const controlHex = items[items.length - 1] ?? '';
  const scriptHex = items[items.length - 2] ?? '';
  return { scriptHex, controlHex, stack: items.slice(0, -2) };
}

export interface OrdEnvelope {
  contentType: string | null;
  body: Uint8Array;
  size: number;
  inputIndex: number;
}

function isPushItem(x: ScriptOp | undefined): boolean {
  return !!x && x.push === true;
}

/** Parse one Ordinals envelope from a script hex. */
export function parseOrdEnvelopeFromScript(scriptHex: string, inputIndex = 0): OrdEnvelope | null {
  const ops = parseScript(scriptHex);
  for (let i = 0; i < ops.length - 2; i++) {
    if (
      ops[i].op === 0 &&
      ops[i + 1].op === 0x63 &&
      ops[i + 2].push &&
      bytesToUtf8(ops[i + 2].data ?? new Uint8Array(0)) === 'ord'
    ) {
      let j = i + 3;
      let contentType: string | null = null;
      const bodyChunks: Uint8Array[] = [];
      let inBody = false;
      while (j < ops.length) {
        const op = ops[j];
        if (op.op === 0x68) break; // OP_ENDIF
        if (inBody) {
          if (op.push && op.data) bodyChunks.push(op.data);
          j += 1;
          continue;
        }
        // Empty push (OP_0) marks the start of the body.
        if (op.op === 0 || (op.push && (!op.data || op.data.length === 0))) {
          inBody = true;
          j += 1;
          continue;
        }
        // Tag: either a single-byte push, OP_1..OP_16, or push of a short int.
        let tag: number | null = null;
        if (op.push && op.data && op.data.length >= 1 && op.data.length <= 4) {
          tag = op.data[0] ?? 0;
        } else if (op.op >= 0x51 && op.op <= 0x60) {
          tag = op.op - 0x50;
        }
        if (tag == null) {
          j += 1;
          continue;
        }
        const valOp = ops[j + 1];
        if (!valOp) break;
        let valueBytes: Uint8Array = new Uint8Array(0);
        if (valOp.push && valOp.data) valueBytes = valOp.data;
        else if (valOp.op >= 0x51 && valOp.op <= 0x60) valueBytes = new Uint8Array([valOp.op - 0x50]);
        if (tag === 1) {
          contentType = bytesToUtf8(valueBytes);
        }
        j += 2;
      }
      const total = bodyChunks.reduce((s, c) => s + c.length, 0);
      const body = new Uint8Array(total);
      let off = 0;
      for (const c of bodyChunks) {
        body.set(c, off);
        off += c.length;
      }
      return { contentType: contentType || null, body, size: body.length, inputIndex };
    }
  }
  return null;
}

export function findOrdEnvelope(tx: Tx): OrdEnvelope | null {
  for (let i = 0; i < tx.vin.length; i++) {
    const txIn = tx.vin[i];
    const w = txIn.witness ?? [];
    if (w.length < 2) continue;
    const items = [...w];
    if ((items[items.length - 1] ?? '').toLowerCase().startsWith('50')) items.pop();
    if (items.length < 2) continue;
    // Script is second-to-last. Look for the ord marker before parsing.
    const scriptHex = items[items.length - 2] ?? '';
    if (!scriptHex.toLowerCase().includes('0063036f7264')) {
      // Also check inner witness script asm if hex missing.
      continue;
    }
    const env = parseOrdEnvelopeFromScript(scriptHex, i);
    if (env) return env;
  }
  return null;
}

export function isRunestoneOutput(o: TxOut): boolean {
  return (o.scriptpubkey ?? '').toLowerCase().startsWith('6a5d');
}

export function parseOpReturnData(hex: string): Uint8Array {
  const ops = parseScript(hex);
  const chunks: Uint8Array[] = [];
  let started = false;
  for (const op of ops) {
    if (!started) {
      if (op.op === 0x6a) started = true;
      continue;
    }
    if (op.push && op.data) chunks.push(op.data);
  }
  const total = chunks.reduce((s, c) => s + c.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.length;
  }
  return out;
}

export function parsePushDataHex(hex: string): Uint8Array {
  const ops = parseScript(hex);
  const chunks: Uint8Array[] = [];
  for (const op of ops) {
    if (op.push && op.data) chunks.push(op.data);
  }
  const total = chunks.reduce((s, c) => s + c.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.length;
  }
  return out;
}

export function readUleb128(bytes: Uint8Array): number[] {
  const out: number[] = [];
  let value = 0;
  let shift = 0;
  for (const b of bytes) {
    value += (b & 0x7f) * Math.pow(2, shift);
    if (b & 0x80) {
      shift += 7;
    } else {
      out.push(value);
      value = 0;
      shift = 0;
    }
  }
  return out;
}

export function decodeRuneName(n0: number): string {
  let n = Math.floor(n0) + 1;
  let s = '';
  let guard = 0;
  while (n > 0 && guard < 32) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
    guard += 1;
  }
  return s;
}

export interface RunesInfo {
  action: 'create' | 'claim' | 'move';
  name?: string;
  flags?: number;
}

export function parseRunes(tx: Tx): RunesInfo | null {
  for (const o of tx.vout) {
    const hex = (o.scriptpubkey ?? '').toLowerCase();
    if (!hex.startsWith('6a5d')) continue;
    const payload = parsePushDataHex(hex.slice(4));
    const ints = readUleb128(payload);
    let flags = 0;
    let name: string | undefined;
    let claim = false;
    for (let i = 0; i + 1 < ints.length; i += 2) {
      const tag = ints[i];
      const val = ints[i + 1];
      if (tag === 2) flags = val;
      if (tag === 4) {
        const decoded = decodeRuneName(val);
        if (decoded) name = decoded;
      }
      if (tag === 20) claim = true;
    }
    if (flags & 1) return { action: 'create', name, flags };
    if (claim) return { action: 'claim', flags };
    return { action: 'move', flags };
  }
  return null;
}

export interface Brc20Info {
  op: string;
  ticker: string;
  raw: Record<string, unknown>;
}

export function parseBrc20(body: Uint8Array): Brc20Info | null {
  const text = bytesToUtf8(body).trim();
  try {
    const obj = JSON.parse(text) as Record<string, unknown>;
    if (!obj || typeof obj !== 'object') return null;
    if (String(obj.p ?? '').toLowerCase() !== 'brc-20') return null;
    const op = String(obj.op ?? 'instruction');
    const ticker = String(obj.tick ?? obj.ticker ?? obj.name ?? '');
    return { op, ticker, raw: obj };
  } catch {
    return null;
  }
}

export function isValidTextBytes(bytes: Uint8Array): boolean {
  if (!bytes || bytes.length === 0) return false;
  try {
    const decoder = new TextDecoder('utf-8', { fatal: true });
    const s = decoder.decode(bytes);
    if (s.length === 0) return false;
    let printable = 0;
    for (const ch of s) {
      const code = ch.codePointAt(0) ?? 0;
      if (code < 32 && ch !== '\n' && ch !== '\r' && ch !== '\t') return false;
      if (code !== 0xfffd) printable += 1;
    }
    return printable > 0;
  } catch {
    return false;
  }
}

export function noteTextFromTx(tx: Tx): string | null {
  for (const o of tx.vout) {
    if (!isOpReturn(o) || isRunestoneOutput(o)) continue;
    const bytes = parseOpReturnData(o.scriptpubkey ?? '');
    if (isValidTextBytes(bytes)) return bytesToUtf8(bytes);
  }
  return null;
}

function asmTokens(asm: string): string[] {
  return asm.trim().split(/\s+/).filter(Boolean);
}

export interface MultisigInfo {
  m: number;
  n: number;
}

function multisigFromAsm(asm: string): MultisigInfo | null {
  if (!asm) return null;
  const tokens = asmTokens(asm);
  const idx = tokens.indexOf('OP_CHECKMULTISIG');
  if (idx > 0) {
    const nums: number[] = [];
    for (let i = 0; i < idx; i++) {
      const t = tokens[i];
      if (t.startsWith('OP_PUSHNUM_')) {
        const n = Number(t.slice('OP_PUSHNUM_'.length));
        if (n >= 1) nums.push(n);
      }
    }
    if (nums.length >= 2) {
      const n = nums[nums.length - 1];
      const m = nums[nums.length - 2];
      if (n >= 2 && m >= 1 && m <= n) return { m, n };
    }
  }
  // Tapscript k-of-n using CHECKSIGADD ... OP_NUMEQUAL.
  if (tokens.includes('OP_CHECKSIGADD') || tokens.some((t) => t === 'OP_NUMEQUAL')) {
    const numIdx = tokens.indexOf('OP_NUMEQUAL');
    if (numIdx > 0) {
      let k: number | null = null;
      const prev = tokens[numIdx - 1];
      if (prev?.startsWith('OP_PUSHNUM_')) k = Number(prev.slice('OP_PUSHNUM_'.length));
      else if (prev?.startsWith('OP_PUSHBYTES_')) {
        const hex = tokens[numIdx] ?? '';
        k = hex ? parseInt(hex, 16) : null;
      }
      const keyCount = tokens.filter((t) => t === 'OP_PUSHBYTES_32' || t === 'OP_PUSHBYTES_33').length;
      if (k != null && keyCount >= 2 && k >= 1 && k <= keyCount) return { m: k, n: keyCount };
    }
  }
  return null;
}

function multisigFromHex(hex: string): MultisigInfo | null {
  if (!hex) return null;
  const ops = parseScript(hex);
  // Legacy / P2WSH CHECKMULTISIG
  for (let i = ops.length - 1; i >= 0; i--) {
    if (ops[i].op === 0xae) {
      const nums: number[] = [];
      for (let j = i - 1; j >= 0 && nums.length < 2; j--) {
        const op = ops[j].op;
        if (op >= 0x51 && op <= 0x60) nums.unshift(op - 0x50);
      }
      if (nums.length >= 2) {
        const m = nums[0];
        const n = nums[1];
        if (n >= 2 && m >= 1 && m <= n) return { m, n };
      }
    }
  }
  // Tapscript CHECKSIGADD
  const numEqIdx = ops.findIndex((o) => o.op === 0x9c);
  if (numEqIdx > 0 && ops.some((o) => o.op === 0xba)) {
    let k: number | null = null;
    const prev = ops[numEqIdx - 1];
    if (prev.op >= 0x51 && prev.op <= 0x60) k = prev.op - 0x50;
    else if (prev.push && prev.data && prev.data.length === 1) k = prev.data[0] ?? null;
    const keyCount = ops.slice(0, numEqIdx).filter((o) => o.push && o.data && (o.data.length === 32 || o.data.length === 33)).length;
    if (k != null && keyCount >= 2 && k >= 1 && k <= keyCount) return { m: k, n: keyCount };
  }
  return null;
}

export function getInputMultisig(txIn: TxIn): MultisigInfo | null {
  if (txIn.inner_witnessscript_asm) {
    const info = multisigFromAsm(txIn.inner_witnessscript_asm);
    if (info) return info;
  }
  if (txIn.inner_redeemscript_asm) {
    const info = multisigFromAsm(txIn.inner_redeemscript_asm);
    if (info) return info;
  }
  const witnessHex = getWitnessScriptHex(txIn);
  if (witnessHex) {
    const info = multisigFromHex(witnessHex);
    if (info) return info;
  }
  if (isTaproot(txIn.prevout)) {
    const tap = getTaprootSpendItems(txIn);
    if (tap) {
      const info = multisigFromHex(tap.scriptHex);
      if (info) return info;
    }
  }
  const legacy = getLegacyRedeemHex(txIn);
  if (legacy) {
    const info = multisigFromHex(legacy);
    if (info) return info;
  }
  if (txIn.scriptsig_asm && txIn.prevout && scriptTypeOf(txIn.prevout) === 'p2sh') {
    const info = multisigFromAsm(txIn.scriptsig_asm);
    if (info) return info;
  }
  return null;
}

export function spendScriptAsm(txIn: TxIn): string {
  const parts: string[] = [];
  if (txIn.inner_witnessscript_asm) parts.push(txIn.inner_witnessscript_asm);
  if (txIn.inner_redeemscript_asm) parts.push(txIn.inner_redeemscript_asm);
  const tap = getTaprootSpendItems(txIn);
  if (tap) {
    const hex = tap.scriptHex;
    if (hex && !tap.scriptHex.startsWith('20') /* key-path only has one item */) {
      // We avoid asm conversion for huge scripts unless needed; byte checks cover shapes.
    }
  }
  return parts.join(' ');
}

/** Does an input spend a 2-of-2 P2WSH script? */
export function is2of2P2WSH(txIn: TxIn): boolean {
  if (!isP2WSH(txIn.prevout)) return false;
  const info = getInputMultisig(txIn);
  return !!info && info.m === 2 && info.n === 2;
}

function hasKeyPushCount(ops: ScriptOp[], min: number): boolean {
  let count = 0;
  for (const op of ops) {
    if (op.push && op.data && (op.data.length === 32 || op.data.length === 33)) count += 1;
  }
  return count >= min;
}

/**
 * Lightning script shapes:
 * - to_local: OP_IF <rev key> OP_ELSE <delay> OP_CSV OP_DROP <key> OP_ENDIF OP_CHECKSIG
 * - to_remote with anchors: <key> OP_CHECKSIGVERIFY 1 OP_CSV
 * - anchor-style output: <key> OP_CHECKSIG OP_IFDUP OP_NOTIF <n> OP_CSV OP_ENDIF
 * - HTLC: hash160/hash256, equal, a time opcode, 3+ keys
 */
export function isLightningScriptShape(txIn: TxIn): boolean {
  const prev = txIn.prevout;
  if (!prev) return false;
  const prevHex = (prev.scriptpubkey ?? '').toLowerCase();
  // Pay-to-anchor (51024e73) is handled separately as "Fee push (anchor)".
  if (prevHex.startsWith('51024e73') || scriptTypeOf(prev) === 'anchor') return false;

  const asm = spendScriptAsm(txIn);
  const scriptHex = getExecutedScriptHex(txIn);
  const ops = scriptHex ? parseScript(scriptHex) : [];
  const opSet = new Set(ops.map((o) => o.op));
  const asmHas = (s: string) => asm.includes(s);

  const hasCsv = opSet.has(0xb2) || asmHas('OP_CSV') || asmHas('OP_CHECKSEQUENCEVERIFY');
  const hasCltv = opSet.has(0xb1) || asmHas('OP_CLTV') || asmHas('OP_CHECKLOCKTIMEVERIFY');
  const hasDrop = opSet.has(0x75) || asmHas('OP_DROP');
  const hasChecksig = opSet.has(0xac) || asmHas('OP_CHECKSIG');
  const hasChecksigVerify = opSet.has(0xad) || asmHas('OP_CHECKSIGVERIFY');
  const hasIfDup = opSet.has(0x73) || asmHas('OP_IFDUP');
  const hasNotIf = opSet.has(0x64) || asmHas('OP_NOTIF');
  const hasHash =
    opSet.has(0xa9) ||
    opSet.has(0xa8) ||
    opSet.has(0xaa) ||
    asmHas('OP_HASH160') ||
    asmHas('OP_SHA256') ||
    asmHas('OP_HASH256');
  const hasEqual = opSet.has(0x87) || opSet.has(0x88) || asmHas('OP_EQUAL') || asmHas('OP_EQUALVERIFY');

  // to_local: OP_IF <revocation key> OP_ELSE <delay> OP_CSV OP_DROP <key> OP_ENDIF OP_CHECKSIG.
  // The final CHECKSIG outside the IF/ENDIF block is what separates this from
  // ordinary time-locked swap scripts.
  if (scriptHex && ops.length > 0) {
    const elseIdx = ops.findIndex((o) => o.op === 0x67);
    const endifIdx = ops.findIndex((o) => o.op === 0x68);
    const startsWithIf = ops[0].op === 0x63;
    const endsWithChecksig = ops[ops.length - 1].op === 0xac;
    const csvInElse =
      elseIdx >= 0 &&
      endifIdx > elseIdx &&
      ops.slice(elseIdx, endifIdx).some((o) => o.op === 0xb2);
    if (startsWithIf && elseIdx > 0 && endifIdx > elseIdx && endsWithChecksig && csvInElse && hasDrop) {
      return true;
    }
  }
  // to_remote with anchors: <key> OP_CHECKSIGVERIFY 1 OP_CSV.
  if (scriptHex && ops.length >= 4) {
    const len = ops.length;
    const last = ops[len - 1].op;
    const before = ops[len - 2].op;
    const before2 = ops[len - 3].op;
    if (last === 0xb2 && (before === 0x51 || before === 0x01) && (before2 === 0xad || hasChecksigVerify)) {
      return true;
    }
  }
  // anchor-style: <key> OP_CHECKSIG OP_IFDUP OP_NOTIF <n> OP_CSV OP_ENDIF.
  if (hasChecksig && hasIfDup && hasNotIf && hasCsv && opSet.has(0x68)) return true;
  // HTLC shape: hash, equal, a time opcode and 3 or more keys.
  if (hasHash && hasEqual && (hasCsv || hasCltv) && hasKeyPushCount(ops, 3)) return true;
  // Fallback for asm-only shapes (no executed script hex available).
  if (!scriptHex && asm) {
    const keyMatches = asm.match(/OP_PUSHBYTES_(32|33)/g) ?? [];
    if (hasChecksigVerify && asm.includes('OP_CSV')) return true;
    if (asm.includes('OP_IFDUP') && asm.includes('OP_NOTIF') && asm.includes('OP_CSV')) return true;
    if (asm.includes('OP_HASH160') && asm.includes('OP_EQUAL') && keyMatches.length >= 3 && asm.includes('OP_CSV')) {
      return true;
    }
  }
  return false;
}

export function isBareMultisigOutput(o: TxOut): boolean {
  const t = scriptTypeOf(o);
  if (t === 'multisig') return true;
  const hex = (o.scriptpubkey ?? '').toLowerCase();
  if (!hex) return false;
  const ops = parseScript(hex);
  if (ops.length < 4) return false;
  const first = ops[0].op;
  const last = ops[ops.length - 1].op;
  const secondLast = ops[ops.length - 2].op;
  if (first < 0x51 || first > 0x60) return false;
  if (last !== 0xae) return false;
  if (secondLast < 0x51 || secondLast > 0x60) return false;
  return true;
}

export interface TimelockInfo {
  waitSeconds?: number;
  advanceDateTs?: number;
  waitLabel?: string;
}

function pushNumber(ops: ScriptOp[], index: number): number | null {
  const op = ops[index];
  if (!op) return null;
  if (op.op >= 0x51 && op.op <= 0x60) return op.op - 0x50;
  if (op.op === 0) return 0;
  if (op.push && op.data) {
    let v = 0;
    for (let i = 0; i < op.data.length; i++) v |= (op.data[i] ?? 0) << (8 * i);
    return v;
  }
  return null;
}

function waitSecondsFromSequence(seq: number): number {
  const value = seq & 0xffff;
  if (seq & 0x400000) return value * 512; // time-based, 512s units
  return value * 600; // block-based, about 10 minutes per block
}

function parseCsvCandidates(ops: ScriptOp[]): number[] {
  const vals: number[] = [];
  for (let i = 1; i < ops.length; i++) {
    if (ops[i].op === 0xb2) {
      const v = pushNumber(ops, i - 1);
      if (v != null) vals.push(v);
    }
  }
  return vals;
}

function parseCltvCandidates(ops: ScriptOp[]): number[] {
  const vals: number[] = [];
  for (let i = 1; i < ops.length; i++) {
    if (ops[i].op === 0xb1) {
      const v = pushNumber(ops, i - 1);
      if (v != null) vals.push(v);
    }
  }
  return vals;
}

/** Only count a time lock when the spend actually used it. */
export function getTimelockInfo(tx: Tx, nowSec = Math.floor(Date.now() / 1000)): TimelockInfo | null {
  const version = tx.version ?? 1;
  const blockTime = tx.status?.block_time ?? null;
  const confirmed = !!tx.status?.confirmed;
  const blockHeight = tx.status?.block_height ?? null;

  // Lightning commitment parcels carry obscured lock time / sequence counters.
  // The low 24 bits are a secret counter, never a real date or wait.
  const obscuredCommitment =
    Math.floor((tx.locktime ?? 0) / 0x1000000) === 0x20 &&
    tx.vin.some((v) => Math.floor((v.sequence ?? 0) / 0x1000000) === 0x80);

  // 1. Relative wait in the input counter itself (BIP 68).
  for (const txIn of tx.vin) {
    const seq = txIn.sequence ?? 0xffffffff;
    if (version >= 2 && seq > 0 && seq < 0x80000000 && (seq & 0xffff) > 0) {
      return { waitSeconds: waitSecondsFromSequence(seq) };
    }
  }

  // 2. Script OP_CSV / OP_CLTV that was met by this spend.
  for (const txIn of tx.vin) {
    const scriptHex = getExecutedScriptHex(txIn);
    if (scriptHex) {
      const ops = parseScript(scriptHex);
      const csvVals = parseCsvCandidates(ops);
      const seq = txIn.sequence ?? 0xffffffff;
      const seqValue = seq & 0xffff;
      const seqEnabled = version >= 2 && seq < 0x80000000;
      for (const v of csvVals) {
        if (!seqEnabled) continue;
        if (v > 0 && (v & 0xffff) <= seqValue) {
          // If the script value itself carries a time bit, use its own units.
          const secs = v & 0x400000 ? waitSecondsFromSequence(v) : v * 600;
          return { waitSeconds: secs };
        }
      }
      const cltvVals = parseCltvCandidates(ops);
      for (const v of obscuredCommitment ? [] : cltvVals) {
        if (v <= 0) continue;
        if (v >= 500000000) {
          const ok = tx.locktime >= v && (!confirmed || !blockTime || v <= blockTime) && v <= nowSec;
          if (ok) {
            const farPast = !confirmed || !blockTime || blockTime - v >= 86400;
            if (farPast) return { advanceDateTs: v };
          }
        } else if (tx.locktime >= v) {
          // Block-height lock. Only call it "prepared in advance" when far behind the block.
          if (
            !confirmed ||
            !blockHeight ||
            blockHeight - v >= 1440
          ) {
            return { advanceDateTs: v >= 500000000 ? v : undefined, waitLabel: v < 500000000 ? `${v} blocks` : undefined };
          }
        }
      }
    }
    // asm fallback for CSV/CLTV (fixtures with asm only)
    const asm = spendScriptAsm(txIn);
    if (asm) {
      if (/OP_PUSHNUM_[1-9]\d*\s+OP_(CSV|CHECKSEQUENCEVERIFY)/.test(asm)) {
        if (version >= 2) {
          const seq = txIn.sequence ?? 0xffffffff;
          const seqValue = seq & 0xffff;
          const m = /OP_PUSHNUM_(\d+)\s+OP_(?:CSV|CHECKSEQUENCEVERIFY)/g;
          let match: RegExpExecArray | null;
          while ((match = m.exec(asm))) {
            const v = Number(match[1]);
            if (seq < 0x80000000 && v > 0 && v <= seqValue) return { waitSeconds: v * 600 };
          }
        }
      }
      if (/OP_PUSHNUM_[1-9]\d*\s+OP_(CLTV|CHECKLOCKTIMEVERIFY)/.test(asm)) {
        const m = /OP_PUSHNUM_(\d+)\s+OP_(?:CLTV|CHECKLOCKTIMEVERIFY)/.exec(asm);
        if (m) {
          const v = Number(m[1]);
          if (tx.locktime >= v) return { advanceDateTs: undefined, waitLabel: `${v} blocks` };
        }
      }
    }
  }

  // 3. Time-based lock time on the transaction itself, only when far in the past.
  if (!obscuredCommitment && tx.locktime >= 500000000) {
    const ref = confirmed && blockTime ? blockTime : nowSec;
    if (tx.locktime < ref && ref - tx.locktime >= 86400) {
      return { advanceDateTs: tx.locktime };
    }
  }

  return null;
}

export function isReplaceable(tx: Tx): boolean {
  if (tx.status?.confirmed) return false;
  return tx.vin.some((v) => (v.sequence ?? 0xffffffff) < 0xfffffffe);
}

export function unixToBlockTime(tx: Tx): number | null {
  return tx.status?.block_time ?? null;
}

export function estimatedDateFromBlockTime(tx: Tx): number {
  return tx.status?.block_time ?? Math.floor(Date.now() / 1000);
}
