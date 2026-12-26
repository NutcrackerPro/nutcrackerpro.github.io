// The installer only talks to the selected board and verifies the locally selected files in memory.
import {ESPLoader,Transport} from './esp.js';
import {images} from './images.js?v=02local';
import {checkLayout,verifyPayload} from './layout.js';
const $=id=>document.getElementById(id),flashSize=32*1024*1024,chunk=256*1024;
let selected=null;
let loader,transport,port,busy=false,boardId,expected,fileName,backed=false,writing=false,chooseRestore=false;
const enabled=!!navigator.serial && window.isSecureContext;
const hex=b=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,'0')).join('');
async function sum(data){return hex(await crypto.subtle.digest('SHA-256',data))}
function message(msg){$('message').textContent=msg}
function step(i){
 ['one','two','three'].forEach((s,k)=>$(s).className=k<i?'done':k===i?'current':'');
 $('claim').hidden=i!==0;$('open').hidden=i!==0;
 $('backup').hidden=i!==1;$('check').hidden=true;
 $('firmware').hidden=i!==2;
 if(i!==2){selected=null;$('package').value='';$('packageState').textContent='Select JARVIS-Wrist-02.bin. Chrome checks the file locally.'}
 $('confirm').hidden=i!==2||!selected;$('write').hidden=i!==2;
 $('exit').hidden=i===0||i===3;$('finish').hidden=i!==3;
 $('progress').hidden=true;controls()
}
function controls(){
 for(const b of document.querySelectorAll('button,input'))b.disabled=busy;
 $('open').disabled=busy||!enabled||!$('board').checked;
 $('write').disabled=busy||!backed||!selected||!$('overwrite').checked;
 $('restore').disabled=busy||!loader||!boardId;
}
function flag(s,live){$('device').textContent=s;$('state').dataset.live=live}
function progress(n,msg){
 $('progress').hidden=false;$('progress').value=Math.max(0,Math.min(1,n));message(msg)
}
async function close(reset){
 const esp=loader,t=transport;loader=transport=port=boardId=null;
 expected=null;backed=false;$('overwrite').checked=false;
 try{if(reset&&esp?.IS_STUB)await esp.after('hard_reset')}catch{}
 try{await t?.disconnect()}catch{}
}
async function run(fn){
 if(busy)return;busy=true;controls();
 try{await fn()}catch(e){
  const wasWriting=writing;writing=false;await close(!wasWriting);step(0);flag('Disconnected','no');
  message((!wasWriting&&(e.name==='NotFoundError'||e.name==='AbortError'))?'Cancelled. No firmware written.':
    (wasWriting?'Write interrupted. Keep your backup. Reconnect in BOOT mode to retry or restore. ':'Stopped before writing. ')+String(e.message||e).slice(0,260))
 }finally{busy=false;controls()}
}
async function connect(){
 if(!enabled||!$('board').checked)return;
 port=await navigator.serial.requestPort({filters:[{usbVendorId:0x303a,usbProductId:0x1001}]});
 flag('Reading board information…','busy');message('Chrome is opening the serial port. The display may go dark.');
 transport=new Transport(port,false);
 loader=new ESPLoader({transport,baudrate:115200,romBaudrate:115200,terminal:{clean(){},write(){},writeLine(){}}});
 await loader.detectChip('default_reset',4);
 if(loader.chip?.CHIP_NAME!=='ESP32-S3')throw Error('This firmware only supports ESP32-S3.');
 const sec=await loader.getSecurityInfo();
 if(!sec?.parsedFlags||sec.chipId!==9||sec.parsedFlags.SECURE_BOOT_EN||sec.parsedFlags.SECURE_DOWNLOAD_ENABLE||sec.flashCryptCnt!==0)
  throw Error('Protected or unsupported device. Leave its current firmware in place.');
 const features=await loader.chip.getChipFeatures(loader);
 if(!features.some(f=>f.includes('PSRAM 8MB')))throw Error('Expected a board with 8 MB embedded PSRAM.');
 await loader.chip.postConnect(loader);
 const serial=await loader.chip.readMac(loader);
 if(!serial)throw Error('Could not identify this watch.');
 boardId=(await sum(new TextEncoder().encode(serial))).slice(0,12);
 await loader.runStub();
 if(!loader.IS_STUB||await loader.detectFlashSize()!=='32MB')throw Error('A verified 32 MB flash chip is required.');
 flag('ESP32-S3  ·  32 MB flash  ·  8 MB PSRAM','yes');step(1);
 message('Board checks passed. Choose Save backup and leave this tab open until the download finishes.')
}
async function backup(){
 if(!loader||!boardId)return;
 const bytes=new Uint8Array(flashSize);
 flag('Reading your original firmware…','busy');
 for(let start=0;start<flashSize;start+=chunk){
  const data=await loader.readFlash(start,chunk);
  if(data.byteLength!==chunk)throw Error('Incomplete backup. Reconnect and try again.');
  bytes.set(data,start);let p=(start+chunk)/flashSize;
  progress(p,'Backing up · '+Math.round(p*100)+'%')
 }
 if(bytes[0]!==0xe9||bytes[12]!==9||bytes[13]!==0)throw Error('No recognised ESP32-S3 boot image. The board was left unchanged.');
 expected=await sum(bytes);
 fileName='wrist-'+boardId+'-'+expected+'.bin';
 const u=URL.createObjectURL(new Blob([bytes],{type:'application/octet-stream'}));
 const a=document.createElement('a');a.href=u;a.download=fileName;document.body.append(a);a.click();a.remove();
 setTimeout(()=>URL.revokeObjectURL(u),120000);
 $('backup').hidden=true;$('check').hidden=false;flag('Backup read successfully','yes');
 message('When Chrome finishes downloading, click Verify saved file and select the new wrist-…bin in Downloads. Keep its filename unchanged.')
}
async function checkBackup(file,restore){
 if(!file||!boardId||!loader)return;
 if(file.size!==flashSize)throw Error('That is not a full 32 MB backup.');
 const bytes=new Uint8Array(await file.arrayBuffer()),digest=await sum(bytes);
 const name='wrist-'+boardId+'-'+digest;
 if(!(file.name===name+'.bin'||file.name.startsWith(name+' ('))||bytes[0]!==0xe9||bytes[12]!==9||bytes[13]!==0)throw Error('Backup name, data or device does not match this watch.');
 if(restore){
  if(!confirm('Restore this backup to the same watch? This replaces all 32 MB of the current flash.'))return;
  const parts=[];
  for(let ofs=0;ofs<bytes.length;ofs+=1024*1024)parts.push({address:ofs,data:bytes.slice(ofs,ofs+1024*1024)});
  await write(parts,true);return
 }
 if(!expected||digest!==expected)throw Error('Select the backup saved during this connection.');
 const layout=await checkLayout(bytes);
 backed=true;step(2);message('Saved backup verified. '+(layout==='original'?'Original system found. The installer adds JARVIS in empty space and replaces the bootloader and partition table.':'Wrist 02 detected. This updates the JARVIS app and boot files.')+' Choose JARVIS-Wrist-02.bin below. Keep USB connected.')
}
async function loadImages(file){
 const size=8+images.reduce((n,x)=>n+x.length,0);
 if(!file||file.size!==size)throw Error('Select JARVIS-Wrist-02.bin (about 4 MB). Keep the 32 MB backup separate.');
 const all=new Uint8Array(await file.arrayBuffer());
 if(all.length!==size||String.fromCharCode(...all.subarray(0,8))!=='JWRIST02')throw Error('This is not a Wrist 02 install file.');
 let cursor=8;
 const payload=[];let i=0;
 if(images.length!==3)throw Error('Unexpected firmware list.');
 for(const img of images){
  if(img.offset!==[0,32768,16777216][i]||img.length>[32768,3072,5242880][i]||img.length<1)throw Error('Incorrect board layout.');
  const buf=all.slice(cursor,cursor+img.length);cursor+=img.length;
  if(buf.length!==img.length||await sum(buf)!==img.sha256)throw Error('Firmware integrity check failed. Choose the original Wrist 02 download.');
  if(i===1?buf[0]!==0xaa||buf[1]!==0x50:buf[0]!==0xe9||buf[12]!==9||buf[13]!==0)throw Error('Unsupported image.');
  payload.push({data:buf,address:img.offset});i++
 }
 return verifyPayload(payload);
}
async function write(fileArray,restore){
 if(!loader?.IS_STUB||!boardId||(!restore&&(!backed||!$('overwrite').checked)))throw Error('Verify your backup first.');
 flag(restore?'Restoring…':'Installing JARVIS…','busy');
 writing=true;
 await loader.writeFlash({fileArray,flashMode:'keep',flashFreq:'keep',flashSize:'keep',eraseAll:false,compress:true,
   reportProgress:(index,written,total)=>progress((index+written/total)/fileArray.length,
       (restore?'Restoring':'Writing and verifying')+' · '+(index+1)+' / '+fileArray.length)});
 writing=false;await close(true);step(3);flag('Write verified','yes');$('finish').hidden=restore;
 message(restore?'Backup restored. Restart the watch if needed. Reload to begin a new installation.':'Wrist 02 installed. If the watch stays dark, restart with BOOT released. Let storage initialize, then open USB link.')
}
$('open').onclick=()=>run(connect);$('board').onchange=controls;$('overwrite').onchange=controls;
$('backup').onclick=()=>run(backup);
function choose(restore){chooseRestore=restore;$('pick').value='';$('pick').click()}
$('check').onclick=()=>choose(false);$('restore').onclick=()=>choose(true);
$('pick').onchange=()=>run(()=>checkBackup($('pick').files[0],chooseRestore));
$('browse').onclick=()=>{$('package').value='';$('package').click()};
$('package').onchange=async()=>{
 if(!backed||busy||!$('package').files[0])return;
 const file=$('package').files[0];selected=null;$('overwrite').checked=false;
 $('confirm').hidden=true;busy=true;controls();
 try{
   await loadImages(file);selected=file;
   $('packageState').textContent='Wrist 02 verified · 3 matching images';
   $('confirm').hidden=false;
   message('Ready. The installer will replace the bootloader and partition table and write JARVIS. Keep USB connected until verification finishes.');
 }catch(e){$('packageState').textContent=e.message;message('No changes made. Choose your Wrist 02 file again.')}
 finally{busy=false;controls()}
};
$('write').onclick=()=>run(async()=>{
 if(!backed||!selected||!$('overwrite').checked)return;
 message('Checking the three firmware images before writing…');
 const images=await loadImages(selected);await write(images,false)
});
$('exit').onclick=()=>run(async()=>{await close(true);step(0);flag('Disconnected','no');message('Disconnected. No firmware changes.')});
$('finish').onclick=()=>location.assign('../connect/');
window.addEventListener('beforeunload',e=>{if(writing||busy){e.preventDefault();e.returnValue=true}});
if(enabled)navigator.serial.addEventListener('disconnect',e=>{if(port&&e.target===port&&!busy){close(false);step(0);flag('Disconnected','no');message('Reconnect the USB cable to start again.')}});
else message('Open this page in desktop Chrome on your Chromebook using HTTPS. Web Serial is unavailable here.');
step(0);
