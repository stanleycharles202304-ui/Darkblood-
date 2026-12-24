import {api,origin,serverURL,checkServer,openOnline,openOffline,resumeShared,people as sharedPeople} from "./sync.js";
import {ACCOUNT_ORIGIN} from "./connection.js";
import {openBackup,people as devicePeople} from "./profile.js";
import {askCode,twoStepScreen} from "./twostep.js";
import {kit} from "./kit.js";
const $=id=>document.getElementById(id);
export function accounts({get,set,openLogin,notify,hooks,identity,importChats}){
 let kind="",form={},localOnly=false;
 const cloud=()=>!!origin()&&!localOnly;
 const editData=()=>({name:$("nameEdit").value.trim(),email:$("emailEdit").value.trim(),current:$("verifyEdit").value,enabled:$("allowMail").checked});
 async function apply(row,password){
  const slow=setTimeout(()=>notify("Loading your chats…",8000),900);
  try{await set(await openOnline(origin(),row,password,hooks));}finally{clearTimeout(slow);}
 }
 // Everyone who uses Xeroyo on this device, each with a private profile and a password of their own.
 let turn=0;
 async function showPeople(open){
  const mine=++turn; // the screen can change while the names load
  const box=$("people");box.hidden=true;
  if(!open)return;
  const list=await (cloud()?sharedPeople(origin()):devicePeople()).catch(()=>[]);
  if(!list.length||mine!==turn)return;
  box.innerHTML=list.slice(0,12).map(p=>`<button type="button" class="person" aria-pressed="false" data-name="${kit.escape(p.name)}"><span class="initial">${kit.escape(p.name[0].toUpperCase())}</span><span>${kit.escape(p.name)}</span></button>`).join("");
  box.hidden=false;
 }
 $("people").onclick=e=>{
  const name=e.target.closest(".person")?.dataset.name;if(!name)return;
  $("username").value=name;$("password").value="";$("authError").textContent="";
  $("people").querySelectorAll(".person").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.name===name)));$("password").focus();
 };
 $("twoStep").onclick=()=>twoStepScreen(get(),display);
 function display(){
  const user=get();
  $("syncLabel").textContent=user.shared?user.status:"On this device";
  $("twoStep").hidden=!user.shared;$("twoStepState").textContent=user.state.twoStep?"On":"Off";
  $("identityEmail").textContent=user.shared?user.state.email:"Encrypted on this device";
  $("editIdentity").hidden=!user.shared;
  $("backupImport").hidden=false;
  $("keyStatus").hidden=$("sendBackup").hidden=$("recoverySetup").hidden=user.shared;
  $("recoverySetup").textContent=user.hasRecovery?"Replace recovery key":"Set up recovery key";
  $("keyStatus").textContent=user.hasRecovery?"Recovery key active. Keep it private.":"Save a recovery key before you forget your password.";
  if(!user.shared)$("identityEmail").textContent=user.state.email||"Encrypted on this device";
  $("deviceInfo").hidden=user.shared;
  $("resetFromAccount").hidden=!user.shared||!user.state.enabled;
  $("pwDetails").hidden=false;
  identity(user.state.name);
 }
 function fields(create,backup,old){
   const shared=cloud()&&!backup;
   $("userLabel").textContent=!create&&!backup?"Username or email":"Username";
   $("username").maxLength=!create&&!backup?254:24;
   $("username").placeholder=create?"Choose a username":!backup?"Username or email":"Your username";
   $("emailRow").hidden=!create;$("email").required=create;$("email").disabled=!create;
   $("authIntro").textContent=backup?"Use the original username and password.":shared?create?"Use one account across your devices.":"Open your chats on any connected device.":create?"This profile stays on this device. Connect a server to sync.":"Open a profile saved on this device.";
   $("forgot").hidden=create||!!backup;
   $("localWarning").textContent=shared?"Connected to "+new URL(origin()).host:"Coming from another device? Import a backup or connect the same account server.";
   $("connectionText").textContent=origin()?"Account server settings":"Connect account server";
   $("connection").hidden=!!ACCOUNT_ORIGIN||!!backup;
   $("switchServer").hidden=!!ACCOUNT_ORIGIN;
   $("oldAccount").hidden=!origin()||!!backup;
   $("oldAccount").textContent=localOnly?"Return to shared sign-in":"Open an older device profile";
   showPeople(!create&&!backup);
   $("restore").hidden=$("pasteBackup").hidden=!!backup||shared;
   if(!shared&&!backup){$("enterLabel").textContent=create?"Create device profile":"Open profile";$("authTitle").textContent=create?"Your device profile":"Welcome back";}
 }
 $("oldAccount").onclick=()=>{localOnly=!localOnly;openLogin(false);};
 document.querySelectorAll("[data-dismiss]").forEach(b=>b.onclick=()=>b.closest("dialog").close());
 $("connection").onclick=()=>{
  $("serverAddress").value=origin();$("serverError").textContent="";$("serverDialog").showModal();
 };
 $("serverForm").onsubmit=async e=>{
   e.preventDefault();
   $("connectBtn").disabled=true;
   try{
    const url=serverURL($("serverAddress").value);
    if(!url)throw Error("Enter a trusted HTTPS address without a path.");
    const row=await checkServer(url);
    if(row.mail===false)notify("Shared sign-in is available. Email delivery needs attention on the server.",7000);
    localStorage.setItem("xeroyo.server",url);localOnly=false;
    $("serverDialog").close();openLogin(false);
   }catch(err){$("serverError").textContent=err.message;}finally{$("connectBtn").disabled=false;}
 };
 $("clearServer").onclick=()=>{localStorage.removeItem("xeroyo.server");localOnly=false;$("serverDialog").close();openLogin(false);};
 function step(show){
  $("codeStep").hidden=!show;$("digits").required=show;
  $("resetFields").hidden=!show||kind!=="reset";
  $("resetPw").required=$("confirmReset").required=show&&kind==="reset";
  $("recoverEmail").readOnly=show||kind!=="reset";
  $("recoverAction").textContent=show?(kind==="reset"?"Reset password":"Verify email"):"Send code";
 }
 function popup(which,data={}){
   kind=which;form=data;
   $("recoverForm").reset();$("recoverEmail").value=data.email||"";
   $("recoveryTitle").textContent=which==="reset"?"Reset password":"Verify your email";
   $("recoverIntro").textContent=which==="reset"?"Enter the email linked to your Xeroyo account.":"Enter the code we sent to your inbox.";
   $("recoveryError").textContent=$("recoveryInfo").textContent="";
   step(which!=="reset");$("recovery").showModal();
 }
 $("recovery").onclose=()=>{$("recoverForm").reset();form={};};
 $("forgot").onclick=()=>{
   if(!cloud()){$("deviceReset").showModal();return;}
   popup("reset",{email:$("username").value.includes("@")?$("username").value:""});
 };
 $("resetFromAccount").onclick=()=>popup("reset",{email:get().state.email});
 async function sendCode(){
  const email=$("recoverEmail").value.trim();let result;
  if(kind==="reset")result=await api("/forgot",{email});
  else if(kind==="signup")await api("/start",{email,name:form.name});
  else await get().call("/change-email",form);
  step(true);$("digits").value="";$("digits").focus();
  $("recoverIntro").textContent=result?.message||"Check your email. A new code replaces the old one.";
  $("recoveryInfo").textContent="The code expires in 10 minutes.";
 }
 async function recover(resend){
  $("recoveryError").textContent="";$("recoverAction").disabled=$("resend").disabled=true;
  try{
    if(resend||$("codeStep").hidden)return await sendCode();
    const code=$("digits").value.trim();
    if(kind==="reset"){
      if($("resetPw").value!==$("confirmReset").value)throw Error("Passwords don’t match.");
      await api("/reset",{email:$("recoverEmail").value,code,password:$("resetPw").value});
      if(get()){location.reload();return;}
      openLogin(false);$("username").value=$("recoverEmail").value.trim();notify("New password saved. Sign in to continue.",5500);
    }else if(kind==="signup"){
      const user=await api("/signup",{...form,code});await apply(user,form.password);
    }else{
      await get().edit({...form,code});display();$("account").close();notify("Account updated.");
    }
    $("recovery").close();
  }catch(e){$("recoveryError").textContent=e.message;}
  finally{$("recoverAction").disabled=$("resend").disabled=false;}
 }
 $("digits").addEventListener("paste",e=>{
   const value=e.clipboardData?.getData("text")?.replace(/[\s-]/g,"");
   if(/^\d{8}$/.test(value||"")){e.preventDefault();$("digits").value=value;}
 });
 $("recoverForm").onsubmit=e=>{e.preventDefault();recover(false);};
 $("resend").onclick=()=>recover(true);
 $("profileForm").onsubmit=async e=>{
   e.preventDefault();$("accountError").textContent="";$("saveEdit").disabled=true;
   try{
     const value=editData();
     if(value.email.toLowerCase()!==get().state.email){
       await get().call("/change-email",value);popup("change",value);return;
     }
     await get().edit(value);display();$("account").close();notify("Profile updated.");
   }catch(err){$("accountError").textContent=err.message;}
   finally{$("saveEdit").disabled=false;}
 };
 $("account").addEventListener("close",()=>{$("profileForm").reset();$("editIdentity").open=false;});
 function keyPrompt(importing){
   $("keyForm").reset();$("backupWho").hidden=!importing;$("backupName").required=importing;
   $("keyTitle").textContent=importing?"Import a backup":"Set backup password";
   const d=$("keyDialog");d.returnValue="cancel";
   return new Promise(resolve=>{
     d.addEventListener("close",()=>{resolve(d.returnValue==="ok"?{password:$("backupPass").value,name:$("backupName").value}:null);$("keyForm").reset();},{once:true});
     $("keyForm").onsubmit=e=>{e.preventDefault();d.close("ok");};d.showModal();
   });
 }
 $("backupImport").onclick=()=>$("importData").click();
 $("importData").onchange=async e=>{
    const f=e.target.files[0];e.target.value="";if(!f)return;
    try{
      const key=await keyPrompt(true);if(!key)return;
      const decoded=await openBackup(f,key.name,key.password);
      if(await importChats(decoded.chats)){$("account").close();notify("Backup chats imported.");}
    }catch(err){$("accountError").textContent=err.message;}
 };
 return {display,fields,cloud,resume:saved=>resumeShared(saved,hooks),
   edit(){const s=get().state;$("nameEdit").value=s.name;$("emailEdit").value=s.email||"";$("allowMail").checked=!!s.enabled;},
   async exportKey(){return (await keyPrompt(false))?.password;},
   async login(name,email,password,create){
    if(create){
     if(password.trim().length<12)throw Error("Choose at least 12 characters.");
     await api("/start",{email,name});popup("signup",{email,name,password});
     return;
    }
    let row;
    const enter=async code=>{row=await api("/login",{login:name,password,...(code?{code}:{})});};
    try{await enter();}
    catch(e){
     if(e.offline){
      await set(await openOffline(origin(),name,password,hooks));
      notify("The account server can’t be reached. You can keep going: everything stays on this device and syncs later.",7000);return;
     }
     if(e.need!=="code")throw e;
     if(!await askCode(enter))throw Error("Sign-in was not finished. Enter the code from your authenticator app.");
    }
    await apply(row,password);
   }};
}
