// A response can split UTF-8 characters across chunks or end without a newline.
export async function* streamLines(response) {
  if (!response.body) throw new Error("The provider sent an empty response.");
  const reader=response.body.getReader(), decoder=new TextDecoder();
  let rest="";
  try {
    for(;;) {
      const {value,done}=await reader.read();
      rest+=decoder.decode(value,{stream:!done});
      const lines=rest.split(/\r?\n/);
      rest=lines.pop();
      for(const line of lines) if(line.trim())yield line.trim();
      if(rest.length>2_000_000)throw new Error("Response exceeded the streaming limit.");
      if(done){if(rest.trim())yield rest.trim();return;}
    }
  } finally {await reader.cancel().catch(()=>{});}
}
export async function* decodeChat(response,ollama=false) {
  for await(const line of streamLines(response)) {
    if(!ollama && !line.startsWith("data:"))continue;
    const data=ollama?line:line.slice(5).trim();
    if(data==="[DONE]")return;
    if(!data)continue;
    let packet;
    try { packet=JSON.parse(data); } catch { throw new Error("The provider interrupted its response. Try again."); }
    if(packet.error)throw new Error("The provider stopped the response. Check your model and access in Settings.");
    const piece=ollama?packet.message?.content:packet.choices?.[0]?.delta?.content;
    if(typeof piece==="string")yield piece;
  }
}
