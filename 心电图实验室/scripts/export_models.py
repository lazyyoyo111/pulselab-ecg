"""Export fixed-input 64 sample CNNs and validate the ONNX representation."""
from pathlib import Path
import sys,json
root=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root.parents[1]/'output/onnx_env'))
import onnx,numpy as np
from onnx import helper as H,TensorProto as T,numpy_helper
from onnx.reference import ReferenceEvaluator
test=json.loads((root/'results/deep.json').read_text(encoding='utf8'))['example']
for name in ['cnn3','cnn5','res5']:
    state=json.loads((root/('data/'+name+'.js')).read_text().split('=',1)[1].rstrip(';\r\n'))
    initial=[numpy_helper.from_array(np.array(v,dtype='float32'),k) for k,v in state.items()]
    nodes=[]
    def op(kind,inputs,out,**attrs):
        nodes.append(H.make_node(kind,inputs,[out],**attrs))
        return out
    def conv(x,n,p):
        return op('Conv',[x,n+'.weight',n+'.bias'],n,pads=[p,p])
    def relu(x):return op('Relu',[x],x+'r')
    def pool(x):return op('MaxPool',[x],x+'p',kernel_shape=[2],strides=[2])
    a=pool(relu(conv('wave','a',3)))
    b=relu(conv(a,'b',2))
    if name=='res5':b=relu(op('Add',[a,conv(b,'c',2)],'sum'))
    flat=op('Flatten',[pool(b)],'features',axis=1)
    scores=op('Gemm',[flat,'out.weight','out.bias'],'logits',transB=1)
    op('Softmax',[scores],'scores',axis=1)
    graph=H.make_graph(nodes,name,[H.make_tensor_value_info('wave',T.FLOAT,[None,1,64])],[H.make_tensor_value_info('scores',T.FLOAT,[None,int(name[-1])])],initial)
    model=H.make_model(graph,opset_imports=[H.make_opsetid('',17)],ir_version=9)
    onnx.checker.check_model(model)
    out=ReferenceEvaluator(model).run(None,{'wave':np.array([[test[0]]],dtype='float32')})[0]
    assert np.isclose(out.sum(),1)
    if name=='cnn5':np.testing.assert_allclose(out[0],test[1],atol=1e-5)
    onnx.save(model,root/('results/'+name+'.onnx'))
    print(name,out.round(4))
