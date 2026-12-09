"use strict";

// =============================================================
// [진행자 설정] 이름별 고정 도착 번호
// 이 설정은 참가자의 입력 순서와 관계없이 적용됩니다.
// 예: 홍길동이 1번째, 3번째, 6번째 출발 칸 어디에 있든 1번으로 갑니다.
// 지정하지 않은 참가자는 남은 번호에 자동 배정됩니다.
// 빈칸을 허용하며, 번호는 전체 사다리 칸 수(예: 6칸이면 1~6) 기준입니다.
// =============================================================
const FIXED_RESULTS = {
  "홍길동": 1,
  "김철수": 4,
  "이영희": 2,
};

// 참가자 등록 명단: 여기에 이름을 계속 추가할 수 있습니다.
// 화면에는 목록이 표시되지 않고, 위쪽 6개 칸에 직접 이름을 입력합니다.
// 고정 결과를 설정한 이름도 반드시 이 명단에 포함해야 합니다.
const PARTICIPANTS = [
  "홍길동", "김철수", "이영희", "박민수", "최지우", "정하늘",
  "김민준", "이서준", "박지호", "최도윤", "강하준", "윤시우"
];

// 실제 사다리 출발 칸은 명단의 인원수와 관계없이 6칸으로 고정합니다.
const SLOT_COUNT = 6;
const registeredNames = new Set(PARTICIPANTS.map(name => name.trim()));

const el = {
  canvas: document.getElementById("ladderCanvas"),
  moving: document.getElementById("movingName"),
  area: document.getElementById("ladderArea"),
  nameRow: document.getElementById("nameRow"),
  resultRow: document.getElementById("resultRow"),
  build: document.getElementById("buildBtn"),
  shuffle: document.getElementById("shuffleBtn"),
  reveal: document.getElementById("revealBtn"),
  start: document.getElementById("startBtn"),
  cover: document.getElementById("cover"),
};
// 빈 출발 칸에서 원하는 이름을 고를 수 있습니다.
let slots = Array(SLOT_COUNT).fill("");
const COLORS = ["#e45b78", "#2f98d8", "#18a98b", "#a06bdd", "#ec9a2c", "#626cdb", "#d272bb", "#51a1a0", "#ed6e3d", "#6c94d8"];
const game = { names: [], target: [], rows: [], selected: null, revealAll: false, geom: null, animating: false, frame: null, token: 0, covered: true, progress: 0, finished:new Set() };

function parseNames() {
  if (!PARTICIPANTS.length) throw Error("참가자 명단을 등록해 주세요.");
  if (new Set(PARTICIPANTS).size !== PARTICIPANTS.length) throw Error("참가자 명단에 같은 이름이 중복되었습니다.");
  if (!slots.some(Boolean)) throw Error("최소 한 명의 이름을 입력해 주세요.");
  if (slots.some(name => name && !registeredNames.has(name))) throw Error("참가자 명단에 등록되지 않은 이름이 있습니다.");
  if (new Set(slots.filter(Boolean)).size !== slots.filter(Boolean).length) throw Error("같은 이름을 두 칸에 중복 선택할 수 없습니다.");
  return [...slots];
}
function ready() {
  const active = slots.filter(Boolean);
  return active.length > 0 && new Set(active).size === active.length && active.every(name => registeredNames.has(name));
}
function shuffle(array) {
  const output = [...array];
  for (let i = output.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [output[i], output[j]] = [output[j], output[i]];
  }
  return output;
}
function determineTargets(names) {
  const n = names.length;
  const target = Array(n).fill(-1);
  const assigned = new Set();
  names.forEach((name, index) => {
    if (!name || !Object.prototype.hasOwnProperty.call(FIXED_RESULTS, name)) return;
    const num = FIXED_RESULTS[name];
    if (!Number.isInteger(num) || num < 1 || num > n) throw Error(`'${name}'의 고정 번호 ${num}이(가) 참가자 수(1~${n}) 범위를 벗어납니다.`);
    if (assigned.has(num)) throw Error(`고정 결과 ${num}번이 중복되었습니다. 서로 다른 번호로 설정하세요.`);
    target[index] = num - 1;
    assigned.add(num);
  });
  const remaining = shuffle(Array.from({length: n}, (_,i)=>i).filter(i => !assigned.has(i+1)));
  let next = 0;
  return target.map(t => t === -1 ? remaining[next++] : t);
}
// 현재 가로 위치의 목표 도착 번호를 정렬하는 adjacent-swap 네트워크 생성.
// 마지막 행까지 모든 가로선을 따라가면 각 이름이 자신의 목표 번호로 도착합니다.
function buildRows(target) {
  // 빈 출발 칸도 익명 경로로 계산하되 실제 참가자 이름은 표시하지 않습니다.
  // 목표 순열을 인접 교환으로만 정렬합니다. 결과에 영향 없는 장식용 가로선은 만들지 않습니다.
  const state = [...target];
  const rows = [];
  let guard = 0;
  while (state.some((value, i) => value !== i)) {
    if (++guard > state.length * state.length) throw Error("사다리 생성에 실패했습니다.");
    const swaps = [];
    for (let i = 0; i < state.length - 1; i++) {
      if (state[i] > state[i+1]) {
        [state[i],state[i+1]]=[state[i+1],state[i]];
        swaps.push(i);
        i++; // 같은 높이에서 인접한 가로선이 이어지지 않게 처리
      }
    }
    if (swaps.length) rows.push(swaps);
  }
  return rows;
}
function trace(start) {
  const points = [{x:start, y:-1}];
  let x = start;
  game.rows.forEach((row, index) => {
    const left = row.includes(x-1);
    const right = row.includes(x);
    if (left || right) {
      const next = left ? x-1 : x+1;
      points.push({x, y:index});
      points.push({x:next, y:index});
      x = next;
    }
  });
  points.push({x,y:game.rows.length});
  return {points, end:x};
}
function getGeometry() {
  const width = el.area.clientWidth, height = el.area.clientHeight;
  const n = game.names.length;
  const side = Math.max(48, width / (n*2));
  const top = 78, bottom = height - 72;
  const colX = i => side + (width-2*side)*i/(n-1);
  const rowY = i => top + (bottom-top)*(i+1)/(game.rows.length+1);
  return {colX,rowY,top,bottom};
}

function draw() {
  if (!game.names.length) return;
  const n = game.names.length;
  const width = el.area.clientWidth;
  const height = el.area.clientHeight;
  const ratio = window.devicePixelRatio || 1;
  el.canvas.width = Math.round(width * ratio);
  el.canvas.height = Math.round(height * ratio);
  const ctx = el.canvas.getContext("2d");
  ctx.scale(ratio, ratio);
  const {colX,rowY,top,bottom} = getGeometry();
  ctx.lineCap="round";
  ctx.strokeStyle="#d3dfdd";ctx.lineWidth=3;
  for (let i=0;i<n;i++) {ctx.beginPath();ctx.moveTo(colX(i), top);ctx.lineTo(colX(i),bottom);ctx.stroke();}
  ctx.strokeStyle="#b7c6c7";ctx.lineWidth=3;
  game.rows.forEach((row,r) => row.forEach(i=>{ctx.beginPath();ctx.moveTo(colX(i),rowY(r));ctx.lineTo(colX(i+1),rowY(r));ctx.stroke();}));
  const indices = game.revealAll ? game.names.map((_,i)=>i) : game.selected === null || game.animating || game.covered ? [] : [game.selected];
  for(const start of indices) {
    const {points} = trace(start);
    ctx.strokeStyle=COLORS[start%COLORS.length];ctx.lineWidth=5;ctx.beginPath();
    ctx.moveTo(colX(start),top);
    points.forEach(p=>{
      if(p.y === -1)return;
      if(p.y === game.rows.length)ctx.lineTo(colX(p.x),bottom);
      else ctx.lineTo(colX(p.x),rowY(p.y));
    });
    ctx.stroke();
  }
  if(game.animating && game.selected !== null) drawPartialPath(ctx, game.selected, game.progress, colX, rowY, top, bottom);
  // 위아래 칩이 세로선의 x좌표와 정확하게 일치하도록 절대 위치 지정
  [...el.nameRow.children].forEach((chip,i)=>{chip.style.position="absolute";chip.style.left=`${colX(i)}px`;chip.style.transform="translateX(-50%)";});
  [...el.resultRow.children].forEach((chip,i)=>{chip.style.position="absolute";chip.style.left=`${colX(i)}px`;chip.style.transform="translateX(-50%)";});
}
function renderLabels() {
  el.nameRow.replaceChildren();
  el.resultRow.replaceChildren();
  slots.forEach((name, index) => {
    const input = document.createElement("input");
    input.type = "text";
    input.className = "name-input";
    input.maxLength = 40;
    input.autocomplete = "off";
    input.spellcheck = false;
    input.placeholder = "이름 입력";
    input.value = name;
    input.setAttribute("aria-label", `${index+1}번째 칸 이름 직접 입력`);
    input.addEventListener("focus", () => {
      // 선택해도 도착 결과는 사다리 공개 전까지 표시하지 않습니다.
      if (game.animating) return;
      game.selected = index;
      game.revealAll = false;
      updateSelection();
    });
    input.addEventListener("change", () => {
      if (game.animating) return;
      const value = input.value.trim();
      if (value && !registeredNames.has(value)) {
        window.alert(`'${value}'은(는) 등록되지 않은 이름입니다.\nscript.js의 PARTICIPANTS 명단을 확인해 주세요.`);
        input.value = slots[index];
        return;
      }
      if (value && slots.some((other, i) => i !== index && other === value)) {
        window.alert(`'${value}'은(는) 이미 다른 칸에 입력되어 있습니다.`);
        input.value = slots[index];
        return;
      }
      slots[index] = value;
      buildGame();
      if (value) {
        game.selected = index;
        updateSelection();
      }
    });
    input.addEventListener("keydown", event => {
      if (event.key === "Enter") input.blur();
    });
    el.nameRow.appendChild(input);
  });
  slots.forEach((_, i) => {
    const chip = document.createElement("div");
    chip.className = "result-chip";
    const number = document.createElement("span");
    number.className = "result-number";
    number.textContent = `${i+1}번`;
    const person = document.createElement("span");
    person.className = "result-person";
    person.textContent = "";
    chip.append(number, person);
    el.resultRow.appendChild(chip);
  });
}
function updateSelection() {
  const selected = game.selected;
  const canShowResult = !game.covered && !game.animating;
  [...el.nameRow.children].forEach((node,i)=>node.classList.toggle("active",i===selected&&!game.revealAll));
  [...el.resultRow.children].forEach((node,i)=>{
    const showAll = game.revealAll && !game.covered;
    node.classList.toggle("active",canShowResult && selected!==null && game.finished.has(selected) && !game.revealAll && game.target[selected]===i);
    node.classList.toggle("revealed",showAll);
    // 도착 번호별로 실제 도착한 이름을 찾아 해당 칸 안에 표시합니다.
    const person = node.querySelector(".result-person");
    const origin = showAll ? game.target.indexOf(i) : -1;
    person.textContent = origin >= 0 && game.names[origin] ? game.names[origin] : "";
  });
  el.reveal.textContent=game.revealAll ? "전체 결과 숨기기" : "전체 결과 보기";
  el.start.disabled = game.animating || !ready();
  el.reveal.disabled = game.animating || !ready();
  el.start.textContent = game.animating ? "이동 중..." : "▶ 시작!";
  draw();
}
// 행마다 바뀌는 방향을 포함한 실제 사다리 경로를 화면 좌표로 환산
function pathPixels(start) {
  const {colX,rowY,top,bottom} = getGeometry();
  return trace(start).points.map(p => ({
    x:colX(p.x),
    y:p.y === -1 ? top : p.y === game.rows.length ? bottom : rowY(p.y)
  }));
}
function stopAnimation() {
  game.token++;
  if(game.frame !== null) cancelAnimationFrame(game.frame);
  game.frame = null;
  game.animating = false;
  el.moving.classList.remove("visible");
  [...el.nameRow.children].forEach(chip => chip.disabled = false);
  el.build.disabled = false;
  el.shuffle.disabled = false;
  el.reveal.disabled = false;
  el.start.disabled = !ready();
}
function drawPartialPath(ctx, start, proportion, colX, rowY, top, bottom) {
  const pts = trace(start).points.map(pt=>({x: colX(pt.x), y: pt.y === -1 ? top : pt.y === game.rows.length ? bottom : rowY(pt.y)}));
  const distances = pts.slice(1).map((pt,i)=>Math.hypot(pt.x-pts[i].x,pt.y-pts[i].y));
  const total=distances.reduce((a,b)=>a+b,0);
  let remain=total*proportion;
  ctx.beginPath();ctx.moveTo(pts[0].x,pts[0].y);
  for(let i=1;i<pts.length && remain>0;i++){
    const fraction=Math.min(1,remain/(distances[i-1]||1));
    ctx.lineTo(pts[i-1].x+(pts[i].x-pts[i-1].x)*fraction,pts[i-1].y+(pts[i].y-pts[i-1].y)*fraction);
    remain-=distances[i-1];
  }
  ctx.strokeStyle=COLORS[start%COLORS.length];ctx.lineWidth=7;ctx.lineCap="round";ctx.lineJoin="round";ctx.stroke();
}
function animateName(start) {
  if(game.animating || !ready() || !game.names.length || !game.names[start]) return;
  stopAnimation();
  game.selected=start;
  game.revealAll=false;
  game.animating=true;
  game.progress=0;
  game.covered=false;
  el.cover.classList.add("opened");
  const token = game.token;
  const points=pathPixels(start);
  // 경로 좌표의 누적 거리를 이용하여 짧은 가로선도 자연스럽게 애니메이션 처리
  const segments=[];
  let total=0;
  for(let i=1;i<points.length;i++) {
    const from=points[i-1],to=points[i];
    const distance=Math.hypot(to.x-from.x,to.y-from.y);
    if(distance>0) {segments.push({from,to,at:total,distance});total+=distance;}
  }
  const tag=el.moving;
  tag.textContent=game.names[start];
  tag.style.background=COLORS[start%COLORS.length];
  tag.style.left=`${points[0].x}px`;
  tag.style.top=`${points[0].y}px`;
  // 이름표는 사다리가 공개된 다음에 나타납니다.
  tag.classList.remove("visible");
  [...el.nameRow.children].forEach(chip=>chip.disabled=true);
  el.build.disabled=el.shuffle.disabled=el.reveal.disabled=el.start.disabled=true;
  updateSelection();
  // 긴 사다리도 행사 진행이 느려지지 않도록 전체 이동을 4~8초로 조절
  const duration=Math.max(4000,Math.min(8000,total*3.8));
  let started=null;
  function step(timestamp) {
    if(token!==game.token)return;
    if(started===null)started=timestamp;
    const t=Math.min(1,(timestamp-started)/duration);
    const traveled=total*t;
    game.progress=t;
    draw();
    let segment=segments[segments.length-1];
    for(const seg of segments)if(traveled<=seg.at+seg.distance){segment=seg;break;}
    const fraction=Math.max(0,Math.min(1,(traveled-segment.at)/segment.distance));
    tag.style.left=`${segment.from.x+(segment.to.x-segment.from.x)*fraction}px`;
    tag.style.top=`${segment.from.y+(segment.to.y-segment.from.y)*fraction}px`;
    if(t<1){game.frame=requestAnimationFrame(step);return;}
    stopAnimation();
    game.finished.add(start);
    updateSelection();
  }
  // 가림막이 열리고 사다리가 등장한 후 이동 시작
  setTimeout(()=>{if(token===game.token){tag.classList.add("visible");game.frame=requestAnimationFrame(step);}}, 750);
}
function buildGame(){
  stopAnimation();
  try {
    if (!PARTICIPANTS.length || PARTICIPANTS.some(name => !name.trim()) || registeredNames.size !== PARTICIPANTS.length) {
      throw Error("script.js 참가자 명단에는 중복되지 않는 이름을 등록하세요.");
    }
    if (slots.length !== SLOT_COUNT) slots=Array(SLOT_COUNT).fill("");
    el.area.style.minWidth = `${Math.max(600, slots.length * 110)}px`;
    game.names=[...slots]; game.selected=null;game.revealAll=false;game.covered=true;game.progress=0;game.finished=new Set();
    game.target=[];game.rows=[];
    if(ready()) {
      const names=parseNames(),target=determineTargets(names);
      game.target=target;game.rows=buildRows(target);
      for(let i=0;i<names.length;i++)if(trace(i).end!==target[i])throw Error("경로 검증에 실패했습니다.");
    }
    el.cover.classList.remove("opened");
    renderLabels();updateSelection();
  }catch(err){window.alert(err.message);}
}
el.build.addEventListener("click",buildGame);
el.start.addEventListener("click",()=>{
  if(game.animating || !ready())return;
  // 이름을 선택하는 순서와 관계없이 첫 번째 칸부터 진행합니다.
  const next=game.names.findIndex((name,i)=>Boolean(name) && !game.finished.has(i));
  const chosen = game.selected !== null && game.names[game.selected] ? game.selected : next;
  if(chosen >= 0) animateName(chosen);
});
el.shuffle.addEventListener("click",()=>{
  if(!ready()) {window.alert("최소 한 명의 이름을 입력해 주세요.");return;}
  slots=shuffle(slots);buildGame();
});
el.reveal.addEventListener("click",()=>{
  if(game.animating || !ready())return;
  game.revealAll=!game.revealAll;
  if(game.revealAll) {game.covered=false;el.cover.classList.add("opened");}
  else {game.covered=true;el.cover.classList.remove("opened");}
  game.selected=null;updateSelection();
});
window.addEventListener("resize",()=>{if(game.animating)stopAnimation();draw();});
buildGame();
