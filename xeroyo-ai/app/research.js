// Read only public HTTPS links. No embedded credentials, private-network
// addresses or session tokens in the query. Automatic lookup is limited to public questions.
export function publicURL(value) {
  try {
    const u = new URL(value);
    const h = u.hostname.toLowerCase().replace(/\.$/,"");
    if (u.protocol !== "https:" || u.username || u.password || u.port || !h.includes(".")
      || /(^|\.)(localhost|local|localdomain|internal|intranet|corp|private|test|home|onion|lan|invalid|arpa|nip\.io|sslip\.io|localtest\.me)$|^(intranet|internal|corp|vpn|router|printer|nas)\./.test(h)
      || !/^[a-z0-9.-]+$/.test(h) || /^\d+(\.\d+){3}$/.test(h)
      || [...u.searchParams.keys()].some(k=>/pass(word)?|auth|token|secret|signature|api[_-]?key|session|^sig$|^code$/i.test(k))) return "";
    u.hash = ""; return u.href;
  } catch { return ""; }
}
export async function boundedText(r,max=750000) {
  if(!r.ok) throw new Error("HTTP "+r.status);
  if(!r.body) throw new Error("The page was empty.");
  const reader = r.body.getReader(), decoder = new TextDecoder();
  let result = "", used=0;
  try {
    while(used<max) {
      const {value,done}=await reader.read();
      if(done) break;
      result+=decoder.decode(value.subarray(0,max-used),{stream:true});
      used+=value.length;
    }
    return result+decoder.decode();
  } finally { await reader.cancel().catch(()=>{}); }
}
async function load(url,signal,json=false,ms=8000) {
  const stop=new AbortController(), abort=()=>stop.abort();
  if(signal.aborted) abort();
  signal.addEventListener("abort",abort,{once:true});
  const timer=setTimeout(abort,ms);
  try {
    const r=await fetch(url,{credentials:"omit",redirect:"error",referrerPolicy:"no-referrer",signal:stop.signal,
      headers:{Accept:json?"application/json":"text/plain"}});
    const text=await boundedText(r);
    return json?JSON.parse(text):text;
  } finally {clearTimeout(timer); signal.removeEventListener("abort",abort);}
}
// Routing compares lower-case text without accents or typographic apostrophes.
const plain=text=>text.normalize("NFD").replace(/\p{M}/gu,"").replace(/[‘’]/g,"'").toLowerCase();
const noLinks=text=>text.replace(/\bhttps?:\/\/\S+/gi," ");

// Coding. Words with everyday meanings (code, script, function, swift, rust, react,
// python, program) only count next to something technical.
const codeTerms=/\b(?:javascript|typescript|js|jsx|tsx|npm|html5?|css|svg|json|lua|luau|php|sql|mysql|kotlin|golang|gdscript|powershell|dockerfile|makefile|node\.?js|django|flask|fastapi|tailwind|pygame|flutter|jquery|next\.?js|swiftui|regex|api|coding|coder|programming|programar|programacion|codigo|compiler|debug(?:ging)?|refactor|stack trace|unit tests?|algorithm|recursion|for loops?|while loops?|async|flexbox|div|webhook|backend|front-?end|github|git(?! (?:gud|out|er)\b)|syntax error|runtime error|null pointer|segfault|roblox studio|datastore|unity script|unreal blueprint|binary search|linked list|source code)\b|(?:^|[^\w])c(?:\+\+|#)(?:$|[^\w+#])/;
const language="(?:python|java|rust|swift|react|ruby|go|scala|dart|bash|unity|godot|unreal|c|r)";
const codeContext=new RegExp("\\b(?:in|with|using|en|to|learn) "+language+"(?:$|[?.!,]| (?:to|that|for|which|and|please|para|que))"
  +"|\\b"+language+" (?:code|script|program|function|class|method|app|game|bot|project|tutorial|error|library|package|module|component|hooks?|native|docs|documentation|syntax|list|loop|dictionary|server|version|snippet|plugin)\\b");
const isPython=t=>/\bpython\b/.test(t)&&!/\b(?:snakes?|eats?|bites?|ball python|reptile|pet|venom\w*|monty|zoo)\b|\b(?:a|big|giant) python$|\ba python (?:dangerous|poisonous)\b/.test(t);
const isJava=t=>/\bjava\b/.test(t)&&!/\b(?:coffee|island|indonesia|sea)\b/.test(t);
const isCode=t=>/\bcode\b/.test(t.replace(/\b(?:zip|dress|promo|promotional|area|morse|postal|post|discount|coupon|gift|qr|bar|door|gate|building|fire|tax|penal|criminal|legal|country|cheat|redeem|activation|secret|vinci|moral|honou?r|dialing|friend|creator|genetic|cooking) code\b|\bcode (?:of (?:conduct|ethics|honou?r|hammurabi|law)|words?|names?)\b/g," "));
const isScript=t=>/\bscript(?:s|ing)?\b/.test(t)&&!/\b(?:movie|film|video|youtube|tiktok|podcast|play|skit|scene|speech|sales|phone|commercial|ad|wedding|theat(?:er|re)|drama|sitcom|episode|radio|presentation|narrat\w+|handwriting|cursive|prescription|actors?|funny|comedy)\b/.test(t);
const functionTerms=/\b(?:write|create|make|call|define|refactor|fix|test|my|this|return) (?:me )?(?:an? |the )?(?:\w+ )?function(?:s|\(| (?:that|to|which|called|named|for|in)\b|[?.!]|$)/;
const programTerms=/\b(?:write|make|create|build|code|fix|debug|run|error in|my|escribe|haz|hazme|crea) (?:me |us )?(?:an? |the |my |this |un )?(?:(?!workout|training|exercise|fitness|tv|study|diet|school|reading|loyalty|rehab|gym|running|summer|radio|degree)[\w+#]+ )?(?:program|programa)\b(?! (?:for|to) (?:my )?(?:abs|legs|gym|weight|lose|gain))/;
const building="(?:build|built|create|make|making|implement|develop|design|redesign|code|program|generate|write|hazme|haz|hacer|crea|creame|crear|construye|programa|disena)";
// A creative or picture request about a game or site is not itself a build request.
const otherWork="(?:up|money|sure|stor(?:y|ies)(?! (?:game|app|mode|site))|poems?|essay|songs?|rap|lyrics|letter|e-?mail|paragraph|speech|jokes?|captions?|bio|tweet|post|blog post|article|recipe|list of|ideas?|names?|plans?|summary|review|report|description|slogan|(?:logo|image|picture|photo|poster|drawing|painting|illustration|thumbnail|wallpaper|icon|banner|artwork)s?(?! (?:gallery|galleries|editor|viewer|generator|uploader|sharing|maker|slider|app|site|website|game)))";
const deliverable="(?:apps?|aplicacion|site|sitio|web ?sites?|webiste|wesbite|web ?pages?|(?:landing|login|log in|sign ?up|home|checkout|profile|product|contact|html|admin) ?page|pagina(?: web)?|portfolio|storefront|games?|juego|jueguito|(?:discord|telegram|chat|trading|twitch|whatsapp|music|moderation) ?bot|chatbot|bot|widget|extension|dashboard|plugin|server|mod|addon|clone|calculator|timer|stopwatch|clock|to-?do(?: list)?|tetris|pong|pac-?man|flappy ?bird|snake game|tic[ -]?tac[ -]?toe|minesweeper|space invaders|platformer|tycoon|obby|leaderboard|gui|nav ?bar|(?:login|contact|sign ?up|html|web) form|button|slider|carousel|database|schema|cli|component|rpg|tracker|converter|scraper|(?:password|name|random|number|qr code|quote|meme) generator|(?:music|video|audio) player)";
const buildRequest=new RegExp("\\b"+building+"\\b(?:(?!\\b"+otherWork+"\\b)[^\\n]){0,65}?\\b"+deliverable+"\\b(?! (?:plan|night|day|consoles?|ideas?|names?|show|of thrones|bet|noise|sound|pin|badge|shirt))");
// "I want a flappy bird game", but not "I want a good game" or "I need a game for my Xbox".
const start=String.raw`(?:^|[,.!] ?|\b(?:yo|hey|bro|ok|so|please|and|but) )(?:i |we |id |i'd )?(?:want|need|like|gimme|give me|quiero|necesito) (?:you to (?:make|build) |u to make )?(?:me )?(?:an? |una? )`;
const wantGame=new RegExp(start+String.raw`(?:(?!(?:good|new|fun|board|card|video|party|cool|multiplayer|free|steam|pc|xbox|mobile|nice|great|better|ps\d|nintendo|switch|drinking|family)\b)[\w-]+ ){1,3}game\b(?! (?:for|on) (?:my )?(?:xbox|ps\d|switch|pc|birthday|party|phone)|(?: to| i can)? (?:play|buy|watch))`
  +"|"+start+String.raw`(?:(?!fitness|gps|kitchen|egg|graphing|scientific|physical|dog|cat|pet)[\w-]+ ){0,3}(?:calculator|tracker|timer|stopwatch|to-?do list|dashboard|quiz app)\b(?! (?:for (?:my )?(?:school|class|exam|kitchen|wrist|dog|cat|car|test)|to buy|i can buy|from)\b)`);
const wantRequest=/\b(?:want|need|gimme|give me|quiero|necesito) (?:you to make |u to make )?(?:me )?(?:an? |una? |the )?(?:\w+ ){0,2}(?:web ?site|web ?page|pagina web|landing page|app|bot|plugin|chrome extension)\b(?! (?:ideas?|names?|store|recommendations?)\b)(?! (?:to|where i can|that lets me|for) (?:buy|buying|watch|watching|find|finding|download|learn|learning|read|reading|shop|shopping|dating))/;
const pageRequest=/\b(?:create|build|make|design|code) (?:me )?an? (?:\w+ )?page (?:that|with|where|which|showing|to)\b/;
const repair=/\b(?:add|put|publish|deploy|host|upload)\b[^\n]{1,40} (?:to|in|on|for) (?:my|the|an?) (?:app|web ?site|site|web ?page|bot)\b|\b(?:publish|deploy|host) (?:my|an?|the) (?:app|web ?site|site|web ?page|bot|game)\b|\b(?:fix|debug|solve|repair|arregla|corrige)\b[^\n]{0,30}\b(?:bugs?|app|web ?site|site|web ?page|bot|plugin|game|query|layout|glitch|program)\b|\berrors? (?:in|with|on) (?:my|the|this) (?:\w+ )?(?:program|game|app|site|web ?site|bot|console|terminal)\b/;
// Unfenced source code or an error message pasted into the chat.
const pasted=/\b(?:const|var|local)\s+\w+\s*=|\blet\s+\w+\s*=[^\n]*;|\bdef\s+\w+\s*\(|\bfunction\s*\w*\s*\([^)]*\)\s*(?:\{|$)|#include\s*<|<\/?(?:div|html|head|body|script|style|span|button|form|img)\b[^>]*>|\bconsole\.log\(|\bprint(?:ln|f)?\(|=>\s*\{|\bimport\s+[\w{},* ]+\s+from\s+["']|game:GetService|\b[A-Z]\w*(?:Error|Exception)\b|^\s*[\x60]{3}/m;
export const isCoding = value=>{
  const text=noLinks(value),t=plain(text);
  return codeTerms.test(t)||codeContext.test(t)||isPython(t)||isJava(t)||isCode(t)||isScript(t)||functionTerms.test(t)
    ||programTerms.test(t)||buildRequest.test(t)||wantRequest.test(t)||wantGame.test(t)||pageRequest.test(t)||repair.test(t)||pasted.test(text);
};
// A reply such as "make it blue" or "the button doesn't work" after a coding turn.
const codeFollowUp=/^(?:(?:ok|okay|now|and|also|but|bro|yo|no|nope|please|pls|then|nah|so)[, ]+)*(?:(?:can|could|would) (?:you|u) )?(?:please )?(?:(?:it|its|it's|this|that|still|nothing|fix|add|change|remove|delete|put|move|replace|update|use|try again|continue|keep going|go on|finish|again|more|undo|rename|resize|center|include|agrega|cambia|quita|arregla|sigue|continua)\b|make (?:it|the|them|that|this|all|every\w*|sure)\b|(?:not|isn'?t|doesn'?t|didn'?t|won'?t|can'?t|no) (?:working|work|run|running|load|loading|funciona)\b|why(?:$|[?!. ]*$| (?:is|does|did|do|isn'?t|doesn'?t|won'?t|not|are|use)\b(?: (?:it|its|this|that|the|you|not|there|nothing)\b|[ ?]*$))|i (?:want|need|get|got|see|cant|can't) (?:it|the|an?|to|this|that|them|more|nothing|see|\d+)\b|(?:when|if|every time) (?:i|you) (?:press|click|run|tap|open|play|jump|move|type|hit|die)\b|(?:give|show|send) (?:me )?(?:the|all|full|everything)\b|(?:the|my) (?:\w+ ){1,4}(?:is|are|isn'?t|aren'?t|doesn'?t|don'?t|does|won'?t|wont|can'?t|not|keeps?|should|stops?|stopped|looks?)\b|(?:how|where) (?:do|can|should) i (?:run|use|open|test|save|put|paste|install|play|host|add|change|upload|start)\b|(?:it )?says?\b|explain (?:it|this|that|the)\b|(?:an? |the )?(?:same )?errors?\b|(?:can|could) (?:the|they|there|he|she|my|every|each)\b|no funciona\b|hazlo\b)/;
export const isCodingFollowUp = value=>value.length<=600&&!/^(?:(?:ok|okay|so|and|but) )*(?:that|this|it)(?:'?s| is| was)? (?:(?:so|really|very|pretty) )?(?:good|great|cool|nice|awesome|amazing|perfect|funny|all|fine)\b/.test(plain(value).trim())&&codeFollowUp.test(plain(value).trim());
const personal=/@|(?:\b(?:api.?key|pwd|social security|depression|hiv|therapy|secret|session|token|private|login|password|sign.in|log.in|address|pin|phone|my account|mi cuenta|contraseña|passcode|ssn|dob|birthday|bank|bearer|authorization|recovery|access key|invite|verification|credential|medical|diagnosis|homework|home address)\b)|(?:\d[ ().+-]*){7,}|[a-z\d_-]{30,}|\b(?:sk-|ghp_|pk_live_|AKIA)[\w-]+|\b(?:10|127|192\.168|172\.(?:1[6-9]|2\d|3[01]))(?:\.\d{1,3}){2,3}\b|\b\d{1,5} (?:[a-z]+ ){1,3}(?:street|st|avenue|ave|road|rd|lane|ln|drive|blvd|boulevard|court)\b/i;
// Things that must never be typed into a search engine: secrets with their value, contact details, numbers of
// a person, private addresses, and the health or private life of someone who is not in the public eye.
// The words alone are fine: "treatment of depression" is a topic, "Sarah's depression" is not.
const KEYWORD="(?:api[ _-]?keys?|pwd|passw(?:or)?ds?|passcode|passphrase|passwort|contrase(?:ñ|n)a|senha|mot de passe|wachtwoord|pin(?: code| number)?|cvv|token|secret(?: key)?|bearer|recovery (?:key|code)|access key|seed phrase|credentials?|log ?in|username|ssn|social security(?: number)?|dob|date of birth|licen[cs]e plate|passport(?: number)?|account number|locker|combination)";
const withValue=new RegExp("\\b"+KEYWORD+"\\b(?: (?:is|are|was|=|es|ist|est|code|number|combo))*[\\s:=\"'#]+(?=\\S*(?:\\d|[!$%^*_+=]))\\S{3,}|\\b(?:password|passwd|pwd|passcode|contraseña|senha|passwort|mot de passe)(?: (?:is|es|ist|est|é)|[:=]) *\\S+|\\bpwd \\S+","i");
const tokenLike=/\b(?:sk-|sk_live_|pk_live_|rk_live_|gh[pousr]_|github_pat_|glpat-|xox[abprs]-|AKIA|ASIA|AIza|eyJ)[\w-]{6,}|-----BEGIN|[a-z\d_-]{30,}/i;
const mixed=/(?:^|[\s"'=:])(?=[\w+/-]*\d)(?=[\w+/-]*[a-z])(?=[\w+/-]*[A-Z])[\w+/-]{16,}/;
const contact=/\S@\S|(?:\d[ ().+-]*){7,}|\b(?:10|127|192\.168|169\.254|172\.(?:1[6-9]|2\d|3[01]))(?:\.\d{1,3}){2,3}\b/;
const street=/\b\d{1,5}[a-z]? (?!(?:best|top|most|great|famous|new|good|longest|worst|easy|ways?|things?|days?|years?|miles?|people|percent)\b)(?:[a-z.'-]+ ){1,3}(?:street|st|avenue|ave|road|rd|lane|ln|drive|dr|blvd|boulevard|court|ct|terrace|parkway|pkwy|circle|cir|trail|straße|strasse|straat)\b(?! (?:bikes?|trips?|tests?|races?|cases?))|\b(?:calle|avenida|rua|rue|via) (?:[a-záéíóúñç.'-]+ ){1,4}(?:n[ºo.] ?)?\d{1,5}\b|\b(?:apt|apartment|unit|suite) ?#?\d+[a-z]?\b/i;
const HEALTH="(?:depress\\w*|anxiety|cancer|tumou?r|hiv|aids|stds?|herpes|pregnan\\w*|abortion|miscarriage|diagnos\\w*|therap\\w*|medication|medical|illness|disease|disorder|overdos\\w*|rehab|addict\\w*|surgery|bipolar|autis\\w*|adhd|test(?:ed)? positive|suicid\\w*|self[ -]harm\\w*|divorce|affair|sexuality)";
const PRIVATE="(?:"+HEALTH+"|(?:home |email |street )?address|phone(?: number)?|salary|locker|password|birthday|bank|criminal record|grades?)";
const EPONYM=/^(?:Parkinson|Alzheimer|Crohn|Hodgkin|Down|Huntington|Graves|Hashimoto|Tourette|Asperger|Bell|Women|Men|Children|World|Today|What|Who|How|There|Here|Let|That)$/;
const CAUSES=/\b(?:caus\w*|help\w*|treat\w*|cure\w*|work\w*|affect\w*|mak(?:e|es|ing)|increas\w*|reduc\w*|rais\w*|lower\w*|prevent\w*|trigger\w*|fda|approved|research|vaccine)\b/i;
const privateNext=new RegExp("^(?:[\\w'’-]+ ){0,5}"+PRIVATE+"\\b","i"),privateOwn=new RegExp("^(?:[\\w-]+ ){0,2}"+PRIVATE+"\\b","i");
// First names that stand next to someone's health or private details. A full name is taken as a public person.
export function privateNames(text){
  const list=String(text||"").split(/\s+/),out=[];
  const big=w=>/^\p{Lu}\p{Ll}/u.test(w||"");
  list.forEach((word,i)=>{
    const m=/^(\p{Lu}\p{Ll}{2,})(['’]s)?[,.?!]*$/u.exec(word);
    if(!m||EPONYM.test(m[1])||big(list[i+1])||i>1&&big(list[i-1]))return;
    const rest=list.slice(i+1).join(" "),before=(list[i-1]||"").toLowerCase();
    if(m[2]?privateOwn.test(rest):!CAUSES.test(text)&&(i?/^(?:is|was|has|had|did|does|if|that|about|with|when|why|will|can|my|friend|brother|sister|son|daughter|for)$/.test(before):/^(?:is|was|has|had|got|tested)\b/.test(rest))&&privateNext.test(rest))out.push(m[1]);
  });
  return out;
}
export function isPersonal(value){
  const text=String(value||""),noYears=text.replace(/\b(?:1[89]|20)\d\d\b/g," year ");
  return withValue.test(text)||tokenLike.test(text)||mixed.test(text)||contact.test(noYears)||street.test(text)||privateNames(text).length>0
    ||new RegExp("\\b(?:my|mine|our|mi|mis|mon|ma|meu|minha|mein|meine)\\b(?: \\w+){0,3} "+PRIVATE+"\\b","i").test(text);
}
const promptOnly=/\b(?:rewrite|reword|write me|translate|write a|compose|draft|my name|i am|i'm|my school|my friend|my family|my dad|my mom|i live|mi casa|my code|i feel|i have|i had|i got|me llamo|traduce|do not search|don't (?:browse|search)|no web|without the web|offline only)\b/i;
// Live lookup is for answers that change over time or a search the person asked for.
// Small talk, general knowledge, advice and creative work go straight to the model.
const opener=/^(?:(?:hey|hi|hello|yo|ok|okay|so|um|uh|bro|bruh|dude|man|please|pls|plz|xeroyo|now|and|but|also|hola|oye|por favor)\b[\s,!.]*|(?:can|could|would|will) (?:you|u) (?:(?:please|pls|just|quickly) )*|puedes |(?:do|did) (?:you|u) (?:know|hear)(?: about)? |(?:tell|show|give) (?:me|us) (?:about )?|let me know |(?:i )?(?:want|wanna|need|would like)(?: to)? (?:know|see|hear|check|find out)(?: about)? |dime |dame |check )+/;
const askedSearch=/^(?:search|google|browse|research|verify|busca|buscar|buscame|investiga)\s+(?!(?:your|yourself|my|deep|paper|papers|question|questions|topics?|projects?|methods?|algorithms?|engines?|is|was|are)\b)\w|\b(?:search|look|google|busca|buscar) (?:on |in |en )?(?:the |el |la )?(?:web|internet|online|google)\b|^(?:look|search) (?:(?:it|this|that) )?up\b(?! to\b)|\bgoogle (?:it|this|that)\b|\blook (?:it|this|that) up\b|\bfact[ -]?check\b|\bfind (?:me )?(?:some )?(?:sources|information|info|articles)\b|\b(?:with|cite|list) (?:your )?sources\b/;
const docs=/\bofficial (?:docs|documentation|site|web ?site|page|link)\b|\b(?:docs|documentation) (?:for|of|on)\b|\b\w+ (?:docs|documentation)$|\b(?:latest|newest|current) (?:stable )?(?:version|release)\b/;
const newest=/\b(?:latest|newest|most recent|recent|ultim[oa]s?)\s+(?!(?:is|was|and|or|in|ones?|thing)\b)\w|\b(?:the|what|who|which|any|is|are|'s) current(?:ly)?\s+(?!(?:in|is|of|and|events?|flow\w*|through|density)\b)\w/;
const recent=/\b(?:right now|today'?s?|tonight'?s?|tomorrow|yesterday|last night|this (?:year|week|weekend|month|season)|these days|nowadays|hoy|ayer|anoche|manana|ahora mismo|esta (?:semana|noche)|este (?:ano|mes))\b/;
const factual=/^(?:what|whats|what's|which|who|whos|who's|where|when|whens|is|are|was|were|did|does|do|will|has|have|how many|how much|best|top|new|any|cheapest|que|quien|quienes|cual|cuales|donde|cuando|cuantos|cuantas)\b/;
const creative=/^(?:write|make|create|build|draw|paint|sketch|compose|invent|imagine|pretend|act|design|generate|plan|brainstorm|translate|roleplay|let'?s|add|change|fix|put|remove|update|use|set|rewrite|continue|escribe|haz|hazme|crea|inventa|traduce|imagina|dibuja)\b/;
const conceptual=/^(?:explain|define|describe|how (?:do|does|did|can|could|should|to|would)\b|(?:what|whats|what's)(?: is| are| does| do| was)? (?:an?\b|weather\b|news\b|the (?:meaning|definition|difference|point|purpose)\b)|(?:what|whats|what's) (?:does|do) .*\bmean\b|difference between|que es (?:un|una|el|la)\b|como\b)/;
const because=/^(?:why|what (?:causes|caused|makes)|por que)\b/;
const clock=/\b(?:time|day|date|month|year|hora|dia|fecha) (?:is|it|es)(?: it| today| now|'s)?(?: (?:today|now|right now|hoy))?$|\btoday'?s? (?:date|day)\b|\bthe (?:date|time|day)(?: (?:today|now|right now))?$|^(?:what|whats|what's) (?:is )?today$|^(?:what|how) about\b|^y (?:hoy|manana)\b/;
const money="(?:usd|eur|gbp|cad|aud|mxn|jpy|inr|btc|eth|dollars?|euros?|pesos?|pounds?|yen|yuan|rupees?|reais|dolar(?:es)?|bitcoins?|robux)";
const live=[
  // Weather
  /\b(?:weather|forecast|clima|pronostico)\b/,
  /\btemperat\w+ (?:in|outside|today|tomorrow|right now|en|hoy)\b|\b(?:will it|is it (?:gonna|going to)|va a|is it|will there be) (?:be |gonna |going to )?(?:rain|snow|storm|llover|nevar|hot|cold|sunny|raining|snowing)\b/,
  // News and trends
  /\bnews\b(?! (?:feed|anchor|article|reporter|channel|station)\b)|\b(?:headlines|noticias|trending|election results|breaking)\b/,
  /\b(?:happening|going on|pasando|happened) (?:in|at|with|en) (?!(?:you|u|me|this|that|here|the (?:story|picture|book|movie|end|past|civil|war))\b)(?:the news|ukraine|\w+)[\w ]*$/,
  // Prices, money and markets
  /\b(?:prices?|cost|precios?) (?:of|for|near|del?) \w|\b(?!the |a |good |half |full |that |this |low |high |what |is |final |total |sale |original |selling |unit |regular |fair )[\w]+ (?:stock |share |gas )?(?:prices?|precio)$|\b(?:gas|stock|share|crypto|gold) prices?\b|\bexchange rate\b|\btipo de cambio\b|\bnet worth\b|\bmarket cap\b|\bstock market (?:today|now|right now)\b/,
  /^(?!(?:chicken|beef|vegetable|fish|bone|in|out of|the|a|over|rolling|laughing) )[\w.]+ (?:stocks?|shares)$/,
  /\bhow much (?:is|are|for|(?=(?:does|do) .*\b(?:cost|worth|go for|sell for|charge)\b)(?:does|do)) (?!(?:too|enough|it|that|this|half|left|\d+|(?:an?|one|the) (?:dozen|lot|cup|pound|ounce|gallon|liter|litre|gram|kilo\w*|mile|pinch|teaspoon|tablespoon|ton|inch|foot|meter|serving|human|elephant|whale|average))\b)[\w ]+$|\bcuanto (?:cuesta|cuestan|vale|valen|esta)\b/,
  new RegExp("\\b"+money+"\\b(?: \\w+)? (?:to|in|into|a|en|per|vs)(?: (?:an?|the|un))? "+money+"\\b"),
  // Sport
  /\b(?:standings|league table|premier league|champions league|la liga|liga mx|nba|nfl|mlb|nhl|ufc|formula 1|f1|serie a|super bowl|world cup)\b.*\b(?:today|tonight|scores?|table|results?|standings|schedule|games?|fight|next|this year)\b|\bstandings\b|\b(?:premier league|la liga|bundesliga) table\b/,
  /\bscores? (?:of|for|from|in) the\b|\b(?!the |a |my |your |good |high |credit |sat |act |iq |test |exam |perfect |average |gpa |film |music )[\w]+ scores?$|^(?:what|whats|what's)(?: is)? the score\b/,
  /\bwho(?:'s| is|s)? (?:won|winning|gonna win|going to win) (?!(?:the )?(?:\w+ ){0,3}(?:war|battle)\b)\w|\bdid (?:the )?(?!i |we )(?:[\w]+ ){1,3}(?:win|lose|beat)\b(?! (?:the )?(?:\w+ ){0,3}(?:war|battle)\b)|\bquien (?:gano|va ganando)\b/,
  /\b(?:updates?|earthquakes?|games?|match(?:es)?|partidos?|fights?|outages?|traffic|events?) (?:de )?(?:today|tonight|right now|hoy)$/,
  // Releases, dates and opening hours
  /\brelease date\b|\bout yet\b|^(?:when|whens|is|are|what)\b.*\bcom(?:e|es|ing) out\b(?! as\b)|^cuando sale\b/,
  /^when(?:'s|s| is| are| does| do| will)\b.*\b(?:next|releas\w+|season (?:starts?|ends?|begins?)|launch\w*|this year|this month|super bowl|world cup|olympics|oscars|grammys|elections?|black friday|easter|ramadan)\b/,
  /^(?:what time (?:does|do|is)|a que hora)\b.*\b(?:open|close|closing|opening|start|on|abre|cierra)\b|^(?:is|are) [\w' ]+ open (?:today|now|right now|tomorrow|on)\b/,
  // Offices and records that change hands
  /\b(?:who(?:'s| is|s)?|quien es) (?:the |el |la )?(?:(?!first|second|last|third|former|greatest|best)[\w.]+ ){0,2}(?:president|presidente|presidenta|vice president|prime minister|ceo|pope|papa|mayor|governor|chancellor|head coach|richest)\b/,
  /\bstill alive\b/,
  /\b(?:flights?|hotels?|restaurants?|concerts?) (?:in|to|from|near) (?!(?:me|here|general|the past)\b)\w/,
  /\bcodes for (?!the\b)\w|\b(?:working|active|new|redeem|roblox|fruits|fortnite) codes\b/
];
const isLive=t=>live.some(re=>re.test(t))&&!/\b(?:good|bad|great|fake|nice|big|love|hate|this) (?:news|weather)\b/.test(t);
// Last year, this year and next year. Earlier years are general knowledge.
const thisYear=t=>(t.match(/\b20\d\d\b/g)||[]).some(y=>Math.abs(y-new Date().getFullYear())<2);
const oldYear=t=>/\b(?:1\d{3}|20[01]\d)\b/.test(t)&&!thisYear(t);
function needsSearch(text){
  const full=plain(text).replace(/\s+/g," ").replace(/[\s?!.]+$/,"").trim(),t=full.replace(opener,"");
  if(isCoding(text)){
    // Code is written by the model. Look online only for documentation or on request.
    if(creative.test(t)||buildRequest.test(t)||pageRequest.test(t))return /\b(?:search|look|browse) (?:the |on )?(?:web|online|internet)\b|\bofficial (?:docs|documentation)\b/.test(t);
    return askedSearch.test(t)||docs.test(t)||newest.test(t);
  }
  if(askedSearch.test(t))return true;
  // The date is already in the instructions. A message about the assistant or the person is conversation.
  if(creative.test(t)||clock.test(t)||/\b(?:you|u|your|ur|yours|yourself|youre|you're|eres|estas|tu|te|ti|debo|puedo|hago)\b/.test(t)
    ||/^(?:i|im|i'm|ive|i've|we|were|estoy|soy)\b|\b(?:should|can|do|did|could|would|will|am) (?:i|we)\b/.test(t))return false;
  if(docs.test(t))return true;
  if(newest.test(t)&&!/\bmean$/.test(t))return true;
  const now=recent.test(t);
  if(conceptual.test(t)||oldYear(t)&&!now)return false;
  if(because.test(t))return now&&!/\b(?:these days|nowadays)\b/.test(t);
  if(isLive(t))return true;
  if(/\b(?:i|im|i'm|we|us|me|yo|my)\b/.test(t))return false;
  return (now||thisYear(t))&&factual.test(t)||thisYear(t)&&t.split(" ").length<9
    ||/^how(?:'s| is| are) (?!(?:it|everyone|everybody|everything|life|things)\b)[\w ]+ doing\b/.test(t)&&now;
}
// Links as typed in a sentence, without the punctuation that follows them.
// A closing bracket stays only when the link itself opened one.
// Share links carry marks of who shared them. Without those it is an ordinary public address.
const MARKS=/^(?:si|pp|feature|fbclid|gclid|igsh|igshid|ref|ref_src|ref_url|mc_cid|mc_eid|_r|_t|spm|cmpid|smid|utm_.*)$/i;
export function cleanLink(link){
  try{
    const u=new URL(link),all=[...u.searchParams.keys()];
    for(const k of all)if(MARKS.test(k)||/(^|\.)youtube\.com$|^youtu\.be$/.test(u.hostname)&&!/^[vt]$/.test(k))u.searchParams.delete(k);
    return [...u.searchParams.keys()].length<all.length?u.href:link;
  }catch{return link;}
}
export function findLinks(text){
  return (text.match(/\bhttps?:\/\/[^\s<>"'\x60]+/gi)||[]).map(link=>{
    for(;;){
      const end=link.at(-1);
      if(/[.,;:!?\]*]/.test(end)||(end===")"&&link.split(")").length>link.split("(").length))link=link.slice(0,-1);
      else return link;
    }
  });
}
// Article titles such as /news/words-joined-by-hyphens are not access tokens.
const readable=url=>url.replace(/\/[a-z]{1,20}(?:-(?:[a-z]{1,20}|\d{1,4})){2,}(?=[/?.]|$)/gi,"/title");
export function planSearch(value,{files=false}={}){
  const text=value.trim();
  if(!text || files || text.length>450 || /[\n\r{}<>]|[\x60]|(?:^|\s)(?:file|ftp|data|app|blob):/i.test(text) || promptOnly.test(text.replace(/[‘’]/g,"'")))return null;
  const links=findLinks(text).map(cleanLink);
  if(links.length){
    // A site to imitate, or a private link beside a coding task, is not a page to read.
    const words=plain(noLinks(text)).trim().replace(opener,"");
    const coding=isCoding(text)&&!/\b(?:read|summarize|visit|open|search|docs|documentation)\b/.test(words);
    if(coding&&creative.test(words)&&!/^(?:fix|use|update)\b/.test(words))return null;
    if(personal.test(text.replace(/https?:\/\/\S+/gi,""))||isPersonal(text.replace(/https?:\/\/\S+/gi,"")))return null;
    for(const link of links){
      const url=publicURL(link);
      if(!url || personal.test(readable(decodeSafe(url))) || /\/(share|invite|reset|recover|oauth|account|verify|signin|login|auth|download|unsubscribe|private)\b/i.test(url) ||
         [...new URL(url).searchParams.keys()].some(k=>!/^q$|^page$|^lang$|^v$|^t$|^s$|^id$|^utm_/i.test(k))) return coding?null:{blocked:true};
    }
    return {query:links.join(" "),links:true};
  }
  if(personal.test(text)||isPersonal(text)||/[:/\\=;\[\]]|(\bmy\b|\bmine\b|\bme at\b|\bI live\b|\bmi\b)/i.test(text))return null;
  if(!needsSearch(text))return null;
  const query=text.replace(/^(?:please\s+)?(?:can you\s+|could you\s+)?(?:search(?: (?:the web|online|up))?(?: for)?|google|look up|browse|tell me about|what is|what are|who is|busca(?: en internet)?|qué es)\s+/i,"")
      .replace(/[^\p{L}\p{N}\p{M}\s'.,+#-]/gu," ").replace(/\s+/g," ").trim().slice(0,200);
  return query.length>=2&&!/^(?:(?:look|search|it|this|that|up|online|the web|for me|please)\s*)+$/i.test(query)?{query,links:false}:null;
}
function decodeSafe(s){try{return decodeURIComponent(s);}catch{return "private";}}
function clean(value){return String(value||"").replace(/<[^>]*>/g," ").replace(/&amp;/g,"&").replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/\s+/g," ").trim();}
function rows(items,kind,query=""){
  if(Array.isArray(items)&&/\b(latest|newest|current|today|news|recent|hoy|reciente|noticias)\b/i.test(query)){
    const now=Date.now();
    const score=(item,index)=>{
      const stamp=Date.parse(item?.published_at||"");
      if(!Number.isFinite(stamp)||stamp>now+86400000)return -index;
      const days=(now-stamp)/86400000;
      return (days<=30?8:days<=365?3:-8)-index;
    };
    items=items.map((item,i)=>({item,rank:score(item,i)})).sort((a,b)=>b.rank-a.rank).map(r=>r.item);
  }
  const seen=new Set();
  return (Array.isArray(items)?items:[]).flatMap(item=>{
    const url=publicURL(item?.url),title=clean(item?.title),desc=clean(item?.snippet);
    if(!url || url.length>1500 || seen.has(url) || (!title&&!desc))return [];
    seen.add(url);
    return [{url,title:title||new URL(url).hostname,kind,text:[title,clean(item.published_at).slice(0,10),desc].filter(Boolean).join(" · ").slice(0,1400)}];
  }).slice(0,6);
}
export function parseSearch(data,query=""){
  const src=data.slice(data.indexOf("{"),data.lastIndexOf("}")+1);
  const j=JSON.parse(src);
  return j.ok===false?[]:rows(j.results,"Web",query);
}
async function wikipedia(q,signal){
  const params=new URLSearchParams({action:"query",format:"json",formatversion:"2",origin:"*",generator:"search",
    gsrsearch:q,gsrlimit:"4",prop:"extracts|info",inprop:"url",exintro:"1",explaintext:"1",exchars:"1200"});
  const j=await load("https://en.wikipedia.org/w/api.php?"+params,signal,true,9200);
  return rows((j.query?.pages||[]).sort((a,b)=>a.index-b.index).filter(p=>p.extract).map(p=>({url:p.fullurl,title:p.title,snippet:p.extract})),"Wikipedia");
}
async function fallback(q,signal,wiki){
  const enc=encodeURIComponent(q), json=u=>load(u,signal,true,9200);
  const ddg=async()=>{
    const j=await json("https://api.duckduckgo.com/?q="+enc+"&format=json&no_html=1&skip_disambig=1");
    return rows([{title:j.Heading,url:j.AbstractURL,snippet:j.AbstractText},...(j.Results||[]).map(x=>({url:x.FirstURL,snippet:x.Text}))],"DuckDuckGo");
  };
  const hn=async()=>{
    const j=await json("https://hn.algolia.com/api/v1/search?query="+enc+"&tags=story&hitsPerPage=5");
    return rows(j.hits.map(x=>({url:x.url,title:x.title,snippet:x.story_text,published_at:x.created_at})),"Hacker News");
  };
  const stack=async()=>{
    const j=await json("https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=relevance&site=stackoverflow&accepted=True&pagesize=4&q="+enc);
    return rows(j.items.map(x=>({url:x.link,title:x.title,snippet:x.tags?.join(", ")})),"Stack Overflow");
  };
  for(const pair of (isCoding(q)?[[stack,hn],[wiki,ddg]]:[[wiki,ddg],[hn]])){
    signal.throwIfAborted();
    try{
      const docs=await Promise.any(pair.map(async fn=>{
        const hits=await fn();
        if(!hits.length)throw Error("No results");
        return hits;
      }));
      signal.throwIfAborted();
      return docs.slice(0,5);
    }catch{signal.throwIfAborted();}
  }
  return [];
}
export async function search(q,signal,desktop){
  if(!q || q.length>220 || isPersonal(q))return [];
  signal.throwIfAborted();
  // Wikipedia is asked at the same time: it is quick and strong on people, events and results.
  const known=wikipedia(q,signal);known.catch(()=>{});
  try{
    let docs;
    if(desktop?.webSearch){
      const got=await desktop.webSearch(q);
      docs=rows(got,"Web",q);
    }else{
      const target="https://freeserp.ai/api.php?index=web&q="+encodeURIComponent(q);
      docs=parseSearch(await load("https://r.jina.ai/"+target,signal,false,8000),q);
    }
    signal.throwIfAborted();
    if(docs.length){
      const extra=isCoding(q)?[]:await Promise.race([known.catch(()=>[]),new Promise(done=>setTimeout(done,1200,[]))]);
      signal.throwIfAborted();
      const seen=new Set(docs.map(d=>d.url));
      return [...docs,...extra.filter(d=>!seen.has(d.url)).slice(0,2)];
    }
  }catch{signal.throwIfAborted();}
  return fallback(q,signal,()=>known);
}
export const safeQuery=q=>q.length>1&&!isPersonal(q)&&!/[@\r\n]|:\/\//.test(q);
// Reads one public page as plain text.
export async function readURL(url,signal,desktop){
  let content;
  if(desktop?.fetchPage){
    const r=await desktop.fetchPage(url);
    if(!r.ok)throw new Error("Reader unavailable");
    if(/html/i.test(r.contentType)){
      const tpl=document.createElement("template");
      tpl.innerHTML=r.body;
      tpl.content.querySelectorAll("script,style,noscript,nav,footer,form,iframe,svg,aside,template").forEach(n=>n.remove());
      const root=tpl.content.querySelector("article,main")||tpl.content;
      content=root.textContent.replace(/\s+/g," ").trim();
    }else content=r.body;
  }else content=await load("https://r.jina.ai/"+url,signal,false,9000);
  if(!content.trim()||/^Warning: Target URL returned error/im.test(content))throw new Error("The page could not be read.");
  return {url,text:content,kind:"Page",title:new URL(url).hostname};
}
