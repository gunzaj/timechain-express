import { COPY, fillCopy } from './copy';
import { TIME } from './timeCopy';
import { gapLabel, momentStamp, priceLabel, subsidyLabel } from './timeMachine';
import {
  formatInt,
  formatUtcStamp,
} from './format';

export const CARD_W = 900;
export const CARD_H = 1200;

export interface CardInput {
  name: string;
  height: number;
  hash: string;
  tz: string;
  blockTs: number;
  gapSeconds: number;
  priceEur: number | null;
}

const DEFAULT_COLORS = {
  paper: '#FBF7EF',
  card: '#FFFDF8',
  cardHi: '#FFFEFB',
  cardLo: '#FEFBF4',
  ink: '#1E2A3A',
  soft: '#4F5B69',
  line: '#DCCFB8',
  kraft: '#E3C79B',
  kraftEdge: '#B98D52',
  kraftLight: '#EBD6B2',
  kraftMid: '#D6A965',
  kraftDark: '#B8742F',
  red: '#C9372C',
  cab: '#F2C14E',
  cabEdge: '#B98A2A',
  glass: '#CBE7F5',
  tire: '#26313F',
};

const COLORS = { ...DEFAULT_COLORS };

function token(css: CSSStyleDeclaration, name: string, fallback: string): string {
  const value = css.getPropertyValue(name).trim();
  return value || fallback;
}

function syncPaletteFromTheme(): void {
  Object.assign(COLORS, DEFAULT_COLORS);
  if (typeof document === 'undefined') return;
  const css = getComputedStyle(document.documentElement);
  COLORS.paper = token(css, '--paper', DEFAULT_COLORS.paper);
  COLORS.card = token(css, '--card', DEFAULT_COLORS.card);
  COLORS.cardHi = token(css, '--card-hi', DEFAULT_COLORS.cardHi);
  COLORS.cardLo = token(css, '--card-lo', DEFAULT_COLORS.cardLo);
  COLORS.ink = token(css, '--ink', DEFAULT_COLORS.ink);
  COLORS.soft = token(css, '--ink-soft', DEFAULT_COLORS.soft);
  COLORS.line = token(css, '--line', DEFAULT_COLORS.line);
}

const FONT_HEAD = '"Bricolage Grotesque", "Trebuchet MS", sans-serif';
const FONT_BODY = '"Figtree", "Helvetica Neue", Arial, sans-serif';
const FONT_MONO = '"JetBrains Mono", "Courier New", monospace';

function roundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

function drawWrapped(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  align: 'center' | 'left' = 'center',
): number {
  const words = text.split(' ');
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  let yy = y;
  for (const l of lines) {
    ctx.fillText(l, cx, yy);
    yy += lineHeight;
  }
  return yy;
}

function fitText(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  y: number,
  maxWidth: number,
  maxSize: number,
  minSize: number,
  weight: number | string,
  family: string,
): void {
  let size = maxSize;
  ctx.font = `${weight} ${size}px ${family}`;
  while (size > minSize && ctx.measureText(text).width > maxWidth) {
    size -= 2;
    ctx.font = `${weight} ${size}px ${family}`;
  }
  if (ctx.measureText(text).width > maxWidth) {
    let trimmed = text;
    while (trimmed.length > 1 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
      trimmed = trimmed.slice(0, -1);
    }
    text = `${trimmed}…`;
  }
  ctx.fillText(text, cx, y);
}

function drawTruck(ctx: CanvasRenderingContext2D, cy: number): void {
  const groundY = cy + 168;

  // soft shadow beneath the truck
  ctx.save();
  ctx.fillStyle = 'rgba(30, 42, 58, 0.09)';
  ctx.beginPath();
  ctx.ellipse(452, groundY + 10, 330, 15, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // road band
  const roadGrad = ctx.createLinearGradient(0, groundY - 18, 0, groundY + 18);
  roadGrad.addColorStop(0, '#F7F0E3');
  roadGrad.addColorStop(1, '#EDE2CE');
  roundedRect(ctx, 74, groundY - 18, 756, 36, 18);
  ctx.fillStyle = roadGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 253, 248, 0.9)';
  ctx.lineWidth = 3;
  ctx.setLineDash([20, 18]);
  ctx.beginPath();
  ctx.moveTo(110, groundY);
  ctx.lineTo(796, groundY);
  ctx.stroke();
  ctx.setLineDash([]);

  // speed lines behind
  ctx.strokeStyle = COLORS.kraftEdge;
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  for (let i = 0; i < 3; i += 1) {
    const yy = cy - 58 + i * 42;
    ctx.beginPath();
    ctx.moveTo(58, yy);
    ctx.lineTo(108 - i * 8, yy);
    ctx.stroke();
  }

  // cargo box
  const bx = 148;
  const by = cy - 112;
  const bw = 402;
  const bh = 214;

  // cargo shadow + kraft body
  roundedRect(ctx, bx + 4, by + 7, bw, bh, 18);
  ctx.fillStyle = 'rgba(30, 42, 58, 0.08)';
  ctx.fill();
  const cargoGrad = ctx.createLinearGradient(0, by, 0, by + bh);
  cargoGrad.addColorStop(0, '#EDD5AC');
  cargoGrad.addColorStop(1, '#DDBD8A');
  roundedRect(ctx, bx, by, bw, bh, 18);
  ctx.fillStyle = cargoGrad;
  ctx.fill();
  ctx.strokeStyle = COLORS.kraftEdge;
  ctx.lineWidth = 7;
  ctx.stroke();

  // inner light panel
  roundedRect(ctx, bx + 13, by + 13, bw - 26, bh - 26, 11);
  ctx.fillStyle = '#FBF1DE';
  ctx.fill();
  ctx.strokeStyle = '#C9A56E';
  ctx.lineWidth = 3;
  ctx.stroke();

  // panel bolts
  ctx.fillStyle = COLORS.kraftEdge;
  for (const [px, py] of [
    [bx + 24, by + 24],
    [bx + bw - 24, by + 24],
    [bx + 24, by + bh - 24],
    [bx + bw - 24, by + bh - 24],
  ]) {
    ctx.beginPath();
    ctx.arc(px, py, 2.4, 0, Math.PI * 2);
    ctx.fill();
  }

  // parcels inside the cargo box (bigger ones at the back)
  const parcels: Array<[number, number, number, number, string]> = [
    [bx + 24, by + 104, 94, 86, COLORS.kraftMid],
    [bx + 124, by + 72, 116, 118, COLORS.kraftLight],
    [bx + 246, by + 110, 64, 80, COLORS.kraftDark],
    [bx + 316, by + 84, 64, 106, COLORS.kraftLight],
    [bx + 246, by + 26, 64, 78, COLORS.kraftMid],
    [bx + 316, by + 22, 64, 56, COLORS.kraftMid],
    [bx + 124, by + 22, 116, 44, COLORS.kraftMid],
  ];
  for (const [x, y, w, h, fill] of parcels) {
    roundedRect(ctx, x + 1.5, y + 2, w, h, 7);
    ctx.fillStyle = 'rgba(30, 42, 58, 0.07)';
    ctx.fill();
    roundedRect(ctx, x, y, w, h, 7);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = 'rgba(110, 74, 28, 0.45)';
    ctx.lineWidth = 3;
    ctx.stroke();
    // top-edge highlight
    ctx.strokeStyle = 'rgba(255, 253, 248, 0.4)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x + 8, y + 5);
    ctx.lineTo(x + w - 8, y + 5);
    ctx.stroke();
    // tape strip
    ctx.strokeStyle = 'rgba(255, 253, 248, 0.7)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(x + w / 2, y + 3);
    ctx.lineTo(x + w / 2, y + Math.min(h - 3, 22));
    ctx.stroke();
  }
  // rushed label on the dark parcel
  roundedRect(ctx, bx + 249, by + 141, 58, 20, 6);
  ctx.fillStyle = COLORS.red;
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 10.5px ${FONT_BODY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(COPY.depot.tierNames.rushed.toUpperCase(), bx + 278, by + 152);

  // cab shadow
  ctx.save();
  ctx.fillStyle = 'rgba(30, 42, 58, 0.08)';
  ctx.beginPath();
  ctx.ellipse(660, groundY + 4, 88, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // cab body
  const cabGrad = ctx.createLinearGradient(0, cy - 76, 0, cy + 102);
  cabGrad.addColorStop(0, '#F9D673');
  cabGrad.addColorStop(1, '#EDB93F');
  ctx.beginPath();
  ctx.moveTo(566, cy + 102);
  ctx.lineTo(566, cy - 42);
  ctx.quadraticCurveTo(568, cy - 74, 602, cy - 76);
  ctx.lineTo(654, cy - 76);
  ctx.quadraticCurveTo(678, cy - 72, 696, cy - 44);
  ctx.lineTo(738, cy + 24);
  ctx.quadraticCurveTo(744, cy + 38, 744, cy + 62);
  ctx.lineTo(744, cy + 102);
  ctx.closePath();
  ctx.fillStyle = cabGrad;
  ctx.fill();
  ctx.strokeStyle = COLORS.cabEdge;
  ctx.lineWidth = 7;
  ctx.stroke();

  // roof light bar
  roundedRect(ctx, 628, cy - 88, 42, 9, 4.5);
  ctx.fillStyle = '#F9E39B';
  ctx.fill();
  ctx.strokeStyle = COLORS.cabEdge;
  ctx.lineWidth = 3;
  ctx.stroke();

  // window
  const glassGrad = ctx.createLinearGradient(604, cy - 50, 704, cy + 18);
  glassGrad.addColorStop(0, '#E6F5FC');
  glassGrad.addColorStop(0.55, '#C5E6F6');
  glassGrad.addColorStop(1, '#B2DAF0');
  ctx.beginPath();
  ctx.moveTo(604, cy - 50);
  ctx.lineTo(652, cy - 50);
  ctx.quadraticCurveTo(664, cy - 48, 672, cy - 32);
  ctx.lineTo(704, cy + 18);
  ctx.lineTo(604, cy + 18);
  ctx.closePath();
  ctx.fillStyle = glassGrad;
  ctx.fill();
  ctx.strokeStyle = COLORS.cabEdge;
  ctx.lineWidth = 5;
  ctx.stroke();

  // window reflection
  ctx.beginPath();
  ctx.moveTo(616, cy - 44);
  ctx.lineTo(640, cy - 44);
  ctx.lineTo(622, cy + 12);
  ctx.lineTo(608, cy + 12);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.fill();

  // door handle / seam
  ctx.strokeStyle = COLORS.cabEdge;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(594, cy - 2);
  ctx.lineTo(594, cy + 102);
  ctx.stroke();
  ctx.fillStyle = COLORS.ink;
  roundedRect(ctx, 650, cy + 36, 34, 10, 5);
  ctx.fill();

  // side mirror
  ctx.beginPath();
  ctx.moveTo(566, cy - 40);
  ctx.lineTo(552, cy - 34);
  ctx.lineTo(552, cy - 18);
  ctx.lineTo(566, cy - 14);
  ctx.closePath();
  ctx.fillStyle = '#F2C14E';
  ctx.fill();
  ctx.strokeStyle = COLORS.cabEdge;
  ctx.lineWidth = 4;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // front bumper
  roundedRect(ctx, 728, cy + 76, 20, 28, 5);
  ctx.fillStyle = '#D7DEE6';
  ctx.fill();
  ctx.strokeStyle = '#8D99A6';
  ctx.lineWidth = 3;
  ctx.stroke();

  // headlight
  ctx.beginPath();
  ctx.arc(734, cy + 62, 11, 0, Math.PI * 2);
  ctx.fillStyle = '#FFF3C4';
  ctx.fill();
  ctx.strokeStyle = COLORS.cabEdge;
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(734, cy + 62, 4, 0, Math.PI * 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();

  // wheel wells
  ctx.fillStyle = 'rgba(38, 49, 63, 0.16)';
  ctx.beginPath();
  ctx.arc(262, groundY - 42, 52, Math.PI, 0);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(664, groundY - 42, 52, Math.PI, 0);
  ctx.fill();

  // wheels
  const wheels = [262, 664];
  for (const wx of wheels) {
    ctx.beginPath();
    ctx.arc(wx, groundY - 44, 46, 0, Math.PI * 2);
    ctx.fillStyle = COLORS.tire;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(wx, groundY - 44, 35, 0, Math.PI * 2);
    ctx.strokeStyle = '#3D4A5A';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(wx, groundY - 44, 20, 0, Math.PI * 2);
    ctx.fillStyle = '#F4EDDF';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(wx, groundY - 44, 7.5, 0, Math.PI * 2);
    ctx.fillStyle = COLORS.tire;
    ctx.fill();
  }

  // exhaust puffs
  const puffs: Array<[number, number, number]> = [
    [100, cy + 86, 22],
    [72, cy + 62, 15],
    [118, cy + 44, 11],
  ];
  for (const [px, py, pr] of puffs) {
    ctx.beginPath();
    ctx.arc(px, py, pr, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(30, 42, 58, 0.09)';
    ctx.fill();
  }
}

function drawDeliveredStamp(ctx: CanvasRenderingContext2D, cx: number, cy: number): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((-11 * Math.PI) / 180);
  ctx.strokeStyle = COLORS.red;
  ctx.fillStyle = COLORS.red;
  ctx.globalAlpha = 0.8;
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(0, 0, 84, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(0, 0, 69, 0, Math.PI * 2);
  ctx.stroke();
  // inner tick marks like a rubber stamp rim
  ctx.lineWidth = 3;
  for (let i = 0; i < 24; i += 1) {
    const a = (i / 24) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 73, Math.sin(a) * 73);
    ctx.lineTo(Math.cos(a) * 79, Math.sin(a) * 79);
    ctx.stroke();
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 24px ${FONT_HEAD}`;
  ctx.fillText(COPY.find.cardDelivered, 0, 2);
  ctx.restore();
}

/** Draw the 900 by 1200 keepsake card. Pure canvas; nothing leaves the browser. */
export function drawCard(canvas: HTMLCanvasElement, input: CardInput): void {
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error(TIME.drawError);

  syncPaletteFromTheme();
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'center';

  // paper background
  ctx.fillStyle = COLORS.paper;
  ctx.fillRect(0, 0, CARD_W, CARD_H);

  // subtle paper dots
  ctx.fillStyle = 'rgba(30, 42, 58, 0.035)';
  for (let y = 46; y < CARD_H - 30; y += 34) {
    for (let x = 46 + ((y / 34) % 2) * 17; x < CARD_W - 30; x += 34) {
      ctx.beginPath();
      ctx.arc(x, y, 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // card body with a soft paper gradient
  const bodyGrad = ctx.createLinearGradient(0, 26, 0, CARD_H - 26);
  bodyGrad.addColorStop(0, COLORS.cardHi);
  bodyGrad.addColorStop(0.5, COLORS.card);
  bodyGrad.addColorStop(1, COLORS.cardLo);
  roundedRect(ctx, 26, 26, CARD_W - 52, CARD_H - 52, 26);
  ctx.fillStyle = bodyGrad;
  ctx.fill();

  // kraft receipt header band, clipped to the card frame
  ctx.save();
  roundedRect(ctx, 26, 26, CARD_W - 52, CARD_H - 52, 26);
  ctx.clip();
  const bandGrad = ctx.createLinearGradient(0, 26, 0, 172);
  bandGrad.addColorStop(0, '#F8EDD9');
  bandGrad.addColorStop(1, '#FBF3E3');
  ctx.fillStyle = bandGrad;
  ctx.fillRect(26, 26, CARD_W - 52, 146);
  // tiny repeating kraft tape ticks along the very top
  ctx.fillStyle = 'rgba(185, 141, 82, 0.22)';
  for (let x = 64; x < CARD_W - 56; x += 28) {
    ctx.fillRect(x, 26, 14, 5);
  }
  ctx.restore();

  // frame border + inner hairline
  roundedRect(ctx, 26, 26, CARD_W - 52, CARD_H - 52, 26);
  ctx.strokeStyle = COLORS.line;
  ctx.lineWidth = 3;
  ctx.stroke();
  roundedRect(ctx, 40, 40, CARD_W - 80, CARD_H - 80, 18);
  ctx.strokeStyle = 'rgba(185, 141, 82, 0.34)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // receipt header
  ctx.fillStyle = COLORS.ink;
  ctx.font = `800 34px ${FONT_HEAD}`;
  ctx.fillText(TIME.header, 450, 94);

  ctx.fillStyle = COLORS.soft;
  ctx.font = `700 21px ${FONT_MONO}`;
  ctx.fillText(TIME.tagline, 450, 130);

  // dashed divider with ticket notches at both edges
  ctx.strokeStyle = COLORS.line;
  ctx.lineWidth = 2.5;
  ctx.setLineDash([10, 9]);
  ctx.beginPath();
  ctx.moveTo(84, 160);
  ctx.lineTo(816, 160);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = COLORS.paper;
  for (const nx of [26, CARD_W - 26]) {
    ctx.beginPath();
    ctx.arc(nx, 160, 18, 0, Math.PI * 2);
    ctx.fill();
  }

  // the name (auto-shrinks, minimum 34 px)
  ctx.fillStyle = COLORS.ink;
  ctx.textAlign = 'center';
  const name = (input.name || '').trim() || COPY.find.unnamed;
  fitText(ctx, name, 450, 240, 760, 62, 34, 700, FONT_HEAD);

  // truck illustration
  ctx.save();
  ctx.translate(36, 58);
  ctx.scale(0.77, 0.77);
  drawTruck(ctx, 380);
  ctx.restore();
  drawDeliveredStamp(ctx, 717, 364);

  // soft kraft plate behind the block number
  const plateGrad = ctx.createLinearGradient(0, 518, 0, 658);
  plateGrad.addColorStop(0, 'rgba(247, 236, 215, 0.85)');
  plateGrad.addColorStop(1, 'rgba(241, 226, 198, 0.75)');
  roundedRect(ctx, 126, 518, 648, 140, 26);
  ctx.fillStyle = plateGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(185, 141, 82, 0.42)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // block number, big
  ctx.fillStyle = COLORS.ink;
  const blockText = `#${formatInt(input.height)}`;
  fitText(ctx, blockText, 450, 624, 560, 112, 56, 800, FONT_HEAD);

  // "is the block mined closest to"
  ctx.fillStyle = COLORS.ink;
  ctx.font = `500 28px ${FONT_BODY}`;
  ctx.fillText(COPY.find.cardClosest, 450, 702);

  // local date and time with zone
  const localStamp = `${momentStamp(input.blockTs - input.gapSeconds, input.tz)} (${input.tz})`;
  ctx.fillStyle = COLORS.ink;
  fitText(ctx, localStamp, 450, 748, 760, 32, 18, 700, FONT_BODY);

  // stamped line
  ctx.fillStyle = COLORS.soft;
  ctx.font = `500 20px ${FONT_BODY}`;
  const stampedText = fillCopy(COPY.find.cardStamped, { stamp: formatUtcStamp(input.blockTs) });
  fitText(ctx, stampedText, 450, 794, 740, 26, 18, 500, FONT_BODY);

  // gap in words
  ctx.fillStyle = COLORS.ink;
  ctx.font = `700 24px ${FONT_BODY}`;
  fitText(ctx, gapLabel(input.gapSeconds), 450, 837, 740, 28, 18, 700, FONT_BODY);

  roundedRect(ctx, 76, 877, 748, 130, 16);
  ctx.fillStyle = COLORS.ink;
  ctx.fill();
  ctx.fillStyle = COLORS.soft;
  ctx.fillRect(449, 899, 2, 86);
  for (const [x, label, value] of [
    [263, TIME.subsidy, subsidyLabel(input.height)],
    [637, TIME.price, priceLabel(input.priceEur)],
  ] as const) {
    ctx.fillStyle = COLORS.kraftLight;
    fitText(ctx, label.toUpperCase(), x, 925, 340, 23, 16, 700, FONT_MONO);
    ctx.fillStyle = COLORS.card;
    fitText(ctx, value, x, 975, 340, 38, 22, 800, FONT_HEAD);
  }

  ctx.fillStyle = COLORS.soft;
  ctx.font = `500 23px ${FONT_BODY}`;
  drawWrapped(ctx, COPY.find.cardCaveat, 450, 1052, 700, 28, 'center');

  // tiny receipt footer
  ctx.strokeStyle = COLORS.line;
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 8]);
  ctx.beginPath();
  ctx.moveTo(84, 1110);
  ctx.lineTo(816, 1110);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = COLORS.soft;
  fitText(ctx, input.hash, 450, 1144, 760, 19, 15, 500, FONT_MONO);
}
