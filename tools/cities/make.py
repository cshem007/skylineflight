# Turns raw map extracts into one small file per city. Local metres: x east, z south, origin = city centre.
import sys,json,math,gzip,struct,random,collections,os,numpy as np,pyarrow.parquet as pq,shapely
from shapely import STRtree,box,Polygon,LineString
from shapely.ops import substring,unary_union
from scipy.ndimage import minimum_filter,gaussian_filter,median_filter
from PIL import ImageColor
C=json.load(open('cities.json'));q=sys.argv[1];c=C[q];x0,y0=c['lon'],c['lat'];OUT=sys.argv[2]
kx=111320*math.cos(math.radians(y0));ky=111132.95-559.85*math.cos(2*math.radians(y0));kx=111412.84*math.cos(math.radians(y0))-93.5*math.cos(3*math.radians(y0));NEAR=700;FAR=2500;rnd=random.Random(5)
def geo(w):return shapely.transform(shapely.from_wkb(w),lambda p:np.c_[(p[:,0]-x0)*kx,-(p[:,1]-y0)*ky])
def load(t):
    f=f'data/x_{t}_{q}.parquet'
    if not os.path.exists(f):return []
    R=pq.read_table(f).to_pylist()
    for r in R:r['g']=geo(r['geometry'])
    return R
polys=lambda g:[p for p in getattr(g,'geoms',[g]) if p.geom_type=='Polygon' and p.area>.5] if g is not None and not g.is_empty else []
FB=box(-FAR,-FAR,FAR,FAR);WB=box(-3950,-3950,3950,3950)
# terrain: remove the building bumps, then shift so the centre is 0
E=np.load(f'data/t_{q}.npy');G=25.;HN=4200;hilly=q in('thimphu',)
E=np.maximum(E,np.percentile(E,1)-3) if not hilly else E
E=median_filter(E,5);E=gaussian_filter(E if hilly else gaussian_filter(minimum_filter(E,7),1),1.2 if hilly else 2.6)
def samp(x,z):
    u=np.clip((np.asarray(x)+HN)/G,0,E.shape[1]-1.001);v=np.clip((np.asarray(z)+HN)/G,0,E.shape[0]-1.001);i=u.astype(int);j=v.astype(int);f=u-i;h=v-j
    return E[j,i]*(1-f)*(1-h)+E[j,i+1]*f*(1-h)+E[j+1,i]*(1-f)*h+E[j+1,i+1]*f*h
gg=np.arange(-HN,HN+1,G);GX,GZ=np.meshgrid(gg,gg)
# water
W=[]
wl=[r for r in load('water') if r['subtype'] not in('physical',) or r['class'] in('sea','ocean','bay','strait')]
wp=[(g,r) for r in wl if not r['is_intermittent'] and (r.get('level') or 0)>=0 for g in polys(r['g'].buffer(0))]
seg=load('segment');streams=[r["g"].intersection(WB) for r in wl if r['g'].geom_type.endswith('LineString') and r['class'] in('stream','river','canal') and (r.get('level') or 0)>=0]
U=unary_union([g.intersection(WB) for g,_ in wp]) if wp else None;drape=[]
for p in polys(U):
    if p.area<60:continue
    a=shapely.points(GX.ravel(),GZ.ravel());b=p.bounds
    m=(GX>b[0]-60)&(GX<b[2]+60)&(GZ>b[1]-60)&(GZ<b[3]+60);xs,zs=GX[m],GZ[m]
    d=shapely.distance(p,shapely.points(xs,zs)) if len(xs) else np.array([])
    ins=samp(xs[d<=0],zs[d<=0]) if (d<=0).any() else samp([p.representative_point().x],[p.representative_point().y])
    if hilly and np.percentile(ins,92)-np.percentile(ins,8)>7:drape.append(p);continue
    L=float(np.percentile(ins,25));W.append((p.simplify(.5),L));k=np.clip(d/60,0,1);k=k*k*(3-2*k);E[m]=L*(1-k)+E[m]*k
Z0=float(samp(0,0));E-=Z0;W=[(p,L-Z0) for p,L in W]
# heights
A=np.load(f'data/a_{q}.npy');O=np.load(f'data/o_{q}.npy') if os.path.exists(f'data/o_{q}.npy') else None
def area_h(x,z):
    i=min(A.shape[0]-1,max(0,int((z+2800)/5600*A.shape[0])));j=min(A.shape[1]-1,max(0,int((x+2800)/5600*A.shape[1])));v=A[i,j];return v if 1<v<150 else None
def goog(g):
    b=g.bounds;j0,j1=int((b[0]+2800)/4),int((b[2]+2800)/4)+1;i0,i1=int((b[1]+2800)/4),int((b[3]+2800)/4)+1;w=O[max(0,i0):i1,max(0,j0):j1];w=w[w>1.5]
    return float(np.percentile(w,70)) if w.size else None
B=[r for r in load('building') if not r['is_underground']];PT=[r for r in load('building_part') if not r['is_underground']];how=collections.Counter();ov=c.get('heights',{})
known=[]
for r in B:
    r['g']=r['g'].buffer(0);r['c']=r['g'].centroid;f=r['num_floors'];h=r['height'];r['area']=r['g'].area
    if h and .5<h<700 :r['h']=h;r['how']='map'
    elif f and 0<f<120:r['h']=f*3.25+1.2;r['how']='floors'
    else:r['h']=None;continue
    if r['area']>40:known.append((r['c'].x,r['c'].y,r['h'],r['area']))
KP=np.array(known) if known else np.zeros((0,4));dens=len(known)/max(1,len(B))
for r in B:
    if r['h'] is None:
        s=r['area'];x,z=r['c'].x,r['c'].y;h=None
        if O is not None:h=goog(r['g']);r['how']='satellite'
        if h is None:
            r['how']='estimate';a=area_h(x,z)
            if len(KP)>30:
                d=np.hypot(KP[:,0]-x,KP[:,1]-z)+60*np.abs(np.log(KP[:,3]/max(s,20)));i=np.argpartition(d,8)[:9];h=float(np.median(KP[i,2]));far=d[i].mean()
                if a and far>220:h=a*rnd.uniform(.7,1.2)
            else:h=(a or 7)*rnd.uniform(.6,1.25)
            if s<45:h=min(h,rnd.uniform(3,6))
            elif s<90:h=min(h,rnd.uniform(6,13))
            h*=rnd.uniform(.93,1.07)
        r['h']=min(max(3,h),60 if r['how']=='estimate' else 140)
    if r['class']in('garage','garages','shed','kiosk','hut','toilets','roof') and r['how']!='map':r['h']=min(r['h'],4.5)
    if abs(r['c'].x)<FAR and abs(r['c'].y)<FAR:how[r['how']]+=1
def col(s):
    if not s:return 0
    try:a=ImageColor.getrgb(s.strip().replace('_','').replace(' ',''));return 0x1000|(a[0]>>4)<<8|(a[1]>>4)<<4|a[2]>>4
    except Exception:return 0
RS=dict(pyramidal=1,cone=1,conical=1,dome=2,onion=2,gabled=3,hipped=4,mansard=5,gambrel=3,round=7,saltbox=3,half_hipped=4,sawtooth=0,skillion=6)
MAT=dict(glass=1,metal=0,brick=2,stone=3)
def s16(v):return max(-32768,min(32767,int(round(v))))
LIM=3270                                             # 16 bits, 10 cm steps: a shape must start within 3.27 km of the centre
def near_holes(p):return Polygon(p.exterior,[i for i in p.interiors if (np.abs(np.asarray(i.coords)).max(1)<=LIM).any()])      # islands too far away to store: leave them out
def ring(o,p,step=10):
    if np.abs(np.asarray(p.coords)).max()>LIM:p=p.segmentize(2500)
    a=np.round(np.asarray(p.coords)[:-1]*step).astype(int);ok=np.nonzero(np.abs(a).max(1)<=LIM*step)[0]
    if not len(ok):o+=[3,0,0,0,0,0,0];return        # completely outside: an empty triangle
    a=np.roll(a,-ok[0],0);o.append(len(a));px=pz=0
    for x,z in a:o+=[s16(x-px),s16(z-pz)];px,pz=x,z
def emit(o,g,h,mn,rs,rh,wc,rc,mat,flags=None):
    n=0
    for p in polys(g):
        if p.exterior.is_ccw is False:p=shapely.geometry.polygon.orient(p,1)
        rs_=rs if len(p.interiors)==0 or rs in(0,5) else 0
        o+=[1+len(p.interiors),s16(h*10),s16(mn*10),rs_|mat<<4,s16(rh*10),wc,rc];ring(o,p.exterior);[ring(o,i) for i in p.interiors];n+=1
        if rs_==5:
            e=np.asarray(p.exterior.coords);fl=[0]*(len(e)-1)
            if flags is not None:
                m=(e[1:]+e[:-1])/2;d=e[1:]-e[:-1];L=np.hypot(d[:,0],d[:,1])+1e-6;nx=np.c_[d[:,1],-d[:,0]]/L[:,None];pt=shapely.points(m+nx*.9);t,k=flags
                for a,b in t.query(pt,predicate='within').T:
                    if b!=k:fl[a]=1
            o+=fl
    return n
byb=collections.defaultdict(list)
for p in PT:byb[p['building_id']].append(p)
skip=[tuple(t) for t in c.get('skip',[])];low=c.get('low',[])            # low: [x, z, radius, height], old palace areas: low houses with dark tiled roofs
for r in B:
    r['low']=next((l for l in low if math.hypot(r['c'].x-l[0],r['c'].y-l[1])<l[2]),None)
    if r['low']:r['h']=min(r['h'],r['low'][3])*rnd.uniform(.85,1.1);r['facade_color']='#cdb59a';r['roof_color']='#555b60'
B=[r for r in B if not any(math.hypot(r['c'].x-t[0],r['c'].y-t[1])<t[2] for t in skip)]
slope=c.get('slope');near=[];mid=[];big=[]
for r in B:
    x,z=r['c'].x,r['c'].y
    if abs(x)<=NEAR and abs(z)<=NEAR or r['low']:near.append(r)
    elif abs(x)<=FAR and abs(z)<=FAR:
        if r['h']>45 or (r['id'] in byb and r['names'] and r['area']>1200) or r['class'] in('cathedral',):big.append(r)
        else:mid.append(r)
bo=[];nb=0;tree=STRtree([r['g'] for r in near])
def parts(r,o):
    n=0;P=byb.get(r['id'],[]);cov=sum(p['g'].area for p in P)
    if not P:return 0
    for p in P:
        h=p['height'] or (p['num_floors'] or 0)*3.25 or r['h'];mn=p['min_height'] or (p['min_floor'] or 0)*3.25 or 0
        if mn>=h:continue
        g=p['g'].buffer(0).simplify(.15);b=g.minimum_rotated_rectangle if g.area>0 else None
        if b is None or b.geom_type!='Polygon':continue
        e=np.asarray(b.exterior.coords);w=min(np.hypot(*(e[1]-e[0])),np.hypot(*(e[2]-e[1])));rs=RS.get(p['roof_shape'],0);rh=p['roof_height'] or {1:w*.6,2:w*.5,3:w*.35,4:w*.35,5:2.5,6:w*.25,7:w*.4}.get(rs,0)
        if g.area<.55*b.area:rh=min(rh,3)            # a ring or an L: its box says nothing about the roof
        if r['low']:h=min(h,r['low'][3]+2);rh=min(rh,2.2);mn=min(mn,h-1)
        n+=emit(o,g,h,mn,rs,min(rh,h-mn),col(p['facade_color'] or r['facade_color']),col(p['roof_color'] or r['roof_color']),4 if r.get('ruin') else MAT.get(p['facade_material'],3 if not p['facade_material'] else 0))
    if cov<.75*r['area']:
        rest=r['g'].difference(unary_union([p['g'].buffer(.2) for p in P]))
        lo=min((p['height'] or r['h'] for p in P),default=r['h']);n+=emit(o,rest.simplify(.4),min(r['h'],lo),0,0,0,col(r['facade_color']),col(r['roof_color']),0)
    return n
for i,r in enumerate(near+big):
    ruin=any(math.hypot(r['c'].x-p[0],r['c'].y-p[1])<p[2] for p in c.get('plain',[])) and r['h']<=27;r['ruin']=ruin
    k=parts(r,bo)
    if k:nb+=k;continue
    g=r['g'].simplify(.5);rs=RS.get(r['roof_shape'],-1);b=g.minimum_rotated_rectangle;w=0
    if g.area<8:continue
    e=np.asarray(b.exterior.coords);w=min(np.hypot(*(e[1]-e[0])),np.hypot(*(e[2]-e[1])));rh=r['roof_height'] or {1:w*.5,2:w*.5,3:w*.35,4:w*.35,5:3,7:w*.3}.get(rs,0)
    if g.area<.55*b.area:rh=min(rh,3)
    if r['low']:rh=min(rh,2.2);r['h']=min(r['h'],r['low'][3])
    if rs<0:
        rs=0
        if r['low'] and w<26:rs=4;rh=max(1.6,w*.3);r['h']+=rh*.7;r['how']='map'
        elif slope and not ruin and r['h']<slope[2] and r['area']<2500 and i<len(near) and r['class'] not in('roof',):rs=5;rh=min(slope[1],r['h']*.4)
    if rs==6:rs=0
    mn=r['min_height'] or (r['h']-1 if r['class']=='roof' else 0)
    if r['how']!='map' and rs in(1,2,3,4):r['h']+=rh*.6
    nb+=emit(bo,g,max(r['h'],mn+.5),mn if mn<r['h'] else 0,rs,min(rh,r['h']*.7),col(r['facade_color']),col(r['roof_color']),4 if ruin else MAT.get(r['facade_material'],1 if r['class']in('office',) or r['h']>55 else 0),(tree,i) if i<len(near) else None)
# distant blocks: merge neighbours of similar height
mo=[];nm=0;cell=collections.defaultdict(list)
for r in mid:cell[(int(r['c'].x//160),int(r['c'].y//160),int(r['h']//5))].append(r)
for k,l in cell.items():
    u=unary_union([r['g'].buffer(1.3,join_style=2) for r in l]).buffer(-1.3,join_style=2).simplify(2.2);a=sum(r['area'] for r in l);h=sum(r['h']*r['area'] for r in l)/max(a,1)
    for p in polys(u):
        if p.area<(55 if h>7 else 90):continue
        p=Polygon(p.exterior,[i for i in p.interiors if Polygon(i).area>220]);nm+=emit(mo,p,h,0,0,0,0,0,0)
WU=unary_union([Polygon(p.exterior,[i for i in p.interiors if Polygon(i).area>4000]).buffer(3).buffer(-3) for p,_ in W if p.area>1500]) if W else None;WU=None if WU is None or WU.is_empty else WU;SH=WU.boundary if WU is not None else None
# roads, painted on the ground; bridges become decks
WD=dict(motorway=13,trunk=13,primary=12,secondary=10.5,tertiary=9,residential=7,unclassified=7,living_street=6,service=4,pedestrian=6,footway=2.2,cycleway=2.2,steps=2.4,path=1.6,bridleway=2,track=3,unknown=3.5);KIND=dict(pedestrian=1,footway=1,steps=1,cycleway=1,path=1,bridleway=1,track=1)
ro=[];br=[];nr=nbr=0
for r in seg:
    if r['subtype'] not in('road','rail') or r['g'].geom_type!='LineString':continue
    rail=r['subtype']=='rail';w=3.4 if rail else WD.get(r['class'],4);k=2 if rail else KIND.get(r['class'],0);cut=[]
    for lv in r['level_rules'] or []:
        if lv['value'] and lv['value']<0:cut.append((lv['between'] or [0,1],-1))
    for fl in (r['road_flags'] if not rail else r['rail_flags']) or []:
        if 'is_tunnel' in fl['values'] or 'is_indoor' in fl['values']:cut.append((fl['between'] or [0,1],-1))
        elif 'is_bridge' in fl['values']:cut.append((fl['between'] or [0,1],1))
    if rail and r['class']=='subway' and not cut:cut=[] 
    pts=sorted({0,1,*[round(v,6) for b,_ in cut for v in b]})
    for a,b in zip(pts,pts[1:]):
        t=[s for bt,s in cut if bt[0]-1e-6<=a and bt[1]+1e-6>=b]
        if -1 in t:continue
        g=substring(r['g'],a,b,normalized=True)
        for l in getattr(g.intersection(FB),'geoms',[g.intersection(FB)]):
            if l.geom_type!='LineString' or l.length<1:continue
            isb=1 in t;l=l.simplify(.3 if not isb else .5);far=max(abs(l.centroid.x),abs(l.centroid.y))
            if isb and WU is not None and l.length>8 and (w>3 or far<1300) and l.intersection(WU).length>5:
                m=max(1,math.ceil(l.length/12));pp=[l.interpolate(i/m,normalized=True) for i in range(m+1)];br+=[m+1,s16(w*10+(16 if k==0 else 0)),k]
                for p in pp:d=SH.distance(p) if WU.contains(p) else 0;br+=[s16(p.x*10),s16(p.y*10),s16((float(samp(p.x,p.y))+.35+5.5*(1-math.exp(-d/22)))*10)]
                nbr+=1;continue
            if far>1000 and (k==1 and w<5 or w<5 and not rail):continue
            a_=np.round(np.asarray(l.coords)*10).astype(int);ro+=[len(a_),s16(w*10),k];px=pz=0;nr+=1
            for x,z in a_:ro+=[s16(x-px),s16(z-pz)];px,pz=x,z
for l in streams:
    for g in getattr(l,'geoms',[l]):
        g=g.intersection(box(-LIM,-LIM,LIM,LIM))
        if g.geom_type=='LineString' and g.length>5:
            a_=np.round(np.asarray(g.simplify(.6).coords)*10).astype(int);ro+=[len(a_),70 if q=='thimphu' else 40,3];px=pz=0;nr+=1
            for x,z in a_:ro+=[s16(x-px),s16(z-pz)];px,pz=x,z
# green and paved areas
land=load('land');lu=load('land_use');go=[];ng=0;TR=[];WOOD=[]
def kind(r):
    s,k=r['subtype'],r['class']
    if s=='forest':return 1
    if s in('grass','shrub','wetland') :return 0
    if s=='sand' or k in('bare_rock','shingle'):return 2
    if s in('park','horticulture','golf','managed') or k in('recreation_ground','playground','cemetery','village_green'):return 0
    if s in('pedestrian',) :return 3
    if k in('pitch','track','stadium'):return 4
    if k=='railway':return 5
    if s=='agriculture':return 0
    return None
order={0:1,1:2,2:3,5:0,3:4,4:5}
L=[(order[k],k,r) for r in land+lu if (r.get('level') or 0)>=0 and (k:=kind(r)) is not None]
for _,k,r in sorted(L,key=lambda t:(t[0],-t[2]['g'].area)):
    for p in polys(r['g'].buffer(0).intersection(WB)) if r['g'].geom_type.endswith('Polygon') else []:
        far=max(abs(p.centroid.x),abs(p.centroid.y))
        if p.area<(12 if far<900 else 400):continue
        p=p.simplify(.4 if far<900 else 2)
        if p.is_empty or p.geom_type!='Polygon':continue
        p=near_holes(p);go+=[1+len(p.interiors),k];ring(go,p.exterior);[ring(go,i) for i in p.interiors];ng+=1
        if k in(0,1) and p.area>300:WOOD.append((p,k,r['subtype']))
for p in map(near_holes,drape):go+=[1+len(p.interiors),6];p=p.simplify(.6);go[-2]=1+len(p.interiors);ring(go,p.exterior);[ring(go,i) for i in p.interiors];ng+=1
for r in land:
    if r['subtype']=='tree':
        g=r['g']
        if g.geom_type=='Point':TR.append((g.x,g.y))
        elif g.geom_type=='LineString':TR+=[(p.x,p.y) for p in (g.interpolate(d) for d in np.arange(0,g.length,8))]
real=len(TR);nt=sum(abs(x)<800 and abs(z)<800 for x,z in TR)
bt=STRtree([r['g'] for r in B]);den=c.get('trees',1)
for p,k,s in WOOD:
    far=max(abs(p.centroid.x),abs(p.centroid.y));per=(90 if k else 420 if s in('park','horticulture') else 1500)*(1 if far<1100 else 4)/den;b=p.bounds;n=min(4000,int(p.area/per));shapely.prepare(p);have=0
    if not k and n:
        pts=[t for t in TR[:real] if b[0]<t[0]<b[2] and b[1]<t[1]<b[3]];have=len(pts)
        if have>n*.35:continue
    a=np.c_[[rnd.uniform(b[0],b[2]) for _ in range(n*3)],[rnd.uniform(b[1],b[3]) for _ in range(n*3)]] if n else []
    if n:TR+=[tuple(t) for t in a[shapely.contains_xy(p,a)][:n]]
TR=[t for t in TR if abs(t[0])<FAR and abs(t[1])<FAR]
if TR:
    P=shapely.points(np.array(TR));bad=set(bt.query(P,predicate='within')[0].tolist())
    if polys(U):bad|=set(np.nonzero(shapely.contains(U,P))[0].tolist()) if False else set(np.nonzero([U.contains(p) for p in P])[0].tolist()) if len(P)<60000 else set()
    TR=[t for i,t in enumerate(TR) if i not in bad]
a=[t for t in TR if max(abs(t[0]),abs(t[1]))<760];b=[t for t in TR if max(abs(t[0]),abs(t[1]))>=760];rnd.shuffle(a);rnd.shuffle(b);TR=a[:7000]+b[:6000];to=[s16(v*10) for t in TR for v in t]
wo=[]
W=[(near_holes(p),L) for p,L in W]
for p,L in W:p=shapely.geometry.polygon.orient(p,1);wo+=[1+len(p.interiors),s16(L*10)];ring(wo,p.exterior);[ring(wo,i) for i in p.interiors]
T=np.clip(np.round(E[4:-4:2,4:-4:2]*10),-32000,32000).astype(int);tn=T.shape[0];td=np.diff(T,axis=1,prepend=0).ravel().tolist()
S=dict(terrain=td,near=bo,mid=mo,roads=ro,bridges=br,areas=go,trees=to,water=wo);tot=sum(how.values())
H=dict(id=q,name=c['name'],lat=y0,lon=x0,elev=round(Z0),tn=tn,step=50,near=NEAR,far=FAR,sections={k:len(v) for k,v in S.items()},counts=dict(buildings=tot,parts=nb,blocks=nm,trees=len(TR),mappedTrees=real),heights={k:round(100*v/tot) for k,v in how.items()},data='Overture Maps 2026-12-16')
hb=json.dumps(H,ensure_ascii=False).encode();hb+=b' '*(-len(hb)%4);raw=struct.pack('<I',len(hb))+hb+b''.join(np.array(v,dtype='<i2').tobytes() for v in S.values())
open(f'{OUT}/{q}.city','wb').write(gzip.compress(raw,9,mtime=0));print(q,'KB',os.path.getsize(f'{OUT}/{q}.city')//1024,H['counts'],H['heights'],'near',len(near),'big',len(big),'water',len(W),len(drape),'roads',nr,'bridges',nbr,'areas',ng,'terrain',T.min()/10,T.max()/10)
