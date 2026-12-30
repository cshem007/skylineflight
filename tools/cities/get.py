# all layers for the ten cities, +-2700 m, one process per layer
import sys;sys.path.insert(0,sys.argv[1]);t=sys.argv[2]
import ov,json,math,os,pyarrow as pa,pyarrow.parquet as pq,pyarrow.compute as pc
C=json.load(open('cities.json'));half=2700
R=json.load(open(f'data/index_{t}.json'))
drop={'names','cartography','wikidata','source_tags'}
only=sys.argv[3:]
for q,c in C.items():
    if only and q not in only:continue
    out=f'data/x_{t}_{q}.parquet'
    if os.path.exists(out):continue
    x,y=c['lon'],c['lat'];dy=half/111320;dx=dy/math.cos(math.radians(y));bb=(x-dx,y-dy,x+dx,y+dy)
    hit=lambda b:b[0]<=bb[2] and b[2]>=bb[0] and b[1]<=bb[3] and b[3]>=bb[1]
    # files are sorted on a space curve: look at the ones whose first box is near, plus neighbours
    order=sorted(range(len(R)),key=lambda i:abs((R[i][1]+R[i][3])/2-x)+abs((R[i][2]+R[i][4])/2-y))
    cand=[];[cand.append(j) for i in order[:40] for j in (i,i-1,i+1,i-2) if 0<=j<len(R) and j not in cand]
    tabs=[];n=0
    for i in cand[:110]:
        pf=ov.opn(R[i][0]);h=[r for r,b in enumerate(ov.boxes(pf)) if hit(b)]
        if not h:continue
        cols=[c for c in pf.schema_arrow.names if c not in drop or c=='names' and t!='segment']
        for g in h:
            b=pf.read_row_group(g,columns=['bbox'],use_threads=False)['bbox'].combine_chunks();f=b.field
            m=pc.and_(pc.and_(pc.less_equal(f('xmin'),bb[2]),pc.greater_equal(f('xmax'),bb[0])),pc.and_(pc.less_equal(f('ymin'),bb[3]),pc.greater_equal(f('ymax'),bb[1])))
            k=pc.sum(m).as_py() or 0
            if k:tabs.append(pf.read_row_group(g,columns=cols,use_threads=False).filter(m));n+=k
    if tabs:pq.write_table(pa.concat_tables(tabs,promote_options='default'),out,compression='zstd')
    print(t,q,n,'MB',round(ov.BYTES[0]/1e6),flush=True)
