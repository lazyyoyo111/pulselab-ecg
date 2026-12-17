"""Download a deterministic PTB-XL subset and pack the original signal bytes."""
import csv, hashlib, ast, base64, json, time, urllib.request, concurrent.futures, struct
from pathlib import Path
base='https://physionet-open.s3.amazonaws.com/ptb-xl/1.0.3/'
root=Path(__file__).resolve().parents[1]
dest=root.parent/'心电数据备份'/'PTB-XL-1.0.3'
dest.mkdir(exist_ok=True)
digest=lambda b:hashlib.sha256(b).hexdigest()
sums={}
def get(name):
    p=dest/name
    if p.exists() and (not sums or digest(p.read_bytes())==sums[name]): return p
    p.parent.mkdir(exist_ok=True,parents=True)
    for attempt in range(5):
        try:
            with urllib.request.urlopen(base+name,timeout=45) as r: b=r.read()
            if sums and digest(b)!=sums[name]:raise ValueError('checksum '+name)
            p.write_bytes(b)
            return p
        except Exception:
            if attempt==4:raise
            time.sleep(2**attempt)
sums={name:h for h,name in (line.split() for line in get('SHA256SUMS.txt').read_text().splitlines() if line.strip())}
get('LICENSE.txt')
meta=get('ptbxl_database.csv')
codes=get('scp_statements.csv')
mapping={r['']:r['diagnostic_class'] for r in csv.DictReader(codes.open(encoding='utf-8-sig'))}
rows=list(csv.DictReader(meta.open(encoding='utf-8-sig')))
chosen=[]
used=set()
for label in ['NORM','MI','STTC','CD','HYP']:
    count=0
    for row in rows:
        if row['validated_by_human']!='True' or row['patient_id'] in used:continue
        tags=ast.literal_eval(row['scp_codes'])
        groups=sorted(set(mapping.get(k) for k,v in tags.items() if v>=80 and mapping.get(k)))
        if label not in groups:continue
        used.add(row['patient_id'])
        chosen.append(dict(id='P'+row['ecg_id'].zfill(5),path=row['filename_lr'],groups=groups,tags=list(tags),category=label))
        count+=1
        if count==64:break
    assert count==64
chosen.sort(key=lambda r:r['id'])
def fetch(row):
    name=row['path']
    h=get(name+'.hea').read_text().splitlines()
    b=get(name+'.dat').read_bytes()
    assert h[0].split()[1:4]==['12','100','1000'] and len(b)==24000
    cols=list(zip(*struct.iter_unpack('<12h',b)))
    for i,col in enumerate(cols):
        spec=h[i+1].split()
        assert spec[1]=='16' and spec[2]=='1000.0(0)/mV' and int(spec[5])==col[0] and int(spec[6])%65536==sum(col)%65536
    row['names']=[line.split()[-1] for line in h[1:13]]
    row['sha256']=digest(b)
    row['raw']=base64.b64encode(b).decode()
with concurrent.futures.ThreadPoolExecutor(8) as pool:
    for n,_ in enumerate(pool.map(fetch,chosen),1):
        if n%20==0: print(n,flush=True)
assert len({r['sha256'] for r in chosen})==len(used)==320
(root/'data/ptb.js').write_text('globalThis.PTBRecords='+json.dumps(chosen,separators=(',',':'))+';\n',encoding='utf8')
(dest/'subset.json').write_text(json.dumps([{k:v for k,v in r.items() if k!='raw'} for r in chosen],indent=2),encoding='utf8')
print('Verified and packed',len(used))
