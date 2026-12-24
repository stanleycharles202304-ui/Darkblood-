// Asks three questions, checks them and saves the private settings outside the program folder.
// Run it once in the host's terminal: node setup.mjs
import {createInterface} from "node:readline";
import {randomBytes} from "node:crypto";
import {existsSync,readFileSync,mkdirSync,writeFileSync,renameSync,chmodSync} from "node:fs";
import {homedir,userInfo} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {gmail} from "./mail.mjs";
const [major,minor]=process.versions.node.split(".").map(Number);
if(major<22||major===22&&minor<13){console.error("This needs Node.js 24. This is "+process.version+". Choose version 24 in the host's settings, open a new terminal and try again.");process.exit(1);}
const folder=process.env.XEROYO_HOME||join(homedir(),"xeroyo-data"),file=join(folder,"settings.json");
// A second run must keep the key: without it every stored chat is unreadable.
const old=existsSync(file)?JSON.parse(readFileSync(file,"utf8")):{};
let hide=false;
const rl=createInterface({input:process.stdin,output:process.stdout,terminal:!!process.stdin.isTTY});
const write=rl._writeToOutput?.bind(rl);
if(write)rl._writeToOutput=text=>{if(!hide)write(text);};
const lines=rl[Symbol.asyncIterator]();
async function ask(question,secret=false){
  process.stdout.write(question);hide=secret;
  const {value,done}=await lines.next();hide=false;
  if(secret)process.stdout.write("\n");
  if(done){console.error("\nStopped. Nothing was saved.");process.exit(1);}
  return value.trim();
}
const account=userInfo().username.split("_")[0].toLowerCase();
const guess=old.PUBLIC_URL||"https://"+account+".alwaysdata.net";
let url;
for(;;){
  url=(await ask("\n1. The web address of this server. Press Enter for "+guess+"\n> ")||guess).replace(/\/+$/,"");
  if(!/^https?:\/\//i.test(url))url="https://"+url;
  if(/^https:\/\/[a-z0-9.-]+(:[0-9]+)?$/i.test(url))break;
  console.log("Type it like https://name.alwaysdata.net");
}
let user,password;
for(;;){
  user=await ask("\n2. The Gmail address that sends the codes"+(old.MAIL_USER?". Press Enter to keep "+old.MAIL_USER:"")+"\n> ")||old.MAIL_USER||"";
  const typed=await ask("\n3. Its 16-letter app password (not the normal password). You won't see it while you type or paste."+(old.MAIL_USER===user&&old.MAIL_APP_PASSWORD?" Press Enter to keep the old one.":"")+"\n> ",true);
  password=typed.replace(/\s/g,"")||(old.MAIL_USER===user?old.MAIL_APP_PASSWORD:"")||"";
  if(!/^[^\s@]+@[^\s@]+$/.test(user)||!password){console.log("Both are needed.");continue;}
  process.stdout.write("Checking with Gmail… ");
  try{await gmail(user,password).verify();console.log("it works.");break;}
  catch(e){console.log(e.code==="EAUTH"?"Gmail did not accept that address and app password. Try again.":"Gmail could not be reached ("+(e.code||"no answer")+"). Try again, or press Ctrl+C to stop.");}
}
mkdirSync(folder,{recursive:true,mode:0o700});chmodSync(folder,0o700);
writeFileSync(file+".new",JSON.stringify({PUBLIC_URL:url,XEROYO_KEY:old.XEROYO_KEY||randomBytes(32).toString("hex"),MAIL_USER:user,MAIL_APP_PASSWORD:password},null,1),{mode:0o600});
renameSync(file+".new",file);
rl.close();
console.log("\nSaved. In the host's site settings, choose Node.js and put this in Command:\n\n  node "+fileURLToPath(new URL("./start.mjs",import.meta.url))+"\n\nThen the server is at "+url+"\nKeep a private copy of "+file+": without its key the stored chats can't be read.");
process.exit(0);
