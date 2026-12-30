# Builds the leaf cluster picture (public/tex/leaf.webp) from photographed leaves: Poly Haven shrub_01, CC0.
# usage: leaves.py <diffuse.png> <alpha.png> <out.webp>
import sys,math,random,numpy as np
from PIL import Image
from scipy.ndimage import label,find_objects
D=np.asarray(Image.open(sys.argv[1]).convert('RGB')).astype(float)/255;a=np.asarray(Image.open(sys.argv[2])).astype(float);a/=a.max()
l,n=label(a>.6);R=random.Random(4);leaf=[]
for i,s in enumerate(find_objects(l)):
    m=l[s]==i+1;A=m.sum();h,w=m.shape
    if A<6000 or A>60000 or h>450 or w>330 or s[0].start<250 and s[1].start<300 or s[1].start<250 and s[0].start>400:continue   # skip flowers, bark and the brown leaves
    c=D[s]*1.;g=c.mean(2);k=g/g[m].mean();o=np.dstack([np.clip(.62*k*(c[...,j]/c[...,j][m].mean())**.35,0,1) for j in range(3)]+[m*1.]);leaf.append(Image.fromarray((o*255).astype(np.uint8),'RGBA'));print(s,A)
S=1024;im=Image.new('RGBA',(S,S),(0,0,0,0));N=620
def put(x,y,an,L,b):
    f=R.choice(leaf);w=max(4,int(f.width*L/f.height*R.uniform(.8,1)));q=np.asarray(f.resize((w,int(L)),Image.LANCZOS)).astype(float);q[...,:3]*=b;q=Image.fromarray(np.clip(q,0,255).astype(np.uint8),'RGBA');P=Image.new('RGBA',(int(L*2),int(L*2)));P.paste(q,(int(L-w/2),0));P=P.rotate(-math.degrees(an)-90+180,resample=Image.BICUBIC);im.alpha_composite(P,(int(max(0,min(S-2*L-1,x-L))),int(max(0,min(S-2*L-1,y-L)))))
for i in range(N):
    t=i/N;r=math.sqrt(R.random())*(1-.12*t)*452;an=R.random()*6.283;x=552+math.cos(an)*r;y=476+math.sin(an)*r;put(x,y,an+R.uniform(-.9,.9),R.uniform(46,80),(.55+.5*t)*R.uniform(.86,1.14))
im.paste((205,205,196,255),(0,S-72,72,S));im=im.resize((512,512),Image.LANCZOS);im.save(sys.argv[3],quality=82,method=6);print(len(leaf),im.size)
