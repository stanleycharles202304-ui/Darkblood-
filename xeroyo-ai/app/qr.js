// Makes a QR code (ISO/IEC 18004, byte mode, error correction M, up to 213 characters), so that a secret never leaves
// the device to be drawn. qr(text) returns rows of true (dark) and false.
const PER_BLOCK=[10,16,26,18,24,16,18,22,22,26],BLOCKS=[1,1,1,2,2,4,4,4,5,5];
function modules(v){let n=(16*v+128)*v+64;if(v>1){const a=Math.floor(v/7)+2;n-=(25*a-10)*a-55;if(v>6)n-=36;}return n>>3;}
function times(a,b){let z=0;for(let i=7;i>=0;i--){z=z<<1^(z>>>7)*0x11d;z^=(b>>>i&1)*a;}return z;}
function correction(data,degree){
  const poly=Array(degree).fill(0);poly[degree-1]=1;
  for(let i=0,root=1;i<degree;i++,root=times(root,2))for(let j=0;j<degree;j++){poly[j]=times(poly[j],root);if(j+1<degree)poly[j]^=poly[j+1];}
  const out=Array(degree).fill(0);
  for(const b of data){const f=b^out.shift();out.push(0);poly.forEach((c,i)=>out[i]^=times(c,f));}
  return out;
}
export function qr(text){
  const bytes=new TextEncoder().encode(text);let v=1;
  while(v<=10&&bytes.length+(v>9?3:2)>modules(v)-PER_BLOCK[v-1]*BLOCKS[v-1])v++;
  if(v>10)throw Error("Too long for a QR code.");
  const room=modules(v)-PER_BLOCK[v-1]*BLOCKS[v-1],bits=[],add=(value,n)=>{for(let i=n-1;i>=0;i--)bits.push(value>>>i&1);};
  add(4,4);add(bytes.length,v>9?16:8);bytes.forEach(b=>add(b,8));add(0,Math.min(4,room*8-bits.length));while(bits.length%8)bits.push(0);
  const data=[];for(let i=0;i<bits.length;i+=8)data.push(parseInt(bits.slice(i,i+8).join(""),2));
  for(let pad=0xec;data.length<room;pad^=0xec^0x11)data.push(pad);
  // Split into blocks, add the correction, and weave the blocks together.
  const count=BLOCKS[v-1],short=Math.floor(room/count),long=room%count,parts=[];
  for(let i=0,at=0;i<count;i++){const n=short+(i>=count-long?1:0),d=data.slice(at,at+=n);parts.push([d,correction(d,PER_BLOCK[v-1])]);}
  const all=[];
  for(const k of [0,1])for(let i=0;i<Math.max(...parts.map(p=>p[k].length));i++)for(const p of parts)if(i<p[k].length)all.push(p[k][i]);
  const size=v*4+17,on=Array.from({length:size},()=>Array(size).fill(false)),fixed=on.map(r=>r.slice());
  const set=(x,y,dark)=>{if(x>=0&&y>=0&&x<size&&y<size){on[y][x]=dark;fixed[y][x]=true;}};
  for(let i=0;i<size;i++){set(6,i,i%2===0);set(i,6,i%2===0);}
  for(const [cx,cy] of [[3,3],[size-4,3],[3,size-4]])for(let y=-4;y<=4;y++)for(let x=-4;x<=4;x++){const d=Math.max(Math.abs(x),Math.abs(y));set(cx+x,cy+y,d!==2&&d!==4);}
  if(v>1){
    const n=Math.floor(v/7)+2,step=Math.ceil((size-13)/(2*n-2))*2,at=[6];
    for(let p=size-7;at.length<n;p-=step)at.splice(1,0,p);
    at.forEach((x,i)=>at.forEach((y,j)=>{
      if(i===0&&j===0||i===0&&j===n-1||i===n-1&&j===0)return;
      for(let b=-2;b<=2;b++)for(let a=-2;a<=2;a++)set(x+a,y+b,Math.max(Math.abs(a),Math.abs(b))!==1);
    }));
  }
  const format=mask=>{
    let r=mask;for(let i=0;i<10;i++)r=r<<1^(r>>>9)*0x537;
    const f=(mask<<10|r)^0x5412,bit=i=>!!(f>>>i&1); // Level M is 0.
    for(let i=0;i<=5;i++)set(8,i,bit(i));set(8,7,bit(6));set(8,8,bit(7));set(7,8,bit(8));for(let i=9;i<15;i++)set(14-i,8,bit(i));
    for(let i=0;i<8;i++)set(size-1-i,8,bit(i));for(let i=8;i<15;i++)set(8,size-15+i,bit(i));set(8,size-8,true);
  };
  format(0);
  if(v>6){
    let r=v;for(let i=0;i<12;i++)r=r<<1^(r>>>11)*0x1f25;
    for(let i=0;i<18;i++){const dark=!!((v<<12|r)>>>i&1),a=size-11+i%3,b=Math.floor(i/3);set(a,b,dark);set(b,a,dark);}
  }
  let i=0;
  for(let right=size-1;right>=1;right-=2){
    if(right===6)right=5;
    for(let n=0;n<size;n++)for(let j=0;j<2;j++){
      const x=right-j,y=(right+1&2)===0?size-1-n:n;
      if(!fixed[y][x]&&i<all.length*8){on[y][x]=!!(all[i>>>3]>>>(7-(i&7))&1);i++;}
    }
  }
  // Pick the pattern that leaves the fewest solid areas.
  const rule=[(x,y)=>(x+y)%2,(x,y)=>y%2,x=>x%3,(x,y)=>(x+y)%3,(x,y)=>(Math.floor(x/3)+Math.floor(y/2))%2,(x,y)=>x*y%2+x*y%3,(x,y)=>(x*y%2+x*y%3)%2,(x,y)=>((x+y)%2+x*y%3)%2];
  const masked=m=>on.map((row,y)=>row.map((dark,x)=>fixed[y][x]?dark:dark!==(rule[m](x,y)===0)));
  const areas=g=>{let n=0;for(let y=1;y<size;y++)for(let x=1;x<size;x++)if(g[y][x]===g[y-1][x]&&g[y][x]===g[y][x-1]&&g[y][x]===g[y-1][x-1])n++;return n;};
  const best=rule.map((_,m)=>[areas(masked(m)),m]).sort((a,b)=>a[0]-b[0])[0][1];
  format(best);
  return masked(best);
}
export function qrSVG(text){
  const grid=qr(text),n=grid.length+8;
  return `<svg class="qr" viewBox="0 0 ${n} ${n}" role="img" aria-label="QR code for your authenticator app" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${n}v${n}H0z"/><path fill="#000" d="${grid.map((row,y)=>row.map((dark,x)=>dark?`M${x+4} ${y+4}h1v1h-1z`:"").join("")).join("")}"/></svg>`;
}
