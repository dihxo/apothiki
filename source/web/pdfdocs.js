/* ===================== Έγγραφα σε PDF ===================== */
const PC={ink:'#1d1d1f', mute:'#6b6b70', faint:'#a1a1a6', line:'#e6e6e6', gold:'#a07c00', brand:'#f2c428', card:'#fafaf7', zebra:'#fbfbf8', dark:'#191919', sec:'#fdf3cf'};
const GR_DOW3=['Κυρ','Δευ','Τρί','Τετ','Πέμ','Παρ','Σάβ'];
const wdD=d0=>{ const x=new Date(d0+'T00:00:00'); return GR_DOW3[x.getDay()]+' '+fmtD(d0); };
function UP(s){ return String(s??'').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').normalize('NFC'); }
function pdfSafe(s){ return String(s??'').replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu,'').replace(/\s+/g,' ').trim(); }
async function pdfLogo(){ return LOGO ? await pdfImage(LOGO, 900) : null; }

/* κεφαλίδα κοινή για τα έγγραφα παραγγελίας — επιστρέφει το y κάτω από αυτήν */
function pdfDocHead(P, logo, title, meta){
  const s=settings(), L=14, R=P.W-14; let yl=14;
  if(logo){ const r=P.imageFit(logo, L, 12, 62, 18, 'left'); yl=12+r.h+4; } else { P.text(L,22,s.name||'',{size:18,bold:true}); yl=27; }
  P.text(L, yl+1, pdfSafe(s.name), {size:9,bold:true}); yl+=4.6;
  for(const ln of [[s.address,s.city].filter(Boolean).join(', '), [s.phone?'Τηλ. '+s.phone:'', s.email].filter(Boolean).join(' · '), [s.vat?'ΑΦΜ '+s.vat:'', s.doy?'ΔΟΥ '+s.doy:''].filter(Boolean).join(' · ')]) if(ln){ P.text(L, yl, pdfSafe(ln), {size:8,color:PC.mute}); yl+=3.8; }
  P.text(R, 21, title, {size:15,bold:true,align:'right',spacing:1.2});
  let yr=28; for(const [k,v] of meta){ P.text(R-28, yr, k, {size:8,color:PC.faint,align:'right'}); P.text(R, yr, v, {size:8.5,bold:true,align:'right'}); yr+=4.3; }
  const y=Math.max(yl, yr)+3; P.rect(L, y, R-L, 1.2, {fill:PC.brand, r:0.6}); return y+6;
}
function pdfCards(P, y, cards){ // [{lab, big, lines[]}]
  const L=14, R=P.W-14, gap=5, w=(R-L-gap*(cards.length-1))/cards.length; const inner=w-8;
  const lay=cards.map(c=>{ const bl=P.wrap(pdfSafe(c.big)||'—', inner, 11.5, true); const ls=[]; for(const l of c.lines.filter(Boolean)) ls.push(...P.wrap(pdfSafe(l.t||l), inner, 8.6, !!l.b).map(t=>({t,b:!!l.b}))); return {bl, ls}; });
  const h=Math.max(...lay.map(x=>7+x.bl.length*5+x.ls.length*4))+4;
  cards.forEach((c,i)=>{ const x=L+i*(w+gap); P.rect(x,y,w,h,{fill:PC.card, stroke:'#eeeeea', lw:0.25, r:2.5});
    P.text(x+4, y+5.5, UP(c.lab), {size:7,bold:true,color:PC.gold,spacing:1.1});
    let yy=y+11; for(const t of lay[i].bl){ P.text(x+4,yy,t,{size:11.5,bold:true}); yy+=5; }
    for(const l of lay[i].ls){ P.text(x+4,yy,l.t,{size:8.6,color:l.b?PC.ink:'#555',bold:l.b}); yy+=4; } });
  return y+h;
}
function pdfFooters(P){ const s=settings(); const n=P.pages.length; P.pages.forEach((pg,i)=>{ P.cur=pg; const y=P.H-8;
  P.line(14, y-4.5, P.W-14, y-4.5, {color:'#eeeeee'}); P.text(P.W/2, y, pdfSafe([s.name,s.phone,s.email,s.website].filter(Boolean).join('  ·  ')), {size:7.5,color:PC.faint,align:'center'});
  if(n>1) P.text(P.W-14, y, `Σελίδα ${i+1} / ${n}`, {size:7.5,color:PC.faint,align:'right'}); }); }

/* πίνακας με αλλαγή σελίδας και επανάληψη κεφαλίδας */
function pdfTable(P, y, cols, rows, o={}){ // cols:[{t,w,align}] (w σε mm, ένα με w:0 = υπόλοιπο) · rows: [{cells:[...], h, draw?, sec?}]
  const L=14, R=P.W-14; const fixed=cols.reduce((a,c)=>a+(c.w||0),0); cols.forEach(c=>{ if(!c.w) c._w=R-L-fixed; else c._w=c.w; });
  const xs=[]; let x=L; for(const c of cols){ xs.push(x); x+=c._w; }
  const head=()=>{ cols.forEach((c,i)=>{ if(!c.t) return; const tx=c.align==='right'?xs[i]+c._w-2:(c.align==='center'?xs[i]+c._w/2:xs[i]+2); P.text(tx, y+4, UP(c.t), {size:6.8,bold:true,color:PC.mute,align:c.align,spacing:0.5}); });
    y+=6.5; P.line(L,y,R,y,{color:PC.ink,lw:0.45}); y+=0.5; };
  head(); let zi=0;
  for(const r of rows){
    if(y+r.h>P.H-(o.bottom||22)){ P.addPage(P.W,P.H); y=16; head(); }
    if(r.plain){ r.draw(xs.map((x,i)=>({x, w:cols[i]._w, right:x+cols[i]._w-2, left:x+2, center:x+cols[i]._w/2})), y); y+=r.h; zi=0; continue; }
    if(r.sec){ P.rect(L,y,R-L,6,{fill:PC.sec}); P.text(L+2,y+4.2,UP(r.sec),{size:6.8,bold:true,color:'#7a5b00',spacing:0.8}); y+=6; zi=0; continue; }
    if(o.zebra&&(zi++%2)) P.rect(L,y,R-L,r.h,{fill:PC.zebra});
    r.draw(xs.map((x,i)=>({x, w:cols[i]._w, right:x+cols[i]._w-2, left:x+2, center:x+cols[i]._w/2})), y);
    y+=r.h; P.line(L,y,R,y,{color:PC.line,lw:0.2});
  }
  return y;
}

async function pdfOrderDoc(o, kind){
  if(NOPRICE()&&kind!=='delivery') return toast('Οι τεχνικοί βλέπουν μόνο το δελτίο αποστολής.', true);
  const titles={quote:'ΠΡΟΣΦΟΡΑ', delivery:'ΔΕΛΤΙΟ ΑΠΟΣΤΟΛΗΣ', invoice:'ΠΡΟΤΙΜΟΛΟΓΙΟ', contract:'ΣΥΜΦΩΝΗΤΙΚΟ ΕΝΟΙΚΙΑΣΗΣ'};
  const fnames={quote:'Προσφορά', delivery:'Δελτίο αποστολής', invoice:'Προτιμολόγιο', contract:'Συμφωνητικό'};
  const s=settings(), c=D.customers[o.customerId]||{}, tt=orderTotals(o);
  const no = kind==='invoice'?o.invoiceNo:'';
  const valid=kind==='quote'?addDays(today(), +(s.quoteValidity||15)):'';
  const cn=c.company||c.name||'';
  await makePDF(titles[kind]+' '+o.number, `${fnames[kind]} ${o.number}${cn?' '+cn:''}.pdf`, async P=>{
    const logo=await pdfLogo();
    const imgs={}; if(kind!=='delivery') await Promise.all(o.lines.map(async l=>{ const p=D.products[l.pid]; const src=imgSrc(p); if(src) imgs[l.id||l.pid]=await pdfImage(src, 220); }));
    P.addPage(210,297);
    const meta=[]; if(no) meta.push(['Αριθμός',no]); meta.push(['Ημερομηνία',fmtD(today())],['Παραγγελία',o.number]); if(valid) meta.push(['Ισχύει έως',fmtD(valid)]);
    let y=pdfDocHead(P, logo, titles[kind], meta);
    y=pdfCards(P, y, [
      {lab:'Προς', big:cn||'—', lines:[c.company&&c.name?c.name:'', [c.address,c.city].filter(Boolean).join(', '), [c.vat?'ΑΦΜ '+c.vat:'', c.doy?'ΔΟΥ '+c.doy:''].filter(Boolean).join(' · '), [c.phone,c.email].filter(Boolean).join(' · ')]},
      {lab:'Εκδήλωση', big:o.name||'—', lines:[o.venue?'Χώρος: '+o.venue:'', {t:`${wdD(o.start)} ${o.startTime||''} → ${wdD(o.end)} ${o.endTime||''}`, b:true}, `${orderDays(o)} ${orderDays(o)===1?'ημέρα':'ημέρες'} ενοικίασης`]}
    ])+7;
    if(kind==='delivery'){
      const need=expandLines(o.lines);
      const rows=Object.entries(need).map(([pid,q])=>{ const p=D.products[pid]||{}; const us=(o.picked?.units||[]).filter(id=>D.units[id]?.productId===pid).map(id=>D.units[id].code+(D.units[id].serial?' ('+D.units[id].serial+')':'')).join(', ');
        const nl=P.wrap(pdfSafe(p.name), 70, 9.4, true), ul=us?P.wrap(us, 46, 7.6):[]; const h=Math.max(nl.length*4.2+(p.location?3.8:0), ul.length*3.4)+5;
        return {h, draw:(C,y)=>{ P.text(C[0].left,y+5,p.sku||'',{size:7.8,color:PC.mute,maxW:C[0].w-3}); nl.forEach((t,i)=>P.text(C[1].left,y+5+i*4.2,t,{size:9.4,bold:true})); if(p.location) P.text(C[1].left,y+5+nl.length*4.2,'Θέση: '+pdfSafe(p.location),{size:7.6,color:PC.mute});
          ul.forEach((t,i)=>P.text(C[2].left,y+5+i*3.4,t,{size:7.6,color:'#444'})); P.text(C[3].right,y+5,String(q),{size:9.4,bold:true,align:'right'});
          for(const k of [4,5]) P.rect(C[k].center-2,y+2.2,4,4,{stroke:'#777',lw:0.3,r:0.6}); }}; });
      y=pdfTable(P,y,[{t:'Κωδικός',w:34},{t:'Περιγραφή',w:0},{t:'Σειριακοί',w:50},{t:'Ποσ.',w:14,align:'right'},{t:'Αποστ.',w:16,align:'center'},{t:'Επιστρ.',w:16,align:'center'}],rows,{zebra:true});
      if((o.crew||[]).length){ y+=8; if(y>P.H-50){ P.addPage(); y=18; } P.text(14,y,'ΣΥΝΕΡΓΕΙΟ',{size:7.5,bold:true,color:PC.gold,spacing:1}); y+=3;
        y=pdfTable(P,y,[{t:'Όνομα',w:0},{t:'Ρόλος',w:42},{t:'Ημέρες',w:44},{t:'Ώρες',w:24},{t:'Τηλέφωνο',w:30}],(o.crew||[]).map(a=>{ const cr=D.crew[a.cid]||{}; return {h:7, draw:(C,y)=>{ P.text(C[0].left,y+4.8,pdfSafe(cr.name),{size:9,bold:true,maxW:C[0].w-3}); P.text(C[1].left,y+4.8,pdfSafe(a.role),{size:8.5,maxW:C[1].w-3}); P.text(C[2].left,y+4.8,fmtD(a.start)+(a.end&&a.end!==a.start?' → '+fmtD(a.end):''),{size:8.5}); P.text(C[3].left,y+4.8,(a.from||'')+'–'+(a.to||''),{size:8.5}); P.text(C[4].left,y+4.8,cr.phone||'',{size:8.5}); }}; })); }
      if(o.notes){ y+=7; P.text(14,y,'ΣΗΜΕΙΩΣΕΙΣ',{size:7,bold:true,color:PC.gold,spacing:1}); y+=4.5; y+=P.para(14,y,pdfSafe(o.notes),182,{size:8.8,color:'#444'}); }
      y+=18; if(y>P.H-30){ P.addPage(); y=40; }
      const sw=(182-16)/3; ['Παρέδωσε','Παρέλαβε'+(cn?' ('+cn+')':''),'Επιστροφή — έλεγχος'].forEach((t,i)=>{ const x=14+i*(sw+8); P.line(x,y,x+sw,y,{color:'#999'}); P.text(x,y+4,pdfSafe(t),{size:8,color:PC.mute,maxW:sw}); });
      pdfFooters(P); return;
    }
    // ---------- προσφορά / προτιμολόγιο / συμφωνητικό ----------
    const hasDisc=o.lines.some(l=>num(l.discount)); const hasImg=Object.values(imgs).some(Boolean);
    const cols=[{t:'#',w:7,align:'center'}]; if(hasImg) cols.push({t:'',w:14}); cols.push({t:'Περιγραφή',w:0},{t:'Ποσ.',w:12,align:'right'},{t:'Ημέρες',w:15,align:'right'},{t:'Τιμή μον.',w:23,align:'right'}); if(hasDisc) cols.push({t:'Έκπτ.',w:13,align:'right'}); cols.push({t:'Αξία',w:24,align:'right'});
    const descW=182-cols.reduce((a,c)=>a+(c.w||0),0)-4;
    const ci=k=>cols.findIndex(c=>c.t===k); let n=0; const rows=[];
    const grp=useGroups(o), groups=grp?orderGroups(o):[{id:'',idx:o.lines.map((_,i)=>i)}];
    const sumRow=(label,val)=>({plain:true, h:7.5, draw:(C,y)=>{ P.rect(14,y,182,7.5,{fill:'#f6f1df'}); P.text(C[ci('Τιμή μον.')].right,y+5,UP(label),{size:7.4,bold:true,color:'#7a5b00',align:'right',spacing:0.4}); P.text(C[ci('Αξία')].right,y+5.1,money(val),{size:9.4,bold:true,align:'right'}); P.line(14,y+7.5,196,y+7.5,{color:'#d8cfa8',lw:0.25}); }});
    for(const g of groups){ if(grp) rows.push({sec:g.name, h:6});
    for(const l of g.idx.map(i=>o.lines[i])){ const p=D.products[l.pid]; n++; const nn=n;
      const sub=[]; // στις προσφορές/έγγραφα: μόνο οι σημειώσεις της γραμμής
      if(l.note) sub.push(l.note);
      const nl=P.wrap(pdfSafe(p?p.name:l.name), descW, 9.6, true), sl=P.wrap(pdfSafe(sub.join(' · ')), descW, 7.8);
      const im=imgs[l.id||l.pid]; const h=Math.max(hasImg?14:0, nl.length*4.3+sl.length*3.5+4.5);
      rows.push({h, draw:(C,y)=>{ const mid=y+h/2; P.text(C[0].center,mid+1.2,String(nn),{size:7.8,color:PC.faint,align:'center'});
        if(hasImg&&im) P.imageFit(im, C[1].x+1, y+1.5, 11.5, h-3);
        const di=hasImg?2:1; let ty=y+(h-(nl.length*4.3+sl.length*3.5))/2+3.3; nl.forEach(t=>{ P.text(C[di].left,ty,t,{size:9.6,bold:true}); ty+=4.3; }); sl.forEach(t=>{ P.text(C[di].left,ty-0.4,t,{size:7.8,color:'#8a8a8e'}); ty+=3.5; });
        P.text(C[ci('Ποσ.')].right,mid+1.2,String(num(l.qty)),{size:9,align:'right'}); P.text(C[ci('Ημέρες')].right,mid+1.2,l.priceType==='flat'?'—':String(lineDays(l,o)),{size:9,align:'right'});
        P.text(C[ci('Τιμή μον.')].right,mid+1.2,money(lineUnitPeriod(l,lineDays(l,o))),{size:9,align:'right'}); if(hasDisc) P.text(C[ci('Έκπτ.')].right,mid+1.2,num(l.discount)?num(l.discount)+'%':'',{size:9,align:'right'});
        P.text(C[ci('Αξία')].right,mid+1.2,money(lineTotal(l,lineDays(l,o))),{size:9.2,bold:true,align:'right'}); }}); }
    if(grp) rows.push(sumRow('Σύνολο '+g.name, g.total)); }
    const crewList=(o.crew||[]).filter(a=>a.bill!==false&&crewCharge(a)>0);
    if(crewList.length){ rows.push({sec:'Τεχνικό προσωπικό', h:6});
      for(const a of crewList){ const cr=D.crew[a.cid]||{}; const b=cr.payType||'day'; const qn=crewQty(b,a); n++; const nn=n;
        rows.push({h:11, draw:(C,y)=>{ const di=hasImg?2:1; P.text(C[0].center,y+6.7,String(nn),{size:7.8,color:PC.faint,align:'center'}); P.text(C[di].left,y+5,pdfSafe(a.role||cr.role||'Τεχνικός'),{size:9.6,bold:true}); P.text(C[di].left,y+8.8,`${wdD(a.start)}${a.end&&a.end!==a.start?' → '+wdD(a.end):''} · ${a.from||''}–${a.to||''}`,{size:7.8,color:'#8a8a8e'});
          P.text(C[ci('Ποσ.')].right,y+6.7,'1',{size:9,align:'right'}); P.text(C[ci('Ημέρες')].right,y+6.7,b==='flat'?'—':(b==='hour'?qn+' ώρ.':String(qn)),{size:9,align:'right'}); P.text(C[ci('Τιμή μον.')].right,y+6.7,money(crewCharge(a)),{size:9,align:'right'}); P.text(C[ci('Αξία')].right,y+6.7,money(crewCharge(a)),{size:9.2,bold:true,align:'right'}); }}); }
      if(grp) rows.push(sumRow('Σύνολο προσωπικού', tt.crewCharge)); }
    y=pdfTable(P, y, cols, rows, {zebra:true});
    // σύνοψη ανά κατηγορία (αριστερά από τα σύνολα)
    const recap=grp?groups.map(g=>[g.name,g.total]):[]; if(grp&&crewList.length) recap.push(['Τεχνικό προσωπικό',tt.crewCharge]);
    // σύνολα
    const tl=[['Υποσύνολο',money(tt.sub)]]; if(tt.disc) tl.push([`Έκπτωση ${num(o.discount)}%`,'−'+money(tt.disc)]); tl.push(['Καθαρή αξία',money(tt.net)],[`ΦΠΑ ${tt.vr}%`,money(tt.vat)]);
    const showRecap=recap.length>1; const rh=showRecap?recap.length*5.4+9:0;
    const th=Math.max(tl.length*5.4+14+(tt.deposit?6:0), rh); if(y+th+6>P.H-22){ P.addPage(); y=18; }
    y+=6; const tx=P.W-14-78, tw=78;
    if(showRecap){ const rx=14, rw=88; let ry=y; P.text(rx,ry+3,'ΣΥΝΟΨΗ ΑΝΑ ΚΑΤΗΓΟΡΙΑ',{size:7,bold:true,color:PC.gold,spacing:1}); ry+=5;
      for(const [k,v] of recap){ P.text(rx+1,ry+3.6,pdfSafe(k),{size:9,maxW:rw-30}); P.text(rx+rw-1,ry+3.6,money(v),{size:9,bold:true,align:'right'}); P.line(rx,ry+5.2,rx+rw,ry+5.2,{color:PC.line,lw:0.2}); ry+=5.4; } }
    for(const [k,v] of tl){ P.text(tx+3,y+3.6,k,{size:9,color:PC.mute}); P.text(tx+tw-3,y+3.6,v,{size:9,align:'right'}); y+=5.4; }
    y+=1.5; P.rect(tx,y,tw,11,{fill:PC.dark,r:2.5}); P.text(tx+4,y+7.2,'ΣΥΝΟΛΟ',{size:9.5,bold:true,color:'#ffffff',spacing:0.8}); P.text(tx+tw-4,y+7.6,money(tt.total),{size:13,bold:true,color:PC.brand,align:'right'}); y+=11;
    if(tt.deposit){ y+=5; P.text(tx+3,y,'Εγγύηση',{size:8.5,color:PC.mute}); P.text(tx+tw-3,y,money(tt.deposit),{size:8.5,align:'right'}); }
    // σημειώσεις / όροι / τράπεζα
    const blocks=[]; if(o.notes) blocks.push(['Σημειώσεις',o.notes]);
    if(kind==='quote') blocks.push(['Όροι προσφοράς',`Η προσφορά ισχύει έως ${fmtD(valid)}. Η διαθεσιμότητα του εξοπλισμού επιβεβαιώνεται με την κράτηση. Οι τιμές δεν περιλαμβάνουν ΦΠΑ, εκτός από το τελικό σύνολο.`]);
    if(s.bank) blocks.push(['Τραπεζικοί λογαριασμοί',s.bank]);
    if(kind==='invoice') blocks.push(['Σημείωση','Το παρόν είναι προτιμολόγιο και δεν αποτελεί φορολογικό παραστατικό.']);
    if(kind==='contract') blocks.push(['Όροι ενοικίασης', s.terms||'1. Ο μισθωτής ευθύνεται για τον εξοπλισμό από την παραλαβή έως την επιστροφή του.\n2. Βλάβες, απώλειες ή κλοπές χρεώνονται με βάση την αξία αντικατάστασης.\n3. Καθυστέρηση επιστροφής χρεώνεται με την ημερήσια τιμή ανά ημέρα καθυστέρησης.\n4. Η εγγύηση επιστρέφεται μετά τον έλεγχο του εξοπλισμού.']);
    y+=9;
    for(const [lab,txt] of blocks){ const ls=P.wrap(String(txt).split('\n').map(pdfSafe).join('\n'),182,8.8); const h=5+ls.length*3.9; if(y+h>P.H-22){ P.addPage(); y=18; }
      P.text(14,y,UP(lab),{size:7,bold:true,color:PC.gold,spacing:1}); y+=4.6; ls.forEach(t=>{ P.text(14,y,t,{size:8.8,color:'#444'}); y+=3.9; }); y+=3.5; }
    if(kind==='quote'||kind==='contract'){ const bh=28; if(y+bh>P.H-22){ P.addPage(); y=18; } y+=3;
      P.rect(14,y,182,bh,{stroke:'#d8d0b0',lw:0.3,dash:[1.2,1],r:2.5}); P.text(18,y+6,UP((kind==='quote'?'Αποδοχή προσφοράς':'Υπογραφές')),{size:7,bold:true,color:PC.gold,spacing:1});
      const labs=kind==='quote'?['Ονοματεπώνυμο','Υπογραφή / σφραγίδα','Ημερομηνία']:['Ο εκμισθωτής','Ο μισθωτής']; const sw=(174-8*(labs.length-1))/labs.length;
      labs.forEach((t,i)=>{ const x=18+i*(sw+8); P.line(x,y+21,x+sw,y+21,{color:'#999'}); P.text(x,y+25,t,{size:7.8,color:PC.mute}); }); }
    pdfFooters(P);
  });
}

/* ---------- εβδομαδιαίο πρόγραμμα προσωπικού (A4 οριζόντιο) ---------- */
async function pdfCrewWeek(ws){
  const {days,people,asg,orders}=crewWeekData(ws);
  await makePDF('Πρόγραμμα προσωπικού '+weekLabel(ws), `Πρόγραμμα προσωπικού ${weekLabel(ws)}.pdf`, async P=>{
    const logo=await pdfLogo(); P.addPage(297,210); const L=12, R=P.W-12;
    if(logo) P.imageFit(logo,L,9,45,13,'left'); P.text(L+52,15.5,'Εβδομαδιαίο πρόγραμμα προσωπικού',{size:14,bold:true}); P.text(L+52,21,weekLabel(ws),{size:10,bold:true,color:PC.mute});
    P.rect(L,25,R-L,1,{fill:PC.brand,r:0.5});
    const nmW=34, dw=(R-L-nmW)/7; let y=30;
    const head=()=>{ days.forEach((d,i)=>{ const dt=new Date(d+'T00:00:00'); const x=L+nmW+i*dw; P.text(x+dw/2,y+3.5,DOW_L[dt.getDay()],{size:7.8,bold:true,align:'center',color:[0,6].includes(dt.getDay())?PC.faint:PC.ink}); P.text(x+dw/2,y+7,`${dt.getDate()}/${dt.getMonth()+1}`,{size:7,align:'center',color:PC.mute}); });
      P.text(L,y+5,'ΑΤΟΜΟ',{size:6.8,bold:true,color:PC.mute,spacing:0.5}); y+=9; P.line(L,y,R,y,{color:PC.ink,lw:0.4}); };
    head();
    for(const c of people){ const mine=asg[c.id]||[];
      const cells=days.map(d=>{ const here=sortBy(mine.filter(x=>x.a.start<=d&&(x.a.end||x.a.start)>=d),x=>x.a.from||''); const off=(c.off||[]).find(x=>x.start<=d&&(x.end||x.start)>=d);
        const items=[]; if(off) items.push({off:true, repo:!!off.repo, t:pdfSafe(off.note||'Άδεια')});
        for(const x of here){ const t1=''; const t2=P.wrap(pdfSafe((x.o.name||custName(x.o.customerId)||x.o.number||'').replace('🏭 ','').replace('🏢 ','')), dw-4, 7.2); const t3=x.o.venue?P.wrap(pdfSafe(x.o.venue), dw-4, 6.3):[]; items.push({t1,t2,t3, wh:x.o.status==='wh', of:x.o.status==='office', opt:x.o.status==='option'}); }
        return items; });
      const ih=it=>it.off?6:(1.5+it.t2.length*3+it.t3.length*2.6+1.5);
      const h=Math.max(10, ...cells.map(cs=>cs.reduce((a,it)=>a+ih(it)+1,0)+2));
      if(y+h>P.H-16){ pdfFootersWeek(P); P.addPage(297,210); y=14; head(); }
      P.text(L+1,y+4.5,pdfSafe(c.name),{size:8.6,bold:true,maxW:nmW-2}); P.text(L+1,y+8,pdfSafe(c.role||''),{size:6.8,color:PC.mute,maxW:nmW-2});
      cells.forEach((cs,i)=>{ const x=L+nmW+i*dw; let yy=y+1.2; for(const it of cs){ const hh=ih(it);
          if(it.off){ P.rect(x+1,yy,dw-2,hh,{fill:it.repo?'#eef0f3':'#fee2e2',r:1}); P.text(x+2.2,yy+4.1,it.t,{size:7,bold:true,color:it.repo?'#4b5563':'#991b1b',maxW:dw-4}); }
          else { P.rect(x+1,yy,dw-2,hh,{fill:it.wh?'#e0ecff':it.of?'#f3e8ff':(it.opt?'#ffedd5':'#dcfce7'),r:1}); let ty=yy+3.9; it.t2.forEach(t=>{ P.text(x+2.2,ty,t,{size:7.2}); ty+=3; }); it.t3.forEach(t=>{ P.text(x+2.2,ty-0.3,t,{size:6.3,color:PC.mute}); ty+=2.6; }); }
          yy+=hh+1; } P.line(x,y,x,y+h,{color:PC.line,lw:0.2}); });
      y+=h; P.line(L,y,R,y,{color:PC.line,lw:0.2}); }
    // εκδηλώσεις
    if(false&&orders.length){ y+=7; if(y>P.H-40){ pdfFootersWeek(P); P.addPage(297,210); y=16; } P.text(L,y,'ΕΚΔΗΛΩΣΕΙΣ ΤΗΣ ΕΒΔΟΜΑΔΑΣ',{size:8,bold:true,color:PC.gold,spacing:1}); y+=4;
      for(const {o,list} of orders){ const crewTxt=sortBy(list,a=>a.start+(a.from||'')).map(a=>`${crewName(a.cid)} (${a.role||''}, ${fmtD(a.start).slice(0,5)}${a.end&&a.end!==a.start?'–'+fmtD(a.end).slice(0,5):''})`).join('  ·  ');
        const cl=P.wrap(pdfSafe(crewTxt), R-L-8, 7.8); const nt=list.filter(a=>a.note).map(a=>crewName(a.cid)+': '+a.note).join(' · '); const nl=nt?P.wrap(pdfSafe(nt),R-L-8,7.4):[];
        const h=12+cl.length*3.4+nl.length*3.2; if(y+h>P.H-14){ pdfFootersWeek(P); P.addPage(297,210); y=16; }
        P.rect(L,y,R-L,h,{stroke:PC.line,lw:0.25,r:2}); P.text(L+4,y+5.2,pdfSafe(o.name||custName(o.customerId)||o.number),{size:9.5,bold:true}); P.text(L+4+P.width(pdfSafe(o.name||custName(o.customerId)||o.number),9.5,true)+3,y+5.2,pdfSafe(o.number+(o.name&&custName(o.customerId)?' · '+custName(o.customerId):'')),{size:8,color:PC.mute});
        P.text(L+4,y+9.2,pdfSafe(`${fmtD(o.start)}${o.end&&o.end!==o.start?' – '+fmtD(o.end):''}${o.venue?' · '+o.venue:''}${['option','concept'].includes(o.status)?' · προς επιβεβαίωση':''}`),{size:7.8,color:'#444'});
        let yy=y+12.8; cl.forEach(t=>{ P.text(L+4,yy,t,{size:7.8}); yy+=3.4; }); nl.forEach(t=>{ P.text(L+4,yy,t,{size:7.4,color:'#7a5b00'}); yy+=3.2; }); y+=h+2.5; } }
    pdfFootersWeek(P);
  });
}
function pdfFootersWeek(P){ const pg=P.cur; P.text(P.W/2,P.H-6,`Εκτυπώθηκε ${fmtD(today())}`,{size:6.8,color:PC.faint,align:'center'}); }

/* ---------- ετικέτες QR (A4, 3 στήλες) ---------- */
async function pdfLabels(items){
  if(!items.length) return toast('Δεν επιλέχθηκαν είδη.', true);
  await makePDF('Ετικέτες QR', `Ετικέτες QR (${items.length}).pdf`, async P=>{
    const logo=await pdfLogo(); const cols=3, gw=62, gh=32, gap=3, L=(210-cols*gw-(cols-1)*gap)/2, T=12; const perPage=Math.floor((297-2*T+gap)/(gh+gap))*cols;
    items.forEach((it,i)=>{ if(i%perPage===0) P.addPage(210,297); const k=i%perPage, cx=L+(k%cols)*(gw+gap), cy=T+Math.floor(k/cols)*(gh+gap);
      P.rect(cx,cy,gw,gh,{stroke:'#bbbbbb',lw:0.2,dash:[1,1]}); P.qr(it.code, cx+2.5, cy+3, 26);
      const tx=cx+31, tw=gw-33; let ty=cy+6; if(logo){ P.imageFit(logo,tx,cy+2.5,22,5,'left'); ty=cy+12; }
      const nl=P.wrap(pdfSafe(it.name),tw,8.6,true).slice(0,3); nl.forEach(t=>{ P.text(tx,ty,t,{size:8.6,bold:true}); ty+=3.6; });
      P.text(tx,ty+1.2,it.code,{size:8,maxW:tw}); if(it.sub) P.text(tx,ty+5,pdfSafe(it.sub),{size:6.6,color:PC.mute,maxW:tw}); });
  });
}
/* ---------- αφίσα QR για το πρόγραμμα του προσωπικού ---------- */
async function pdfCrewPoster(url){
  await makePDF('Πρόγραμμα συνεργείου', 'Πρόγραμμα συνεργείου - QR.pdf', async P=>{
    const logo=await pdfLogo(); P.addPage(210,297); if(logo) P.imageFit(logo,55,28,100,30);
    P.text(105,82,'Το πρόγραμμά σου',{size:30,bold:true,align:'center'}); P.text(105,92,'Σκάναρε με την κάμερα του κινητού και πάτα το όνομά σου',{size:13,color:PC.mute,align:'center'});
    P.qr(url, 50, 105, 110); P.text(105,228,url,{size:8,color:PC.faint,align:'center',maxW:180});
  });
}

/* όλα τα έγγραφα βγαίνουν πλέον ως αρχεία PDF */
if(typeof SERVER!=='undefined'&&SERVER){
  printOrderDoc=(o,k)=>pdfOrderDoc(o,k);
  printLabels=items=>pdfLabels(items);
  printCrewWeek=ws=>pdfCrewWeek(ws);
  ACT['crew-link-print']=()=>{ const u=crewLinkURL(); if(u) pdfCrewPoster(u); };
}

/* λίστα ατόμων (ταυτότητα, ημ. γέννησης) & οχημάτων (πινακίδα, μήκος, ύψος) */
async function pdfAccessList(x){
  const dates=x.start?`${wdD(x.start)}${x.end&&x.end!==x.start?' – '+wdD(x.end):''}`:'';
  const fn=`Λίστα προσωπικού & οχημάτων${x.title?' '+x.title:''}${x.start?' '+fmtD(x.start).replace(/\//g,'-'):''}.pdf`.replace(/[\\/:*?"<>|]/g,'');
  await makePDF('Λίστα προσωπικού & οχημάτων', fn, async P=>{
    const logo=await pdfLogo(); P.addPage(210,297);
    const meta=[['Ημερομηνία',fmtD(today())]]; if(x.people.length) meta.push(['Άτομα',String(x.people.length)]); if(x.vehs.length) meta.push(['Οχήματα',String(x.vehs.length)]);
    let y=pdfDocHead(P, logo, x.people.length&&x.vehs.length?'ΠΡΟΣΩΠΙΚΟ & ΟΧΗΜΑΤΑ':(x.vehs.length?'ΛΙΣΤΑ ΟΧΗΜΑΤΩΝ':'ΛΙΣΤΑ ΠΡΟΣΩΠΙΚΟΥ'), meta);
    if(x.title||x.venue||dates){ y=pdfCards(P, y, [{lab:'Εκδήλωση', big:x.title||'—', lines:[x.venue?'Χώρος: '+x.venue:'', dates?{t:dates,b:true}:'']}])+7; }
    const sect=(t)=>{ if(y>P.H-50){ P.addPage(P.W,P.H); y=16; } P.text(14,y+2,UP(t),{size:9,bold:true,color:PC.gold,spacing:1.2}); y+=5; };
    if(x.people.length){ sect('Προσωπικό');
      const rows=x.people.map((c,i)=>({h:8, draw:(C,yy)=>{ P.text(C[0].right,yy+5.3,String(i+1),{size:8.5,color:PC.mute,align:'right'}); P.text(C[1].left,yy+5.3,pdfSafe(c.name),{size:9.5,bold:true,maxW:C[1].w-4}); P.text(C[2].left,yy+5.3,pdfSafe(c.idNumber||'—'),{size:9.5}); P.text(C[3].left,yy+5.3,c.birthDate?fmtD(c.birthDate):'—',{size:9.5}); P.text(C[4].left,yy+5.3,pdfSafe(c.phone||'—'),{size:9.5}); }}));
      y=pdfTable(P,y,[{t:'#',w:10,align:'right'},{t:'Ονοματεπώνυμο',w:0},{t:'Αρ. ταυτότητας',w:36},{t:'Ημ. γέννησης',w:30},{t:'Τηλέφωνο',w:36}],rows,{zebra:true})+10; }
    if(x.vehs.length){ sect('Οχήματα');
      const m=v=>v===''||v==null?'—':num(v).toLocaleString('el-GR',{maximumFractionDigits:2})+' m';
      const rows=x.vehs.map((v,i)=>({h:8, draw:(C,yy)=>{ P.text(C[0].right,yy+5.3,String(i+1),{size:8.5,color:PC.mute,align:'right'}); P.text(C[1].left,yy+5.3,pdfSafe(v.plate||'—'),{size:9.5,bold:true}); P.text(C[2].left,yy+5.3,pdfSafe(v.name||''),{size:9,color:'#444',maxW:C[2].w-4}); P.text(C[3].right,yy+5.3,m(v.length),{size:9.5,align:'right'}); P.text(C[4].right,yy+5.3,m(v.height),{size:9.5,align:'right'}); }}));
      y=pdfTable(P,y,[{t:'#',w:10,align:'right'},{t:'Πινακίδα',w:36},{t:'Όχημα',w:0},{t:'Μήκος',w:28,align:'right'},{t:'Ύψος',w:28,align:'right'}],rows,{zebra:true}); }
    pdfFooters(P);
  });
}

/* ---------- κατάλογος εξοπλισμού (φωτογραφία, όνομα, τιμή, απόθεμα) ---------- */
async function pdfCatalog(list, subtitle){
  const np=NOPRICE(); const imgs={}; let done=0;
  toast(`Ετοιμάζω τον κατάλογο (${list.length} προϊόντα)…`);
  const q=list.filter(p=>imgSrc(p)); let k=0;
  await Promise.all([...Array(8)].map(async()=>{ while(k<q.length){ const p=q[k++]; try{ imgs[p.id]=await pdfImage(imgSrc(p), 180); }catch(e){} done++; } }));
  const fn=`Κατάλογος εξοπλισμού ${fmtD(today()).replace(/\//g,'-')}.pdf`;
  await makePDF('Κατάλογος εξοπλισμού', fn, async P=>{
    const logo=await pdfLogo(); P.addPage(210,297);
    const meta=[['Ημερομηνία',fmtD(today())],['Προϊόντα',String(list.length)]]; if(subtitle) meta.push(['Φίλτρο',subtitle]);
    let y=pdfDocHead(P, logo, 'ΚΑΤΑΛΟΓΟΣ ΕΞΟΠΛΙΣΜΟΥ', meta)+2;
    const cols=[{t:'',w:17},{t:'Προϊόν',w:0}]; if(!np) cols.push({t:'Τιμή ενοικίασης',w:38,align:'right'}); cols.push({t:'Απόθεμα',w:22,align:'right'});
    const ci=t=>cols.findIndex(c=>c.t===t); const rows=[]; let last=null;
    for(const p of list){ const cp=catPath(p.cat)||'Χωρίς κατηγορία'; if(cp!==last){ rows.push({sec:cp, h:5.6}); last=cp; }
      const im=imgs[p.id]; const pr=productPrice(p);
      rows.push({h:13.2, draw:(C,y)=>{ if(im) P.imageFit(im, C[0].x+2, y+1.1, 13, 11); else { P.rect(C[0].x+2,y+1.1,13,11,{fill:'#f3f4f6',r:1.2}); P.text(C[0].x+8.5,y+7.9,pdfSafe(initials(p.name)),{size:7,color:'#9aa0a6',align:'center'}); }
        const nl=P.wrap(pdfSafe(p.name), C[1].w-4, 9.4, true).slice(0,2); let ty=y+(nl.length>1?4.9:6.1); nl.forEach(t=>{ P.text(C[1].left,ty,t,{size:9.4,bold:true}); ty+=3.9; });
        P.text(C[1].left,ty+0.1,pdfSafe([p.sku, p.kind==='bundle'?'Bundle':''].filter(Boolean).join(' · ')),{size:7,color:'#8a8a8e'});
        if(!np){ P.text(C[ci('Τιμή ενοικίασης')].right,y+6.3,money(pr),{size:9.6,bold:true,align:'right'}); P.text(C[ci('Τιμή ενοικίασης')].right,y+9.9,p.priceType==='flat'?'σταθερή':'ανά ημέρα',{size:6.8,color:'#8a8a8e',align:'right'}); }
        P.text(C[ci('Απόθεμα')].right,y+8,String(stockOf(p.id)),{size:10.4,bold:true,align:'right'}); }});
    }
    y=pdfTable(P, y, cols, rows, {zebra:true});
    pdfFooters(P);
  });
}

/* ---------- ⚡ δελτίο απαιτήσεων ρεύματος για την παραγγελία ---------- */
function powerCalc(o){
  const need=expandLines(o.lines||[]); const items=[], missing=[];
  for(const [pid,q] of Object.entries(need)){ const p=D.products[pid]; if(!p||q<=0) continue;
    if(p.power===0||p.power==='0') continue; // δεν καταναλώνει
    const w=num(p.power); if(!(w>0)){ missing.push({p,q}); continue; }
    const avg=num(p.powerAvg)>0?num(p.powerAvg):w*POWER_AVG;
    items.push({p, q, w, avg, est:!(num(p.powerAvg)>0), three:p.phase==='3', tw:w*q, tavg:avg*q}); }
  items.sort((a,b)=>b.tw-a.tw);
  // κατανομή σε φάσεις: τα τριφασικά μοιράζονται ίσα, τα μονοφασικά τεμάχιο-τεμάχιο στη φάση με το μικρότερο φορτίο
  const ph=[0,1,2].map(i=>({n:'L'+(i+1), w:0, avg:0, units:0, list:{}}));
  for(const it of items){ if(it.three){ ph.forEach(x=>{ x.w+=it.tw/3; x.avg+=it.tavg/3; x.list[it.p.name]=(x.list[it.p.name]||0)+it.q+'×(3Φ)'; }); continue; }
    for(let k=0;k<it.q;k++){ const x=ph.reduce((a,b)=>b.w<a.w?b:a); x.w+=it.w; x.avg+=it.avg; x.units++; x.list[it.p.name]=(x.list[it.p.name]||0)+1; } }
  const tw=items.reduce((s,i)=>s+i.tw,0), tavg=items.reduce((s,i)=>s+i.tavg,0);
  const A=w=>w/230; const maxPhA=Math.max(...ph.map(x=>A(x.w)));
  // πρόταση παροχής (με περιθώριο 25%)
  let rec;
  if(!items.length) rec='—';
  else if(!items.some(i=>i.three) && A(tw)*1.25<=16) rec='Αρκεί μονοφασική παροχή 230V / 16A (απλή πρίζα σούκο ή μπλε CEE 16A 3-pin).';
  else if(!items.some(i=>i.three) && A(tw)*1.25<=32) rec='Μονοφασική παροχή 230V / 32A (μπλε CEE 32A) ή, καλύτερα, τριφασική 3×16A (κόκκινη CEE 16A 5-pin).';
  else { const r=[16,32,63,125,250].find(x=>maxPhA*1.25<=x)||null;
    rec=r?`Τριφασική παροχή 400V 3×${r}A (κόκκινη βιομηχανική πρίζα CEE ${r}A 5-pin)${r<=32?' ή ανεξάρτητες γραμμές '+r+'A ανά φάση':''}.`:`Απαιτείται παροχή πάνω από 3×250A — χρειάζεται ηλεκτροπαραγωγό ζεύγος ή ειδική μελέτη.`; }
  return {items, missing, ph, tw, tavg, maxPhA, rec, A};
}
async function pdfPowerDoc(o){
  const r=powerCalc(o); const c=D.customers[o.customerId]||{}; const cn=c.company||c.name||'';
  if(!r.items.length&&!r.missing.length) return toast('Η παραγγελία δεν έχει εξοπλισμό.', true);
  const kw=w=>(w/1000).toLocaleString('el-GR',{maximumFractionDigits:2})+' kW', amp=w=>(w/230).toLocaleString('el-GR',{maximumFractionDigits:1})+' A';
  await makePDF('Δελτίο ρεύματος '+o.number, `Δελτίο ρεύματος ${o.number}${cn?' '+cn:''}.pdf`.replace(/[\\/:*?"<>|]/g,''), async P=>{
    const logo=await pdfLogo(); P.addPage(210,297);
    let y=pdfDocHead(P, logo, 'ΑΠΑΙΤΗΣΕΙΣ ΡΕΥΜΑΤΟΣ', [['Ημερομηνία',fmtD(today())],['Παραγγελία',o.number]]);
    y=pdfCards(P, y, [
      {lab:'Εκδήλωση', big:o.name||cn||'—', lines:[o.venue?'Χώρος: '+o.venue:'', {t:`${wdD(o.start)} → ${wdD(o.end)}`, b:true}]},
      {lab:'Σύνολο εξοπλισμού', big:`${kw(r.tw)} μέγιστη`, lines:[`Μέση κατανάλωση ~ ${kw(r.tavg)}`, {t:`Μέγιστο ρεύμα ανά φάση: ${r.maxPhA.toLocaleString('el-GR',{maximumFractionDigits:1})} A`, b:true}]}
    ])+7;
    const sect=t=>{ if(y>P.H-45){ P.addPage(P.W,P.H); y=16; } P.text(14,y+2,UP(t),{size:9,bold:true,color:PC.gold,spacing:1.2}); y+=5; };
    sect('1. Εξοπλισμός & κατανάλωση');
    const rows=r.items.map(it=>{ const nl=P.wrap(pdfSafe(it.p.name), 78, 9, true); return {h:nl.length*4.1+3.6, draw:(C,yy)=>{
      nl.forEach((t,i)=>P.text(C[0].left,yy+4.8+i*4.1,t,{size:9,bold:true})); P.text(C[1].right,yy+4.8,String(it.q),{size:9,align:'right'});
      P.text(C[2].right,yy+4.8,it.w+' W',{size:8.6,align:'right'}); P.text(C[3].right,yy+4.8,kw(it.tavg)+(it.est?'*':''),{size:8.6,align:'right',color:'#444'});
      P.text(C[4].right,yy+4.8,kw(it.tw),{size:9,bold:true,align:'right'}); P.text(C[5].center,yy+4.8,it.three?'3Φ 400V':'1Φ 230V',{size:8,align:'center',color:PC.mute}); }}; });
    rows.push({h:8, draw:(C,yy)=>{ P.text(C[0].left,yy+5.3,'ΣΥΝΟΛΟ',{size:9.4,bold:true}); P.text(C[1].right,yy+5.3,String(r.items.reduce((s,i)=>s+i.q,0)),{size:9.4,bold:true,align:'right'}); P.text(C[3].right,yy+5.3,kw(r.tavg),{size:9.4,bold:true,align:'right'}); P.text(C[4].right,yy+5.3,kw(r.tw),{size:9.4,bold:true,align:'right'}); }});
    y=pdfTable(P,y,[{t:'Εξοπλισμός',w:0},{t:'Τεμ.',w:13,align:'right'},{t:'W / τεμ.',w:20,align:'right'},{t:'Μέση',w:24,align:'right'},{t:'Μέγιστη',w:24,align:'right'},{t:'Σύνδεση',w:22,align:'center'}],rows,{zebra:true})+3;
    if(r.items.some(i=>i.est)){ P.text(14,y+2,`* Εκτίμηση μέσης κατανάλωσης στο ${Math.round(POWER_AVG*100)}% της μέγιστης.`,{size:7.4,color:PC.mute}); y+=5; }
    y+=6; sect('2. Κατανομή φορτίου ανά φάση (τριφασική 400V)');
    const prow=r.ph.map(x=>({h:8, draw:(C,yy)=>{ P.text(C[0].left,yy+5.3,'Φάση '+x.n,{size:9.4,bold:true}); P.text(C[1].right,yy+5.3,kw(x.avg),{size:9,align:'right'}); P.text(C[2].right,yy+5.3,amp(x.avg),{size:9,bold:true,align:'right'}); P.text(C[3].right,yy+5.3,kw(x.w),{size:9,align:'right'}); P.text(C[4].right,yy+5.3,amp(x.w),{size:9.4,bold:true,align:'right'}); }}));
    prow.push({h:8, draw:(C,yy)=>{ P.text(C[0].left,yy+5.3,'ΣΥΝΟΛΟ',{size:9.4,bold:true}); P.text(C[1].right,yy+5.3,kw(r.tavg),{size:9.4,bold:true,align:'right'}); P.text(C[3].right,yy+5.3,kw(r.tw),{size:9.4,bold:true,align:'right'}); P.text(C[4].right,yy+5.3,'Max '+r.maxPhA.toLocaleString('el-GR',{maximumFractionDigits:1})+' A / φάση',{size:9,bold:true,align:'right'}); }});
    y=pdfTable(P,y,[{t:'Φάση',w:0},{t:'Μέση ισχύς',w:30,align:'right'},{t:'Μέσο ρεύμα',w:28,align:'right'},{t:'Μέγιστη ισχύς',w:32,align:'right'},{t:'Μέγιστο ρεύμα',w:40,align:'right'}],prow,{zebra:true})+5;
    P.text(14,y+2,`Σε μονοφασική παροχή 230V το συνολικό μέγιστο ρεύμα θα ήταν ${amp(r.tw)} (μέσο ${amp(r.tavg)}).`,{size:8,color:'#444'}); y+=9;
    // πρόταση παροχής
    if(y>P.H-60){ P.addPage(P.W,P.H); y=16; }
    const rl=P.wrap(pdfSafe(r.rec), 170, 9.4, true); const bh=rl.length*4.4+12;
    P.rect(14,y,182,bh,{fill:'#fff8e1',stroke:'#f2c42c',lw:0.5,r:2}); P.text(19,y+6,'ΕΚΤΙΜΗΣΗ ΑΠΑΙΤΟΥΜΕΝΗΣ ΠΑΡΟΧΗΣ ΧΩΡΟΥ',{size:7.6,bold:true,color:'#8a6d00',spacing:0.8});
    rl.forEach((t,i)=>P.text(19,y+11.5+i*4.4,t,{size:9.4,bold:true,color:'#5c4a00'})); y+=bh+8;
    if(r.missing.length){ sect('Εξοπλισμός χωρίς στοιχεία κατανάλωσης');
      y+=P.para(14,y+2,pdfSafe(r.missing.map(m=>`${m.q}× ${m.p.name}`).join(' · ')),182,{size:8.4,color:'#a33'})+2;
      P.text(14,y+2,'Δεν συμπεριλαμβάνονται στους υπολογισμούς — συμπλήρωσε την κατανάλωση στο προϊόν.',{size:7.4,color:PC.mute}); y+=9; }
    sect('Οδηγίες για τον ηλεκτρολόγο του χώρου');
    for(const [b,t] of [['Ρεύμα λειτουργίας και αιχμής:','Στην κανονική λειτουργία η κατανάλωση κυμαίνεται κοντά στη μέση ισχύ. Η μέγιστη αφορά πλήρες φορτίο (π.χ. λευκή οθόνη στο 100%, όλα τα φωτιστικά στο full).'],
      ['Ρεύματα εκκίνησης:','Τα τροφοδοτικά (SMPS) και οι ενισχυτές έχουν στιγμιαίο ρεύμα εκκίνησης. Συστήνεται ασφάλεια καμπύλης C ή D και διακόπτης διαρροής (RCD) τύπου A/B 30mA.'],
      ['Γείωση & ουδέτερος:','Απαιτείται άρτια γείωση (PE) και καλός, ενισχυμένος ουδέτερος (N) λόγω μη γραμμικών φορτίων.'],
      ['Απόσταση παροχής:','Η παροχή να βρίσκεται έως 15–20 μέτρα από τη θέση του εξοπλισμού.'],
      ['Ήχος & φως σε χωριστές γραμμές:','Όπου είναι δυνατό, ο ήχος να τροφοδοτείται από διαφορετική φάση/γραμμή από τα φωτιστικά, για αποφυγή θορύβου.']]){
      if(y>P.H-25){ P.addPage(P.W,P.H); y=16; } P.text(16,y+3,'•',{size:9}); P.text(20,y+3,b,{size:8.4,bold:true}); y+=6.6; y+=P.para(20,y,pdfSafe(t),176,{size:8,color:'#444'})+1.6; }
    pdfFooters(P);
  });
}

/* ---------- 🏷 ετικέτες για Brother PT-P900W, ταινία 36mm (μία ετικέτα ανά σελίδα 70×36mm) ---------- */
async function pdfTape36(items){
  if(!items.length) return toast('Δεν υπάρχουν ετικέτες.', true);
  const W=70, H=36, M=4.6; // εκτυπώσιμο ύψος ταινίας 36mm ≈ 27mm: κρατάμε 4.6mm πάνω/κάτω
  await makePDF('Ετικέτες 36mm', `Ετικέτες 36mm (${items.length}).pdf`, async P=>{
    const logo=await pdfLogo();
    for(const it of items){ P.addPage(W,H);
      const q=H-2*M; P.qr(it.code, 2.5, M, q);
      const tx=2.5+q+2.5, tw=W-tx-2; let ty=M+2.6;
      if(logo){ P.imageFit(logo, tx, M-0.3, 20, 4, 'left'); ty=M+7.4; }
      const nl=P.wrap(pdfSafe(it.name||''), tw, 8.4, true).slice(0, it.sub?2:3); nl.forEach(t=>{ P.text(tx, ty, t, {size:8.4, bold:true}); ty+=3.5; });
      P.text(tx, H-M-(it.sub?3.6:0.6), it.code, {size:10.5, bold:true, maxW:tw});
      if(it.sub) P.text(tx, H-M-0.4, pdfSafe(it.sub), {size:6.4, color:'#444', maxW:tw});
    }
  });
}
