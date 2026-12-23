import sys,glob
from PIL import Image,ImageDraw
fs=sorted(glob.glob(sys.argv[1]+'/check_*.jpg'));c=3;w,h=640,360
o=Image.new('RGB',(c*w,-(-len(fs)//c)*h))
for i,f in enumerate(fs):
    im=Image.open(f).resize((w,h));ImageDraw.Draw(im).text((6,4),f[-10:-4],fill='red');o.paste(im,(i%c*w,i//c*h))
o.save(sys.argv[2],quality=85)
