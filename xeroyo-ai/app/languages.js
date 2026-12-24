// Languages: their own names, writing direction, speech regions, and telling which one a text is written in.
// Nothing here goes online.
const CODES="af am ar as az be bg bn bs ca ceb cs cy da de el en eo es et eu fa fi fil fr ga gl gu ha haw he hi hr ht hu hy id ig is it ja jv ka kk km kn ko ku ky la lb ln lo lt lv mg mi mk ml mn mr ms mt my ne nl no ny or pa pl ps pt qu rm ro ru rw sd si sk sl sm sn so sq sr st su sv sw ta te tg th tk tr tt ug uk ur uz vi wo xh yi yo zh zh-Hant zu".split(" ");
// Names that some systems don't know in the language itself.
const NAMES={ht:"Kreyòl ayisyen",haw:"ʻŌlelo Hawaiʻi",ceb:"Cebuano",ln:"Lingála",ny:"Chichewa",sm:"Gagana Sāmoa",st:"Sesotho",la:"Latina",eo:"Esperanto",mi:"Te Reo Māori",sn:"chiShona",rm:"Rumantsch",zh:"简体中文","zh-Hant":"繁體中文",no:"Norsk",wo:"Wolof",qu:"Runasimi",ku:"Kurdî",ug:"ئۇيغۇرچە",mg:"Malagasy",jv:"Basa Jawa",su:"Basa Sunda",xh:"isiXhosa",tt:"Татар",tk:"Türkmen dili",tg:"Тоҷикӣ",yi:"ייִדיש",ig:"Igbo",lb:"Lëtzebuergesch",rw:"Ikinyarwanda",sd:"سنڌي",fil:"Filipino"};
const RTL=/^(?:ar|fa|he|ps|sd|ug|ur|yi)\b/;
export const isRtl=code=>RTL.test(code);
export const base=code=>String(code||"").toLowerCase().split(/[-_]/)[0].replace(/^(?:nb|nn)$/,"no").replace(/^iw$/,"he").replace(/^in$/,"id").replace(/^tl$/,"fil");
const big=s=>s?s[0].toLocaleUpperCase()+s.slice(1):s;
const names=new Map();
function name(code,inCode){
  const key=code+">"+inCode;
  if(!names.has(key)){
    let out="";
    try{if(Intl.DisplayNames.supportedLocalesOf([inCode]).length)out=new Intl.DisplayNames([inCode],{type:"language"}).of(code)||"";}catch{}
    names.set(key,out===code?"":out);
  }
  return names.get(key);
}
// "Español". Falls back to the English name.
export const ownName=code=>NAMES[code]||big(name(code,code))||big(name(code,"en"))||code;
export const englishName=code=>code==="zh"?"Chinese (Simplified)":code==="zh-Hant"?"Chinese (Traditional)":big(name(code,"en"))||NAMES[code]||code;
export const languages=()=>CODES.map(code=>({code,own:ownName(code),english:englishName(code)})).sort((a,b)=>a.english.localeCompare(b.english,"en"));
export const known=code=>CODES.includes(code);
// The code from our list for something like "pt-BR", "zh-TW" or "nb-NO".
export function match(tag){
  const b=base(tag);
  if(b==="zh")return /hant|tw|hk|mo/i.test(tag)?"zh-Hant":"zh";
  return known(b)?b:"";
}
// Recognizers and voices want a region.
const REGION={en:"US",es:"ES",pt:"BR",zh:"CN","zh-Hant":"TW",ar:"SA",ja:"JP",ko:"KR",da:"DK",sv:"SE",no:"NO",cs:"CZ",el:"GR",he:"IL",hi:"IN",bn:"IN",ta:"IN",te:"IN",mr:"IN",gu:"IN",kn:"IN",ml:"IN",pa:"IN",ur:"PK",uk:"UA",vi:"VN",fa:"IR",ms:"MY",fil:"PH",sr:"RS",sl:"SI",et:"EE",sw:"KE",af:"ZA",zu:"ZA",xh:"ZA",ca:"ES",eu:"ES",gl:"ES",ka:"GE",hy:"AM",km:"KH",lo:"LA",my:"MM",ne:"NP",si:"LK",am:"ET",sq:"AL",bs:"BA",kk:"KZ",cy:"GB",ga:"IE",jv:"ID",su:"ID"};
export function regional(code,wishes=[]){
  if(/-[A-Z]{2}$/.test(code))return code;
  const own=wishes.find(w=>match(w)===code&&/-[A-Za-z]{2}$/.test(w));
  return own||(code==="no"?"nb":code.split("-")[0])+"-"+(REGION[code]||code.toUpperCase().slice(0,2));
}
// What Apple's and Google's recognizers offer. The list can't be read from the browser.
export const SPOKEN="en es pt fr de it nl pl tr ar hi zh zh-Hant ja ko ru uk vi th id ms fil sv da no fi cs sk hu ro hr sl sr bg el he ca eu gl lt lv et is af sw zu bn ta te mr gu kn ml pa ur fa ka hy az kk km lo my ne si am sq mk mn".split(" ");

// ---------------------------------------------------------------- which language is this?
// Small words that people can't write a sentence without.
const WORDS={
  en:"the and is are you to of a in that it for on with this what how do can my me i have was not be but your please want where when why who will would should they we he she from about make just",
  es:"el la los las de que y en un una es no por con para como cómo qué está estoy hola pero más muy mi tu su lo se me te puedes quiero hay tengo dónde cuándo gracias favor porque sobre soy eres del al necesito hacer esto",
  pt:"o a os as de que e em um uma é não por com para como está estou olá mas mais muito meu minha seu sua você eu isso tem ter quero posso onde quando obrigado porque sobre do da no na ao fazer preciso pra",
  fr:"le la les de des que et en un une est pas pour avec je tu il elle nous vous sur dans mais plus très mon ma mes ce cette c'est comment quoi où quand bonjour merci veux peux ai du au qui suis fais j'ai être",
  de:"der die das und ist ich du nicht ein eine einen zu mit auf für wie was wo wann warum kann kannst mir mein meine dein sie wir es im von den dem aber auch noch bitte danke hallo habe bin sind möchte wird über",
  it:"il lo la gli le di che e un una è non per con come cosa sono sei ciao ma più molto mio mia tuo questo questa ho hai puoi voglio dove quando perché grazie del della nel al si mi ti ci fare anche",
  nl:"de het een en is ik je jij niet van dat op te met voor wat hoe waar wanneer waarom kan kun mijn jouw maar ook nog zijn ben hebt heb hallo dank wil naar er we zij hij dit deze maken alsjeblieft over",
  pl:"i w nie na się z do jest to że jak co o ale mam masz czy dla mnie mi ty ja po jestem gdzie kiedy dlaczego proszę dziękuję cześć bardzo mój moja może chcę który od przez będzie tego jakie zrób",
  tr:"ve bir bu ne için çok ama ben sen o mi mı mu mü nasıl nerede zaman neden var yok değil evet hayır merhaba teşekkür istiyorum lütfen bana benim senin ile gibi daha kadar olarak şey yap misin mısın",
  sv:"och är det att en ett jag du inte på för med som av till hur vad var när varför kan min din men också har vill hej tack snälla om den vi ni från mig göra skulle",
  da:"og er det at en et jeg du ikke på for med som af til hvordan hvad hvor hvornår hvorfor kan min din men også har vil hej tak om den vi fra mig gøre skal gerne",
  no:"og er det at en et jeg du ikke på for med som av til hvordan hva hvor når hvorfor kan min din men også har vil hei takk om den vi fra meg gjøre skal",
  fi:"ja on ei se että mitä miten missä milloin miksi minä sinä mutta myös minun sinun hei kiitos voi voitko haluan tämä kun niin olen olet ole kanssa jos mikä hän ovat",
  cs:"a je to se na v že jak co ne ale mám máš pro mi já ty jsem jsi kde kdy proč prosím děkuji ahoj velmi můj moje může chci který od být jako s z ten",
  sk:"a je to sa na v že ako čo nie ale mám máš pre mi ja ty som si kde kedy prečo prosím ďakujem ahoj veľmi môj moja môže chcem ktorý od byť s z ten",
  hu:"a az és egy hogy nem van ez mi hol mikor miért én te de is meg kérlek köszönöm szia nagyon nekem lehet akarok szeretnék vagyok vagy ha már csak ki milyen",
  ro:"și este nu un o de la în cu pe ce cum unde când pentru că eu tu dar mai foarte meu mea vreau pot poți salut mulțumesc te rog am ai sunt să din care sau",
  hr:"i je da se na u ne što kako gdje kada zašto ali mi ja ti sam si za od s molim hvala bok vrlo moj moja može želim koji biti ovo to imam",
  id:"yang dan di ini itu untuk dengan tidak apa bagaimana dimana kapan mengapa saya kamu aku bisa dari ke ada tapi juga sudah akan tolong terima kasih halo mau buat adalah atau",
  vi:"là và của có không tôi bạn cho với này đó một những được trong như thế nào gì ở đâu khi tại sao nhưng cũng rất xin chào cảm ơn muốn làm hãy các",
  ca:"el la els les de que i en un una és no per amb com què està hola però més molt meu teva seu puc vull on quan gràcies perquè sobre sóc ets del al aquest",
  fil:"ang ng sa na ay mga ko mo ako ikaw hindi ano paano saan kailan bakit pero din rin salamat gusto ito para may wala po naman lang siya",
  sw:"na ya wa ni kwa la za hii hiyo nini vipi wapi lini kwanini mimi wewe lakini pia asante habari nataka tafadhali naweza katika kama sana yangu",
  ht:"mwen ou li nou yo se pa nan ak pou ki sa kijan kote poukisa men tou mèsi bonjou vle ka fè yon gen te map tanpri"
};
const SETS=Object.entries(WORDS).map(([code,list])=>[code,new Set(list.split(" "))]);
const MARKS=[["es",/[ñ¿¡]/],["pt",/[ãõ]/],["de",/ß/],["pl",/[łżźśćńęą]/],["tr",/[ğış]/],["sv",/[åä]/],["da",/[æø]/],["no",/[æø]/],["fi",/ää|yö/],["cs",/[řěů]/],["sk",/[ľĺŕô]/],["hu",/[őű]/],["ro",/[șțăşţ]/],["vi",/[ơưđạảấầẩậắằặẹẻẽếềểệịọỏốồổộớờởợụủứừửựỳỵỷ]/],["fr",/[œêû]|\b[cdjlnqst]['’]\w/]];
const SCRIPTS=[
  ["ja",/[\p{Script=Hiragana}\p{Script=Katakana}]/gu],["ko",/\p{Script=Hangul}/gu],["zh",/\p{Script=Han}/gu],
  ["ru",/\p{Script=Cyrillic}/gu],["ar",/\p{Script=Arabic}/gu],["hi",/\p{Script=Devanagari}/gu],["he",/\p{Script=Hebrew}/gu],
  ["el",/\p{Script=Greek}/gu],["th",/\p{Script=Thai}/gu],["bn",/\p{Script=Bengali}/gu],["ta",/\p{Script=Tamil}/gu],["te",/\p{Script=Telugu}/gu],
  ["gu",/\p{Script=Gujarati}/gu],["kn",/\p{Script=Kannada}/gu],["ml",/\p{Script=Malayalam}/gu],["pa",/\p{Script=Gurmukhi}/gu],["si",/\p{Script=Sinhala}/gu],
  ["my",/\p{Script=Myanmar}/gu],["km",/\p{Script=Khmer}/gu],["lo",/\p{Script=Lao}/gu],["ka",/\p{Script=Georgian}/gu],["hy",/\p{Script=Armenian}/gu],["am",/\p{Script=Ethiopic}/gu]
];
function refine(code,text){
  if(code==="zh")return (text.match(/[們個這來時說對國為學會嗎還沒過點開關問題聽讓請謝]/g)||[]).length>(text.match(/[们个这来时说对国为学会吗还没过点开关问题听让请谢]/g)||[]).length?"zh-Hant":"zh";
  if(code==="ru")return /[їєґі]/i.test(text)&&!/ў/i.test(text)?"uk":/ў/i.test(text)?"be":/[ђћџјљњ]/i.test(text)?/[ќѓѕ]/i.test(text)?"mk":"sr":/[әғқңөұүһ]/i.test(text)?"kk":/ъ/i.test(text)&&!/[ыэё]/i.test(text)?"bg":"ru";
  if(code==="ar")return /[ٹڈڑےں]/.test(text)?"ur":/[ټځڅړښ]/.test(text)?"ps":/[پچژگ]|[یک]/.test(text)?"fa":"ar";
  if(code==="hi")return /ळ|आहे|मला|नाही/.test(text)?"mr":/छ।|हुन्छ|तपाई/.test(text)?"ne":"hi";
  return code;
}
// {code,sure}. sure is only true when there is enough text and one language clearly wins.
export function detect(input){
  const text=String(input||"").slice(0,4000).replace(/```[\s\S]*?(?:```|$)|`[^`]*`|https?:\/\/\S+|\S+@\S+/g," ").replace(/’/g,"'");
  const letters=(text.match(/\p{L}/gu)||[]).length;
  if(letters<2)return {code:"",sure:false};
  let best=["",0];
  const count=re=>(text.match(re)||[]).length;
  for(const [code,re] of SCRIPTS){let n=count(re);if(code==="ja"&&n)n+=count(/\p{Script=Han}/gu);if(n>best[1])best=[code,n];}
  if(best[1]/letters>.5)return {code:refine(best[0],text),sure:best[1]>=(/^(?:zh|ja|ko)/.test(best[0])?6:10)&&best[1]/letters>.7};
  const words=text.toLowerCase().match(/[\p{L}']+/gu)||[],low=text.toLowerCase();
  const score=SETS.map(([code,set])=>[code,words.filter(w=>set.has(w)).length+(MARKS.some(([c,re])=>c===code&&re.test(low))?1.5:0)]).sort((a,b)=>b[1]-a[1]);
  const [first,second]=score;
  if(first[1]<1)return {code:"",sure:false};
  return {code:first[0],sure:words.length>=4&&first[1]>=3&&first[1]/words.length>=.3&&first[1]>=second[1]*1.3+.5};
}
