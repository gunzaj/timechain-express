// node render.cjs sheet <t...>            -> stills in shots/check_*.jpg
// node render.cjs video <fps> <workers>   -> out/silent.mp4
const {chromium}=require('playwright'),{spawn,execFileSync}=require('child_process'),fs=require('fs'),path=require('path');
const D=__dirname; const url='file://'+D+'/film.html';
const open=async()=>{const b=await chromium.launch({args:['--allow-file-access-from-files','--hide-scrollbars']});const p=await b.newPage({viewport:{width:1920,height:1080}});p.on('pageerror',e=>console.log('PAGE ERROR',e.message));p.on('console',m=>{if(/error|warn/.test(m.type()))console.log(m.text())});await p.goto(url);const end=await p.evaluate(()=>window.ready);return{b,p,end}};
const warm=(p,t)=>p.evaluate(t=>{for(let x=0;x<t;x+=.05)window.seek(x);window.seek(t)},t);
(async()=>{const[m,...a]=process.argv.slice(2);fs.mkdirSync(D+'/out',{recursive:true});
if(m==='sheet'){const ts=a.map(Number),{b,p}=await open();let last=0;for(const t of ts){await p.evaluate(([l,t])=>{for(let x=l;x<t;x+=.05)window.seek(x);window.seek(t)},[last,t]);last=t;await p.screenshot({path:`${D}/out/check_${t.toFixed(2).padStart(6,'0')}.jpg`,type:'jpeg',quality:80})}await b.close();return}
const fps=+a[0]||30,W=+a[1]||4,only=a[2]===undefined?-1:+a[2],{b,end}=await open();await b.close();const N=Math.round(end*fps);
await Promise.all(Array.from({length:W},async(_,w)=>{if(only>=0&&w!==only)return;const s=Math.floor(N*w/W),e=Math.floor(N*(w+1)/W),{b,p}=await open();await warm(p,s/fps);
const ff=spawn('ffmpeg',['-v','error','-y','-f','image2pipe','-c:v','mjpeg','-framerate',fps,'-i','-','-c:v','libx264','-preset','fast','-crf','15','-pix_fmt','yuv420p','-threads','1',`${D}/out/part${w}.mp4`],{stdio:['pipe','inherit','inherit']});
for(let i=s;i<e;i++){await p.evaluate(t=>window.seek(t),i/fps);const buf=await p.screenshot({type:'jpeg',quality:95});if(!ff.stdin.write(buf))await new Promise(r=>ff.stdin.once('drain',r));if((i-s)%300===0)console.log(`w${w} ${i-s}/${e-s}`)}
ff.stdin.end();await new Promise(r=>ff.on('close',r));await b.close()}));
fs.writeFileSync(D+'/out/list.txt',Array.from({length:W},(_,w)=>`file part${w}.mp4`).join('\n'));
execFileSync('ffmpeg',['-v','error','-y','-f','concat','-i',D+'/out/list.txt','-c','copy',D+'/out/silent.mp4']);console.log('done',N)})();
