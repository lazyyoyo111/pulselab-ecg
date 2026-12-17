"""Download published WFDB files and verify them before use."""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
import json,urllib.request,time
base=Path(__file__).resolve().parents[2]/'心电数据备份'
def collect(folder,key,files):
    folder.mkdir(exist_ok=True)
    hashes={}
    def get(path):
        f=folder/path
        for i in range(4):
            try:
                if f.exists() and (not hashes or sha256(f.read_bytes()).hexdigest()==hashes[path]):return
                b=urllib.request.urlopen('https://physionet-open.s3.amazonaws.com/'+key+'/'+path,timeout=30).read()
                if hashes and sha256(b).hexdigest()!=hashes[path]: raise ValueError('bad checksum')
                f.parent.mkdir(exist_ok=True,parents=True)
                f.write_bytes(b)
                return
            except Exception as e:
                if i==3:raise RuntimeError('Failed '+path) from e
                time.sleep(1+i)
    get('SHA256SUMS.txt')
    hashes.update({n:h for h,n in (l.split() for l in (folder/'SHA256SUMS.txt').read_text().splitlines() if l)})
    with ThreadPoolExecutor(6) as pool:
        for i,_ in enumerate(pool.map(get,files)):
            if i%50==0:print(key,i,flush=True)
collect(base/'svdb','svdb/1.0.0',[str(id)+'.'+ext for id in range(800,810) for ext in ['hea','atr','dat']])
ptb=base/'PTB-XL-1.0.3'
collect(ptb,'ptb-xl/1.0.3',[r['path'].replace('100/','500/',1).replace('_lr','_hr')+'.'+ext for r in json.loads((ptb/'subset.json').read_text()) for ext in ['hea','dat']])
