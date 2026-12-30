import sys,json,math,os,re,io,urllib.request as U,numpy as np,rasterio
from rasterio.windows import from_bounds
from rasterio.enums import Resampling
from pyproj import Transformer
from PIL import Image
C=json.load(open('cities.json'));q=sys.argv[1];c=C[q];x,y=c['lon'],c['lat'];H=4200
def get(u):return U.urlopen(U.Request(u),timeout=60).read()
# terrain on a 25 m grid, local metres (x east, z south)
z=14;n=2**z;kx=111320*math.cos(math.radians(y));g=np.arange(-H,H+1,25.);X,Z=np.meshgrid(g,g);lon=x+X/kx;lat=y-Z/111320
px=(lon+180)/360*n*256;py=(1-np.arcsinh(np.tan(np.radians(lat)))/math.pi)/2*n*256
tx0,tx1=int(px.min()//256),int(px.max()//256);ty0,ty1=int(py.min()//256),int(py.max()//256);src=set()
M=np.zeros(((ty1-ty0+2)*256,(tx1-tx0+2)*256))
for a in range(tx0,tx1+1):
    for b in range(ty0,ty1+1):
        r=U.urlopen(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{a}/{b}.png');src.add(r.headers.get('x-amz-meta-x-imagico-composer-sources',''))
        t=np.asarray(Image.open(io.BytesIO(r.read())).convert('RGB')).astype(float);M[(b-ty0)*256:(b-ty0+1)*256,(a-tx0)*256:(a-tx0+1)*256]=t[...,0]*256+t[...,1]+t[...,2]/256-32768
u=px-tx0*256-.5;v=py-ty0*256-.5;i=np.clip(u.astype(int),0,M.shape[1]-2);j=np.clip(v.astype(int),0,M.shape[0]-2);f=u-i;h=v-j
E=M[j,i]*(1-f)*(1-h)+M[j,i+1]*f*(1-h)+M[j+1,i]*(1-f)*h+M[j+1,i+1]*f*h
np.save(f'data/t_{q}.npy',E);print(q,'terrain',E.min().round(),E.max().round(),src)
dx=2800/kx;dy=2800/111320
with rasterio.open('/vsicurl/https://jrc-ghsl.s3.amazonaws.com/ghs-built-h-anbh/r2023a/4326/3asec/2018/GHS_BUILT_H_ANBH_E2018_GLOBE_R2023A_4326_3ss_V1_0.tif') as d:
    a=d.read(1,window=from_bounds(x-dx,y-dy,x+dx,y+dy,d.transform)).astype(float);np.save(f'data/a_{q}.npy',a);print(q,'ghsl',a.shape,np.percentile(a[a>0],[50,95]).round())
ep=dict(cairo=32636,brasilia=32723,thimphu=32645,nairobi=32737,buenosaires=32721).get(q)
if ep:
    L=json.loads(get(f'https://storage.googleapis.com/storage/v1/b/open-buildings-temporal-data/o?maxResults=1000&prefix=v1/manifests'));its=L['items']
    while 'nextPageToken' in L:L=json.loads(get(f'https://storage.googleapis.com/storage/v1/b/open-buildings-temporal-data/o?maxResults=1000&prefix=v1/manifests&pageToken='+L['nextPageToken']));its+=L['items']
    t=Transformer.from_crs(4326,ep,always_xy=True);cx,cy=t.transform(x,y);out=None
    for nm in [i['name'] for i in its if f'EPSG_{ep}_2023' in i['name']]:
        m=json.loads(get('https://storage.googleapis.com/open-buildings-temporal-data/'+nm))
        for ts in m['tilesets']:
            for s in ts['sources']:
                A=s['affineTransform'];w=s['dimensions'];x0,y1=A['translateX'],A['translateY'];x1=x0+w['width']*A['scaleX'];y0=y1+w['height']*A['scaleY']
                if x1<cx-2800 or x0>cx+2800 or y1<cy-2800 or y0>cy+2800:continue
                N=1400
                if out is None:out=np.full((N,N),-1.)
                with rasterio.open('/vsicurl/'+(m['uriPrefix']+s['uris'][0]).replace('gs://','https://storage.googleapis.com/')) as d:
                    bx0,bx1,by0,by1=max(x0,cx-2800),min(x1,cx+2800),max(y0,cy-2800),min(y1,cy+2800);j0,j1=round((bx0-cx+2800)/4),round((bx1-cx+2800)/4);i0,i1=round((cy+2800-by1)/4),round((cy+2800-by0)/4)
                    if j1<=j0 or i1<=i0:continue
                    r=d.read(2,window=from_bounds(bx0,by0,bx1,by1,d.transform),out_shape=(i1-i0,j1-j0),resampling=Resampling.average);out[i0:i1,j0:j1]=np.maximum(out[i0:i1,j0:j1],r)
    if out is None:print(q,'no google heights',ep)
    else:np.save(f'data/o_{q}.npy',out);print(q,'google',out.shape,'covered %',round(100*(out>=0).mean()),'p50/95/max of >2m',np.percentile(out[out>2],[50,95,100]).round(1))
