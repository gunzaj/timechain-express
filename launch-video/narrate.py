# Renders script.json with the open-source Kokoro voice model (Apache 2.0).
# usage: python narrate.py <dir with kokoro.onnx + voices.bin>
import json,sys,os,numpy as np,soundfile as sf
from kokoro_onnx import Kokoro
m=sys.argv[1]; here=os.path.dirname(os.path.abspath(__file__)); s=json.load(open(f'{here}/script.json'))
k=Kokoro(f'{m}/kokoro.onnx',f'{m}/voices.bin'); out={}
for l in s['lines']:
    a,sr=k.create(l['text'],voice=s['voice'],speed=l['speed'],lang='en-us')
    nz=np.where(np.abs(a)>.01)[0]; a=a[max(0,nz[0]-400):nz[-1]+2400]
    a[-1200:]*=np.linspace(1,0,1200); sf.write(f"{here}/audio/{l['id']}.wav",a,sr)
    # silent gaps = where words can be synced
    e=np.array([np.sqrt(np.mean(a[i:i+480]**2)) for i in range(0,len(a)-480,240)])>.012
    gaps=[];st=None
    for i,v in enumerate(e):
        if not v and st is None: st=i
        if v and st is not None:
            if i-st>=9: gaps.append([round(st*.01,2),round(i*.01,2)])
            st=None
    out[l['id']]={'dur':round(len(a)/sr,3),'gaps':gaps}
json.dump(out,open(f'{here}/audio/timing.json','w'),indent=0)
for k_,v in out.items(): print(k_,v)
print('total',sum(v['dur'] for v in out.values()))
