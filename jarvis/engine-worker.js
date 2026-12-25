// Optional downloads occur only after the user's explicit Load request.
let engine,generate,TextStreamer;
async function loadCPU(){
 const lib=await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1');
 lib.env.allowLocalModels=false;
 lib.env.backends.onnx.wasm.numThreads=1;
 TextStreamer=lib.TextStreamer;
 generate=await lib.pipeline('text-generation','HuggingFaceTB/SmolLM2-135M-Instruct',{
  dtype:'q8',device:'wasm',progress_callback:p=>{
   if(p.status==='progress'&&p.total>1000000)postMessage({kind:'progress',text:'Downloading '+p.file+' · '+Math.round(p.progress)+'%'});
   if(p.status==='done')postMessage({kind:'progress',text:'Opening model…'})
  }
 })
}
async function replyCPU(messages){
 let received=false;
 const streamer=new TextStreamer(generate.tokenizer,{skip_prompt:true,skip_special_tokens:true,callback_function:t=>{
  if(t){received=true;postMessage({kind:'token',text:t})}
 }});
 const replies=await generate(messages,{max_new_tokens:124,do_sample:false,repetition_penalty:1.1,streamer});
 if(!received){
  const out=replies[0].generated_text;
  postMessage({kind:'token',text:typeof out==='string'?out:out.at(-1).content})
 }
}

self.onmessage=async ({data:m})=>{
 try{
  if(m.type==='init'){
   if(m.model==='SmolLM2'){await loadCPU();postMessage({kind:'ready'});return}
   if(!navigator.gpu)throw Error('WebGPU is unavailable. Try the smaller CPU model.');
   const adapter=await navigator.gpu.requestAdapter();
   if(!adapter)throw Error('WebGPU is unavailable. Try the smaller CPU model below.');
   const variant=adapter.features.has('shader-f16')?'q4f16_1':'q4f32_1';
   const model='Qwen2.5-0.5B-Instruct-'+variant+'-MLC';
   const {CreateMLCEngine}=await import('https://cdn.jsdelivr.net/npm/@mlc-ai/web-llm@0.2.89/lib/index.js');
   engine=await CreateMLCEngine(model,{initProgressCallback:r=>postMessage({kind:'progress',text:r.text})},{context_window_size:1024});
   postMessage({kind:'ready'});return
  }
  if(m.type==='ask'&&generate){await replyCPU(m.messages);postMessage({kind:'done'});return}
  if(m.type==='ask'&&engine){
   let stream=await engine.chat.completions.create({messages:m.messages,stream:true,temperature:.5,max_tokens:240});
   for await(const c of stream){const d=c.choices[0]?.delta?.content;if(d)postMessage({kind:'token',text:d})}
   postMessage({kind:'done'})
  }
 }catch(e){postMessage({kind:'fail',text:String(e.message||e).slice(0,240)})}
}
