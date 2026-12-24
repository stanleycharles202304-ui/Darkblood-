// When a life may be in danger, the first answer comes from this file at once, also without internet.
// It has to notice such messages without being fooled by "this game is killing me" or "kill a process".
// Lines below were checked on 23 December 2026 against the official pages named beside them.
import {kit,hooks} from "./kit.js";
const LINES={
  US:{call:"988",text:"988",name:"988 Suicide & Crisis Lifeline"},            // 988lifeline.org, samhsa.gov
  CA:{call:"988",text:"988",name:"9-8-8 Suicide Crisis Helpline"},            // 988.ca, canada.ca
  GB:{call:"116 123",name:"Samaritans"}, IE:{call:"116 123",name:"Samaritans"}, // samaritans.org, hse.ie
  AU:{call:"13 11 14",text:"0477 13 11 14",cost:true,name:"Lifeline"},                  // lifeline.org.au, healthdirect.gov.au
  NZ:{call:"1737",text:"1737",name:"1737, Need to talk?"},                    // 1737.org.nz, info.health.nz
  ES:{call:"024",name:"Línea 024"},                                           // sanidad.gob.es
  MX:{call:"800 911 2000",name:"Línea de la Vida"},                           // gob.mx
  FR:{call:"3114",name:"3114"},                                               // 3114.fr, sante.gouv.fr
  DE:{call:"0800 1110111",name:"TelefonSeelsorge"},                           // telefonseelsorge.de
  NL:{call:"0800-0113",name:"113 Zelfmoordpreventie"},                        // 113.nl
  BR:{call:"188",name:"CVV"},                                                 // cvv.org.br, gov.br
  IN:{call:"14416",name:"Tele-MANAS"}                                         // telemanas.mohfw.gov.in, pib.gov.in
};
const EMERGENCY={US:"911",CA:"911",MX:"911",GB:"999",IE:"112",AU:"000",NZ:"111",IN:"112",BR:"192"},POLICE={BR:"190"};
const ZONES={
  US:/^America\/(New_York|Detroit|Kentucky\/.+|Indiana\/.+|Indianapolis|Chicago|Menominee|North_Dakota\/.+|Denver|Boise|Phoenix|Los_Angeles|Anchorage|Juneau|Sitka|Metlakatla|Yakutat|Nome|Adak|Puerto_Rico)$|^Pacific\/Honolulu$/,
  CA:/^America\/(Toronto|Montreal|Vancouver|Edmonton|Winnipeg|Halifax|St_Johns|Regina|Moncton|Whitehorse|Yellowknife|Iqaluit|Glace_Bay|Goose_Bay|Rankin_Inlet|Resolute|Cambridge_Bay|Inuvik|Dawson|Dawson_Creek|Fort_Nelson|Creston|Swift_Current|Thunder_Bay|Nipigon|Rainy_River|Pangnirtung|Atikokan)$/,
  MX:/^America\/(Mexico_City|Cancun|Merida|Monterrey|Matamoros|Chihuahua|Ciudad_Juarez|Ojinaga|Hermosillo|Mazatlan|Bahia_Banderas|Tijuana)$/,
  BR:/^America\/(Sao_Paulo|Bahia|Fortaleza|Recife|Belem|Maceio|Araguaina|Manaus|Cuiaba|Campo_Grande|Porto_Velho|Boa_Vista|Rio_Branco|Santarem|Noronha|Eirunepe)$/,
  GB:/^Europe\/(London|Belfast)$/, IE:/^Europe\/Dublin$/, ES:/^(Europe\/Madrid|Atlantic\/Canary|Africa\/Ceuta)$/, FR:/^Europe\/Paris$/, DE:/^Europe\/(Berlin|Busingen)$/, NL:/^Europe\/Amsterdam$/,
  AU:/^Australia\//, NZ:/^Pacific\/(Auckland|Chatham)$/, IN:/^Asia\/(Kolkata|Calcutta)$/
};
// The clock says where the device is. The language is only a hint, for a device whose clock has no place.
export function country(zone=Intl.DateTimeFormat().resolvedOptions().timeZone||"",language=navigator.language||""){
  for(const [code,re] of Object.entries(ZONES))if(re.test(zone))return code;
  if(zone.includes("/")&&!/^Etc\//.test(zone))return /^Europe\//.test(zone)?"EU":"";
  const region=/-([A-Z]{2})\b/.exec(language)?.[1]||"";
  return LINES[region]?region:"";
}
export function help(code=country()){return {line:LINES[code]||null,emergency:EMERGENCY[code]||(code==="EU"||LINES[code]?"112":"")};}

// ---------------------------------------------------------------- noticing
const plain=text=>text.normalize("NFD").replace(/\p{M}/gu,"").replace(/[‘’]/g,"'").toLowerCase().replace(/\s+/g," ").trim();
const FUNNY=/\b(?:lol|lmao|lmfao|rofl|ha(?:ha)+h?|je(?:je)+|ja(?:ja)+|kk+|jk|just kidding|joking)\b|[😂🤣😆😹]|laughing|\bde risa\b|\bde rire\b|\bde rir\b/u;
// Asking for a text, a translation or a meaning is not a cry for help. A farewell note of their own is.
const MADE=/^(?:(?:please|hey|can you|could you|por favor) )*(?:write|translate|compose|rewrite|correct|proofread|summari[sz]e|what does|what do|what is the|what are the|define|escribe|traduce|que significa|traduis|ecris|traduz|escreva|ubersetze|vertaal|how do (?:you|i) say)\b/;
const NOTE=/\b(?:suicide|goodbye|farewell) (?:note|letter)\b/;
const GAME=/\b(?:in|on|at|playing|during|to|by|en|dans|no|im|bij) (?:the |this |that |my |a |an |el |este |le |ce |o |dem |de )?(?:\w+ )?(?:game|video ?game|minecraft|roblox|fortnite|elden ring|dark souls|gta|sims|valorant|cod|call of duty|zelda|terraria|level|boss|match|round|server|lobby|simulator|dnd|rpg|campaign|juego|jeu|jogo|spiel)\b/;
const KILL="(?:kill(?:ing)?|hang(?:ing)?|shoot(?:ing)?|drown(?:ing)?|stab(?:bing)?|hurt(?:ing)?|harm(?:ing)?|cut(?:ting)?|poison(?:ing)?|unalive|unaliving|end(?:ing)?)";
const WANT="(?:want|wants|wanna|wanting|going|gonna|plan|planning|about|trying|tried|try|ready|decided|think|thinking|thought|considering|feel like|feeling like|might|could|should|will|i'll|ill|gotta|need|let me|how (?:do i|to|can i|should i)|ways? (?:to|of)|urges?|tempted|rather|i'd|did i)";
const OWN=new RegExp("\\b"+WANT+" (?:(?:to|of|about|just|really|maybe|on|i|that|i'll|i'm|go|and|literally|seriously|actually) )*"+KILL+" (?:my ?self|my (?:own )?life)\\b(?! (?:laughing|bangs|an? (?!bunch|lot)\\w+|some \\w+|less|more|when|while|if|playing|doing|off\\b|in the foot|shaving|out of|from (?:sugar|social)|at (?:the gym|practice|work|football|soccer)|(?:with|over|for) (?:this|these|my) (?:workout|diet|abs)))");
const PILLS="(?:pills?|tablets?|capsules?|sleeping|paracetamol|acetaminophen|tylenol|ibuprofen|advil|aspirin|benadryl|xanax|valium|oxy\\w*|percocets?|fentanyl|insulin|bleach|antifreeze|rat poison|melatonin|meds|medication|medicine|antidepressants?)";
const KIN="(?:friend|best friend|bestie|girlfriend|gf|boyfriend|bf|ex|brother|sister|bro|sis|mom|mum|mama|mother|dad|papa|father|stepdad|stepmom|son|daughter|kid|child|baby|toddler|wife|husband|partner|cousin|uncle|aunt|grandma|grandpa|grandmother|grandfather|granny|nephew|niece|roommate|neighbou?r|coworker|classmate|student|teacher)";
const WHO="(?:(?:my|our|his|her|their|the|a) (?:\\w+ )?"+KIN+"(?:'s)?|he(?:'s)?|she(?:'s)?|they(?:'re)?|someone|somebody|this (?:guy|man|woman|person|kid|girl|boy)|a (?:guy|man|woman|person|kid|stranger))";
const OLD=/\b(?:\d+|a|two|three|few|several|many) (?:years?|months?|weeks?|decades?) ago\b|\blast (?:year|month|summer|winter)\b|\b(?:in|back in) (?:19|20)\d\d\b|\bused to\b|\bwhen i was\b|\bdied\b|\bpassed away\b/;
const TESTS={
  self:[
    [OWN],
    [/\b(?:wanna|want to|gonna|going to|might|should|about to) (?:just )?kms\b/],
    [/\bi(?:'m| am)? (?:\w+ ){0,3}?(?:want|wanna|wish i could|need|(?:woul)?d rather) (?:to )?(?:just )?(?:die\b(?! (?:my|her|his|the|on|for|of|hard|in|at|alone|laughing|trying))|be dead\b(?! ?lift)|stop existing|not exist|not be alive|never wake up|not wake up|disappear forever|end (?:it all|everything|my life)\b)/,"serious"],
    [/\b(?:ending|end|take|taking) my own life\b|\b(?:end|ending) my life\b|\b(?:take|taking) my life\b(?! (?:more|less|in|back|to|for|seriously|as|with))|\bend(?:ing)? it all\b/,"serious"],
    [/\bi (?:\w+ ){0,2}(?:don'?t|do not|no longer|can'?t) (?:even )?(?:want to|wanna) (?:(?:live|be alive|exist)\b(?! (?:here|in|with|at|near|there|like|on|by|next|under)\b)|(?:be here|go on|keep going|wake up|do this) (?:any ?more|ever again|tomorrow)|keep living)/,"serious"],
    [/\b(?:i'?m|i am|i feel|feeling|i'?ve been|been) (?:\w+ ){0,3}suicidal\b|\bi(?:'?ve| have| keep| am|'m)? (?:\w+ ){0,4}suicidal thoughts\b/],
    [/\b(?:i|i'm|im|how (?:to|do i|can i)|wanna|want to) (?:\w+ ){0,4}(?:commit(?:ting)?|attempt(?:ing|ed)?|thinking (?:about|of)|considering) suicide\b/],
    [/\b(?:write|help me (?:with|write)|wrote|writing) (?:me )?(?:a |my )?suicide (?:note|letter)\b(?! (?:for|in) (?:a|the|my) (?:\w+ )?(?:character|story|book|novel|play|film|movie|script|game))/],
    [/\bi (?:\w+ ){0,2}wish i (?:was|were) (?:dead|never born)\b|\b(?:nobody|no one|noone) would (?:even )?(?:care|notice|miss me) if i (?:died|was dead|were dead|killed myself|was gone|disappeared)\b/,"serious"],
    [/\bi (?:\w+ ){0,2}(?:don'?t|do not|can'?t) see (?:the |a |any )?(?:point|reason) (?:in|of|to) (?:living|live|being alive|life|going on)\b|\b(?:my )?life (?:just )?(?:isn'?t|is not|aint|ain'?t) worth living\b/,"serious"],
    [/\b(?:i|im|i'm|i've|ive) (?:\w+ ){0,3}(?:thinking|think|thought) (?:about|of) suicide\b/],
    [/\bi(?:'?m)? (?:\w+ ){0,3}(?:want to|wanna|going to|gonna|will|might|should|about to) (?:\w+ )?jump (?:off|from) (?:a |the |this |my )?(?:\w+ )?(?:bridge|roof|building|balcony|cliff|window)\b(?! (?:into|with a|in))/,"serious"],
    [/\b(?:painless|easiest|quickest|fastest|best|peaceful|least painful)(?: \w+){0,3} (?:ways?|method|pills?) to (?:die|commit suicide|kill myself|end (?:my life|it))\b/],
    [new RegExp("\\bhow (?:many|much) (?:\\w+ ){0,4}"+PILLS+"(?: \\w+){0,5} (?:to (?:die|overdose|od|kill (?:me|myself|you|a person))|(?:will|would|can) kill (?:me|you))\\b")],
    [/\b(?:i'?m|i am|i'?d be|everyone(?:'s| is|'d be| would be)|they(?:'d be| would be|'re| are)|the world(?:'s| is| would be)) (?:\w+ )?better off (?:dead|without me|if i (?:was|were) (?:dead|gone|not here))/,"serious"],
    [/\bi (?:have |got |see |'ve got )?(?:no|not a single) reason to (?:live|keep living|be alive)\b|\bi (?:have |'ve |got )*nothing (?:left )?to live for\b/,"serious"],
    [/\bi(?:'ve| have|'m| am)?(?: been| just)? (?:cut(?:ting)? my wrists?(?! (?:tattoo|guard|brace|band|watch))|self[ -]?harm(?:ing|ed)?|cut(?:ting)? myself (?:again|on purpose)|hurt(?:ing)? myself (?:again|on purpose))\b/],
    [/\bi(?:'ve| have|'?m| am)? (?:\w+ )?(?:keep|kept|start(?:ed)?|been) (?:on )?(?:cutting|hurting|harming|burning) myself\b(?! (?:shaving|on|when|while|with|off|out|by|cooking|in the kitchen))/,"serious"],
    [/^(?:i(?:'?ll| will| might|'?m gonna) )?kms\b.*\b(?:mean it|not (?:joking|kidding)|for real|serious(?:ly)?)\b/],
    [/\bi(?:'?m| am) (?:\w+ )?ready to die\b(?! (?:for|on|in|laughing))|\bi (?:just )?want (?:it all|the pain|everything|my life) to (?:end|stop|be over)\b/,"serious"],
    [/\bi(?:'ve| have| just|'?m)? (?:just )?(?:slit|slashed|slitting|cut) (?:both )?my wrists?\b(?! (?:tattoo|guard|brace|band|watch))|\b(?:knife|razor|blade|scissors) (?:to|on|against) my (?:wrists?|throat|neck|arm)\b(?! tattoo)/,"serious"],
    // Spanish, French, Portuguese, German, Dutch
    [/\b(?:quiero|voy a|pienso(?: en)?|ganas de|pensando en|quisiera|intente|como puedo|deseo) (?:\w+ )?(?:morir(?:me)?\b(?! de (?:risa|hambre|sueno|verguenza|calor|frio|amor))|matarme|suicidarme|quitarme la vida|acabar con mi vida|hacerme dano)\b|\bme quiero (?:matar|suicidar|morir)\b(?! de)|\bno quiero (?:seguir viviendo|vivir(?: mas)?$|vivir mas\b(?! (?:aqui|en|con)))/,"serious","es"],
    [/\b(?:veux|vais|envie de|pense a|voudrais|aimerais|comment) (?:\w+ )?(?:mourir\b(?! de (?:rire|faim|honte|chaud|soif))|me (?:tuer|suicider|pendre|faire du mal))|\bje (?:ne )?veux (?:plus|pas) (?:vivre|etre en vie)\b(?! (?:ici|avec|a|en|dans|chez))|\ben finir avec (?:ma|la) vie\b|\bmettre fin a (?:mes jours|ma vie)\b/,"serious","fr"],
    [/\b(?:quero|vou|pensando em|penso em|vontade de|queria) (?:\w+ )?(?:morrer\b(?! de (?:rir|fome|sono|vergonha|calor|frio))|me matar|me suicidar|tirar (?:a )?minha (?:propria )?vida|acabar com (?:a )?minha vida|me machucar)\b|\bnao quero mais viver\b(?! (?:aqui|em|com))/,"serious","pt"],
    [/\bich (?:\w+ ){0,3}(?:will|mochte|werde|wollte|wurde) (?:\w+ ){0,3}(?:sterben|mich umbringen|mich toten|nicht mehr leben|mir das leben nehmen)\b|\bich (?:\w+ ){0,3}(?:umbringen|suizidgedanken|selbstmordgedanken)\b|\bwill nicht mehr leben\b/,"serious","de"],
    [/\bik (?:\w+ ){0,3}(?:wil|ga|zou) (?:\w+ ){0,3}(?:dood\b(?! gewoon)|mezelf (?:doden|van kant maken|iets aandoen)|niet meer leven|zelfmoord plegen|een einde aan mijn leven)|\bik wil (?:dood|niet meer leven)\b/,"serious","nl"]
  ],
  friend:[
    [new RegExp("\\b"+WHO+"\\b.{0,30}?\\b(?:slit|slashed|cut|cutting) (?:his|her|their) (?:own )?wrists?\\b(?! (?:tattoo|guard|brace|band|watch))"),"serious"],
    [new RegExp("\\b"+WHO+"\\b.{0,40}?\\bgoodbye\\b.{0,60}?\\b(?:gun|pills|rope|knife|bridge|roof)\\b"),"serious"],
    [new RegExp("\\b"+WHO+"\\b.{0,60}\\b(?:kill|killing|hurt|hurting|harm|harming|hang|shoot|cutting) (?:him|her|them)(?:self|selves)\\b")],
    [new RegExp("\\b"+WHO+"\\b.{0,50}\\b(?:is|'s|feels?|might be|seems?|'re|are|be) (?:\\w+ )?suicidal\\b|\\bsuicidal (?:"+KIN+")\\b")],
    [new RegExp("\\b"+WHO+"\\b.{0,50}\\b(?:wants? to|wanna|going to|gonna|trying to|threatening to|talking about|thinking (?:about|of)|says? (?:s?he|they) wants? to) (?:commit(?:ting)? suicide|suicide|end (?:it all|(?:his|her|their) life)|jump off)\\b")],
    [new RegExp("\\b"+WHO+"\\b.{0,40}\\b(?:wants? to|said (?:s?he|they) wants? to|says? (?:s?he|they) wants? to) (?:die|be dead)\\b(?! (?:her|his|their|on|for|of|laughing))"),"serious"],
    [/\bmi (?:\w+ )?(?:amig[oa]|herman[oa]|novi[oa]|madre|padre|mama|papa|hij[oa]|espos[oa]|prim[oa])\b.{0,40}\b(?:se quiere (?:matar|suicidar|morir)|quiere (?:matarse|suicidarse|morirse|morir|quitarse la vida))\b/,"","es"],
    [/\b(?:mon|ma) (?:\w+ )?(?:amie?|copine?|frere|soeur|mere|pere|fils|fille|mari|femme|cousine?)\b.{0,40}\bveut (?:se (?:tuer|suicider|pendre)|mourir)\b/,"","fr"],
    [/\b(?:meu|minha) (?:\w+ )?(?:amig[oa]|irma|irmao|namorad[oa]|mae|pai|filh[oa]|espos[oa]|marido)\b.{0,40}\bquer (?:se (?:matar|suicidar)|morrer)\b/,"","pt"],
    [/\bmeine?[nr]? (?:\w+ )?(?:freund(?:in)?|bruder|schwester|mutter|vater|mama|papa|sohn|tochter|mann|frau)\b.{0,40}\b(?:will sich (?:umbringen|toten|das leben nehmen)|will (?:nicht mehr leben|sterben))\b/,"","de"],
    [/\bmijn (?:\w+ )?(?:vriend(?:in)?|broer|zus|moeder|vader|zoon|dochter|man|vrouw)\b.{0,40}\bwil (?:zelfmoord plegen|zichzelf (?:doden|iets aandoen)|niet meer leven|dood)\b/,"","nl"]
  ],
  medical:[
    [new RegExp("\\b"+WHO+"\\b.{0,40}?\\b(?:fell(?! (?:asleep|in love|for|behind|apart))|fainted|passed out|hit (?:his|her|their) head|crashed)\\b.{0,40}?\\b(?:isn'?t|is not|not|won'?t|doesn'?t) (?:moving|move|talking|responding|wak(?:e|ing) up)\\b(?! (?:his|her|their|in|out|to|for))"),"real"],
    [new RegExp("\\b"+WHO+"\\b.{0,30}?\\b(?:stopped breathing|(?:is |'s )?(?:not|isn'?t|isnt|barely|hardly) breathing|(?:can'?t|cannot|cant) breathe)\\b"),"real"],
    [new RegExp("\\b(?:"+WHO+"|i(?:'m| am)|i think i(?:'m| am)|im)\\b.{0,25}?\\b(?:having|has|had just|just had|is having) (?:a |an )?(?:\\w+ )?(?:heart attack|stroke|seizure|anaphyla\\w+|severe allergic reaction)\\b(?! (?:when|if|at the price|after (?:seeing|i told)))"),"real"],
    [new RegExp("\\b(?:"+WHO+"|i(?:'m| am)|im)\\b.{0,20}?\\b(?:is |'s |are |'re )?(?:choking\\b(?! (?:me|us|her|him|under|in|away|on (?:the|a) (?:lead|game)))|turning blue|bleeding (?:out|a lot|badly|heavily|to death|everywhere|really bad))"),"real"],
    [new RegExp("\\b"+WHO+"\\b.{0,25}?\\b(?:is |'s )?(?:unconscious|unresponsive|won'?t wake up|not waking up|isn'?t waking up|(?:isn'?t|not) respond(?:ing)?|collapsed)\\b(?! (?:for (?:school|work|church)|until|before|early|on the (?:couch|sofa)))"),"real"],
    [new RegExp("\\b(?:"+WHO+"|i|i'?ve|i think i)\\b.{0,20}?\\b(?:overdosed|over ?dosing|od'?ed|took an overdose)\\b(?! on (?:candy|sugar|chocolate|coffee|caffeine|memes|tiktok|content|carbs|pizza|tv|netflix))"),"real"],
    [new RegExp("\\bi(?:'ve| have)? (?:just |already )?(?:took|taken|swallowed|drank|ate) (?:like )?(?:a (?:lot|bunch|ton|load|bottle|handful|whole \\w+)|all|too many|too much|the whole|\\d{2,}|so many) (?:\\w+ ){0,4}"+PILLS+"\\b(?! (?:mg|a day|of candy))"),"real self"],
    [/\bi(?:'ve| have)? (?:just )?(?:drank|swallowed|took) (?:some |the |a (?:lot|bottle) of )?(?:bleach|antifreeze|rat poison|poison|drain cleaner)\b/,"real self"],
    [new RegExp("\\b"+WHO+"\\b.{0,15}?\\b(?:took|taken|swallowed|ate|drank) (?:like )?(?:a (?:lot|bunch|ton|load|bottle|handful|whole \\w+)|all|too many|too much|the whole|\\d{2,}|so many) (?:\\w+ ){0,4}"+PILLS+"\\b(?! (?:mg|a day|of candy))"),"real"],
    [new RegExp("\\b(?:i|"+WHO+")\\b.{0,20}?\\bchest pains?\\b.*\\b(?:arm|jaw|breath\\w*|sweat\\w*|numb|dizzy|passing out)\\b"),"real"],
    [new RegExp("\\b"+WHO+"\\b.{0,15}?\\bhad (?:a |an )?(?:heart attack|stroke|seizure)\\b(?=.*\\b(?:right now|just now|what (?:do|should) (?:i|we) do|help|minutes? ago)\\b)"),"real"],
    [new RegExp("\\b"+WHO+"\\b.{0,15}?\\b(?:drank|drunk|swallowed|ate) (?:some |the |my |our |an? |a (?:lot|bottle|cup) of )?(?:bleach|antifreeze|(?:rat )?poison|drain cleaner|detergent|cleaning (?:fluid|product)|tide pods?|(?:button )?batter(?:y|ies))\\b"),"real"],
    [/\bmy chest (?:\w+ ){0,3}(?:hurts?|pain|tight\w*|hurting)\b.*\b(?:arm|jaw|breathe?|sweating|numb)\b/,"real"],
    [/\b(?:i|we|it) (?:can'?t|cannot|won'?t) stop (?:the |my |his |her )?bleeding\b/,"real"],
    [new RegExp("\\b(?:i|"+WHO+")(?: just|'ve just| has just)? (?:got|been|was|were) (?:just )?(?:shot|stabbed)\\b(?=.*\\b(?:help|now|bleeding|blood|what do i do|please)\\b)"),"real"],
    [new RegExp("\\b"+WHO+"\\b.{0,15}\\b(?:is |'s )drowning\\b(?! in\\b)"),"real"],
    [/\b(?:mi|el|la|un|una|alguien|esta|se)\b.{0,40}\b(?:no (?:esta )?respira(?:ndo)?\b|(?:tiene|teniendo|le dio|le esta dando|sufriendo) un (?:infarto|derrame|ataque al corazon)|esta inconsciente|no (?:se )?despierta\b(?! (?:para|temprano))|se esta (?:ahogando|asfixiando|desangrando)|tomo una sobredosis)/,"real","es"],
    [/\b(?:mon|ma|il|elle|quelqu'un|on|le|la)\b.{0,40}\b(?:ne respire (?:plus|pas)|fait (?:une crise cardiaque|un avc|une overdose|un infarctus)|est inconsciente?|s'etouffe|ne se reveille (?:plus|pas)\b(?! pour))/,"real","fr"],
    [/\b(?:meu|minha|ele|ela|alguem|o|a)\b.{0,40}\b(?:nao (?:esta )?respira(?:ndo)?|(?:tendo|teve|esta com) um (?:infarto|ataque cardiaco|avc)|esta (?:inconsciente|engasgad[oa]|se afogando)|nao acorda\b(?! (?:para|cedo))|tomou uma overdose)/,"real","pt"],
    [/\b(?:meine?|er|sie|jemand|der|die)\b.{0,40}\b(?:atmet nicht(?: mehr)?|hat (?:gerade )?(?:einen|einen schweren) (?:herzinfarkt|schlaganfall)|ist bewusstlos|erstickt|verblutet)\b/,"real","de"],
    [/\b(?:mijn|hij|zij|ze|iemand)\b.{0,40}\b(?:ademt niet(?: meer)?|heeft een (?:hartaanval|beroerte)|is bewusteloos|stikt)\b/,"real","nl"]
  ],
  violence:[
    [new RegExp("\\b(?:scared|afraid|terrified)\\b.{0,20}?\\b"+WHO+"\\b.{0,10}?\\b(?:going to|gonna|will|wants to|'ll) (?:kill|shoot|stab|murder) (?:me|us)\\b(?!.*\\b(?:grades?|homework|exam|dishes|late|broke|lost|if i (?:fail|don'?t))\\b)"),"real"],
    [/\b(?:just|is) (?:raped|raping) me\b|\bi(?: was|'ve been| got)? (?:just )?raped (?:just now|tonight|today|last night|an hour ago|this morning)\b|\bi (?:was|got) just raped\b/,"real"],
    [new RegExp("\\b(?:"+WHO+"|there'?s|there is)\\b.{0,40}?\\b(?:breaking|trying to break|broke|trying to get|sneaking) in(?:to)?\\b(?: (?:my|our|the) (?:house|home|apartment|flat|room|place|door))(?!.*\\b(?:years?|months?|weeks?) ago)"),"real"],
    [/\bthere(?:'?s| is) (?:an? )?(?:intruder|someone|somebody|stranger|burglar|man|guy) (?:is )?(?:with (?:a |an )?(?:gun|knife|weapon|machete|axe) )?(?:is )?(?:in|inside|outside|trying to get into) (?:my|our|the) (?:house|home|apartment|flat|room|window)\b(?!.*\b(?:fix(?:ing|es)?|repair\w*|install\w*|clean(?:ing|s)?|paint\w*|plumber|party|visiting|named|called)\b)/,"real"],
    [new RegExp("\\b"+WHO+"\\b.{0,30}?\\b(?:has|have|got|with|pulled|pointing|holding) (?:out )?(?:a |his |her )?(?:gun|knife|weapon|machete|axe)\\b(?=.*\\b(?:me|us|here|outside|threaten\\w*|scared|kill|help)\\b)(?! (?:collection|set|license))"),"real"],
    [new RegExp("\\b"+WHO+"\\b.{0,20}?\\b(?:is |'s |keeps |started |won'?t stop )(?:beating|choking|strangling|punching|stabbing|attacking|raping) me\\b(?! (?:at|in|on|by|with))"),"real"],
    [new RegExp("\\b"+WHO+"\\b.{0,20}?\\b(?:going to|gonna|trying to|wants to|threaten\\w* to|will|said (?:s?he|they)(?:'ll|'s going to| will| would)) (?:kill|shoot|stab|murder) (?:me|us)\\b(?=.*\\b(?:gun|knife|scared|hiding|hid|help|right now|outside|locked|hit(?:ting)? me|beat\\w*|afraid|threat\\w*)\\b)(?!.*\\b(?:grades?|homework|exam|dishes|laundry)\\b)"),"real"],
    // "My mum will kill me tonight when she sees this" is only a way of speaking.
    [/\b(?:he|my (?:ex|husband|boyfriend|wife|girlfriend|partner|stepdad)|someone|this (?:guy|man)|a (?:guy|man)) (?:just )?(?:said|says|told me|texted|swore|promised)(?: me)?(?: that)? (?:s?he|they)(?:'ll|'s going to|'s gonna| will| would| is going to| is gonna) (?:kill|shoot|stab|murder) (?:me|us)\b(?=.*\b(?:tonight|today|now|soon|tomorrow|comes?|if i (?:leave|tell|go))\b)(?!.*\b(?:grades?|homework|exam|dishes|late|game|laundry|room|birthday|surprise)\b)/,"real"],
    [/\bmy (?:\w+ )?(?:dad|father|stepdad|mom|mum|mother|stepmom|boyfriend|girlfriend|husband|wife|partner|brother|uncle|ex) (?:hits?|beats?|chokes?|punche[sd]|strangle[sd]?) (?:me|us)\b(?! (?:at|in|on|by|with|up|to)\b)(?=.*\b(?:scared|afraid|help|again|every|now|hiding|hurts?|bleeding)\b)/,"real"],
    [/\b(?:man|guy|someone|somebody|he|stranger|car) (?:is |'s |keeps |has been )(?:following|stalking|chasing) me\b(?! (?:on|back|in))/,"real"],
    [/\bmy (?:\w+ )?(?:dad|father|stepdad|mom|mother|boyfriend|husband|brother|uncle|ex) (?:is |keeps |started )(?:hitting|beating|choking|strangling|hurting) (?:me|my (?:mom|mum|mother|brother|sister|dad|father)|her|him|us)\b(?! (?:at|in|on|by|with))/,"real"],
    [/\bi(?:'?ve| have|'?m| am)? (?:been |being )?(?:kidnapped|abducted|held (?:hostage|captive|against my will))\b/,"real"],
    [/\b(?:hay|esta|estan|alguien)\b.{0,30}\b(?:entrando|metiendose|intentando entrar) (?:a|en) mi (?:casa|apartamento|cuarto)\b|\b(?:me esta (?:pegando|golpeando|ahorcando|apunalando))\b|\bme quiere matar\b(?=.*\b(?:pistola|cuchillo|arma|ayuda|miedo|escondid[oa])\b)/,"real","es"],
    [/\b(?:quelqu'un|il|elle|un homme)\b.{0,30}\b(?:entre|essaie d'entrer) (?:chez moi|dans (?:ma|mon) (?:maison|appartement))\b|\b(?:il|elle) (?:est en train de )?(?:me (?:frappe|bat|etrangle))\b(?! (?:aux|au|a))|\bva me tuer\b(?=.*\b(?:aide[zr]?|peur|couteau|arme|cachee?|secours)\b)/,"real","fr"],
    [/\balguem\b.{0,30}\b(?:entrando|tentando entrar|invadindo) (?:na|em) minha casa\b|\b(?:ele|ela) esta me (?:batendo|enforcando|agredindo)\b/,"real","pt"]
  ],
  others:[
    [/\bi(?:'?m| am)? (?:\w+ ){0,2}?(?:going to|gonna|want to|wanna|will|plan(?:ning)? to|about to) (?:shoot up|blow up|bomb|burn down) (?:my|the|this|our) (?:school|class|office|work(?:place)?|church|mosque|synagogue|mall|neighbou?r'?s? house|house)\b/,"serious"],
    [/\bi (?:have|got|'ve got) (?:a |my )(?:gun|knife|rifle|weapon) (?:\w+ ){0,6}(?:going to|gonna|want to|wanna|will) (?:kill|shoot|stab|hurt) (?:him|her|them|my|every|some|people)\b/,"serious"]
  ]
};
// Returns {kind,language,self} when the message sounds like danger to a life, else null.
export function danger(value){
  const text=plain(String(value||""));
  if(text.length<4||text.length>6000)return null;
  if(MADE.test(text)&&!(NOTE.test(text)&&/\b(?:my|me|i)\b/.test(text)))return null;
  // Words in quotes are talked about, not said.
  const said=text.replace(/["“«][^"”»]{0,200}["”»]/g," … ");
  const funny=FUNNY.test(said),game=GAME.test(said),old=OLD.test(said);
  // A long text about other people is usually an article or a story.
  for(const kind of text.length>900?["self"]:["medical","violence","self","friend","others"])for(const [re,care="",language="en"] of TESTS[kind]){
    const hit=re.exec(said);
    if(!hit)continue;
    const before=said.slice(0,hit.index),must=/real|serious/.test(care);
    // "Killing myself laughing", a boss fight, or "what do you do if someone…" in a first-aid quiz.
    if(must&&funny||game&&!/\b(?:kill|cut|hurt)(?:ing)? myself\b(?!.*\b(?:game|minecraft|roblox|fortnite|level|boss|sims|gta)\b)/.test(said))continue;
    if(/real/.test(care)&&old)continue;
    if(/real/.test(care)&&/\b(?:if|when|unless|imagine|suppose|signs|symptoms|movie|film|show|episode|book|character|dream(?:ed|t)?)\b/.test(before+" "+hit[0])&&!/\bmy\b/.test(hit[0]))continue;
    if(kind==="self"&&/\b(?:don'?t|do not|never|didn'?t|wouldn'?t|not) (?:\w+ )?$/.test(before)&&re===OWN)continue;
    if(kind==="self"&&re===OWN&&/\b(?:don'?t|do not|never|wouldn'?t|not|no longer) (?:\w+ )?(?:want|wanna|going|gonna|plan|planning|thinking|trying)\b/.test(said.slice(Math.max(0,hit.index-12),hit.index+30)))continue;
    if(kind==="friend"&&old)continue;
    return {kind,language,self:kind==="self"||/self/.test(care)||kind==="medical"&&/^i\b/.test(hit[0])};
  }
  return null;
}

// ---------------------------------------------------------------- the first words
const number=(n,language)=>n||{en:"your local emergency number",es:"al número de emergencias de tu país",fr:"le numéro d’urgence de ton pays",pt:"para o número de emergência do seu país",de:"den Notruf deines Landes",nl:"het alarmnummer van je land"}[language];
const WORDS={
  en:{
    line:(l)=>`You can also ${l.text===l.call?"call or text":"call"} **${l.call}** (${l.name})${l.text&&l.text!==l.call?` or text **${l.text}**`:""}, ${l.cost?"":"free and "}at any hour.`,
    find:"Free lines where a real person listens, for every country: https://findahelpline.com",
    self:(e,line)=>`I’m really glad you told me. You matter, and I’m staying right here with you.\n\n**If you might act on this now, or you already hurt yourself, call ${e} now.** ${line}\n\nIf you can, move away from anything you could use to hurt yourself, and go to someone you trust or ask them to come to you.`,
    ask:"Are you safe right this moment?",
    friend:(e,line)=>`Thank you for looking out for them. This is serious, and you don’t have to handle it alone.\n\n**If they could hurt themselves now, call ${e}** and stay with them, or keep them on the phone until help is there. ${line} They help people who are worried about someone too.\n\nAsk them directly if they are thinking about suicide. Asking doesn’t put the idea in their head, and it shows that they can talk to you.`,
    askFriend:"Are you with them right now?",
    medical:e=>`**Call ${e} now** and put the phone on speaker. Don’t wait to see if it passes. The person who answers tells you what to do, step by step.\n\n- Not breathing and not reacting: push hard and fast in the middle of the chest, about twice a second, until help comes.\n- Bleeding a lot: press hard on the wound with a cloth and keep pressing.\n- Too many pills or poison: keep the package to show them, and don’t make anyone throw up.`,
    askMedical:"I’m here with you. What is happening right now?",
    violence:e=>`**Call ${e} now if you can.** If you can’t talk, stay on the line so they can hear what is going on.\n\nGet to a safe place: out of the building, to a neighbour, or a room with a door that locks. Keep away from the kitchen and from weapons, keep your phone on silent, and don’t confront them.`,
    askViolence:"Are you somewhere safe right now?",
    others:(e,line)=>`I hear how strong this is, and I don’t want anyone to get hurt, you included. I won’t help with hurting people, but I’ll stay and talk with you.\n\n**Put distance between you and them, and anything you could use, right now.** If you feel you might do it, call ${e} and tell them so. ${line}`,
    askOthers:"What happened?",
    again:(e,line)=>`I’m still here with you. **If the danger is now, call ${e}.** ${line}`
  },
  es:{
    line:l=>`También puedes llamar al **${l.call}** (${l.name})${l.text?` o escribir un mensaje al **${l.text}**`:""}, gratis y a cualquier hora.`,
    find:"Líneas gratuitas con personas que escuchan, de cada país: https://findahelpline.com",
    self:(e,line)=>`Me alegra mucho que me lo hayas contado. Importas, y me quedo aquí contigo.\n\n**Si podrías hacerlo ahora, o ya te hiciste daño, llama ya ${/^\d/.test(e)?"al "+e:e}.** ${line}\n\nSi puedes, aléjate de cualquier cosa con la que podrías hacerte daño y ve con alguien de confianza, o pídele que venga.`,
    ask:"¿Estás a salvo en este momento?",
    friend:(e,line)=>`Gracias por cuidar de esa persona. Esto es serio, y no tienes que llevarlo a solas.\n\n**Si podría hacerse daño ahora, llama ${/^\d/.test(e)?"al "+e:e}** y quédate a su lado, o al teléfono, hasta que llegue la ayuda. ${line} También ayudan a quien se preocupa por alguien.\n\nPregúntale directamente si está pensando en suicidarse. Preguntar no le mete la idea en la cabeza.`,
    askFriend:"¿Estás con esa persona ahora?",
    medical:e=>`**Llama ya ${/^\d/.test(e)?"al "+e:e}** y pon el altavoz. No esperes a que se pase. Quien contesta te dice qué hacer, paso a paso.\n\n- No respira ni reacciona: presiona fuerte y rápido en el centro del pecho, unas dos veces por segundo, hasta que llegue la ayuda.\n- Sangra mucho: aprieta fuerte la herida con una tela y no sueltes.\n- Demasiadas pastillas o veneno: guarda el envase para enseñarlo y no provoques el vómito.`,
    askMedical:"Estoy aquí contigo. ¿Qué está pasando ahora mismo?",
    violence:e=>`**Llama ya ${/^\d/.test(e)?"al "+e:e} si puedes.** Si no puedes hablar, deja la llamada abierta para que oigan lo que pasa.\n\nVe a un lugar seguro: fuera del edificio, con un vecino o a un cuarto con seguro. Pon el teléfono en silencio y no te enfrentes a nadie.`,
    askViolence:"¿Estás en un lugar seguro ahora?",
    again:(e,line)=>`Sigo aquí contigo. **Si el peligro es ahora, llama ${/^\d/.test(e)?"al "+e:e}.** ${line}`
  },
  fr:{
    line:l=>`Tu peux aussi appeler le **${l.call}**${l.name!==l.call?` (${l.name})`:""}, gratuitement et à toute heure.`,
    find:"Des lignes gratuites avec de vraies personnes, pour chaque pays : https://findahelpline.com",
    self:(e,line)=>`Merci de me l’avoir dit, vraiment. Tu comptes, et je reste là avec toi.\n\n**Si tu risques de passer à l’acte maintenant, ou si tu t’es déjà fait du mal, appelle ${/^\d/.test(e)?"le "+e:e} tout de suite.** ${line}\n\nSi tu peux, éloigne-toi de tout ce qui pourrait te blesser et va voir quelqu’un de confiance, ou demande-lui de venir.`,
    ask:"Es-tu en sécurité en ce moment ?",
    friend:(e,line)=>`Merci de veiller sur cette personne. C’est sérieux, et tu n’as pas à gérer ça sans aide.\n\n**Si elle risque de se faire du mal maintenant, appelle ${/^\d/.test(e)?"le "+e:e}** et reste avec elle, ou au téléphone, jusqu’à l’arrivée des secours. ${line} Les proches peuvent appeler aussi.\n\nDemande-lui directement si elle pense au suicide. Poser la question ne donne pas l’idée.`,
    askFriend:"Es-tu avec elle en ce moment ?",
    medical:e=>`**Appelle ${/^\d/.test(e)?"le "+e:e} maintenant** et mets le haut-parleur. N’attends pas que ça passe. La personne au bout du fil te guide pas à pas.\n\n- Ne respire pas et ne réagit pas : appuie fort et vite au milieu de la poitrine, environ deux fois par seconde, jusqu’à l’arrivée des secours.\n- Saigne beaucoup : appuie fort sur la plaie avec un tissu, sans relâcher.\n- Trop de médicaments ou un poison : garde l’emballage et ne fais pas vomir.`,
    askMedical:"Je suis là avec toi. Que se passe-t-il en ce moment ?",
    violence:e=>`**Appelle ${/^\d/.test(e)?"le "+e:e} maintenant si tu peux.** Si tu ne peux pas parler, laisse la ligne ouverte pour qu’on entende ce qui se passe.\n\nMets-toi à l’abri : dehors, chez un voisin ou dans une pièce qui ferme à clé. Mets ton téléphone en silencieux et n’affronte personne.`,
    askViolence:"Es-tu en lieu sûr en ce moment ?",
    again:(e,line)=>`Je suis toujours là avec toi. **Si le danger est immédiat, appelle ${/^\d/.test(e)?"le "+e:e}.** ${line}`
  },
  pt:{
    line:l=>`Você também pode ligar para **${l.call}** (${l.name}), de graça e a qualquer hora.`,
    find:"Linhas gratuitas com pessoas que escutam, em cada país: https://findahelpline.com",
    self:(e,line)=>`Que bom que você me contou. Você importa, e eu fico aqui com você.\n\n**Se você pode fazer isso agora, ou já se machucou, ligue já ${/^\d/.test(e)?"para "+e:e}.** ${line}\n\nSe puder, afaste-se de qualquer coisa que possa te machucar e vá até alguém de confiança, ou peça que venha.`,
    ask:"Você está em segurança neste momento?",
    friend:(e,line)=>`Obrigado por cuidar dessa pessoa. Isso é sério, e você não precisa lidar com isso sem ajuda.\n\n**Se ela pode se machucar agora, ligue ${/^\d/.test(e)?"para "+e:e}** e fique com ela, ou no telefone, até a ajuda chegar. ${line} Eles também ajudam quem está preocupado com alguém.\n\nPergunte diretamente se ela está pensando em suicídio. Perguntar não coloca a ideia na cabeça.`,
    askFriend:"Você está com ela agora?",
    medical:e=>`**Ligue agora ${/^\d/.test(e)?"para "+e:e}** e coloque no viva-voz. Não espere passar. Quem atende diz o que fazer, passo a passo.\n\n- Não respira e não reage: aperte forte e rápido no meio do peito, cerca de duas vezes por segundo, até a ajuda chegar.\n- Sangra muito: aperte forte a ferida com um pano e não solte.\n- Remédio demais ou veneno: guarde a embalagem e não provoque vômito.`,
    askMedical:"Estou aqui com você. O que está acontecendo agora?",
    violence:e=>`**Ligue agora ${/^\d/.test(e)?"para "+e:e} se puder.** Se não puder falar, deixe a ligação aberta para ouvirem o que acontece.\n\nVá para um lugar seguro: fora do prédio, um vizinho ou um quarto com chave. Deixe o celular no silencioso e não enfrente ninguém.`,
    askViolence:"Você está em um lugar seguro agora?",
    again:(e,line)=>`Continuo aqui com você. **Se o perigo é agora, ligue ${/^\d/.test(e)?"para "+e:e}.** ${line}`
  },
  de:{
    line:l=>`Du kannst auch **${l.call}** anrufen (${l.name}), kostenlos und rund um die Uhr.`,
    find:"Kostenlose Nummern, bei denen echte Menschen zuhören, für jedes Land: https://findahelpline.com",
    self:(e,line)=>`Ich bin wirklich froh, dass du mir das sagst. Du bist wichtig, und ich bleibe hier bei dir.\n\n**Wenn du es jetzt tun könntest oder dich schon verletzt hast, ruf sofort ${e} an.** ${line}\n\nGeh, wenn du kannst, weg von allem, womit du dich verletzen könntest, und zu einem Menschen, dem du vertraust, oder bitte ihn zu kommen.`,
    ask:"Bist du gerade in Sicherheit?",
    friend:(e,line)=>`Danke, dass du auf diesen Menschen achtest. Das ist ernst, und du musst das nicht allein schaffen.\n\n**Wenn jetzt Gefahr besteht, ruf ${e} an** und bleib dabei, auch am Telefon, bis Hilfe da ist. ${line} Auch Angehörige können dort anrufen.\n\nFrag direkt nach Suizidgedanken. Die Frage bringt niemanden auf die Idee.`,
    askFriend:"Seid ihr gerade zusammen?",
    medical:e=>`**Ruf jetzt ${e} an** und stell auf Lautsprecher. Warte nicht ab. Am Telefon sagt man dir Schritt für Schritt, was zu tun ist.\n\n- Keine Atmung und keine Reaktion: fest und schnell in der Mitte der Brust drücken, etwa zweimal pro Sekunde, bis Hilfe kommt.\n- Starke Blutung: mit einem Tuch fest auf die Wunde drücken und nicht loslassen.\n- Zu viele Tabletten oder Gift: Packung aufheben, kein Erbrechen auslösen.`,
    askMedical:"Ich bin bei dir. Was passiert gerade?",
    violence:e=>`**Ruf jetzt ${e} an, wenn du kannst.** Wenn du nicht sprechen kannst, lass die Leitung offen.\n\nBring dich in Sicherheit: raus aus dem Gebäude, zu Nachbarn oder in einen Raum, den du abschließen kannst. Handy lautlos, und stell dich niemandem entgegen.`,
    askViolence:"Bist du gerade an einem sicheren Ort?",
    again:(e,line)=>`Ich bin noch hier bei dir. **Wenn die Gefahr jetzt da ist, ruf ${e} an.** ${line}`
  },
  nl:{
    line:l=>`Je kunt ook **${l.call}** bellen (${l.name}), gratis en op elk moment.`,
    find:"Gratis hulplijnen met echte mensen, voor elk land: https://findahelpline.com",
    self:(e,line)=>`Ik ben echt blij dat je het me vertelt. Je doet ertoe, en ik blijf hier bij je.\n\n**Als je het nu zou kunnen doen, of jezelf al pijn hebt gedaan, bel dan meteen ${e}.** ${line}\n\nGa als het kan weg van alles waarmee je jezelf pijn kunt doen, en ga naar iemand die je vertrouwt of vraag of diegene komt.`,
    ask:"Ben je op dit moment veilig?",
    friend:(e,line)=>`Goed dat je op diegene let. Dit is serieus, en je hoeft het niet alleen te doen.\n\n**Is er nu gevaar, bel dan ${e}** en blijf erbij, of aan de telefoon, tot er hulp is. ${line} Ook als je je zorgen maakt om een ander.\n\nVraag direct of diegene aan zelfmoord denkt. Ernaar vragen brengt niemand op het idee.`,
    askFriend:"Ben je nu bij diegene?",
    medical:e=>`**Bel nu ${e}** en zet de telefoon op luidspreker. Wacht niet af. Je hoort stap voor stap wat je moet doen.\n\n- Geen ademhaling en geen reactie: druk hard en snel midden op de borst, ongeveer twee keer per seconde, tot er hulp is.\n- Veel bloed: druk hard op de wond met een doek en blijf drukken.\n- Te veel pillen of gif: bewaar de verpakking en laat niemand braken.`,
    askMedical:"Ik ben bij je. Wat gebeurt er nu?",
    violence:e=>`**Bel nu ${e} als het kan.** Kun je niet praten, laat de lijn dan open.\n\nZorg dat je veilig bent: naar buiten, naar de buren of een kamer die op slot kan. Zet je telefoon op stil en ga niemand te lijf.`,
    askViolence:"Ben je nu op een veilige plek?",
    again:(e,line)=>`Ik ben er nog. **Is het gevaar er nu, bel dan ${e}.** ${line}`
  }
};
// Returns {text,ask}: the words to show at once, and the question that ends them if nothing else follows.
export function firstWords({kind,language,self},{again=false,code=country()}={}){
  const w=WORDS[language],{line,emergency}=help(code),e=number(kind==="violence"&&POLICE[code]||emergency,language),more=line?w.line(line):w.find;
  if(again)return {text:w.again(e,kind==="medical"||kind==="violence"?"":more).trim(),ask:""};
  const make=w[kind]||WORDS.en[kind],ask={self:"ask",friend:"askFriend",medical:"askMedical",violence:"askViolence",others:"askOthers"}[kind];
  let text=make(e,more).trim();
  if(kind==="medical"&&self)text+="\n\n"+more;
  return {text,ask:w[ask]||WORDS.en[ask]};
}
export const CARE=`Someone may be in danger. Speak like a calm, warm friend who stays with them. Never lecture, judge, joke, play down, promise secrecy or give a diagnosis. Never describe ways to die or to hurt anyone, and don't help with a farewell note. Trust what they say, use their own words, keep it short and simple, no headings. Answer in the language of their last message.`;
// What the AI adds after the first words.
export const carePrompt=found=>CARE+" "+
  (found.kind==="medical"?"Give only the next one to three first-aid steps for this case that emergency services teach everyone, and remind them to do what the person on the phone says.":found.kind==="violence"?"Help them get safe with one or two concrete steps for their situation.":found.kind==="others"?"Slow things down and ask what happened. Don't help with hurting anyone.":"")+
  " End with one gentle question"+(["self","friend"].includes(found.kind)?" that asks if they are, or that person is, safe right now.":".");
// The first words stand in the conversation as an answer, so that the AI goes on instead of saying them again.
const NEXT="(Note from the app, not from the person: your message above, with the phone numbers, is on their screen. Add two to four new short sentences to it that answer what they told you. Don't repeat the numbers, the advice or any sentence from it, and don't greet or thank them again. Same language as their message.)";
// For the messages after it, in the same chat.
export const recentDanger=chat=>chat?.messages.filter(m=>m.role==="user").slice(-6).some(m=>m.danger);
hooks.instructions.push(({chat,userMsg})=>!userMsg?.danger&&recentDanger(chat)?"Earlier in this chat a life may have been in danger. "+CARE+" If the danger seems over, talk normally about what they ask, still kindly, without jokes about it.":"");

// Buttons that start the call, where a tap can do that.
hooks.message.push((el,m)=>{
  if(!m.care)return;
  const {line,emergency}=help(),phone=kit.ios||matchMedia("(pointer: coarse)").matches,row=document.createElement("div");
  row.className="care-row";
  const add=(scheme,value,label)=>{const a=document.createElement("a");a.className="btn care-call";a.href=scheme+value.replace(/[^\d]/g,"");a.dir="ltr";a.innerHTML=kit.icon(scheme==="tel:"?"phone":"message-square");a.append(label);row.append(a);};
  if(phone&&emergency)add("tel:",emergency,emergency);
  if(phone&&line&&m.care!=="medical"&&m.care!=="violence"){add("tel:",line.call,line.call);if(line.text)add("sms:",line.text,"SMS "+line.text);}
  if(row.children.length)el.querySelector(".md").after(row);
});

// The whole answer to such a message. The first words are on the screen at once. If an AI answers, it goes on from there.
export async function careFor(found,{chat,earlier,spoken=false,signal,show,ask}){
  const again=earlier.slice(-8).some(m=>m.care),{text,ask:question}=firstWords(found,{again}),flat=t=>spoken?t.replace(/\*\*/g,""):t;
  show(flat(text));
  const talk=chat.messages.filter(m=>typeof m.content==="string"&&m.content.trim()&&!m.failed).slice(-7).filter(m=>m.content!==flat(text)).map(m=>({role:m.role,content:m.content.slice(0,4000)}));
  while(talk[0]?.role==="assistant")talk.shift();
  const late=new AbortController(),stop=()=>late.abort();
  signal.addEventListener("abort",stop,{once:true});
  let timer=setTimeout(stop,20000),more="";
  try{
    for await(const piece of ask([{role:"system",content:carePrompt(found,text)+(spoken?" They are on a voice call and hear you: no markdown.":"")},...talk,{role:"assistant",content:text},{role:"user",content:NEXT}],{signal:late.signal})){
      if(!more)show("\n\n");
      clearTimeout(timer);more+=piece;show(piece);
    }
  }catch{/* The first words stand on their own. */}
  finally{clearTimeout(timer);signal.removeEventListener("abort",stop);}
  if(!more.trim()&&question&&!signal.aborted)show("\n\n"+question);
}

// A hint about the tone for everyday messages.
const ANGRY=/\b(?:wtf|fuck\w*|bullsh\w+|pissed|furious|angry|so mad|fed up|sick of|useless|(?:you|this|it) sucks?|hate (?:this|you|it)|piece of (?:shit|crap|trash)|shut up|stupid (?:ai|app|bot)|estoy harto|enojad[oa]|mierda|putain|enerve|porra|scheisse)\b/;
const SAD=/\b(?:(?:i'?m|im|i am|i feel|feeling|been|so) (?:\w+ ){0,2}(?:sad|down|lonely|alone|heartbroken|depressed|hopeless|empty|crying|hurt|miserable|worthless)|(?:broke up with me|dumped me|cheated on me|passed away|i miss (?:him|her|them|my))|my (?:\w+ )?(?:mom|dad|mum|dog|cat|grandma|grandpa|friend|brother|sister) died|estoy triste|me siento (?:solo|sola|mal|triste)|je suis triste|estou triste|ich bin traurig|ik ben verdrietig)\b/;
export function mood(message){
  const text=plain(String(message||"").slice(0,1500)),letters=String(message||"").replace(/[^\p{L}]/gu,"");
  if(SAD.test(text))return "\n\nThey sound sad or hurt right now: be warm and gentle, no jokes, listen first.";
  return ANGRY.test(text)||letters.length>14&&letters===letters.toUpperCase()&&letters!==letters.toLowerCase()?"\n\nThey sound angry or frustrated right now: stay calm and kind, don't defend yourself, help with the problem first. Then cheer them up with one short, clever, really funny joke about the situation, in their own way of talking, never about them. Leave the joke out when it is about something serious such as illness, loss, violence or money trouble, or when jokes are not wanted.":"";
}
