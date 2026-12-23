// Opens ZIP, GZ and TAR files on the device. Everything has a limit, so a small file that unpacks
// to gigabytes is stopped instead of filling the memory.
const LEN=[3,4,5,6,7,8,9,10,11,13,15,17,19,23,27,31,35,43,51,59,67,83,99,115,131,163,195,227,258],LEN_MORE=[0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,0];
const DIST=[1,2,3,4,5,7,9,13,17,25,33,49,65,97,129,193,257,385,513,769,1025,1537,2049,3073,4097,6145,8193,12289,16385,24577],DIST_MORE=[0,0,0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12,13,13];
const ORDER=[16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15];
const damaged=()=>new Error("This file is damaged and can’t be unpacked.");
export class TooBig extends Error{constructor(){super("This file unpacks to far more than its size suggests, so Xeroyo stopped opening it.");}}
function codes(lengths){
  const n=new Uint16Array(16);let max=0;
  for(const l of lengths){n[l]++;if(l>max)max=l;}
  n[0]=0;
  const next=new Uint16Array(16),table=new Uint16Array(1<<max);
  for(let b=1,code=0;b<16;b++){code=(code+n[b-1])<<1;next[b]=code;}
  lengths.forEach((l,symbol)=>{
    if(!l)return;
    let code=next[l]++,back=0;
    for(let i=0;i<l;i++){back=back<<1|code&1;code>>=1;}
    for(let i=back;i<table.length;i+=1<<l)table[i]=symbol<<4|l;
  });
  return table;
}
let fixed;
export function inflate(data,limit,expected=0){
  let out=new Uint8Array(Math.min(limit,Math.max(1024,expected||data.length*4))),size=0,at=0,hold=0,bits=0;
  const room=n=>{
    if(size+n>limit)throw new TooBig();
    if(size+n>out.length){const more=new Uint8Array(Math.min(limit,Math.max(size+n,out.length*2)));more.set(out);out=more;}
  };
  const fill=n=>{while(bits<n){if(at>data.length+4)throw damaged();hold|=(data[at++]||0)<<bits;bits+=8;}};
  const take=n=>{if(!n)return 0;fill(n);const v=hold&(1<<n)-1;hold>>>=n;bits-=n;return v;};
  const symbol=table=>{
    fill(15);
    const v=table[hold&table.length-1],l=v&15;
    if(!l)throw damaged();
    hold>>>=l;bits-=l;return v>>4;
  };
  for(let last=0;!last;){
    last=take(1);
    const type=take(2);
    if(type===0){
      take(bits&7);
      const n=take(16);if((n^take(16))!==65535)throw damaged();
      at-=bits>>3;hold=bits=0;
      if(at+n>data.length)throw damaged();
      room(n);out.set(data.subarray(at,at+n),size);size+=n;at+=n;
    }else if(type<3){
      let lit,dist;
      if(type===1){fixed||=[codes([...Array(288)].map((_,i)=>i<144?8:i<256?9:i<280?7:8)),codes(Array(30).fill(5))];[lit,dist]=fixed;}
      else{
        const a=take(5)+257,b=take(5)+1,c=take(4)+4,small=Array(19).fill(0),all=[];
        for(let i=0;i<c;i++)small[ORDER[i]]=take(3);
        const table=codes(small);
        while(all.length<a+b){
          const s=symbol(table);
          if(s<16)all.push(s);
          else{const [v,n]=s===16?[all.at(-1),3+take(2)]:s===17?[0,3+take(3)]:[0,11+take(7)];if(v===undefined)throw damaged();for(let i=0;i<n;i++)all.push(v);}
        }
        lit=codes(all.slice(0,a));dist=codes(all.slice(a,a+b));
      }
      for(;;){
        const s=symbol(lit);
        if(s<256){if(size===out.length)room(1);out[size++]=s;continue;}
        if(s===256)break;
        if(s>285)throw damaged();
        const n=LEN[s-257]+take(LEN_MORE[s-257]),d=symbol(dist);
        if(d>29)throw damaged();
        const far=DIST[d]+take(DIST_MORE[d]);
        if(far>size)throw damaged();
        room(n);
        for(let i=0;i<n;i++,size++)out[size]=out[size-far];
      }
    }else throw damaged();
  }
  return out.subarray(0,size);
}
const latin=new TextDecoder("windows-1252");
const name8=bytes=>{try{return new TextDecoder("utf-8",{fatal:true}).decode(bytes);}catch{return latin.decode(bytes);}};
// Returns {list:[{name,size}],read(name,limit) => bytes or null}. All that is unpacked counts towards `total`.
export function openZip(bytes,{total=150e6}={}){
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  let end=bytes.length-22;
  for(const low=Math.max(0,end-65535);end>=low&&view.getUint32(end,true)!==0x06054b50;)end--;
  if(end<0||view.getUint32(end,true)!==0x06054b50)throw damaged();
  const n=view.getUint16(end+10,true),list=[],found=new Map();
  let at=view.getUint32(end+16,true),used=0;
  if(n===65535||at===0xffffffff)throw new Error("This ZIP is too large. Attach a smaller one or the files you need.");
  for(let i=0;i<n;i++){
    if(at+46>bytes.length||view.getUint32(at,true)!==0x02014b50)throw damaged();
    const long=view.getUint16(at+28,true),name=name8(bytes.subarray(at+46,at+46+long));
    const entry={name,size:view.getUint32(at+24,true),packed:view.getUint32(at+20,true),way:view.getUint16(at+10,true),locked:!!(view.getUint16(at+8,true)&1),at:view.getUint32(at+42,true)};
    if(!name.endsWith("/")){list.push(entry);found.set(name,entry);}
    at+=46+long+view.getUint16(at+30,true)+view.getUint16(at+32,true);
  }
  return {list,read(name,limit=40e6){
    const e=found.get(name);
    if(!e)return null;
    if(e.locked)throw new Error("This ZIP has a password. Unpack it first and attach the files.");
    if(e.at+30>bytes.length||view.getUint32(e.at,true)!==0x04034b50)throw damaged();
    const from=e.at+30+view.getUint16(e.at+26,true)+view.getUint16(e.at+28,true),data=bytes.subarray(from,from+e.packed),most=Math.min(limit,total-used);
    if(most<=0||e.way===0&&data.length>most)throw new TooBig();
    if(e.way!==0&&e.way!==8)throw new Error("This ZIP uses a kind of packing Xeroyo can’t open.");
    const out=e.way?inflate(data,most,Math.min(e.size,most)):data;
    used+=out.length;return out;
  }};
}
export function gunzip(bytes,limit=150e6){
  if(bytes[0]!==31||bytes[1]!==139||bytes[2]!==8)throw damaged();
  const flags=bytes[3];let at=10;
  if(flags&4)at+=2+bytes[at]+bytes[at+1]*256;
  for(const flag of [8,16])if(flags&flag){while(bytes[at])at++;at++;}
  if(flags&2)at+=2;
  return inflate(bytes.subarray(at),limit);
}
export function openTar(bytes){
  const list=[],text=(a,n)=>name8(bytes.subarray(a,a+n)).replace(/\0[\s\S]*$/,"");
  let long="";
  for(let at=0;at+512<=bytes.length&&bytes[at];){
    const size=parseInt(text(at+124,12).trim(),8)||0,type=String.fromCharCode(bytes[at+156]||48),prefix=text(at+257,5)==="ustar"?text(at+345,155):"";
    if(type==="L")long=text(at+512,size);
    else if(type==="x")long=/(?:^|\n)\d+ path=([^\n]*)/.exec(text(at+512,size))?.[1]||"";
    else{if(type==="0")list.push({name:long||(prefix?prefix+"/":"")+text(at,100),size,at:at+512});long="";}
    at+=512+Math.ceil(size/512)*512;
  }
  const found=new Map(list.map(e=>[e.name,e]));
  return {list,read(name){const e=found.get(name);return e?bytes.subarray(e.at,e.at+e.size):null;}};
}
