// Finds every text of the interface in app/index.html and app/*.js, so that it can be translated.
// Run from xeroyo-ai with: node tests/texts.cjs          checks the translations and lists what is missing
//                          node tests/texts.cjs --write  also renews app/i18n-texts.js (run it after adding texts)
const fs=require('node:fs'),{spawnSync}=require('node:child_process'),{pathToFileURL}=require('node:url'),path=require('node:path');
if(!process.execArgv.includes('--expose-internals')){
  process.exitCode=spawnSync(process.execPath,['--expose-internals','--no-warnings',__filename,...process.argv.slice(2)],{stdio:'inherit'}).status;
  return;
}
const acorn=require('internal/deps/acorn/acorn/dist/acorn');
// These files hold prompts, data or generated code. Their texts are not on the screen.
const SKIP=/^(?:brain|research|kit|features|sw|call-mic|i18n.*|languages|calculator|streams|merge|remember|connection|care|project|explore\/(?:chess-worker|trivia-set))\.js$/;
// Greetings are put together in app.js, and these two are for the AI or for developers.
const DROP=/^(?:Xeroyo(?: AI.*)?$|Ctrl \w$|\S+@\S+$|Good \{1\}, |\{1\} photos? selected$|[A-Z][a-z]+[A-Z]\w*Error$|[A-Z][a-z]+Error$|(?:.* )?Transcribe this|The user asked for this picture|One paragraph in English|This message needs current information|It opens as soon|Open a part of the Xeroyo|The picture is on the user|There is no such|(?:YouTube video|Title|Book|GitHub repository \{1\}): |Text of the page|NOT AVAILABLE|(?:Issue|Pull request) #|File \{1\} of|Files in |This is a video of|The user already|\. It holds|first\|second|of \{1\}$|Its colours and layout|The edited picture is on|Error: |Be (?:a patient|businesslike|playful|relaxed)|Talk like an old|Local date and time|Only for delete|What to remind them|What it is for, one|One (?:clear step|useful tip|sentence)|Short title$|Short name$|The (?:id|material is|recipe card is|workout is|one correct)|There is no reminder|Use (?:safe cooking|only facts)|Write in |When (?:you correct|a process)|Finish every answer|Keep (?:kept|using headings|writing in|the tone of)|Kept\\. |Not kept|Passwords and codes|A plausible wrong|Of two answers|Do exactly what|That (?:query contains|language is not in)|Name of the dish$|No results\. Try other words|Current weather and|Make a picture and show|The user already has the answer)/;
// Texts that the walk below can't see, because they are chosen or put together somewhere else.
const EXTRA={'i18n.js':['The AI translated the app. It can contain mistakes.','The AI can’t translate right now, so parts of the app stay in English until you open it again.'],'chats.js':['Today','Yesterday','Earlier','Pinned','Projects'],'look.js':['Coral','Amber','Sage','Sky','Lilac','Rose','Normal','Large','Largest'],
  'gallery.js':['All','Made by Xeroyo','Attached by you'],'explore/writing.js':['Tone','Length'],'explore/bricks.js':['{1} points','Wall {1}','{1} lives · best {2}','{1} life · best {2}'],'explore/character.js':['The same PIN again'],
  'explore/games.js':['Mixed','Science','Space','Geography','History','Arts','Nature','king','queen','rook','bishop','knight','pawn'],'explore/reminders.js':['Tomorrow'],'think.js':['Deep think','Takes longer, checks its own answer','Deep research','Reads many pages, writes a report'],
  'deep.js':['Planned {1} searches','Searched “{1}”: {2} results','Found nothing for “{1}”','Couldn’t open {1}','Comparing {1} sources','Compared {1} sources']};
// Of these only the steps on the screen, the rest is written for the AI.
const STEPS=/^(?:think|deep)\.js$/;
const found=new Map(); // text -> file
const names={amp:'&',lt:'<',gt:'>',quot:'"','#39':"'",nbsp:' '};
function add(text,file){
  text=text.replace(/&(amp|lt|gt|quot|#39|nbsp);/g,(_,n)=>names[n]).replace(/\s+/g,' ').trim();
  let n=0;text=text.replace(/\{\w*\}/g,()=>'{'+(++n)+'}');
  const words=text.replace(/\{\d+\}/g,'');
  if(!/[A-Za-z]{2}/.test(words)||DROP.test(text)||text.length>700||/^[a-z\d_.:/#-]+$/.test(text)||/https?:|[{}<>=]{2}|=>|@media/.test(words)||/^[^A-Za-z]*(?:px|ms|kb|mb|em)\b/i.test(words))return;
  if(!found.has(text))found.set(text,file);
}
const fromHtml=(html,file)=>{
  html=html.replace(/<(script|style|noscript|title)[\s\S]*?<\/\1>|<!--[\s\S]*?-->/g,'');
  for(const m of html.matchAll(/>([^<>]+)(?=<|$)/g))add(m[1],file);
  for(const m of html.matchAll(/\s(?:placeholder|aria-label|title|alt|data-prompt)="([^"]+)"/g))add(m[1],file);
};
// What an expression can say: "Delete "+n+" chats" becomes "Delete {} chats", a?"x":"y" becomes both.
function says(n){
  if(!n)return [''];
  if(n.type==='CallExpression'&&/^icon$/.test(n.callee.name||n.callee.property?.name))return ['<svg></svg>'];
  if(n.type==='Literal')return [typeof n.value==='string'?n.value:'{}'];
  if(n.type==='TemplateLiteral'){let out=[n.quasis[0].value.cooked];n.expressions.forEach((e,i)=>{const v=says(e);out=out.flatMap(a=>v.map(b=>a+b+n.quasis[i+1].value.cooked)).slice(0,24);});return out;}
  if(n.type==='BinaryExpression'&&n.operator==='+'){const b=says(n.right);return says(n.left).flatMap(x=>b.map(y=>x+y)).slice(0,24);}
  if(n.type==='ConditionalExpression')return [...says(n.consequent),...says(n.alternate)];
  if(n.type==='LogicalExpression'){const b=says(n.right);return n.operator==='&&'?b:[...says(n.left),...b];}
  if(n.type==='MemberExpression'&&n.object.type==='ObjectExpression')return n.object.properties.flatMap(p=>says(p.value));
  return ['{}'];
}
const PROPS=/^(?:title|text|label|help|section|placeholder|notice|problem|heading|note|empty|hint|yes|no|button|name|group|detail|question|first)$/;
const CALLS=/^(?:toast|ask|fail|trouble|step|say|notify|notice|done|t|Error|put|warn|status|tell|confirm|Option|DOMException|append|button|tile|head|choice|chip|working)$/;
const SETS=/^(?:textContent|innerText|placeholder|title|ariaLabel|alt|notice|problem|content)$/;
function walk(n,file,dead){
  if(!n||typeof n!=='object')return;
  if(Array.isArray(n))return n.forEach(x=>walk(x,file,dead));
  if(!n.type)return;
  if(n.type==='Property'&&/^(?:description|parameters|instructions)$/.test(n.key.name||n.key.value||''))return; // for the AI
  if(dead==='steps'){
    if(n.type==='CallExpression'&&/^(?:step|first|second|last|plan|done|gaps|compare|writing|toast)$/.test(n.callee.name||n.callee.property?.name))n.arguments.forEach(a=>says(a).forEach(s=>add(s,file)));
    for(const k in n)if(k!=='type'&&typeof n[k]==='object')walk(n[k],file,dead);
    return;
  }
  const take=(e,loose)=>says(e).forEach(s=>{if(/<[a-z/]/i.test(s))fromHtml('>'+s,file);else if(loose||/^[A-Z“\d{].*[a-z]/.test(s.trim()))add(s,file);});
  if((n.type==='CallExpression'||n.type==='NewExpression')){
    const name=n.callee.name||n.callee.property?.name;
    if(/^(?:setAttribute)$/.test(name)&&/^(?:aria-label|title|placeholder)$/.test(n.arguments[0]?.value))take(n.arguments[1]);
    else if(CALLS.test(name))n.arguments.forEach(a=>take(a,name==='t'));
  }else if(n.type==='AssignmentExpression'&&SETS.test(n.left.property?.name||n.left.name||''))take(n.right);
  else if(n.type==='AssignmentExpression'&&/^(?:innerHTML|outerHTML)$/.test(n.left.property?.name||''))take(n.right,true);
  // Lists of choices, such as const TONES={same:"Keep my tone"}.
  else if(n.type==='VariableDeclarator'&&/^[A-Z_]{4,}$/.test(n.id.name)&&/Object|Array/.test(n.init?.type)){
    const each=x=>{if(!x||typeof x!=='object')return;if(Array.isArray(x))return x.forEach(each);if(x.type==='Literal')take(x);else for(const k of ['elements','properties','value'])if(typeof x[k]==='object')each(x[k]);};each(n.init);
  }
  // The exercises: one per line, name|muscles|level|needs|how.
  else if(n.type==='TemplateLiteral'&&!n.expressions.length&&/^[^|\n]+(?:\|[^|\n]*){4}\n/.test(n.quasis[0].value.cooked))
    n.quasis[0].value.cooked.split('\n').forEach(l=>{const v=l.split('|');[v[0],v[4]].forEach(s=>s&&add(s,file));});
  else if(n.type==='Property'&&!dead&&PROPS.test(n.key.name||n.key.value||''))take(n.value);
  else if((n.type==='TemplateLiteral'||n.type==='BinaryExpression'||n.type==='Literal'&&typeof n.value==='string')){
    const all=says(n);
    if(all.some(s=>/<[a-z][^>]*>/i.test(s)))all.forEach(s=>fromHtml('>'+s,file));
    // A whole sentence is nearly always for people.
    else if(n.type==='Literal')all.forEach(s=>{if(/^[A-Z][^\n{}<>]* [^\n{}<>]*[.!?…]$/.test(s)&&s.length<260)add(s,file);});
  }
  for(const k in n)if(k!=='type'&&typeof n[k]==='object')walk(n[k],file,dead);
}
(async()=>{
  fromHtml(fs.readFileSync('app/index.html','utf8').replace(/[\s\S]*<body>/,''),'index.html');
  for(const file of [...fs.readdirSync('app'),...fs.readdirSync('app/explore').map(f=>'explore/'+f)].filter(f=>/\.js$/.test(f)&&!SKIP.test(f)).sort()){
    // tools.js describes its tools to the AI. Those texts are not on the screen.
    walk(acorn.parse(fs.readFileSync('app/'+file,'utf8'),{ecmaVersion:'latest',sourceType:'module'}),file,STEPS.test(file)?'steps':file==='tools.js');
  }
  for(const file in EXTRA)EXTRA[file].forEach(text=>found.has(text)||found.set(text,file));
  if(process.argv.includes('--list')){for(const [t,f] of found)console.log(f+'\t'+t);return;}
  for(const text of ['Good morning, {1}','Good afternoon, {1}','Good evening, {1}'])found.set(text,'app.js');
  const {default:raw,LANGS}=await import(pathToFileURL(path.resolve('app/i18n-table.js')));
  const table=new Map();let wrong=0;
  const marks=s=>(s.match(/\{\d+\}/g)||[]).sort().join();
  for(const line of raw.trim().split('\n')){
    const [en,...rest]=line.split('|');
    const why=table.has(en)?'is there twice':rest.length!==LANGS.length?'has '+rest.length+' of '+LANGS.length+' languages':rest.some(x=>!x.trim())?'has an empty translation':rest.some(x=>marks(x)!==marks(en))?'lost a {number}':'';
    if(why){wrong++;console.log('FAIL "'+en+'" '+why);}
    table.set(en,rest);
  }
  const now=[...found.keys()].filter(t=>!table.has(t)).sort(),file='app/i18n-texts.js';
  const out='// Written by tests/texts.cjs --write. Every text of the app that i18n-table.js does not have: the AI translates these once.\nexport default '+JSON.stringify(now,null,0).replace(/","/g,'",\n"')+';\n';
  if(process.argv.includes('--write'))fs.writeFileSync(file,out);
  const old=fs.existsSync(file)?fs.readFileSync(file,'utf8'):'';
  if(process.argv.includes('--missing'))now.forEach(t=>console.log('     '+found.get(t)+': '+t));
  const unused=[...table.keys()].filter(t=>!found.has(t));
  console.log((wrong?'FAIL ':'PASS ')+table.size+' texts are built in for '+LANGS.length+' languages, '+now.length+' more are translated by the AI on first use'+(process.argv.includes('--missing')?'':' (--missing lists them)'));
  if(unused.length)console.log('NOTE no longer found in the app: '+unused.join(' | '));
  if(old!==out)console.log('NOTE app/i18n-texts.js is out of date. Run: node tests/texts.cjs --write');
  if(wrong)process.exitCode=1;
})();
