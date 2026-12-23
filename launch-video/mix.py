# Original score + sound effects, all synthesised here, mixed with the narration.
import json,os,subprocess,numpy as np,soundfile as sf
from scipy.signal import lfilter,butter,sosfilt,fftconvolve,resample_poly
H=os.path.dirname(os.path.abspath(__file__));SR=48000;DUR=105.5;N=int(DUR*SR);rng=np.random.default_rng(4)
C=json.load(open(H+'/cues.json'));T=json.load(open(H+'/audio/timing.json'))
mus=np.zeros((N,2));fx=np.zeros((N,2));vo=np.zeros(N);wet=np.zeros((N,2))
def t_(d):return np.arange(int(d*SR))/SR
def hz(m):return 440*2**((m-69)/12)
def filt(x,lo=None,hi=None,o=2):
    if lo and hi:s=butter(o,[lo,hi],'band',fs=SR,output='sos')
    elif hi:s=butter(o,hi,'low',fs=SR,output='sos')
    else:s=butter(o,lo,'high',fs=SR,output='sos')
    return sosfilt(s,x)
def put(b,x,at,g=1,pan=0,rv=0):
    i=int(at*SR)
    if i<0:x=x[-i:];i=0
    x=x[:max(0,N-i)]
    if not len(x):return
    st=np.stack([x*np.cos((pan+1)*np.pi/4),x*np.sin((pan+1)*np.pi/4)],1)*1.414*g
    b[i:i+len(x)]+=st
    if rv:wet[i:i+len(x)]+=st*rv
_c={}
def memo(f):
    def g(*a):
        k=(f.__name__,)+a
        if k not in _c:_c[k]=f(*a)
        return _c[k]
    return g
@memo
def pluck(m,d=1.2,br=.5):
    p=SR/hz(m);n=int(p);x=np.zeros(int(d*SR));b=rng.uniform(-1,1,n);b=lfilter([br],[1,-(1-br)],b);b-=b.mean();x[:n]=b/np.abs(b).max()
    a=np.zeros(n+2);a[0]=1;a[n]=-.498;a[n+1]=-.498;y=lfilter([1],a,x);y=filt(y,60);y*=np.minimum(1,(len(y)-np.arange(len(y)))/2000);return y/np.abs(y).max()
@memo
def glock(m,d=1.4):
    t=t_(d);f=hz(m);return (np.sin(2*np.pi*f*t)*np.exp(-t*4)+.45*np.sin(2*np.pi*f*2.76*t)*np.exp(-t*9)+.2*np.sin(2*np.pi*f*5.4*t)*np.exp(-t*16))*.6
@memo
def box(m,d=2.4):
    t=t_(d);f=hz(m);return (np.sin(2*np.pi*f*t)*np.exp(-t*2.2)+.3*np.sin(2*np.pi*f*3.01*t)*np.exp(-t*6)+.12*np.sin(2*np.pi*f*6.2*t)*np.exp(-t*14))*.6
@memo
def tuba(m,d=.32):
    t=t_(d);f=hz(m);x=sum(np.sin(2*np.pi*f*k*t)/k**1.3 for k in range(1,8));return x*np.minimum(1,t/.018)*np.minimum(1,(d-t)/.06)*.5
@memo
def whistle(m,d):
    t=t_(d);f=hz(m)*(1+.006*np.sin(2*np.pi*5.6*t)*np.minimum(1,t/.25))*(1-.04*np.exp(-t*40));x=np.sin(2*np.pi*np.cumsum(f)/SR)+.12*np.sin(4*np.pi*np.cumsum(f)/SR);x+=.05*filt(rng.normal(size=len(t)),1500,5000);return x*np.minimum(1,t/.03)*np.minimum(1,(d-t)/.07)*.5
@memo
def accord(m,d):
    t=t_(d);f=hz(m);x=sum((((f*q*t)%1)*2-1) for q in(1,1.006,.995));return filt(x,150,2600)*np.minimum(1,t/.02)*np.minimum(1,(d-t)/.05)*.25
@memo
def pad(m,d):
    t=t_(d);f=hz(m);x=sum((((f*q*t+q)%1)*2-1) for q in(1,1.004,.996,2.002));return filt(x,None,900)*np.minimum(1,t/.7)*np.minimum(1,(d-t)/.7)*.2
@memo
def kick():
    t=t_(.3);return np.sin(2*np.pi*np.cumsum(48+90*np.exp(-t*32))/SR)*np.exp(-t*13)
@memo
def clap():
    t=t_(.22);n=filt(rng.normal(size=len(t)),900,4200);e=sum(np.where(t>=o,np.exp(-(t-o)*(45 if o>.02 else 160)),0) for o in(0,.011,.022));return n*e*.8
@memo
def shk(d=.06):
    t=t_(d);return filt(rng.normal(size=len(t)),6500)*np.exp(-t*55)*np.minimum(1,t/.008)*.6
@memo
def crash():
    t=t_(1.8);return filt(rng.normal(size=len(t)),4000)*np.exp(-t*3)*.35
@memo
def tick(hi=True):
    t=t_(.06);f=2300 if hi else 1650;return (np.sin(2*np.pi*f*t)*np.exp(-t*130)+.6*filt(rng.normal(size=len(t)),2500,8000)*np.exp(-t*260))
@memo
def popf(f0=320):
    t=t_(.13);return np.sin(2*np.pi*np.cumsum(f0+f0*2.2*(t/.13)**.6)/SR)*np.exp(-t*24)*np.minimum(1,t/.002)
@memo
def thud():
    t=t_(.35);return np.sin(2*np.pi*np.cumsum(62+120*np.exp(-t*45))/SR)*np.exp(-t*15)+.55*filt(rng.normal(size=len(t)),200,1800)*np.exp(-t*50)
@memo
def honk(d=.3,a=370,b=466):
    t=t_(d);x=sum((((f*t)%1)*2-1) for f in(a,a*1.005,b,b*.996));x=filt(np.tanh(x*.9),300,2600);return x*np.minimum(1,t/.012)*np.minimum(1,(d-t)/.05)*.55
def whoosh(d=.5,f0=400,f1=3500,pk=.6):
    t=t_(d);n=rng.normal(size=len(t));out=np.zeros(len(t));K=14;c=np.linspace(0,1,K)
    for k in range(K):
        fc=f0*(f1/f0)**c[k];w=np.clip(1-abs(t/d-c[k])*(K-1)/1.6,0,1);out+=filt(n,fc*.65,min(fc*1.5,20000))*w
    e=np.where(t/d<pk,(t/d/pk)**2,((1-t/d)/(1-pk))**1.2);return out*e*.9
@memo
def click():
    t=t_(.03);return filt(rng.normal(size=len(t)),1500,6000)*np.exp(-t*230)
def engine(d,f=42):
    t=t_(d);ph=np.cumsum(f*(1+.35*np.sin(np.pi*t/d)))/SR;x=((ph*2)%1*2-1)+.5*np.sin(2*np.pi*ph);return filt(x,45,340)*np.sin(np.pi*t/d)**.7*.5
def sparkle(at,root=84,g=.16,n=7):
    for i,k in enumerate([0,4,7,12,16,19,24][:n]):put(fx,glock(root+k,.9),at+i*.045,g,rng.uniform(-.6,.6),.5)

CH={'':[0,4,7],'m':[0,3,7],'7':[0,4,7,10]}
def strum(root,q,at,g=.13,up=False,mu=.55):
    n=[root+x for x in CH[q]]+[root+12];n=n[::-1] if up else n
    for i,m in enumerate(n):put(mus,pluck(m,mu,.6),at+i*.012,g*(.7 if up else 1),-.35+.1*i,.12)
def band(t0,bar,chords,mel=None,drive=0,gain=1,tubaon=True,mode='uke'):
    b=bar/4
    for k,(r,q) in enumerate(chords):
        s=t0+k*bar
        if mode=='uke':
            for bt,up in((0,0),(1,0),(1.5,1),(2.5,1),(3,0),(3.5,1)):strum(r,q,s+bt*b,.115*gain,bool(up))
        if tubaon:
            low=r-24 if r-24>=36 else r-12
            for bt,m in((0,low),(2,low+7 if low+7<50 else low-5)):put(mus,tuba(m,min(.4,b*.8)),s+bt*b,.3*gain,0,.05)
        for bt in(1,3):put(mus,clap(),s+bt*b,.17*gain,.1,.2)
        for h in range(8 if drive<2 else 16):
            st=b/2 if drive<2 else b/4;put(mus,shk(),s+h*st,.085*gain*(1 if h%2 else .6),.4)
        if drive>=1:
            for bt in((0,2) if drive==1 else(0,1,2,3)):put(mus,kick(),s+bt*b,.42*gain)
        if drive>=1:
            tones=[r+x for x in CH[q]]+[r+12]
            for h in range(8):put(mus,pluck(tones[[0,2,1,3,2,1,3,2][h]]+12,.35,.8),s+h*b/2,.085*gain,.45*(-1)**h,.15)
    if mel:
        for bt,m,ln,ins in mel:
            at=t0+bt*b
            if ins=='w':put(mus,whistle(m,ln*b),at,.13*gain,.1,.35)
            else:put(mus,glock(m,1.2),at,.17*gain,-.2,.35)

# A: sneaky
for i in range(17):
    at=.35+i*.6
    if at>10.2:break
    put(mus,pluck([45,45,52,48,45,45,51,50][i%8],.45,.9),at,.38,-.1,.12)
    if i%2:put(mus,pluck([60,63,59,62][i//2%4],.3,.9),at,.17,.3,.2)
    put(mus,tick(i%2==0),at+.3,.05,.3)
# B: road band, C major
G=[(60,''),(55,''),(57,'m'),(53,''),(60,''),(57,'m'),(62,'m'),(55,'')]
mB=[(1,76,.9,'g'),(2,79,.9,'g'),(3,81,1,'w'),(4,79,2.6,'w'),(7,76,.8,'w'),(8,77,1.5,'w'),(10,76,.7,'w'),(11,74,.8,'w'),(12,72,2.5,'w')]
mB+=[(b,m,1,'g') for b,m in((17,79),(18,76),(19.5,72),(24,81),(25,77),(26.5,74),(28,83),(29,79),(30.5,74),(33,79),(34,84),(35.5,79),(37,76),(38,79),(40,81),(41,84),(42.5,81),(44,83),(45,86),(46,83))]
band(12.0,2.05,G+[(60,''),(57,'m'),(53,''),(55,'')],mB,0)
# C: the app, D major
mC=[(b,m,1,'g') for b,m in((1,78),(2.5,81),(5,76),(6.5,81),(9,74),(10.5,78),(13,83),(14.5,79),(17,78),(18.5,86),(21,85),(22.5,81),(25,79),(26.5,83),(28,86),(30,88),(33,86),(34.5,81),(37,85),(38,88))]
band(36.6,1.96,[(62,''),(57,''),(59,'m'),(55,''),(62,''),(57,''),(55,''),(59,'m'),(55,''),(57,'')],mC,1,.92)
# D: montage, double time
mD=[(b/2,m,.5,'g') for b,m in enumerate([76,80,83,88,83,80,76,80,75,78,83,87,83,78,75,78,76,81,85,88,85,81,76,81,75,78,83,87,90,87,83,78,80,83,88,92,88,83,80,83,81,85,88,93,87,90,95,99])]
band(56.2,1.6833,[(64,''),(59,''),(57,''),(59,''),(64,''),(57,'')],mD,2,.95)
# E: time machine
put(mus,crash(),66.3,.5,0,.5)
for i in range(18):put(mus,tick(i%2==0),66.5+i*.5,.17,.25*(-1)**i,.3)
def lull(t0,bars,chords,mel,bar=2.4,g=.2,pd=.13):
    for k in range(bars):
        r,q=chords[k%len(chords)];s=t0+k*bar;ns=[r+x for x in CH[q]]
        for m in ns:put(mus,pad(m-12,bar+.9),s-.2,pd,.2*(m%3-1),.4)
        for j,m in enumerate([ns[0],ns[1],ns[2],ns[0]+12,ns[2],ns[1]]):put(mus,box(m+12),s+j*bar/6,g*.55,.5*np.sin(j),.5)
    for bt,m in mel:put(mus,box(m,3),t0+bt*bar/3,g,.0,.6)
lull(68.0,3,[(65,''),(67,''),(57,'m')],[(0,84),(1,88),(2,86),(3,86),(4.5,83),(6,84),(7,81),(8,79)],2.36)
r=whoosh(2.25,250,5200,.9);put(fx,r,75.05,.55,0,.3)
u=0;at=75.1
while at<77.2:put(fx,tick(u%2==0),at,.24,.3*(-1)**u,.1);at+=max(.035,.2*(1-(at-75.1)/2.1));u+=1
put(mus,crash()[::-1],75.4,.5,0,.2)
# pizza waltz, G major
bw=1.02
for k,(r,q) in enumerate([(55,''),(55,''),(62,'7'),(55,''),(60,''),(62,'7')]):
    s=77.35+k*bw;put(mus,tuba(r-12,.25),s,.33,0,.05)
    for j in(1,2):
        for m in CH[q]:put(mus,accord(r+m,.2),s+j*bw/3,.17,.25,.1)
for bt,m,l in((0,74,.9),(1,79,.9),(2,83,.9),(3,81,1.4),(4.5,79,.45),(5,78,.9),(6,76,.9),(7,78,.9),(8,81,.9),(9,79,2.4),(12,84,.9),(13,83,.9),(14,81,.9),(15,78,.9),(16,81,.9),(17,79,.9)):
    n=int(l*4)
    for z in range(max(1,n)):put(mus,pluck(m,.25,.85),77.35+bt*bw/3+z*bw/12,.2 if z==0 else .12,-.25,.2)
f=whoosh(1.5,300,5200,.8);put(fx,f,83.9,.5,0,.3)
u=0;at=83.95
while at<85.3:put(fx,tick(u%2==0),at,.2,.3*(-1)**u,.1);at+=.05+.1*max(0,(at-84.6));u+=1
lull(85.6,4,[(60,''),(57,'m'),(65,''),(67,'')],[(0,79),(1,84),(2,83),(3,84),(5,81),(6,81),(7,84),(8,88),(9,86),(10,91),(11,95)],2.1,.23,.17)
# F: finale, G major
mF=[(0,79,1,'w'),(1,83,1,'w'),(2,86,1.8,'w'),(4,88,1,'w'),(5,86,.8,'w'),(6,83,1.8,'w'),(8,84,1,'w'),(9,88,1,'w'),(10,86,1.8,'w'),(12,81,1,'w'),(13,83,.8,'w'),(14,86,1.8,'w')]+[(b,m,1,'g') for b,m in((12,91),(13,95),(14,98),(16,91),(17,95),(18,98),(19,103))]
band(94.0,2.0,[(55,''),(64,'m'),(60,''),(62,''),(55,'')],mF,2,1.05)
for m in(43,55,59,62,67,71,79):put(mus,pluck(m,1.5,.6),104,.24,rng.uniform(-.5,.5),.5)
put(mus,tuba(43,.5),104,.4);put(mus,kick(),104,.6);put(mus,crash(),104,.6,0,.5);put(mus,clap(),104,.3,0,.4)
# fills into sections
for a in(12.0,36.6,56.2,94.0):put(mus,crash(),a,.34,0,.4)

# ---- effects, on picture ----
def F(x,at,g,pan=0,rv=.12):put(fx,x,at,g,pan,rv)
F(whoosh(.5),.05,.3)
F(click(),3.62,.6);F(popf(500)[::-1],3.76,.35);F(thud(),3.95,.25)
for d in(0,.52,1.4,2.11):F(whoosh(.18,900,3000),C['hook2']+d-.1,.2);F(thud(),C['hook2']+d+.17,.55)
for i in range(9):F(popf(260+i*30),9.36+i*.07,.17,-.7+i*.17)
F(honk(.22),10.45,.5,-.6,.35);F(honk(.6),10.75,.62,-.4,.35);F(engine(1.9,50),10.7,.7)
F(whoosh(.9,250,4200,.5),10.85,.6)
for i in range(12):F(thud() if i%3==0 else popf(200+40*i),11.0+i*.055,.28 if i%3==0 else .14,-.6+i*.1)
F(engine(1.6,44),12.4,.4)
for i in range(17):F(popf(330+(i%5)*70),C['meet']+.1+.27+i*.035,.12,-.8+i*.1)
sparkle(13.2);F(whoosh(.5),16.7,.3);F(engine(1.3,50),16.6,.45,.3)
for i in range(16):F(tick(i%2==0),18.35+i*.024,.07,-.5+i*.06)
F(whoosh(.5,500,5000,.9),19.12,.35);F(popf(230),19.6,.6);F(thud(),19.62,.4);sparkle(19.68,79,.1,5)
F(popf(420),19.67,.25,.4);F(engine(.9,44),20.9,.35,-.3);F(popf(420),22.2,.25,.4)
for i in range(14):F(popf(240+i*22),22.2+i*.085,.16,-.5);F(thud(),22.58+i*.085,.16,.0)
F(honk(.13),25.1,.3,.1,.3);F(honk(.18),25.3,.3,.1,.3);F(engine(1.3,50),25.3,.45,.3)
for i in range(10):F(tick(i%2==0),24.55+i*.1,.14);F(tick(i%2==0),26.05+i*.09,.12)
F(engine(.9,46),26.0,.35,-.3);F(engine(1,50),27.0,.4,.3);F(whoosh(.5),27.9,.3)
for i,a in enumerate((29.9,31.55,32.3,32.85,33.3,33.7)):F(thud(),a+.03,.95,-.4+i*.16,.2);F(glock(72+[0,2,4,5,7,9][i],1),a+.05,.2,0,.4);F(engine(.7,48),a-.7,.2,-.5)
F(thud(),35.09,1.2,0,.35);sparkle(35.15,84,.17);F(engine(1.3,50),35.9,.4,.4)
F(whoosh(.7,300,3000),36.35,.4)
for a in(37.75,40.35,41.3,42.5,47.5):F(popf(360),a+.12,.25)
F(whoosh(.35,2500,5500),40.65,.14);F(whoosh(.6),39.95,.18);F(whoosh(.6),41.1,.16);F(click(),42.5,.4)
F(click(),46.38,.7);F(popf(300),46.42,.35);F(whoosh(.8),46.75,.25);F(whoosh(.5),50.3,.25)
for i in range(30):F(glock(96+(i%5),.25),50.78+i*.024,.045,rng.uniform(-.2,.8))
for i in range(34):F(glock(91+int(rng.integers(0,12)),.4),52.9+i*.02,.06,rng.uniform(-.1,.8),.2)
F(thud(),53.6,.35,.4);sparkle(54.1,86,.1,5)
F(whoosh(.45,300,6000),56.05,.45)
for d in(.0,.53,1.12,1.86):F(whoosh(.3,700,4500),C['kinds']+d-.2,.32);F(popf(420),C['kinds']+d,.26)
F(whoosh(.35,700,5000),58.93,.35)
for i in range(20):F(popf(280+i*26),59.28+i*.05,.17,-.7+(i%5)*.35)
F(whoosh(.45),61.45,.35)
def ratch(a,d,n):
    for i in range(n):F(tick(i%2==0),a+d*i/n,.12,.35)
ratch(62.35,.75,14);ratch(63.3,.7,12);ratch(64.2,.6,6);F(glock(88,1.4),64.9,.25,.3,.5)
for a,g in((66.75,.9),(67.05,.45),(67.25,.25)):F(thud(),a,g,0,.4);F(box(48),a,.4*g,0,.6)
F(whoosh(.6),69.65,.2)
F(whoosh(.4,3000,500),71.05,.25);F(thud(),71.55,.5,.1);F(popf(380),71.8,.3,.1)
for a in(72.6,72.9,73.3):F(whoosh(.25,900,2500),a,.14)
F(glock(84,1.6),73.88,.3,.1,.6);F(glock(91,1.6),74.0,.3,.1,.6)
F(thud(),77.25,.7,0,.4);F(engine(1.1,75),77.6,.3,-.4)
F(popf(300),78.6,.25);F(popf(300),79.65,.4,.3);F(popf(360),79.85,.4,.5);F(whoosh(.4),80.4,.25)
F(engine(1.1,44),80.4,.45,-.3);F(honk(.14,330,415),81.0,.2,-.2,.3);F(thud(),81.4,.3);sparkle(81.95,79,.17);F(engine(.9,55),83.6,.4,.4)
F(whoosh(.6),85.45,.2)
for i in range(11):F(click(),86.36+i*.115,.42,-.4)
for i in range(4):F(click(),87.6+i*.07,.3,-.3)
F(click(),88.88,.75,-.4);F(whoosh(.5),89.05,.25);F(popf(330),89.6,.25,-.3)
for i in range(14):F(shk(),89.78+i*.1214,1.0,.45);F(tick(False),89.78+i*.1214,.17,.45)
F(thud(),91.65,.7,.4,.3);sparkle(91.7,91,.13)
F(whoosh(.5),93.8,.4);F(engine(5.4,46),94,.3)
for d in(0,.72,1.42):F(thud(),C['no']+d+.12,.7,-.4+d*.6,.15)
F(whoosh(.6),96.4,.3);F(glock(96,1),98.15,.2,.5,.5);F(whoosh(.5),99.5,.25)
for i in range(17):F(popf(330+(i%5)*70),100.1+i*.025,.11,-.8+i*.1)
F(popf(260),100.85,.4);F(honk(.17),103.7,.42,.35,.3);F(honk(.42),104.0,.46,.35,.35);sparkle(104.0,79,.15)

# narration
for k,at in C.items():
    a,s=sf.read(f'{H}/audio/{k}.wav');a=resample_poly(a,2,1);a=filt(a,75)
    a=a/np.sqrt(np.mean(a[np.abs(a)>.02]**2))*.15;i=int(at*SR);vo[i:i+len(a)]+=a[:N-i]
vo=np.tanh(vo*1.15)/1.15
# room
ir=rng.normal(size=(int(1.5*SR),2))*np.exp(-t_(1.5)*4.6)[:,None];ir=np.stack([filt(ir[:,c],250,6000) for c in(0,1)],1);ir/=np.sqrt((ir**2).sum(0))
rev=np.stack([fftconvolve(wet[:,c],ir[:,c])[:N] for c in(0,1)],1)
# duck the band under the voice
e=np.abs(vo);w=int(.12*SR);e=fftconvolve(e,np.ones(w)/w,'same');act=np.clip(e/.03,0,1);act=lfilter([1/(.16*SR)],[1,-(1-1/(.16*SR))],np.maximum(act,np.roll(act,-int(.1*SR))))
dk=(1-.68*np.clip(act,0,1))[:,None];dfx=(1-.5*np.clip(act,0,1))[:,None]
# section dynamics: quiet problem, bouncy road, loud montage, hushed time machine, big finish
sg=np.interp(np.arange(N)/SR,[0,10.3,10.5,12,36,37,55.9,56.3,66,66.6,75,76.8,77.4,83.6,85.4,85.8,93.7,94,DUR],[.8,.8,1.1,1,1,.92,.92,1.2,1.2,.62,.66,1.1,.95,.95,1.1,.66,.8,1.25,1.3])[:,None]
dk=dk*sg
def lv(x):return 20*np.log10(np.sqrt(np.mean(x**2))+1e-9)
mix=mus*dk*.62+rev*dk*.55+fx*dfx*.62+vo[:,None]*1.05
fade=np.minimum(1,(N-np.arange(N))/(.5*SR))[:,None];mix*=fade
os.makedirs(H+'/out',exist_ok=True);sf.write(H+'/out/mix_raw.wav',mix/max(1,np.abs(mix).max()/.98),SR)
on=act>.5;print('voice',lv(vo[on]),'bed under voice',lv(((mus*.62+rev*.55)*dk+fx*dfx*.62)[on]),'music alone',lv((mus*.62)[~on]),'peak',np.abs(mix).max())
q=subprocess.run(f'ffmpeg -hide_banner -nostats -i {H}/out/mix_raw.wav -af ebur128 -f null -',shell=True,capture_output=True,text=True).stderr
I=float(q.split('Integrated loudness:')[1].split('I:')[1].split('LUFS')[0]);g=-15-I
subprocess.run(f'ffmpeg -v error -y -i {H}/out/mix_raw.wav -af "volume={g}dB,alimiter=limit=0.79:level=false:attack=3:release=80" -ar 48000 {H}/out/mix.wav',shell=True,check=True);print('LUFS',I,'gain',g)
