// Small arithmetic grammar. No code execution or network access. Decimal
// literals stay exact as ratios of BigInts until the final display step.
function format([n,d]){
  if(!d)return "Division by zero is undefined.";
  const sign=n*d<0n?"−":"";
  if(n<0n)n=-n;
  if(d<0n)d=-d;
  const whole=n/d;
  let rest=n%d,tail="";
  for(let i=0;rest&&i<16;i++){
    rest*=10n;
    tail+=rest/d;
    rest%=d;
  }
  if(rest){
    let a=n,b=d;
    while(b)[a,b]=[b,a%b];
    return sign+(n/a)+"/"+(d/a);
  }
  return sign+whole+(tail?"."+tail:"");
}
export function calculate(raw){
  if(typeof raw!=="string"||raw.length>220)return null;
  const source=raw.toLowerCase().trim()
    .replace(/^(?:what(?: is|['’]?s)|calculate|compute|solve|how much is|cu[aá]nto es|calcula)\s+/,"")
    .replace(/[\s?=]+$/,"").trim()
    .replace(/\b(?:plus|más)\b/g,"+").replace(/\b(?:minus|menos)\b/g,"-")
    .replace(/\b(?:times|por)\b|×/g,"*").replace(/\b(?:divided by|entre)\b|÷/g,"/").replace(/−/g,"-")
    .replace(/(\d)\s*[xX]\s*(?=\d)/g,"$1*")
    .replace(/%\s*(?:of|de)\s+/g,"%*");
  if(!/^[\d.\s+*/%()-]+$/.test(source)||!/[+*/%-]/.test(source)||!/[0-9]/.test(source))return null;
  // Avoid treating dates, ambiguous percentage changes or phone numbers as calculations.
  if(/^\d{1,4}[/-]\d{1,2}[/-]\d{1,4}$/.test(source)||/^\+?\d{1,4}-\d{2,4}-\d{3,5}$/.test(source)||/[+-]\s*\d+(?:\.\d+)?%/.test(source))return null;
  // A rating, an idiom, a plain percentage or a local phone number is conversation.
  if(/^(?:24\/7|50\/50|10\/10|9\/11|7\/11)$/.test(source)||/^[\d.\s]+%$/.test(source)||/(?:^|[^\d])\d{3}-\d{4}$/.test(source))return null;
  const parts=source.match(/\d+(?:\.\d+)?|\.\d+|[^\s]/g)||[];
  let pos=0,ops=0;
  function atom(){
    const t=parts[pos++];
    let v;
    if(t==="-"||t==="+"){
      const [a,b]=atom();return [t==="-"?-a:a,b];
    }
    if(t==="("){
      v=sum();if(parts[pos++]!==")")throw Error();
    }else{
      if(!t||!/^(?:\d+|\d*\.\d+)$/.test(t))throw Error();
      v=[BigInt(t.replace(".","")),10n**BigInt(t.split(".")[1]?.length||0)];
    }
    if(parts[pos]==="%"){pos++;ops++;v[1]*=100n;}
    return v;
  }
  function product(){
    let [a,b]=atom();
    while(parts[pos]==="*"||parts[pos]==="/"){
      const op=parts[pos++],[c,d]=atom();ops++;
      // A zero denominator marks an undefined value. Keep it and finish parsing.
      if(!d||!b){a=1n;b=0n;}
      else if(op==="*"){a*=c;b*=d;}else{a*=d;b*=c;}
    }
    return [a,b];
  }
  function sum(){
    let [a,b]=product();
    while(parts[pos]==="+"||parts[pos]==="-"){
      const op=parts[pos++],[c,d]=product();ops++;
      a=a*d+(op==="+"?b*c:-b*c);b*=d;
    }
    return [a,b];
  }
  try{
    const result=sum();
    if(pos!==parts.length||!ops)return null;
    return format(result);
  }catch{return null;}
}
