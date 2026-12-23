import {readFileSync as r,writeFileSync as w} from 'node:fs';
const d=new URL('.',import.meta.url).pathname,j=p=>JSON.parse(r(d+p));
const f=j('../src/lib/fixtures.json');
w(d+'data.js','window.DATA='+JSON.stringify({art:j('shots/art.json'),boxes:j('shots/boxes.json'),cues:j('cues.json'),timing:j('audio/timing.json'),block:f.blocks[0],sum:f.exampleSummary}));
