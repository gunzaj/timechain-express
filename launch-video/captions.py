import json
s=json.load(open('script.json'));c=json.load(open('cues.json'));t=json.load(open('audio/timing.json'))
f=lambda x:f'{int(x//3600):02}:{int(x//60%60):02}:{int(x%60):02},{int(round(x%1*1000))%1000:03}'
open('out/captions.srt','w').write('\n'.join(f"{i+1}\n{f(c[l['id']])} --> {f(c[l['id']]+t[l['id']]['dur']+.15)}\n{l.get('caption',l['text'])}\n" for i,l in enumerate(s['lines'])))
