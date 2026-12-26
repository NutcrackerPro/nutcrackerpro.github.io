// A frame is an ASCII header followed by the exact declared bytes.
// The microphone is switched on by a physical touch only.
const encoder=new TextEncoder();
export const line=s=>encoder.encode('JW1 '+s+'\n');
export function packet(bitmap,pcm,seconds=0){
 const h=bitmap.length/344;
 if(!Number.isInteger(h)||h<1||h>1320||pcm.length>480000||!Number.isInteger(seconds)||seconds < -1||seconds>86400)throw Error('Unexpected frame dimensions');
 const head=line('REPLY '+h+' '+pcm.length+' '+seconds);
 const buf=new Uint8Array(head.length+bitmap.length+pcm.length*2);
 buf.set(head);buf.set(bitmap,head.length);
 const view=new DataView(buf.buffer,head.length+bitmap.length);
 for(let i=0;i<pcm.length;i++)view.setInt16(i*2,pcm[i],true);
 return buf
}
export class Receiver {
 constructor(notify){this.notify=notify;this.s='';this.audio=null;this.offset=0}
 add(bytes){
  let at=0;
  while(at<bytes.length){
   if(this.audio){
    const n=Math.min(this.audio.length-this.offset,bytes.length-at);
    this.audio.set(bytes.subarray(at,at+n),this.offset);this.offset+=n;at+=n;
    if(this.offset===this.audio.length){
     const pcm=new Int16Array(this.audio.buffer);this.audio=null;this.offset=0;
     this.notify('MIC',pcm)
    }
    continue
   }
   const c=bytes[at++];
   if(c===10){
    const m=this.s.match(/^JW1 (PONG|READY|OK|MIC|ERROR|STORED|SAVED|FAILED)(?: (\d+))?$/);this.s='';
    if(!m)continue;
    if(m[1]==='MIC'){
     const n=Number(m[2]);if(!(n>0&&n<=320000&&n%2===0))throw Error('Bad audio length');
     this.audio=new Uint8Array(n);
    }else this.notify(m[1],Number(m[2]));
   }else if(c>=32&&c<=126&&this.s.length<100)this.s+=String.fromCharCode(c)
  }
 }
}
