import assert from "node:assert/strict";
import {publicURL} from "../app/research.js";
import {streamLines} from "../app/streams.js";
import reader from "../desktop/reader.js";
import {readFileSync,readdirSync} from "node:fs";
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const main=readFileSync(root+'app/app.js','utf8');
assert.equal(publicURL("https://example.org/path#part"),"https://example.org/path");
for(const x of ["file:///local","https://user@example.com","https://localhost","http://example.com","https://127.0.0.1","https://[::1]/"]) {
  assert.equal(publicURL(x),"");assert.throws(()=>reader.pageURL(x));
}
assert.equal(publicURL("https://example.org/?session=123"),"");
for (const ip of ["127.0.0.1","10.0.0.1","192.168.1.1","169.254.169.254","::1"])assert.equal(reader.isPublic(ip),false);
assert.equal(reader.isPublic("1.1.1.1"),true);
console.log("Public URL policy and address filtering passed.");
async function lines(text){
  const bytes=new TextEncoder().encode(text),out=[];
  const stream=new ReadableStream({start(c){for(const b of bytes)c.enqueue(new Uint8Array([b]));c.close();}});
  for await(const line of streamLines(new Response(stream)))out.push(line);
  return out;
}
assert.deepEqual(await lines("data: café 🎵\r\n\r\ndata: last"),["data: café 🎵","data: last"]);
console.log("One-byte streaming splits and final lines passed.");
// Every module the app loads has to be available offline and in the packages.
const worker=readFileSync(root+'app/sw.js','utf8');
for(const file of readdirSync(root+'app').filter(f=>f.endsWith('.js')&&f!=='sw.js'))assert.ok(worker.includes('"'+file+'"'),file);
console.log("Offline file list is complete.");
// The Windows app serves only the file types it knows, so a new kind of picture would stay invisible there.
const served=readFileSync(root+'desktop/main.js','utf8').match(/const types=\{(.+?)\}/)[1];
for(const file of readdirSync(root+'app',{recursive:true,withFileTypes:true}).filter(f=>f.isFile()))assert.ok(served.includes('"'+file.name.slice(file.name.lastIndexOf('.'))+'"'),file.name);
console.log("The Windows app can serve every file.");
for(const dir of ['ios-app','desktop']){
 const pkg=JSON.parse(readFileSync(root+dir+'/package.json'));
 const lock=JSON.parse(readFileSync(root+dir+'/package-lock.json'));
 assert.equal(pkg.version,'3.2.0');assert.equal(pkg.version,lock.version);assert.equal(lock.packages[''].version,pkg.version);
}
const html=readFileSync(root+'app/index.html','utf8');
const names=[...html.matchAll(/\sid="([^"]+)"/g)].map(m=>m[1]);assert.equal(new Set(names).size,names.length);
for(const id of main.matchAll(/\$\("([^"]+)"\)/g))assert.ok(names.includes(id[1]),id[1]);
console.log("Both package versions and "+names.length+" unique element IDs verified.");
// Chess: the number of positions after a few moves is known exactly, so every rule is covered (castling, en passant, promotion, pins).
const {Position}=await import("../app/explore/chess.js");
const count=(p,d)=>{let n=0;for(const m of p.moves()){if(!p.play(m))continue;n+=d>1?count(p,d-1):1;p.undo();}return n;};
for(const [fen,depth,want] of [["rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",3,8902],["r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1",3,97862],["8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1",4,43238],["r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1",3,9467],["rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8",3,62379],["r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10",3,89890]])assert.equal(count(new Position(fen),depth),want,fen);
console.log("Chess rules give the known numbers of positions.");
// Official and well-known sites are read before shops and copies.
const {trust}=await import("../app/tools.js");
assert(trust("https://www.apple.com/iphone/","newest iphone")>0&&trust("https://nintendo.com/x","nintendo switch price")>0);
assert(trust("https://a.made-in-china.com/x","newest iphone")<0);assert.equal(trust("https://notapple.com.example.org/","newest iphone"),0);
