import {net} from './orbit.js';
export const chinese=s=>/[\u3400-\u9fff]/u.test(s);
export function infer(s) {
 const parts=s.toLowerCase().match(/[a-z]+|[0-9]+|[\u3400-\u9fff]/gu)?.map(z=>/^\d+$/.test(z)?'#':z)||[];
 const feats=new Set([...parts,...parts.slice(1).map((t,i)=>'@'+parts[i]+'_'+t)].filter(t=>Object.hasOwn(net.vocab,t)));
 const [a,b,c,d]=net.layers, v=d.slice(), norm=Math.sqrt(feats.size||1);
 for(let j=0;j<b.length;j++){
  let x=b[j];for(const f of feats)x+=a[net.vocab[f]][j]/norm;
  const h=Math.tanh(x);
  for(let i=0;i<v.length;i++) v[i]+=h*c[j][i];
 }
 const w=v.map(t=>Math.exp(t)), max=Math.max(...w);
 return {label:feats.size?net.labels[w.indexOf(max)]:'chat',confidence:feats.size?max/w.reduce((n,t)=>n+t,0):0,features:feats.size};
}
export const langs={en:'en-US',zh:'zh-CN'};
export function clean(s){return s.normalize('NFKC').trim().replace(/^(?:(?:hey[ ,]+)?(?:j\.?a\.?r\.?v\.?i\.?s\.?|贾维斯|賈維斯)[,，:!！\s]+|(?:please|please can you|can you|will you|could you|would you|would you please)\s+|请你?|麻烦你|帮我)\s*/iu,'').replace(/^(?:please\s+|请|帮我)/i,'').trim()||s.trim()}
const numberWords={one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,fifteen:15,twenty:20,thirty:30,half:.5,a:1,an:1};
function numeral(s){
 if(Object.hasOwn(numberWords,s))return numberWords[s];
 if(/^\d/.test(s)) return Number(s);
 if(s==='半')return .5;
 let n=0,z=0; for(const t of s.replaceAll('两','二')){if(t==='百'||t==='十'){n+=(z||1)*(t==='百'?100:10); z=0}else z='零一二三四五六七八九'.indexOf(t)}return n+z;
}
export function duration(s){
 let line=s.toLowerCase().replace(/(\d)(h|m)(?=\d)/g,'$1$2 ').replace('half an hour','half hour').replace('半个小时','半小时');
 let n=0;
 const re=/(?:\b(one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty|thirty|half|a|an)|(\d+(?:\.\d+)?|[零一二两三四五六七八九十百半]+))\s*(hours?\b|hrs?\b|h\b|minutes?\b|mins?\b|m\b|seconds?\b|secs?\b|s\b|小时|分钟|分|秒钟?)/gu;
 for(const q of line.matchAll(re)){let k=q[3][0]; n+=numeral(q[1]||q[2])*('h小'.includes(k)?3600:'m分'.includes(k)?60:1)}
 return Math.round(n);
}
export function clockText(seconds){
 let n=Math.max(0,Math.ceil(seconds)),p=i=>String(i).padStart(2,'0');
 return (n>=3600?p(Math.floor(n/3600))+':':'')+p(Math.floor(n/60)%60)+':'+p(n%60);
}
export function math(s){
 let a=s.normalize('NFKC').replaceAll('’',"'").trim().replace(/^(?:(?:what(?:'s| is)|calculate|calc|compute|solve)\s+|算一下|计算|算算|求)/i,'').replace(/(?:是多少|等于多少|[?？=。!])+$/g,'').replaceAll('×','*').replaceAll('÷','/').replaceAll('−','-').replace(/(\d)\s*[xX]\s*(?=\d)/g,'$1*').replace(/\bplus\b|加/g,'+').replace(/\bminus\b|减/g,'-').replace(/\btimes\b|乘以/g,'*').replace(/divided by|除以/g,'/').replace(/%\s+of\s+/i,'%*').trim();
 if(a.length>180||!/^[-+*/%()^.\d\s]+$/.test(a)||!/\d/.test(a)||!/[+*/%^()-]/.test(a))return null;
 let i=0, t=a.match(/\d+(?:\.\d*)?|\.\d+|[^\s]/g);
 function read(min=0){
  let x=t[i++],u;
  if(x==='('){u=read();if(t[i++]!==')')throw Error()}
  else if(x==='-'||x==='+')u=read(3)*(x==='-'?-1:1);
  else if(!Number.isNaN(Number(x)))u=Number(x);
  else throw Error();
  if(t[i]==='%'){u/=100;i++}
  for(;;){let op=t[i],level={'+':1,'-':1,'*':2,'/':2,'^':4}[op];if(!level||level<min)break;i++;let v=read(level+(op==='^'?0:1));u=op==='+'?u+v:op==='-'?u-v:op==='*'?u*v:op==='/'?u/v:u**v}
  return u
 }
 try{let r=read(); if(i!==t.length||!Number.isFinite(r))return null;return Number(r.toPrecision(12))}catch{return null}
}
const places={
 'Singapore':'Asia/Singapore','Beijing':'Asia/Shanghai','Shanghai':'Asia/Shanghai','Chengde':'Asia/Shanghai','Hong Kong':'Asia/Hong_Kong','Tokyo':'Asia/Tokyo','Seoul':'Asia/Seoul','London':'Europe/London','Paris':'Europe/Paris','Berlin':'Europe/Berlin','New York':'America/New_York','Los Angeles':'America/Los_Angeles','Sydney':'Australia/Sydney','Dubai':'Asia/Dubai','Delhi':'Asia/Kolkata','UTC':'UTC','北京':'Asia/Shanghai','承德':'Asia/Shanghai','香港':'Asia/Hong_Kong','新加坡':'Asia/Singapore','上海':'Asia/Shanghai','纽约':'America/New_York','伦敦':'Europe/London','东京':'Asia/Tokyo','悉尼':'Australia/Sydney','巴黎':'Europe/Paris','首尔':'Asia/Seoul'};
export function zone(s,zh,now=new Date()){
 let city=Object.keys(places).find(x=>s.toLowerCase().includes(x.toLowerCase()));
 if(!city&&!/^(?:现在|请问现在|今天)?几点(?:钟|了)?[?？。]?$/.test(clean(s))&&(/\b(?:in|at)\s+\w/i.test(s)||/[^在钟间几点]几点/.test(s)))return zh?'还不支持这个地点。试试东京、伦敦或新加坡。':'I don’t have that city yet. Try Tokyo, London or Singapore.';
 return (city?city+' · ':'')+new Intl.DateTimeFormat(zh?'zh-CN':'en-GB',{timeZone:places[city],weekday:'long',month:'long',day:'numeric',hour:'2-digit',minute:'2-digit'}).format(now);
}
const trim=t=>t.replace(/^[:,\s，。-]+/,'').trim();
export function route(input) {
 const s=clean(input),ml=infer(s),confident=ml.confidence>=.76, ret=(kind,data={})=>({kind,ml,...data});
 const calc=math(s); if(calc!==null)return ret('math',{value:calc});
 if(/^((run|start) (a )?(device |system |self[- ]?)?test|self[- ]?test|自检|运行自检)[.!?。]*$/i.test(s))return ret('test');
 if(/^(?:do not|don['’]t|never|不要|别|不用)/i.test(s))return ret('chat');
 if(/^(?:who am i|我是谁|tell me what you know about me|what do you know about me|你了解我吗|你记得什么)[?？!。]*$/i.test(s))return ret('recall');
 if(/^(?:how (?:do|can) i use (?:you|jarvis)|what can you do|你能做什么|怎么用)[?？!。]*$/i.test(s))return ret('help');
 const recall=s.match(/^(?:search (?:my )?notes for|find (?:a )?note|what do you remember about|do you remember|搜索笔记|查找笔记)\s*(.*)$/i);
 if(recall)return ret('recall',{value:recall[1].replace(/[?？]$/,'')});
 const note=s.match(/^(?:(?:remember(?: that| this)?|keep in mind(?: that)?|note(?: down)?|save(?: this| a)?(?: note)?|make a note(?: that)?|take a note|add a note|write this down|jot down|store a note)\b|记一下|记住|记下|记笔记|保存笔记|存一下)[\s:,，-]*(.*)$/i);
 if(note)return ret('remember',{value:trim(note[1])});
 const task=s.match(/^(?:(?:add(?: a)? task|new task|create(?: a)? task|add to my (?:to-do )?list|make a todo|to[ -]?do|task)\b|新增任务|添加待办|添加任务|待办事项|待办|任务(?!清单))[\s:,，-]*(.*)$/i);
 if(task)return ret('tasks',{value:trim(task[1])});
 if(/^(?:你是谁|你叫什么|who are you|what(?:'s| is) your name)[?？。!]*$/i.test(s))return ret('greet');
 if(/^(?:look up my notes|show my memory|show (?:all )?(?:my )?notes|what do you remember|list all memories|查看笔记|我的笔记)[?？。!]*$/i.test(s))return ret('recall');
 const q=s.match(/^(?:research|search(?: the web)?(?: for)?|look up|look into|find out about|find information (?:on|about)|find public sources on|who (?:is|was)|give me a biography of|check the background of|get background on|wikipedia)\b[\s:,-]*(.*)$/i)||s.match(/^(?:查一下|查查|查资料|搜索|研究|调查一下|调查|介绍一下|查找|谁是)\s*(.*)$/)||s.match(/^(.+)是谁[?？]?$/);
 if(q)return ret('research',{value:q[1].replace(/[?？。]$/,'').replace(/的背景$/,'').trim()});
 if(/^(?:stop|cancel|end|取消|停止|结束).*?(?:计时|timer|倒数)/i.test(s))return ret('stop');
 if(/^(?:open |launch |打开)(?:safari|notes|calculator|music|finder|calendar|chrome|备忘录|音乐|日历|计算器)[。.!]?$/i.test(s))return ret('app',{value:s.replace(/^(open |launch |打开)|[。.!]$/gi,'').toLowerCase()});
 if(/^(?:how|why|when|where|who|what|explain|describe|tell me|translate|write|draft|summarize)\b/i.test(s)&&!/(?:\b(?:time|date|day|clock|screen|commands|skills|capabilities|notes|tasks|list|remember)\b|how are you|what can (?:i|you)|where (?:do|should) i tap|how (?:do|can) i use (?:you|jarvis))/i.test(s))return ret('chat');
 if(/^(?:explain |describe |tell me a |tell me about |what is (?:the )?(?:speed|meaning) |how (?:do|does) .+ work|为什么|怎样|解释|写一|翻译|什么是)/i.test(s))return ret('chat');
 if(/^(?:how (?:long|much time) (?:is )?left|time remaining|还剩多久|剩余时间)/i.test(s))return ret('timer',{value:0});
 if(/^(?:timer|countdown|count down|start a timer|set a timer)\b|(?:计时器|倒计时|计时)|\d+(?:秒|分钟)后提醒我/i.test(s)||confident&&ml.label==='timer'||/^(?:set |start |give me )?.+\btimer\b/i.test(s)){
   return ret('timer',{value:duration(s),unsupported:/(-\d|[一二三四五六七八九十\d]点|tomorrow|every |每天|remind me (?:to|at)|\bat \d|(?:twenty|thirty)[ -](?:one|two|three|four|five|six|seven|eight|nine)\b)/i.test(s)})
 }
 if(/^(?:time|date|clock|today|what time is it(?: in .+)?|time in .+|几点|几点了|现在几点|日期|今天几号)[?？!。]?$/i.test(s))return ret('clock');
 if(/^(?:notes|memory|memories|show (?:my )?notes|笔记|记忆|我的笔记)$/i.test(s))return ret('recall');
 if(/^(?:my tasks|tasks|待办清单|任务清单)$/i.test(s))return ret('tasks');
 if(/^(?:hi|hello|hey|hey jarvis|jarvis|你好|嗨|在吗)[.!。！?？]*$/i.test(s))return ret('greet');
 if(/^(?:help|帮助|指令|commands)$/i.test(s))return ret('help');
 if(confident&&ml.label==='clock'&&/(?:\b(?:time|date|today|clock|day)\b|时间|几点|几号|星期|几月|日期)/i.test(s))return ret('clock');
 if(confident&&['greet','help','recall','screen','tasks'].includes(ml.label))return ret(ml.label);
 if(confident&&['research','remember'].includes(ml.label)&&/(?:find|background|research|search|store|remember|save|调查|搜索|记下|记住|保存)/i.test(s))return ret('suggest',{value:ml.label});
 return ret('chat')
}
export function step(state,action){
 const items=state.items.slice(), timers=state.timers.slice(),{type,id,value,now=Date.now()}=action;
 if(type==='task'||type==='note')items.unshift({id,value,type,done:false,at:now});
 if(type==='toggle')return {...state,items:items.map(x=>x.id===id&&x.type==='task'?{...x,done:!x.done}:x)};
 if(type==='remove')return {...state,items:items.filter(x=>x.id!==id)};
 if(type==='start'&&Number.isSafeInteger(value)&&value>0&&value<=86400)timers.push({id,until:now+value*1000,seconds:value});
 if(type==='dismiss')return {...state,timers:timers.filter(x=>x.id!==id)};
 return {...state,items,timers}
}
export function wikiURL(q,lang='en'){
 const u=new URL('https://'+(lang==='zh'?'zh':'en')+'.wikipedia.org/w/api.php');
 u.search=new URLSearchParams({action:'query',format:'json',formatversion:'2',origin:'*',generator:'search',gsrnamespace:'0',gsrlimit:'5',gsrsearch:q,prop:'extracts|info',inprop:'url',explaintext:'1',exintro:'1',exchars:'560',exlimit:'5'});return u.href
}
