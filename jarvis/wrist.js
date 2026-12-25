import {route,clockText,zone,chinese} from './core.js';
import {Pocket,context} from './brain.js';
import {digits,glyphs} from './glyphs.js';
const $=s=>document.querySelector(s), panel=$('#page'), input=$('#ask'), pocket=new Pocket();
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
Object.assign(glyphs,{send:'M4 5l17 7-17 7 2-7zM6 12h9',note:'M4 5q0-2 2-2h12q2 0 2 2v10l-6 6H6q-2 0-2-2z M14 21v-6h6M8 8h8M8 12h4',tick:'M4 13l5 5L20 6',chat:'M4 3h16q2 0 2 2v11q0 2-2 2H9l-6 4V5q0-2 1-2Z M8 9h9 M8 13h5',remove:'M3 6h18 M9 6V3h6v3 M6 6l1 15h10l1-15M10 10v7 M14 10v7',circle:'M21 12a9 9 0 1 0-18 0a9 9 0 0 0 18 0',chip:'M5 5h14v14H5z M9 9h6v6H9z M9 2v3 M15 2v3 M9 19v3 M15 19v3 M2 9h3 M2 15h3 M19 9h3 M19 15h3',clock:'M21 12a9 9 0 1 0-18 0a9 9 0 0 0 18 0 M12 7v5l3 2',wave:'M2 10v4 M6 7v10 M10 3v18 M14 6v12 M18 9v6 M22 11v2'});
const icon=k=>`<svg viewBox="0 0 24 24" aria-hidden="true" fill="${['play','stop'].includes(k)?'currentColor':'none'}" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="${glyphs[k]}"/></svg>`;
const btn=(tap,ic,label,cls='')=>`<button data-tap="${tap}" class="${cls}" aria-label="${esc(label)}">${icon(ic)}</button>`;
const row=(tap,ic,label,n='',active=false)=>`<button class="row ${active?'on':''}" data-tap="${tap}">${icon(ic)}<span>${esc(label)}</span><small>${esc(n)}</small></button>`;
const tip=s=>`<p class="tip">${esc(s)}</p>`, label=s=>`<div class="label">${esc(s)}</div>`;
document.querySelectorAll('[data-icon]').forEach(e=>e.innerHTML=icon(e.dataset.icon));
let state={chat:[],items:[],seconds:300,until:0,left:0,lang:'en-GB',twelve:false,speak:true,speed:1.08,voice:'',engine:'',finished:false};
try{Object.assign(state,JSON.parse(localStorage.getItem('jarvis.wrist.browser.1'))||{})}catch{}
const save=()=>{try{localStorage.setItem('jarvis.wrist.browser.1',JSON.stringify(state))}catch{toast('This browser won’t save changes.')}};
let at='home',msgTimeout,busy=false,recorder=null,track=0,current='',timerAlarm=new Audio('cue.wav'),generation=0;
const resize=()=>{let b=$('main').getBoundingClientRect();document.documentElement.style.setProperty('--k',Math.max(.26,Math.min((b.height-34)/558,(b.width-42)/466,1.18)))};
new ResizeObserver(resize).observe($('main'));resize();
function toast(text){clearTimeout(msgTimeout);$('#toast').textContent=text;$('#toast').hidden=false;msgTimeout=setTimeout(()=>$('#toast').hidden=true,2900)}
function update(){
 const d=new Date(), n=x=>String(x).padStart(2,'0'), val=n(state.twelve?d.getHours()%12||12:d.getHours())+n(d.getMinutes());
 const time=val.slice(0,2)+':'+val.slice(2),mer=state.twelve?(d.getHours()>=12?'PM':'AM'):'';
 if(current!==time+mer){
  current=time+mer;$('#clock').ariaLabel='Clock settings, '+current;
  $('#clock').innerHTML=Array.from(val,(c,i)=>(i===2?'<em></em>':'')+`<svg aria-hidden="true" viewBox="-1 -2 68 100" stroke="currentColor" stroke-width="7" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="${digits[Number(c)]}"/></svg>`).join('');
  $('#date').innerHTML='<b>'+d.toLocaleString('en-GB',{weekday:'short'}).toUpperCase()+'</b>'+d.getDate()+' '+d.toLocaleString('en-GB',{month:'short'}).toUpperCase();
  $('#signal').innerHTML=mer+icon(state.speak?'sound':'mute')+(navigator.onLine?icon('wifi'):'');
  $('#audio').innerHTML=icon(state.speak?'sound':'mute');$('#audio').ariaLabel=state.speak?'Mute voice':'Enable voice';
 }
 $('#mode').textContent=pocket.state==='idle'?'Local commands':pocket.state==='loading'?'Loading…':pocket.model;
 if(state.until && remaining()<=0){
  state.until=0;state.left=0;state.finished=true;save();stopSpeech();
  if(state.speak)timerAlarm.play().catch(()=>{});show('timer')
 }
 $('#timerIcon').classList.toggle('on',!!(state.until||state.left||state.finished));
 if(at==='timer'&&$('#remaining'))paintDial();
}
function refresh(){current='';update()}
const voices=()=>window.speechSynthesis?.getVoices().filter(v=>v.localService&&/^en/i.test(v.lang))||[];
function stopSpeech(){
 track++;window.speechSynthesis?.cancel();
 $('#audio').classList.remove('on');
 if($('#voiceState'))$('#voiceState').textContent='Listen';
}
async function speak(text,manual=false){
 stopSpeech(); if(!text||(!manual&&!state.speak))return;
 let token=track; const zh=chinese(text);
 const end=()=>{if(track===token)stopSpeech()};
 $('#audio').classList.add('on');
 if($('#voiceState'))$('#voiceState').textContent='Stop';
 try{
  if(!window.speechSynthesis)throw Error('Speech playback unavailable.');
  const au=new SpeechSynthesisUtterance(text.slice(0,650));
  const en=voices();const v=zh?speechSynthesis.getVoices().find(x=>x.localService&&x.lang.startsWith('zh')):en.find(x=>x.voiceURI===state.voice)||en.find(x=>/Daniel|Arthur|Oliver|Jamie/.test(x.name)&&/gb/i.test(x.lang))||en.find(x=>/gb/i.test(x.lang))||en[0];
  if(!v)throw Error('Install a local voice in device settings.');
  au.voice=v;au.lang=v.lang;au.rate=zh?1:state.speed;au.pitch=zh?1:.89;au.onend=end;au.onerror=()=>{if(token===track)toast('Tap the speaker to try again.');end()};speechSynthesis.speak(au);
 }catch(e){if(track===token){toast(e.message);end()}}
}
function stopListen(){const r=recorder;recorder=null;r?.abort?.()}
function listen(){
 if(recorder){recorder.stop();return}
 if(busy){toast('Finish or stop the current reply.');return}
 stopSpeech();const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
 if(!SR){show('dictate');return}
 let r=new SR();recorder=r;r.lang=state.lang;r.interimResults=true;r.continuous=false;show('voice');
 r.onresult=e=>{if(r!==recorder)return;let t=Array.from(e.results,x=>x[0].transcript).join(' ');if($('#heard'))$('#heard').textContent=t;if(e.results[e.results.length-1].isFinal){stopListen();ask(t)}};
 r.onerror=()=>{if(recorder===r){recorder=null;show('dictate')}};
 r.onend=()=>{if(recorder===r){recorder=null;show('dictate')}};
 try{r.start()}catch{recorder=null;show('dictate')}
}
function start(seconds){
 if(!Number.isInteger(seconds)||seconds<1||seconds>86400)return false;
 state.seconds=seconds;state.left=0;state.finished=false;state.until=Date.now()+seconds*1000;save();return true
}
function reset(){state.until=0;state.left=0;state.finished=false;timerAlarm.pause();timerAlarm.currentTime=0;save()}
function remaining(){return state.until?Math.max(0,Math.ceil((state.until-Date.now())/1000)):state.left|| (state.finished?0:state.seconds)}
function paintDial(){
 const s=remaining();$('#remaining').textContent=clockText(s);$('#remaining').style.fontSize=s>=3600?'42px':'57px';
 $('#arc').setAttribute('stroke-dasharray',Math.min(1,s/((state.until||state.left)?state.seconds:Math.max(state.seconds,3600)))+' 1')
}
function timerPage(){
 const running=!!(state.until||state.left);
 return `<div class="dial" id="dial"><svg viewBox="0 0 280 280"><circle cx="140" cy="140" r="133" fill="none" stroke="#2a2a2e" stroke-width="9" stroke-dasharray="2 4.964"/><circle id="arc" cx="140" cy="140" r="117" fill="none" stroke="#ffaf57" stroke-width="9" pathLength="1" transform="rotate(-90 140 140)" stroke-linecap="round"/></svg><big id="remaining"></big><div class="tip">${state.finished?'Time’s up':state.until?'Counting down':state.left?'Paused':'Drag the dial'}</div></div>
 <div class="timerButtons">${running?btn('reset','close','Cancel timer','disc'):'<button data-tap="minus">−1m</button>'}${btn('run',state.until?'pause':'play',state.until?'Pause':'Start timer','disc accent')}${running?'':'<button data-tap="plus">+1m</button>'}</div>`
}
function drag(e){
 if(state.until||state.left)return;
 const b=e.currentTarget.getBoundingClientRect();const x=e.clientX-b.left-b.width/2,y=e.clientY-b.top-b.height/2;if(Math.hypot(x,y)<b.width*.25)return;
 let a=Math.atan2(x,-y)/Math.PI*.5;state.seconds=Math.max(1,Math.round((a<=0?1+a:a)*60))*60;state.finished=false;save();paintDial()
}
function voicePage(){
 const bank=voices();let picks=bank.slice().sort((a,b)=>Number(!/GB/.test(a.lang))-Number(!/GB/.test(b.lang))).map((v)=>row('pick-'+bank.indexOf(v),'wave',v.name,v.lang,v.voiceURI===state.voice)).join('');
 return row('sample','play','Voice check','') .replace('<small>','<small id="voiceState">Listen')+
 label('Pace · '+Math.round(state.speed*100)+'%')+'<input type="range" id="speed" aria-label="Speech speed" min=".8" max="1.45" step=".01" value="'+state.speed+'">'+
 label('On this device')+(row('auto','mic','Automatic',!state.voice?'Selected':'',!state.voice))+picks+
 tip('Choose a voice installed on this device. Mandarin replies use an installed Chinese voice.')
}
function chat(){
 if(!state.chat.length)return '<div class="say">What do you need?</div>'+tip('Speak or type below. Try one of these.')+['Yo, how r u?','Set a 5 minute timer','What time is it in London?','Remember to pack my charger'].map((q,i)=>row('example-'+i,['wave','timer','clock','note'][i],q)).join('');
 return state.chat.map((item,i)=>`<div class="label">${item.role==='user'?'You':esc(item.by||'Jarvis')}${item.role==='assistant'&&item.text?btn('read-'+i,'sound','Read aloud'):''}</div><div class="say ${item.role}">${esc(item.text)||'Thinking…'}</div>`).join('')+
 (busy?row('cancel','stop','Stop reply'):'')+(state.chat.at(-1)?.offer?row('engine','chip','Choose chat model'):'')
}
function body(page){
 switch(page){
 case 'chat':return chat();
 case 'timer':return timerPage();
 case 'voice':return `<div class="listen"><div class="haze"></div>${btn('voice','stop','Finish listening','talk')}<p id="heard">Listening…</p></div>`;
 case 'dictate':return label('Microphone')+tip('Speech recognition isn’t available here. Check microphone access or use keyboard dictation in the message field.')+row('focus','chat','Type a message')+row('lang','mic','Language',state.lang);
 case 'prefs':return row('voices','wave','Voice','Device')+row('lang','mic','Recognition',state.lang==='zh-CN'?'中文':'English')+row('engine','chip','Conversation')+row('clock','clock','Time format',state.twelve?'12 hour':'24 hour')+row('cue','sound','Test speaker')+row('clear','remove','Clear history')+tip('Watch preview. Browser dictation may use a network service. Your history stays in this browser.');
 case 'log':return row('chat','chat','Conversation',state.chat.length?Math.ceil(state.chat.length/2)+' turns':'Open')+label('Notes & tasks')+(state.items.map((x,i)=>`<div class="row">${x.task?btn('toggle-'+i,x.done?'tick':'circle','Toggle task','mini'):icon('note')}<span class="${x.done?'strike':''}">${esc(x.text)}</span>${btn('remove-'+i,'close','Remove item','mini')}</div>`).join('')||tip('Say “Remember my desk is 140 cm wide” or “Add task water plants”.'));
 case 'clear':return tip('Delete all conversations, notes and tasks from this browser?')+row('erase','remove','Delete history')+row('prefs','back','Keep history');
 case 'voices':return voicePage();
 case 'clock':return label('Time format')+row('24','clock','24 hour','18:45',!state.twelve)+row('12','clock','12 hour','06:45 PM',state.twelve)+row('prefs','settings','Settings')+tip('The preview follows the clock and time zone on this device.');
 case 'engine':return label('On this device')+tip(pocket.state==='idle'&&pocket.info.startsWith('Optional')?'Commands work straight away. For open-ended chat, choose a model to download.':pocket.info)+row('unload','power','Local commands',pocket.state==='idle'?'Active':'',pocket.state==='idle')+row('model-SmolLM2','chip','SmolLM2','Small · CPU',pocket.model==='SmolLM2'&&pocket.state!=='idle')+row('model-Qwen','chip','Qwen 2.5','WebGPU',pocket.model==='Qwen'&&pocket.state!=='idle')+tip('Downloads use hundreds of MB from Hugging Face and a CDN. Try Wi-Fi. Small models can make mistakes.')+row('chat','chat','Conversation');
 }
}
function show(page,stay=false){
 if(page!=='voice')stopListen();
 const pos=$('.scroll')?.scrollTop||0; at=page;$('#face').hidden=page!=='home';panel.hidden=page==='home';$('#toast').hidden=true;
 if(page==='home'){panel.innerHTML='';refresh();return}
 let title={prefs:'Settings',clock:'Clock',log:'Journal',engine:'Conversation',chat:'Jarvis',timer:'Timer',voice:'Listening',clear:'History',dictate:'Voice input',voices:'Voice'}[page];
 let back=['voices','clear'].includes(page)?'prefs':'home';
 panel.innerHTML=`<div class="bar">${btn(back,'back','Back')}<strong>${title}</strong>${page==='chat'?btn('voice','mic','Speak','alt'):page==='log'?btn('clear','remove','Clear history'):page==='voices'?btn('sound',state.speak?'sound':'mute','Toggle spoken replies'):page==='voice'?btn('home','close','Cancel listening'):'<span></span>'}</div><div class="scroll">${body(page)}</div>`;
 const area=$('.scroll');
 if(page==='timer'){
  const el=$('#dial');el.onpointerdown=e=>{el.setPointerCapture(e.pointerId);drag(e)};el.onpointermove=e=>{if(el.hasPointerCapture(e.pointerId))drag(e)};paintDial();
 }
 if(page==='voices')$('#speed').oninput=e=>{state.speed=+e.target.value;e.target.previousSibling.textContent='Pace · '+Math.round(state.speed*100)+'%';save()};
 if(page==='chat')area.scrollTop=area.scrollHeight;else if(stay)area.scrollTop=pos
}
function local(q){
 const r=route(q),zh=chinese(q),val=r.value;
 if(/^(yo[, ]*)?(how (are|r) (you|u)|how.s it going|你好吗|最近怎么样)[?!.？。 ]*$/i.test(q))return zh?'一切正常。你今天过得怎么样？':'Doing well. How’s your day going?';
 if(/^yo[!. ]*$/i.test(q))return 'Hey. What’s on your mind?';
 if(r.kind==='math')return String(val);
 if(r.kind==='clock')return zone(q,zh);
 if(r.kind==='greet')return zh?'你好，我是贾维斯。':'Hello. Jarvis here. What’s on your mind?';
 if(r.kind==='help')return zh?'我能计时、记笔记、查时间和做计算。':'Try a timer, a calculation, a note or a world clock. Open the top menu for local chat.';
 if(r.kind==='test'){timerAlarm.play().catch(()=>{});return 'Speaker check. You should hear a short chime.'}
 if(r.kind==='timer'){
  if(!val&&/left|remaining|还剩|剩余/i.test(q))return (state.until||state.left)?clockText(remaining()):'No timer running.';
  if(r.unsupported||!start(val))return zh?'试试“倒计时三分钟”。':'Try “set a timer for 3 minutes”.';
  return (zh?'计时开始 · ':'Timer started · ')+clockText(val);
 }
 if(r.kind==='stop'){reset();return zh?'已取消。':'Timer cleared.'}
 if(r.kind==='remember'||r.kind==='tasks'&&val){
  if(!val)return zh?'要记什么？':'What should I remember?';
  state.items.unshift({task:r.kind==='tasks',text:val,done:false});return (zh?'记好了。':'Saved. ')+val
 }
 if(r.kind==='tasks'||r.kind==='recall'){
  return state.items.filter(x=>r.kind==='tasks'?x.task&&!x.done:!val||x.text.toLowerCase().includes(val.toLowerCase())).map(x=>x.text).join('\n')||(zh?'暂时没有。':'Nothing saved for that yet.')
 }
}
function cancel(){
 if(!busy)return; generation++;busy=false;pocket.close();state.chat.at(-1).text||='Stopped.';save();show('chat')
}
async function ask(raw){
 const q=raw.trim();if(!q)return;if(busy){toast('Wait for the reply or tap Stop.');return}
 const id=++generation;stopSpeech();stopListen();input.value='';input.blur();
 const prior=state.chat.slice(),a={role:'assistant',text:'',by:'Jarvis'};
 state.chat.push({role:'user',text:q},a);state.chat=state.chat.slice(-60);
 busy=true;show('chat');
 try{
  const direct=local(q);
  if(direct!==undefined)a.text=direct;
  else if(pocket.state==='ready'){
   a.by=pocket.model;await pocket.work({type:'ask',messages:context(prior,q,630,pocket.model)},t=>{if(id===generation){a.text+=t;if(at==='chat')show('chat')}});if(!a.text)throw Error()
  }else{a.text=chinese(q)?'聊天模型未加载。点下方选择模型。':'I need a chat model for that. You can load one on this device.';a.offer=true}
 }catch{if(id===generation)a.text='Couldn’t finish that reply. Check the conversation settings.'}
 if(id!==generation)return;busy=false;save();if(at==='chat')show('chat');if(!a.offer&&at==='chat'&&route(q).kind!=='test')speak(a.text)
}
async function tap(action,b){
 const [op,arg]=action.split('-');
 if(['home','prefs','log','chat','clock','timer','clear','engine','voices'].includes(op))return show(op);
 if(op==='voice')return listen();
 if(op==='focus'){show('chat');input.focus();return}
 if(op==='sound'){state.speak=!state.speak;stopSpeech();save();refresh();if(at==='voices')show('voices',true);toast(state.speak?'Voice on':'Voice off');return}
 if(op==='cue'){stopSpeech();timerAlarm.currentTime=0;timerAlarm.play().catch(()=>toast('Audio blocked on this device.'));return}
 if(op==='cancel')return cancel();
 if(op==='example')return ask(b.querySelector('span').textContent);
 if(op==='read')return speak(state.chat[arg].text,true);
 if(op==='sample'){
  if($('#voiceState').textContent==='Stop')return stopSpeech();
  return speak(state.lang==='zh-CN'?'你好，我是贾维斯。现在可以开始了。':'Jarvis here. What shall we work on?',true)
 }
 if(op==='auto'||op==='pick'){stopSpeech();state.voice=op==='auto'?'':voices()[arg]?.voiceURI||''}
 if(op==='toggle')state.items[arg].done=!state.items[arg].done;
 if(op==='remove')state.items.splice(+arg,1);
 if(op==='erase'){cancel();stopSpeech();state.chat=[];state.items=[];at='home'}
 if(op==='lang')state.lang=state.lang==='zh-CN'?'en-GB':'zh-CN';
 if(op==='12'||op==='24')state.twelve=op==='12';
 if(op==='unload'||op==='model'){
  if(busy)return toast('Stop your current reply first.');
  if(op==='unload')pocket.close();else pocket.begin(()=>{if(at==='engine')show('engine',true);update()},arg).catch(()=>{})
 }
 if(op==='run'){
  if(state.until){state.left=remaining();state.until=0}
  else if(state.left){state.until=Date.now()+state.left*1000;state.left=0}
  else start(state.seconds);
  timerAlarm.pause();timerAlarm.currentTime=0;
 }
 if(op==='reset')reset();
 if(op==='minus'||op==='plus'){reset();state.seconds=Math.max(60,Math.min(86400,state.seconds+(op==='plus'?60:-60)))}
 save();refresh();show(at,true)
}
document.onclick=e=>{const b=e.target.closest('[data-tap]');if(b)tap(b.dataset.tap,b).catch(()=>toast('Please try again.'))};
document.onkeydown=e=>{if(e.key==='Escape'){stopSpeech();show('home')}};
$('#request').onsubmit=e=>{e.preventDefault();if(input.value.trim())ask(input.value);else input.focus()};
if(window.speechSynthesis){speechSynthesis.getVoices();speechSynthesis.onvoiceschanged=()=>{if(at==='voices')show('voices',true)}}
addEventListener('offline',refresh);addEventListener('online',refresh);document.addEventListener('visibilitychange',update);
update();setInterval(update,400);
// The registration and cache are private to this directory. Never intercept the portfolio.
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('./sw.js', {scope:'./',updateViaCache:'none'}).catch(()=>{});
}
