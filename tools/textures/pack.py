# Packs Poly Haven photos (CC0) into small pictures for src/surface.ts.
# usage: pack.py <folder with name_d.jpg, name_n.jpg, name_r.jpg> <public/tex>
# *_c.webp = colour divided by its own average (the city keeps its own colours), *_n.webp = normal x, normal y, roughness.
import sys,numpy as np
from PIL import Image
from concurrent.futures import ThreadPoolExecutor
A,O=sys.argv[1:3]
L=['asphalt_04','concrete_pavement','leafy_grass','sandy_gravel_02','painted_plaster_wall','red_brick','concrete_wall_008','stone_tile_wall','clay_roof_tiles_02','grey_roof_tiles_02','tarred_gravel','bark_brown_02']
def blur(a,s):   # large, soft, seamless average: removes light and dark patches that would repeat across a street
    f=np.fft.rfft2(a,axes=(0,1));h,w=a.shape[:2];y=np.fft.fftfreq(h)[:,None];x=np.fft.rfftfreq(w)[None];return np.fft.irfft2(f*np.exp(-2*(np.pi*s)**2*(x*x+y*y))[...,None],s=(h,w),axes=(0,1))
def one(t):
    i,n=t;I=lambda o:Image.open(f'{A}/{n}_{o}.jpg').convert('RGB').resize((1024,1024),Image.LANCZOS);c=(np.asarray(I('d'))/255.)**2.2
    m=c.mean((0,1));b=blur(c,130);c=c/(b*.75+m*.25);g=c.mean(2,keepdims=True);c=g+(c-g)*(.5 if n in('red_brick','clay_roof_tiles_02') else .35);c=c/c.mean((0,1))
    c=np.clip(c*.4,0,1)**(1/2.2);N=np.asarray(I('n')).copy();r=np.asarray(I('r'))[...,0].astype(float);N[...,2]=np.clip(r-r.mean()+128,0,255);s=0
    for z in(1024,512):
        for k,a in(('c',c*255),('n',N)):
            p=f'{O}/{i}{k}{z}.webp';Image.fromarray(a.astype(np.uint8)).resize((z,z),Image.LANCZOS).save(p,quality=72 if k=='c' else 78,method=6);s+=__import__('os').path.getsize(p) if z==1024 else 0
    return n,s//1024,r.mean()/255
with ThreadPoolExecutor(4) as e:
    for r in e.map(one,enumerate(L)):print(r)
