// No renderer-provided destination, headers, credentials or redirects.
const {net}=require("electron");
async function webSearch(q,signal){
  if(typeof q!=="string" || q.length>220 || !q.trim() || /[\u0000-\u001f@]|:\/\//.test(q))return [];
  const url="https://freeserp.ai/api.php?index=web&size=30&q="+encodeURIComponent(q);
  const r=await net.fetch(url,{method:"GET",redirect:"error",credentials:"omit",signal,headers:{Accept:"application/json"}});
  if(!r.ok || !(r.headers.get("content-type")||"").includes("application/json"))return [];
  const reader=r.body.getReader(),decoder=new TextDecoder();
  let body="",n=0;
  try {
    while(true){
      const {done,value}=await reader.read();if(done)break;
      n+=value.length;if(n>500000)return [];
      body+=decoder.decode(value,{stream:true});
    }
    const data=JSON.parse(body+decoder.decode());
    return Array.isArray(data.results)?data.results.slice(0,30).map(row=>({
      title:String(row.title||"").slice(0,200),url:String(row.url||"").slice(0,1500),
      snippet:String(row.snippet||"").slice(0,1200),published_at:String(row.published_at||"").slice(0,10)
    })):[];
  } finally {await reader.cancel().catch(()=>{});}
}
module.exports={webSearch};
