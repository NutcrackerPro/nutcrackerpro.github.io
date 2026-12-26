import {Receiver,packet,line} from './protocol.js?v=3';
import {route,clockText,zone} from '../core.js';
import {prepare,pack} from './music.js';
import {Pocket,context} from '../brain.js';
const $=id=>document.getElementById(id),say=s=>$('message').textContent=s;
const model=new Pocket(),history=[],jobs=new Map();
let port,reader,writer,pinger,check,linked=false,answering=false,voice,canHear=false,canSpeak=false,seq=0,turn=0,pending;
function flag(msg,ok){$('device').textContent=msg;$('state').dataset.live=ok}
function log(who,text){
 const el=document.createElement('div'),k=document.createElement('small');k.textContent=who;
 const content=document.createTextNode(text);
 el.append(k,content);$('history').append(el);
 while($('history').childElementCount>32)$('history').firstChild.remove();
 $('history').scrollTop=$('history').scrollHeight;
 return value=>{content.textContent=value;$('history').scrollTop=$('history').scrollHeight}
}
// A single opacity mask lets the S3 display any script installed on ChromeOS.
function display(q,a){
 const c=document.createElement('canvas');c.width=344;c.height=1320;
 const g=c.getContext('2d');g.fillStyle='#000';g.fillRect(0,0,c.width,c.height);
 g.textBaseline='top';let y=2;
 function print(text,size,color){
  g.fillStyle=color;g.font=size+'px Arial, sans-serif';
  function commit(s){if(y+size>1317)return;g.fillText(s,1,y);y+=size+8}
  let row='';
  for(const word of text.split(/(\s+)/u)){
   if(word.includes('\n')){commit(row);row='';continue}
   if(g.measureText(row+word).width>338){if(row)commit(row);row=''}
   for(const ch of word){
    if(g.measureText(row+ch).width>338){commit(row);row=''}
    if(row||ch!==' ')row+=ch
   }
  }
  if(row)commit(row);y+=12
 }
 print(q.slice(0,120),19,'#aaa');print(a.slice(0,430),24,'#fff');
 const h=Math.min(1320,Math.max(30,y)),p=g.getImageData(0,0,344,h).data;
 const mask=new Uint8Array(344*h);for(let i=0;i<mask.length;i++)mask[i]=p[4*i];
 return mask
}
async function disconnect(info='USB disconnected.'){
 ackMusic?.fail(Error('USB disconnected.'));revision=0;
 const p=port,r=reader,w=writer;port=reader=writer=null;linked=false;
 clearInterval(pinger);clearTimeout(check);pending?.reject(Error(info));pending=null;
 flag('No watch connected','no');$('open').textContent='Link watch';say(info);
 try{await r?.cancel()}catch{}try{r?.releaseLock()}catch{}
 try{w?.releaseLock()}catch{}try{await p?.close()}catch{}
}
async function sendFrame(q,a,pcm=new Int16Array(0),seconds=0){
 if(!linked||!writer)return;
 const data=packet(display(q,a),pcm,seconds);
 const ack=new Promise((resolve,reject)=>{
  const t=setTimeout(()=>reject(Error('No receipt from watch. Check the USB link.')),35000);
  pending={resolve:()=>{clearTimeout(t);resolve()},reject:e=>{clearTimeout(t);reject(e)}}
 });
 ack.catch(()=>{});
 try{await writer.write(data);await ack}finally{pending=null}
}
function receive(cmd,buf){
 if(cmd==='READY'&&!linked){
  revision=buf;linked=true;clearTimeout(check);flag('Watch connected · clock synced','yes');
  say('Ready. Type below or load voice and tap the watch microphone.');
  pinger=setInterval(()=>{if(writer&&linked)writer.write(line('PING')).catch(()=>disconnect())},7000)
 }
 if(cmd==='STORED'||cmd==='SAVED')ackMusic?.ok(cmd);
 if(cmd==='FAILED')ackMusic?.fail(Error('Watch could not save the track. Check free space or try microSD.'));
 if(cmd==='OK')pending?.resolve();
 if(cmd==='ERROR')pending?.reject(Error('Transfer incomplete. Relink your watch.'));
 if(cmd==='MIC'&&linked)ask(null,buf);
}
async function read(src){
 const rx=new Receiver(receive);
 try{
  while(reader===src){
   const {value,done}=await src.read();if(done)break;
   if(value)rx.add(value)
  }
 }catch{}finally{if(reader===src)disconnect('USB connection lost. Select Link watch to reconnect.')}
}
async function connect(){
 if(port)return disconnect();
 $('open').disabled=true;
 try{
  if(!navigator.serial)throw Error('Use desktop Chrome with USB serial access.');
  port=await navigator.serial.requestPort({filters:[{usbVendorId:0x303a,usbProductId:0x1001}]});
  await port.open({baudRate:115200,bufferSize:65536});
  reader=port.readable.getReader();writer=port.writable.getWriter();read(reader);
  flag('Waiting for JARVIS…','busy');$('open').textContent='Disconnect';
  const time=()=>line('TIME '+(Math.floor(Date.now()/1000)-new Date().getTimezoneOffset()*60));
  let tries=0;
  const sync=()=>{
   if(!writer||linked)return;
   if(++tries>5)return disconnect('No JARVIS response. Install the firmware first, or restart the watch and try again.');
   writer.write(time()).catch(()=>disconnect());
   check=setTimeout(sync,1600)
  };sync()
 }catch(e){await disconnect(e.name==='NotFoundError'?'No port selected.':e.message)}
 finally{$('open').disabled=false}
}
function failed(message){
 for(const j of jobs.values()){clearTimeout(j.timeout);j.reject(Error(message))}jobs.clear();
 voice?.terminate();voice=null;canHear=canSpeak=false;
 $('speech').disabled=false;$('speech').textContent='Retry voice';say(message)
}
function loadSpeech(){
 if(voice){failed('Voice unloaded.');$('speech').textContent='Load voice';return}
 $('speech').textContent='Stop loading';say('Starting speech engine…');
 try{
  voice=new Worker('./voice-worker.js',{type:'module'});
  voice.onerror=()=>failed('Voice engine failed. Check memory, network and browser support.');
  voice.onmessage=({data:m})=>{
   if(m.id){const j=jobs.get(m.id);if(j){jobs.delete(m.id);clearTimeout(j.timeout);if(m.error)j.reject(Error(m.error));else j.resolve(m.result)}return}
   if(m.type==='heard-ready'){canHear=true;return}
   if(m.type==='ready'){canSpeak=true;$('speech').textContent='Unload voice';say('Voice ready. Tap the watch ring to start and again to send.');return}
   if(m.type==='status'){if(!answering)say(m.text);return}
   if(m.type==='failure'){
    if(canHear){$('speech').textContent='Unload mic';say('Mic ready. Voice playback could not load. Replies will appear as text. '+m.error)}
    else failed('Voice download failed. '+m.error)
   }
  };
  voice.postMessage({type:'load'})
 }catch(e){failed(e.message)}
}
function job(type,input){
 return new Promise((resolve,reject)=>{
  const id=++seq;
  const timeout=setTimeout(()=>{jobs.delete(id);reject(Error('Speech processing timed out.'))},90000);
  jobs.set(id,{resolve,reject,timeout});voice.postMessage({type,id,...input})
 })
}
function local(q){
 const s=q.replace(/[.?!。？！]+$/,'').trim(),r=route(s);
 if(/^(yo[, ]*)?(how (are|r) (you|u)|how.s it going)$/i.test(s))return ['Doing well. How’s your day going?'];
 if(r.kind==='greet'||/^yo$/i.test(s))return ['Hello. What’s on your mind?'];
 if(r.kind==='help')return ['Ask for the time, start a timer or give me a calculation. Load chat for open questions.'];
 if(r.kind==='clock')return [zone(s,false)];
 if(r.kind==='math')return [String(r.value)];
 if(r.kind==='stop'&&linked)return ['Timer cancelled.',-1];
 if(r.kind==='timer'){
  if(!linked)return ['Link the watch before setting a timer.'];
  if(!r.unsupported&&Number.isInteger(r.value)&&r.value>0&&r.value<=86400)return ['Timer set for '+clockText(r.value)+'.',r.value];
  return ['Try “Set a five minute timer.”']
 }
}
// Keep the full answer on the display, and speak a brief opening on slower CPUs.
function spokenPart(text){
 if(text.length<=85)return text;
 const first=text.match(/^.{5,105}?[.!?。！？](?=\s|$)/u);
 if(first)return first[0];
 return text.slice(0,95).replace(/\s+\S*$/,'').trim()+'…'
}
let nextRecording;
async function ask(question,mic){
 if(copying){say('Finish the music transfer first.');return}
 if(answering){
  if(mic)nextRecording=mic;
  say('Finishing the last reply…');return
 }
 const id=++turn,destination=linked?port:null;answering=true;$('send').disabled=true;
 let shown=false;
 try{
  if(mic){
   if(!canHear){say('Choose Load voice first.');return await sendFrame('Voice input','Choose Load voice on the Chromebook first, then try again.')}
   say('Transcribing on this Chromebook…');
   question=await job('hear',{pcm:mic});if(!question.trim())throw Error('I did not catch that.')
  }
  if(id!==turn)return;
  const q=question.trim();if(!q)return;
  log('You',q);
  const direct=local(q);let a='',t=0,by='Jarvis',update;
  if(direct){a=direct[0];t=direct[1]||0}
  else if(model.state==='ready'){
   by=model.model;say('Thinking on this Chromebook…');
   const messages=context(history,q,480,by);
   messages[0].content+=' Use one short sentence. If unsure, say so.';
   await model.work({type:'ask',messages},piece=>{
    a+=piece;
    if(!update)update=log(by,'');
    update(a.slice(0,430))
   });
   a=a.trim()||'Try rephrasing that.';
   if(a.length>430)a=a.slice(0,426).replace(/\s+\S*$/,'')+'…'
  }else a='Choose Load chat on the Chromebook for open questions.';
  if(id!==turn)return;
  const current=()=>destination&&linked&&port===destination;
  if(!t){if(update)update(a);else log(by,a)}
  if(current()){say('Sending to watch…');await sendFrame(q,a,undefined,t);shown=true}
  else if(t||destination)throw Error('Watch disconnected. Link the watch and try again.');
  if(t)log(by,a);
  history.push({role:'user',text:q},{role:'assistant',text:a,by});if(history.length>24)history.splice(0,2);
  let pcm,warning='';
  if(canSpeak&&!t&&!nextRecording){
   say('Reply ready. Generating speech…');
   try{pcm=await job('speak',{text:spokenPart(a)})}catch(e){warning='Text only. '+e.message}
  }
  if(id!==turn||nextRecording)return;
  if(pcm&&current()){say('Sending speech…');await sendFrame(q,a,pcm)}
  else if(pcm&&!destination){
   try{
    const ctx=new AudioContext();const b=ctx.createBuffer(1,pcm.length,16000);
    b.copyToChannel(Float32Array.from(pcm,v=>v/32768),0);
    const src=ctx.createBufferSource();src.buffer=b;src.connect(ctx.destination);src.onended=()=>ctx.close();src.start()
   }catch{warning='Audio unavailable in this tab.'}
  }
  if(id!==turn)return;
  say(warning||(shown?'Delivered to your watch.':'On this Chromebook only. Link your watch to send replies.'))
 }catch(e){
  const why=String(e.message||e).slice(0,165);say(why);
  if(!shown&&mic&&linked&&port===destination&&!/receipt|transfer/i.test(why))await sendFrame('Jarvis','Please try again. Check the USB link tab.').catch(()=>{})
 }finally{
  answering=false;$('send').disabled=false;
  if(nextRecording){
   const next=nextRecording;nextRecording=null;
   if(linked&&port===destination)ask(null,next)
  }
 }
}
$('open').onclick=connect;$('speech').onclick=loadSpeech;
$('chat').onclick=async()=>{
 if(model.state!=='idle'){model.close();$('chat').textContent='Load chat';$('variant').disabled=false;say('Chat unloaded.');return}
 $('chat').textContent='Stop loading';
 $('variant').disabled=true;
 try{await model.begin(()=>say(model.info),$('variant').value);$('chat').textContent='Unload chat'}
 catch(e){$('chat').textContent='Load chat';$('variant').disabled=false;say(e.message)}
};
$('ask').onsubmit=e=>{e.preventDefault();if(!answering&&$('question').value.trim()){ask($('question').value);$('question').value=''}};
$('clear').onclick=()=>{if(answering)return say('Wait for the current reply.');turn++;history.length=0;$('history').replaceChildren();say('Chat cleared here. The last reply stays on the watch until restart.')};
let revision=0,track,copying=false,cancelled=false,ackMusic;
const describe=s=>$('track').textContent=s;
$('browse').onclick=()=>{$('file').value='';$('file').click()};
$('file').onchange=async()=>{
 const file=$('file').files[0];if(!file||copying)return;
 $('browse').disabled=true;$('transfer').hidden=true;track=null;
 try{
  describe('Converting audio on this device…');track=await prepare(file);
  const {title,seconds,bytes}=track;
  describe(title+' · '+Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')+' · '+(bytes.length/1048576).toFixed(2)+' MB'+(bytes.length>7900000?' · Use a microSD card for this length.':''));
  $('transfer').hidden=false;$('position').hidden=true;$('copy').disabled=bytes.length>7900000
 }catch(e){describe(e.message)}
 finally{$('browse').disabled=false}
};
let cardNo=1;
$('sd').onclick=()=>{
 if(!track)return;
 const a=document.createElement('a');const url=URL.createObjectURL(new Blob([track.bytes]));
 a.href=url;a.download='JW'+String(cardNo).padStart(2,'0')+'.JWA';a.click();cardNo=cardNo%24+1;
 describe('Copy '+a.download+' to the root of your card. Use another unused number from 01 to 24 if needed.');
 setTimeout(()=>URL.revokeObjectURL(url),60000)
};
function deliver(bytes,expect){
 return new Promise((resolve,reject)=>{
  const end=(err)=>{clearTimeout(timer);ackMusic=null;err?reject(err):resolve()};
  const timer=setTimeout(()=>end(Error('Watch timed out. Relink and try again.')),35000);
  ackMusic={ok:name=>{if(name===expect)end()},fail:end};
  writer.write(bytes).catch(end)
 })
}
$('cancel').onclick=()=>{cancelled=true;describe('Stopping after this block…')};
$('copy').onclick=async()=>{
 if(!linked||revision!==2)return describe('Link a watch running Wrist 02, then select Send to watch.');
 if(answering||copying||!track)return describe('Wait for the current task to finish.');
 copying=true;cancelled=false;
 const bytes=track.bytes,originalPort=port,step=16384;
 for(const id of ['open','browse','copy','sd','send'])$(id).disabled=true;
 $('position').hidden=$('cancel').hidden=false;$('position').value=0;
 try{
  for(let i=0;i<bytes.length;i+=step){
   if(cancelled||originalPort!==port)throw Error('Transfer stopped.');
   const part=bytes.subarray(i,i+step);
   await deliver(pack(i,part),'STORED');
   const fraction=(i+part.length)/bytes.length;$('position').value=fraction;
   describe('Sending '+track.title+' · '+Math.floor(100*fraction)+'%')
  }
  if(cancelled)throw Error('Transfer stopped.');
  await deliver(line('SAVE'),'SAVED');
  describe('Saved on your watch. Tap JARVIS → Music to play '+track.title+'.')
 }catch(e){
  if(port===originalPort&&writer)writer.write(line('ABORT')).catch(()=>{});
  describe(e.message)
 }finally{
  copying=false;$('cancel').hidden=true;
  for(const id of ['open','browse','copy','sd','send'])$(id).disabled=false
 }
};
window.addEventListener('beforeunload',e=>{if(copying){e.preventDefault();e.returnValue=true}});
