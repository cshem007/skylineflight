import json,pyarrow.parquet as pq,numpy as np,math
C=json.load(open('cities.json'))
for t in ['building','segment','land_use','water']:
    for q,c in C.items():
        b=pq.read_table(f'data/x_{t}_{q}.parquet',columns=['bbox'])['bbox'].combine_chunks();x=(b.field('xmin').to_numpy()-c['lon'])*111320*math.cos(math.radians(c['lat']));y=(b.field('ymin').to_numpy()-c['lat'])*111320
        h,_,_=np.histogram2d(-y,x,bins=5,range=[[-2700,2700]]*2);z=int((h==0).sum());print(t,q,'' if not z else f'EMPTY {z}/25',h.astype(int).tolist() if z and t in('building','segment') else '')
