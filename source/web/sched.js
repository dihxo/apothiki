/* ================= Πρόγραμμα συνεργείου από το Google ημερολόγιο =================
   Δουλειές: από τα ημερολόγια (πράσινο = κλεισμένη, πορτοκαλί = προς επιβεβαίωση).
   Ανά άτομο και ημέρα: δουλειά/ές, Αποθήκη ή Ρεπό (συλλογή «sched», id = cid_ημερομηνία). */

const CAL={ events:[], feeds:0, at:0, loading:false, fetched:0 };
async function calLoad(force){
  if(CAL.loading) return; if(!force&&Date.now()-CAL.fetched<180000&&CAL.fetched) return;
  CAL.loading=true;
  try{ const r=await api(`/api/cal/events?from=${addDays(today(),-60)}&to=${addDays(today(),240)}`); CAL.all=r.events||[]; CAL.events=CAL.all.filter(e=>e.kind!=='off'); CAL.offs=CAL.all.filter(e=>e.kind==='off'&&!(e.desc||'').includes('#apothiki-repo')); CAL.offMap=null; CAL.feeds=r.feeds||0; CAL.at=r.at||0; }catch(e){}
  CAL.loading=false; CAL.fetched=Date.now(); if(route()==='crew'&&UI.crewTab==='schedule'&&!M) render(); }
function calOn(d){ return sortBy(CAL.events.filter(e=>e.start<=d&&e.end>=d), e=>(e.allDay?'0':'1')+(e.startTime||'')); }
function calById(id){ return CAL.events.find(e=>e.id===id); }
function schedId(cid,d){ return cid+'_'+d; }
function schedOf(cid,d){ return D.sched[schedId(cid,d)]; }
/* μόνιμη θέση (Γραφείο / Αποθήκη): Δευτ–Παρ, όταν δεν έχει δοθεί κάτι άλλο */
const POSTS={office:'🏢 Γραφείο', wh:'🏭 Αποθήκη'};
function crewPost(c){ return c&&POSTS[c.post]?c.post:''; }
function onLeave(c,d){ return (c.off||[]).find(x=>x.start<=d&&(x.end||x.start)>=d); }
function postDefault(c,d){ const p=crewPost(c); if(!p) return null; const w=new Date(d+'T00:00:00').getDay(); if(w===0||w===6||onLeave(c,d)) return null; return {t:p, auto:true}; }
/* ρεπό από το ημερολόγιο (κίτρινα γεγονότα): το όνομα του ατόμου μέσα στον τίτλο */
function normTok(s){ return (s||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/ς/g,'σ').split(/[^a-zα-ω0-9]+/).filter(t=>t.length>=3); }
function tokMatch(a,b){ if(a===b) return true; if(Math.abs(a.length-b.length)>2) return false; let i=0; while(i<a.length&&i<b.length&&a[i]===b[i]) i++; return i>=4&&i>=Math.min(a.length,b.length)-2; }
const NICKS={'θοδωρησ':'θεοδωροσ','θοδωροσ':'θεοδωροσ','θοδωρη':'θεοδωροσ','γιωργοσ':'γεωργιοσ','γιωργη':'γεωργιοσ','γιωργησ':'γεωργιοσ','κωστασ':'κωνσταντινοσ','κωστα':'κωνσταντινοσ','κωστησ':'κωνσταντινοσ','ντινοσ':'κωνσταντινοσ','θυμιοσ':'ευθυμιοσ','θυμιο':'ευθυμιοσ','μακησ':'ευθυμιοσ','μακη':'ευθυμιοσ','μπαμπησ':'χαραλαμποσ','μπαμπη':'χαραλαμποσ','χαρησ':'χαραλαμποσ','χαρη':'χαραλαμποσ','τακησ':'παναγιωτησ','τακη':'παναγιωτησ','πανοσ':'παναγιωτησ','πανο':'παναγιωτησ','μητσοσ':'δημητριοσ','μητσο':'δημητριοσ','ακησ':'κλεανθησ','αλεκα':'αλεξανδρα','αλεξ':'αλεξανδρα','λενα':'ελενη','ρενα':'ειρηνη','αγγελη':'αγγελοσ'};
function offWho(e){ // → cid ή null (αν δεν βρεθεί ή είναι αμφίσημο)
  const tt0=normTok(e.title+' '+(e.desc||'')); const tt=[...tt0, ...tt0.map(t=>NICKS[t]).filter(Boolean)]; if(!tt.length) return null; let best=null, bs=0, tie=false;
  for(const c of Object.values(D.crew).filter(c=>!c.inactive)){ const raw=(c.name||''); const nick=(raw.match(/\((.*?)\)/)||[])[1]||''; const parts=normTok(raw.replace(/\(.*?\)/g,'')); const sur=parts[0], firsts=[...parts.slice(1), ...normTok(nick), ...normTok(c.calName||'')];
    let sc=0; if(sur&&tt.some(t=>tokMatch(t,sur))) sc+=2; if(firsts.some(f=>tt.some(t=>tokMatch(t,f)))) sc+=1;
    if(sc>bs){ bs=sc; best=c.id; tie=false; } else if(sc&&sc===bs) tie=true; }
  return bs&&!tie?best:null; }
function calOffMap(){ const key=Object.values(D.crew).map(c=>c.id+(c.updatedAt||'')+(c.inactive?1:0)).join(); if(CAL.offMap&&CAL.offKey===key) return CAL.offMap; CAL.offKey=key; const m={}; for(const e of CAL.offs||[]){ const cid=offWho(e); e._cid=cid; if(!cid) continue; for(let d=e.start; d<=e.end; d=addDays(d,1)) m[cid+'_'+d]=e; } return CAL.offMap=m; }
function calOffsOn(d){ calOffMap(); return (CAL.offs||[]).filter(e=>e.start<=d&&e.end>=d); }
function offChip(e){ return `<div class="cchip repo" title="${esc(e.title)}">😴 ${e._cid?esc(shortName(crewName(e._cid))):'<span style="color:var(--red)">?</span>'} · ${esc(e.title)}</div>`; }
function calOffFor(cid,d){ return calOffMap()[cid+'_'+d]||null; }
function schedItems(c,d){ const s=schedOf(c.id,d); if(s&&((s.items||[]).length)) return s.items; const co=calOffFor(c.id,d); if(co) return [{t:'off', auto:true, cal:co.title}]; const def=postDefault(c,d); return def?[def]:[]; }
/* στο πρόγραμμα: οι μόνιμοι πάντα· οι εξωτερικοί μόνο αν έχουν πρόγραμμα την εβδομάδα ή αν προστέθηκαν */
UI.schExtra=UI.schExtra||[];
function isFree(c){ return c.type==='freelance'; }
function freeInWeek(c,ws){ for(let i=0;i<7;i++){ const s=schedOf(c.id,addDays(ws,i)); if(s&&((s.items||[]).length||s.note)) return true; } return false; }
function crewOrdered(ws){ ws=ws||UI.crewWeek||defWeek(); const all=crewSorted(Object.values(D.crew).filter(c=>!c.inactive));
  const vis=all.filter(c=>!isFree(c)||freeInWeek(c,ws)||UI.schExtra.includes(c.id));
  return [...vis.filter(c=>!crewPost(c)&&!isFree(c)), ...vis.filter(c=>!crewPost(c)&&isFree(c)), ...sortBy(vis.filter(c=>crewPost(c)),c=>(c.post==='office'?'0':'1')+c.name)]; }
function freeHidden(ws){ const vis=new Set(crewOrdered(ws).map(c=>c.id)); return crewSorted(Object.values(D.crew).filter(c=>!c.inactive&&isFree(c)&&!vis.has(c.id))); }
function freeTag(c,ws){ return isFree(c)?` <span class="tag" style="font-size:10.5px">Εξωτ.</span>${UI.schExtra.includes(c.id)&&!freeInWeek(c,ws||UI.crewWeek||defWeek())?` <a href="#" class="xs lk" data-act="sch-free-rm" data-id="${c.id}" data-stop title="Αφαίρεση από το πρόγραμμα">✕</a>`:''}`:''; }
function freeAddBtn(ws, full){ const h=freeHidden(ws); return crewCanEdit()&&h.length?`<button class="btn ${full?'':'sm'}" ${full?'style="width:100%;margin-top:8px"':''} data-act="sch-free-add">＋ Εξωτερικός συνεργάτης</button>`:''; }
ACT['sch-free-rm']=(el,e)=>{ e&&e.preventDefault(); e&&e.stopPropagation(); UI.schExtra=UI.schExtra.filter(x=>x!==el.dataset.id); render(); };
ACT['sch-free-add']=el=>{ const was=document.getElementById('schpop'); schPopClose(); if(was&&was.dataset.k==='free') return; const h=freeHidden();
  const p=document.createElement('div'); p.id='schpop'; p.dataset.k='free';
  p.innerHTML=`<div class="schpop-h"><b>Πρόσθεσε στο πρόγραμμα</b></div>${h.map(c=>`<button class="schq" data-act="sch-free-pick" data-id="${c.id}">${esc(c.name)}${c.role?` <small>${esc(c.role)}</small>`:''}</button>`).join('')}`;
  document.body.appendChild(p); const r=el.getBoundingClientRect(); const vw=document.documentElement.clientWidth; const w=Math.min(320, vw-16);
  p.style.width=w+'px'; p.style.left=Math.max(8, Math.min(r.left+window.scrollX, window.scrollX+vw-w-8))+'px'; p.style.top=(r.bottom+window.scrollY+4)+'px'; };
ACT['sch-free-pick']=el=>{ UI.schExtra=[...new Set([...UI.schExtra, el.dataset.id])]; schPopClose(); render(); };
function jobItem(e){ return {t:'job', ev:e.id, title:e.title, kind:e.kind, loc:e.location||''}; }
function evChip(e){ return `<div class="cchip cal-${e.kind}" title="${esc([e.location,e.desc].filter(Boolean).join(' · '))}">${esc(e.title)}</div>`; }
function evTime(e){ return e.allDay?'':(e.startTime||'')+(e.endTime?'–'+e.endTime:''); }

/* δεδομένα εβδομάδας (και για PDF / εκτύπωση) */
function crewWeekData(ws){
  const days=[...Array(7)].map((_,i)=>addDays(ws,i));
  const people=crewOrdered(ws).map(c=>({...c, off:[...(c.off||[])]}));
  const asg={}, evMap={};
  for(const d of days) for(const e of calOn(d)) evMap[e.id]=evMap[e.id]||{o:calAsOrder(e), list:[]};
  for(const c of people) for(const d of days){ const s=schedOf(c.id,d)||{note:''}; const its=schedItems(D.crew[c.id]||c,d); if(!its.length) continue;
    for(const it of its){
      if(it.t==='off'){ c.off.push({start:d, end:d, note:'Ρεπό', repo:true}); continue; }
      const a={cid:c.id, role:c.role||'', start:d, end:d, from:'', to:'', note:s.note||''};
      if(POSTS[it.t]){ (asg[c.id]=asg[c.id]||[]).push({a, o:{id:it.t, name:POSTS[it.t], status:it.t, start:d, end:d, number:''}}); continue; }
      const e=calById(it.ev); const o=e?calAsOrder(e):{id:it.ev, name:it.title||'Δουλειά', venue:it.loc||'', status:it.kind==='opt'?'option':'reserved', start:d, end:d, number:''};
      (asg[c.id]=asg[c.id]||[]).push({a, o}); (evMap[o.id]=evMap[o.id]||{o, list:[]}).list.push(a); } }
  // ίδιο άτομο σε συνεχόμενες μέρες της ίδιας δουλειάς → μία γραμμή με διάστημα
  for(const x of Object.values(evMap)){ const by={}; for(const a of sortBy(x.list,a=>a.start)){ const p=by[a.cid]; if(p&&addDays(p.end,1)===a.start&&!a.from&&!p.to){ p.end=a.start; } else if(!p) by[a.cid]={...a}; else { by[a.cid+'_'+a.start]={...a}; } } x.list=Object.values(by); }
  return {days, people, asg, orders:sortBy(Object.values(evMap),x=>x.o.start+(x.o.startTime||''))};
}
function calAsOrder(e){ return {id:e.id, name:e.title, venue:e.location||'', status:e.kind==='opt'?'option':'reserved', start:e.start, end:e.end, startTime:e.allDay?'':e.startTime, endTime:e.allDay?'':e.endTime, number:'', desc:e.desc||''}; }

function schedChip(it, d){ if(it.t==='off') return `<span class="cchip repo${it.cal?' auto':''}" ${it.cal?`title="Από το ημερολόγιο: ${esc(it.cal)}"`:''}>😴 Ρεπό${it.cal?' <small>📅</small>':''}</span>`;
  const tm='';
  if(POSTS[it.t]) return `<span class="cchip ${it.t}${it.auto?' auto':''}" ${it.auto?'title="Μόνιμη θέση (αυτόματα Δευτέρα–Παρασκευή)"':''}>${POSTS[it.t]}${tm?` <small>${esc(tm)}</small>`:''}</span>`;
  const e=calById(it.ev); const kind=e?e.kind:(it.kind||'ok');
  return `<span class="cchip cal-${kind}" title="${esc((e&&e.location)||it.loc||'')}">${tm?`<small>${esc(tm)}</small> `:''}${esc((e&&e.title)||it.title||'Δουλειά')}${e?'':' <small>(διαγράφηκε)</small>'}</span>`; }

function crewSchedule(){ if(isM()) return crewScheduleM(); if(schMode()==='day'||(UI.schPerson&&D.crew[UI.schPerson])) return `<div class="schdesk">${crewScheduleM()}</div>`;
  calLoad();
  const t=today(); const ws=UI.crewWeek||defWeek(); const days=[...Array(7)].map((_,i)=>addDays(ws,i));
  const people=crewOrdered(ws); const edit=crewCanEdit(); const firstPost=people.find(c=>crewPost(c));
  const head=days.map(d=>{ const dt=new Date(d+'T00:00:00'); return `<th class="${d===t?'td':''} ${[0,6].includes(dt.getDay())?'we':''} dayh" data-act="sch-goday" data-d="${d}" title="Δες μόνο αυτή την ημέρα">${DOW_S[dt.getDay()]}<br><b>${dt.getDate()}/${dt.getMonth()+1}</b></th>`; }).join('');
  const evRow=`<tr class="evrow"><th class="nm"><b>📅 Δουλειές</b><div class="xs muted">από το ημερολόγιο</div></th>${days.map(d=>`<td class="${d===t?'td':''}">${calOn(d).map(e=>evChip(e)).join('')+calOffsOn(d).map(offChip).join('')||'<span class="faint xs">—</span>'}</td>`).join('')}</tr>`;
  const empty={}; let emptyN=0;
  const rows=people.map(c=>`${c===firstPost?`<tr class="postsep"><th colspan="8">🏢 Γραφείο & υποστήριξη <span class="xs muted">(μόνιμη θέση Δευτέρα–Παρασκευή, εκτός αν δώσεις κάτι άλλο)</span></th></tr>`:''}<tr class="${crewPost(c)?'postrow':''}"><th class="nm"><div class="pcell">${crewAv(c,26)}<div><a class="lk" href="#" data-act="crew-edit" data-id="${c.id}">${esc(c.name)}</a>${freeTag(c,ws)}<div class="xs muted">${esc(c.role||'')}</div></div></div></th>${days.map(d=>{
      const s=schedOf(c.id,d); const leave=onLeave(c,d); const items=schedItems(c,d);
      const jobs=items.filter(i=>i.t==='job'); const clash=jobs.length>1&&new Set(jobs.map(j=>j.ev)).size>1;
      if(!items.length&&!leave&&!crewPost(c)){ empty[d]=(empty[d]||0)+1; emptyN++; }
      return `<td class="schcell ${d===t?'td':''} ${clash?'clash':''} ${edit?'ed':''}" ${edit?`data-act="sch-cell" data-cid="${c.id}" data-d="${d}"`:''}>${leave?`<span class="cchip off" title="${esc(leave.note||'')}">${esc(leave.note||'Άδεια')}</span>`:''}${items.map(it=>schedChip(it,d)).join('')}${s&&s.note?`<div class="xs muted">${esc(s.note)}</div>`:''}${!items.length&&!leave&&edit?'<span class="addhint">+</span>':''}</td>`; }).join('')}</tr>`).join('');
  const foot=edit&&people.length?`<tr class="emptyrow"><th class="nm xs muted">Χωρίς πρόγραμμα</th>${days.map(d=>`<td>${empty[d]?`<span class="xs" style="color:var(--orange)">⚠ ${empty[d]}</span> <a href="#" class="xs lk" data-act="sch-fill" data-d="${d}" title="Ρεπό σε όσους δεν έχουν πρόγραμμα αυτή τη μέρα">→ ρεπό</a>`:'<span class="xs" style="color:var(--green)">✓</span>'}<div><a href="#" class="xs lk" data-act="sch-all" data-d="${d}" title="Βάλε όλους μαζί σε δουλειά, Αποθήκη ή Ρεπό αυτή τη μέρα">👥 Όλοι…</a></div></td>`).join('')}</tr>`:'';
  const calInfo=CAL.feeds?`<span class="xs muted">Ημερολόγιο: ${CAL.loading?'ενημέρωση…':CAL.at?'ενημερώθηκε '+new Date(CAL.at).toLocaleTimeString('el-GR',{hour:'2-digit',minute:'2-digit'}):''}</span> <button class="btn sm ghost" data-act="cal-refresh" title="Ανανέωση από το Google">↻</button>`
    :`<span class="xs" style="color:var(--orange)">Δεν έχει συνδεθεί ημερολόγιο.${can('admin')?' <a class="lk" href="#setup-calendar">Σύνδεση →</a>':''}</span>`;
  return `<div class="schseg-d">${schModeSeg()}</div><div class="row" style="margin-bottom:12px;gap:6px;flex-wrap:wrap"><button class="btn" data-act="crew-wk" data-v="-7">‹</button><button class="btn" data-act="crew-wk" data-v="0">Αυτή η εβδομάδα</button><button class="btn" data-act="crew-wk" data-v="7">›</button>
      <b style="margin:0 8px">${weekLabel(ws)}</b>${calInfo}<div class="grow"></div><button class="btn keep-m" data-act="crew-wk-print">📄 PDF εβδομάδας</button></div>
    ${people.length?`<div class="card p0"><div class="cal crewcal"><table><thead><tr><th class="nm">Άτομο</th>${head}</tr></thead><tbody>${evRow}${rows}${foot}</tbody></table></div></div>
    ${freeAddBtn(ws)?`<div style="margin-top:8px">${freeAddBtn(ws)}</div>`:''}
    <div class="small muted schleg" style="margin-top:8px">${edit?'Πάτα ένα κελί για να διαλέξεις δουλειά, Αποθήκη, Γραφείο ή Ρεπό. ':''}<span class="cchip cal-ok">κλεισμένη</span> <span class="cchip cal-opt">προς επιβεβαίωση</span> <span class="cchip wh">🏭 Αποθήκη</span> <span class="cchip office">🏢 Γραφείο</span> <span class="cchip repo">😴 Ρεπό</span> · Κόκκινο κελί = δύο διαφορετικές δουλειές την ίδια μέρα.</div>`
    :'<div class="card empty"><b>Δεν υπάρχουν άτομα</b>Πρόσθεσε πρώτα το προσωπικό σου.</div>'}`;
}

/* ---------- κινητό: προβολή ανά ημέρα ---------- */
/* προβολή Ημέρα/Εβδομάδα: χωριστή επιλογή για κινητό (προεπ. Ημέρα) και υπολογιστή (προεπ. Εβδομάδα) */
const SCHK=()=>isM()?'schMode':'schModeD';
function schMode(){ try{ return localStorage.getItem(SCHK())||(isM()?'day':'week'); }catch(e){ return isM()?'day':'week'; } }
function setSchMode(v){ try{ localStorage.setItem(SCHK(),v); }catch(e){} }
ACT['sch-mode']=el=>{ setSchMode(el.dataset.v); schPopClose(); render(); };
function schModeSeg(){ const SCHM=schMode(); return `<div class="seg schseg"><button class="${SCHM==='day'?'on':''}" data-act="sch-mode" data-v="day">Ημέρα</button><button class="${SCHM==='week'?'on':''}" data-act="sch-mode" data-v="week">Εβδομάδα</button></div>`; }
function shortName(n){ const p=(n||'').replace(/\(.*?\)/g,'').trim().split(/\s+/); return p.length>1?p[0]+' '+p[1][0]+'.':p[0]||''; }
function miniChip(it){ if(it.t==='off') return '<span class="mc repo">😴</span>'; if(it.t==='wh') return `<span class="mc wh${it.auto?' auto':''}">🏭</span>`; if(it.t==='office') return `<span class="mc office${it.auto?' auto':''}">🏢</span>`;
  const e=calById(it.ev); const k=e?e.kind:(it.kind||'ok'); return `<span class="mc cal-${k}">${esc((e&&e.title)||it.title||'Δουλειά')}</span>`; }
function crewWeekM(){
  const t=today(); const ws=UI.crewWeek||defWeek(); const days=[...Array(7)].map((_,i)=>addDays(ws,i));
  const people=crewOrdered(ws); const edit=crewCanEdit(); const firstPost=people.find(c=>crewPost(c));
  const head=days.map(d=>{ const dt=new Date(d+'T00:00:00'); return `<th class="${d===t?'td':''} ${[0,6].includes(dt.getDay())?'we':''}" data-act="sch-goday" data-d="${d}">${DOW_S[dt.getDay()]}<br><b>${dt.getDate()}</b></th>`; }).join('');
  const evRow=`<tr class="wm-ev"><th>📅</th>${days.map(d=>{ const n=calOn(d); return `<td data-act="sch-goday" data-d="${d}">${n.length?n.map(e=>`<span class="mc cal-${e.kind}">${esc(e.title)}</span>`).join(''):''}</td>`; }).join('')}</tr>`;
  const rows=people.map(c=>`${c===firstPost?`<tr class="wm-sep"><th colspan="8">🏢 Γραφείο & υποστήριξη</th></tr>`:''}<tr><th class="wm-n" data-act="sch-person" data-cid="${c.id}">${esc(shortName(c.name))}</th>${days.map(d=>{ const leave=onLeave(c,d); const items=schedItems(c,d);
    return `<td class="${d===t?'td':''}" ${edit?`data-act="sch-cell" data-cid="${c.id}" data-d="${d}"`:''}>${leave?'<span class="mc off">Άδ.</span>':''}${items.map(miniChip).join('')}</td>`; }).join('')}</tr>`).join('');
  return `<div class="row" style="margin-bottom:10px;gap:6px;flex-wrap:nowrap"><button class="btn" data-act="crew-wk" data-v="-7">‹</button><b class="grow" style="text-align:center;font-size:14px">${weekLabel(ws)}</b><button class="btn" data-act="crew-wk" data-v="7">›</button></div>
    ${people.length?`<div class="card p0 wm"><table><thead><tr><th></th>${head}</tr></thead><tbody>${evRow}${rows}</tbody></table></div>
    <div class="xs muted" style="margin-top:6px">🏭 Αποθήκη · 🏢 Γραφείο · 😴 Ρεπό · πάτα μια μέρα πάνω για να τη δεις ολόκληρη.</div>${freeAddBtn(ws,true)}
    <div class="row" style="margin-top:10px;gap:6px"><button class="btn grow" data-act="crew-wk" data-v="0">Αυτή η εβδομάδα</button><button class="btn grow keep-m" data-act="crew-wk-print">📄 PDF εβδομάδας</button></div>`
    :'<div class="card empty"><b>Δεν υπάρχουν άτομα</b></div>'}`;
}
ACT['sch-goday']=el=>{ UI.schDay=el.dataset.d; setSchMode('day'); schPopClose(); render(); window.scrollTo(0,0); };
ACT['sch-person']=el=>{ UI.schPerson=el.dataset.cid; schPopClose(); render(); window.scrollTo(0,0); };
ACT['sch-person-x']=()=>{ UI.schPerson=null; schPopClose(); render(); };
function crewPersonM(c){
  const t=today(); const ws=UI.crewWeek||defWeek(); const days=[...Array(7)].map((_,i)=>addDays(ws,i)); const edit=crewCanEdit();
  const rows=days.map(d=>{ const dt=new Date(d+'T00:00:00'); const leave=onLeave(c,d); const items=schedItems(c,d); const s=schedOf(c.id,d);
    return `<div class="schm-row ${edit?'ed':''} ${d===t?'tdrow':''}" ${edit?`data-act="sch-cell" data-cid="${c.id}" data-d="${d}"`:''}>
      <div class="pv-d ${[0,6].includes(dt.getDay())?'we':''}"><span>${DOW_S[dt.getDay()]}</span><b>${dt.getDate()}/${dt.getMonth()+1}</b></div>
      <div class="pv-c">${leave?`<span class="cchip off">${esc(leave.note||'Άδεια')}</span>`:''}${items.map(it=>schedChip(it,d)).join('')}${!items.length&&!leave?`<span class="schm-empty">${edit?'＋ επιλογή':'—'}</span>`:''}${s&&s.note?`<div class="xs muted">📝 ${esc(s.note)}</div>`:''}</div></div>`; }).join('');
  // επόμενες δουλειές (από σήμερα και μετά, όλες οι εβδομάδες)
  const fut={}; Object.values(D.sched||{}).filter(x=>x.cid===c.id&&x.date>=t).forEach(x=>(x.items||[]).filter(i=>i.t==='job').forEach(i=>{ const e=calById(i.ev); const k=i.ev||i.title; const f=fut[k]=fut[k]||{title:(e&&e.title)||i.title||'Δουλειά', kind:e?e.kind:(i.kind||'ok'), loc:(e&&e.location)||i.loc||'', ds:[]}; f.ds.push(x.date); }));
  const futL=sortBy(Object.values(fut),f=>f.ds.sort()[0]);
  const rng=ds=>{ ds.sort(); const a=fmtD(ds[0]).slice(0,5), b=fmtD(ds[ds.length-1]).slice(0,5); return a===b?a:`${a} – ${b}`; };
  const cnt={job:0,wh:0,office:0,off:0}; days.forEach(d=>schedItems(c,d).forEach(i=>{ if(cnt[i.t]!=null) cnt[i.t]++; }));
  return `<div class="row" style="gap:10px;margin-bottom:10px;align-items:center"><button class="btn" data-act="sch-person-x">‹ Όλοι</button>${crewAv(c,36)}<div class="grow"><b style="font-size:16px">${esc(c.name)}</b>${c.role||c.phone?`<div class="xs muted">${esc([c.role,c.phone].filter(Boolean).join(' · '))}</div>`:''}</div>${c.phone?`<a class="btn" href="tel:${esc(c.phone)}">📞</a>`:''}</div>
    <div class="row" style="margin-bottom:10px;gap:6px;flex-wrap:nowrap"><button class="btn" data-act="crew-wk" data-v="-7">‹</button><b class="grow" style="text-align:center;font-size:14px">${weekLabel(ws)}</b><button class="btn" data-act="crew-wk" data-v="7">›</button></div>
    <div class="xs muted" style="margin:-4px 0 8px;text-align:center">${[cnt.job&&`${cnt.job} μέρες δουλειά`, cnt.wh&&`${cnt.wh} αποθήκη`, cnt.office&&`${cnt.office} γραφείο`, cnt.off&&`${cnt.off} ρεπό`].filter(Boolean).join(' · ')||'Κενή εβδομάδα'}</div>
    <div class="card p0 schm">${rows}</div>
    ${futL.length?`<div class="small b" style="margin:14px 2px 6px">📅 Επόμενες δουλειές</div><div class="card p0">${futL.map(f=>`<div class="pv-f"><span class="cchip cal-${f.kind}">${esc(f.title)}</span><div class="xs muted">${rng(f.ds)}${f.loc?' · 📍 '+esc(f.loc):''}</div></div>`).join('')}</div>`:''}
    <button class="btn" style="width:100%;margin-top:10px" data-act="crew-wk" data-v="0">Αυτή η εβδομάδα</button>`;
}
function crewScheduleM(){
  calLoad(); if(UI.schPerson&&D.crew[UI.schPerson]) return crewPersonM(D.crew[UI.schPerson]); if(schMode()==='week') return schModeSeg()+crewWeekM();
  const t=today(); const ws=UI.crewWeek||defWeek(); const days=[...Array(7)].map((_,i)=>addDays(ws,i));
  let d=UI.schDay; if(!days.includes(d)) d=days.includes(t)?t:ws;
  const people=crewOrdered(ws); const edit=crewCanEdit(); const firstPost=people.find(c=>crewPost(c));
  const evs=calOn(d); let empty=0;
  const tabs=days.map(x=>{ const dt=new Date(x+'T00:00:00'); const n=calOn(x).length;
    return `<button class="schday ${x===d?'on':''} ${x===t?'td':''} ${[0,6].includes(dt.getDay())?'we':''}" data-act="sch-day" data-d="${x}"><span>${DOW_S[dt.getDay()]}</span><b>${dt.getDate()}</b>${n?`<i>${n}</i>`:'<i>&nbsp;</i>'}</button>`; }).join('');
  const rows=people.map(c=>{ const leave=onLeave(c,d); const items=schedItems(c,d); const s=schedOf(c.id,d);
    const jobs=items.filter(i=>i.t==='job'); const clash=jobs.length>1&&new Set(jobs.map(j=>j.ev)).size>1;
    if(!items.length&&!leave&&!crewPost(c)) empty++;
    return `${c===firstPost?`<div class="schm-sep">🏢 Γραφείο & υποστήριξη</div>`:''}<div class="schm-row ${clash?'clash':''} ${edit?'ed':''}" ${edit?`data-act="sch-cell" data-cid="${c.id}" data-d="${d}"`:''}>
      <div class="schm-p" data-act="sch-person" data-cid="${c.id}">${crewAv(c,32)}<div class="schm-n">${esc(c.name)}${freeTag(c,ws)}${s&&s.note?`<div class="xs muted">${esc(s.note)}</div>`:''}</div></div>
      <div class="schm-c">${leave?`<span class="cchip off">${esc(leave.note||'Άδεια')}</span>`:''}${items.map(it=>schedChip(it,d)).join('')}${!items.length&&!leave?`<span class="schm-empty">${edit?'＋ επιλογή':'—'}</span>`:''}</div></div>`; }).join('');
  const calInfo=CAL.feeds?`<button class="btn sm ghost" data-act="cal-refresh" title="Ανανέωση από το Google">↻ ${CAL.loading?'…':''}</button>`:(can('admin')?`<a class="lk xs" href="#setup-calendar">Σύνδεση ημερολογίου →</a>`:'');
  return schModeSeg()+`<div class="row" style="margin-bottom:10px;gap:6px;flex-wrap:nowrap"><button class="btn" data-act="crew-wk" data-v="-7">‹</button><b class="grow" style="text-align:center;font-size:14px">${weekLabel(ws)}</b><button class="btn" data-act="crew-wk" data-v="7">›</button></div>
    <div class="schdays">${tabs}</div>
    <div class="card schm-evs"><div class="row" style="justify-content:space-between;margin-bottom:4px"><b class="small">📅 Δουλειές ${DOW_L[new Date(d+'T00:00:00').getDay()]} ${fmtD(d).slice(0,5)}</b>${calInfo}</div>${evs.length?evs.map(evChip).join(''):'<div class="xs muted">Καμία δουλειά στο ημερολόγιο.</div>'}${calOffsOn(d).map(offChip).join('')}</div>
    ${people.length?`<div class="card p0 schm">${rows}</div>${freeAddBtn(ws,true)}
      ${edit?`<button class="btn" style="width:100%;margin-top:8px" data-act="sch-all" data-d="${d}">👥 Όλοι μαζί σε… (δουλειά / Αποθήκη / Ρεπό)</button>`:''}
      ${edit&&empty?`<button class="btn" style="width:100%;margin-top:8px" data-act="sch-fill" data-d="${d}">😴 Ρεπό σε όσους δεν έχουν πρόγραμμα (${empty})</button>`:''}
      <div class="row" style="margin-top:10px;gap:6px"><button class="btn grow" data-act="crew-wk" data-v="0">Αυτή η εβδομάδα</button><button class="btn grow keep-m" data-act="crew-wk-print">📄 PDF εβδομάδας</button></div>`
    :'<div class="card empty"><b>Δεν υπάρχουν άτομα</b>Πρόσθεσε πρώτα το προσωπικό σου.</div>'}`;
}
ACT['sch-day']=el=>{ UI.schDay=el.dataset.d; schPopClose(); render(); };

/* ---------- γρήγορη επιλογή κάτω από το κουτάκι ---------- */
function schPopClose(){ const p=document.getElementById('schpop'); if(p) p.remove(); document.querySelectorAll('.schsel').forEach(x=>x.classList.remove('schsel')); }
document.addEventListener('pointerdown', e=>{ const p=document.getElementById('schpop'); if(p&&!p.contains(e.target)&&!e.target.closest('[data-act="sch-cell"]')) schPopClose(); }, true);
window.addEventListener('hashchange', schPopClose);
ACT['sch-cell']=el=>{ if(!crewCanEdit()) return; const cid=el.dataset.cid, d=el.dataset.d; const c=D.crew[cid]; if(!c) return;
  const was=document.getElementById('schpop'); if(was&&was.dataset.k===cid+'_'+d){ schPopClose(); return; } schPopClose(); calLoad();
  const s=schedOf(cid,d); const items=(s&&s.items)||[]; const def=!items.length?postDefault(c,d):null;
  const on=k=>k.startsWith('ev:')?items.some(i=>i.t==='job'&&i.ev===k.slice(3)):(items.some(i=>i.t===k)||(def&&def.t===k));
  const dt=new Date(d+'T00:00:00'); const evs=calOn(d);
  const b=(k,lab,cls)=>`<button class="schq ${cls||''} ${on(k)?'on':''}" data-act="sch-q" data-k="${esc(k)}">${on(k)?'✓ ':''}${lab}</button>`;
  const p=document.createElement('div'); p.id='schpop'; p.dataset.k=cid+'_'+d; p.dataset.cid=cid; p.dataset.d=d;
  p.innerHTML=`<div class="schpop-h"><b>${esc(c.name)}</b> <span class="muted">· ${DOW_L[dt.getDay()]} ${dt.getDate()}/${dt.getMonth()+1}</span></div>
    ${evs.length?`<div class="schpop-l">Δουλειές</div>${evs.map(e=>b('ev:'+e.id, esc(e.title)+(e.location?` <small>📍 ${esc(e.location)}</small>`:''), 'cal-'+e.kind)).join('')}`:''}
    <div class="schpop-g">${b('wh','🏭 Αποθήκη','wh')}${b('office','🏢 Γραφείο','office')}${b('off','😴 Ρεπό','repo')}</div>
    <div class="schpop-f"><button class="btn sm ghost" data-act="sch-q" data-k="clear">Καθαρισμός</button><button class="btn sm ghost" data-act="sch-more">✎ Σημείωση…</button></div>`;
  document.body.appendChild(p); el.classList.add('schsel');
  const r=el.getBoundingClientRect(); const vw=document.documentElement.clientWidth; const w=Math.min(340, vw-16);
  p.style.width=w+'px'; p.style.left=Math.max(8, Math.min(r.left+window.scrollX, window.scrollX+vw-w-8))+'px'; p.style.top=(r.bottom+window.scrollY+4)+'px';
  const pr=p.getBoundingClientRect(); if(pr.bottom>window.innerHeight-70) window.scrollBy({top:pr.bottom-window.innerHeight+80, behavior:'smooth'}); };
ACT['sch-more']=()=>{ const p=document.getElementById('schpop'); if(!p) return; const cid=p.dataset.cid, d=p.dataset.d; schPopClose();
  const s=schedOf(cid,d); M={type:'sch', cid, d, items:deepCopy((s&&s.items)||[]), note:(s&&s.note)||'', span:{}, redraw:drawSch}; drawSch(); };
ACT['sch-q']=async el=>{ const p=document.getElementById('schpop'); if(!p) return; const cid=p.dataset.cid, d=p.dataset.d, k=el.dataset.k; const c=D.crew[cid];
  const id=schedId(cid,d); const s=deepCopy(D.sched[id]||{cid, date:d, items:[], note:''}); let items=s.items||[]; const ops=[]; let label;
  if(k==='clear'){ items=[]; label='καθαρισμός'; }
  else if(k.startsWith('ev:')){ const e=calById(k.slice(3)); if(!e) return; const had=items.some(i=>i.t==='job'&&i.ev===e.id);
    if(had) items=items.filter(i=>!(i.t==='job'&&i.ev===e.id));
    else { items=items.filter(i=>i.t==='job'); items.push(jobItem(e));
      for(let x=e.start; x<=e.end; x=addDays(x,1)){ if(x===d) continue; const sid=schedId(cid,x); const o=deepCopy(D.sched[sid]||{cid, date:x, items:[], note:''});
        if((o.items||[]).some(i=>i.t==='job'&&i.ev===e.id)) continue; o.items=(o.items||[]).filter(i=>i.t==='job'); o.items.push(jobItem(e)); ops.push({op:'put', coll:'sched', id:sid, doc:o}); } }
    label=e.title; }
  else { const def=postDefault(c,d)||(crewPost(c)===k?{t:k}:null);
    if(def&&def.t===k) items=[];                       // η μόνιμη θέση του → επιστροφή στο αυτόματο
    else if(items.length===1&&items[0].t===k) items=[]; // ξαναπάτημα → αφαίρεση
    else items=[{t:k}];
    label={wh:'Αποθήκη',office:'Γραφείο',off:'Ρεπό'}[k]; }
  s.items=items; ops.unshift(items.length||s.note?{op:'put', coll:'sched', id, doc:s}:{op:'del', coll:'sched', id});
  schPopClose(); commit(ops, `Πρόγραμμα: ${crewName(cid)} ${fmtD(d)} → ${label}`, true, true); };
ACT['cal-refresh']=async()=>{ CAL.loading=true; render(); try{ await api('/api/cal/refresh',{}); }catch(e){ toast(e.error,true); } CAL.loading=false; await calLoad(true); render(); };
ACT['sch-fill']=(el,e)=>{ e&&e.preventDefault(); const d=el.dataset.d; const ops=[];
  for(const c of crewOrdered(weekStart(d)).filter(c=>!crewPost(c))){ const s=schedOf(c.id,d); const leave=(c.off||[]).find(x=>x.start<=d&&(x.end||x.start)>=d); if((s&&(s.items||[]).length)||leave) continue; ops.push({op:'put', coll:'sched', id:schedId(c.id,d), doc:{cid:c.id, date:d, items:[{t:'off'}], note:''}}); }
  if(ops.length) commit(ops, `Ρεπό σε ${ops.length} άτομα (${fmtD(d)})`, false, true); };

/* ---------- παράθυρο κελιού ---------- */
function drawSch(){ const m=M, c=D.crew[m.cid], d=m.d; const dt=new Date(d+'T00:00:00'); const evs=calOn(d);
  const has=t=>m.items.find(i=>i.t===t); const jobOf=id=>m.items.find(i=>i.t==='job'&&i.ev===id);
  const orphan=m.items.filter(i=>i.t==='job'&&!evs.some(e=>e.id===i.ev));
  const tm=(it,k)=>`<span class="row" style="gap:4px;flex-wrap:nowrap"><input type="time" data-sch-t="${k}" data-f="from" value="${esc(it.from||'')}"><span class="muted">–</span><input type="time" data-sch-t="${k}" data-f="to" value="${esc(it.to||'')}"></span>`;
  const evRow=e=>{ const it=jobOf(e.id); const multi=e.start!==e.end;
    return `<div class="schopt ${it?'on':''} cal-${e.kind}"><label class="row" style="gap:10px;flex-wrap:nowrap;cursor:pointer"><input type="checkbox" data-sch-ev="${e.id}" ${it?'checked':''}><span class="grow"><b>${esc(e.title)}</b><div class="xs muted">${e.kind==='opt'?'🟠 προς επιβεβαίωση':'🟢 κλεισμένη'}${multi?` · ${fmtD(e.start).slice(0,5)}–${fmtD(e.end).slice(0,5)}`:''}${e.location?' · 📍 '+esc(e.location):''}</div></span></label>
      ${it&&multi?`<div class="schsub">${multi?`<label class="xs row" style="gap:6px"><input type="checkbox" data-sch-span="${e.id}" ${m.span[e.id]!==false?'checked':''}> και τις υπόλοιπες ημέρες της δουλειάς</label>`:''}</div>`:''}</div>`; };
  openModal(`<div class="dlg-h"><h2>${esc(c.name)} · ${DOW_L[dt.getDay()]} ${dt.getDate()}/${dt.getMonth()+1}</h2><button class="icon" data-act="modal-close">✕</button></div>
  <div class="dlg-b">
    ${crewPost(c)&&!m.items.length?`<div class="xs muted" style="margin-bottom:6px">Χωρίς επιλογή → ${POSTS[c.post]} (μόνιμη θέση, Δευτέρα–Παρασκευή).</div>`:''}
    <div class="small b">Δουλειές της ημέρας</div>
    ${evs.length?evs.map(evRow).join(''):`<div class="xs muted">Δεν υπάρχουν δουλειές στο ημερολόγιο αυτή τη μέρα.</div>`}
    ${orphan.map(it=>`<div class="schopt on"><label class="row" style="gap:10px;cursor:pointer"><input type="checkbox" checked data-sch-orphan="${esc(it.ev)}"><span><b>${esc(it.title||'Δουλειά')}</b> <span class="xs muted">(δεν υπάρχει πια στο ημερολόγιο)</span></span></label></div>`).join('')}
    <div class="small b" style="margin-top:6px">Ή</div>
    <div class="schopt ${has('wh')?'on':''}"><label class="row" style="gap:10px;cursor:pointer"><input type="checkbox" data-sch-k="wh" ${has('wh')?'checked':''}><b>🏭 Αποθήκη</b></label></div>
    <div class="schopt ${has('office')?'on':''}"><label class="row" style="gap:10px;cursor:pointer"><input type="checkbox" data-sch-k="office" ${has('office')?'checked':''}><b>🏢 Γραφείο</b></label></div>
    <div class="schopt ${has('off')?'on':''}"><label class="row" style="gap:10px;cursor:pointer"><input type="checkbox" data-sch-k="off" ${has('off')?'checked':''}><b>😴 Ρεπό</b></label></div>
    <label class="f">Σημείωση (φαίνεται στο πρόγραμμα)<input type="text" data-sch-note value="${esc(m.note)}" placeholder="π.χ. ραντεβού 08:00 στην αποθήκη"></label>
  </div>
  <div class="dlg-f"><button class="btn" data-act="sch-clear" style="margin-right:auto">Καθαρισμός</button><button class="btn" data-act="modal-close">Άκυρο</button><button class="btn pri" data-act="sch-save" data-primary>Αποθήκευση</button></div>`); }
ON_CHANGE.push(el=>{ if(!M||M.type!=='sch') return false; const m=M;
  if(el.dataset.schEv){ const e=calById(el.dataset.schEv); if(el.checked){ m.items=m.items.filter(i=>i.t!=='off'); m.items.push(jobItem(e)); } else m.items=m.items.filter(i=>!(i.t==='job'&&i.ev===e.id)); drawSch(); return true; }
  if(el.dataset.schOrphan){ m.items=m.items.filter(i=>!(i.t==='job'&&i.ev===el.dataset.schOrphan)); drawSch(); return true; }
  if(el.dataset.schK){ const k=el.dataset.schK; if(el.checked){ if(k==='off') m.items=[]; else m.items=m.items.filter(i=>i.t!=='off'); m.items.push({t:k}); } else m.items=m.items.filter(i=>i.t!==k); drawSch(); return true; }
  if(el.dataset.schSpan){ m.span[el.dataset.schSpan]=el.checked; return true; }
  if(el.dataset.schT){ const [k,id]=el.dataset.schT.split(':'); const it=POSTS[k]?m.items.find(i=>i.t===k):m.items.find(i=>i.t==='job'&&i.ev===id); if(it) it[el.dataset.f]=el.value; return true; }
  return false; });
ON_INPUT.push(el=>{ if(M&&M.type==='sch'&&el.hasAttribute('data-sch-note')){ M.note=el.value; return true; } return false; });
ACT['sch-clear']=()=>{ M.items=[]; M.note=''; drawSch(); };
ACT['sch-save']=async()=>{ const m=M; const ops=[]; const id=schedId(m.cid,m.d);
  const doc={cid:m.cid, date:m.d, items:m.items, note:(m.note||'').trim()};
  ops.push(doc.items.length||doc.note?{op:'put', coll:'sched', id, doc}:{op:'del', coll:'sched', id});
  // δουλειές πολλών ημερών: ίδια ανάθεση και στις υπόλοιπες μέρες
  for(const it of m.items.filter(i=>i.t==='job')){ const e=calById(it.ev); if(!e||e.start===e.end||m.span[e.id]===false) continue;
    for(let d=e.start; d<=e.end; d=addDays(d,1)){ if(d===m.d) continue; const sid=schedId(m.cid,d); const s=deepCopy(D.sched[sid]||{cid:m.cid, date:d, items:[], note:''});
      if((s.items||[]).some(x=>x.t==='job'&&x.ev===e.id)) continue; s.items=(s.items||[]).filter(x=>x.t!=='off'); s.items.push(jobItem(e)); ops.push({op:'put', coll:'sched', id:sid, doc:s}); } }
  if(await commit(ops, `Πρόγραμμα: ${crewName(m.cid)} ${fmtD(m.d)}`, true)) closeModal(); };

/* ---------- ρυθμίσεις ημερολογίων ---------- */
const CALCFG={ data:null, edit:null };
const GCOLORS=[['10','Βασιλικός','#0b8043'],['2','Φασκόμηλο','#33b679'],['6','Μανταρίνι','#f4511e'],['5','Μπανάνα','#f6bf26'],['11','Ντομάτα','#d50000'],['4','Φλαμίνγκο','#e67c73'],['3','Σταφύλι','#8e24aa'],['1','Λεβάντα','#7986cb'],['7','Παγώνι','#039be5'],['9','Μύρτιλο','#3f51b5'],['8','Γραφίτης','#616161'],['0','Χρώμα ημερολογίου (χωρίς χρώμα)','#a0a0a0']];
function isGASUrl(u){ return /script\.google\.com\/macros\//.test(u||''); }
function calSetupBody(){
  if(!CALCFG.data){ api('/api/cal/config').then(r=>{ CALCFG.data=r; CALCFG.edit=(r.feeds||[]).map((f,i)=>({keep:i+1, url:'', mask:f.url, kind:f.kind, name:f.name, gas:!!f.gas, okColors:f.okColors||(f.gas?['10','2']:null), optColors:f.optColors||(f.gas?['6']:null), offColors:f.offColors||(f.gas?['5']:null), seen:f.seen||{}})); if(!CALCFG.edit.length) CALCFG.edit=[{url:'',kind:'ok',name:'Κλεισμένες δουλειές'}]; render(); }).catch(e=>toast(e.error,true)); return '<div class="muted">Φόρτωση…</div>'; }
  const st=CALCFG.data.feeds||[];
  return `<div class="small muted">Το πρόγραμμα διαβάζει τις δουλειές από το Google ημερολόγιο (μόνο ανάγνωση, κάθε 5 λεπτά) και τις δείχνει στο <a class="lk" href="#crew">Συνεργείο → Πρόγραμμα</a>.</div>
  <div class="calhow"><b>Πού βρίσκω τη διεύθυνση:</b> Google Calendar (υπολογιστής) → ⚙ Ρυθμίσεις → αριστερά διάλεξε το ημερολόγιο → «Ενσωμάτωση ημερολογίου» → <b>«Μυστική διεύθυνση σε μορφή iCal»</b> → αντιγραφή.<br>Βάλε ξεχωριστό ημερολόγιο για τις <b>κλεισμένες</b> (πράσινες) και για τα <b>options</b> (πορτοκαλί). Δουλειές με «OPTION» ή «?» στον τίτλο βγαίνουν πάντα πορτοκαλί.<br><b>Με χρώματα γεγονότων:</b> βάλε τη διεύθυνση του Google Apps Script (…script.google.com/macros/…/exec) και διάλεξε ποια χρώματα είναι κλεισμένες και ποια options.</div>
  ${CALCFG.edit.map((f,i)=>{ const s=f.keep?st[f.keep-1]:null; const gas=f.gas||isGASUrl(f.url); if(gas){ f.okColors=f.okColors||['10','2']; f.optColors=f.optColors||['6']; f.offColors=f.offColors||['5']; }
    return `<div class="calfeed"><div class="f2"><label class="f">Όνομα<input type="text" data-calf="${i}" data-f="name" value="${esc(f.name||'')}" placeholder="π.χ. Κλεισμένες δουλειές"></label>
      ${gas?`<div class="f"><span class="small b">Google Apps Script</span><span class="xs muted">Διαβάζει τα χρώματα των γεγονότων — διάλεξε τι σημαίνει κάθε χρώμα</span></div>`:`<label class="f">Είδος<select data-calf="${i}" data-f="kind"><option value="ok" ${f.kind!=='opt'?'selected':''}>🟢 Κλεισμένες (πράσινο)</option><option value="opt" ${f.kind==='opt'?'selected':''}>🟠 Προς επιβεβαίωση (πορτοκαλί)</option></select></label>`}</div>
      ${gas?`<div class="gcolors">${GCOLORS.map(([id,nm,hex])=>{ const v=f.okColors.includes(id)?'ok':f.optColors.includes(id)?'opt':(f.offColors||[]).includes(id)?'off':''; const n=(f.seen||{})[id]||0; return `<label class="gcol"><span class="sw" style="background:${hex}"></span><span class="grow">${nm}${n?` <span class="xs muted">(${n})</span>`:''}</span><select data-calc="${i}" data-c="${id}"><option value="" ${!v?'selected':''}>Αγνόηση</option><option value="ok" ${v==='ok'?'selected':''}>🟢 Κλεισμένη</option><option value="opt" ${v==='opt'?'selected':''}>🟠 Προς επιβεβαίωση</option><option value="off" ${v==='off'?'selected':''}>😴 Ρεπό (όνομα στον τίτλο)</option></select></label>`; }).join('')}</div>`:''}
      <label class="f">Διεύθυνση (μυστική iCal ή Google Apps Script)<input type="text" autocomplete="off" data-calf="${i}" data-f="url" value="${esc(f.url||'')}" placeholder="${f.mask?esc(f.mask)+' (κράτα κενό για να μην αλλάξει)':'https://calendar.google.com/calendar/ical/…/basic.ics'}"></label>
      <div class="row between"><span class="xs ${s&&s.error?'':'muted'}" style="${s&&s.error?'color:var(--red)':''}">${s?(s.error?'⚠ '+esc(s.error):`✓ ${s.count} δουλειές${s.at?' · '+new Date(s.at).toLocaleTimeString('el-GR',{hour:'2-digit',minute:'2-digit'}):''}`):''}${s&&s.gas&&s.writeAt?`<br><span style="${s.writeError?'color:var(--red)':''}">${s.writeError?'⚠ Ρεπό → ημερολόγιο: '+esc(s.writeError):'✓ Τα ρεπό γράφονται στο ημερολόγιο (κίτρινα, από 14:00)'}</span>`:''}</span><button class="btn sm ghost" data-act="calf-del" data-i="${i}">✕ Αφαίρεση</button></div></div>`; }).join('')}
  <div class="row" style="gap:8px"><button class="btn" data-act="calf-add">+ Ημερολόγιο</button><div class="grow"></div><button class="btn" data-act="calf-refresh">↻ Έλεγχος τώρα</button><button class="btn pri" data-act="calf-save">Αποθήκευση</button></div>`; }
ON_INPUT.push(el=>{ if(el.dataset.calf!==undefined&&CALCFG.edit){ CALCFG.edit[+el.dataset.calf][el.dataset.f]=el.value; return true; } return false; });
ON_CHANGE.push(el=>{ if(el.dataset.calf!==undefined&&CALCFG.edit){ CALCFG.edit[+el.dataset.calf][el.dataset.f]=el.value; if(el.dataset.f==='url') render(); return true; } return false; });
ON_CHANGE.push(el=>{ if(el.dataset.calc!==undefined&&CALCFG.edit){ const f=CALCFG.edit[+el.dataset.calc], c=el.dataset.c; f.okColors=(f.okColors||[]).filter(x=>x!==c); f.optColors=(f.optColors||[]).filter(x=>x!==c); f.offColors=(f.offColors||[]).filter(x=>x!==c); if(el.value==='off') f.offColors.push(c); if(el.value==='ok') f.okColors.push(c); if(el.value==='opt') f.optColors.push(c); return true; } return false; });
ACT['calf-add']=()=>{ CALCFG.edit.push({url:'',kind:'opt',name:'Options'}); render(); };
ACT['calf-del']=el=>{ CALCFG.edit.splice(+el.dataset.i,1); render(); };
ACT['calf-save']=async()=>{ try{ await api('/api/cal/config',{feeds:CALCFG.edit.map(f=>({url:(f.url||'').trim(), keep:f.keep||0, kind:f.kind, name:f.name, okColors:(f.gas||isGASUrl(f.url))?(f.okColors||[]):null, optColors:(f.gas||isGASUrl(f.url))?(f.optColors||[]):null, offColors:(f.gas||isGASUrl(f.url))?(f.offColors||[]):null}))}); toast('Αποθηκεύτηκε — ελέγχω τα ημερολόγια…'); setTimeout(async()=>{ CALCFG.data=null; await calLoad(true); render(); }, 4000); }catch(e){ toast(e.error,true); } };
ACT['calf-refresh']=async()=>{ toast('Έλεγχος…'); try{ await api('/api/cal/refresh',{}); CALCFG.data=null; await calLoad(true); render(); }catch(e){ toast(e.error,true); } };

/* 👥 όλοι μαζί: μία επιλογή για όλο το συνεργείο μιας ημέρας */
function schAllPeople(d){ return crewOrdered(weekStart(d)).filter(c=>!crewPost(c)&&!onLeave(c,d)); }
ACT['sch-all']=(el,e)=>{ e&&e.preventDefault(); if(!crewCanEdit()) return; const d=el.dataset.d; const was=document.getElementById('schpop'); schPopClose(); if(was&&was.dataset.k==='all_'+d) return; calLoad();
  const dt=new Date(d+'T00:00:00'); const evs=calOn(d); const ppl=schAllPeople(d); const busy=ppl.filter(c=>schedItems(c,d).length).length;
  const b=(k,lab,cls)=>`<button class="schq ${cls||''}" data-act="sch-allq" data-k="${esc(k)}">${lab}</button>`;
  const p=document.createElement('div'); p.id='schpop'; p.dataset.k='all_'+d; p.dataset.d=d;
  p.innerHTML=`<div class="schpop-h"><b>👥 Όλοι</b> <span class="muted">· ${DOW_L[dt.getDay()]} ${dt.getDate()}/${dt.getMonth()+1} · ${ppl.length} άτομα</span></div>
    ${evs.length?`<div class="schpop-l">Δουλειές</div>${evs.map(e=>b('ev:'+e.id, esc(e.title), 'cal-'+e.kind)).join('')}`:''}
    <div class="schpop-g" style="grid-template-columns:1fr 1fr">${b('wh','🏭 Αποθήκη','wh')}${b('off','😴 Ρεπό','repo')}</div>
    ${busy?`<label class="row xs" style="gap:6px;margin-top:2px;cursor:pointer"><input type="checkbox" id="schAllOw"> Άλλαξε και τους ${busy} που έχουν ήδη πρόγραμμα</label>`:''}
    <div class="xs muted">Δεν αλλάζουν όσοι είναι σε Γραφείο & υποστήριξη ή έχουν άδεια.</div>
    <div class="schpop-f"><button class="btn sm ghost" data-act="sch-allq" data-k="clear">Καθαρισμός όλων</button></div>`;
  document.body.appendChild(p);
  const r=el.getBoundingClientRect(); const vw=document.documentElement.clientWidth; const w=Math.min(340, vw-16);
  p.style.width=w+'px'; p.style.left=Math.max(8, Math.min(r.left+window.scrollX, window.scrollX+vw-w-8))+'px';
  const top=r.bottom+window.scrollY+4; p.style.top=top+'px'; const pr=p.getBoundingClientRect(); if(pr.bottom>window.innerHeight-10) p.style.top=Math.max(window.scrollY+8, r.top+window.scrollY-pr.height-4)+'px'; };
ACT['sch-allq']=el=>{ const p=document.getElementById('schpop'); if(!p) return; const d=p.dataset.d, k=el.dataset.k; const ow=!!(document.getElementById('schAllOw')||{}).checked;
  const e=k.startsWith('ev:')?calById(k.slice(3)):null; if(k.startsWith('ev:')&&!e) return;
  const ops=[]; let n=0;
  for(const c of schAllPeople(d)){ const id=schedId(c.id,d); const s=D.sched[id]; const has=schedItems(c,d).length>0;
    if(k==='clear'){ if(s){ ops.push({op:'del', coll:'sched', id}); n++; } continue; }
    if(has&&!ow) continue;
    const items=e?[jobItem(e)]:[{t:k}]; ops.push({op:'put', coll:'sched', id, doc:{cid:c.id, date:d, items, note:(s&&s.note)||''}}); n++; }
  schPopClose();
  if(!ops.length) return toast('Δεν άλλαξε κανείς — όλοι έχουν ήδη πρόγραμμα. Τσέκαρε «Άλλαξε και όσους έχουν ήδη πρόγραμμα».');
  const lab=e?e.title:({wh:'Αποθήκη',off:'Ρεπό',clear:'καθαρισμός'}[k]);
  commit(ops, `Όλοι ${fmtD(d)} → ${lab} (${n} άτομα)`, false, true); };
