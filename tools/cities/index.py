# read only the head of each parquet footer; decode the first row group's bbox stats
import sys;sys.path.insert(0,sys.argv[1]); t=sys.argv[2]
import ov,struct,json
from concurrent.futures import ThreadPoolExecutor
class T:
    def __init__(s,b): s.b=b;s.i=0
    def vi(s):
        r=sh=0
        while 1:
            c=s.b[s.i];s.i+=1;r|=(c&127)<<sh;sh+=7
            if c<128:return r
    def zz(s): n=s.vi();return (n>>1)^-(n&1)
    def val(s,t):
        if t==1:return True
        if t==2:return False
        if t==3:s.i+=1;return s.b[s.i-1]
        if t in(4,5,6):return s.zz()
        if t==7:s.i+=8;return struct.unpack('<d',s.b[s.i-8:s.i])[0]
        if t==8:n=s.vi();s.i+=n;return s.b[s.i-n:s.i]
        if t in(9,10):return s.lst()
        if t==12:return s.st()
        raise Exception(t)
    def lst(s,mx=10**9):
        h=s.b[s.i];s.i+=1;n=h>>4;e=h&15
        if n==15:n=s.vi()
        o=[]
        for _ in range(min(n,mx)):
            if e in(1,2): s.i+=1;o.append(s.b[s.i-1]==1)
            else:o.append(s.val(e))
        return o
    def st(s,top=False):
        o={};f=0
        while 1:
            h=s.b[s.i];s.i+=1
            if h==0:return o
            d=h>>4;f=f+d if d else s.zz()
            if top and f==4:o[4]=s.lst(1);return o
            o[f]=s.val(h&15)
def one(k):
    n=ov.S[k];L=struct.unpack('<I',ov.rng(k,n-8,n)[:4])[0]
    m=T(ov.rng(k,n-8-L,n-8-L+min(L,40000))).st(True)[4][0]
    r={}
    for c in m[1]:
        c=c[3];p=[x.decode() for x in c[3]]
        if p[0]=='bbox':
            st=c[12];f=lambda b:struct.unpack('<f' if len(b)==4 else '<d',b)[0]
            r[p[1]]=f(st[6] if p[1].endswith('min') else st[5])
    return [k,r['xmin'],r['ymin'],r['xmax'],r['ymax'],L]
fs=ov.files(t)
with ThreadPoolExecutor(12) as ex: R=list(ex.map(one,fs))
json.dump(R,open(f'data/index_{t}.json','w'))
print(t,len(R),'footer total MB',sum(r[5] for r in R)/1e6,'read',ov.BYTES[0]/1e6)
for q,(x,y) in dict(paris=(2.3488,48.8534),nairobi=(36.8233,-1.2864),thimphu=(89.639,27.4728)).items():
    d=sorted((abs((r[1]+r[3])/2-x)+abs((r[2]+r[4])/2-y),i,[round(v,1) for v in r[1:5]]) for i,r in enumerate(R))[:6];print(q,d)
