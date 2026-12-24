// Local silent video editor. Uses actual images, with no prompt or upload to a server.
const $=id=>document.getElementById(id);
const pickFormat=()=>typeof MediaRecorder!=="undefined"&&[
  "video/mp4;codecs=avc1.42E01E","video/mp4","video/webm;codecs=vp8","video/webm"
].find(v=>MediaRecorder.isTypeSupported(v));
function loadFrame(src){
 return new Promise((resolve,reject)=>{
   const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>reject(Error("One picture could not be opened."));img.src=src;
 });
}
function paint(canvas,photos,caption,progress){
 const g=canvas.getContext("2d"),w=canvas.width,h=canvas.height;
 const p=Math.min(.99999,progress)*photos.length,i=Math.floor(p),frac=p-i;
 function layer(img,alpha){
   const scale=Math.max(w/img.naturalWidth,h/img.naturalHeight);
   const x=img.naturalWidth*scale,y=img.naturalHeight*scale;
   g.globalAlpha=alpha;g.drawImage(img,(w-x)/2,(h-y)/2,x,y);
 }
 layer(photos[i],1);
 if(frac>.75&&i<photos.length-1)layer(photos[i+1],(frac-.75)*4);
 g.globalAlpha=1;
 if(caption){
   const gradient=g.createLinearGradient(0,h*.54,0,h);gradient.addColorStop(0,"#0000");gradient.addColorStop(1,"#070912dc");
   g.fillStyle=gradient;g.fillRect(0,h*.54,w,h*.46);
   g.fillStyle="white";g.font="650 "+Math.floor(Math.min(w,h)*.058)+"px Inter, sans-serif";g.textAlign="center";
   g.fillText(caption,w/2,h*.86,w*.89);
 }
}
export function clips({latest,save,show}){
 const dlg=$("clipDialog"),canvas=$("clipCanvas"),preview=$("clipPlayer"),err=$("clipError"),render=$("clipRender");
 let photos=[],output=null,url="",recorder=null,frame=0,timer=null,generation=0,recording=false;
 function resetResult(){
   output=null;$("clipSave").hidden=true;preview.pause();preview.hidden=true;preview.removeAttribute("src");
   if(url)URL.revokeObjectURL(url);url="";canvas.hidden=!photos.length;
 }
 function update(){
   resetResult();render.disabled=!photos.length;
   $("clipCount").textContent=photos.length?photos.length+" photo"+(photos.length===1?"":"s")+" selected":"Choose up to six photos or use your chat images.";
   if(!photos.length)return;
   [canvas.width,canvas.height]=$("clipShape").value.split("x").map(Number);
   paint(canvas,photos,$("clipCaption").value,0);
 }
 function lock(b){
   recording=b;$("clipInputs").disabled=b;render.disabled=b||!photos.length;
   render.textContent=b?"Recording…":"Make clip";
 }
 function clean(){
   generation++;cancelAnimationFrame(frame);clearTimeout(timer);
   if(recorder?.state==="recording")recorder.stop();
   recorder?.stream.getTracks().forEach(t=>t.stop());recorder=null;
   photos=[];resetResult();lock(false);
 }
 async function choose(inputs){
   if(!inputs.length){err.textContent="Generate an image first or choose your own photos.";return;}
   err.textContent="";const version=++generation;const loaded=[];
   try{
     for(const f of inputs.slice(0,6)){
       if(f instanceof File&&(!/^image\/(jpeg|png|webp|heic|heif)$/.test(f.type)||f.size>18*1024*1024))throw Error("Choose JPEG, HEIC, WebP or PNG photos under 18 MB.");
       const src=typeof f==="string"?f:URL.createObjectURL(f);
       try{
         const photo=await loadFrame(src);if(generation!==version)return;
         const ratio=Math.min(1,1440/Math.max(photo.width,photo.height));
         if(ratio===1)loaded.push(photo);
         else{
           const temp=document.createElement("canvas");temp.width=photo.width*ratio;temp.height=photo.height*ratio;
           temp.getContext("2d").drawImage(photo,0,0,temp.width,temp.height);
           loaded.push(await loadFrame(temp.toDataURL("image/jpeg",.94)));
         }
       }finally{if(src.startsWith("blob:"))URL.revokeObjectURL(src);}
     }
     if(generation===version){photos=loaded;update();}
   }catch(e){err.textContent=e.message;}
 }
 dlg.onclose=clean;
 $("clipPick").onclick=()=>$("clipFiles").click();
 $("clipFiles").onchange=e=>{choose([...e.target.files]);e.target.value="";};
 $("useRecent").onclick=()=>choose(latest().filter(s=>/^data:image\/(?:jpeg|png|webp);base64,/.test(s)));
 $("clipShape").onchange=$("clipSeconds").onchange=$("clipCaption").oninput=update;
 render.onclick=()=>{
   if(!photos.length||recording)return;
   err.textContent="";const format=pickFormat();
   if(!format||!canvas.captureStream){err.textContent="This device can’t record a canvas. Open the clip editor on your PC.";return;}
   const duration=Number($("clipSeconds").value)*1000,parts=[],id=++generation;
   update();lock(true);
   try{
     const stream=canvas.captureStream(24);
     const r=recorder=new MediaRecorder(stream,{mimeType:format,videoBitsPerSecond:3500000});
     r.ondataavailable=e=>{if(e.data?.size)parts.push(e.data);};
     r.onerror=()=>{err.textContent="This device could not record video.";lock(false);stream.getTracks().forEach(t=>t.stop());};
     r.onstop=()=>{
       stream.getTracks().forEach(t=>t.stop());if(generation!==id)return;
       lock(false);if(!parts.length){err.textContent="No video was recorded.";return;}
       output=new Blob(parts,{type:format.split(";")[0]});
       url=URL.createObjectURL(output);preview.src=url;preview.hidden=false;canvas.hidden=true;
       $("clipSave").textContent="Save "+(output.type==="video/mp4"?"MP4":"WebM");$("clipSave").hidden=false;
     };
     r.start();const start=performance.now();
     function tick(t){
       if(id!==generation||r.state!=="recording")return;
       const pct=Math.max(0,Math.min(1,(t-start)/duration));
       paint(canvas,photos,$("clipCaption").value,pct);render.textContent="Recording · "+Math.round(pct*100)+"%";
       frame=requestAnimationFrame(tick);
     }
     tick(start);timer=setTimeout(()=>{cancelAnimationFrame(frame);if(r.state==="recording")r.stop();},duration);
   }catch{err.textContent="Couldn’t start the video recorder.";lock(false);}
 };
 $("clipSave").onclick=async()=>{if(output)try{await save(output,"Xeroyo-clip."+(output.type==="video/mp4"?"mp4":"webm"));}catch{err.textContent="Couldn’t open sharing. Try again.";}};
 const launch=()=>{show();err.textContent="";update();dlg.showModal();};
 $("clipsBtn").onclick=$("quickClip").onclick=launch;
}
