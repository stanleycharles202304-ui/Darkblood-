// Starts the server on a small host such as alwaysdata, with the settings that setup.mjs saved.
import {setFlagsFromString} from "node:v8";
import {readFileSync} from "node:fs";
import {homedir} from "node:os";
import {join} from "node:path";
const folder=process.env.XEROYO_HOME||join(homedir(),"xeroyo-data");
let saved;
try{saved=JSON.parse(readFileSync(join(folder,"settings.json"),"utf8"));}
catch{console.error("Run setup.mjs first.");process.exit(1);}
for(const name of ["PUBLIC_URL","XEROYO_KEY","MAIL_USER","MAIL_APP_PASSWORD"])process.env[name]||=saved[name];
process.env.XEROYO_DB||=join(folder,"xeroyo.db");
process.env.XEROYO_SMALL||="1"; // 256 MB of memory: one password check and one big upload at a time.
process.env.TRUST_EDGE||="1";   // The host's own proxy puts the visitor's address in X-Real-IP.
if(process.env.XEROYO_SMALL==="1")for(const flag of ["--max-old-space-size=80","--semi-space-growth-factor=1","--max-semi-space-size=2","--optimize-for-size"])setFlagsFromString(flag);
const {main}=await import("./server.mjs");
main(process.env.IP||"::");
