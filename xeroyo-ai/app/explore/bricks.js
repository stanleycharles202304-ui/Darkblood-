// Bricks at dusk: move the paddle, clear the wall, catch the lights. The round is kept when you leave.
import {kit} from "../kit.js";
import {button,clicks,beep} from "./ui.js";
const W=360,H=460,COLS=8,ROW=17,GAP=4,SIDE=12,TOP=44,BW=(W-SIDE*2-GAP*(COLS-1))/COLS,PADDLE=420;
const COLORS=["#ffd9a0","#ffb98c","#ff9478","#e9788a","#b56fa3","#7d6fb3"];
// Each wall is drawn with rows of 8: 0 empty, 1 one hit, 2 two hits.
const WALLS=[["11111111","11111111","11111111","11111111"],["10011001","11111111","12222221","11111111","00111100"],["22000022","12200221","11222211","01122110","00122100"],["12121212","21212121","12121212","21212121","12121212"],["22222222","21111112","21000012","21011012","22222222"]];
let view,canvas,pen,frame=0,g,keys={},last=0;
const store=()=>kit.data("bricks",{best:0,round:null});
const start=(level=0,score=0,lives=3)=>({level,score,lives,old:store().best,wall:WALLS[level%WALLS.length].join("").split("").map(Number)});
const speed=()=>205+g.level*16;
export function openBricks(){
  if(!view){
    view=kit.dialog({id:"bricks",title:"Bricks at dusk",html:`<div class="x-bricks"><div class="x-hud"><span data-hud="score"></span><span data-hud="level"></span><span data-hud="lives"></span></div>
      <div class="x-play-area"><canvas aria-label="Game: move the paddle with a finger, the mouse or the arrow keys" tabindex="0"></canvas><div class="x-cover"><h3></h3><p></p>${button("go","Play",{main:true,icon:"play"})}</div></div>
      <div class="x-buttons">${button("pause","Pause",{icon:"pause"})}${button("new","Start over",{icon:"rotate-ccw"})}</div></div>`});
    canvas=view.el.querySelector("canvas");pen=canvas.getContext("2d");
    clicks(view.el,{go,pause:()=>pause("Paused","Your round is kept."),new:()=>{g={...start(),...rest()};save();pause("New round","Clear the wall. Catch a falling light for a wider paddle or an extra ball.");}});
    const aim=e=>{const r=canvas.getBoundingClientRect();g.x=Math.max(g.w/2,Math.min(W-g.w/2,(e.clientX-r.left)/r.width*W));};
    canvas.onpointerdown=e=>{if(!frame)return;canvas.setPointerCapture?.(e.pointerId);aim(e);launch();};
    canvas.onpointermove=e=>{if(frame&&(e.pointerType==="mouse"||e.buttons))aim(e);};
    view.el.addEventListener("keydown",e=>{if(["ArrowLeft","ArrowRight"].includes(e.key)){keys[e.key]=true;e.preventDefault();}else if(e.key===" "&&!e.target.matches("button")){e.preventDefault();frame?launch():go();}});
    view.el.addEventListener("keyup",e=>{delete keys[e.key];});
    view.el.addEventListener("close",stop);
    document.addEventListener("visibilitychange",()=>{if(document.hidden&&frame)pause("Paused","Your round is kept.");});
    new ResizeObserver(size).observe(canvas);
  }
  const old=store().round,ok=old&&Array.isArray(old.wall)&&old.wall.length;
  g={...(ok?old:start()),...rest()};
  view.open();size();pause(ok?"Welcome back":"Bricks at dusk",ok?"Go on with wall "+(g.level+1)+".":"Clear the wall. Catch a falling light for a wider paddle or an extra ball.",ok?"Resume":"Play");
}
const rest=()=>({x:W/2,w:66,wide:0,balls:[{x:W/2,y:PADDLE-7,vx:0,vy:0}],lights:[],sparks:[],stuck:true});
function save(){const {level,score,lives,wall,old}=g,s=store();s.best=Math.max(s.best,score);s.round=lives>0?{level,score,lives,wall,old}:null;kit.persist();}
function size(){const r=canvas.clientWidth,d=Math.min(3,devicePixelRatio||1);if(!r)return;canvas.width=Math.round(r*d);canvas.height=Math.round(r*d*H/W);pen.setTransform(r*d/W,0,0,r*d/W,0,0);if(g)draw();}
function hud(){for(const [k,v] of [["score",g.score+" points"],["level","Wall "+(g.level+1)],["lives",g.lives+(g.lives===1?" life":" lives")+" · best "+Math.max(store().best,g.score)]])view.el.querySelector(`[data-hud=${k}]`).textContent=v;}
function pause(title,text,label="Go on"){
  cancelAnimationFrame(frame);frame=0;
  const c=view.el.querySelector(".x-cover");c.hidden=false;c.querySelector("h3").textContent=title;c.querySelector("p").textContent=text;c.querySelector("button").lastChild.textContent=label;
  view.el.querySelector("[data-do=pause]").disabled=true;hud();draw();save();if(view.el.open)c.querySelector("button").focus({preventScroll:true});
}
function stop(){if(frame){cancelAnimationFrame(frame);frame=0;}save();}
function go(){
  if(g.lives<=0)g={...start(),...rest()};
  view.el.querySelector(".x-cover").hidden=true;view.el.querySelector("[data-do=pause]").disabled=false;canvas.focus({preventScroll:true});
  last=0;frame=requestAnimationFrame(loop);
}
function launch(){if(!g.stuck)return;g.stuck=false;const a=(Math.random()-.5)*.8,b=g.balls[0];b.vx=Math.sin(a)*speed();b.vy=-Math.cos(a)*speed();}
function loop(t){
  const spent=Math.min(.05,last?(t-last)/1000:0);last=t;
  for(let left=spent;left>0;left-=.006){if(!step(Math.min(.006,left)))return;}
  draw();hud();frame=requestAnimationFrame(loop);
}
function step(dt){
  const push=(keys.ArrowRight?1:0)-(keys.ArrowLeft?1:0);
  g.x=Math.max(g.w/2,Math.min(W-g.w/2,g.x+push*430*dt));
  if(g.wide>0&&(g.wide-=dt)<=0)g.w=66;
  if(g.stuck){g.balls[0].x=g.x;g.balls[0].y=PADDLE-7;}
  for(const b of g.stuck?[]:g.balls){
    b.x+=b.vx*dt;b.y+=b.vy*dt;
    if(b.x<6&&b.vx<0||b.x>W-6&&b.vx>0)b.vx=-b.vx;
    if(b.y<6&&b.vy<0)b.vy=-b.vy;
    if(b.vy>0&&b.y>PADDLE-6&&b.y<PADDLE+8&&Math.abs(b.x-g.x)<g.w/2+5){
      const a=Math.max(-1,Math.min(1,(b.x-g.x)/(g.w/2)))*1.05;b.vx=Math.sin(a)*speed();b.vy=-Math.cos(a)*speed();b.y=PADDLE-6;beep([300],.05,.05);
    }
    const c=Math.floor((b.x-SIDE+GAP/2)/(BW+GAP)),r=Math.floor((b.y-TOP+GAP/2)/(ROW+GAP)),at=r*COLS+c;
    if(r>=0&&c>=0&&c<COLS&&g.wall[at]>0){
      const x=SIDE+c*(BW+GAP),y=TOP+r*(ROW+GAP),dx=Math.min(Math.abs(b.x-x),Math.abs(b.x-x-BW)),dy=Math.min(Math.abs(b.y-y),Math.abs(b.y-y-ROW));
      if(dx<dy)b.vx=(b.x<x+BW/2?-1:1)*Math.abs(b.vx);else b.vy=(b.y<y+ROW/2?-1:1)*Math.abs(b.vy);
      g.wall[at]--;g.score+=10;beep([520+r*40],.05,.06);
      for(let i=0;i<5;i++)g.sparks.push({x:b.x,y:b.y,vx:(Math.random()-.5)*120,vy:(Math.random()-.5)*120,life:.4,color:COLORS[r%6]});
      if(!g.wall[at]&&Math.random()<.13)g.lights.push({x:x+BW/2,y,kind:Math.random()<.5?"wide":"ball"});
    }
  }
  g.balls=g.balls.filter(b=>b.y<H+10);
  for(const l of g.lights){l.y+=95*dt;if(l.y>PADDLE-6&&l.y<PADDLE+12&&Math.abs(l.x-g.x)<g.w/2+8){l.y=H+50;g.score+=25;beep([660,990],.07,.08);
    if(l.kind==="wide"){g.w=104;g.wide=12;}else if(!g.stuck)g.balls.push({x:g.x,y:PADDLE-7,vx:speed()*.4,vy:-speed()*.91});}}
  g.lights=g.lights.filter(l=>l.y<H+10);
  for(const s of g.sparks){s.x+=s.vx*dt;s.y+=s.vy*dt;s.life-=dt;}g.sparks=g.sparks.filter(s=>s.life>0);
  if(!g.wall.some(Boolean)){const {level,score,lives,old}=g;g={...start(level+1,score+100,lives),old,...rest()};beep([520,660,780,1040],.1,.1);frame=0;pause("Wall cleared!","100 points extra. The next one is a little faster.","Next wall");return false;}
  if(!g.balls.length){
    g.lives--;beep([260,180],.14,.1);Object.assign(g,rest());
    if(g.lives<=0){const {score}=g,record=score>(g.old||0);pause(record?"New best score!":"Game over",score+" points.","Play again");return false;}
    save();
  }
  return true;
}
function box(x,y,w,h,r){pen.beginPath();if(pen.roundRect)pen.roundRect(x,y,w,h,r);else pen.rect(x,y,w,h);pen.fill();}
function draw(){
  const sky=pen.createLinearGradient(0,0,0,H);sky.addColorStop(0,"#1c2230");sky.addColorStop(.7,"#3a2a3a");sky.addColorStop(1,"#5a3636");
  pen.fillStyle=sky;pen.fillRect(0,0,W,H);
  g.wall.forEach((n,i)=>{if(!n)return;const r=Math.floor(i/COLS),c=i%COLS,x=SIDE+c*(BW+GAP),y=TOP+r*(ROW+GAP);pen.fillStyle=COLORS[r%6];box(x,y,BW,ROW,4);if(n>1){pen.fillStyle="#0f131570";box(x+5,y+ROW/2-1.5,BW-10,3,1.5);}});
  for(const s of g.sparks){pen.globalAlpha=Math.max(0,s.life/.4);pen.fillStyle=s.color;pen.fillRect(s.x-1.5,s.y-1.5,3,3);}pen.globalAlpha=1;
  for(const l of g.lights){pen.fillStyle=l.kind==="wide"?"#93d1b4":"#ffd9a0";pen.beginPath();pen.arc(l.x,l.y,7,0,7);pen.fill();pen.fillStyle="#1c2230";if(l.kind==="wide")pen.fillRect(l.x-4,l.y-1,8,2);else{pen.beginPath();pen.arc(l.x,l.y,2.500,0,7);pen.fill();}}
  pen.fillStyle="#f4f0ea";box(g.x-g.w/2,PADDLE,g.w,9,4.5);
  for(const b of g.balls){pen.fillStyle="#ff947844";pen.beginPath();pen.arc(b.x,b.y,10,0,7);pen.fill();pen.fillStyle="#fff";pen.beginPath();pen.arc(b.x,b.y,5.500,0,7);pen.fill();}
  if(g.stuck&&frame){pen.fillStyle="#f4f0eacc";pen.font="600 14px Inter,sans-serif";pen.textAlign="center";pen.fillText("Tap or press space to launch",W/2,H/2+60);}
}
