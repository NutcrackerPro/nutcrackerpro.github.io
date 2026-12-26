// The installer only talks to the selected board and verifies the locally selected files in memory.
import {ESPLoader,Transport} from './esp.js';
import {images,previous,v021} from './images.js?v=022b';
import {checkLayout,verifyPayload,looksLike01,verify01,restorePlan} from './layout.js?v=022b';
const $=id=>document.getElementById(id),flashSize=32*1024*1024,chunk=256*1024;
const params=new URL(window.location.href).searchParams;
const displayUpdate=params.get('update')==='022';
const repair=!displayUpdate&&params.get('repair')==='02';
let update=false;
if(displayUpdate){
 $('title').textContent='Update to Wrist 02.2';
 $('intro').textContent='For watches running Wrist 02.1. This experimental update changes only the JARVIS app. Your startup files, Waveshare apps, music and settings stay in place. Keep USB connected until verification finishes.';
 $('legacyHelp').hidden=true;$('recoveryHelp').hidden=true;
}else if(repair){
 $('title').textContent='Repair Wrist 02 startup';
 $('intro').textContent='This update replaces the JARVIS app and bootloader with Wrist 02.2. The Waveshare system, partition table, settings and music stay in place. Keep USB connected. Flash support is experimental and still needs a physical test.';
 $('legacyHelp').hidden=true;$('recoveryHelp').hidden=true;
}
let selected=null,legacy=false,current=null,recovery=null,firstRead=null;
const normalTitle=$('title').textContent,normalIntro=$('intro').textContent,normalConsent=$('consent').textContent;
function showUpgrade(stage){
 $('normalSteps').hidden=legacy;$('upgradeSteps').hidden=!legacy;
 $('title').textContent=legacy?'Upgrade Wrist 01':update?'Update to Wrist 02.2':normalTitle;
 $('intro').textContent=legacy?'Keep USB connected. Both backups are checked on this computer. This experimental upgrade restores factory data from your earlier backup and installs Wrist 02.2.':update==='startup'?'The new JARVIS app is already on the watch. The repair will update only the bootloader.':update?'Wrist 02 found. The update writes the new app first and the bootloader last. The Waveshare system and partition table stay in place. Keep the cable connected until verification finishes.':normalIntro;
 $('consent').textContent=legacy?'I have both backups. Restore the factory data that Wrist 01 replaced, install Wrist 02.2, and replace the bootloader and partition table. This removes Wrist 01.':update?'I saved the new backup and want to replace the JARVIS app and bootloader only.':normalConsent;
 $('write').textContent=legacy?'Restore & install Wrist 02.2':'Install Wrist 02.2';
 if(update==='display'||displayUpdate){
  $('intro').textContent='For Wrist 02.1. Choose JARVIS-Wrist-02.2.bin (5.1 MB). Only the JARVIS app changes. Your startup files, Waveshare apps, music and settings stay in place. This build needs a physical test. Keep USB connected.';
  $('consent').textContent='I saved the new backup and want to replace only the JARVIS app with Wrist 02.2.';
 }
 if(update==='startup')$('consent').textContent='I saved the new backup and want to replace only the bootloader.';
 const n=stage===3?3:stage===2?2:current?1:0;
 ['uCurrent','uOriginal','uPackage'].forEach((id,i)=>$(id).className=i<n?'done':i===n?'current':'');
 $('recent').hidden=!legacy||n!==0;
 $('original').hidden=!legacy||n!==1;
 if(legacy)$('backup').hidden=n!==0;
 $('backup').textContent=legacy?'Save new backup':'Save backup';
 $('backup').className=legacy?'':'primary';
}
let loader,transport,port,busy=false,boardId,expected,fileName,backed=false,writing=false,choice=false;
const enabled=!!navigator.serial && window.isSecureContext;
const hex=b=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,'0')).join('');
async function sum(data){return hex(await crypto.subtle.digest('SHA-256',data))}
function message(msg){$('message').textContent=msg}
function step(i){
 ['one','two','three'].forEach((s,k)=>$(s).className=k<i?'done':k===i?'current':'');
 $('claim').hidden=i!==0;$('open').hidden=i!==0;
 $('backup').hidden=i!==1;$('check').hidden=true;
 $('firmware').hidden=i!==2;
 if(i!==2){selected=null;$('package').value='';$('packageState').textContent='Select JARVIS-Wrist-02.2.bin. Chrome checks the file locally.'}
 $('confirm').hidden=i!==2||!selected;$('write').hidden=i!==2;
 $('exit').hidden=i===0||i===3;$('finish').hidden=i!==3;
 $('progress').hidden=true;showUpgrade(i);controls()
}
function controls(){
 for(const b of document.querySelectorAll('button,input'))b.disabled=busy;
 $('open').disabled=busy||!enabled||!$('board').checked;
 $('write').disabled=busy||!backed||!selected||!$('overwrite').checked;
 $('restore').disabled=displayUpdate||repair||update||busy||!loader||!boardId;
}
function flag(s,live){$('device').textContent=s;$('state').dataset.live=live}
function progress(n,msg){
 $('progress').hidden=false;$('progress').value=Math.max(0,Math.min(1,n));message(msg)
}
async function close(reset){
 const esp=loader,t=transport;loader=transport=port=boardId=null;
 expected=null;backed=false;legacy=false;update=false;current=null;recovery=null;firstRead=null;selected=null;choice=false;$('pick').value='';$('overwrite').checked=false;
 try{if(reset&&esp?.IS_STUB)await esp.after('hard_reset')}catch{}
 try{await t?.disconnect()}catch{}
}
async function run(fn){
 if(busy)return;busy=true;controls();
 try{await fn()}catch(e){
  const wasWriting=writing;writing=false;await close(!wasWriting);step(0);flag('Disconnected','no');
  message((!wasWriting&&(e.name==='NotFoundError'||e.name==='AbortError'))?'Cancelled. No firmware written.':
    (wasWriting?'Write interrupted. Keep your backups and open Check before trying again. ':'Stopped before writing. ')+String(e.message||e).slice(0,260))
 }finally{busy=false;controls()}
}
async function matchesImage(bytes,img){
 return img.offset+img.length<=bytes.length &&
   await sum(bytes.subarray(img.offset,img.offset+img.length))===img.sha256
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
 // Peek at the partition table and application name. Full validation follows.
 firstRead=await loader.readFlash(0,chunk);
 if(firstRead.byteLength!==chunk)throw Error('Incomplete read. Reconnect and try again.');
 if(displayUpdate&&(!await matchesImage(firstRead,images[0])||!await matchesImage(firstRead,images[1])))
  throw Error('This update needs Wrist 02.1 startup files. Open Check to identify your version. No changes made.');
 if(repair){
  if(await matchesImage(firstRead,images[0])&&await matchesImage(firstRead,images[1]))
    throw Error('Wrist 02.2 startup files already present. Use Check to verify the apps. No need to reinstall.');
  if(!await matchesImage(firstRead,previous[0])||!await matchesImage(firstRead,images[1]))
    throw Error('This repair is for Wrist 02 only. Open Check to identify the installed version.');
 }
 legacy=looksLike01(firstRead);
 flag(legacy?'Wrist 01 connected':'ESP32-S3  ·  32 MB flash  ·  8 MB PSRAM','yes');step(1);
 if(legacy){message('Wrist 01 detected. Choose the 32 MB backup from your latest attempt. Keep the older factory file for step 2. Nothing has been written.');return}
 message('Board checks passed. Choose Save backup and leave this tab open until the download finishes.')
}
async function backup(){
 if(!loader||!boardId)return;
 const bytes=new Uint8Array(flashSize);
 flag('Reading your current firmware…','busy');
 for(let start=0;start<flashSize;start+=chunk){
  const data=start===0&&firstRead?firstRead:await loader.readFlash(start,chunk);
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
 $('recent').hidden=true;$('backup').hidden=true;$('check').hidden=false;flag('Backup read successfully','yes');
 message('When Chrome finishes downloading, click Verify saved file and select the new wrist-…bin in Downloads. Keep its filename unchanged.')
}
async function validateFile(file){
 if(!file||!boardId||!loader)throw Error('Reconnect the watch and choose a backup.');
 if(file.size!==flashSize)throw Error('That is not a full 32 MB backup.');
 const bytes=new Uint8Array(await file.arrayBuffer()),digest=await sum(bytes);
 const name='wrist-'+boardId+'-'+digest;
 const suffix=file.name.slice(name.length);
 if(!file.name.startsWith(name)||!/^(\s*\(\d+\))?\.bin$/i.test(suffix)||bytes.length!==flashSize||bytes[0]!==0xe9||bytes[12]!==9||bytes[13]!==0)
  throw Error('Backup name, data or device does not match this watch. Keep the original filename.');
 return {bytes,digest}
}
async function checkBackup(file,restore){
 if(!file||!boardId||!loader)return;
 const {bytes,digest}=await validateFile(file);
 if(restore){
  if(displayUpdate||repair||update)throw Error('Backup restore is unavailable during an update.');
  if(!confirm('Restore this backup to the same watch? This replaces all 32 MB of the current flash.'))return;
  const parts=[];
  for(let ofs=0;ofs<bytes.length;ofs+=1024*1024)parts.push({address:ofs,data:bytes.slice(ofs,ofs+1024*1024)});
  await write(parts,true);return
 }
 if(legacy)throw Error('Use the guided upgrade steps.');
 if(!expected||digest!==expected)throw Error('Select the backup saved during this connection.');
 const layout=await checkLayout(bytes);
 if(displayUpdate&&layout!=='upgrade')throw Error('This update requires Wrist 02.1. Open Check.');
 if(repair&&layout!=='upgrade')throw Error('Wrist 02 is required for this repair.');
 if(layout==='upgrade'){
   if(!await matchesImage(bytes,images[1]))throw Error('Unexpected partition table. Leave the watch as it is.');
   const oldBoot=await matchesImage(bytes,previous[0]),newBoot=await matchesImage(bytes,images[0]);
   const oldApp=await matchesImage(bytes,previous[2]),newApp=await matchesImage(bytes,images[2]);
   if(newBoot&&newApp)throw Error('Wrist 02.2 is already present. Check the watch screen and try USB link.');
   const priorApp=await matchesImage(bytes,v021);
   if(newBoot&&priorApp){
     update='display';
   }else{
     if(displayUpdate||!oldBoot||!(oldApp||newApp||priorApp))throw Error('Unrecognized Wrist files. Keep your backups and open Check.');
     // A complete 02.2 app with the original 02 selector needs only the selector.
     update=newApp?'startup':'both';
   }
 }
 backed=true;step(2);
 if(update==='display'){message('Wrist 02.1 backup verified. Choose JARVIS-Wrist-02.2.bin. Only the JARVIS app will change.');return}
 message('Saved backup verified. '+(update?'Wrist 02 detected. The partition table stays unchanged.':'Original system found. The installer adds JARVIS in empty space and replaces the bootloader and partition table.')+' Choose JARVIS-Wrist-02.2.bin below. Keep USB connected.')
}
function useCurrent(bytes){
 current=bytes;firstRead=null;recovery=null;step(1);
 flag('Wrist 01 backup verified','yes');
 message('Now choose the original 32 MB Waveshare backup from before JARVIS. A newer Wrist 01 backup cannot restore the factory data.');
}
async function guidedFile(file,kind){
 if(!file||!legacy||!loader||!boardId||!['recent','original','check'].includes(kind))return;
 const device=loader;
 let parsed,plan;
 try{
   parsed=await validateFile(file);
   if(kind==='original'){
     if(!current||recovery||backed)return;
     plan=await restorePlan(current,parsed.bytes);
   }else{
     if(current||backed)return;
     await verify01(parsed.bytes);
     if(kind==='check'&&(!expected||parsed.digest!==expected))throw Error('Choose the Wrist 01 backup just saved in Downloads.');
   }
 }catch(e){
   $('progress').hidden=true;message(e.message+' No changes made.');return
 }
 if(loader!==device||!legacy)throw Error('Watch disconnected.');
 if(kind==='original'){
   recovery=plan;backed=true;current=null;step(2);
   flag('Both backups verified','yes');
   message('The two backups match this watch. Select the smaller Wrist 02.2 firmware file. Your backup files stay private.');
   return
 }
 if(kind==='recent'){
   flag('Comparing your backup with the watch…','busy');
   for(let start=0;start<flashSize;start+=chunk){
     const part=await device.readFlash(start,chunk);
     if(part.byteLength!==chunk)throw Error('Incomplete USB read. Keep your backups and reconnect.');
     const view=new Uint8Array(part);
     for(let i=0;i<chunk;i++){
       if(view[i]!==parsed.bytes[start+i]){
         firstRead=null;expected=null;$('progress').hidden=true;flag('Current backup needed','no');
         message('The watch differs from this file. Save a new backup, then verify the file Chrome just downloaded. Nothing written.');return
       }
     }
     const fraction=(start+chunk)/flashSize;
     progress(fraction,'Checking the current watch · '+Math.round(100*fraction)+'%');
   }
   expected=parsed.digest
 }
 if(loader!==device||!legacy)throw Error('Watch disconnected.');
 useCurrent(parsed.bytes)
}
async function loadImages(file){
 const size=8+images.reduce((n,x)=>n+x.length,0);
 if(file?.size===8+previous.reduce((n,x)=>n+x.length,0)&&file.size!==size)
   throw Error('That looks like the older Wrist 02 download. Choose JARVIS-Wrist-02.2.bin.');
 if(!file||file.size!==size)throw Error('Select JARVIS-Wrist-02.2.bin (about 5.1 MB). Keep the 32 MB backup separate.');
 const all=new Uint8Array(await file.arrayBuffer());
 if(all.length!==size||String.fromCharCode(...all.subarray(0,8))!=='JWRIST02')throw Error('This is not a Wrist 02.2 install file.');
 let cursor=8;
 const payload=[];let i=0;
 if(images.length!==3)throw Error('Unexpected firmware list.');
 for(const img of images){
  if(img.offset!==[0,32768,16777216][i]||img.length>[32768,3072,5242880][i]||img.length<1)throw Error('Incorrect board layout.');
  const buf=all.slice(cursor,cursor+img.length);cursor+=img.length;
  if(buf.length!==img.length||await sum(buf)!==img.sha256)throw Error('Firmware integrity check failed. Choose the original Wrist 02.2 download.');
  if(i===1?buf[0]!==0xaa||buf[1]!==0x50:buf[0]!==0xe9||buf[12]!==9||buf[13]!==0)throw Error('Unsupported image.');
  payload.push({data:buf,address:img.offset});i++
 }
 const [app,table,boot]=verifyPayload(payload);
 if(repair&&!update)throw Error('Verify Wrist 02 before starting the repair.');
 if(displayUpdate&&update!=='display')throw Error('Verify the Wrist 02.1 backup first.');
 if(update==='display')return [app];
 if(update==='startup')return [boot];
 return update?[app,boot]:[app,table,boot];
}
async function write(fileArray,restore){
 if(!loader?.IS_STUB||!boardId||(!restore&&(!backed||!$('overwrite').checked)))throw Error('Verify your backup first.');
 const appOnly=update==='display';
 if((displayUpdate||appOnly)&&(!appOnly||restore||fileArray.length!==1||fileArray[0].address!==0x1000000||
      fileArray[0].data.length!==images[2].length||await sum(fileArray[0].data)!==images[2].sha256))
    throw Error('App-only update check failed. Leave the watch unchanged.');
 flag(restore?'Restoring…':'Installing JARVIS…','busy');
 writing=true;
 await loader.writeFlash({fileArray,flashMode:'keep',flashFreq:'keep',flashSize:'keep',eraseAll:false,compress:true,
   reportProgress:(index,written,total)=>progress((index+written/total)/fileArray.length,
       (restore?'Restoring':'Writing and verifying')+' · '+(index+1)+' / '+fileArray.length)});
 if(appOnly){
  const img=images[2],readLen=Math.ceil(img.length/4096)*4096;
  const actual=new Uint8Array(readLen);
  for(let i=0;i<readLen;i+=chunk){
   const n=Math.min(readLen-i,chunk);
   const data=await loader.readFlash(img.offset+i,n);
   if(data.byteLength!==n)throw Error('The USB verification read was incomplete.');
   actual.set(data,i);
   progress((i+n)/readLen,'Checking the new app on your watch…');
  }
  if(await sum(actual.subarray(0,img.length))!==img.sha256)throw Error('The installed app did not pass verification.');
 }
 const upgraded=legacy&&!restore,repaired=update&&!restore;writing=false;await close(true);step(3);flag('Write verified','yes');$('finish').hidden=restore;
 if(appOnly){
  $('title').textContent='Wrist 02.2 verified';
  $('intro').textContent='The watch returned the correct app after writing. Startup files, factory software and storage partitions were left in place.';
  message('Let the watch restart. Drag the blue rings to spin them. Tap the time to check Screen off under Display and Mac sounds under Sound. Keep the backup private.');return
 }
 if(repaired){
  $('title').textContent='Wrist 02.2 files verified';
  $('intro').textContent='The installer verified the update. Check the physical watch for the JARVIS face. The first start can take a little longer while music storage is prepared.';
  message('Keep both backups. If you still see Waveshare, open Check and share the result. Do not restore.');return
 }
 if(upgraded){$('title').textContent='Wrist 02.2 installed';message('Restore and installation verified. Keep both backups. Restart with BOOT released if the screen stays dark, then open USB link.');return}
 message(restore?'Backup restored. Restart the watch if needed. Reload to begin a new installation.':'Wrist 02.2 installed. If the watch stays dark, restart with BOOT released. Let storage initialize, then open USB link.')
}
$('open').onclick=()=>run(connect);$('board').onchange=controls;$('overwrite').onchange=controls;
$('backup').onclick=()=>run(backup);
function choose(kind){choice=kind;$('pick').value='';$('pick').click()}
$('check').onclick=()=>choose('check');$('restore').onclick=()=>choose('restore');
$('recent').onclick=()=>choose('recent');$('original').onclick=()=>choose('original');
$('pick').onchange=()=>run(async()=>{
 const f=$('pick').files[0],kind=choice;
 try{
   if(legacy&&kind!=='restore')await guidedFile(f,kind);
   else await checkBackup(f,kind==='restore')
 }finally{$('pick').value=''}
});
$('browse').onclick=()=>{$('package').value='';$('package').click()};
$('package').onchange=async()=>{
 if(!backed||busy||!$('package').files[0])return;
 const file=$('package').files[0];selected=null;$('overwrite').checked=false;
 $('confirm').hidden=true;busy=true;controls();
 try{
   await loadImages(file);selected=file;
   $('packageState').textContent='Wrist 02.2 verified · 3 matching images';
   $('confirm').hidden=false;
   if(update==='display'){message('Ready to replace only the JARVIS app. Keep USB connected while it writes and checks the app.');return}
   message(update?(update==='startup'?'The new app already matches. Only the bootloader will be written.':'Ready to update the JARVIS app and bootloader. Keep USB connected until both verify.'):legacy?'Ready. The installer will restore the factory data overwritten by Wrist 01, install Wrist 02.2 and replace the boot files. Keep USB connected.':'Ready. The installer will replace the bootloader and partition table and write JARVIS. Keep USB connected until verification finishes.');
 }catch(e){$('packageState').textContent=e.message;message('No changes made. Choose your Wrist 02.2 file again.')}
 finally{busy=false;controls()}
};
$('write').onclick=()=>run(async()=>{
 if(!backed||!selected||!$('overwrite').checked||(repair&&!update))return;
 message('Checking the three firmware images before writing…');
 const payload=await loadImages(selected);
 if(legacy){
   if(!recovery||recovery.address!==0x10000||recovery.data.length!==0x157000||!expected)
      throw Error('Two verified backups are required for this upgrade.');
   // First install and verify the new upper app, then restore the old data.
   // Write the map and boot selector last. Generic erase stays disabled.
   payload.splice(1,0,recovery)
 }
 await write(payload,false)
});
$('exit').onclick=()=>run(async()=>{await close(true);step(0);flag('Disconnected','no');message('Disconnected. No firmware changes.')});
$('finish').onclick=()=>location.assign('../connect/');
window.addEventListener('beforeunload',e=>{if(writing||busy){e.preventDefault();e.returnValue=true}});
if(enabled)navigator.serial.addEventListener('disconnect',e=>{if(port&&e.target===port&&!busy){close(false);step(0);flag('Disconnected','no');message('Reconnect the USB cable to start again.')}});
else message('Open this page in desktop Chrome on your Chromebook using HTTPS. Web Serial is unavailable here.');
step(0);
