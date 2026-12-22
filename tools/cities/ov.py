import urllib.request,io,struct,pyarrow.parquet as pq,os,pickle
B="https://overturemaps-us-west-2.s3.amazonaws.com/"
S={l.split('\t')[0]:int(l.split('\t')[1]) for l in open('data/files.txt')}
BYTES=[0]
def rng(k,a,b):
    p=f"data/cache/{k.split('/')[-1][:30]}_{a}_{b}"
    if os.path.exists(p): return open(p,'rb').read()
    d=urllib.request.urlopen(urllib.request.Request(B+k,headers={'Range':f'bytes={a}-{b-1}'}),timeout=60).read()
    BYTES[0]+=len(d); os.makedirs('data/cache',exist_ok=True); open(p,'wb').write(d); return d
class F(io.RawIOBase):
    def __init__(s,k): s.k=k;s.n=S[k];s.p=0
    def seekable(s):return True
    def readable(s):return True
    def seek(s,o,w=0): s.p=o if w==0 else (s.p+o if w==1 else s.n+o); return s.p
    def tell(s):return s.p
    def read(s,n=-1):
        if n<0:n=s.n-s.p
        if n==0:return b''
        n=min(n,s.n-s.p); d=rng(s.k,s.p,s.p+n); s.p+=n; return d
def opn(k): return pq.ParquetFile(F(k))
def files(t): return sorted(k for k in S if f'/type={t}/' in k)
def boxes(pf):
    m=pf.metadata; names={m.schema.column(i).path:i for i in range(m.num_columns)}
    out=[]
    for r in range(m.num_row_groups):
        g=m.row_group(r)
        st=lambda c:g.column(names[c]).statistics
        out.append((st('bbox.xmin').min,st('bbox.ymin').min,st('bbox.xmax').max,st('bbox.ymax').max))
    return out
