/* Απευθείας εκτύπωση στον Brother PT-P900W μέσω USB από το Chrome (WebUSB).
   Πρωτόκολλο: Brother "Raster Command Reference PT-P900/P900W/P950NW/P910BT".
   Κεφαλή 560 pins @360dpi, 70 bytes/γραμμή. Ταινία 36mm: 45 pins αριστερό περιθώριο, 454 εκτυπώσιμα, 61 δεξί. */
const BR={ vid:0x04F9, pins:560, lineBytes:70, tapes:{36:[45,454],24:[112,320],18:[155,234],12:[197,150],9:[219,106]}, dpmm:360/25.4 };
let brDev=null, brBusy=false;

function brSupported(){ return !!(navigator.usb && window.isSecureContext); }
function brPref(k, d){ try{ const v=localStorage.getItem('br_'+k); return v==null?d:v; }catch(e){ return d; } }
function brSetPref(k, v){ try{ localStorage.setItem('br_'+k, v); }catch(e){} }

async function brOpen(ask){
  if(brDev && brDev.opened) return brDev;
  let d=(await navigator.usb.getDevices()).find(x=>x.vendorId===BR.vid);
  if(!d){ if(!ask) return null; d=await navigator.usb.requestDevice({filters:[{vendorId:BR.vid}]}); }
  if(!d.opened) await brTimeout(d.open(), 8000, 'open');
  if(d.configuration===null) await d.selectConfiguration(1);
  const itf=d.configuration.interfaces.find(i=>i.alternate.interfaceClass===7)||d.configuration.interfaces[0];
  try{ await brTimeout(d.claimInterface(itf.interfaceNumber), 8000, 'claim'); }catch(e){ try{ await d.close(); }catch(_){} throw new Error('busy'); }
  const eps=itf.alternate.endpoints;
  d._out=(eps.find(e=>e.direction==='out')||{}).endpointNumber; d._in=(eps.find(e=>e.direction==='in')||{}).endpointNumber;
  d._itf=itf.interfaceNumber; brDev=d; return d;
}
async function brClose(){ const d=brDev; brDev=null; if(!d) return; try{ await d.releaseInterface(d._itf); }catch(e){} try{ await d.close(); }catch(e){} }
function brTimeout(p, ms, what){ return Promise.race([p, new Promise((_,rej)=>setTimeout(()=>rej(new Error('timeout:'+what)), ms))]); }
async function brSend(d, bytes){ for(let i=0;i<bytes.length;i+=16384){ const r=await brTimeout(d.transferOut(d._out, bytes.subarray(i, i+16384)), 15000, 'send');
  if(r && r.status==='stall'){ try{ await d.clearHalt('out', d._out); }catch(e){} throw new Error('stall'); } } }

/* Διαγνωστικό κουτάκι κάτω δεξιά κατά την εκτύπωση */
let brLogT=null;
function brLog(msg){
  let el=document.getElementById('brlog');
  if(!el){ el=document.createElement('div'); el.id='brlog'; el.style.cssText='position:fixed;right:10px;bottom:10px;z-index:99999;background:#111;color:#9f9;font:11px/1.35 monospace;padding:8px 10px;border-radius:8px;max-width:360px;max-height:45vh;overflow:auto;white-space:pre-wrap;opacity:.92'; document.body.appendChild(el); }
  const t=new Date(); el.textContent+=`${String(t.getMinutes()).padStart(2,'0')}:${String(t.getSeconds()).padStart(2,'0')} ${msg}\n`; el.scrollTop=1e9;
  clearTimeout(brLogT); brLogT=setTimeout(()=>el.remove(), 120000);
}
function brHex(b){ return b?Array.from(b.slice(8,12)).map(x=>x.toString(16).padStart(2,'0')).join(' ')+' | t='+b[18]+' ph='+b[19]:'—'; }
/* Μία ανάγνωση τη φορά από το IN endpoint (κρατάμε την εκκρεμή για την επόμενη φορά) */
function brRead(d, ms){
  if(!d._pend) d._pend=d.transferIn(d._in, 64).then(r=>{ d._pend=null; return r&&r.data&&r.data.byteLength>=32?new Uint8Array(r.data.buffer, r.data.byteOffset, 32).slice():null; }, e=>{ d._pend=null; return null; });
  return Promise.race([d._pend, new Promise(res=>setTimeout(()=>res(undefined), ms))]);
}
async function brStatus(d){
  for(let k=0;k<20;k++){ const old=await brRead(d, 150); if(old===undefined||old===null) break; } // πετάμε παλιά μηνύματα
  await brSend(d, new Uint8Array([...new Array(200).fill(0), 0x1B,0x40, 0x1B,0x69,0x53]));
  const end=Date.now()+3000;
  while(Date.now()<end){ const b=await brRead(d, end-Date.now()); if(b===undefined) break; if(b && b[0]===0x80 && b[18]===0x00) return b; }
  return null;
}
function brStatusError(b){
  if(!b) return null;
  const e1=b[8], e2=b[9], m=[];
  if(e1&0x01) m.push('δεν υπάρχει ταινία'); if(e1&0x02) m.push('τελείωσε η ταινία'); if(e1&0x04) m.push('μπλοκαρισμένος κόφτης');
  if(e1&0x08) m.push('χαμηλή μπαταρία'); if(e1&0x40) m.push('υπερθέρμανση'); if(e1&0x80) m.push('χρησιμοποιείται από άλλη εφαρμογή');
  if(e2&0x01) m.push('λάθος ταινία'); if(e2&0x10) m.push('ανοιχτό καπάκι'); if(e2&0x20) m.push('υπερθέρμανση'); if(e2&0x02) m.push('γέμισε η μνήμη');
  return m.length?m.join(', '):null;
}

/* Σχεδίαση ετικέτας σε καμβά: πλάτος = μήκος ετικέτας (dots), ύψος = εκτυπώσιμα pins της ταινίας. */
function brWrap(x, text, maxW){
  const words=String(text||'').split(/\s+/).filter(Boolean), lines=[]; let cur='';
  for(const w of words){
    const t=cur?cur+' '+w:w;
    if(x.measureText(t).width<=maxW){ cur=t; continue; }
    if(cur) lines.push(cur);
    if(x.measureText(w).width<=maxW){ cur=w; continue; }
    let part=''; for(const ch of w){ if(x.measureText(part+ch).width>maxW){ lines.push(part); part=ch; } else part+=ch; } cur=part;
  }
  if(cur) lines.push(cur); return lines;
}
function brFitText(x, text, maxW, font, size, maxLines, minSize){
  for(let s=size; s>=minSize; s-=2){ x.font=font.replace('%s', s); const l=brWrap(x, text, maxW); if(l.length<=maxLines) return {size:s, lines:l}; }
  x.font=font.replace('%s', minSize); const l=brWrap(x, text, maxW); const out=l.slice(0, maxLines);
  if(l.length>maxLines){ let t=out[maxLines-1]; while(t && x.measureText(t+'…').width>maxW) t=t.slice(0,-1); out[maxLines-1]=t+'…'; }
  return {size:minSize, lines:out};
}
let brLogoImg=null;
async function brLoadLogo(){
  if(brLogoImg!==null) return brLogoImg;
  try{ if(!LOGO && typeof loadLogo==='function') await loadLogo(); }catch(e){}
  if(!LOGO){ brLogoImg=false; return false; }
  brLogoImg=await new Promise(res=>{ const im=new Image(); im.onload=()=>res(im); im.onerror=()=>res(false); im.src=LOGO; });
  return brLogoImg;
}
/* Λογότυπο σε μαύρο (ό,τι δεν είναι διάφανο/λευκό τυπώνεται) */
function brLogoCanvas(im, h){
  const w=Math.round(im.width*h/im.height), c=document.createElement('canvas'); c.width=w; c.height=h;
  const x=c.getContext('2d'); x.drawImage(im, 0, 0, w, h); const d=x.getImageData(0,0,w,h), p=d.data;
  for(let i=0;i<p.length;i+=4){ const a=p[i+3]/255, lum=(p[i]*0.299+p[i+1]*0.587+p[i+2]*0.114)*a+255*(1-a); const on=a>0.35&&lum<235; p[i]=p[i+1]=p[i+2]=on?0:255; p[i+3]=255; }
  x.putImageData(d,0,0); return c;
}
function brDrawLabel(it, H, Lmm){
  const W=Math.round(Lmm*BR.dpmm), c=document.createElement('canvas'); c.width=W; c.height=H;
  const x=c.getContext('2d'); x.fillStyle='#fff'; x.fillRect(0,0,W,H); x.fillStyle='#000'; x.textBaseline='top';
  const pad=Math.round(H*0.04);
  // QR αριστερά, όσο το ύψος
  const m=qrMatrix(it.code||''); let qx=0;
  if(m){ const n=m.length, q=H-2*pad, s=Math.floor(q/n), sz=s*n, oy=Math.round((H-sz)/2);
    for(let r=0;r<n;r++) for(let k=0;k<n;k++) if(m[r][k]) x.fillRect(pad+k*s, oy+r*s, s, s); qx=pad+sz; }
  const tx=qx+Math.round(H*0.07), tw=W-tx-pad, F='%spx Helvetica, Arial, sans-serif', FB='bold %spx Helvetica, Arial, sans-serif';
  // λογότυπο πάνω δεξιά
  let top=pad;
  if(brLogoImg){ const lh=Math.round(H*0.2), lc=brLogoCanvas(brLogoImg, lh); x.drawImage(lc, tx+Math.round((tw-lc.width)/2), pad); top=pad+lh+Math.round(H*0.06); }
  const sub=it.sub||'', codeSz=Math.round(H*0.13), subSz=sub?Math.round(H*0.09):0, bot=Math.round(pad*0.5);
  const codeTop=H-bot-(sub?subSz+6:0)-codeSz;
  const nameH=codeTop-top-Math.round(H*0.04), nsz=Math.round(H*0.12);
  const nm=brFitText(x, it.name||'', tw, FB, nsz, Math.max(1, Math.floor(nameH/(nsz*1.12))), Math.round(H*0.075));
  x.font=FB.replace('%s', nm.size); let y=top; nm.lines.forEach(l=>{ x.fillText(l, tx, y); y+=Math.round(nm.size*1.12); });
  // κωδικός (όχι έντονα) & S/N κάτω
  let cs=codeSz; x.font=F.replace('%s', cs); while(cs>20 && x.measureText(it.code||'').width>tw){ cs-=2; x.font=F.replace('%s', cs); }
  x.fillText(it.code||'', tx, H-bot-(sub?subSz+6:0)-cs);
  if(sub){ let ss=subSz; x.font=F.replace('%s', ss); while(ss>16 && x.measureText(sub).width>tw){ ss-=1; x.font=F.replace('%s', ss); } x.fillText(sub, tx, H-bot-ss); }
  return c;
}
/* TIFF PackBits, όπως το P-touch Editor (χωρίς συμπίεση οι 67KB/ετικέτα ξεπερνούσαν τη μνήμη του εκτυπωτή) */
function brPack(src){
  const out=[], n=src.length; let i=0;
  while(i<n){
    let run=1; while(i+run<n && run<128 && src[i+run]===src[i]) run++;
    if(run>=2){ out.push(257-run, src[i]); i+=run; continue; }
    const st=i; while(i<n && i-st<128){ if(i+1<n && src[i]===src[i+1]) break; i++; }
    out.push(i-st-1); for(let k=st;k<i;k++) out.push(src[k]);
  }
  return out;
}
function brRaster(canvas, left){
  const W=canvas.width, H=canvas.height, px=canvas.getContext('2d').getImageData(0,0,W,H).data;
  const flip=brPref('flip','0')==='1', out=[], line=new Uint8Array(BR.lineBytes);
  for(let col=0; col<W; col++){
    line.fill(0); let any=false;
    for(let y=0;y<H;y++){
      const i=(y*W+col)*4; if(px[i]+px[i+1]+px[i+2] < 384){ const pin=left+(flip?H-1-y:y); line[pin>>3] |= 0x80>>(pin&7); any=true; }
    }
    if(!any){ out.push(0x5A); continue; }           // Z: κενή γραμμή
    const c=brPack(line); out.push(0x47, c.length&255, c.length>>8); for(const v of c) out.push(v);
  }
  return {bytes:new Uint8Array(out), lines:W};
}
function brJob(items, tapeMm){
  const [left, area]=BR.tapes[tapeMm]||BR.tapes[36], Lmm=+brPref('len','70')||70, marginMm=2;
  const content=Math.max(20, Lmm-2*marginMm), md=Math.round(marginMm*BR.dpmm), parts=[];
  parts.push(new Uint8Array([...new Array(200).fill(0), 0x1B,0x40, 0x1B,0x69,0x61,0x01]));
  items.forEach((it, idx)=>{
    const r=brRaster(brDrawLabel(it, area, content), left), L=r.lines, last=idx===items.length-1;
    parts.push(new Uint8Array([0x1B,0x69,0x7A, 0x84, 0x00, tapeMm, 0x00, L&255, (L>>8)&255, (L>>16)&255, (L>>24)&255, idx?1:0, 0x00,
      0x1B,0x69,0x4D, 0x40,            // auto-cut
      0x1B,0x69,0x41, 0x01,            // κόψιμο σε κάθε ετικέτα
      0x1B,0x69,0x4B, 0x08,            // χωρίς chain: η τελευταία βγαίνει κομμένη
      0x1B,0x69,0x64, md&255, md>>8,   // περιθώριο
      0x4D,0x02]));                    // συμπίεση TIFF
    parts.push(r.bytes, new Uint8Array([last?0x1A:0x0C]));
  });
  let n=0; parts.forEach(p=>n+=p.length); const all=new Uint8Array(n); n=0; parts.forEach(p=>{ all.set(p,n); n+=p.length; }); return all;
}

function brCopies(){ const n=parseInt(brPref('copies','2'),10); return n>=1&&n<=10?n:2; }
function brCopiesSel(){ const n=brCopies(); return `<select data-brcopies title="Αντίγραφα από κάθε ετικέτα" style="width:auto;padding:4px 6px">${[1,2,3,4,5].map(i=>`<option value="${i}" ${i===n?'selected':''}>×${i}</option>`).join('')}</select>`; }
ON_CHANGE.push(el=>{ if(el.dataset.brcopies===undefined) return false; brSetPref('copies', el.value);
  document.querySelectorAll('select[data-brcopies]').forEach(s=>{ s.value=el.value; }); toast(`Ετικέτες: ${el.value} αντίγραφ${el.value==='1'?'ο':'α'} από κάθε μία`); return true; });

async function brotherPrint(items){
  if(!items||!items.length) return toast('Δεν υπάρχουν ετικέτες.', true);
  const cp=brCopies(); if(cp>1) items=items.flatMap(it=>Array(cp).fill(it));
  if(!brSupported()){ toast('Η απευθείας εκτύπωση θέλει Google Chrome. Κατεβαίνει λίστα για το P-touch Editor.', true); return ptouchCSV(items); }
  if(brBusy) return toast('Τυπώνει ήδη…');
  brBusy=true;
  try{
    toast('Σύνδεση με Brother…');
    let d;
    try{ d=await brOpen(true); }
    catch(e){
      if(e && e.name==='NotFoundError') return toast('Δεν επιλέχτηκε εκτυπωτής.', true);
      if(e && e.message==='busy') return toast('Ο Brother είναι πιασμένος από άλλη εφαρμογή (π.χ. P-touch Editor). Κλείσ’ την και ξαναπάτα.', true);
      throw e;
    }
    brLog('συνδέθηκε');
    const st=await brStatus(d), err=brStatusError(st); brLog('κατάσταση: '+brHex(st));
    if(err) return toast('Brother: '+err, true);
    if(!st) console.warn('Brother: χωρίς απάντηση κατάστασης — συνεχίζω');
    const w=st&&st[10]?st[10]:36;
    if(!BR.tapes[w]) return toast(`Brother: ταινία ${w}mm δεν υποστηρίζεται.`, true);
    await brLoadLogo();
    toast(`Τυπώνει ${items.length} ετικέτ${items.length===1?'α':'ες'}${cp>1?` (×${cp})`:''}…`);
    const job=brJob(items, w); brLog(`εργασία: ${items.length} ετικέτες, ταινία ${w}mm, ${Math.round(job.length/1024)} KB`);
    await brSend(d, job); brLog('στάλθηκε');
    toast(`✓ Στάλθηκ${items.length===1?'ε 1 ετικέτα':'αν '+items.length+' ετικέτες'} στον Brother`);
  }catch(e){
    console.error(e); brLog('σφάλμα: '+(e&&e.message||e)); const dd=brDev; await brClose(); if(dd){ try{ await dd.open(); await dd.reset(); await dd.close(); }catch(_){} }
    const msg=String(e&&e.message||e);
    toast(/timeout|stall/.test(msg)?'Ο Brother δεν απαντά. Βγάλε ό,τι έχει μείνει μέσα (κουμπί ✂), κλείσε κι άνοιξέ τον από το ⏻ και ξαναπάτα 🏷.':'Brother: '+msg+' — βεβαιώσου ότι είναι αναμμένος και στο USB.', true);
  }finally{ setTimeout(()=>{ if(!brBusy) brClose(); }, 1500); brBusy=false; }
}
if(navigator.usb) navigator.usb.addEventListener('disconnect', e=>{ if(brDev && e.device===brDev) brDev=null; });
