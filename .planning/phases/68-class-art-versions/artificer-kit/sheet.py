import sys,glob
from PIL import Image,ImageDraw
A,out,*pats=sys.argv[1:]; f=[p for q in pats for p in sorted(glob.glob(f'{A}/output/{q}'))]; W=440; n=min(5,len(f)); r=-(-len(f)//n)
s=Image.new('RGB',(n*(W+6),r*(W+24)),(22,33,62)); d=ImageDraw.Draw(s)
for i,p in enumerate(f):
    x,y=i%n*(W+6),i//n*(W+24); s.paste(Image.open(p).convert('RGB').resize((W,W)),(x,y+18)); d.text((x+4,y+2),p.replace('\\','/').split('/')[-1],fill='white')
s.save(f'{A}/{out}')
