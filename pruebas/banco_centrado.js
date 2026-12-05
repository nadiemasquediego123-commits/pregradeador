// Banco de pruebas del centrado (solo desarrollo; se carga a mano en el navegador)
(async()=>{
const W0=1200,H0=1600;
const A=document.createElement('canvas'); A.width=W0; A.height=H0; const a=A.getContext('2d',{willReadFrequently:true});
const Bc=document.createElement('canvas'); Bc.width=W0; Bc.height=H0; const b=Bc.getContext('2d',{willReadFrequently:true});
window.__photo=async function(im,bg,deg,o={}){
  let s=o.seed||7; const rnd=()=>((s=(s*16807)%2147483647)/2147483647);
  if(bg==='blanco'){const g=a.createLinearGradient(0,0,W0,H0); g.addColorStop(0,'#f2f1ee'); g.addColorStop(1,'#d9d6d0'); a.fillStyle=g;}
  else if(bg==='negro'){a.fillStyle='#0d0d10';} else if(bg==='madera'){a.fillStyle='#7a4e2c';} else a.fillStyle=bg.startsWith('#')?bg:'#3a3a42';
  a.fillRect(0,0,W0,H0);
  for(let i=0;i<6000;i++){a.fillStyle=`rgba(${bg==='negro'?'255,255,255':'0,0,0'},${rnd()*0.06})`;a.fillRect(rnd()*W0,rnd()*H0,3,3);}
  const ang=deg*Math.PI/180, ca=Math.abs(Math.cos(ang)), sa=Math.abs(Math.sin(ang));
  const bw=600*ca+825*sa, bh=600*sa+825*ca, sc=(o.fill||0.78)*Math.min(W0/bw,H0/bh), cx=W0/2+15, cy=H0/2-12;
  a.save(); a.translate(cx,cy); a.rotate(ang); a.scale(sc,sc);
  a.shadowColor=bg==='blanco'?'rgba(0,0,0,.28)':'rgba(0,0,0,.5)'; a.shadowBlur=22; a.shadowOffsetX=5; a.shadowOffsetY=9;
  a.filter=`brightness(${o.gain||1.1}) contrast(${o.contrast||0.95})`;
  a.drawImage(im,-300,-412.5,600,825); a.restore(); a.filter='none';
  const rg=a.createRadialGradient(W0*0.3,H0*0.25,100,W0*0.5,H0*0.5,H0*0.85); rg.addColorStop(0,'rgba(255,255,255,0.10)'); rg.addColorStop(1,'rgba(0,0,0,0.22)'); a.fillStyle=rg; a.fillRect(0,0,W0,H0);
  b.filter=`blur(${o.blur??1.3}px)`; b.drawImage(A,0,0); b.filter='none';
  const id=b.getImageData(0,0,W0,H0), d=id.data;
  for(let i=0;i<d.length;i+=4){const n=(rnd()-0.5)*(o.noise??14); d[i]+=n; d[i+1]+=n; d[i+2]+=n;}
  b.putImageData(id,0,0);
  const url=Bc.toDataURL('image/jpeg',0.8); const im2=new Image(); im2.src=url; await im2.decode(); b.drawImage(im2,0,0);
  const real=[[-300,-412.5],[300,-412.5],[300,412.5],[-300,412.5]].map(([u,v])=>[cx+sc*(u*Math.cos(ang)-v*Math.sin(ang)), cy+sc*(u*Math.sin(ang)+v*Math.cos(ang))]);
  return {data:b.getImageData(0,0,W0,H0).data, real, hCard:825*sc, canvas:Bc};
};



window.__synth=async function(path, L,R,T,B, borde){
  const im=new Image(); im.crossOrigin='anonymous'; im.src=`https://assets.tcgdex.net/en/${path}/high.png`; await im.decode();
  const c=document.createElement('canvas'); c.width=630; c.height=880; const g=c.getContext('2d');
  g.beginPath(); g.roundRect(0,0,630,880,30); g.clip();
  const gr=g.createLinearGradient(0,0,630,880); gr.addColorStop(0,borde[0]); gr.addColorStop(1,borde[1]); g.fillStyle=gr; g.fillRect(0,0,630,880);
  g.drawImage(im, 70,110,460,420, L,T,630-L-R,880-T-B);
  const o=new Image(); o.src=c.toDataURL(); await o.decode();
  const d=g.getImageData(0,0,630,880).data; const box=[[0,0],[630,0],[630,880],[0,880]];
  const rb=new Uint8ClampedArray(warpImage(d,630,880,box));
  return {im:o, ref:{base:rb,sig:quadSignature(d,630,880,box),frame:detectFrame(rb)}, truth:{lr:Math.max(L,R)/(L+R)*100, tb:Math.max(T,B)/(T+B)*100}};
};

window.__cent=async function(card,bg,deg,seed){
  const ph=await __photo(card.im,bg,deg,{seed});
  const q=detectCardQuad(ph.data,1200,1600,true); if(!q||!q.valid) return null;
  const m=matchReference(ph.data,1200,1600,q.pts,card.ref.sig,q.bg); const pts=m&&m.sim>0.3?m.pts:q.pts;
  const base=new Uint8ClampedArray(warpImage(ph.data,1200,1600,pts));
  const g=detectFrame(base);
  let fr=null; const tries=[]; if(g) tries.push([g,2]); if(card.ref.frame) tries.push([card.ref.frame,2.5]); tries.push([FRAME_FALLBACK,3.5]);
  for(const [gs,tol] of tries){ const mm=measureCentering(ph.data,1200,1600,pts,gs,tol); if(mm&&Object.values(mm.frame).every(v=>v>0.8&&v<20)){fr=mm.frame;break;} }
  const cp=(f)=>f?{lr:centeringPct(f.iL,f.iR), tb:centeringPct(f.iT,f.iB)}:null;
  return {viejo:cp(g), nuevo:cp(fr), g, pts};
};
window.__dbg=async function(ci,bg,deg){
  const card=__sy[ci][1]; const ph=await __photo(card.im,bg,deg,{seed:deg+bg.length*31});
  const q=detectCardQuad(ph.data,1200,1600,true); if(!q||!q.valid) return 'nodet';
  const m=matchReference(ph.data,1200,1600,q.pts,card.ref.sig,q.bg); const pts=m&&m.sim>0.3?m.pts:q.pts;
  const base=new Uint8ClampedArray(warpImage(ph.data,1200,1600,pts));
  const g=detectFrame(base);
  const out={g, ref:card.ref.frame, truth:card.truth, sim:m&&m.sim, real:ph.real.map(p=>p.map(v=>+v.toFixed(1))), pts:pts.map(p=>p.map(v=>+v.toFixed(1)))};
  for(const [gs,tol,n] of [[g,2,'g'],[card.ref.frame,2.5,'ref'],[FRAME_FALLBACK,3.5,'fb']]){ if(!gs) continue; const mm=measureCentering(ph.data,1200,1600,pts,gs,tol); out[n]=mm&&{f:mm.frame,sp:mm.spread,su:mm.support}; }
  return out;
};

window.__runC=async(bgs,degs)=>{ const out=[]; let ev=[],en=[];
 for(const [nm,card] of __sy) for(const bg of bgs) for(const deg of degs){ const r=await __cent(card,bg,deg,deg+bg.length*31);
  if(!r){out.push(`${nm} ${bg} ${deg}: NO DETECTA`);continue;}
  const dv=r.viejo?Math.max(Math.abs(r.viejo.lr-card.truth.lr),Math.abs(r.viejo.tb-card.truth.tb)):null;
  const dn=r.nuevo?Math.max(Math.abs(r.nuevo.lr-card.truth.lr),Math.abs(r.nuevo.tb-card.truth.tb)):null;
  if(dv!=null)ev.push(dv); if(dn!=null)en.push(dn);
  out.push(`${nm} ${bg} ${deg}: real ${card.truth.lr.toFixed(1)}/${card.truth.tb.toFixed(1)} · antes ${r.viejo?r.viejo.lr.toFixed(1)+'/'+r.viejo.tb.toFixed(1):'—'} (err ${dv==null?'—':dv.toFixed(2)}) · ahora ${r.nuevo?r.nuevo.lr.toFixed(1)+'/'+r.nuevo.tb.toFixed(1):'—'} (err ${dn==null?'—':dn.toFixed(2)})`);}
 const mx=a=>a.length?Math.max(...a).toFixed(2):'—', av=a=>a.length?(a.reduce((x,y)=>x+y,0)/a.length).toFixed(2):'—';
 return `antes: medidos ${ev.length}, error medio ${av(ev)}, máx ${mx(ev)} | ahora: medidos ${en.length}, error medio ${av(en)}, máx ${mx(en)}\n`+out.join('\n');};

window.__sy=[
 ['amarilla 55.6/55', await __synth('base/base1/4',30,24,33,27,['#f3d23c','#e8c22e'])],
 ['plateada 50/56', await __synth('me/30th/149',26,26,28,22,['#a6a8ac','#8d8f93'])],
 ['amarilla 60/50', await __synth('sm/sm115/60',36,24,30,30,['#f3d23c','#e8c22e'])],
 ['plateada 52.6/51.7', await __synth('sv/sv03.5/199',30,27,31,29,['#b0b2b6','#96989c'])],
 ['azul dorso 51/62', await __synth('swsh/swsh12.5/160',29,28,36,22,['#2b5aa8','#1d4790'])],
];

window.__listo=true;
})();
