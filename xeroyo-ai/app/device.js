import {resetDevice} from "./profile.js";
const $=id=>document.getElementById(id);
export function deviceTools({get,openLogin,save}){
 let pending,transfer;
 const setup=$("keySetup"),reset=$("deviceReset"),move=$("transfer");
 $("recoverySetup").onclick=()=>{
   pending=null;$("setupForm").reset();$("setupIssue").textContent="";
   $("keyReady").hidden=true;$("makeKey").hidden=false;
   $("keyInstructions").textContent=get().hasRecovery?"A new key will replace your old key after you confirm.":"A recovery key lets you reset a forgotten password on this device without email.";
   setup.showModal();
 };
 setup.onclose=()=>{pending=null;$("setupForm").reset();$("keyValue").value="";};
 $("setupForm").onsubmit=async e=>{
   e.preventDefault();if($("makeKey").disabled)return;
   $("makeKey").disabled=true;$("setupIssue").textContent="";
   try{
     const record=await get().prepareRecovery($("keyAuth").value);
     if(!setup.open)return;
     pending=record;$("keyAuth").value="";$("keyValue").value=record.value;
     $("makeKey").hidden=true;$("keyReady").hidden=false;
   }catch(err){$("setupIssue").textContent=err.message;}
   finally{$("makeKey").disabled=false;}
 };
 $("copyKey").onclick=async()=>{
   try{await navigator.clipboard.writeText($("keyValue").value);$("setupIssue").textContent="Copied. Store this in a password manager.";}
   catch{$("keyValue").select();$("setupIssue").textContent="Select and copy the key above.";}
 };
 $("acceptKey").onclick=async()=>{
   if(!pending)return;
   $("acceptKey").disabled=true;
   try{await pending.confirm();setup.close();$("recoverySetup").textContent="Replace recovery key";$("keyStatus").textContent="Recovery is on. Keep the key private.";}
   catch(e){$("setupIssue").textContent=e.message;}
   finally{$("acceptKey").disabled=false;}
 };
 $("deviceForm").onsubmit=async e=>{
   e.preventDefault();
   if($("deviceNew").value!==$("deviceRepeat").value){$("deviceError").textContent="Passwords don’t match.";return;}
   $("deviceGo").disabled=true;
   try{
     const name=await resetDevice($("deviceKey").value,$("deviceNew").value);
     reset.close();openLogin(false);$("username").value=name;
     $("localWarning").textContent="Password updated. Sign in and create another recovery key.";
   }catch(e){$("deviceError").textContent=e.message;}
   finally{$("deviceGo").disabled=false;}
 };
 reset.onclose=()=>{$("deviceForm").reset();$("deviceError").textContent="";};
 $("fromFile").onclick=()=>{reset.close();$("backupFile").click();};
 $("switchServer").onclick=()=>{reset.close();$("connection").click();};
 function ready(blob,name){
   transfer={blob,name};$("transferIssue").textContent="";$("copyBackup").hidden=blob.size>1024*1024;move.showModal();
 }
 move.onclose=()=>{transfer=null;$("backupText").value="";$("backupText").hidden=true;};
 $("saveTransfer").onclick=async()=>{
   try{await save(transfer.blob,transfer.name);}catch{$("transferIssue").textContent="File sharing was unavailable. Try copying the encrypted text for a small backup.";}
 };
 $("copyBackup").onclick=async()=>{
   const data=new Uint8Array(await transfer.blob.arrayBuffer());
   if(!move.open)return;
   let binary="";
   for(let n=0;n<data.length;n+=8192)binary+=String.fromCharCode(...data.subarray(n,n+8192));
   const serialized="XRYBACKUP1."+btoa(binary);
   try{await navigator.clipboard.writeText(serialized);$("transferIssue").textContent="Encrypted text copied. On the other device, choose Paste backup.";}
   catch{$("backupText").hidden=false;$("backupText").value=serialized;$("backupText").select();$("transferIssue").textContent="Copy this encrypted text and choose Paste backup on the other device.";}
 };
 return {ready,async paste(restore){
   const dlg=$("pasteDialog");$("pasteValue").value="";$("pasteIssue").textContent="";dlg.showModal();
   $("pasteForm").onsubmit=async e=>{
     e.preventDefault();
     try{
       const input=$("pasteValue").value.replace(/\s/g,"");
       if(!input.startsWith("XRYBACKUP1.")||input.length>1450000)throw Error();
       const data=Uint8Array.from(atob(input.slice(11)),c=>c.charCodeAt(0));
       await restore(new Blob([data]));dlg.close();
     }catch{$("pasteIssue").textContent="Paste the full encrypted text from Account → Transfer to another device.";}
   };
   dlg.onclose=()=>{$("pasteValue").value="";};
 }};
}
