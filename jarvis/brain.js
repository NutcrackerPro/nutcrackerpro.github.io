export const system='You are JARVIS, a concise bilingual personal assistant. Answer in the language of the user. You have no actions, screen, search, or file access in this chat. Never claim you executed a task.';
export function context(chat,q,limit=530,model='Qwen'){
 const messages=[{role:'user',content:q}];
 let used=q.length;
 for(let i=chat.length-1;i>=1;i--){
  const a=chat[i],u=chat[i-1];
  if(a.by!==model || a.role!=='assistant'||u.role!=='user')continue;
  if((used+=u.text.length+a.text.length)>limit)break;
  messages.unshift({role:'user',content:u.text},{role:'assistant',content:a.text});i--
 }
 return [{role:'system',content:system},...messages]
}
export class Pocket {
 constructor(){this.state='idle';this.info='Optional local language model.'}
 close(){this.w?.terminate();this.w=null;this.state='idle';this.info='Model unloaded.';this.reject?.(Error('Stopped'));this.reject=null;clearTimeout(this.deadline)}
 async begin(update,model='Qwen'){
  this.close();this.model=model;this.state='loading';this.info=model==='Qwen'?'Checking WebGPU…':'Loading CPU runtime…';update();
  try{
   this.w=new Worker(new URL('./engine-worker.js',import.meta.url),{type:'module'});
   await this.work({type:'init',model},s=>{this.info=s;update()});
   this.state='ready';this.info=model+' is running on this device.'
  }catch(e){this.close();this.info=e.message;throw e}finally{update()}
 }
 work(msg,receive){
  return new Promise((resolve,reject)=>{
   this.reject=reject;
   const finish=(err)=>{clearTimeout(this.deadline);this.reject=null;if(err)reject(Error(err));else resolve()};
   const reset=()=>{clearTimeout(this.deadline);this.deadline=setTimeout(()=>{this.close()},150000)};
   this.w.onmessage=({data})=>{reset();if(['ready','done'].includes(data.kind))finish();
    else if(data.kind==='fail')finish(data.text);else receive(data.text)};
   this.w.onerror=e=>finish(e.message||'Worker unavailable. Try another browser.');
   reset();this.w.postMessage(msg)
  })
 }
}
