"use strict";

// 행운의 사다리 · 최대 10명. 등록 명단이나 고정 도착 번호는 없습니다.
// 시작 전에는 가림막으로 경로를 숨깁니다. 시작 후 사다리 전체를 중립색으로 표시합니다.
// 현재 시작한 참가자 단 한 명의 실제 이동 경로에만 색을 입힙니다.
// 단일 대각선은 양쪽에서 이용할 수 있는 연결선입니다. X자와 건너뛰기는 없습니다.
// 다음 참가자를 선택하면 이전 사람의 색칠 경로는 즉시 사라집니다.
const COUNT = 10;
const BASE_COLOR = "#a7b5c4"; // 아무도 선택하지 않았을 때 보이는 사다리 선 색
const PALETTE = ["#e77793", "#3799d4", "#2cae94", "#a581d6", "#eaa141", "#6675cf", "#ce75b5", "#52aba1", "#e97e60", "#799ddd"];
const $ = id => document.getElementById(id);
const ui = {
  area: $("ladderArea"), canvas: $("ladderCanvas"), cover: $("cover"), nameRow: $("nameRow"),
  resultRow: $("resultRow"), moving: $("movingName"),
  start: $("startBtn"), shuffle: $("shuffleBtn"),
  build: $("buildBtn"), reveal: $("revealBtn"), status: $("status")
};
let names = Array(COUNT).fill("");
const state = {
  stages: [], destinations: [], covered: true, selected: null,
  showAll: false, running: false, current: null, finished: new Set(),
  animationId: 0, timer: null, token: 0
};
const rand = (min,max) => min + Math.floor(Math.random()*(max-min+1));
function shuffled(array){
  const copy = array.slice();
  for(let i=copy.length-1;i>0;i--){const j=rand(0,i);[copy[i],copy[j]]=[copy[j],copy[i]];}
  return copy;
}

function createStages(){
  // 끊어진 다리 없이, 10개 세로줄 사이의 9개 간격을 전부 골고루 연결합니다.
  // 각 간격에는 반드시 가로선 또는 대각선이 2개 이상 배치됩니다.
  // 매 판 18~20개 높이 단계에 여러 연결선을 분산해 큰 빈 공간이 생기지 않습니다.
  const stageCount=rand(18,20);
  const diagonalPositions=new Set([3,8,12,16]);
  const gaps=COUNT-1;
  const primaries=shuffled([...Array(gaps).keys(),...Array(gaps).keys()]);
  const usage=Array(gaps).fill(0);
  const stages=[];
  for(let i=0;i<stageCount;i++){
    const kind=diagonalPositions.has(i)?"diagonal":"horizontal";
    let first;
    if(i<primaries.length){
      first=primaries[i];
    }else{
      const min=Math.min(...usage);
      const possible=usage.map((v,index)=>v===min?index:-1).filter(v=>v>=0);
      first=possible[rand(0,possible.length-1)];
    }
    usage[first]++;
    const pairs=[[first,first+1]];
    if(kind==="horizontal"&&Math.random()<.51){
      const candidates=[];
      for(let gap=0;gap<gaps;gap++){
        // 같은 높이에서 연결선끼리 만나거나 X자를 만들지 않게 합니다.
        if(Math.abs(gap-first)>=2)candidates.push(gap);
      }
      if(candidates.length){
        const min=Math.min(...candidates.map(g=>usage[g]));
        const least=candidates.filter(g=>usage[g]===min);
        const second=least[rand(0,least.length-1)];
        pairs.push([second,second+1]);
        usage[second]++;
      }
    }
    // 한 높이에 대각선은 1개만 존재합니다. X자 교차는 만들지 않습니다.
    stages.push({kind,pairs,slope:kind==="diagonal"?(Math.random()<.5?1:-1):0});
  }
  return stages;
}
function partner(stage,col){
  for(const [left,right] of stage.pairs){
    if(left===col) return right;
    if(right===col) return left;
  }
  return col;
}
function setDestinations(){
  state.destinations=Array.from({length:COUNT},(_,start)=>
    state.stages.reduce((col,stage)=>partner(stage,col),start));
  if(new Set(state.destinations).size!==COUNT) throw new Error("도착 번호가 중복되었습니다.");
}
function dimensions(){
  const width=ui.area.clientWidth, height=ui.area.clientHeight;
  const left=76, right=width-76, top=94, bottom=height-91;
  const step=(bottom-top)/(state.stages.length+1);
  return {width,height,left,right,top,bottom,step,
    x:col=>left+(right-left)*col/(COUNT-1),
    y:stage=>top+(stage+1)*step,
    span:Math.min(12,step*.34)};
}
function line(ctx,a,b,color,size=3,dash=[]){
  ctx.beginPath();ctx.setLineDash(dash);
  ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);
  ctx.lineWidth=size;ctx.strokeStyle=color;ctx.stroke();ctx.setLineDash([]);
}
function segmentPoint(s,t){
  // 끊어짐·점프·순간이동 없이 모든 이동은 보이는 실선 위에서만 일어납니다.
  return {x:s.a.x+(s.b.x-s.a.x)*t,y:s.a.y+(s.b.y-s.a.y)*t};
}
function drawConnector(ctx,from,to,kind,color,size,progress=1){
  if(progress>0)line(ctx,from,segmentPoint({a:from,b:to},progress),color,size);
}
// 대각선은 한 선만 존재합니다. 양 끝에 접속하는 세로줄의 높이만 다릅니다.
function diagonalEndY(stage,col,pair,y,span){
  const left=pair[0];
  const isLeft=col===left;
  return y+((isLeft ? -stage.slope : stage.slope)*span);
}
function drawBase(ctx,g){
  // 10개의 세로줄은 항상 끊기지 않고 회색으로 표시됩니다.
  for(let col=0;col<COUNT;col++){
    const x=g.x(col);
    line(ctx,{x,y:g.top},{x,y:g.bottom},BASE_COLOR,3.5);
  }
  state.stages.forEach((stage,i)=>{
    const y=g.y(i),span=g.span;
    for(const pair of stage.pairs){
      const [a,b]=pair;
      if(stage.kind==="horizontal"){
        line(ctx,{x:g.x(a),y},{x:g.x(b),y},BASE_COLOR,3.3);
      }else{
        // 단일 대각선 하나만 그립니다. 반대편 선은 그리지 않습니다.
        line(ctx,
          {x:g.x(a),y:diagonalEndY(stage,a,pair,y,span)},
          {x:g.x(b),y:diagonalEndY(stage,b,pair,y,span)},
          BASE_COLOR,3.3);
      }
    }
  });
}
function makeRoute(start,g=dimensions()){
  let col=start, position={x:g.x(col),y:g.top};
  const segments=[];
  function append(to,kind="vertical"){
    const weight=Math.hypot(to.x-position.x,to.y-position.y);
    if(weight>.01)segments.push({a:position,b:to,kind,weight});
    position=to;
  }
  state.stages.forEach((stage,i)=>{
    const dest=partner(stage,col);
    if(dest===col)return;
    const y=g.y(i);
    if(stage.kind==="horizontal"){
      append({x:g.x(col),y});
      append({x:g.x(dest),y},"horizontal");
    }else{
      const pair=stage.pairs.find(([a,b])=>a===col||b===col);
      if(!pair)throw new Error("대각선 경로를 찾지 못했습니다.");
      // 두 출발 칸 모두 똑같은 단일 대각선을 양방향으로 사용합니다.
      // 방향에 따라 대각선 위에서 잠깐 위로 진행할 수 있습니다.
      append({x:g.x(col),y:diagonalEndY(stage,col,pair,y,g.span)});
      append({x:g.x(dest),y:diagonalEndY(stage,dest,pair,y,g.span)},"diagonal");
    }
    col=dest;
  });
  append({x:g.x(col),y:g.bottom});
  const total=segments.reduce((sum,s)=>sum+s.weight,0);
  return {start,end:col,segments,total,progress:0};
}
function canvasContext(){
  const g=dimensions(); if(g.width<1||g.height<1)return null;
  const pixelRatio=window.devicePixelRatio||1;
  const scaledWidth=Math.round(g.width*pixelRatio), scaledHeight=Math.round(g.height*pixelRatio);
  if(ui.canvas.width!==scaledWidth||ui.canvas.height!==scaledHeight){ui.canvas.width=scaledWidth;ui.canvas.height=scaledHeight;}
  const ctx=ui.canvas.getContext("2d");
  ctx.setTransform(pixelRatio,0,0,pixelRatio,0,0);
  ctx.clearRect(0,0,g.width,g.height);ctx.lineCap="round";ctx.lineJoin="round";
  return {ctx,g};
}
function draw(){
  const drawing=canvasContext();if(!drawing)return;
  const {ctx,g}=drawing;
  // 기본 사다리는 게임 내내 동일한 중립색으로 보입니다.
  drawBase(ctx,g);
  // 선택하고 실제로 출발시킨 단 한 사람의 경로만 덧칠합니다.
  if(state.current && !state.showAll){
    const r=state.current,color=PALETTE[r.start];
    let distance=r.total*r.progress;
    for(const segment of r.segments){
      if(distance<=0)break;
      const portion=Math.min(1,distance/segment.weight);
      drawConnector(ctx,segment.a,segment.b,segment.kind,color,7,portion);
      distance-=segment.weight;
    }
  }
  [...ui.nameRow.children].forEach((input,i)=>input.style.left=`${g.x(i)}px`);
  [...ui.resultRow.children].forEach((chip,i)=>chip.style.left=`${g.x(i)}px`);
}
function renderInputs(){
  ui.nameRow.replaceChildren();ui.resultRow.replaceChildren();
  for(let i=0;i<COUNT;i++){
    const inp=document.createElement("input");
    inp.type="text";inp.className="name-input";inp.maxLength=24;
    inp.autocomplete="off";inp.spellcheck=false;inp.placeholder="이름 입력";
    inp.setAttribute("aria-label",`${i+1}번째 이름 입력`);inp.value=names[i];
    inp.addEventListener("focus",()=>{
      if(state.running)return;
      state.selected=i;state.showAll=false;state.current=null;
      ui.moving.classList.remove("visible");update();
    });
    inp.addEventListener("click",()=>{
      if(state.running)return;
      state.selected=i;state.showAll=false;state.current=null;update();
    });
    inp.addEventListener("input",()=>{
      if(state.running)return;
      names[i]=inp.value.trimStart();
      reset(false);state.selected=i;update();
    });
    inp.addEventListener("keydown",e=>{if(e.key==="Enter")inp.blur();});
    ui.nameRow.append(inp);
    const chip=document.createElement("div");chip.className="result-chip";
    const number=document.createElement("span");number.className="num";number.textContent=`${i+1}번`;
    const person=document.createElement("span");person.className="person";
    chip.append(number,person);ui.resultRow.append(chip);
  }
}
function hasParticipants(){return names.some(n=>n.trim());}
function update(){
  [...ui.nameRow.children].forEach((inp,i)=>{
    inp.classList.toggle("selected",state.selected===i&&!state.showAll);
    inp.disabled=state.running;
  });
  [...ui.resultRow.children].forEach((chip,i)=>{
    const owner=state.destinations.indexOf(i);
    const showAll=state.showAll && owner>=0 && !!names[owner].trim();
    const showCurrent=!state.running && state.current && state.current.progress>=1 && state.current.end===i;
    const showFinished=owner>=0 && state.finished.has(owner);
    const show=showAll||showCurrent||showFinished;
    chip.classList.toggle("revealed",Boolean(show));
    chip.classList.toggle("active",Boolean(showCurrent)&&!state.showAll);
    chip.querySelector(".person").textContent=show&&owner>=0?names[owner].trim():"";
  });
  ui.start.disabled=state.running||!hasParticipants();
  ui.shuffle.disabled=state.running;ui.build.disabled=state.running;
  ui.reveal.disabled=state.running||!hasParticipants()||state.covered;
  ui.start.textContent=state.running?"이동 중…":"▶ 시작!";
  ui.cover.classList.toggle("opened",!state.covered);
  draw();
}

function stopMotion(){
  state.token++;
  if(state.animationId)cancelAnimationFrame(state.animationId);
  if(state.timer)clearTimeout(state.timer);
  state.animationId=0;state.timer=null;state.running=false;
  ui.moving.classList.remove("visible");ui.moving.style.transform="translate(-50%,-50%)";
}
function reset(rebuild){
  stopMotion();
  if(rebuild)state.stages=createStages();
  setDestinations();state.covered=true;state.showAll=false;state.selected=null;
  state.current=null;state.finished.clear();
  ui.status.textContent="";
  update();
}
function animateSelected(start){
  if(state.running||!names[start]?.trim())return;
  stopMotion();
  const route=makeRoute(start);
  state.current=route;state.selected=start;state.showAll=false;
  state.covered=false;state.running=true;
  const tag=ui.moving;tag.textContent=names[start].trim();tag.style.background=PALETTE[start];
  tag.style.left=`${route.segments[0].a.x}px`;tag.style.top=`${route.segments[0].a.y}px`;
  tag.style.transform="translate(-50%,-50%)";tag.classList.remove("visible");
  update();
  const token=state.token;
  const duration=Math.min(4900,Math.max(3450,route.total*2.1));
  let startTime=null;
  function frame(timestamp){
    if(token!==state.token)return;
    if(startTime===null)startTime=timestamp;
    const fraction=Math.min(1,(timestamp-startTime)/duration);
    route.progress=fraction;let distance=route.total*fraction;
    let location=route.segments[0].a;
    for(const segment of route.segments){
      if(distance<segment.weight){
        const t=distance/segment.weight;
        location=segmentPoint(segment,t);
        break;
      }
      location=segment.b;distance-=segment.weight;
    }
    tag.style.left=`${location.x}px`;tag.style.top=`${location.y}px`;
    tag.style.transform="translate(-50%,-50%)";
    draw();
    if(fraction<1){state.animationId=requestAnimationFrame(frame);return;}
    state.running=false;tag.classList.remove("visible");
    state.finished.add(start);route.progress=1;
    ui.status.textContent=`${names[start].trim()}님이 ${route.end+1}번에 도착했습니다.`;
    update();
  }
  state.timer=setTimeout(()=>{
    if(token!==state.token)return;
    tag.classList.add("visible");
    state.animationId=requestAnimationFrame(frame);
  },450);
}

renderInputs();reset(true);
ui.start.addEventListener("click",()=>{
  if(state.running||!hasParticipants())return;
  let chosen=state.selected!==null&&names[state.selected].trim()?state.selected:-1;
  if(chosen<0)chosen=names.findIndex((n,i)=>n.trim()&&!state.finished.has(i));
  if(chosen<0)chosen=names.findIndex(n=>n.trim());
  if(chosen>=0){
    animateSelected(chosen);
  }
});
ui.shuffle.addEventListener("click",()=>{
  if(state.running)return;names=shuffled(names);renderInputs();reset(true);
});
ui.build.addEventListener("click",()=>{if(!state.running)reset(true);});
ui.reveal.addEventListener("click",()=>{
  if(state.running||!hasParticipants())return;
  state.showAll=!state.showAll;
  state.current=null;state.selected=null;
  update();
});
window.addEventListener("resize",()=>{
  if(state.running){stopMotion();state.current=null;}
  else if(state.current){
    const keep=state.current.start,progress=state.current.progress;
    state.current=makeRoute(keep);state.current.progress=progress;
  }
  update();
});
// 브라우저 자동화 테스트에서 결과가 일대일 대응인지 확인할 수 있습니다.
window.__ladderTest={getDestinations:()=>state.destinations.slice(),getStages:()=>state.stages.map(s=>({...s})),getRunning:()=>state.running,getCovered:()=>state.covered};
