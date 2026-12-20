export interface BlockExtras {
  medianFee?: number;
  totalFees?: number;
  reward?: number;
  avgFee?: number;
  avgFeeRate?: number;
  feeRange?: number[];
  virtualSize?: number;
  totalOutputAmt?: number;
  totalInputs?: number;
  totalOutputs?: number;
  pool?: { id: number; name: string; slug: string };
}

export interface Block {
  id: string;
  height: number;
  version?: number;
  timestamp: number;
  tx_count: number;
  size?: number;
  weight?: number;
  mediantime?: number;
  previousblockhash?: string;
  bits?: number;
  difficulty?: number;
  extras?: BlockExtras;
}

export interface TxOut {
  scriptpubkey: string;
  scriptpubkey_asm?: string;
  scriptpubkey_type?: string;
  scriptpubkey_address?: string;
  value: number;
}

export interface TxIn {
  txid: string | null;
  vout: number;
  prevout: TxOut | null;
  scriptsig?: string;
  scriptsig_asm?: string;
  witness?: string[];
  is_coinbase?: boolean;
  sequence: number;
  inner_redeemscript_asm?: string;
  inner_witnessscript_asm?: string;
}

export interface TxStatus {
  confirmed: boolean;
  block_height?: number;
  block_hash?: string;
  block_time?: number;
}

export interface Tx {
  txid: string;
  version?: number;
  locktime: number;
  vin: TxIn[];
  vout: TxOut[];
  size?: number;
  weight: number;
  fee: number;
  status?: TxStatus;
}

export interface BlockSummaryRow {
  txid: string;
  fee: number;
  vsize: number;
  rate?: number;
  value?: number;
}

export interface MempoolBlock {
  blockSize?: number;
  blockVSize: number;
  nTx: number;
  totalFees: number;
  medianFee: number;
  feeRange?: number[];
  transactions?: TxSummary[];
}

export interface TxSummary {
  txid: string;
  fee: number;
  vsize: number;
  value?: number;
  rate?: number;
  time?: number;
}

export interface FeesRecommended {
  fastestFee: number;
  halfHourFee: number;
  hourFee: number;
  economyFee?: number;
  minimumFee?: number;
}

export interface DifficultyAdjustment {
  progressPercent?: number;
  difficultyChange?: number;
  estimatedRetargetDate?: number;
  remainingBlocks?: number;
  remainingTime?: number;
  previousRetarget?: number;
  nextRetargetHeight?: number;
  timeAvg?: number;
}

export interface Tip {
  height: number;
  hash: string;
  timestamp: number;
}

export interface Outspend {
  spent: boolean;
  txid?: string;
  vin?: number;
}

export interface AddressStats {
  txCount: number;
  fundedTxoCount: number;
}

export interface AddressChainStats {
  fundedTxoCount: number;
  fundedTxoSum: number;
  spentTxoCount: number;
  spentTxoSum: number;
  txCount: number;
}

export interface AddressInfo {
  address: string;
  chain: AddressChainStats;
  mempool: AddressChainStats;
}

export interface AddressUtxo {
  txid: string;
  vout: number;
  value: number;
  status?: TxStatus;
}

export interface AddressUtxoResult {
  utxos: AddressUtxo[];
  unavailable: boolean;
}

export interface HistoricalPriceResult {
  price: number; // 0 means no price on record
}

export interface RbfInfo {
  rbf?: boolean;
  replaces?: string[];
  replacements?: string[];
}

export interface Moment {
  name: string;
  ts: number;
  tz: string;
  height: number;
  hash: string;
}

export interface LiveState {
  status: 'connecting' | 'live' | 'polling' | 'offline';
  exampleMode: boolean;
  loaded: boolean;
  tip: Block | null;
  recentBlocks: Block[];
  projected: MempoolBlock[];
  recentTxs: TxSummary[];
  projectedTxs: TxSummary[];
  mempool: { count: number; vsize: number } | null;
  price: number | null;
  priceSource: string | null;
  feesRecommended: FeesRecommended | null;
  difficulty: DifficultyAdjustment | null;
  lastUpdated: number;
  newBlockSeq: number;
  lastNewBlock: { height: number; txCount: number } | null;
  error: string | null;
}
