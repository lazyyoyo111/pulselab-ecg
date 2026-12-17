from pathlib import Path
import base64,json,csv,hashlib
import numpy as np
root=Path(__file__).resolve().parents[1]
db=root.parent/'心电数据备份/PTB-XL-1.0.3'
meta={'P'+r['ecg_id'].zfill(5):r for r in csv.DictReader((db/'ptbxl_database.csv').open(encoding='utf-8-sig'))}
out=root/'data/hires'
out.mkdir(exist_ok=True)
rows=json.loads((db/'subset.json').read_text())
sums={n:h for h,n in (l.split() for l in (db/'SHA256SUMS.txt').read_text().splitlines() if l.strip())}
for r in rows:
    id=r['id'];m=meta[id];r['age']=float(m['age']) if m['age'] else None;r['sex']={'0':'男','1':'女'}.get(m['sex'],'未知')
    name=m['filename_hr']
    for ext in ['.dat','.hea']:
        assert hashlib.sha256((db/(name+ext)).read_bytes()).hexdigest()==sums[name+ext]
    h=(db/(name+'.hea')).read_text().splitlines()
    x=(db/(name+'.dat')).read_bytes()
    assert len(x)==120000 and h[0].split()[1:4]==['12','500','5000'] and [l.split()[-1] for l in h[1:13]]==r['names']
    assert all(l.split()[2]=='1000.0(0)/mV' for l in h[1:13])
    y=np.frombuffer(x,dtype='<i2').reshape(-1,12)/1000
    a=y[:,1]
    r['mini']=np.round(a[:1500].reshape(-1,5).mean(1),3).tolist()
    (out/(id+'.js')).write_text("globalThis.PulseHD['"+id+"']='"+base64.b64encode(x).decode()+"';",encoding='utf8')
(root/'data/cases.js').write_text('globalThis.PulseCases='+json.dumps(rows,ensure_ascii=False,separators=(',',':'))+';',encoding='utf8')
