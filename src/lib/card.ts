import { COPY, fillCopy } from './copy';
import { TIME } from './timeCopy';
import { PRICE_START, gapLabel, momentStamp, priceLabel, subsidyLabel } from './timeMachine';
import { formatInt, formatUtcStamp } from './format';

export const CARD_W = 900;
export const CARD_H = 1200;
export type CardTheme = keyof typeof TIME.themes;
export type CardFormat = keyof typeof TIME.download;

export interface CardInput {
  name: string;
  height: number;
  hash: string;
  tz: string;
  blockTs: number;
  gapSeconds: number;
  priceEur: number | null;
  format?: CardFormat;
  theme?: CardTheme;
  showPrice?: boolean;
  fullness?: number;
  miner?: string | null;
  nTx?: number | null;
}

type Pen = CanvasRenderingContext2D;
const FONT_HEAD = '"Fraunces"';
const BODY = '"Figtree"';
const MONO = '"JetBrains Mono"';
const ink = '#2C2621', red = '#C9533B', teal = '#3F7382', sun = '#F6D365';
const stock = { parchment: '#F7F3E8', airmail: '#FFFDF8', sunny: '#FEF7DF' };

export async function loadCardFonts() {
  await Promise.all([
    document.fonts.ready,
    document.fonts.load('700 48px "Fraunces"'),
    document.fonts.load('600 24px "Figtree"'),
    document.fonts.load('600 24px "JetBrains Mono"'),
  ]);
}

function line(c: Pen, x: number, y: number, endX: number, endY: number) {
  c.beginPath();
  c.moveTo(x, y);
  c.lineTo(endX, endY);
  c.stroke();
}

function circle(c: Pen, x: number, y: number, radius: number, color?: string) {
  c.beginPath();
  c.arc(x, y, radius, 0, Math.PI * 2);
  if (color) {
    c.fillStyle = color;
    c.fill();
  }
  c.stroke();
}

function box(c: Pen, x: number, y: number, w: number, h: number, r: number, color: string) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fillStyle = color;
  c.fill();
  c.stroke();
}

function frame(c: Pen, w: number, h: number, theme: CardTheme, wide: boolean) {
  c.save();
  if (theme === 'airmail') {
    c.lineWidth = 12;
    for (let x = -h; x < w; x += 34) {
      c.strokeStyle = (x + h) % 68 === 0 ? red : teal;
      line(c, x, h, x + h, 0);
    }
  }
  const pad = theme === 'airmail' ? 16 : 0;
  c.fillStyle = stock[theme];
  c.fillRect(pad, pad, w - pad * 2, h - pad * 2);
  c.lineWidth = 3;
  c.strokeStyle = ink;
  if (theme === 'sunny') {
    c.fillStyle = sun;
    c.fillRect(0, 0, w, 104);
    line(c, 0, 104, w, 104);
    const notch = wide ? 333 : 680;
    for (const x of [0, w]) {
      c.globalCompositeOperation = 'destination-out';
      circle(c, x, notch, 25, ink);
      c.globalCompositeOperation = 'source-over';
      circle(c, x, notch, 26);
    }
  } else {
    c.strokeRect(27, 27, w - 54, h - 54);
    if (theme === 'parchment') {
      for (const x of [50, w - 50]) for (const y of [50, h - 50]) {
        line(c, x - 9, y, x + 9, y);
        line(c, x, y - 9, x, y + 9);
      }
    } else {
      c.strokeStyle = teal;
      c.fillStyle = teal;
      c.font = `600 20px ${MONO}`;
      c.strokeRect(w - 210, 49, 155, 40);
      c.fillText(TIME.air, w - 133, 70);
      if (wide) line(c, 709, 118, 709, 560);
      else line(c, 566, 774, 566, 987);
    }
  }
  c.restore();
}

function title(c: Pen, name: string, x: number, y: number, width: number) {
  const words = (name.trim() || TIME.unnamed).split(/\s+/);
  for (const size of [52, 42, 34]) {
    c.font = `700 ${size}px ${FONT_HEAD}`;
    const lines: string[] = [];
    let current = '';
    for (const word of words) {
      const next = current ? `${current} ${word}` : word;
      if (c.measureText(next).width <= width) {
        current = next;
        continue;
      }
      if (current) lines.push(current);
      current = '';
      for (const char of word) {
        if (current && c.measureText(current + char).width > width) {
          lines.push(current);
          current = '';
        }
        current += char;
      }
    }
    lines.push(current);
    if (lines.length > 2 && size > 34) continue;
    const spacing = Math.min(size * 1.12, 116 / lines.length);
    lines.forEach((text, i) => c.fillText(text, x, y + (i - (lines.length - 1) / 2) * spacing, width));
    break;
  }
}

export function parcelDensity({ height, nTx, fullness }: CardInput) {
  if (!height || (nTx != null && nTx <= 1)) return 0;
  return Math.min(1, Math.max(0, fullness ?? (nTx ?? 0) / 4500));
}

// Local coordinates: a 600 by 260 illustration with the cab on the right.
function truck(c: Pen, input: CardInput, x: number, y: number, scale: number) {
  c.save();
  c.translate(x, y);
  c.scale(scale, scale);
  c.lineWidth = 4;
  c.strokeStyle = '#D5C8AD';
  box(c, 0, 231, 600, 30, 15, '#E7DEC9');
  c.strokeStyle = stock.airmail;
  c.setLineDash([21, 17]);
  line(c, 18, 249, 580, 249);
  c.setLineDash([]);
  c.strokeStyle = ink;
  for (let i = 0; i < 3; i++) line(c, 23 - 10 * i, 73 + i * 22, 48, 73 + i * 22);
  box(c, 65, 182, 495, 27, 7, teal);
  box(c, 65, 6, 340, 178, 12, '#FCF9F2');
  box(c, 77, 18, 316, 154, 6, '#EFE9D8');
  const density = parcelDensity(input);
  const count = Math.ceil(28 * density);
  c.lineWidth = 2;
  for (let i = 0; i < count; i++) {
    const px = 82 + (i % 7) * 44;
    const py = 133 - Math.floor(i / 7) * 37;
    box(c, px, py, 41, 34, 3, ['#E5B96B', '#DDD2BC', '#F2993A'][(i * 2 + Math.floor(i / 7)) % 3]);
    c.fillStyle = '#FBF0D9';
    c.fillRect(px + 16, py + 1, 9, 13);
    c.fillRect(px + 5, py + 21, 13, 7);
  }
  c.lineWidth = 4;
  const cab = input.theme === 'sunny' ? '#E87A24' : '#F2993A';
  box(c, 445, 27, 42, 18, 7, sun);
  c.beginPath();
  c.moveTo(418, 187);
  c.lineTo(418, 55);
  c.quadraticCurveTo(418, 39, 435, 39);
  c.lineTo(493, 39);
  c.quadraticCurveTo(509, 39, 516, 54);
  c.lineTo(554, 121);
  c.lineTo(561, 187);
  c.closePath();
  c.fillStyle = cab;
  c.fill();
  c.stroke();
  c.beginPath();
  c.moveTo(435, 58);
  c.lineTo(497, 58);
  c.lineTo(528, 114);
  c.lineTo(435, 114);
  c.closePath();
  c.fillStyle = '#E6F0EC';
  c.fill();
  c.stroke();
  line(c, 478, 58, 478, 114);
  line(c, 437, 132, 455, 132);
  line(c, 540, 165, 556, 165);
  line(c, 540, 174, 556, 174);
  circle(c, 551, 144, 10, sun);
  box(c, 542, 185, 29, 18, 5, '#DDD2BC');
  for (const wx of [158, 482]) {
    circle(c, wx, 203, 37, ink);
    circle(c, wx, 203, 23, '#FCF9F2');
    circle(c, wx, 203, 9, '#DDD2BC');
  }
  c.restore();
}

function postmark(c: Pen, input: CardInput, date: number, wide: boolean) {
  c.save();
  c.translate(wide ? 931 : 693, wide ? 202 : 846);
  c.rotate(-11 * Math.PI / 180);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillStyle = c.strokeStyle = red;
  c.lineWidth = 5;
  circle(c, 0, 0, 105);
  c.lineWidth = 2;
  circle(c, 0, 0, 95);
  line(c, -84, -21, 84, -21);
  line(c, -84, 21, 84, 21);
  c.font = `600 15px ${BODY}`;
  c.fillText(TIME.header, 0, -44, 154);
  c.font = `600 18px ${MONO}`;
  c.fillText(fillCopy(TIME.truck, { height: formatInt(input.height) }).toUpperCase(), 0, 44, 150);
  c.font = `600 24px ${MONO}`;
  const stamp = new Intl.DateTimeFormat('en-GB', {
    timeZone: input.tz, day: '2-digit', month: 'short', year: 'numeric',
  }).format(date * 1000);
  c.fillText(stamp.toUpperCase(), 0, 0, 172);
  c.restore();
}

function context(canvas: HTMLCanvasElement, width: number, height: number) {
  canvas.width = width;
  canvas.height = height;
  const c = canvas.getContext('2d');
  if (!c) throw new Error(TIME.drawError);
  return c;
}

/** Only the preview separates the animated postmark from the printed page. */
export function drawCard(canvas: HTMLCanvasElement, input: CardInput, stampLayer?: HTMLCanvasElement) {
  const wide = input.format === 'landscape';
  const w = wide ? 1200 : CARD_W;
  const h = wide ? 675 : CARD_H;
  const c = context(canvas, w, h);
  const x = wide ? 370 : 450;
  const date = input.blockTs - input.gapSeconds;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.lineJoin = c.lineCap = 'round';
  c.strokeStyle = c.fillStyle = ink;
  frame(c, w, h, input.theme ?? 'parchment', wide);
  c.font = `600 24px ${MONO}`;
  c.fillText(TIME.header, x, 70);
  title(c, input.name, x, wide ? 170 : 184, wide ? 616 : 766);
  c.font = `600 ${wide ? 25 : 31}px ${BODY}`;
  c.fillText(`${momentStamp(date, input.tz)} (${input.tz})`, x, wide ? 255 : 278, wide ? 618 : 778);
  truck(c, input, wide ? 85 : 90, wide ? 302 : 330, wide ? 0.95 : 1.2);

  c.font = `600 ${wide ? 40 : 52}px ${MONO}`;
  c.fillText(fillCopy(TIME.truck, { height: formatInt(input.height) }), wide ? 931 : x, wide ? 356 : 724, wide ? 403 : 668);
  c.font = `600 ${wide ? 22 : 27}px ${BODY}`;
  c.fillText(gapLabel(input.gapSeconds), wide ? 931 : 309, wide ? 399 : 795, wide ? 390 : 441);
  const rows = [[TIME.subsidy, subsidyLabel(input.height)]];
  if (input.nTx != null) rows.unshift([TIME.parcels, formatInt(input.nTx)]);
  const miner = input.miner?.trim();
  if (miner && miner.toLowerCase() !== COPY.truck.driverUnknown.toLowerCase()) rows.unshift([TIME.driver, miner]);
  if (input.showPrice !== false && input.blockTs >= PRICE_START && input.priceEur != null) {
    rows.push([TIME.price, priceLabel(input.priceEur)]);
  }
  const left = wide ? 742 : 81;
  const right = wide ? 1124 : 536;
  rows.forEach(([label, value], i) => {
    const y = (wide ? 494 : 917) + (i - (rows.length - 1) / 2) * (wide ? 36 : 44);
    c.textAlign = 'left';
    c.font = `600 ${wide ? 21 : 25}px ${BODY}`;
    c.fillText(label, left, y, 168);
    c.textAlign = 'right';
    c.font = `600 ${wide ? 22 : 26}px ${MONO}`;
    c.fillText(value, right, y, right - left - Math.min(168, c.measureText(label).width) - 16);
  });
  c.textAlign = 'center';
  c.setLineDash([7, 9]);
  c.lineWidth = 2;
  line(c, 64, h - (wide ? 101 : 161), w - 64, h - (wide ? 101 : 161));
  c.fillStyle = '#5C534A';
  c.font = `600 ${wide ? 18 : 24}px ${BODY}`;
  const stamped = fillCopy(COPY.find.cardStamped, { stamp: formatUtcStamp(input.blockTs) });
  c.fillText(stamped, wide ? 302 : x, h - (wide ? 76 : 126), wide ? 472 : 750);
  c.fillText(COPY.find.cardCaveat, wide ? 825 : x, h - (wide ? 76 : 92), wide ? 576 : 765);
  c.font = `600 19px ${MONO}`;
  c.fillText(input.hash, w / 2, h - (wide ? 48 : 55), w - 140);
  c.setLineDash([]);
  postmark(stampLayer ? context(stampLayer, w, h) : c, input, date, wide);
}

export async function renderPng(input: CardInput): Promise<Blob> {
  await loadCardFonts();
  const canvas = document.createElement('canvas');
  drawCard(canvas, input);
  return new Promise((resolve, reject) => canvas.toBlob(
    blob => blob ? resolve(blob) : reject(new Error(TIME.exportError)), 'image/png',
  ));
}

import { PARCEL_CARD_COPY } from './upgradesCopy';

export type ParcelCardMode = 'receipt' | 'gift';

export interface ParcelCardInput {
  mode: ParcelCardMode;
  note: string;
  amountText: string;
  fiatText?: string | null;
  feeText: string;
  rateText: string;
  truckHeight?: number | null;
  dateText: string;
  stamps: number;
  txid: string;
  format?: CardFormat;
  theme?: CardTheme;
}

function parcelIllustration(c: Pen, mode: ParcelCardMode, x: number, y: number, scale: number) {
  c.save();
  c.translate(x, y);
  c.scale(scale, scale);
  c.lineJoin = c.lineCap = 'round';
  c.strokeStyle = ink;
  c.lineWidth = 4;

  // Ground shadow
  c.fillStyle = '#E7DEC9';
  c.beginPath();
  c.ellipse(150, 186, 128, 16, 0, 0, Math.PI * 2);
  c.fill();

  // Cardboard parcel body
  box(c, 42, 34, 216, 144, 14, mode === 'gift' ? '#FBF0D9' : '#E5B96B');
  // Top flap shading
  box(c, 42, 34, 216, 40, 10, mode === 'gift' ? '#F6D365' : '#F2993A');

  if (mode === 'gift') {
    // Festive courier-orange ribbon cross + bow
    c.fillStyle = '#E87A24';
    c.fillRect(136, 36, 28, 140);
    c.strokeRect(136, 36, 28, 140);
    c.fillRect(44, 96, 212, 24);
    c.strokeRect(44, 96, 212, 24);
    // Ribbon bow loops
    c.fillStyle = '#C9533B';
    c.beginPath();
    c.ellipse(124, 24, 28, 15, -0.35, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.beginPath();
    c.ellipse(176, 24, 28, 15, 0.35, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    circle(c, 150, 28, 12, '#E87A24');
  } else {
    // Packing tape & shipping label
    c.fillStyle = '#FCF9F2';
    c.fillRect(132, 36, 36, 52);
    c.strokeRect(132, 36, 36, 52);
    box(c, 62, 98, 92, 58, 6, '#FFFDF8');
    c.lineWidth = 3;
    line(c, 74, 114, 140, 114);
    line(c, 74, 128, 128, 128);
    line(c, 74, 142, 112, 142);
  }

  // Mini wax/postage seal on bottom right
  c.lineWidth = 3;
  circle(c, 224, 144, 22, '#3F7382');
  c.fillStyle = '#FFFDF8';
  c.font = `700 20px ${FONT_HEAD}`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText('₿', 224, 145);

  c.restore();
}

function parcelStamp(c: Pen, stamps: number, wide: boolean) {
  const count = Math.min(6, Math.max(0, stamps));
  const label = count >= 6
    ? PARCEL_CARD_COPY.statusDelivered
    : count > 0
      ? fillCopy(PARCEL_CARD_COPY.statusMoving, { n: count })
      : PARCEL_CARD_COPY.statusWaiting;
  const color = count >= 6 ? '#2F7A4D' : count > 0 ? '#E87A24' : '#5C534A';

  c.save();
  c.translate(wide ? 980 : 710, wide ? 204 : 842);
  c.rotate(-10 * Math.PI / 180);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillStyle = c.strokeStyle = color;
  c.lineWidth = 5;
  circle(c, 0, 0, 96);
  c.lineWidth = 2;
  circle(c, 0, 0, 86);
  line(c, -74, -20, 74, -20);
  line(c, -74, 20, 74, 20);
  c.font = `700 14px ${BODY}`;
  c.fillText(TIME.header, 0, -40, 140);
  c.font = `700 19px ${MONO}`;
  c.fillText(label, 0, 0, 152);
  c.font = `700 14px ${MONO}`;
  c.fillText(count >= 6 ? 'SETTLED' : 'BITCOIN', 0, 40, 130);
  c.restore();
}

export function drawParcelCard(canvas: HTMLCanvasElement, input: ParcelCardInput) {
  const wide = input.format === 'landscape';
  const w = wide ? 1200 : CARD_W;
  const h = wide ? 675 : CARD_H;
  const c = context(canvas, w, h);
  const centerX = wide ? 380 : 450;

  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.lineJoin = c.lineCap = 'round';
  c.strokeStyle = c.fillStyle = ink;
  frame(c, w, h, input.theme ?? 'parchment', wide);

  // Header
  c.fillStyle = input.mode === 'gift' ? '#C9533B' : teal;
  c.font = `700 22px ${MONO}`;
  const headerText = input.mode === 'gift' ? PARCEL_CARD_COPY.headerGift : PARCEL_CARD_COPY.headerReceipt;
  c.fillText(headerText, centerX, 68);

  // Title / Note
  c.fillStyle = ink;
  const defaultHeading = input.mode === 'gift'
    ? PARCEL_CARD_COPY.defaultTitleGift
    : PARCEL_CARD_COPY.defaultTitleReceipt;
  const heading = input.note.trim() || defaultHeading;
  title(c, heading, centerX, wide ? 162 : 178, wide ? 600 : 760);

  // Big Amount
  c.fillStyle = '#E87A24';
  c.font = `800 ${wide ? 44 : 56}px ${FONT_HEAD}`;
  c.fillText(input.amountText, centerX, wide ? 250 : 284, wide ? 580 : 760);

  if (input.fiatText) {
    c.fillStyle = '#5C534A';
    c.font = `600 ${wide ? 22 : 26}px ${BODY}`;
    c.fillText(input.fiatText, centerX, wide ? 294 : 338, wide ? 560 : 720);
  }

  // Storybook parcel illustration
  parcelIllustration(c, input.mode, wide ? 200 : 270, wide ? 330 : 390, wide ? 1.15 : 1.2);

  // Details table
  const truckVal = input.truckHeight != null
    ? fillCopy(PARCEL_CARD_COPY.truckLabel, { height: formatInt(input.truckHeight) })
    : PARCEL_CARD_COPY.depotLabel;
  const rows: [string, string][] = [
    [PARCEL_CARD_COPY.labelPostage, `${input.feeText} (${input.rateText})`],
    [PARCEL_CARD_COPY.labelTruck, truckVal],
    [PARCEL_CARD_COPY.labelDate, input.dateText],
  ];

  const left = wide ? 740 : 84;
  const right = wide ? 1132 : 558;
  const baseY = wide ? 442 : 842;
  const stepY = wide ? 46 : 52;
  c.fillStyle = ink;
  rows.forEach(([label, val], i) => {
    const y = baseY + (i - (rows.length - 1) / 2) * stepY;
    c.textAlign = 'left';
    c.font = `600 ${wide ? 20 : 24}px ${BODY}`;
    c.fillStyle = '#5C534A';
    const labelWidth = Math.min(165, c.measureText(label).width);
    c.fillText(label, left, y, 165);
    c.textAlign = 'right';
    c.font = `600 ${wide ? 20 : 24}px ${MONO}`;
    c.fillStyle = ink;
    c.fillText(val, right, y, Math.max(80, right - left - labelWidth - 16));
  });

  // Dashed tear line + footer
  c.textAlign = 'center';
  c.strokeStyle = ink;
  c.setLineDash([7, 9]);
  c.lineWidth = 2;
  line(c, 64, h - (wide ? 96 : 150), w - 64, h - (wide ? 96 : 150));
  c.setLineDash([]);

  c.fillStyle = '#5C534A';
  c.font = `600 ${wide ? 18 : 22}px ${MONO}`;
  const shortTx = input.txid.length > 20 ? `${input.txid.slice(0, 10)}...${input.txid.slice(-8)}` : input.txid;
  c.fillText(fillCopy(PARCEL_CARD_COPY.txLabel, { id: shortTx }), wide ? 340 : 450, h - (wide ? 54 : 98), wide ? 520 : 760);
  c.fillText(PARCEL_CARD_COPY.footer, wide ? 940 : 450, h - (wide ? 54 : 58), wide ? 360 : 760);

  parcelStamp(c, input.stamps, wide);
}

export async function renderParcelPng(input: ParcelCardInput): Promise<Blob> {
  await loadCardFonts();
  const canvas = document.createElement('canvas');
  drawParcelCard(canvas, input);
  return new Promise((resolve, reject) => canvas.toBlob(
    blob => blob ? resolve(blob) : reject(new Error(TIME.exportError)), 'image/png',
  ));
}
