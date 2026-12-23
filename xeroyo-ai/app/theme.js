// Runs before anything is drawn, so the app opens in the chosen theme without a flash. A plain script on purpose.
// The look (theme, accent colour, text size, sounds) belongs to this device: it is also needed on the sign-in page.
(()=>{
  const root=document.documentElement,light=matchMedia("(prefers-color-scheme: light)"),known={theme:["dark","light","device"],accent:["coral","amber","sage","sky","lilac","rose"],text:["normal","large","huge"]};
  let look={};
  try{const kept=JSON.parse(localStorage.getItem("xeroyo.look"));if(kept&&typeof kept==="object")look={theme:kept.theme,accent:kept.accent,text:kept.text,sounds:kept.sounds};}catch{}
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
  // When a part of the app does not arrive, the loading screen says so instead of waiting for ever.
  setTimeout(()=>{
    const text=document.getElementById("opening");
    if(!text||text.hidden||document.getElementById("retry"))return;
    text.textContent="This takes longer than usual.";
    const button=document.createElement("button");button.id="retry";button.className="btn";button.textContent="Try again";button.onclick=()=>location.reload();
    text.after(button);
  },15000);
  window.xeroyoLook={get:()=>({...look}),set(next){Object.assign(look,next);show();try{localStorage.setItem("xeroyo.look",JSON.stringify(look));}catch{}}};
})();
