from pathlib import Path
import gzip,base64,json,shutil
root=Path(__file__).resolve().parents[1]
lib=root.parents[1]/'output/ocr_build/node_modules'
if (root/'node_modules/tesseract.js-core').exists():lib=root/'node_modules'
core=lib/'tesseract.js-core'
engine=(core/'tesseract-core-lstm.wasm.js').read_text(encoding='utf8')
data=gzip.decompress((lib/'@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz').read_bytes())
worker=engine+"""
onmessage=async e=>{
 try{
 const m=await TesseractCore(),api=new m.TessBaseAPI();
 m.FS.writeFile('/eng.traineddata',Uint8Array.from(atob('"""+base64.b64encode(data).decode()+"""'),c=>c.charCodeAt(0)));
 if(api.Init('/','eng',1))throw Error('字库加载失败');
 api.SetPageSegMode(11);
 m.FS.writeFile('/input',e.data);
 if(api.SetImageFile(1,0))throw Error('图像解码失败');
 const text=api.GetUTF8Text();postMessage({text});api.End();
 }catch(error){postMessage({error:String(error)})}
};
"""
(root/'vendor/ocr.js').write_text("globalThis.OcrWorkerCode="+json.dumps(worker)+";",encoding='utf8')
shutil.copy(core/'LICENSE',root/'vendor/tesseract-LICENSE')
shutil.copy(lib/'umap-js/LICENSE',root/'vendor/umap-LICENSE')
