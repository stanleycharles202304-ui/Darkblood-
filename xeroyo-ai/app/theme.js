// Runs before anything is drawn, so the app opens in the chosen theme without a flash. A plain script on purpose.
// The look (theme, accent colour, text size, sounds) belongs to this device: it is also needed on the sign-in page.
(()=>{
  const root=document.documentElement,light=matchMedia("(prefers-color-scheme: light)"),known={theme:["dark","light","device"],accent:["coral","amber","sage","sky","lilac","rose"],text:["normal","large","huge"]};
  let look={};
  try{look=JSON.parse(localStorage.getItem("xeroyo.look"))||{};}catch{}
  for(const key in known)if(!known[key].includes(look[key]))look[key]=known[key][0];
  look.sounds=look.sounds===true;
  function show(){
    const day=look.theme==="light"||look.theme==="device"&&light.matches;
    root.dataset.theme=day?"light":"dark";root.dataset.accent=look.accent;root.dataset.text=look.text;
    document.querySelector("meta[name=theme-color]")?.setAttribute("content",day?"#f5f6f5":"#0f1315");
    // The clock and battery of the iPhone app: dark on the light theme, white on the dark one.
    try{window.Capacitor?.nativePromise?.("SystemBars","setStyle",{style:day?"LIGHT":"DARK"})?.catch?.(()=>{});}catch{}
  }
  if(window.Capacitor)root.dataset.native="";
  light.addEventListener?.("change",show);show();
  window.xeroyoLook={get:()=>({...look}),set(next){Object.assign(look,next);show();try{localStorage.setItem("xeroyo.look",JSON.stringify(look));}catch{}}};
})();
