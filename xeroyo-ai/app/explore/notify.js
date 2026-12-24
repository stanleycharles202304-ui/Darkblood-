// Notifications, honestly: what this device can do, and doing it.
// The iPhone/iPad app has a local notification plugin, so a reminder arrives even when the app is closed.
// Browsers and the Windows app can only show one while Xeroyo is running.
import {kit} from "../kit.js";
const plugin=()=>kit.native?window.Capacitor?.Plugins?.LocalNotifications:null;
export const background=()=>!!plugin();
export async function permission(){
  try{if(plugin())return (await plugin().checkPermissions()).display==="granted"?"granted":(await plugin().checkPermissions()).display==="denied"?"denied":"ask";}catch{return "none";}
  return "Notification" in window?({granted:"granted",denied:"denied"})[Notification.permission]||"ask":"none";
}
export async function allow(){
  try{
    if(plugin())return (await plugin().requestPermissions()).display==="granted";
    return "Notification" in window&&await Notification.requestPermission()==="granted";
  }catch{return false;}
}
export async function notify(title,body,tag){
  if(plugin()||!("Notification" in window)||Notification.permission!=="granted")return; // On iPhone the system shows the planned one.
  const options={body,tag,icon:"icons/icon-192.png"};
  try{const n=new Notification(title,options);n.onclick=()=>{window.focus();n.close();};return;}catch{}
  try{(await navigator.serviceWorker?.getRegistration())?.showNotification(title,options);}catch{}
}
// Hands the whole plan to iOS, which keeps at most 64. items: {title,body,at} or {title,body,on:{weekday?,hour,minute}}
let line=Promise.resolve();
export function plan(items){
  const p=plugin();if(!p)return;
  return line=line.then(async()=>{
    const old=(await p.getPending()).notifications;
    if(old.length)await p.cancel({notifications:old.map(n=>({id:n.id}))});
    if(items.length)await p.schedule({notifications:items.slice(0,60).map((n,i)=>({id:i+1,title:n.title,body:n.body,foreground:false,schedule:n.at?{at:new Date(n.at)}:{on:n.on}}))});
  }).catch(()=>{});
}
