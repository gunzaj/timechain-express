import { COPY, fillCopy } from './copy';
import {
  capitalize,
  formatDateTimeLocal,
  formatEuro,
  formatGapWords,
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

const COLORS = {
  paper: '#FBF7EF',
  card: '#FFFDF8',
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
  // soft shadow
  ctx.save();
  ctx.fillStyle = 'rgba(30, 42, 58, 0.08)';
  ctx.beginPath();
  ctx.ellipse(450, groundY + 6, 330, 16, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // ground line
  ctx.strokeStyle = COLORS.line;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(96, groundY);
  ctx.lineTo(804, groundY);
  ctx.stroke();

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
  roundedRect(ctx, bx, by, bw, bh, 18);
  ctx.fillStyle = COLORS.kraft;
  ctx.fill();
  ctx.strokeStyle = COLORS.kraftEdge;
  ctx.lineWidth = 7;
  ctx.stroke();

  // parcels inside the cargo box (bigger ones at the back)
  const parcels: Array<[number, number, number, number, string]> = [
    [bx + 22, by + 104, 96, 88, COLORS.kraftMid],
    [bx + 124, by + 72, 116, 120, COLORS.kraftLight],
    [bx + 246, by + 110, 64, 82, COLORS.kraftDark],
    [bx + 316, by + 84, 64, 108, COLORS.kraftLight],
    [bx + 246, by + 26, 64, 78, COLORS.kraftMid],
    [bx + 316, by + 22, 64, 56, COLORS.kraftMid],
    [bx + 124, by + 22, 116, 44, COLORS.kraftMid],
  ];
  for (const [x, y, w, h, fill] of parcels) {
    roundedRect(ctx, x, y, w, h, 7);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = 'rgba(110, 74, 28, 0.45)';
    ctx.lineWidth = 3;
    ctx.stroke();
    // tape
    ctx.strokeStyle = 'rgba(110, 74, 28, 0.3)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x + w / 2, y + 4);
    ctx.lineTo(x + w / 2, y + Math.min(h - 4, 18));
    ctx.stroke();
  }
  // rushed label on the dark parcel
  roundedRect(ctx, bx + 248, by + 120, 60, 20, 6);
  ctx.fillStyle = COLORS.red;
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 11px ${FONT_BODY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(COPY.depot.tierNames.rushed.toUpperCase(), bx + 278, by + 131);

  // cab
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
  ctx.fillStyle = COLORS.cab;
  ctx.fill();
  ctx.strokeStyle = COLORS.cabEdge;
  ctx.lineWidth = 7;
  ctx.stroke();

  // window
  ctx.beginPath();
  ctx.moveTo(604, cy - 50);
  ctx.lineTo(652, cy - 50);
  ctx.quadraticCurveTo(664, cy - 48, 672, cy - 32);
  ctx.lineTo(704, cy + 18);
  ctx.lineTo(604, cy + 18);
  ctx.closePath();
  ctx.fillStyle = COLORS.glass;
  ctx.fill();
  ctx.strokeStyle = COLORS.cabEdge;
  ctx.lineWidth = 5;
  ctx.stroke();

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

  // headlight
  ctx.beginPath();
  ctx.arc(736, cy + 74, 11, 0, Math.PI * 2);
  ctx.fillStyle = '#FFF3C4';
  ctx.fill();
  ctx.strokeStyle = COLORS.cabEdge;
  ctx.lineWidth = 4;
  ctx.stroke();

  // wheels
  const wheels = [262, 664];
  for (const wx of wheels) {
    ctx.beginPath();
    ctx.arc(wx, groundY - 44, 46, 0, Math.PI * 2);
    ctx.fillStyle = COLORS.tire;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(wx, groundY - 44, 20, 0, Math.PI * 2);
    ctx.fillStyle = '#F4EDDF';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(wx, groundY - 44, 7, 0, Math.PI * 2);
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
  ctx.globalAlpha = 0.82;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(0, 0, 88, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(0, 0, 74, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = COLORS.red;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 25px ${FONT_HEAD}`;
  ctx.fillText(COPY.find.cardDelivered, 0, 2);
  ctx.restore();
}

/** Draw the 900 by 1200 keepsake card. Pure canvas; nothing leaves the browser. */
export function drawCard(canvas: HTMLCanvasElement, input: CardInput): void {
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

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

  // frame
  roundedRect(ctx, 26, 26, CARD_W - 52, CARD_H - 52, 26);
  ctx.fillStyle = COLORS.card;
  ctx.fill();
  ctx.strokeStyle = COLORS.line;
  ctx.lineWidth = 3;
  ctx.stroke();

  // receipt header
  ctx.fillStyle = COLORS.ink;
  ctx.font = `700 23px ${FONT_HEAD}`;
  ctx.fillText(COPY.find.cardReceiptTop, 450, 92);

  ctx.fillStyle = COLORS.soft;
  ctx.font = `500 18px ${FONT_BODY}`;
  ctx.fillText(COPY.find.cardTagline, 450, 124);

  // dashed divider
  ctx.strokeStyle = COLORS.line;
  ctx.lineWidth = 2.5;
  ctx.setLineDash([10, 9]);
  ctx.beginPath();
  ctx.moveTo(84, 152);
  ctx.lineTo(816, 152);
  ctx.stroke();
  ctx.setLineDash([]);

  // the name (auto-shrinks, minimum 34 px)
  ctx.fillStyle = COLORS.ink;
  ctx.textAlign = 'center';
  const name = (input.name || '').trim() || COPY.find.unnamed;
  fitText(ctx, name, 450, 236, 760, 64, 34, 700, FONT_HEAD);

  // truck illustration
  drawTruck(ctx, 400);

  // block number, big
  const blockText = `#${formatInt(input.height)}`;
  fitText(ctx, blockText, 450, 754, 780, 132, 60, 700, FONT_HEAD);

  // "is the block mined closest to"
  ctx.fillStyle = COLORS.ink;
  ctx.font = `500 30px ${FONT_BODY}`;
  ctx.fillText(COPY.find.cardClosest, 450, 810);

  // local date and time with zone
  const localStamp = `${formatDateTimeLocal(input.blockTs, input.tz)} (${input.tz})`;
  ctx.fillStyle = COLORS.ink;
  fitText(ctx, localStamp, 450, 866, 760, 32, 20, 700, FONT_BODY);

  // stamped line
  ctx.fillStyle = COLORS.soft;
  ctx.font = `500 21px ${FONT_BODY}`;
  const stampedText = fillCopy(COPY.find.cardStamped, { stamp: formatUtcStamp(input.blockTs) });
  fitText(ctx, stampedText, 450, 912, 760, 21, 15, 500, FONT_BODY);

  // gap in words
  ctx.fillStyle = COLORS.ink;
  ctx.font = `700 25px ${FONT_BODY}`;
  fitText(ctx, capitalize(formatGapWords(input.gapSeconds)), 450, 956, 760, 25, 17, 700, FONT_BODY);

  // optional euro price
  if (input.priceEur != null && input.priceEur > 0) {
    ctx.fillStyle = COLORS.soft;
    ctx.font = `500 20px ${FONT_BODY}`;
    const priceText = fillCopy(COPY.find.priceLine, { euro: formatEuro(input.priceEur) });
    ctx.fillText(priceText, 450, 998);
  }

  // caveat
  ctx.fillStyle = COLORS.soft;
  ctx.font = `500 18px ${FONT_BODY}`;
  drawWrapped(ctx, COPY.find.cardCaveat, 450, 1082, 640, 25, 'center');

  // tiny receipt footer
  ctx.fillStyle = COLORS.soft;
  ctx.font = `500 14px ${FONT_MONO}`;
  const shortHash = input.hash ? `${input.hash.slice(0, 10)}…${input.hash.slice(-6)}` : '';
  ctx.fillText(shortHash, 450, 1146);

  // delivered stamp
  drawDeliveredStamp(ctx, 716, 1042);

}
