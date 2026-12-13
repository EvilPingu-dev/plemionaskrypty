(async function () {

try {

const NS = "farmzb";
const baseUrl = location.origin + "/game.php";

const $ = id => document.getElementById(NS + id);

const cleanPlayer = str => str.replace(/\u00A0/g," ").trim();
const normTribe = str => str.replace(/\s/g,"").trim();

const Script = {

results: [],
targets: [],
top: null,
min: 0,
sortKey: "villages",
sortDir: "desc",

// ✅ START UI (bleibt clean)
init(){

 document.getElementById(NS+"_overlay")?.remove();

 const el = document.createElement("div");
 el.id = NS+"_overlay";

 el.innerHTML = `
 <div style="position:fixed;inset:0;background:rgba(2,6,23,.75);
 display:flex;align-items:center;justify-content:center;z-index:999999">
  <div style="width:420px;background:white;border-radius:12px;border:2px solid #2563eb;overflow:hidden">

   <div style="background:linear-gradient(#0b1f4d,#2563eb);
    color:white;padding:10px;display:flex;justify-content:space-between">
    Farming Ranking Collector
    <button id="${NS}_close_start" style="background:none;border:none;color:white;font-size:16px">✕</button>
   </div>

   <div style="padding:10px">

    <textarea id="${NS}_input" placeholder=":G:\n~G~"
     style="width:100%;height:80px;border-radius:6px;border:1px solid #ccc;padding:6px"></textarea>

    <div style="display:flex;gap:6px;margin-top:6px">
      <input id="${NS}_top" placeholder="Top X" style="flex:1;padding:6px">
      <input id="${NS}_min" placeholder="Min Villages" style="flex:1;padding:6px">
    </div>

    <div style="font-size:12px;margin-top:6px">Top X and minimum apply to farmed villages.</div>

    <button id="${NS}_start" style="
      margin-top:8px;width:100%;padding:8px;
      background:#2563eb;color:white;border:none;border-radius:6px;font-weight:bold">
      START
    </button>

    <div style="background:#eee;margin-top:8px">
      <div id="${NS}_bar" style="height:6px;background:#2563eb;width:0"></div>
    </div>

    <div id="${NS}_log" style="font-size:12px;margin-top:6px"></div>

   </div>
  </div>
 </div>`;

 document.body.appendChild(el);

 $( "_start").onclick = ()=>this.start();
 document.getElementById(NS+"_close_start").onclick = ()=>el.remove();
},

log(t){ $( "_log").innerText = t },
prog(p){ $( "_bar").style.width = p+"%" },

async fetchDoc(url){
 const r = await fetch(url);
 if(r.status === 429){
  await new Promise(r=>setTimeout(r,1500));
  return this.fetchDoc(url);
 }
 if(!r.ok) throw new Error(`Ranking request failed: HTTP ${r.status}`);
 return new DOMParser().parseFromString(await r.text(),"text/html");
},

async start(){

 this.results = [];
 this.sortKey = "villages";
 this.sortDir = "desc";

 this.targets = $( "_input").value
  .split(/\n|\s/)
  .map(normTribe)
  .filter(Boolean);

 this.top = parseInt($( "_top").value) || null;
 this.min = parseInt($( "_min").value) || 0;
 $( "_start").disabled = true;
 $( "_close_start").disabled = true;
 try {
  await this.scan();
  document.getElementById(NS+"_overlay")?.remove();
 } catch(e) {
  console.error(e);
  this.log(`Error: ${e.message}`);
  $( "_start").disabled = false;
  $( "_close_start").disabled = false;
 }
},

async scan(){

 const players = new Map();
 let villageLimitReached = false;

 for(const type of ["loot_vil", "loot_res"]){
  for(let i=0;i<200;i++){
   const doc = await this.fetchDoc(
    `${baseUrl}?screen=ranking&mode=in_a_day&type=${type}&offset=${i*25}`
   );
   const table = doc.querySelector("#in_a_day_ranking_table");
   if(!table) throw new Error(`Ranking table not found (${type}).`);
   const rows = [...table.querySelectorAll("tr")].filter(r=>r.querySelectorAll("td").length >= 5);
   if(!rows.length) break;

   for(const row of rows){
    const td = row.querySelectorAll("td");
    const score = parseInt(td[3].innerText.replace(/\./g,''), 10);
    if(!Number.isFinite(score)) throw new Error(`Invalid score in ${type} ranking.`);
    const player = cleanPlayer(td[1].textContent);
    const ally = td[2].textContent.trim();
    let result = players.get(player);

    if(type === "loot_vil"){
     if(score < this.min || !this.targets.some(t=>normTribe(ally).includes(t)) || result) continue;
     result = {rank: parseInt(td[0].innerText, 10), player, ally,
      villages: score, villagesDate: td[4].innerText, resources: null, resourcesDate: null};
     players.set(player, result);
     if(this.top && players.size >= this.top){
      villageLimitReached = true;
      break;
     }
    } else {
     if(!result && !villageLimitReached && !this.min &&
       this.targets.some(t=>normTribe(ally).includes(t))){
      result = {rank: null, player, ally, villages: null, villagesDate: null,
       resources: null, resourcesDate: null};
      players.set(player, result);
     }
     if(result && result.resources === null){
      result.resources = score;
      result.resourcesDate = td[4].innerText;
     }
    }
   }

   this.prog(((type === "loot_vil" ? 0 : 200) + i + 1) / 400 * 100);
   this.log(`${type === "loot_vil" ? "Villages" : "Resources"}: ${players.size} players found`);
   if(type === "loot_vil" && villageLimitReached) break;
   if(type === "loot_res" && villageLimitReached &&
     [...players.values()].every(p=>p.resources !== null)) break;
   await new Promise(r=>setTimeout(r,250));
  }
 }

 this.results = [...players.values()].map(p=>({
  ...p,
  efficiency: p.villages > 0 && p.resources !== null ? p.resources / p.villages : null
 }));

 this.buildUI();
},

sort(data){

 data.sort((a,b)=>{
  const A = a[this.sortKey];
  const B = b[this.sortKey];

  if(A == null) return B == null ? 0 : 1;
  if(B == null) return -1;
  if(typeof A === "string"){
   return this.sortDir==="asc" ? A.localeCompare(B) : B.localeCompare(A);
  }

  return this.sortDir==="asc" ? A-B : B-A;
 });
},

buildUI(){

 let data = [...this.results];
 if(this.top) data = data.slice(0,this.top);
 this.sort(data);

 const colors=["#2563eb","#16a34a","#dc2626","#d97706",
  "#7c3aed","#0891b2","#be185d","#4d7c0f",
  "#c2410c","#4338ca","#0f766e","#a21caf"];
 const map = new Map();
 let idx=0;

 const getColor=a=>{
  if(!map.has(a)){ map.set(a, colors[idx%colors.length]); idx++; }
  return map.get(a);
 };

 let rows = data.map((p,i)=>{

  const c = getColor(p.ally);

  return `
  <tr style="background:${c}20">
   <td>${i+1}</td>
   <td>${p.rank ?? "—"}</td>
   <td>
     <a href="${baseUrl}?screen=info_player&name=${encodeURIComponent(p.player)}"
        target="_blank"
        style="color:${c};font-weight:bold;text-decoration:none">
        ${p.player}
     </a>
   </td>
   <td style="color:${c};font-weight:bold">${p.ally}</td>
   <td>${p.villages ?? "—"}</td>
   <td>${p.villagesDate ?? "—"}</td>
   <td>${p.resources ?? "—"}</td>
   <td>${p.resourcesDate ?? "—"}</td>
   <td>${p.efficiency?.toFixed(2) ?? "—"}</td>
  </tr>`;
 }).join("");

 document.getElementById(NS+"_result")?.remove();

 const d = document.createElement("div");
 d.id = NS+"_result";

 d.innerHTML = `
 <div style="position:fixed;inset:0;background:rgba(2,6,23,.8);
 display:flex;align-items:center;justify-content:center">

  <div style="
   width:90%;
   max-width:1000px;
   max-height:80vh;
   background:white;
   border-radius:12px;
   overflow:hidden;
  ">

   <div style="background:#2563eb;color:white;padding:10px;
    display:flex;justify-content:space-between">
    Farming Results
    <button id="${NS}_close" style="background:none;border:none;color:white">✕</button>
   </div>

   <div style="padding:10px;overflow:auto;max-height:70vh">

    <!-- ✅ SORT -->
    <div style="display:flex;gap:5px;margin-bottom:6px">
     <button data-s="rank">Village rank</button>
     <button data-s="player">Player</button>
     <button data-s="ally">Ally</button>
     <button data-s="villages">Villages</button>
     <button data-s="resources">Resources</button>
     <button data-s="efficiency">Efficiency</button>
    </div>

    <div style="font-size:12px;margin-bottom:6px">Efficiency = resources / villages (approximate: daily records may have different dates). — means unavailable or not found in the first 5,000 entries.</div>
    <table style="width:100%;border-collapse:collapse">
     <tr style="background:#eee">
      <th>#</th><th>Village rank</th><th>Player</th><th>Ally</th><th>Villages</th><th>Village date</th><th>Resources</th><th>Resource date</th><th>Efficiency</th>
     </tr>
     ${rows}
    </table>

    <div style="margin-top:10px;display:flex;gap:5px">
     <button id="${NS}_copy">Copy</button>
     <button id="${NS}_download">Download</button>
    </div>

   </div>
  </div>
 </div>`;

 document.body.appendChild(d);

 document.getElementById(NS+"_close").onclick = ()=>d.remove();

 // ✅ SORT EVENTS
 d.querySelectorAll("[data-s]").forEach(btn=>{
  btn.onclick = ()=>{
   const key = btn.dataset.s;
   this.sortDir = (this.sortKey===key && this.sortDir==="desc") ? "asc" : "desc";
   this.sortKey = key;
   this.buildUI();
  };
 });

 // ✅ BBCode
 let txt="[table]\n";
 txt+="[**]LP[||]Village rank[||]Player[||]Ally[||]Villages[||]Village date[||]Resources[||]Resource date[||]Efficiency (approx.)[/**]\n";

 data.forEach((p,i)=>{
  const color = getColor(p.ally);
  const colored = value=>`[color=${color}]${value}[/color]`;
  const cells = [
   `[b]${i+1}[/b]`, p.rank ?? "—", `[player]${p.player}[/player]`,
   `[ally]${p.ally}[/ally]`, `[b]${p.villages ?? "—"}[/b]`,
   p.villagesDate ?? "—", `[b]${p.resources ?? "—"}[/b]`, p.resourcesDate ?? "—",
   p.efficiency?.toFixed(2) ?? "—"
  ];
  txt+=`[*]${cells.map(colored).join("[|]")}\n`;
 });

 txt+="[/table]\nEfficiency = resources / villages; daily records may have different dates.";

 document.getElementById(NS+"_copy").onclick = ()=>{
  navigator.clipboard.writeText(txt);
 };

 document.getElementById(NS+"_download").onclick = ()=>{
  const blob = new Blob([txt], {type:"text/plain"});
  const a=document.createElement("a");
  a.href=URL.createObjectURL(blob);
  a.download="farming-ranking.txt";
  a.click();
 };

}

};

Script.init();

} catch(e){
 console.error(e);
 alert(e.message);
}

})();
