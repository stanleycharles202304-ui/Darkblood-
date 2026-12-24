// Two-step sign-in for shared accounts: a code from an authenticator app (or a backup code) next to the password.
import {kit} from "./kit.js";
import {qrSVG} from "./qr.js";
let view,asking;
const codeField=(id,label,help="")=>`<label class="field-label" for="${id}">${label}</label><input id="${id}" name="code" class="code-input" inputmode="text" autocomplete="one-time-code" autocapitalize="characters" autocorrect="off" spellcheck="false" maxlength="14" required placeholder="123456">${help?`<p class="help">${help}</p>`:""}`;
const passwordField=id=>`<label class="field-label" for="${id}">Current password</label><input id="${id}" name="current" type="password" autocomplete="current-password" maxlength="256" required>`;

// Asks for the second step while someone signs in. run(code) signs in, and may ask again by throwing.
export function askCode(run){
  asking||=kit.dialog({id:"codeDialog",title:"Two-step sign-in",icon:"lock"});
  asking.body.innerHTML=`<form method="post"><p class="help">Open your authenticator app and enter the code for Xeroyo.</p>${codeField("secondCode","Code from the app","Lost your phone? Enter one of your backup codes instead.")}
    <p class="error" role="alert"></p><button class="btn btn-primary btn-block">Sign in</button></form>`;
  const form=asking.body.querySelector("form"),error=form.querySelector(".error"),button=form.querySelector("button");
  return new Promise(resolve=>{
    let result=false;
    asking.el.addEventListener("close",()=>{form.reset();resolve(result);},{once:true});
    form.onsubmit=async e=>{
      e.preventDefault();if(button.disabled)return;
      button.disabled=true;error.textContent="";
      try{await run(form.code.value);result=true;asking.close();}
      catch(e){error.textContent=e.message;form.code.select();}
      finally{button.disabled=false;}
    };
    asking.open();form.code.focus();
  });
}

function showCodes(codes,lead){
  view.body.innerHTML=`<p class="help">${lead} Save these backup codes now. Each one signs you in once if you lose your phone. They are not shown again.</p>
    <ol class="backup-codes">${codes.map(c=>`<li>${kit.escape(c)}</li>`).join("")}</ol>
    <div class="two-buttons"><button class="btn" type="button" data-copy>Copy</button><button class="btn" type="button" data-save>Save as file</button></div>
    <button class="btn btn-primary btn-block" type="button" data-done>I saved them</button>`;
  const text="Xeroyo backup codes\nEach code works once.\n\n"+codes.join("\n")+"\n";
  view.body.querySelector("[data-copy]").onclick=async()=>{try{await navigator.clipboard.writeText(text);kit.toast("Copied. Keep them somewhere private.");}catch{kit.toast("Select the codes to copy them.");}};
  view.body.querySelector("[data-save]").onclick=()=>kit.saveBlob(new Blob([text],{type:"text/plain"}),"Xeroyo-backup-codes.txt");
  view.body.querySelector("[data-done]").onclick=()=>view.close();
}
function form(html,run){
  view.body.innerHTML=`<form method="post">${html}<p class="error" role="alert"></p></form>`;
  const f=view.body.querySelector("form"),error=f.querySelector(".error");
  f.onsubmit=async e=>{
    e.preventDefault();const buttons=f.querySelectorAll("button"),pressed=e.submitter?.value;
    buttons.forEach(b=>b.disabled=true);error.textContent="";
    try{await run(f,pressed);}catch(e){error.textContent=e.message;}finally{buttons.forEach(b=>b.disabled=false);}
  };
  f.querySelector("input")?.focus();
}
export function twoStepScreen(profile,display){
  view||=kit.dialog({id:"twoStepDialog",title:"Two-step sign-in",icon:"lock"});
  view.el.onclose=()=>view.body.replaceChildren(); // Leaves no key or code behind in the page.
  if(!profile.state.twoStep)form(`<p class="help">After your password, Xeroyo also asks for a code from an app on your phone, such as Apple Passwords, Google Authenticator or 1Password. Someone who learns your password still can’t get in.</p>
    ${passwordField("twoStart")}<button class="btn btn-primary btn-block">Continue</button>`,async f=>{
    const current=f.current.value,{key,uri}=await profile.call("/two-step/start",{current});
    form(`<p class="help">Scan this with your authenticator app, or enter the key by hand.</p><div class="qr-box">${qrSVG(uri)}</div>
      <p class="secret-key"><code>${kit.escape(key.match(/.{1,4}/g).join(" "))}</code><button class="text-btn" type="button" data-key>Copy key</button></p>
      ${kit.ios?`<a class="btn btn-block" href="${kit.escape(uri)}">Open in Passwords</a>`:""}
      ${codeField("twoCode","Code from the app")}<button class="btn btn-primary btn-block">Turn on</button>`,async g=>{
      const out=await profile.call("/two-step/on",{current,code:g.code.value});
      profile.update(out);display();showCodes(out.codes,"Two-step sign-in is on. Your other devices were signed out.");
    });
    view.body.querySelector("[data-key]").onclick=async()=>{try{await navigator.clipboard.writeText(key);kit.toast("Key copied.");}catch{kit.toast("Select the key to copy it.");}};
  });
  else form(`<p class="help">Two-step sign-in is on. Enter your password and a code to change it.</p>${passwordField("twoNow")}${codeField("twoNowCode","Code from the app or a backup code")}
    <button class="btn btn-block" value="codes">Get new backup codes</button><button class="btn btn-danger btn-block" value="off">Turn off two-step sign-in</button>`,async(f,what)=>{
    const data={current:f.current.value,code:f.code.value};
    if(what==="off"){profile.update(await profile.call("/two-step/off",data));display();view.close();kit.toast("Two-step sign-in is off.");}
    else showCodes((await profile.call("/two-step/codes",data)).codes,"Your old backup codes no longer work.");
  });
  view.open();
}
