// Decode a file chosen on this device. The PCM and encoded blocks never go to a server.
const steps=[7,8,9,10,11,12,13,14,16,17,19,21,23,25,28,31,34,37,41,45,50,55,60,66,73,80,88,97,107,118,130,143,157,173,190,209,230,253,279,307,337,371,408,449,494,544,598,658,724,796,876,963,1060,1166,1282,1411,1552,1707,1878,2066,2272,2499,2749,3024,3327,3660,4026,4428,4871,5358,5894,6484,7132,7845,8630,9493,10442,11487,12635,13899,15289,16818,18500,20350,22385,24623,27086,29794,32767];
const delta=[-1,-1,-1,-1,2,4,6,8];
const crcTable=Array.from({length:256},(_,v)=>{for(let i=0;i<8;i++)v=(v>>>1)^((v&1)?0xedb88320:0);return v});
export function encode(samples,title){
 const blocks=Math.ceil(samples.length/1000),bytes=new Uint8Array(96+504*blocks),v=new DataView(bytes.buffer);
 const enc=new TextEncoder();bytes.set(enc.encode('JWA2'));
 v.setUint32(4,blocks,true);v.setUint32(8,samples.length,true);enc.encodeInto(title,bytes.subarray(16,95));
 let last=0,index=0;
 for(let b=0;b<blocks;b++){
  const at=96+504*b;
  v.setInt16(at,last,true);bytes[at+2]=index;
  for(let i=0;i<1000;i++){
   const target=Math.round(31500*Math.max(-1,Math.min(1,samples[b*1000+i]||0)));
   let rem=Math.abs(target-last),step=steps[index],diff=step>>3,code=target<last?8:0;
   for(let mask=4;mask;mask>>=1,step>>=1)if(rem>=step){code|=mask;diff+=step;rem-=step}
   last=Math.max(-32768,Math.min(32767,last+(code&8?-diff:diff)));
   index=Math.max(0,Math.min(88,index+delta[code&7]));
   bytes[at+4+(i>>1)]|=code<<((i&1)*4)
  }
 }
 let crc=-1;
 for(let i=96;i<bytes.length;i++)crc=(crc>>>8)^crcTable[(crc^bytes[i])&255];
 v.setUint32(12,~crc,true);return bytes
}
export async function prepare(file){
 if(!file||file.size===0)throw Error('Choose a local audio or video file.');
 if(file.size>256*1024*1024)throw Error('Choose a file up to 256 MB to fit Chromebook memory.');
 const ctx=new OfflineAudioContext(1,1,16000);
 let a;
 try{a=await ctx.decodeAudioData(await file.arrayBuffer())}
 catch{throw Error('Chrome could not decode the audio. Try an unprotected AAC, MP3, M4A or WAV file.')}
 if(!a.length||a.duration>7200)throw Error('Choose a recording up to two hours.');
 const mono=a.getChannelData(0);
 if(a.numberOfChannels>1){
  const r=a.getChannelData(1);for(let i=0;i<mono.length;i++)mono[i]=(mono[i]+r[i])/2
 }
 const title=file.name.replace(/\.[a-z0-9]+$/i,'').replace(/[\r\n]/g,' ').slice(0,100)||'Recording';
 return {bytes:encode(mono,title),title,seconds:Math.ceil(a.duration)}
}
export function pack(at,bytes){
 const header=new TextEncoder().encode('JW1 TRACK '+at+' '+bytes.length+'\n');
 const buf=new Uint8Array(header.length+bytes.length);buf.set(header);buf.set(bytes,header.length);return buf
}
