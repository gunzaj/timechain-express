/* Timechain Express launch film. One paused GSAP timeline; seek(t) draws any frame. */
const D = window.DATA, A = D.art, B = D.boxes, C = D.cues;
const END = 105.5;
const tl = gsap.timeline({ paused: true });
const S = {}; // tweened numbers read by frame()
const hooks = []; // per-frame drawing
const stage = document.getElementById('stage');

/* ---------- helpers ---------- */
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const el = (parent, html, css = '') => {
  const t = document.createElement('template'); t.innerHTML = html.trim();
  const n = t.content.firstElementChild; if (css) n.style.cssText += ';' + css; parent.appendChild(n); return n;
};
const div = (p, css = '', html = '', cls = '') => el(p, `<div class="${cls}">${html}</div>`, css);
const scene = (a, b, z = 1) => {
  const s = div(stage, `z-index:${z}`, '', 'scene');
  hooks.push(t => { s.style.visibility = t >= a && t < b ? 'visible' : 'hidden'; }); return s;
};
const ft = (n, from, to, at) => tl.fromTo(n, from, { immediateRender: true, ...to }, at);
const to = (n, v, at) => tl.to(n, v, at);
const pop = (n, at, d = .5, r = 0) => ft(n, { scale: 0, opacity: 0, rotation: r * 4 }, { scale: 1, opacity: 1, rotation: r, y: 0, x: 0, duration: d, ease: 'back.out(1.9)' }, at);
const fade = (n, at, d = .3) => to(n, { opacity: 0, duration: d, ease: 'power1.in' }, at);
const words = (p, text, css, cls = 'h') => {
  const n = div(p, css, '', cls);
  n.innerHTML = text.split(' ').map(w => { const m = /^\*(.+?)\*(.*)$/.exec(w); return m ? `<span class="w"><span class="mark">${m[1].replace(/_/g, ' ')}</span>${m[2]}</span>` : `<span class="w">${w.replace(/_/g, ' ')}</span>`; }).join(' ');
  n.ws = [...n.querySelectorAll('.w')]; n.ms = [...n.querySelectorAll('.mark')]; return n;
};
const say = (n, at, st = .09) => {
  ft(n.ws, { y: 60, opacity: 0, rotation: 5 }, { y: 0, opacity: 1, rotation: 0, duration: .5, ease: 'back.out(2.1)', stagger: st }, at);
};
const mark = (n, at, d = .45) => ft(n, { backgroundSize: '0% 100%' }, { backgroundSize: '100% 100%', duration: d, ease: 'power2.inOut' }, at);
const fmt = n => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const val = (k, v) => { S[k] = v; };
const num = (k, v, d, at, ease = 'none') => tl.to(S, { [k]: v, duration: d, ease }, at);

/* ---------- art ---------- */
let uid = 0;
const rig = (p, label, w, css = '') => { const n = div(p, `position:absolute;width:${w}px;${css}`, A.rig, 'rig'); n.querySelector('text').textContent = label; return n; };
const station = (p, w, css) => div(p, `position:absolute;width:${w}px;${css}`, A.station, 'station');
const parcel = (p, s, css = '') => { const n = div(p, `position:absolute;width:${s}px;height:${s}px;${css}`, A.parcel); const v = n.firstElementChild; v.setAttribute('width', s); v.setAttribute('height', s); return n; };
const truck = (p, w, css = '', { empty = false, plate = '' } = {}) => {
  const u = 'k' + (uid++), n = div(p, `position:absolute;width:${w}px;${css}`, A.truck.replaceAll('kraft-lines', u + 'a').replaceAll('courier-paint', u + 'b'));
  n.querySelectorAll('a').forEach(a => a.removeAttribute('href'));
  if (empty) n.querySelectorAll('.parcel-link,.hatch-pile,svg>g[pointer-events]').forEach(x => x.remove());
  else n.querySelectorAll('svg>g[pointer-events]').forEach(x => x.remove());
  if (plate) el2(n.querySelector('svg'), `<text x="470" y="150" font-size="13" font-weight="700">${plate}</text>`), n.querySelectorAll('svg>g>path[d^="M455 138"],svg>g>path[d^="M451 145"]').forEach(x => x.remove());
  n.wheels = [...n.querySelectorAll('.wheel')]; return n;
};
function el2(svg, inner) { const g = document.createElementNS('http://www.w3.org/2000/svg', 'g'); g.innerHTML = inner; svg.appendChild(g); return g; }
const spin = (tr, dist) => tr.wheels.forEach(w => w.setAttribute('transform', `rotate(${dist})`));
const cursor = p => el(p, `<svg class="abs" width="62" height="74" viewBox="0 0 31 37"><path d="M3 2v26l7-6 5 12 6-3-5-11h9Z" fill="#FFFDF8" stroke="#2C2621" stroke-width="2.4" stroke-linejoin="round"/></svg>`, 'left:0;top:0;z-index:50');
const burst = (p, x, y, at, n = 36, spread = 620, up = 520) => {
  const cols = ['#E87A24', '#3F7382', '#C9533B', '#F6D365', '#6EA179'];
  for (let i = 0; i < n; i++) {
    const a = -Math.PI * (.08 + .84 * rnd()), v = .35 + .65 * rnd(), w = 10 + 12 * rnd();
    const c = div(p, `position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${w * .5}px;background:${cols[i % 5]};border:1.5px solid var(--ink);border-radius:2px;opacity:0`);
    const vx = Math.cos(a) * spread * v, vy = Math.sin(a) * up * v, r = 700 * (rnd() - .5);
    hooks.push(t => { const u = t - at; if (u < 0 || u > 2.2) { c.style.opacity = 0; return; } const k = 1 - Math.exp(-3.2 * u); c.style.opacity = u > 1.7 ? (2.2 - u) * 2 : 1; c.style.transform = `translate(${vx * k}px,${vy * k + 260 * u * u}px) rotate(${r * u}deg)`; });
  }
};

/* Parallax road, drawn like the Depot header. */
function world(p, key, opt = {}) {
  const g = div(p, 'position:absolute;inset:0;background:linear-gradient(var(--sky-top),var(--sky-mid) 62%,var(--hill-near) 80%)');
  const hill = (base, comps, fill) => { let d = `M0 1080`; for (let x = 0; x <= 5760; x += 24) d += `L${x} ${(base + comps.reduce((s, [k, a, f]) => s + a * Math.sin(2 * Math.PI * k * x / 1920 + f), 0)).toFixed(1)}`; return `<path d="${d}L5760 1080Z" fill="${fill}"/>`; };
  const pine = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})" stroke="#2C2621" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"><path d="M0 0V-24"/><path d="M-14 -14Q-10 -46 0 -73Q10 -49 14 -14Q0 -6 -14 -14Z" fill="#6EA179"/><path d="M0 -12V-39L-5 -44M0 -25L6 -31" fill="none"/></g>`;
  const cloud = (x, y, s) => `<path transform="translate(${x} ${y}) scale(${s})" d="M0 36Q2 17 20 19C24 -5 63 -9 70 22Q97 17 97 38Q97 45 83 45H11Q0 45 0 36Z" fill="#FFFDF8" opacity=".9"/>`;
  const tile = arr => [0, 1920, 3840].map(o => arr.map(f => f(o)).join('')).join('');
  const lay = h => el(g, `<svg class="abs" width="5760" height="1080" viewBox="0 0 5760 1080" style="left:0;top:0">${h}</svg>`);
  const sun = el(g, `<svg class="abs" width="300" height="300" viewBox="-75 -75 150 150" style="left:${opt.sunX ?? 1540}px;top:${opt.sunY ?? 40}px"><circle r="62" fill="#F6D365" opacity=".28"/><circle r="38" fill="#F6D365" stroke="#2C2621" stroke-width="1.8"/><g transform="scale(.82) translate(-40 -42)"><g class="shades" opacity="0" stroke="#2C2621" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M11 31h24q1 16-12 16T11 31Zm34 0h24q0 16-12 16T45 31Z" fill="#2C2621"/><path d="M35 35q5-5 10 0M9 31h62M32 52q8 9 17-1" stroke-width="3"/><path d="M18 39l4-4m30 4 4-4" stroke="#FFFDF8"/></g></g></svg>`);
  const l1 = lay(tile([o => cloud(o + 120, 110, 2), o => cloud(o + 700, 60, 1.4), o => cloud(o + 1180, 170, 1.7)]));
  const l2 = lay(hill(640, [[1, 46, .4], [2, 30, 1.7], [3, 14, .2]], '#DCE6D5'));
  const l3 = lay(hill(752, [[1, 30, 2.4], [2, 24, .3], [4, 8, 1]], '#C8D8BE') + tile([o => pine(o + 90, 838, 2.1), o => pine(o + 470, 832, 1.7), o => pine(o + 545, 842, 2.2), o => pine(o + 1010, 836, 1.6), o => pine(o + 1490, 842, 2.3), o => pine(o + 1580, 836, 1.7)]));
  const road = div(g, 'position:absolute;left:0;top:846px;width:1920px;height:240px;background:var(--road);border-top:3px solid var(--road-edge)');
  const dash = div(road, 'position:absolute;left:-200px;top:150px;width:2400px;height:7px;background:repeating-linear-gradient(90deg,var(--road-edge) 0 70px,transparent 70px 130px)');
  S[key] ??= 0;
  hooks.push(t => {
    const x = S[key], m = (v, k) => -((((v * k) % 1920) + 1920) % 1920);
    l1.style.transform = `translateX(${m(x + t * 60, .12)}px)`; l2.style.transform = `translateX(${m(x, .22)}px)`; l3.style.transform = `translateX(${m(x, .5)}px)`;
    dash.style.transform = `translateX(${-(((x % 130) + 130) % 130)}px)`;
  });
  g.sun = sun; return g;
}

/* ================= 1. THE PROBLEM 0 - 11.9 ================= */
{
  const s = scene(0, 12.2, 1);
  const win = div(s, 'left:260px;top:120px;width:1400px;height:700px;overflow:hidden;transform-origin:50% 50%', '', 'card');
  div(win, 'height:60px;border-bottom:3px solid var(--ink);background:var(--paper-deep);position:relative;z-index:2', `<div style="position:absolute;left:24px;top:18px;display:flex;gap:12px">${'<i style="width:22px;height:22px;border:2.5px solid var(--ink);border-radius:50%;display:block;background:var(--paper-card)"></i>'.repeat(3)}</div><div class="mono" style="text-align:center;padding-top:16px;font-size:20px;color:var(--ink-soft)">some-block-explorer</div>`);
  const b = D.block, x = b.extras, L = [`id ${b.id}`, `previousblockhash ${b.previousblockhash}`, `version ${b.version}  weight ${b.weight}  size ${b.size}  mediantime ${b.mediantime}`, `medianFee ${x.medianFee}  totalFees ${x.totalFees}  avgFeeRate ${x.avgFeeRate}  virtualSize ${x.virtualSize}`, `totalInputs ${x.totalInputs}  totalOutputs ${x.totalOutputs}  totalOutputAmt ${x.totalOutputAmt}`, ''];
  D.sum.slice(1, 95).forEach(q => L.push(`${q.txid}  ${q.vsize}  ${q.fee}  ${q.rate}  ${q.value}`));
  const txt = div(win, 'position:absolute;left:36px;top:84px;font-size:21px;line-height:36px;white-space:pre;color:var(--ink-soft)', L.join('\n'), 'mono');
  ft(win, { y: 430, rotation: 3 }, { y: 0, rotation: 0, duration: .7, ease: 'power3.out' }, 0);
  ft(txt, { y: 0 }, { y: -1100, duration: 4.0, ease: 'power1.in' }, .6);
  const q1 = words(s, 'Ever opened a block explorer…', 'top:868px;font-size:84px', 'c h'); say(q1, C.hook1 + .05, .13);
  to(q1.ws, { y: -40, opacity: 0, duration: .2, stagger: .015 }, C.hook1 + 1.75);
  const q2 = words(s, '…and closed it again *5_seconds* later?', 'top:868px;font-size:84px', 'c h'); say(q2, C.hook1 + 1.98, .1); mark(q2.ms, C.hook1 + 3.0, .3);
  const cur = cursor(s);
  ft(cur, { x: 1700, y: 980 }, { x: 1010, y: 460, duration: 1.1, ease: 'power2.inOut' }, .7);
  to(cur, { x: 1080, y: 560, duration: .5, ease: 'sine.inOut' }, 1.9);
  to(cur, { x: 292, y: 146, duration: .75, ease: 'power3.inOut' }, 2.55);
  to(cur, { scale: .8, duration: .09, yoyo: true, repeat: 1 }, 3.62);
  to(win, { scaleY: .02, scaleX: 1.04, duration: .22, ease: 'power3.in' }, 3.75); to(win, { scaleX: 0, duration: .16, ease: 'power2.in' }, 3.97);
  to(cur, { opacity: 0, duration: .2 }, 4.2); to(q2.ws, { y: 60, opacity: 0, duration: .25, stagger: .02 }, 4.6);

  // jargon pile
  const J = [
    ['Hashes', `<div class="mono" style="font-size:25px;line-height:36px;word-break:break-all;color:var(--ink-soft)">${b.id}${b.previousblockhash}${D.sum[3].txid.slice(0, 32)}</div>`, 210, 150, -6, 0],
    ['Merkle roots', `<svg width="560" height="150" viewBox="0 0 560 150" fill="#EFE9D8" stroke="#5C534A" stroke-width="3"><path d="M280 26L140 76M280 26L420 76M140 76L70 126M140 76L210 126M420 76L350 126M420 76L490 126"/>${[[280, 22], [140, 74], [420, 74], [70, 128], [210, 128], [350, 128], [490, 128]].map(([X, Y]) => `<rect x="${X - 48}" y="${Y - 17}" width="96" height="34" rx="6"/>`).join('')}</svg>`, 1030, 120, 5, .52],
    ['Weight units', `<div class="mono" style="font-size:66px;font-weight:700;color:var(--ink-soft)">${fmt(b.weight)}</div>`, 300, 560, 4, 1.4],
    ['Virtual bytes', `<div class="mono" style="font-size:66px;font-weight:700;color:var(--ink-soft)">998,448.5</div>`, 1000, 540, -5, 2.11],
  ];
  const cards = J.map(([t, body, X, Y, r, dt]) => {
    const c = div(s, `left:${X}px;top:${Y}px;width:660px;height:320px;padding:30px 44px;`, `<div class="h" style="font-size:74px;margin-bottom:18px">${t}</div>${body}`, 'card');
    ft(c, { scale: 2.1, opacity: 0, rotation: r * 3 }, { scale: 1, opacity: 1, rotation: r, duration: .3, ease: 'power4.out' }, C.hook2 + dt);
    return c;
  });
  const q3 = words(s, "It's all there.", 'top:915px;font-size:84px', 'c h'); say(q3, C.hook3, .1); to(q3.ws, { opacity: 0, y: -30, duration: .15 }, C.hook3 + .78);
  const q4 = words(s, 'But what does any of it *mean?*', 'top:905px;font-size:100px', 'c h'); say(q4, C.hook3 + .88, .1); mark(q4.ms, C.hook3 + 1.7, .3);
  cards.forEach((c, i) => to(c, { y: '+=' + (i % 2 ? 14 : -14), rotation: '+=' + (i % 2 ? 1.5 : -1.5), duration: 1.6, ease: 'sine.inOut' }, 8.4));
  for (let i = 0; i < 9; i++) { const q = div(s, `position:absolute;left:${180 + i * 185}px;top:${430 + 130 * (i % 3)}px;font-size:${120 + 70 * (i % 3)}px;color:var(--orange);-webkit-text-stroke:3px var(--ink)`, '?', 'h'); ft(q, { scale: 0, rotation: -40, y: 60 }, { scale: 1, rotation: (i % 2 ? 14 : -14), y: 0, duration: .4, ease: 'back.out(2.4)' }, 9.35 + i * .07); cards.push(q); }
  // the truck knocks everything flying
  cards.forEach((c, i) => { const cx = parseFloat(c.style.left) + (i < 4 ? 330 : 50), at = 10.85 + cx / 1920 * .5; to(c, { x: 900 + 500 * rnd(), y: -900 - 500 * rnd(), rotation: 300 + 400 * rnd(), duration: .75, ease: 'power2.out' }, at); });
  to(q4.ws, { x: 1200, y: () => -500 * rnd(), rotation: 200, duration: .7, stagger: .05, ease: 'power2.out' }, 11.0);
}

/* ================= 2-3. ROAD SCENE 10.8 - 37 ================= */
{
  const s = scene(10.8, 37.2, 2);
  const wr = div(s, 'position:absolute;inset:0'); world(wr, 'w1', { sunX: 1690, sunY: -60 });
  // wipe: the world is revealed behind the first truck
  val('t1', -1500); num('t1', 2100, 1.5, 10.72, 'power1.in');
  const t1 = truck(s, 1240, 'left:0;top:412px;z-index:9');
  hooks.push(t => {
    t1.style.transform = `translate(${S.t1}px,${Math.sin(t * 38) * 3}px)`; spin(t1, S.t1 * .5); t1.style.visibility = t < 12.4 ? 'visible' : 'hidden';
    const e = Math.max(0, 1920 - (S.t1 + 560)); wr.style.clipPath = t < 12.4 ? `inset(0 ${Math.min(1920, e)}px 0 0)` : 'none';
  });
  num('w1', 900, 5.6, 11.9, 'none'); num('w1', 1300, 1.2, 17.5, 'power2.out');

  // title
  const ttl = div(s, 'top:120px;font-size:176px;font-weight:800;white-space:nowrap', [...'Timechain Express'].map(ch => `<span class="w">${ch}</span>`).join(''), 'c h');
  ft(ttl.querySelectorAll('.w'), { y: -420, rotation: () => 50 * (rnd() - .5) }, { y: 0, rotation: 0, duration: .75, ease: 'bounce.out', stagger: .035 }, C.meet + .1);
  const tag = words(s, 'Bitcoin blocks, explained as *delivery_trucks.*', 'top:345px;font-size:64px;font-weight:600', 'c h'); say(tag, C.meet + 1.75, .16); mark(tag.ms, C.meet + 3.5, .5);
  burst(s, 960, 330, C.meet + .95, 50, 1000, 430);
  val('t2', -1100); num('t2', 520, 1.4, 12.5, 'power3.out'); num('t2', 2100, 1.3, 16.6, 'power2.in');
  const t2 = truck(s, 880, 'left:0;top:556px;z-index:5');
  hooks.push(t => { t2.style.transform = `translate(${S.t2}px,${Math.sin(t * 30) * 1.6}px)`; spin(t2, (S.t2 + S.w1) * .8); });
  to([ttl, tag], { y: -560, duration: .6, ease: 'back.in(1.4)' }, 16.75);

  // transaction = parcel
  const depot = station(s, 440, 'left:60px;top:482px;z-index:3'); ft(depot, { x: -620 }, { x: 0, duration: .9, ease: 'back.out(1.2)' }, 17.4);
  const how = words(s, "Here's how it works.", 'top:150px;font-size:96px', 'c h'); say(how, C.parcel + .05, .09); to(how.ws, { y: -90, opacity: 0, duration: .25, stagger: .02 }, C.parcel + 1.2);
  const id = D.sum[2].txid, hx = div(s, 'top:470px;font-size:40px;font-weight:700;color:var(--ink-soft);white-space:nowrap', [...id].map(c => `<span class="w">${c}</span>`).join(''), 'c mono');
  const hs = hx.querySelectorAll('.w');
  ft(hs, { opacity: 0, y: -50 }, { opacity: 1, y: 0, duration: .3, stagger: .006 }, 18.35);
  hs.forEach((h, i) => to(h, { x: (31.5 - i) * 24, y: 30 * Math.sin(i), scale: .2, duration: .5, ease: 'power3.in' }, 19.1 + .002 * Math.abs(31 - i)));
  to(hx, { opacity: 0, duration: .05 }, 19.62);
  const P0 = parcel(s, 260, 'left:830px;top:390px;z-index:6'); ft(P0, { scale: 0 }, { scale: 1, duration: .55, ease: 'elastic.out(1,.55)' }, 19.6);
  burst(s, 960, 520, 19.65, 18, 420, 330);
  const eq = (a, b2, at, out) => {
    const e = div(s, 'top:140px;font-size:112px;white-space:nowrap', `<span class="w">1 ${a}</span> <span class="w" style="color:var(--orange);margin:0 30px">=</span> <span class="w"><span class="mark">1 ${b2}</span></span>`, 'c h'); const w = e.querySelectorAll('.w');
    ft(w[0], { y: -260, opacity: 0 }, { y: 0, opacity: 1, duration: .5, ease: 'back.out(1.6)' }, at); ft(w[1], { scale: 0 }, { scale: 1, duration: .4, ease: 'back.out(3)' }, at + .4); ft(w[2], { scale: 0, rotation: -12 }, { scale: 1, rotation: 0, duration: .5, ease: 'back.out(2.2)' }, at + .72); mark(e.querySelector('.mark'), at + 1.1, .4);
    to(e, { y: -420, duration: .4, ease: 'back.in(1.5)' }, out);
  };
  eq('transaction', 'parcel', 18.95, 21.15); eq('block', 'truck', 21.5, 24.05);

  // parcels hop into the truck
  val('t3', -1100); num('t3', 560, .9, 20.9, 'back.out(1.1)');
  const t3 = truck(s, 880, 'left:0;top:556px;z-index:5', { empty: true, plate: '#979,514' }); const hold = div(t3, 'position:absolute;inset:0');
  P0.style.zIndex = 7; to(P0, { x: -20, y: 212, scale: .42, duration: .6, ease: 'power2.in' }, 21.75); to(P0, { opacity: 0, duration: .01 }, 22.35);
  for (let i = 0; i < 14; i++) {
    const cx = 36 + (i % 7) * 82, cy = 142 - 100 * Math.floor(i / 7), at = 22.2 + i * .085;
    const p = parcel(hold, 96, `left:${cx}px;top:${cy}px`);
    if (i) { const o = { u: 0 }; tl.fromTo(o, { u: 0 }, { u: 1, duration: .42, ease: 'power1.in', immediateRender: false }, at); hooks.push(t => { const u = t < at ? 0 : o.u; p.style.opacity = t < at ? 0 : 1; p.style.transform = `translate(${(1 - u) * (-360 - cx)}px,${(1 - u) * 60 - 420 * Math.sin(Math.PI * u) * .8}px) rotate(${(1 - u) * -200}deg)`; }); }
    else hooks.push(t => { p.style.opacity = t < 22.35 ? 0 : 1; });
  }
  hooks.push(t => { const j = t > 22.3 && t < 23.7 ? Math.abs(Math.sin((t - 22.3) * 37)) * 5 : 0; t3.style.transform = `translate(${S.t3}px,${j}px)`; spin(t3, S.t3 * .8); });
  num('t3', 2050, 1.2, 25.35, 'power2.in');

  // every ten minutes
  const ck = div(s, 'position:absolute;left:760px;top:70px;width:400px', A.clock); const [hh, mh] = ck.querySelectorAll('svg>g');
  ft(ck, { scale: 0, rotation: -90 }, { scale: 1, rotation: 0, duration: .6, ease: 'back.out(1.8)' }, C.ten - .1);
  val('min', 0); num('min', 10, 1.0, C.ten + .25, 'power2.inOut'); num('min', 20, .9, C.ten + 1.75, 'power2.inOut');
  hooks.push(() => { if (S.min !== undefined) { hh.setAttribute('transform', `rotate(${270 + S.min / 2} 60 58)`); mh.setAttribute('transform', `rotate(${S.min * 6} 60 58)`); } });
  const ten = div(s, 'left:1190px;top:190px;font-size:62px;padding:18px 40px', '~10 min', 'pill h'); pop(ten, C.ten + .7, .45, -4);
  to([ck, ten], { y: -600, duration: .45, ease: 'back.in(1.4)' }, 27.15);
  val('t4', -1100); num('t4', 560, .75, 26.05, 'power2.out'); num('t4', 2050, .85, 27.05, 'power2.in');
  const t4 = truck(s, 880, 'left:0;top:556px;z-index:5', { plate: '#979,515' }); hooks.push(() => { t4.style.transform = `translateX(${S.t4}px)`; spin(t4, S.t4 * .8); });
  to(depot, { x: -620, duration: .5, ease: 'power2.in' }, 27.2);

  // stamps
  const card = div(s, 'left:330px;top:90px;width:1260px;height:420px;z-index:4', '', 'card');
  div(card, 'position:absolute;left:0;right:0;top:0;height:16px;border-radius:10px 10px 0 0;background:repeating-linear-gradient(115deg,#C9533B 0 26px,#FCF9F2 26px 48px,#3F7382 48px 74px,#FCF9F2 74px 96px)');
  parcel(card, 120, 'left:56px;top:56px'); div(card, 'position:absolute;left:206px;top:62px;font-size:64px', 'Your parcel', 'h');
  const st = div(card, 'position:absolute;left:210px;top:140px;font-size:32px;color:var(--ink-soft);font-weight:600', '');
  ft(card, { y: -640, rotation: -5 }, { y: 0, rotation: 0, duration: .7, ease: 'back.out(1.3)' }, 27.95);
  const at = [29.9, 31.55, 32.3, 32.85, 33.3, 33.7];
  const wdt = 262;
  at.forEach((a, i) => {
    const X = 62 + i * 197; div(card, `left:${X}px;top:240px`, '', 'stamp');
    if (i < 5) div(card, `position:absolute;left:${X + 114}px;top:290px;width:74px;height:4px;background:repeating-linear-gradient(90deg,var(--rule-strong) 0 8px,transparent 8px 15px)`);
    const k = div(card, `left:${X}px;top:240px;z-index:3`, '<svg viewBox="0 0 24 24" width="98" height="98" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M6 12.5l4 4 8-9"/></svg>', 'ink');
    ft(k, { scale: 2.8, opacity: 0, rotation: -35 }, { scale: 1, opacity: 1, rotation: (i % 2 ? 7 : -7), duration: .22, ease: 'power4.in' }, a - .16);
    to(card, { y: 7, duration: .05 }, a + .06); to(card, { y: 0, duration: .16, ease: 'power2.out' }, a + .11);
    const r = rig(s, '#' + fmt(979516 + i), wdt, `left:${1610 - i * 304}px;top:${762 - 0}px;z-index:5`);
    const from = -(1610 - i * 304) - 330, enter = i ? a - .75 : 28.35; ft(r, { x: from }, { x: 0, duration: i ? .8 : 1.1, ease: 'back.out(1.05)' }, enter);
    to(r, { y: -46, duration: .13, ease: 'power2.out', yoyo: true, repeat: 1 }, a - .02);
    if (!i) { const lab = div(s, 'left:1602px;top:668px;font-size:32px;padding:10px 26px;z-index:6;background:var(--sun)', 'Your truck', 'pill'); pop(lab, 29.3, .4); }
    to(r, { x: 2100, duration: 1.0, ease: 'power2.in' }, 35.95 + i * .05);
  });
  hooks.push(t => { const n = at.filter(a => t >= a).length; st.textContent = n ? (n < 6 ? `${n} of 6 stamps` : 'Delivered') : 'Loading…'; });
  const seal = div(card, 'position:absolute;right:56px;top:34px;width:210px;height:210px;border-radius:50%;border:8px solid #c9372c;color:#c9372c;box-shadow:inset 0 0 0 6px var(--paper-card),inset 0 0 0 10px #c9372c;display:grid;place-items:center;font-size:27px;font-weight:800;letter-spacing:.02em;background:var(--paper-card)', 'DELIVERED', 'h');
  ft(seal, { scale: 3, opacity: 0, rotation: -40 }, { scale: 1, opacity: 1, rotation: -12, duration: .26, ease: 'power4.in' }, C.stamp2 + .8);
  burst(s, 960, 420, C.stamp2 + 1.05, 60, 1100, 520);
}

/* ================= 4. THE REAL APP 36.4 - 56.4 ================= */
{
  const s = scene(36.4, 56.6, 3); const K = 1920 / 1440;
  const sheet = div(s, 'position:absolute;inset:0;background:var(--paper);overflow:hidden'); ft(sheet, { yPercent: 100 }, { yPercent: 0, duration: .65, ease: 'power3.out' }, 36.4);
  const cam = div(sheet, 'position:absolute;left:0;top:0;width:1920px;height:2351px;transform-origin:0 0');
  const im = n => el(cam, `<img src="shots/${n}.jpg" class="abs" style="left:0;top:0;width:1920px">`);
  im('d_all'); const red = im('d_rushed'), tidy = im('d_tidy');
  ft(red, { opacity: 0 }, { opacity: 1, duration: .25 }, 42.45); to(red, { opacity: 0, duration: .25 }, 44.75); ft(tidy, { opacity: 0 }, { opacity: 1, duration: .15 }, 46.55);
  // camera: centre (page px) + zoom
  val('cx', 960); val('cy', 540); val('cz', 1);
  hooks.push(() => { cam.style.transform = `translate(${960 - S.cx * S.cz}px,${540 - S.cy * S.cz}px) scale(${S.cz})`; });
  const shot = (x, y, z, d, a, e = 'power3.inOut') => tl.to(S, { cx: x, cy: y, cz: z, duration: d, ease: e }, a);
  shot(960, 540, 1.06, 3, 37.1, 'sine.inOut');
  const R = b => ({ x: b.x * K, y: b.y * K, w: b.width * K, h: b.height * K }), sub = R(B.sub), car = R(B.cargo), big = R(B.big), se = R(B.sentence);
  shot(960, 330, 2.05, .8, 39.95); // how full
  const loop = el(cam, `<svg class="abs" width="270" height="86" viewBox="0 0 270 86" style="left:${1000}px;top:${sub.y - 28}px"><path pathLength="1" d="M40 58C-10 20 90 4 160 8S280 34 240 60 80 88 34 58" fill="none" stroke="#E87A24" stroke-width="6" stroke-linecap="round" stroke-dasharray="1" stroke-dashoffset="1"/></svg>`);
  loop.style.left = (sub.x + sub.w / 2 + 69) + 'px'; loop.style.width = '136px'; loop.style.height = '70px'; loop.style.top = (sub.y - 20) + 'px'; loop.setAttribute('preserveAspectRatio', 'none');
  const lp = loop.firstElementChild; ft(lp, { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: .45, ease: 'power2.out' }, 40.65); to(loop, { opacity: 0, duration: .2 }, 41.35);
  shot(845, 410, 2.3, .7, 41.1); // what's on board
  shot(845, 410, 2.42, 3.2, 41.85, 'sine.inOut');
  // callouts
  const cap = (t, a, z, css = '') => { const c = div(s, `left:0;bottom:70px;font-size:56px;padding:18px 44px;z-index:9;${css}`, t, 'pill h'); c.style.left = '50%'; gsap.set(c, { xPercent: -50 }); ft(c, { y: 220, rotation: 3 }, { y: 0, rotation: 0, duration: .45, ease: 'back.out(1.7)' }, a); to(c, { y: 240, duration: .3, ease: 'power2.in' }, z); return c; };
  cap('A block you can actually <span class="mk">read</span>', 37.75, 39.75); cap('How full is it?', 40.35, 41.05); cap("What's on board?", 41.3, 42.1); cap('Red = paid extra to go first', 42.5, 44.6, 'background:#C9533B;color:#FFFDF8');
  // tap
  const cur = cursor(cam); cur.style.width = '40px'; cur.style.height = '48px';
  shot(900, 420, 1.7, .8, 44.7); ft(cur, { x: 1300, y: 760, opacity: 0 }, { x: big.x + big.w * .5, y: big.y + big.h * .55, opacity: 1, duration: 1.1, ease: 'power2.inOut' }, 45.1);
  to(cur, { scale: .75, duration: .1, yoyo: true, repeat: 1 }, 46.35);
  const rip = div(cam, `position:absolute;left:${big.x + big.w * .5 - 60}px;top:${big.y + big.h * .55 - 60}px;width:120px;height:120px;border:6px solid var(--paper-white);border-radius:50%`); ft(rip, { scale: 0, opacity: 1 }, { scale: 2, opacity: 0, duration: .6, ease: 'power2.out' }, 46.45);
  to(cur, { opacity: 0, duration: .2 }, 46.8);
  shot(620, 1075, 1.4, .95, 46.75, 'power3.inOut'); cap('In plain English', 47.5, 49.0, 'bottom:44px');
  // read the sentence
  shot(764, se.y + se.h / 2 + 10, 1.35, 1.1, 48.95); shot(750, se.y + se.h / 2 + 10, 1.385, 5.4, 50.05, 'sine.inOut');
  // coin pile illustration
  const pile = div(s, 'left:1130px;top:150px;width:690px;height:740px;overflow:hidden;z-index:5', '', 'card'); ft(pile, { x: 900, rotation: 8 }, { x: 0, rotation: 2, duration: .7, ease: 'back.out(1.2)' }, 50.3);
  const n60 = div(pile, 'position:absolute;left:0;right:0;top:36px;text-align:center;font-size:70px', '60 small payments', 'h'), n1 = div(pile, 'position:absolute;left:0;right:0;top:36px;text-align:center;font-size:70px', '1 big pile', 'h');
  to(n60, { opacity: 0, y: -40, duration: .25 }, 52.95); ft(n1, { opacity: 0, y: 40 }, { opacity: 1, y: 0, duration: .35, ease: 'back.out(2)' }, 53.1);
  for (let i = 0; i < 60; i++) {
    const c = el(pile, `<svg class="abs" width="70" height="70" viewBox="-20 -20 40 40" style="left:0;top:0"><ellipse cy="3" rx="16" ry="15" fill="#B4540A" stroke="#2C2621" stroke-width="1.6"/><circle r="15.5" fill="#F6D365" stroke="#2C2621" stroke-width="1.6"/><circle r="11" fill="none" stroke="#E87A24" stroke-width="1.6"/></svg>`);
    const gx = 45 + (i % 10) * 59, gy = 170 + Math.floor(i / 10) * 86; let row = 0, k = i; while (k >= 11 - row && row < 10) { k -= 11 - row; row++; }
    const px = 310 + (k - (10 - row) / 2) * 49, py = 640 - row * 46;
    ft(c, { x: gx, y: gy, scale: 0 }, { scale: 1, duration: .3, ease: 'back.out(2)' }, 50.75 + i * .012);
    to(c, { x: px, y: py, duration: .55, ease: 'back.inOut(1.2)' }, 52.45 + i * .011);
  }
  // highlighter on 13,000 BTC
  const [chx, chy, chw, chh] = B.chips[0]; const hl = div(cam, `position:absolute;left:${chx * K - 6}px;top:${chy * K - 1}px;width:${chw * K + 12}px;height:${chh * K + 4}px;border:4px solid var(--orange);border-radius:12px`); ft(hl, { scale: 1.6, opacity: 0 }, { scale: 1, opacity: 1, duration: .35, ease: 'power3.out' }, 54.1);
}

/* ================= 5. FAST MONTAGE 56.1 - 66.6 ================= */
const rays = (p, c1, c2, speed) => { const r = div(p, `position:absolute;left:-640px;top:-1060px;width:3200px;height:3200px;border-radius:50%;background:repeating-conic-gradient(${c1} 0 10deg,${c2} 10deg 20deg)`); hooks.push(t => { r.style.transform = `rotate(${t * speed}deg)`; }); return r; };
{
  const s = scene(56.1, 66.7, 4); const wrap = div(s, 'position:absolute;inset:0;overflow:hidden;background:#F6D365'); rays(wrap, '#F6D365', '#F8DB7F', 9);
  ft(wrap, { clipPath: 'circle(0px at 960px 540px)' }, { clipPath: 'circle(1150px at 960px 540px)', duration: .4, ease: 'power2.in' }, 56.1);
  const stk = n => A.stickers.find(q => q.name.startsWith(n));
  const badge = (p, k, z, css) => { const b = div(p, `position:absolute;width:${z}px;height:${z}px;border-radius:50%;border:4px solid var(--ink);background:${k.bg};color:${k.ink};display:grid;place-items:center;${css}`, k.svg); const v = b.firstElementChild; v.setAttribute('width', z * .6); v.setAttribute('height', z * .6); return b; };
  const chip = (t, k) => `<span style="background:${k ? '#FDE9D0' : '#E4EDFC'};color:${k ? '#B4540A' : '#1F5FD1'};border-radius:12px;padding:0 14px;font-weight:700">${t}</span>`;
  const rows = [['Payment', `Someone sent ${chip('0.01361 BTC')} to 1 recipient, got 0.18713 BTC back as change.`, 0], ['Batch payout', `Someone paid 13 recipients in one go, ${chip('0.88913 BTC')} in total.`, .53], ['Group mix', `A group mixed their coins together: 5 recipients each received ${chip('0.1298 BTC')}.`, 1.12], ['Inscription', `Someone saved a picture on the Bitcoin chain and paid a ${chip('0.0000021 BTC', 1)} fee.`, 1.86]];
  const belt = div(wrap, 'position:absolute;left:0;top:0');
  rows.forEach(([n, t, dt], i) => {
    const c = div(belt, `left:${260 + i * 1700}px;top:${250}px;width:1400px;height:520px;padding:70px 80px 0 400px;`, `<div style="font-size:40px;font-weight:700;color:var(--ink-soft);margin-bottom:20px">${n}</div><div class="h" style="font-size:66px;font-weight:600;line-height:1.28;letter-spacing:-.02em">${t}</div>`, 'card');
    const b = badge(c, stk(n), 240, 'left:80px;top:130px'); ft(b, { scale: .3, rotation: -160 }, { scale: 1, rotation: 0, duration: .45, ease: 'back.out(2)' }, C.kinds + dt - .05); ft(c, { rotation: 5 }, { rotation: i % 2 ? 1.5 : -1.5, duration: .4, ease: 'back.out(2)' }, C.kinds + dt - .05);
    if (i) to(belt, { x: -1700 * i, duration: .3, ease: 'power3.inOut' }, C.kinds + dt - .14);
  });
  to(belt, { x: -1700 * 3 - 2200, duration: .3, ease: 'power3.in' }, 58.95);
  const ttl = div(wrap, 'top:66px;font-size:96px', '<span id="cnt">20</span> kinds of parcels', 'c h'); ft(ttl, { y: -220 }, { y: 0, duration: .4, ease: 'back.out(1.7)' }, 59.15);
  const cnt = ttl.querySelector('#cnt'); hooks.push(t => { cnt.textContent = Math.max(1, Math.min(20, Math.floor((t - 59.25) / .05) + 1)); });
  const cells = A.stickers.map((k, i) => { const c = div(wrap, `position:absolute;left:${150 + (i % 5) * 330}px;top:${232 + Math.floor(i / 5) * 204}px;width:300px;text-align:center;font-weight:700;font-size:25px`, `<div style="height:140px"></div>${k.name.replace(/ (sure|likely|unclear|a guess) Checked.*/, '')}`); badge(c, k, 124, 'left:88px;top:4px;background-color:' + k.bg); ft(c, { scale: 0, rotation: -40 }, { scale: 1, rotation: 0, duration: .35, ease: 'back.out(2.4)' }, 59.25 + i * .05); return c; });
  cells.forEach((c, i) => to(c, { y: -26, duration: .13, yoyo: true, repeat: 1, ease: 'power2.out' }, 60.65 + (i % 5) * .05));

  // Fee-O-Meter
  const f = div(s, 'position:absolute;inset:0;background:var(--paper);overflow:hidden'); ft(f, { xPercent: 100 }, { xPercent: 0, duration: .4, ease: 'power3.inOut' }, 61.5);
  const box = div(f, 'position:absolute;left:830px;top:70px;width:1010px;height:889px;overflow:visible'); const fr = Array.from({ length: 25 }, (_, i) => el(box, `<img class="abs" src="shots/fee_${String(i).padStart(2, '0')}.png" style="left:0;top:0;width:1010px">`));
  val('fee', 0); num('fee', 24, .75, 62.35, 'power2.inOut'); num('fee', 0, .7, 63.3, 'power2.inOut'); num('fee', 5, .75, 64.2, 'back.out(2)');
  hooks.push(() => { const k = Math.max(0, Math.min(24, Math.round(S.fee))); fr.forEach((q, i) => { q.style.visibility = i === k ? 'inherit' : 'hidden'; }); });
  ft(box, { rotation: 6, scale: .9 }, { rotation: 1.5, scale: 1, duration: .6, ease: 'back.out(1.7)' }, 61.7);
  const ft1 = words(f, "What's a", 'position:absolute;left:110px;top:300px;font-size:124px'), ft2 = words(f, '*fair_fee*', 'position:absolute;left:110px;top:440px;font-size:150px'), ft3 = words(f, 'right now?', 'position:absolute;left:110px;top:610px;font-size:124px');
  say(ft1, 62.05, .12); say(ft2, 62.45, .12); say(ft3, 63.0, .12); mark(ft2.ms, 64.25, .45);
}

/* ================= 6. TIME MACHINE 66.2 - 94.2 ================= */
{
  const s = scene(66.2, 94.5, 5); const bg = div(s, 'position:absolute;inset:0;overflow:hidden;background:var(--paper)'); rays(bg, '#F7F3E8', '#F3ECD6', 1.5);
  ft(bg, { opacity: 0 }, { opacity: 1, duration: .5 }, 66.2);
  const ck = div(s, 'position:absolute;left:660px;top:110px;width:600px;height:600px;z-index:6', A.clock); const [hh, mh] = ck.querySelectorAll('svg>g');
  val('clk', 0); val('ctick', 0);
  hooks.push(t => { const sec = t < 75 ? Math.floor(t * 2) / 2 : 37.5, m = sec * 12 + S.clk; mh.setAttribute('transform', `rotate(${m} 60 58)`); hh.setAttribute('transform', `rotate(${300 + m / 12} 60 58)`); });
  ft(ck, { y: -900 }, { y: 0, duration: 1.1, ease: 'bounce.out' }, 66.35);
  const nm = words(s, 'The Time Machine', 'top:790px;font-size:150px', 'c h'); say(nm, C.tm1 + .85, .22);
  to(nm, { opacity: 0, y: 50, duration: .35 }, 69.7); to(ck, { scale: .42, y: -190, duration: .8, ease: 'power3.inOut' }, 69.65);

  // explain: pin on the road, nearest truck wins (real blocks 979,511 to 979,513)
  const ex = div(s, 'position:absolute;inset:0;z-index:4');
  const tm = m => 230 + (m - 23.55) / (40.6 - 23.55) * 1440; // minutes past 05:00 UTC
  const line = div(ex, 'position:absolute;left:0;top:872px;width:1920px;height:90px;background:var(--road);border-block:4px solid var(--road-edge)'); div(line, 'position:absolute;left:0;top:40px;width:1920px;height:6px;background:repeating-linear-gradient(90deg,var(--road-edge) 0 60px,transparent 60px 110px)'); ft(line, { scaleX: 0 }, { scaleX: 1, duration: .8, ease: 'power3.inOut' }, 69.9);
  const near = [[979511, 23.55, '05:23'], [979512, 35.72, '05:35'], [979513, 40.6, '05:40']].map(([h, m, l], i) => { const r = rig(ex, '#' + fmt(h), 290, `left:${tm(m) - 145}px;top:716px`); ft(r, { x: -1900 }, { x: 0, duration: .9, ease: 'power3.out' }, 70.35 + (2 - i) * .14); const q = div(ex, `left:${tm(m) - 62}px;top:985px;font-size:28px;padding:6px 20px`, l, 'pill mono'); pop(q, 71.1 + i * .1, .3); return r; });
  const px = tm(33.5), pin = div(ex, `position:absolute;left:${px - 60}px;top:470px;width:120px;z-index:8`, `<svg viewBox="0 0 60 80" stroke="#2C2621" stroke-width="2.4"><path d="M30 77Q8 44 8 28a22 22 0 1 1 44 0Q52 44 30 77Z" fill="#C9533B"/><circle cx="30" cy="28" r="9" fill="#FFFDF8"/></svg>`);
  const mo = words(ex, 'Pick *any_moment*', 'top:395px;font-size:92px', 'c h'); say(mo, 70.3, .2); mark(mo.ms, 71.0, .4); to(mo, { opacity: 0, y: -30, duration: .25 }, 72.55);
  const mo2 = words(ex, 'Find the *closest_block*', 'top:395px;font-size:92px', 'c h'); say(mo2, 72.75, .18); mark(mo2.ms, 74.2, .5);
  ft(pin, { y: -1000 }, { y: 125, duration: .55, ease: 'power3.in' }, 71.0); to(pin, { y: 90, duration: .16, ease: 'power2.out', yoyo: true, repeat: 1 }, 71.56);
  const lb = div(ex, `left:${px - 118}px;top:530px;font-size:30px;padding:8px 24px;background:var(--sun);z-index:9`, 'your moment', 'pill'); pop(lb, 71.75, .35);
  to([pin, lb], { x: 70, duration: .3, ease: 'power2.inOut' }, 72.6); to([pin, lb], { x: -80, duration: .4, ease: 'power2.inOut' }, 72.9); to([pin, lb], { x: 0, duration: .3, ease: 'power2.inOut' }, 73.3);
  const halo = div(ex, `position:absolute;left:${tm(35.72) - 180}px;top:660px;width:360px;height:260px;border-radius:40px;background:var(--sun);border:4px solid var(--ink);z-index:-1`); ft(halo, { scale: 0 }, { scale: 1, duration: .5, ease: 'elastic.out(1,.6)' }, 73.85);
  to(near[1], { y: -60, rotation: -4, duration: .18, ease: 'power2.out', yoyo: true, repeat: 3 }, 73.9); to([near[0], near[2]], { opacity: .4, duration: .3 }, 73.9);
  to(ex, { opacity: 0, duration: .3 }, 75.05);

  // rewind
  to(ck, { scale: .85, y: -30, duration: .5, ease: 'back.out(1.6)' }, 75.05); num('clk', -360 * 9, 2.15, 75.15, 'power2.inOut');
  const day = 86400, from = Date.UTC(2026, 11, 10) / 1000, pz = Date.UTC(2010, 4, 22, 18, 16) / 1000, mia = Date.UTC(2026, 11, 10, 6, 50) / 1000;
  val('date', from); num('date', pz, 2.1, 75.2, 'power2.inOut'); num('date', mia, 1.35, 83.95, 'power2.inOut');
  const dt = div(s, 'top:655px;font-size:150px;font-weight:800;z-index:7', '', 'c h');
  const M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  hooks.push(() => { const q = new Date(S.date * 1000); dt.textContent = `${q.getUTCDate()} ${M[q.getUTCMonth()]} ${q.getUTCFullYear()}`; });
  ft(dt, { opacity: 0, y: 60 }, { opacity: 1, y: 0, duration: .3 }, 75.1);
  // blurred convoy racing the wrong way
  const race = div(s, 'position:absolute;inset:0;z-index:3'); const rs = Array.from({ length: 12 }, (_, i) => rig(race, '#' + fmt(979512 - i * 80391), 330, `left:0;top:${i % 2 ? 850 : 30}px`));
  hooks.push(t => { const a = (t > 75.1 && t < 77.4) ? (t - 75.1) / 2.3 : (t > 83.9 && t < 85.4) ? 1 - (t - 83.9) / 1.5 : -1; race.style.visibility = a < 0 ? 'hidden' : 'inherit'; if (a < 0) return; const e = a * a * (3 - 2 * a) * 9000; rs.forEach((r, i) => { const x = ((((i % 6) * 700 + (i % 2) * 350 - e) % 4200) + 4200) % 4200 - 900; r.style.transform = `translateX(${x}px) skewX(${12 * Math.sin(Math.PI * a)}deg)`; r.style.opacity = .55 * Math.min(1, 6 * Math.sin(Math.PI * a)); }); });

  // pizza day
  const pz1 = div(s, 'position:absolute;inset:0;z-index:4;overflow:hidden'); hooks.push(t => { pz1.style.visibility = t > 77 && t < 84.6 ? 'inherit' : 'hidden'; });
  const pw = div(pz1, 'position:absolute;inset:0'); world(pw, 'w2', { sunX: 1560, sunY: 60 }); ft(pw, { clipPath: 'circle(0px at 960px 420px)' }, { clipPath: 'circle(1200px at 960px 420px)', duration: .55, ease: 'power2.inOut' }, 77.2);
  to(ck, { scale: 0, duration: .3, ease: 'back.in(1.6)' }, 77.15);
  to(dt, { y: -605, scale: .62, duration: .6, ease: 'power3.inOut' }, 77.3);
  const sc = div(pz1, 'position:absolute;left:0;top:600px;width:440px', `<svg viewBox="0 0 90 60" stroke="#2C2621" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="#FFFDF8"><ellipse cx="45" cy="56" rx="43" ry="3" fill="rgba(44,38,33,.16)" stroke="none"/><path d="M1 48a10 10 0 1 0 20 0a10 10 0 1 0-20 0M65 48a10 10 0 1 0 20 0a10 10 0 1 0-20 0" fill="#2C2621" transform="translate(2 -1)"/><path d="M8 47a5 5 0 1 0 10 0a5 5 0 1 0-10 0M72 47a5 5 0 1 0 10 0a5 5 0 1 0-10 0"/><path d="M77 47 61 12H52M57 12l-5-7" fill="none" stroke-width="3"/><path d="M3 44Q6 26 24 26H36L43 40H55Q62 29 58 18H68L73 35Q63 38 61 47H36Z" fill="#C9533B"/><path d="M63 42Q72 25 88 40Z" fill="#C9533B"/><path d="M11 36h12m-13 4h10" stroke="#F7F3E8"/><path d="M63 9h8v10h-8a5 5 0 0 1 0-10Z" fill="#F6D365"/><rect x="24" y="21" width="22" height="7" rx="3" fill="#3F7382"/><rect x="2" y="2" width="26" height="25" rx="3"/><path d="M6 9q9-7 18 0l-9 14Z" fill="#F6D365"/><path d="M9 10q6-4 12 0" fill="none"/><path d="M13 13h.1m4 2h.1" stroke="#C9533B" stroke-width="3"/></svg>`);
  val('sc', -560); num('sc', 740, 1.0, 77.7, 'back.out(1.2)'); num('sc', 1330, .7, 80.45, 'back.inOut(1.2)'); hooks.push(t => { sc.style.transform = `translate(${S.sc}px,${Math.sin(t * 34) * 2.4}px)`; });
  const pie = (x, r, at) => { const p = div(pz1, `position:absolute;left:${x}px;top:255px;width:270px`, `<svg viewBox="-50 -50 100 100" stroke="#2C2621" stroke-width="2"><circle r="46" fill="#E5B96B"/><circle r="38" fill="#F6D365"/>${[[0, -20], [18, 8], [-18, 10], [2, 24], [-22, -12], [22, -14]].map(([a, b]) => `<circle cx="${a}" cy="${b}" r="7" fill="#C9533B"/>`).join('')}<path d="M0 0V-46M0 0L40 23M0 0L-40 23" stroke-width="1.4"/></svg>`); ft(p, { scale: 0, rotation: -260 }, { scale: 1, rotation: r, duration: .65, ease: 'back.out(1.6)' }, at); to(p, { y: -900, rotation: '+=200', duration: .5, ease: 'back.in(1.3)' }, 80.4 + (x > 1200 ? .08 : 0)); };
  pie(1130, 0, 79.55); pie(1430, 20, 79.75);
  const btc = words(pz1, '*10,000_BTC*', 'position:absolute;left:130px;top:300px;font-size:130px'), eqs = div(pz1, 'position:absolute;left:955px;top:280px;font-size:150px;color:var(--orange)', '=', 'h');
  say(btc, 78.5, .1); mark(btc.ms, 78.85, .4); pop(eqs, 79.35, .35); to([btc, eqs], { y: -500, duration: .4, ease: 'back.in(1.4)' }, 80.4);
  const pt = rig(pz1, '#57,043', 900, 'left:0;top:385px;z-index:5'); val('pt', -1200); num('pt', 250, .95, 80.45, 'back.out(1.05)'); hooks.push(t => { pt.style.transform = `translate(${S.pt}px,${Math.sin(t * 28) * 1.5}px)`; });
  const pn = words(pz1, 'Truck *#57,043*', 'top:200px;font-size:130px', 'c h'); say(pn, 81.0, .35); mark(pn.ms, 82.0, .6); burst(pz1, 960, 380, 81.9, 46, 1000, 400);
  num('pt', 2100, .7, 83.7, 'power2.in'); num('sc', 2100, .6, 83.7, 'power2.in'); to(pn, { opacity: 0, duration: .15 }, 83.65); to(pw, { opacity: 0, duration: .4 }, 83.85);

  // forward again, to a personal moment
  to(dt, { y: 0, scale: 1, duration: .5, ease: 'power3.inOut' }, 83.85); to(ck, { scale: .85, duration: .4, ease: 'back.out(1.6)' }, 83.9); num('clk', 0, 1.35, 83.95, 'power2.inOut');
  to(ck, { scale: 0, duration: .4, ease: 'back.in(1.4)' }, 85.35); to(dt, { opacity: 0, y: 90, duration: .3 }, 85.4);
  const fm = div(s, 'position:absolute;left:120px;top:150px;width:900px;height:718px;z-index:5'); ft(fm, { x: -1200, rotation: -4 }, { x: 0, rotation: 0, duration: .8, ease: 'power3.out' }, 85.5);
  const ff = Array.from({ length: 13 }, (_, i) => el(fm, `<img class="abs" src="shots/form_${String(i).padStart(2, '0')}.png" style="left:0;top:0;width:900px">`));
  hooks.push(t => { const k = t < 86.35 ? 0 : t < 87.75 ? Math.min(11, Math.floor((t - 86.35) / .115) + 1) : 12; ff.forEach((q, i) => { q.style.visibility = i === k ? 'inherit' : 'hidden'; }); });
  const fk = 900 / B.form.width, cu = cursor(s); const btn = [120 + (B.btn.x + B.btn.width * .62 - B.form.x) * fk, 150 + (B.btn.y + 22 - B.form.y) * fk], tim = [120 + (B.time.x + 90 - B.form.x) * fk, 150 + (B.time.y + 26 - B.form.y) * fk];
  const thl = div(fm, `position:absolute;left:${(B.time.x - B.form.x) * fk - 6}px;top:${(B.time.y - B.form.y) * fk - 6}px;width:${B.time.width * fk + 12}px;height:${B.time.height * fk + 12}px;border:5px solid var(--orange);border-radius:18px`); ft(thl, { opacity: 0, scale: 1.2 }, { opacity: 1, scale: 1, duration: .25 }, 87.6); to(thl, { opacity: 0, duration: .25 }, 88.35);
  ft(cu, { x: 1150, y: 1120 }, { x: tim[0], y: tim[1], duration: .9, ease: 'power2.inOut' }, 86.75); to(cu, { x: btn[0], y: btn[1], duration: .6, ease: 'power2.inOut' }, 88.15); to(cu, { scale: .78, duration: .09, yoyo: true, repeat: 1 }, 88.85); to(cu, { opacity: 0, duration: .25 }, 89.2);
  to(fm, { scale: .985, duration: .09, yoyo: true, repeat: 1 }, 88.87);
  // result + keepsake printed from the slot
  const ask = words(s, 'The minute your daughter was born?', 'position:absolute;left:1100px;top:330px;width:720px;font-size:104px;z-index:4'); say(ask, C.mia + .1, .2); to(ask, { opacity: 0, y: -40, duration: .25 }, C.mia + 1.5);
  const wait = words(s, "There's a truck for *that,* too.", 'position:absolute;left:1100px;top:380px;width:720px;font-size:104px;z-index:4'); say(wait, C.mia + 1.75, .11); mark(wait.ms, C.mia + 2.5, .35); to(wait, { opacity: 0, x: 60, duration: .3 }, 88.95);
  to(fm, { x: -1200, duration: .6, ease: 'power3.in' }, 89.05);
  const res = div(s, 'left:110px;top:330px;width:900px;height:234px;overflow:hidden;background:var(--paper);z-index:5', `<img src="shots/match.png" style="width:1010px;margin:26px 0 0 22px">`, 'card'); res.firstElementChild.style.cssText = 'width:850px;margin:26px 0 0 24px'; ft(res, { x: -1150 }, { x: 0, duration: .7, ease: 'back.out(1.1)' }, 89.45);
  const yours = words(s, 'Your block. *Your_ticket.*', 'position:absolute;left:110px;top:690px;font-size:88px;z-index:5;white-space:nowrap'); say(yours, 91.35, .16); mark(yours.ms, 92.1, .5);
  const slot = div(s, 'position:absolute;left:1120px;top:60px;width:700px;height:34px;border-radius:17px;background:var(--ink);z-index:7'); ft(slot, { scaleX: 0 }, { scaleX: 1, duration: .4, ease: 'back.out(1.5)' }, 89.4);
  const pr = div(s, 'position:absolute;left:1140px;top:78px;width:660px;height:900px;overflow:hidden;z-index:6'), kp = el(pr, '<img class="abs" src="shots/keepsake.png" style="left:0;top:0;width:660px;border:3px solid var(--ink)">');
  ft(kp, { y: -890 }, { y: 0, duration: 1.7, ease: 'steps(14)' }, 89.75); to(slot, { scaleX: 0, duration: .25 }, 91.55); to(pr, { rotation: 3, y: 26, duration: .5, ease: 'back.out(2.5)' }, 91.6); burst(s, 1470, 300, 91.65, 30, 520, 260);
  hooks.push(t => { pr.style.boxShadow = t > 91.6 ? '0 10px 0 rgba(44,38,33,.16)' : 'none'; });
}

/* ================= 7. FINALE 94 - 105.5 ================= */
{
  const s = scene(93.9, 200, 6); const wr = div(s, 'position:absolute;inset:0'); const w = world(wr, 'w3', { sunX: 1650, sunY: -20 });
  ft(s, { clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0% 0 0)', duration: .4, ease: 'power3.inOut' }, 93.9);
  num('w3', 5600, 5.4, 93.9, 'none'); num('w3', 6100, 1.0, 99.3, 'power2.out');
  val('t9', -900); num('t9', 480, 1.0, 94.0, 'power3.out'); num('t9', 560, 5, 95, 'sine.inOut');
  const tr = truck(s, 900, 'left:0;top:548px;z-index:5'); hooks.push(t => { tr.style.transform = `translate(${S.t9}px,${t < 100 ? Math.sin(t * 32) * 2 : 0}px)`; spin(tr, (S.t9 + S.w3) * .8); });
  // road signs
  [['No account', 0, '#3F7382'], ['No cookies', .72, '#C9533B'], ['No ads', 1.42, '#6EA179']].forEach(([t, d, c], i) => { const g = div(s, `position:absolute;left:${190 + i * 545}px;top:150px;width:450px;transform-origin:50% 700px;z-index:3`, `<div style="position:absolute;left:213px;top:120px;width:24px;height:580px;background:var(--paper-deep);border:3px solid var(--ink)"></div><div class="h" style="position:relative;background:${c};color:#FFFDF8;border:4px solid var(--ink);border-radius:16px;font-size:76px;text-align:center;padding:34px 0 42px;box-shadow:0 8px 0 rgba(44,38,33,.18)">${t}</div>`); ft(g, { y: 900, rotation: 14 }, { y: 0, rotation: 0, duration: .5, ease: 'back.out(1.5)' }, C.no + d - .08); to(g, { x: -2300, duration: .55, ease: 'power2.in' }, 96.45 + i * .05); });
  const js = words(s, 'Just Bitcoin,', 'top:130px;font-size:130px', 'c h'), ms = words(s, 'finally *making_sense.*', 'top:285px;font-size:130px', 'c h'); say(js, C.sense + .05, .2); say(ms, C.sense + .95, .2); mark(ms.ms, C.sense + 1.6, .5); to([js, ms], { y: -620, duration: .45, ease: 'back.in(1.4)' }, 99.55);
  // easter eggs from the real Depot: shades + waving driver
  const sh = w.sun.querySelector('.shades'); ft(sh, { opacity: 0, y: -40 }, { opacity: 1, y: 0, duration: .4, ease: 'bounce.out' }, 98.0);
  const drv = el2(tr.querySelector('svg'), `<g transform="translate(6 -2) scale(1)" stroke-linecap="round"><path d="M436 105q3-17 21-17t21 17Z" fill="#3F7382"/><path d="M450 93l7 7 7-7" stroke="#FFFDF8"/><rect x="443" y="66" width="29" height="29" rx="13" fill="#E5B96B"/><path d="M443 74q-1-13 13-13t15 11l6 2q0 3-34 2Z" fill="#3F7382"/><path d="M452 81v2m11-2v2m-9 4q4 5 8 0" stroke-width="2.6" fill="none"/><g class="hand"><path d="M444 99q-12 14-14-5l8-2 6 7Z" fill="#3F7382"/><path d="M431 95q-7-4-6-12q0-3 3-2v-4q2-3 4 0q3-4 5 1l1 7q4-5 5 0l-5 9Z" fill="#FFFDF8"/></g></g>`);
  drv.setAttribute('stroke', '#2C2621'); drv.setAttribute('stroke-width', '2'); const hand = drv.querySelector('.hand'); hooks.push(t => { hand.setAttribute('transform', `rotate(${-8 + 20 * Math.sin(t * 10)} 437 99)`); });
  // end card
  const ttl = div(s, 'top:110px;font-size:150px;font-weight:800;white-space:nowrap;z-index:4', [...'Timechain Express'].map(ch => `<span class="w">${ch}</span>`).join(''), 'c h'); ft(ttl.querySelectorAll('.w'), { y: -420, rotation: () => 60 * (rnd() - .5) }, { y: 0, rotation: 0, duration: .7, ease: 'bounce.out', stagger: .025 }, 99.85);
  const url = div(s, 'left:50%;top:330px;font-size:64px;padding:18px 56px 24px;background:var(--orange);color:#FFFDF8;z-index:4', 'timechainexpress.com', 'pill h'); gsap.set(url, { xPercent: -50 }); ft(url, { scale: 0, rotation: -8 }, { scale: 1, rotation: 0, duration: .55, ease: 'back.out(2)' }, 100.75);
  const go = words(s, 'Go find *your_truck.*', 'top:465px;font-size:72px;z-index:4', 'c h'); say(go, C.end + 1.95, .16); mark(go.ms, C.end + 2.5, .45);
  const l1 = rig(s, '#57,043', 330, 'left:90px;top:712px;z-index:4'), l2 = rig(s, '#979,515', 330, 'left:1510px;top:712px;z-index:4'); ft(l1, { x: -600 }, { x: 0, duration: .8, ease: 'back.out(1.1)' }, 100.6); ft(l2, { x: 600 }, { x: 0, duration: .8, ease: 'back.out(1.1)' }, 100.8);
  [l1, l2].forEach((r, i) => to(r, { y: -40, duration: .14, ease: 'power2.out', yoyo: true, repeat: 3 }, 103.75 + i * .1));
  tl.to(S, { duration: .01 }, 0); burst(s, 500, 420, 103.7, 40, 700, 420); burst(s, 1420, 420, 103.75, 40, 700, 420);
  const beep = el(s, '<svg class="abs" width="54" height="90" viewBox="44 15 26 50" fill="none" stroke="#2C2621" stroke-width="4" stroke-linecap="round" style="left:1450px;top:752px;z-index:9"><path d="M47 29l10-9m-7 20h14m-17 11 10 9"/></svg>'); hooks.push(t => { const u = t - 103.7; beep.style.opacity = (u > 0 && u < .18) || (u > .3 && u < .75) ? 1 : 0; });
}

/* ---------- playback ---------- */
tl.to({}, { duration: .01 }, END);
window.seek = t => { tl.seek(t, true); for (const h of hooks) h(t); };
window.ready = (async () => { await document.fonts.ready; await Promise.all(['700 40px Fraunces', '800 40px Fraunces', '600 40px Fraunces', '700 20px Figtree', '600 20px Figtree', '700 20px "JetBrains Mono"'].map(f => document.fonts.load(f))); await Promise.all([...document.images].map(i => i.decode())); window.seek(0); return END; })();
if (location.hash === '#play') window.ready.then(() => { const a = performance.now(); (function f() { window.seek((performance.now() - a) / 1000 % END); requestAnimationFrame(f); })(); });
