// Stored ZIP archives with app-defined paths and UTF-8 content. No scripts run.
function crc32(data){
  let crc=-1;
  for(const v of data){
    crc^=v;
    for(let k=0;k<8;k++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);
  }
  return (crc^-1)>>>0;
}
function bytes(...items){
  const b=new Uint8Array(2*items.length),view=new DataView(b.buffer);
  items.forEach((x,i)=>view.setUint16(i*2,x,true));
  return b;
}
function zip(files){
  const data=[],directory=[],text=new TextEncoder();
  let offset=0,total=0;
  for(const [name,value] of files){
    const n=text.encode(name),v=text.encode(value),crc=crc32(v);
    const h=[20,2048,0,0,33,crc,crc>>>16,v.length,v.length>>>16,v.length,v.length>>>16,n.length,0];
    const local=bytes(0x4b50,0x0403,...h),central=bytes(0x4b50,0x0201,20,...h,0,0,0,0,0,offset,offset>>>16);
    data.push(local,n,v);directory.push(central,n);
    offset+=local.length+n.length+v.length;
    total+=central.length+n.length;
  }
  return new Blob([...data,...directory,bytes(0x4b50,0x0605,0,0,files.size,files.size,total,total>>>16,offset,offset>>>16,0)],{type:"application/zip"});
}
const names=new Map(Object.entries({
  html:"index.html",htm:"index.html",css:"style.css",javascript:"script.js",js:"script.js",typescript:"main.ts",ts:"main.ts",
  jsx:"App.jsx",tsx:"App.tsx",java:"Main.java",kotlin:"Main.kt",swift:"main.swift",c:"main.c",cpp:"main.cpp","c++":"main.cpp",rust:"main.rs",
  python:"main.py",py:"main.py",ruby:"main.rb",go:"main.go",lua:"main.lua",sql:"query.sql",json:"data.json",xml:"data.xml",
  csharp:"Program.cs","c#":"Program.cs",php:"index.php",markdown:"notes.md",md:"notes.md"
}));
export function project(blocks,answer){
  if(!blocks.length||blocks.length>1000||answer.length>4000000)throw Error("Save each code block separately.");
  const files=new Map();
  for(const block of blocks){
    const base=names.get(block.lang.toLowerCase())||"snippet.txt";
    let file=base,index=1;
    while(files.has(file))file=base.replace(".", "-"+(++index)+".");
    files.set(file,block.code);
  }
  const notes=["Xeroyo project","",...files.keys(),"","Review files before running code. Verify dependencies, imports and file names first."];
  if(files.has("index.html"))notes.push("For a static website, open index.html in a browser after reviewing scripts. Check that links to style.css and script.js match the files in this folder.");
  else if(files.has("main.py"))notes.push("For a Python program, use an isolated Python 3 environment. Install any trusted dependencies from the guide, then run python main.py.");
  else if(files.has("main.swift"))notes.push("Use Xcode on a Mac for iOS targets. Choose a matching project template and add the Swift source. Select a simulator to build and test.");
  else if(files.has("script.js"))notes.push("Check whether the JavaScript targets a browser or Node.js. Use a test page for browser code or a local Node.js project for server code.");
  else notes.push("Add each source file to a project in the matching toolchain. Read the answer below for project-specific details.");
  notes.push("","Original response","",answer);
  files.set("README.txt",notes.join("\n"));
  return zip(files);
}
