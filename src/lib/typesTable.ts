import { COPY } from './copy';

export type TypeGroup = 'special' | 'ln' | 'token' | 'data' | 'pay' | 'other';
export type Confidence = 'sure' | 'likely' | 'maybe' | 'none';

export interface TypeDefinition {
  id: string;
  order: number;
  name: string;
  group: TypeGroup;
  confidence: Confidence;
  rule: string;
  pattern: string;
  tint: string;
  ink: string;
  icon: string;
  example?: { txid: string; height: number };
}

const BASE: Array<{
  id: string;
  group: TypeGroup;
  confidence: Confidence;
  tint: string;
  ink: string;
  icon: string;
  example?: { txid: string; height: number };
}> = [
  { id: 'coinbase', group: 'special', confidence: 'sure', tint: '#FBE7B5', ink: '#8A5A00', icon: 'reward', example: { txid: 'b61bb7fcb8adb76197be94c72b551073c13e5086204a4a57745489108bdaad62', height: 979516 } },
  { id: 'ln-force-close', group: 'ln', confidence: 'likely', tint: '#FBEBC0', ink: '#7A5A00', icon: 'bolt', example: { txid: '0efcf3b02f7ce386e56020c992436a8728674a3a4ce05b1d914187be6a04fc03', height: 979100 } },
  { id: 'ln-sweep', group: 'ln', confidence: 'likely', tint: '#FBEBC0', ink: '#7A5A00', icon: 'boltDown', example: { txid: '1cfc2ed9490a9bafd1aaf240646767cbc5fa438d3e0031f0f8b2751e1199aea5', height: 979516 } },
  { id: 'runes', group: 'token', confidence: 'sure', tint: '#ECE9E1', ink: '#57534A', icon: 'rune', example: { txid: '98d5de3a84b62f349a77b8252b69d917b957c0792e05c6290b15179d4ba85b8b', height: 979516 } },
  { id: 'brc20', group: 'token', confidence: 'sure', tint: '#ECE9E1', ink: '#57534A', icon: 'tag', example: { txid: '47a003685edb360cdf08c49fcd4b2bcb7c5fa32e8ae98518baf586ba8d1473d7', height: 979516 } },
  { id: 'inscription', group: 'token', confidence: 'sure', tint: '#ECE9E1', ink: '#57534A', icon: 'image', example: { txid: 'c1e2b13fb2cffa6868959bcceb2eb2704ec367767b03008adb083f8db9e6a923', height: 979516 } },
  { id: 'data-multisig', group: 'data', confidence: 'likely', tint: '#E9E4D8', ink: '#5D5647', icon: 'database', example: { txid: '56519aa5351f6b5a41b23253bed23592867988c344b1b3bef5b185200722aea2', height: 900000 } },
  { id: 'anchor-bump', group: 'special', confidence: 'sure', tint: '#D7EFE7', ink: '#0E6B4E', icon: 'anchor', example: { txid: '68384709bcf7e20c867e32d1eba5e96acc384307ca1c7dab8cb5bac371ae4adb', height: 979000 } },
  { id: 'coinjoin', group: 'special', confidence: 'likely', tint: '#E6E1F7', ink: '#4C3A9B', icon: 'mix', example: { txid: 'ea8a364a073a79c49a1afcc9453fb323ac31300e586188174c6855cf67e22991', height: 979516 } },
  { id: 'dust-spray', group: 'special', confidence: 'likely', tint: '#F7E2D6', ink: '#8B4513', icon: 'dots', example: { txid: 'e57c6283e5db8543a474edbf0f139aa7dab1e3f0f975a8323295dfb446dfa309', height: 979516 } },
  { id: 'split', group: 'pay', confidence: 'likely', tint: '#DCE8FB', ink: '#1F5FD1', icon: 'split', example: { txid: '6c3cb5874ba8362e9f4397deb216963a80efb858c985915e0c8fc5baaa5ce5f8', height: 979516 } },
  { id: 'batch', group: 'pay', confidence: 'sure', tint: '#DCE8FB', ink: '#1F5FD1', icon: 'stack', example: { txid: '5c6067dc7d298064a9aac4ec2490e51745919f48e5d4974c7e8defb5613968e1', height: 979516 } },
  { id: 'consolidation', group: 'pay', confidence: 'sure', tint: '#DCE8FB', ink: '#1F5FD1', icon: 'fold', example: { txid: 'f29d1794e474597db39636ea3e9358a0789525d0ba043fdd272b4a7c57d7618f', height: 979516 } },
  { id: 'ln-coop', group: 'ln', confidence: 'maybe', tint: '#FBEBC0', ink: '#7A5A00', icon: 'boltSoft', example: { txid: '2aa0a3acaa72083c9a8148bebe5399035870cd76986bce86d7097d54c6c217d4', height: 979516 } },
  { id: 'self-transfer', group: 'pay', confidence: 'likely', tint: '#DCE8FB', ink: '#1F5FD1', icon: 'loop', example: { txid: 'f944b4654f3f42ccd0c309ab1822350828bdfc58931bfae26597bb31c62a84f8', height: 979516 } },
  { id: 'note', group: 'data', confidence: 'sure', tint: '#E9E4D8', ink: '#5D5647', icon: 'note', example: { txid: '083ea26eff7d5139e6b96c05c2d3f9ee43883c956e8de82ba0bbff87275d29d7', height: 979515 } },
  { id: 'tiny', group: 'pay', confidence: 'sure', tint: '#DCE8FB', ink: '#1F5FD1', icon: 'coin', example: { txid: 'f0d7e7a8af4a5fc21f77514452cc957174b746f5a7312be3975951c40d40daa3', height: 979516 } },
  { id: 'single', group: 'pay', confidence: 'sure', tint: '#DCE8FB', ink: '#1F5FD1', icon: 'box', example: { txid: '09ffecd5a19ee9e4997f54eaf45b5d9da6535a3f8124eb55c555cc5363ea9ad2', height: 979516 } },
  { id: 'payment', group: 'pay', confidence: 'sure', tint: '#DCE8FB', ink: '#1F5FD1', icon: 'send', example: { txid: 'e87a9ab9ba5f1f035a796305d4db81a43d10013cb876c948f7ab546f9458fa95', height: 979516 } },
  { id: 'unknown', group: 'other', confidence: 'none', tint: '#F3DEDA', ink: '#9A3A2E', icon: 'question' },
];

export const TYPES: TypeDefinition[] = BASE.map((b, i) => {
  const copy = COPY.types[b.id];
  return {
    ...b,
    order: i + 1,
    name: copy?.name ?? b.id,
    rule: copy?.rule ?? '',
    pattern: copy?.pattern ?? '',
  };
});

export const TYPES_BY_ID: Record<string, TypeDefinition> = Object.fromEntries(TYPES.map((t) => [t.id, t]));

export const BADGES: Array<{ id: string; name: string; rule: string; icon: string }> = [
  { id: 'note', name: COPY.badges.note.name, rule: COPY.badges.note.rule, icon: 'note' },
  { id: 'multisig', name: COPY.badges.multisig.name, rule: COPY.badges.multisig.rule, icon: 'keys' },
  { id: 'timelock', name: COPY.badges.timelock.name, rule: COPY.badges.timelock.rule, icon: 'clock' },
  { id: 'cpfp', name: COPY.badges.cpfp.name, rule: COPY.badges.cpfp.rule, icon: 'push' },
  { id: 'rbf', name: COPY.badges.rbf.name, rule: COPY.badges.rbf.rule, icon: 'replace' },
  { id: 'fee-over', name: COPY.badges['fee-over'].name, rule: COPY.badges['fee-over'].rule, icon: 'alert' },
  { id: 'big', name: COPY.badges.big.name, rule: COPY.badges.big.rule, icon: 'whale' },
];

export const BADGES_BY_ID: Record<string, { id: string; name: string; rule: string; icon: string }> = Object.fromEntries(
  BADGES.map((b) => [b.id, b]),
);

// Small single-stroke icons, one path each (viewBox 0 0 24 24).
export const ICON_PATHS: Record<string, string> = {
  reward: 'M12 3l2.5 5 5.5.8-4 3.9.9 5.5L12 15.6 7.1 18.2 8 12.7 4 8.8 9.5 8z',
  bolt: 'M13 2L4 14h6l-1 8 9-12h-6z',
  boltDown: 'M13 2L4 14h6l-1 8 9-12h-6zM5 21h14',
  boltSoft: 'M13 2L4 14h6l-1 8 9-12h-6z',
  rune: 'M12 3l7 5-7 13L5 8zM5 8h14M12 3v18',
  tag: 'M20 12l-8 8-8-8 8-8h8zM15 9h.01',
  image: 'M4 5h16v14H4zM4 16l4-4 4 4 3-3 5 5M9 9h.01',
  database: 'M5 6c0-2 14-2 14 0s-14 2-14 0zM5 6v6c0 2 14 2 14 0V6M5 12v6c0 2 14 2 14 0v-6',
  anchor: 'M12 8a2 2 0 100-4 2 2 0 000 4zM12 8v13M5 13H2a10 10 0 0020 0h-3',
  mix: 'M4 7h4l8 10h4M4 17h4l8-10h4M17 4l3 3-3 3M17 14l3 3-3 3',
  dots: 'M6 8h.01M12 6h.01M18 8h.01M7 14h.01M12 12h.01M17 14h.01M11 18h.01',
  split: 'M12 4v6M12 10l-5 5M12 10l5 5M5 19h.01M12 19h.01M19 19h.01',
  stack: 'M4 8l8-4 8 4-8 4zM4 12l8 4 8-4M4 16l8 4 8-4',
  fold: 'M4 6h16M4 12h16M8 18h8M12 15l-4 3 4 3M12 15l4 3-4 3',
  loop: 'M7 7h10a4 4 0 010 8H9M7 7l3-3M7 7l3 3',
  note: 'M6 3h12v18H6zM9 8h6M9 12h6M9 16h4',
  coin: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v10M9 9.5c0-1 1.3-1.5 3-1.5s3 .5 3 1.5-1.3 1.5-3 2-3 1-3 2 1.3 1.5 3 1.5 3-.5 3-1.5',
  box: 'M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8',
  send: 'M3 11l18-7-7 18-3-8z',
  question: 'M9 9a3 3 0 116 0c0 2-3 2.5-3 5M12 18h.01',
  keys: 'M14 10a4 4 0 10-3.9 4L8 16H6v2H4v2h5l2-2v-2h2l1-1a4 4 0 000 5z',
  clock: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3 2',
  push: 'M12 19V5M6 11l6-6 6 6',
  replace: 'M4 8h13l-3-3M20 16H7l3 3',
  alert: 'M12 3l10 18H2zM12 9v5M12 17h.01',
  whale: 'M3 12c2-4 6-6 11-5 4 1 6 3 7 6-2 4-6 6-11 5-4-1-6-2-7-6zM7 12h.01',
  truck: 'M2 7h11v8H2zM13 10h4l3 3v2h-7zM6 18a2 2 0 100-4 2 2 0 000 4zM17 18a2 2 0 100-4 2 2 0 000 4z',
};
