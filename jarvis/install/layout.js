// This module reads only the ESP headers, partition map and empty-space checks.
// It does not parse network credentials or send any part of a backup off device.
const mib=1<<20, app=2*mib, high=16*mib;
const map=[
 ['nvsfactory',1,2,0x9000,0x32000],['nvs',1,2,0x3b000,0xd2000],
 ['otadata',1,0,0x10d000,0x2000],['phy_init',1,1,0x10f000,0x1000],
 ['model',1,130,0x110000,0xf0000],['factory',0,0,app,8*mib],
 ['storage',1,130,10*mib,6*mib],['wrist',0,16,high,5*mib],
 ['handoff',1,64,0x1500000,4096],['jw_prefs',1,2,0x1501000,0x1f000],
 ['jw_music',1,130,0x1520000,0xae0000]
];
const ascii=bytes=>new TextDecoder().decode(bytes).split('\0')[0];
const view=buf=>new DataView(buf.buffer,buf.byteOffset,buf.byteLength);
function matches(table,first,count){
 const dv=view(table);
 for(let i=first;i<first+count;i++){
  const [label,type,sub,at,size]=map[i],o=i*32;
  if(dv.getUint16(o,true)!==0x50aa||table[o+2]!==type||table[o+3]!==sub||
    dv.getUint32(o+4,true)!==at||dv.getUint32(o+8,true)!==size||
    ascii(table.subarray(o+12,o+28))!==label||dv.getUint32(o+28,true)!==0)return false
 }
 return true
}
export function validMap(bytes){
 return bytes.length===3072&&matches(bytes,0,map.length)&&view(bytes).getUint16(map.length*32,true)===0xebeb
}
async function espImage(bytes){
 const dv=view(bytes);
 if(bytes[0]!==233||bytes[1]<1||bytes[1]>16||bytes[12]!==9||bytes[13]!==0||bytes[23]!==1)return false;
 let at=24;
 for(let i=0;i<bytes[1];i++){
  if(at+8>bytes.length)return false;
  at+=8+dv.getUint32(at+4,true);
  if(at>bytes.length)return false
 }
 at+=16-at%16;
 if(at+32>bytes.length)return false;
 const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes.subarray(0,at)));
 return digest.every((x,i)=>bytes[at+i]===x)
}
export async function checkLayout(bytes){
 if(bytes.length!==32*mib)throw Error('A full watch backup is required.');
 const table=bytes.subarray(0x8000,0x8c00);
 if(!matches(table,0,7)){
  if(ascii(bytes.subarray(0x10050,0x10070))==='jarvis_wrist')throw Error('Wrist 01 detected. Restore your original factory backup first. See Upgrading from Wrist 01 below.');
  throw Error('Unrecognized watch layout. Keep your backup and leave the current firmware in place.')
 }
 const upgrade=validMap(table);
 if(!upgrade&&view(table).getUint16(7*32,true)!==0xebeb)throw Error('Unexpected partitions. No changes made.');
 if(ascii(bytes.subarray(app+80,app+112))!=='esp32-s3-touch-amoled-2-06-broo'||!await espImage(bytes.subarray(app,app+8*mib)))
   throw Error('Original Waveshare app unavailable or damaged. Restore your original 32 MB backup first.');
 if(!upgrade&&!bytes.subarray(high).every(x=>x===255))
   throw Error('Upper flash already in use. Installation stopped to protect the data.');
 if(upgrade&&(ascii(bytes.subarray(high+80,high+112))!=='jarvis_wrist'||!await espImage(bytes.subarray(high,high+5*mib))))
    throw Error('Existing JARVIS installation not recognized. Restore the factory backup first.');
 return upgrade?'upgrade':'original'
}
export function verifyPayload(payload){
 if(payload.length!==3||payload[0].address!==0||payload[0].data.length>32768||
  payload[1].address!==32768||!validMap(payload[1].data)||payload[2].address!==high||
  payload[2].data.length>5*mib||ascii(payload[2].data.subarray(80,112))!=='jarvis_wrist')
  throw Error('Not a Wrist 02 image set.');
 // Write the new app first. Change the boot selector only after the app verifies.
 return [payload[2],payload[1],payload[0]]
}

// Only the exact published Wrist 01 image can use the guided restore.
// The two files belong to the user. None of their bytes or IDs are in this module.
const firstApp=0x10000, firstLength=1402208;
const restoreEnd=Math.ceil((firstApp+firstLength)/4096)*4096;
async function hasDigest(bytes,expected){
 const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
 return Array.from(digest,x=>x.toString(16).padStart(2,'0')).join('')===expected
}
export function looksLike01(bytes){
 return bytes.length>=firstApp+112 && !matches(bytes.subarray(0x8000,0x8c00),0,7) &&
   ascii(bytes.subarray(firstApp+80,firstApp+112))==='jarvis_wrist'
}
export async function verify01(bytes){
 if(bytes.length!==32*mib||!looksLike01(bytes))throw Error('Choose a 32 MB Wrist 01 backup from your recent installation attempt. You will choose the earlier factory file next.');
 if(!await hasDigest(bytes.subarray(0,20832),'db4e955257586a814ddcbf87321a43e2aa7aacc4763fe699fdcd5cd17b29829b')||
    !await hasDigest(bytes.subarray(0x8000,0x8c00),'dec2ec1d04d3dea64709f50fe269ad6b196e42de1b43930cebacd9272e3c1ec5')||
    !await hasDigest(bytes.subarray(firstApp,firstApp+firstLength),'6ac7124816a826175ae6e0302625f6f52714317b57de34a4a87e000e84b3098e'))
   throw Error('This copy differs from the released Wrist 01 build. Keep both backups. Guided upgrade is unavailable.');
 if(!bytes.subarray(high).every(x=>x===255))throw Error('Upper flash already in use. No upgrade will be performed.');
}
// Reject a mismatched factory file even if its label was changed. Every byte
// outside the old release's sector-aligned footprints must match the device.
export async function restorePlan(current,original){
 await verify01(current);
 if(looksLike01(original))throw Error('That is another Wrist 01 backup. Choose the older 32 MB file saved before you first installed JARVIS.');
 if(await checkLayout(original)!=='original'||!await espImage(original.subarray(0,0x8000)))
   throw Error('Select the original Waveshare factory backup made before JARVIS.');
 for(const [from,to] of [[0x6000,0x8000],[0x9000,firstApp],[restoreEnd,32*mib]]){
   for(let i=from;i<to;i++)if(current[i]!==original[i])throw Error('Other data differs from this backup. Guided upgrade stopped to protect it. Keep both backups.');
 }
 // This range is exactly the set of sectors occupied by the old Wrist 01 app.
 // The original factory app and its media start at 2 MiB and are never written.
 if(restoreEnd>app||firstApp%4096||restoreEnd%4096)throw Error('Unexpected recovery range.');
 return {address:firstApp,data:original.slice(firstApp,restoreEnd)}
}

// Read-only inspection uses the same on-device structure checks as the installer.
export {espImage,hasDigest};
export function factoryMap(table){
 return table.length===3072 && matches(table,0,7) && view(table).getUint16(7*32,true)===0xebeb
}
