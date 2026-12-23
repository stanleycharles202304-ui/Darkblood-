import nodemailer from "nodemailer";
import {fileURLToPath} from "node:url";
const icon=fileURLToPath(new URL("./brand.png",import.meta.url));
const illustration=fileURLToPath(new URL("./landscape.jpg",import.meta.url));
export function mailBody({kind,code,unsubscribe}){
  const title=kind==="reset"?"Reset your password":kind==="change"?"Confirm your new email":"Verify your email";
  const action=kind==="reset"?"reset your password":kind==="change"?"finish changing your email":"finish creating your account";
  const copy="Enter the eight digits below in Xeroyo to "+action+". This code expires in 10 minutes and works once.";
  const warning="Never share this code. If you didn’t request it, you can ignore this email.";
  return {
    subject:"Xeroyo · "+title,
    text:[title,copy,code,warning,unsubscribe?"Stop recovery emails: "+unsubscribe:""].join("\n\n"),
    html:'<!doctype html><html lang="en"><body style="margin:0;background:#eff1f7;font-family:Arial,sans-serif;color:#151a2b"><div style="padding:26px 10px"><div style="max-width:500px;background:#fff;margin:auto;border-radius:22px;overflow:hidden"><div style="background:#101220;padding:16px 25px;color:white;font-size:22px;font-weight:700"><img src="cid:logo" width="36" alt="" style="vertical-align:middle;margin-right:8px">Xeroyo</div><img src="cid:scene" width="500" style="display:block;width:100%;height:auto" alt="Twilight over an alpine lake"><div style="padding:28px"><h1 style="font-size:25px;margin:0 0 14px">'+title+'</h1><p style="line-height:1.6;color:#444961">'+copy+'</p><div style="font:bold 30px monospace;text-align:center;letter-spacing:4px;background:#f0f2ff;color:#333777;padding:20px 0;border-radius:14px">'+code+'</div><p style="line-height:1.6;color:#5a5f75;font-size:14px">'+warning+'</p>'+(unsubscribe?'<p style="border-top:1px solid #e6e8f0;padding-top:17px;font-size:13px"><a style="color:#3a49aa" href="'+unsubscribe+'">Unsubscribe from recovery emails</a></p>':'')+'</div></div></div></body></html>',
    attachments:[{filename:"xeroyo.png",path:icon,cid:"logo"},{filename:"lake.jpg",path:illustration,cid:"scene"}]
  };
}
export function gmail(user,password){
  if(!user||!password)return null;
  const smtp=nodemailer.createTransport({host:"smtp.gmail.com",port:465,secure:true,auth:{user,pass:password.replace(/\s/g,"")},connectionTimeout:9000,socketTimeout:15000,disableUrlAccess:true});
  const send=async msg=>smtp.sendMail({...mailBody(msg),from:{name:"Xeroyo",address:user},to:{address:msg.email,name:""},priority:"high"});
  send.verify=()=>smtp.verify();
  return send;
}
