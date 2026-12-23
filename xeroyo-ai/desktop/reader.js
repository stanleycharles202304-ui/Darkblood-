// Windows public page reader. Recheck every redirect, then use the checked
// address for the TLS connection. No session cookies or browser credentials.
const https = require("node:https");
const dns = require("node:dns").promises;
const {isIP}=require("node:net");
function isPublic(ip) {
  if(isIP(ip)!==4)return false;
  const [a,b,c]=ip.split(".").map(Number);
  if([0,10,127].includes(a)||a>=224)return false;
  if(a===100 && b>=64 && b<=127 || a===169 && b===254 || a===172 && b>=16 && b<=31)return false;
  if(a===192 && (b===168 || b===0 || (b===88 && c===99)))return false;
  if(a===198 && ([18,19].includes(b) || (b===51 && c===100)))return false;
  if(a===203 && b===0 && c===113)return false;
  return true;
}
function pageURL(value) {
  const u=new URL(value);
  if(u.protocol!=="https:"||u.port||u.username||u.password||!u.hostname.includes(".")||
    isIP(u.hostname)||u.hostname.includes(":")||/(^|\.)(localhost|local|home|internal|lan|test|invalid|onion)\.?$/i.test(u.hostname))
    throw Error("Use a public HTTPS URL.");
  return u;
}
async function readPage(link,signal,hops=0) {
  const url=pageURL(link);
  if(hops>3)throw Error("Too many redirects.");
  const results=await dns.lookup(url.hostname,{family:4,all:true});
  if(!results.length||!results.every(entry=>isPublic(entry.address)))throw Error("Public pages only.");
  signal.throwIfAborted();
  return new Promise((resolve,reject)=>{
    const req=https.get(url,{
      agent:false,signal,family:4,lookup(_h,opts,cb){
        const address=results[0].address;
        if (opts.all)cb(null,[{address,family:4}]);else cb(null,address,4);
      },
      headers:{Accept:"text/html,text/plain,application/json","Accept-Encoding":"identity","User-Agent":"Xeroyo/3.2 (public page reader)"}
    },res=>{
      const status=res.statusCode;
      const contentType=String(res.headers["content-type"]||"");
      res.on("error",reject);
      if([301,302,303,307,308].includes(status) && res.headers.location){
        try{resolve(readPage(new URL(res.headers.location,url),signal,hops+1));}
        catch(e){reject(e);}
        res.destroy();return;
      }
      if(status!==200 || !/^(text\/(plain|html|css|markdown)|application\/(json|xhtml\+xml))\b/i.test(contentType)){
        resolve({ok:false,status});res.destroy();return;
      }
      const chunks=[];let length=0;
      const finish=()=>resolve({ok:true,status,contentType,body:Buffer.concat(chunks).toString("utf8")});
      res.on("data",part=>{
        chunks.push(part.subarray(0,1500000-length));length+=part.length;
        if(length>=1500000){finish();res.destroy();}
      });
      res.on("end",finish);
    });
    req.on("error",reject);
  });
}
module.exports={readPage,isPublic,pageURL};
