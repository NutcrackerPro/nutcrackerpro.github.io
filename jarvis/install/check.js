// No firmware uploads, backup picker, settings changes or flash writes.
import {ESPLoader,Transport} from './esp.js';
import {images,previous,v021} from './images.js?v=022b';
import {factoryMap,validMap,hasDigest,espImage} from './layout.js?v=022b';

const $=id=>document.getElementById(id);
const page=4096,block=256*1024;
const first={
 boot:[20832,'db4e955257586a814ddcbf87321a43e2aa7aacc4763fe699fdcd5cd17b29829b'],
 table:'dec2ec1d04d3dea64709f50fe269ad6b196e42de1b43930cebacd9272e3c1ec5',
 app:[1402208,'6ac7124816a826175ae6e0302625f6f52714317b57de34a4a87e000e84b3098e']
};
const results={
 original:['Waveshare factory system','The original system is installed. The Wrist 02.2 installer can check whether there is room for JARVIS. Choose Save backup, verify that new 32 MB file, then choose the smaller Wrist 02.2 file. Skip Restore.','Open installer','./?v=022b'],
 one:['Wrist 01 installed','The earlier JARVIS release is still present. Use the guided upgrade. Keep your recent Wrist 01 backup and your original Waveshare backup separate.','Open guided upgrade','./?upgrade=01'],
 two:['Wrist 02 · Update available','The watch has Wrist 02 and the original Waveshare app. If Waveshare starts instead of JARVIS, use the 02.2 startup repair. It keeps the original system in place.','Repair startup','./?repair=02&v=022b'],
 once:['Wrist 02 · Original requested','The earlier build contains a one-time request to open Waveshare. Wrist 02.2 changes how that request works.','Repair startup','./?repair=02&v=022b'],
 oldDisplay:['Wrist 02.1 · Update available','Your JARVIS and Waveshare apps passed verification. Wrist 02.2 updates only the JARVIS app and adds the new display, battery level and phone audio.','Update to 02.2','./?update=022&v=022b'],
 current:['Wrist 02.2 files verified','The bootloader, JARVIS app and Waveshare app passed the file check. Look at the physical watch to confirm JARVIS starts. If Waveshare returns, keep your backups and share this result.','Open USB link','../connect/'],
 pending:['Finish the startup repair','The new app is present with the earlier bootloader. Save a fresh backup first. The repair will verify the app and replace only the bootloader.','Finish repair','./?repair=02&v=022b'],
 conflict:['Mixed boot files','The boot files and app layout do not agree. Keep the watch and both backups as they are. Share this result before making changes.'],
 partial:['Wrist 02 data found','The factory system is selected, but the area used by Wrist 02 also contains data. Keep your backups and share this result. Do not restore or install again yet.'],
 app:['Wrist 02 check failed','The partition table is for Wrist 02, but the application differs from this release. Keep both backups. Share this result before writing anything.'],
 factory:['Original app check failed','The original system did not pass its integrity check. Keep both backups. Share this result before writing anything.'],
 unknown:['Unrecognized layout','This layout does not match the known versions. Keep your backups. Do not install or restore based on this result.']
};
function stage(index,note){
 for(const [i,id] of ['board','map','software'].entries())$(id).className=i<index?'done':i===index?'current':'';
 $('message').textContent=note;
}
function label(data){return new TextDecoder().decode(data.subarray(80,112)).split('\0')[0]}
async function read(esp,offset,length){
 const total=Math.ceil(length/page)*page;
 const result=new Uint8Array(total);
 for(let p=0;p<total;p+=block){
  const size=Math.min(block,total-p);
  const chunk=await esp.readFlash(offset+p,size);
  if(!chunk||chunk.byteLength!==size)throw Error('USB read was incomplete. Reconnect and check again.');
  result.set(chunk,p);
  if(total>block){$('progress').hidden=false;$('progress').value=(p+size)/total}
 }
 return result.subarray(0,length)
}
async function identify(esp){
 stage(1,'Reading the bootloader and partition table…');
 const head=await read(esp,0,0x9000);
 const table=head.subarray(0x8000,0x8c00);
 if(await hasDigest(table,first.table)){
  if(!await hasDigest(head.subarray(0,first.boot[0]),first.boot[1]))return 'conflict';
  stage(2,'Checking the Wrist 01 application…');
  const app=await read(esp,0x10000,first.app[0]);
  return await hasDigest(app,first.app[1])?'one':'conflict'
 }
 const second=validMap(table);
 if(!second&&!factoryMap(table))return 'unknown';
 if(images.length!==3||images[2].offset!==0x1000000||images[2].length>0x500000)throw Error('Invalid release information.');
 const boot=await hasDigest(head.subarray(0,images[0].length),images[0].sha256);
 const oldBoot=await hasDigest(head.subarray(0,previous[0].length),previous[0].sha256);
 let modern=false,priorApp=false;
 if(second){
  if((!boot&&!oldBoot)||!await hasDigest(table,images[1].sha256))return 'conflict';
  stage(2,'Checking the JARVIS application…');
  const app=await read(esp,0x1000000,Math.max(previous[2].length,images[2].length,v021.length));
  modern=await hasDigest(app.subarray(0,images[2].length),images[2].sha256);
  priorApp=await hasDigest(app.subarray(0,v021.length),v021.sha256);
  if(!modern&&!priorApp){
   if(!await hasDigest(app.subarray(0,previous[2].length),previous[2].sha256))return 'app';
   if(boot)return 'conflict'
  }
 }else{
  if(boot||oldBoot||!await espImage(head.subarray(0,0x8000)))return 'conflict';
  const upper=await read(esp,0x1000000,page);
  if(!upper.every(b=>b===255))return 'partial'
 }
 stage(2,'Checking the original Waveshare application…');
 const old=await read(esp,0x200000,0x800000);
 if(label(old)!=='esp32-s3-touch-amoled-2-06-broo'||!await espImage(old))return 'factory';
 if(!second)return 'original';
 if(priorApp)return boot?'oldDisplay':'two';
 if(modern)return boot?'current':'pending';
 const request=await read(esp,0x1500000,page),v=new DataView(request.buffer,request.byteOffset,8);
 return v.getUint32(0,true)===0x3252574a&&v.getUint32(4,true)===(~0x3252574a>>>0)?'once':'two'
}
let busy=false;
async function check(){
 if(busy||!navigator.serial)return;
 busy=true;$('start').disabled=true;$('next').hidden=true;$('progress').hidden=true;
 $('heading').textContent='Checking your watch';$('intro').textContent='Keep the cable connected until the check finishes. The display may go dark briefly.';
 $('state').dataset.live='busy';$('device').textContent='Connecting';
 stage(0,'Choose the Espressif USB port in Chrome.');
 let esp,transport,result,problem,needsReset=false;
 try{
  const port=await navigator.serial.requestPort({filters:[{usbVendorId:0x303a,usbProductId:0x1001}]});
  transport=new Transport(port,false);
  esp=new ESPLoader({transport,baudrate:115200,romBaudrate:115200,terminal:{clean(){},write(){},writeLine(){}}});
  await esp.detectChip('default_reset',4);
  if(esp.chip?.CHIP_NAME!=='ESP32-S3')throw Error('This check is for ESP32-S3 only.');
  const sec=await esp.getSecurityInfo();
  if(!sec?.parsedFlags||sec.chipId!==9||sec.parsedFlags.SECURE_BOOT_EN||sec.parsedFlags.SECURE_DOWNLOAD_ENABLE||sec.flashCryptCnt!==0)throw Error('Protected or unsupported watch. Leave the existing software in place.');
  if(!(await esp.chip.getChipFeatures(esp)).some(x=>x.includes('PSRAM 8MB')))throw Error('Expected the watch with 8 MB PSRAM.');
  await esp.chip.postConnect(esp);
  await esp.runStub();
  if(!esp.IS_STUB||await esp.detectFlashSize()!=='32MB')throw Error('Expected the watch with 32 MB flash.');
  $('device').textContent='ESP32-S3 · 32 MB';
  result=results[await identify(esp)];
 }catch(e){
  problem=e.name==='NotFoundError'||e.name==='AbortError'?'Port selection cancelled.':'Check the data cable and close other USB tabs. '+String(e.message||e).slice(0,155)
 }finally{
  if(esp?.IS_STUB)try{await esp.after('hard_reset')}catch{needsReset=true}
  try{await transport?.disconnect()}catch{}
  $('progress').hidden=true;$('start').textContent='Check again';$('start').disabled=false;busy=false;
 }
 const verified=!!result?.[2];
 $('heading').textContent=result?.[0]||'Check incomplete';
 $('intro').textContent=result?.[1]||problem;
 if(verified){$('next').textContent=result[2];$('next').href=result[3];$('next').hidden=false}
 $('device').textContent=verified?'Verified':result?'Review needed':'Disconnected';
 $('state').dataset.live=verified?'yes':'no';
 if(result)stage(verified?3:-1,'');
 $('message').textContent='No flash changes made.'+(needsReset?' Restart the watch with BOOT released.':'');
}
$('start').onclick=check;
if(!navigator.serial||!window.isSecureContext){
 $('start').disabled=true;
 $('message').textContent='Open this link directly in Chrome on your Chromebook for USB access.';
}
window.addEventListener('beforeunload',e=>{if(busy){e.preventDefault();e.returnValue=true}});
