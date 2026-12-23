import assert from "node:assert/strict";
import {publicURL} from "../app/research.js";
import {decodeChat} from "../app/streams.js";
import {MLCEngine,prebuiltAppConfig} from "../app/vendor/web-llm.js";
import reader from "../desktop/reader.js";
import {readFileSync} from "node:fs";
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const main=readFileSync(root+'app/app.js','utf8');
const ids=[...main.matchAll(/\{ id: "(.+?-MLC)",/g)].map(m=>m[1]);
assert.ok(ids.length>=8);
for(const target of ids){
  for(const variant of [target,target.replace("q4f16_1","q4f32_1")]){
    const record=prebuiltAppConfig.model_list.find(r=>r.model_id===variant);
    assert.ok(record,variant);assert.ok(record.model_lib.startsWith("https://"));assert.ok(record.model.startsWith("https://"));
  }
}
const engine=new MLCEngine({appConfig:{...prebuiltAppConfig,cacheBackend:"indexeddb"}});
assert.equal(typeof engine.chat.completions.create,"function");
await engine.unload();
console.log("WebLLM initialized. Confirmed "+ids.length+" model entries and both precision modes.");
assert.equal(publicURL("https://example.org/path#part"),"https://example.org/path");
for(const x of ["file:///local","https://user@example.com","https://localhost","http://example.com","https://127.0.0.1","https://[::1]/"]) {
  assert.equal(publicURL(x),"");assert.throws(()=>reader.pageURL(x));
}
assert.equal(publicURL("https://example.org/?session=123"),"");
for (const ip of ["127.0.0.1","10.0.0.1","192.168.1.1","169.254.169.254","::1"])assert.equal(reader.isPublic(ip),false);
assert.equal(reader.isPublic("1.1.1.1"),true);
console.log("Public URL policy and address filtering passed.");
async function decode(s,ollama){
  const bytes=new TextEncoder().encode(s);
  const stream=new ReadableStream({start(c){for(const b of bytes)c.enqueue(new Uint8Array([b]));c.close();}});
  let out="";for await(const piece of decodeChat(new Response(stream),ollama))out+=piece;
  return out;
}
assert.equal(await decode('data: {"choices":[{"delta":{"content":"café 🎵"}}]}\r\n\r\ndata: [DONE]'),"café 🎵");
assert.equal(await decode('{"message":{"content":"last line"}}',true),"last line");
await assert.rejects(()=>decode("data: {partial"));
console.log("One-byte streaming splits, final chunks and malformed response handling passed.");
for(const dir of ['ios-app','desktop']){
 const pkg=JSON.parse(readFileSync(root+dir+'/package.json'));
 const lock=JSON.parse(readFileSync(root+dir+'/package-lock.json'));
 assert.equal(pkg.version,'3.1.2');assert.equal(pkg.version,lock.version);assert.equal(lock.packages[''].version,pkg.version);
}
const html=readFileSync(root+'app/index.html','utf8');
const names=[...html.matchAll(/\sid="([^"]+)"/g)].map(m=>m[1]);assert.equal(new Set(names).size,names.length);
for(const id of main.matchAll(/\$\("([^"]+)"\)/g))assert.ok(names.includes(id[1]),id[1]);
console.log("Both package versions and "+names.length+" unique element IDs verified.");
