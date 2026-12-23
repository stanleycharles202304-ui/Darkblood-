// Chess: complete rules and an opponent that runs on the device. Written for Xeroyo.
// Board: 128 squares (0x88). square = rank*16+file, rank 0 is White's first rank.
// Pieces: 1 pawn, 2 knight, 3 bishop, 4 rook, 5 queen, 6 king. Black is negative.
const N=[31,33,14,18,-31,-33,-14,-18],B=[15,17,-15,-17],R=[1,-1,16,-16],K=[...B,...R];
const STEPS=[,,N,B,R,K,K],LETTERS=" PNBRQK";
export const START="rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
export const square=s=>"abcdefgh".indexOf(s[0])+16*(s[1]-1);
export const name=s=>"abcdefgh"[s&7]+((s>>4)+1);
// A move is one number: from | to<<7 | promotion<<14 | en passant<<17 | castling<<18 | double step<<19
export const from=m=>m&127,to=m=>m>>7&127,promotion=m=>m>>14&7;
export const code=m=>name(from(m))+name(to(m))+(promotion(m)?" nbrq"[promotion(m)-1]:"");

export class Position{
  constructor(fen=START){
    this.b=new Int8Array(128);this.kings=[0,0];this.past=[];
    const [rows,turn,castle,ep,half]=fen.split(" ");
    rows.split("/").forEach((row,i)=>{let f=0;for(const c of row){if(c>="1"&&c<="8"){f+=+c;continue;}
      const p=LETTERS.indexOf(c.toUpperCase()),s=(7-i)*16+f++;this.b[s]=c===c.toUpperCase()?p:-p;if(p===6)this.kings[this.b[s]>0?0:1]=s;}});
    this.turn=turn==="w"?1:-1;this.castle=[..."KQkq"].reduce((n,c,i)=>n|(castle.includes(c)?1<<i:0),0);
    this.ep=ep&&ep!=="-"?square(ep):-1;this.half=+half||0;
  }
  attacked(s,by){
    const b=this.b;
    for(const d of [15,17]){const o=s-d*by;if(!(o&0x88)&&b[o]===by)return true;}
    for(const d of N){const o=s+d;if(!(o&0x88)&&b[o]===2*by)return true;}
    for(let i=0;i<8;i++){
      const d=K[i];let o=s+d;
      if(!(o&0x88)&&b[o]===6*by)return true;
      while(!(o&0x88)){const p=b[o];if(p){if(p===5*by||p===(i<4?3:4)*by)return true;break;}o+=d;}
    }
    return false;
  }
  check(side=this.turn){return this.attacked(this.kings[side>0?0:1],-side);}
  // Moves that may still leave the own king in check.
  moves(captures=false){
    const out=[],{b,turn}=this,add=(f,t,more=0)=>out.push(f|t<<7|more);
    for(let s=0;s<128;s++){
      if(s&0x88){s+=7;continue;}
      const p=b[s]*turn;if(p<=0)continue;
      if(p===1){
        const up=16*turn,last=turn>0?7:0,put=(t,more=0)=>{if(t>>4===last)for(const q of [5,2,4,3])add(s,t,q<<14);else add(s,t,more);};
        let t=s+up;
        if(!(t&0x88)&&!b[t]&&(!captures||t>>4===last)){put(t);if(!captures&&s>>4===(turn>0?1:6)&&!b[t+up])add(s,t+up,1<<19);}
        for(const d of [up-1,up+1]){t=s+d;if(t&0x88)continue;if(b[t]*turn<0)put(t);else if(t===this.ep&&!b[t])add(s,t,1<<17);}
        continue;
      }
      for(const d of STEPS[p]){
        let t=s+d;
        while(!(t&0x88)){
          const q=b[t]*turn;
          if(q>0)break;
          if(q<0||!captures)add(s,t);
          if(q<0||p===2||p===6)break;
          t+=d;
        }
      }
      if(p===6&&!captures){
        const rights=turn>0?this.castle&3:this.castle>>2;
        if(rights&&!this.attacked(s,-turn)){
          if(rights&1&&!b[s+1]&&!b[s+2]&&!this.attacked(s+1,-turn))add(s,s+2,1<<18);
          if(rights&2&&!b[s-1]&&!b[s-2]&&!b[s-3]&&!this.attacked(s-1,-turn))add(s,s-2,1<<18);
        }
      }
    }
    return out;
  }
  // Plays a move. Returns false, with nothing changed, when it leaves the own king in check.
  play(m){
    const {b,turn}=this,f=from(m),t=to(m),p=b[f],taken=m>>17&1?-turn:b[t];
    this.past.push([m,taken,this.castle,this.ep,this.half]);
    b[f]=0;b[t]=promotion(m)?promotion(m)*turn:p;
    if(m>>17&1)b[t-16*turn]=0;
    if(p===6*turn){
      this.kings[turn>0?0:1]=t;this.castle&=turn>0?12:3;
      if(m>>18&1){const [r,q]=t>f?[f+3,f+1]:[f-4,f-1];b[q]=b[r];b[r]=0;}
    }
    for(const s of [f,t])this.castle&=s===0?~2:s===7?~1:s===112?~8:s===119?~4:15;
    this.ep=m>>19&1?f+16*turn:-1;this.half=taken||p===turn?0:this.half+1;this.turn=-turn;
    if(this.attacked(this.kings[turn>0?0:1],-turn)){this.undo();return false;}
    return true;
  }
  undo(){
    const [m,taken,castle,ep,half]=this.past.pop(),{b}=this,turn=this.turn=-this.turn,f=from(m),t=to(m);
    b[f]=promotion(m)?turn:b[t];
    if(m>>17&1){b[t]=0;b[t-16*turn]=-turn;}else b[t]=taken;
    if(b[f]===6*turn){this.kings[turn>0?0:1]=f;if(m>>18&1){const [r,q]=t>f?[f+3,f+1]:[f-4,f-1];b[r]=b[q];b[q]=0;}}
    this.castle=castle;this.ep=ep;this.half=half;
  }
  legal(){return this.moves().filter(m=>this.play(m)&&(this.undo(),true));}
  // The same position means: pieces, turn, castling and an en passant capture that is really possible.
  key(){
    let ep=-1;
    if(this.ep>=0&&this.moves(true).some(m=>m>>17&1&&this.play(m)&&(this.undo(),true)))ep=this.ep;
    return this.b.join("")+this.turn+"/"+this.castle+"/"+ep;
  }
  // Neither side can ever give mate.
  bare(){
    const minor=[];
    for(let s=0;s<128;s++){if(s&0x88){s+=7;continue;}const p=Math.abs(this.b[s]);if(!p||p===6)continue;if(p!==2&&p!==3)return false;minor.push([p,(s>>4)+(s&7)&1]);}
    return minor.length<2||minor.every(([p,c])=>p===3&&c===minor[0][1]);
  }
}
// The whole game from its list of moves ("e2e4"), with the result.
export function game(list,start=START){
  const p=new Position(start),seen=new Map(),notes=[];
  const count=()=>{const k=p.key(),n=(seen.get(k)||0)+1;seen.set(k,n);return n;};
  let times=count();
  for(const c of list){
    const m=p.legal().find(m=>code(m)===c);
    if(m===undefined)return null;
    notes.push(notation(p,m));p.play(m);times=count();
  }
  const legal=p.legal(),check=p.check();
  const over=!legal.length?(check?"checkmate":"stalemate"):p.bare()?"material":p.half>=100?"fifty":times>=3?"repetition":"";
  return {p,legal,check,over,notes,seen};
}
export function notation(p,m){
  const piece=Math.abs(p.b[from(m)]),takes=p.b[to(m)]||m>>17&1;let s;
  if(m>>18&1)s=to(m)>from(m)?"O-O":"O-O-O";
  else if(piece===1)s=(takes?name(from(m))[0]+"x":"")+name(to(m))+(promotion(m)?"="+LETTERS[promotion(m)]:"");
  else{
    const same=p.legal().filter(o=>o!==m&&to(o)===to(m)&&Math.abs(p.b[from(o)])===piece).map(from),f=from(m);
    const own=!same.length?"":same.every(o=>(o&7)!==(f&7))?name(f)[0]:same.every(o=>o>>4!==f>>4)?name(f)[1]:name(f);
    s=LETTERS[piece]+own+(takes?"x":"")+name(to(m));
  }
  p.play(m);
  if(p.check())s+=p.legal().length?"+":"#";
  p.undo();return s;
}

// ---------------------------------------------------------------- the opponent
const VALUE=[0,100,320,330,500,900,0];
// Where pieces like to stand, seen from White, eighth rank first. Endgame table for the king.
const TABLES={
  1:"0 0 0 0 0 0 0 0 60 60 60 60 60 60 60 60 20 22 28 36 36 28 22 20 8 8 14 28 28 14 8 8 2 2 10 24 24 6 2 2 4 -2 -4 6 6 -10 -2 4 4 8 8 -22 -22 10 8 4 0 0 0 0 0 0 0 0",
  2:"-50 -40 -30 -30 -30 -30 -40 -50 -40 -20 0 2 2 0 -20 -40 -30 4 14 18 18 14 4 -30 -28 6 18 24 24 18 6 -28 -28 2 16 22 22 16 2 -28 -30 4 12 14 14 12 4 -30 -40 -20 0 6 6 0 -20 -40 -50 -36 -30 -28 -28 -30 -36 -50",
  3:"-20 -10 -10 -10 -10 -10 -10 -20 -10 0 0 0 0 0 0 -10 -10 2 6 10 10 6 2 -10 -10 6 8 12 12 8 6 -10 -10 2 12 12 12 12 2 -10 -10 10 10 10 10 10 10 -10 -10 8 2 2 2 2 8 -10 -20 -10 -14 -10 -10 -14 -10 -20",
  4:"0 0 2 4 4 2 0 0 10 14 14 14 14 14 14 10 -4 0 0 2 2 0 0 -4 -4 0 0 2 2 0 0 -4 -4 0 0 2 2 0 0 -4 -4 0 0 2 2 0 0 -4 -4 0 0 2 2 0 0 -4 -2 -2 4 10 10 6 -2 -2",
  5:"-20 -10 -10 -5 -5 -10 -10 -20 -10 0 0 0 0 0 0 -10 -10 0 4 4 4 4 0 -10 -5 0 4 6 6 4 0 -5 -5 0 4 6 6 4 0 -5 -10 4 4 4 4 4 0 -10 -10 0 4 2 2 0 0 -10 -20 -10 -10 0 -5 -10 -10 -20",
  6:"-40 -50 -50 -60 -60 -50 -50 -40 -40 -50 -50 -60 -60 -50 -50 -40 -40 -50 -50 -60 -60 -50 -50 -40 -40 -50 -50 -60 -60 -50 -50 -40 -30 -40 -40 -50 -50 -40 -40 -30 -14 -24 -28 -30 -30 -28 -24 -14 14 14 -6 -14 -14 -6 14 14 18 30 14 -6 0 8 32 20",
  7:"-50 -36 -26 -20 -20 -26 -36 -50 -30 -12 0 6 6 0 -12 -30 -24 4 22 30 30 22 4 -24 -24 4 30 38 38 30 4 -24 -26 0 28 36 36 28 0 -26 -28 -6 16 24 24 16 -6 -28 -34 -20 0 4 4 0 -20 -34 -50 -34 -26 -26 -26 -26 -34 -50"
};
const PLACE={};
for(const k in TABLES){const v=TABLES[k].split(" ").map(Number);PLACE[k]=new Int16Array(128);for(let r=0;r<8;r++)for(let f=0;f<8;f++)PLACE[k][r*16+f]=v[(7-r)*8+f];}
function judge(p){
  const {b}=p;let score=0,force=0,bishops=[0,0];
  const files=[new Int8Array(8),new Int8Array(8)];
  for(let s=0;s<128;s++){
    if(s&0x88){s+=7;continue;}
    const q=b[s];if(!q)continue;
    const k=q>0?q:-q,side=q>0?1:-1,at=q>0?s:s^112;
    if(k===6)continue;
    score+=side*(VALUE[k]+PLACE[k][at]);
    if(k===1)files[q>0?0:1][s&7]++;else force+=VALUE[k];
    if(k===3)bishops[q>0?0:1]++;
  }
  if(bishops[0]>1)score+=30;if(bishops[1]>1)score-=30;
  for(let c=0;c<2;c++)for(let f=0;f<8;f++){const n=files[c][f];if(n){const alone=!(files[c][f-1]||files[c][f+1]);score-=(c?-1:1)*((n-1)*14+(alone?12:0));}}
  // Passed pawns, and rooks on open files.
  for(let s=0;s<128;s++){
    if(s&0x88){s+=7;continue;}
    const q=b[s];
    if(q===4||q===-4){const f=s&7;if(!files[q>0?0:1][f])score+=(q>0?1:-1)*(files[q>0?1:0][f]?10:20);}
    else if(q===1||q===-1){
      let free=true;
      for(let t=s+16*q;free&&!(t&0x88);t+=16*q)for(const d of [-1,0,1])if(!(t+d&0x88)&&b[t+d]===-q)free=false;
      if(free){const r=q>0?s>>4:7-(s>>4);score+=q*[0,6,10,20,38,66,100,0][r];}
    }
  }
  const late=Math.max(0,Math.min(1,(3200-force)/2400)),[w,k]=p.kings;
  score+=Math.round((PLACE[6][w]-PLACE[6][k^112])*(1-late)+(PLACE[7][w]-PLACE[7][k^112])*late);
  // With a won endgame, drive the lone king to the edge and bring the own king near.
  if(late>.6&&Math.abs(score)>350){
    const won=score>0?1:-1,[mine,other]=won>0?[w,k]:[k,w],edge=Math.max(Math.abs((other&7)*2-7),Math.abs((other>>4)*2-7));
    score+=won*(edge*7+(14-Math.abs((mine&7)-(other&7))-Math.abs((mine>>4)-(other>>4)))*5);
  }
  return score*p.turn;
}
const MATE=30000;
class Search{
  constructor(p,ms,seen){this.p=p;this.end=performance.now()+ms;this.nodes=0;this.seen=seen;this.killers=[];this.history=new Int32Array(1<<14);}
  tick(){if((++this.nodes&1023)===0&&performance.now()>this.end)throw this;}
  order(list,ply,first){
    const b=this.p.b,kill=this.killers[ply];
    const rate=m=>{const v=VALUE[Math.abs(b[to(m)])]||(m>>17&1?100:0);return m===first?1e9:v?1e6+v*10-VALUE[Math.abs(b[from(m)])]/10:promotion(m)===5?9e5:m===kill?8e5:this.history[m&16383];};
    return list.map(m=>[rate(m),m]).sort((x,y)=>y[0]-x[0]).map(x=>x[1]);
  }
  calm(alpha,beta,ply){
    this.tick();
    const check=ply<4&&this.p.check(),still=check?-MATE:judge(this.p);
    if(still>=beta)return beta;
    if(still>alpha)alpha=still;
    let any=false;
    for(const m of this.order(this.p.moves(!check),99)){
      if(!check&&still+VALUE[Math.abs(this.p.b[to(m)])]+(promotion(m)?800:0)+200<alpha)continue;
      if(!this.p.play(m))continue;
      any=true;const v=-this.calm(-beta,-alpha,ply+1);this.p.undo();
      if(v>=beta)return beta;
      if(v>alpha)alpha=v;
    }
    return check&&!any?-MATE+50:alpha;
  }
  look(depth,alpha,beta,ply,quiet=false){
    const p=this.p,check=p.check();
    if(check)depth++;
    if(depth<=0)return this.calm(alpha,beta,0);
    this.tick();
    if(p.half>=100||p.bare())return 0;
    // Passing the turn: if that is still too good, the position is won enough.
    if(!check&&!quiet&&depth>=3&&judge(p)>=beta&&this.pieces()){
      const ep=p.ep;p.ep=-1;p.turn=-p.turn;
      let v;try{v=-this.look(depth-3,-beta,-beta+1,ply+1,true);}finally{p.turn=-p.turn;p.ep=ep;}
      if(v>=beta)return beta;
    }
    let any=0;
    for(const m of this.order(p.moves(),ply)){
      const takes=p.b[to(m)]||m>>17&1;
      if(!p.play(m))continue;
      any++;let v;
      try{
        // Late quiet moves get a shorter look first.
        if(any>4&&depth>=3&&!takes&&!check&&!promotion(m)){v=-this.look(depth-2,-alpha-1,-alpha,ply+1);if(v>alpha)v=-this.look(depth-1,-beta,-alpha,ply+1);}
        else v=-this.look(depth-1,-beta,-alpha,ply+1);
      }finally{p.undo();}
      if(v>=beta){if(!takes){this.killers[ply]=m;this.history[m&16383]+=depth*depth;}return beta;}
      if(v>alpha)alpha=v;
    }
    return any?alpha:check?-MATE+ply:0;
  }
  pieces(){for(let s=0;s<128;s++){if(s&0x88){s+=7;continue;}const q=this.p.b[s]*this.p.turn;if(q>1&&q<6)return true;}return false;}
  // The best move with its score. Deeper and deeper until the time is up.
  root(max){
    const p=this.p;let list=p.legal(),best=list[0],value=-Infinity;
    const again=new Set(list.filter(m=>{p.play(m);const k=this.seen?.get(p.key());p.undo();return k;}));
    for(let depth=1;depth<=max;depth++){
      let alpha=-Infinity,top=best;const start=p.past.length;
      try{
        for(const m of this.order(list,0,best)){
          p.play(m);
          const v=again.has(m)?0:-this.look(depth-1,-MATE*2,alpha===-Infinity?MATE*2:-alpha,1);
          p.undo();
          if(v>alpha){alpha=v;top=m;}
        }
      }catch(e){if(e!==this)throw e;while(p.past.length>start)p.undo();
        if(top!==best&&alpha>-Infinity&&alpha>=value-30)best=top;break;}
      best=top;value=alpha;this.depth=depth;
      if(Math.abs(alpha)>MATE-100)break;
    }
    return best;
  }
}
// level: "easy", "medium" or "hard". moves: the game so far. Returns a move such as "e7e5".
export function best(moves,level,ms=1100,start=START){
  const g=game(moves,start);
  if(!g||g.over)return null;
  const {p,legal,seen}=g;
  if(level==="hard")return code(new Search(p,ms,seen).root(40));
  // Weaker levels see less far and misjudge a little. Easy also overlooks things.
  const easy=level==="easy",depth=easy?0:2,blur=easy?170:36,search=new Search(p,easy?300:1500,seen);
  if(easy&&Math.random()<.18)return code(legal[Math.floor(Math.random()*legal.length)]);
  let top=legal[0],value=-Infinity;const base=p.past.length;
  for(const m of legal){
    let v;p.play(m);
    try{v=easy?-judge(p):-search.look(depth-1,-MATE*2,MATE*2,1);}catch(e){if(e!==search)throw e;while(p.past.length>base+1)p.undo();v=-judge(p);}
    if(!p.legal().length)v=p.check()?MATE:0;
    p.undo();
    v+=(Math.random()-.5)*2*blur;
    if(v>value){value=v;top=m;}
  }
  return code(top);
}
