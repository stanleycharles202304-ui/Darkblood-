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
