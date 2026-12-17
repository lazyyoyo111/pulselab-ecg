"""Fixed record split. No patient data, no network, no validation-driven early stopping."""
from pathlib import Path
import json,time,sys
root=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root.parents[1]/'output/train_env'))
import numpy as np,torch
from torch import nn
torch.set_num_threads(3)
torch.manual_seed(408)
rng=np.random.default_rng(408)
folder=root.parents[1]/'output/cohort'
records=json.loads((folder/'index.json').read_text())
assert sum(r['fold']==-1 for r in records)==10
groups=['NLRej','AaJS','VE','F','/fQ']
labels='NSVFQ'
def convert(code):
    return next((i for i,g in enumerate(groups) if code in g),4)
def waves(r,s):
    fs=r['fs']
    x=np.fromfile(folder/(r['id']+'.bin'),dtype='<f4')
    z=np.interp(np.array(s)[:,None]+np.arange(-48,16)[None,:]*fs/160,np.arange(len(x)),x)
    return torch.from_numpy(((z-z.mean(1,keepdims=True))/np.maximum(.05,z.std(1,keepdims=True))).astype('float32')).unsqueeze(1)
def samples(folds,k):
    X=[];Y=[]
    for r in records:
        if r['fold'] not in folds:continue
        n=(folder/(r['id']+'.bin')).stat().st_size//4
        rows=[(i,convert(c)) for i,c in r['refs'] if convert(c)<k and .3*r['fs']<=i<n-.1*r['fs']]
        if rows:
            s,y=zip(*rows); X.append(waves(r,s)); Y.extend(y)
    return torch.cat(X),torch.tensor(Y)
class Model(nn.Module):
    def __init__(self,k,res):
        super().__init__()
        self.a=nn.Conv1d(1,12,7,padding=3)
        self.b=nn.Conv1d(12,12,5,padding=2)
        self.res=res
        if res:self.c=nn.Conv1d(12,12,5,padding=2)
        self.out=nn.Linear(12*16,k)
    def encode(self,x):
        a=nn.functional.max_pool1d(self.a(x).relu(),2)
        b=self.b(a).relu()
        if self.res:b=(a+self.c(b)).relu()
        return nn.functional.max_pool1d(b,2).flatten(1)
    def forward(self,x):return self.out(self.encode(x))
def matrix(y,p,k):return np.bincount(np.asarray(y)*k+np.asarray(p),minlength=k*k).reshape(k,k).tolist()
report=dict(train=[],validation=[],test=[],models=[],flows=[],quality=[],external=[],mapping=groups)
for r in records:
    fold=r['fold']
    if fold>0:report['train' if fold<=3 else 'validation' if fold==5 else 'test'].append(r['id'])
for k,res in [(3,False),(5,True),(5,False)]:
    X,Y=samples([1,2,3],k); vx,vy=samples([5],k); tx,ty=samples([4],k)
    m=Model(k,res);opt=torch.optim.Adam(m.parameters(),lr=.003)
    weights=torch.bincount(Y).float()**(-.55)
    ce=nn.CrossEntropyLoss(weight=weights)
    history=[];t0=time.perf_counter()
    for epoch in range(8):
        losses=[]
        for ix in torch.randperm(len(Y)).split(256):
            opt.zero_grad()
            loss=ce(m(X[ix]),Y[ix]);loss.backward();opt.step();losses.append(loss.item())
        with torch.no_grad():history.append([round(float(np.mean(losses)),4),round(ce(m(vx),vy).item(),4)])
        print(k,res,epoch,history[-1],flush=True)
    elapsed=time.perf_counter()-t0
    with torch.no_grad():
        start=time.perf_counter(); z=m(tx).argmax(1);elapsed_ms=1000*(time.perf_counter()-start)
        report['models'].append(dict(name=('ResNet' if res else '1D-CNN')+' · '+str(k),classes=labels[:k],
            matrix=matrix(ty,z,k),val=matrix(vy,m(vx).argmax(1),k),trainCounts=torch.bincount(Y).tolist(),
            params=sum(v.numel() for v in m.parameters()),seconds=round(elapsed,2),ms=round(elapsed_ms,2),history=history))
        name='res5' if res else 'cnn'+str(k)
        export={key:val.tolist() for key,val in m.state_dict().items()}
        (root/'data'/(name+'.js')).write_text('globalThis.'+name+'='+json.dumps(export,separators=(',',':'))+';',encoding='utf8')
        if k==5 and not res:
            idx=rng.choice(len(ty),1000,replace=False)
            a=m.encode(tx[idx]).numpy();a-=a.mean(0);u,s,_=np.linalg.svd(a,full_matrices=False)
            report['pca']=np.column_stack(((u[:,:2]*s[:2]).round(3),ty[idx])).tolist()
            np.save(folder/'embedding.npy',a)
            report['example']=[tx[0,0].tolist(),m(tx[:1]).softmax(1)[0].tolist()]
# D uses a past-only derivative threshold. Peak at i is emitted after 100 ms.
def causal(r):
    x=np.fromfile(folder/(r['id']+'.bin'),dtype='<f4');fs=r['fs']
    d=np.abs(np.diff(x,prepend=x[0]));s=np.cumsum(d*d)
    hist=np.maximum(1,np.arange(len(s)).clip(max=fs*3))
    cut=np.maximum(.045,3*np.sqrt(np.maximum(0,(s-s[(np.arange(len(s))-fs*3).clip(min=0)])/hist)))
    out=[]
    for j in np.flatnonzero(d>cut):
        if j+36>=len(x) or (out and j<=out[-1]+.24*fs):continue
        out.append(int(j+np.argmax(np.abs(x[j:j+32]-x[j-20:j].mean()))) if j>=20 else int(j))
    return out
@torch.no_grad()
def evaluate(r,peaks):
    fs=r['fs'];refs=r['refs']
    pred=m(waves(r,peaks)).argmax(1).tolist()
    mat=np.zeros((6,6),int)
    i=j=0
    while i<len(refs) or j<len(peaks):
        a=refs[i][0] if i<len(refs) else float('inf')
        b=peaks[j] if j<len(peaks) else float('inf')
        if abs(a-b)<=round(.15*fs):
            mat[convert(refs[i][1]),pred[j]]+=1;i+=1;j+=1
        elif a<b:mat[convert(refs[i][1]),5]+=1;i+=1
        else:mat[5,pred[j]]+=1;j+=1
    return mat
tests=[r for r in records if r['fold']==4]
for name,func in [('A · 参考峰位',lambda r:[s for s,c in r['refs']]),('B · 自动峰位',lambda r:r['peaks']),('D · 因果检测',causal)]:
    report['flows'].append([name,sum(evaluate(r,func(r)) for r in tests).tolist()])
for r in records:
    if r['fold']==0 or r['id']=='118':
        report['flows'].append(['C · '+r['id'],evaluate(r,r['peaks']).tolist()])
    if r['fold']==-1:
        report['external'].append([r['id'],evaluate(r,r['peaks']).tolist()])
for high in [True,False]:
    ys=[];ps=[]
    for r in tests:
        picks=[(s,convert(c)) for s,c in r['refs'] if (r['q'][s//3600]>=80)==high]
        if picks:
            samples_,y=zip(*picks);ys.extend(y)
            with torch.no_grad():ps.extend(m(waves(r,samples_)).argmax(1).tolist())
    report['quality'].append(['质量 ≥80' if high else '质量 <80',matrix(ys,ps,5) if ys else [[0]*5]*5])
(root/'results/deep.json').write_text(json.dumps(report,ensure_ascii=False),encoding='utf8')
(root/'data/deep.js').write_text('globalThis.PulseDeep='+json.dumps(report,ensure_ascii=False)+';',encoding='utf8')
print('DONE',flush=True)
