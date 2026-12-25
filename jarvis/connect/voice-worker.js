// Optional downloads. Inference runs in this worker on the Chromebook.
let listen,talk;
const status=text=>self.postMessage({type:'status',text});
async function setup(){
 status('Loading local English recognition…');
 const lib=await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1');
 lib.env.allowLocalModels=false;lib.env.backends.onnx.wasm.numThreads=1;
 const progress=p=>{if(p.status==='progress'&&p.total>2e6)status('Loading '+p.file.split('/').pop()+' · '+Math.round(p.progress)+'%')};
 listen=await lib.pipeline('automatic-speech-recognition','onnx-community/whisper-tiny.en',{device:'wasm',dtype:'q8',progress_callback:progress});
 self.postMessage({type:'heard-ready'});
 status('Speech recognition ready. Loading the British voice…');
 const {KokoroTTS}=await import('https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/+esm');
 talk=await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX',{dtype:'q8',device:'wasm',progress_callback:progress});
 self.postMessage({type:'ready'})
}
self.onmessage=async({data:m})=>{
 try{
  if(m.type==='load')return await setup();
  if(m.type==='hear'){
   const x=Float32Array.from(m.pcm,v=>v/32768);
   let peak=0;for(const v of x)peak=Math.max(peak,Math.abs(v));
   if(peak<.004)throw Error('Quiet input. Try the watch audio test.');
   const vol=Math.min(6,.94/peak);for(let i=0;i<x.length;i++)x[i]*=vol;
   const r=await listen(x,{max_new_tokens:85});
   postMessage({type:'result',id:m.id,result:r.text.trim()})
  }
  if(m.type==='speak'){
   const response=await talk.generate(m.text.replace(/[\x60_*#]/g,'').slice(0,250),{voice:'bm_george',speed:1.08});
   const a=response.audio;
   const rate=response.sampling_rate||24000;
   const pcm=new Int16Array(Math.min(480000,Math.floor(a.length*16000/rate)));
   for(let i=0;i<pcm.length;i++){
    const t=i*rate/16000,k=Math.floor(t);
    const f=a[k]+((a[k+1]||0)-a[k])*(t-k);
    pcm[i]=Math.round(Math.min(1,Math.max(-1,f))*30000);
   }
   postMessage({type:'result',id:m.id,result:pcm},[pcm.buffer])
  }
 }catch(e){postMessage({type:'failure',id:m.id,error:String(e.message||e).slice(0,175)})}
}
