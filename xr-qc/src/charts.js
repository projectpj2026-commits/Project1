'use strict';
/* ===== ภาพประกอบการคำนวณ (SVG) ===== */
const CEN=[["Center",.5,.5],["Top-Left",.15,.15],["Top-Right",.85,.15],["Bottom-Left",.15,.85],["Bottom-Right",.85,.85]];
const COL={pass:"#1b8a3a",fail:"#c62828",base:"#1565c0",none:"#90a4ae"};
const f=(x,d=2)=>(x===null||x===undefined||isNaN(x))?"–":(+x).toFixed(d);
const SV=(w,h,inner)=>`<svg viewBox="0 0 ${w} ${h}" style="width:100%;max-width:${w}px;background:#fff;border:1px solid #bcd6e0;border-radius:8px" font-family="Leelawadee UI,Segoe UI,Tahoma,sans-serif" font-size="11">${inner}</svg>`;
const PH=(w,h,t)=>SV(w,h,`<text x="${w/2}" y="${h/2}" text-anchor="middle" fill="#90a4ae" font-size="13">${t}</text>`);
const sc=(v,a,b,c,d)=>c+(v-a)/((b-a)||1)*(d-c);
function axes(w,h,L,Bm,T,R,x0,x1,y0,y1,xl,yl){
  let s=`<line x1="${L}" y1="${h-Bm}" x2="${w-R}" y2="${h-Bm}" stroke="#607d8b"/><line x1="${L}" y1="${T}" x2="${L}" y2="${h-Bm}" stroke="#607d8b"/>`;
  for(let i=0;i<=4;i++){const xv=x0+(x1-x0)*i/4,yv=y0+(y1-y0)*i/4,px=sc(xv,x0,x1,L,w-R),py=sc(yv,y0,y1,h-Bm,T);
    s+=`<line x1="${px}" y1="${h-Bm}" x2="${px}" y2="${h-Bm+4}" stroke="#607d8b"/><text x="${px}" y="${h-Bm+15}" text-anchor="middle" fill="#455a64">${+xv.toPrecision(3)}</text>`;
    s+=`<line x1="${L-4}" y1="${py}" x2="${L}" y2="${py}" stroke="#607d8b"/><line x1="${L}" y1="${py}" x2="${w-R}" y2="${py}" stroke="#eceff1"/><text x="${L-6}" y="${py+4}" text-anchor="end" fill="#455a64">${+yv.toPrecision(3)}</text>`}
  return s+`<text x="${(L+w-R)/2}" y="${h-3}" text-anchor="middle" fill="#37474f">${xl}</text><text x="12" y="${(T+h-Bm)/2}" text-anchor="middle" fill="#37474f" transform="rotate(-90 12 ${(T+h-Bm)/2})">${yl}</text>`}
function vizDAK(d1,a,b){
  const w=420,h=130;if(!(a>0)||!(b>0))return PH(w,h,"กรอกระยะหัววัดและระยะ detector");
  const mx=Math.max(a,b),L=330,x0=24,Xp=x0+L*a/mx,Xd=x0+L*b/mx,hh=34*(Xd-x0)/L+6,ok=d1>0;
  let s=`<polygon points="${x0},60 ${Xd},${60-hh} ${Xd},${60+hh}" fill="#fff3e0" stroke="#ffb74d"/><circle cx="${x0}" cy="60" r="8" fill="#ef6c00"/><text x="${x0}" y="86" text-anchor="middle">แหล่งรังสี</text>`;
  s+=`<line x1="${Xd}" y1="${60-hh-4}" x2="${Xd}" y2="${60+hh+4}" stroke="#1565c0" stroke-width="5"/><text x="${Xd}" y="${60-hh-8}" text-anchor="middle" fill="#1565c0" font-weight="bold">detector</text>`;
  s+=`<line x1="${Xp}" y1="${60-hh*Xp/Xd-2}" x2="${Xp}" y2="${60+hh*Xp/Xd+2}" stroke="#2e7d32" stroke-width="5"/><text x="${Xp}" y="${60-hh*Xp/Xd-8}" text-anchor="middle" fill="#2e7d32" font-weight="bold">หัววัด</text>`;
  s+=`<line x1="${x0}" y1="102" x2="${Xp}" y2="102" stroke="#2e7d32"/><text x="${(x0+Xp)/2}" y="98" text-anchor="middle" fill="#2e7d32">d₁ = ${a} cm${ok?" · "+f(d1,3)+" µGy":""}</text>`;
  s+=`<line x1="${x0}" y1="118" x2="${Xd}" y2="118" stroke="#1565c0"/><text x="${(x0+Xd)/2}" y="114" text-anchor="middle" fill="#1565c0">d₂ = ${b} cm${ok?" · "+f(d1*(a/b)**2,3)+" µGy":""}</text>`;
  return SV(w,h,s)}
function vizEI(rows){
  const w=330,h=240,L=46,Bm=34,T=10,R=12;if(!rows.length)return PH(w,h,"กรอก DAK และ EI ที่อ่านได้ เพื่อดูกราฟ");
  const M0=Math.max(...rows.map(r=>Math.max(r.C,r.M)))*1.1,X=v=>sc(v,0,M0,L,w-R),Y=v=>sc(v,0,M0,h-Bm,T);
  let s=axes(w,h,L,Bm,T,R,0,M0,0,M0,"EI คำนวณ (EIc)","EI ที่อ่านได้ (EIm)");
  s+=`<polygon points="${X(0)},${Y(0)} ${X(M0)},${Y(.8*M0)} ${X(M0)},${Y(M0)} ${X(M0/1.2)},${Y(M0)}" fill="#c8e6c9" opacity=".75"/>`;
  s+=`<line x1="${X(0)}" y1="${Y(0)}" x2="${X(M0)}" y2="${Y(M0)}" stroke="#2e7d32" stroke-dasharray="4 3"/>`;
  rows.forEach(r=>{const ok=Math.abs(r.e)<=20;s+=`<circle cx="${X(r.C)}" cy="${Y(r.M)}" r="6" fill="${ok?COL.pass:COL.fail}" stroke="#fff"/>`});
  return SV(w,h,s+`<text x="${L+8}" y="${T+12}" fill="#2e7d32">แถบเขียว = ผ่าน (±20%) · เส้นประ = EIm = EIc</text>`)}
function vizRP(v){
  const w=330,h=200,L=48,Bm=28,T=14,R=12;if(v.length<2)return PH(w,h,"กรอกค่า EI ทำซ้ำอย่างน้อย 2 ค่า");
  const r=cvPop(v),m=r.m;if(!(m>0))return PH(w,h,"ค่า EI ต้องมากกว่า 0");
  const lo=m*.85,hi=m*1.15,n=v.length,X=i=>sc(i,-.5,n-.5,L,w-R),Y=y=>sc(Math.max(lo,Math.min(hi,y)),lo,hi,h-Bm,T),okc=r.cv<10;
  let s="";for(let i=0;i<=4;i++){const yv=lo+(hi-lo)*i/4,py=Y(yv);s+=`<line x1="${L}" y1="${py}" x2="${w-R}" y2="${py}" stroke="#eceff1"/><text x="${L-5}" y="${py+4}" text-anchor="end" fill="#455a64">${+yv.toPrecision(3)}</text>`}
  s+=`<rect x="${L}" y="${Y(m+r.sd)}" width="${w-L-R}" height="${Math.max(1,Y(m-r.sd)-Y(m+r.sd))}" fill="${okc?"#a5d6a7":"#ef9a9a"}" opacity=".7"/>`;
  [1.1,.9].forEach(k=>s+=`<line x1="${L}" y1="${Y(m*k)}" x2="${w-R}" y2="${Y(m*k)}" stroke="${COL.fail}" stroke-dasharray="5 3"/>`);
  s+=`<line x1="${L}" y1="${Y(m)}" x2="${w-R}" y2="${Y(m)}" stroke="#455a64"/>`;
  s+=`<polyline points="${v.map((y,i)=>X(i)+","+Y(y)).join(" ")}" fill="none" stroke="#1565c0"/>`;
  v.forEach((y,i)=>s+=`<circle cx="${X(i)}" cy="${Y(y)}" r="5" fill="#1565c0"/><text x="${X(i)}" y="${h-Bm+15}" text-anchor="middle" fill="#455a64">#${i+1}</text>`);
  return SV(w,h,s+`<text x="${L+4}" y="${T-2}" fill="#37474f">แถบ = ±SD · เส้นแดงประ = เกณฑ์ ±10% ของค่าเฉลี่ย · %CV = ${f(r.cv)}</text>`)}
function vizSTP(X,Y,r){
  const w=330,h=240,L=46,Bm=34,T=10,R=12;if(X.length<2)return PH(w,h,"กรอก DAK และ PV อย่างน้อย 2 จุด");
  const xm=Math.max(...X)*1.1||1,ylo=Math.min(0,...Y,r?r.a:0),yhi=(Math.max(...Y,r?r.a+r.b*xm:0)*1.1)||1;
  const px=v=>sc(v,0,xm,L,w-R),py=v=>sc(v,ylo,yhi,h-Bm,T);
  let s=axes(w,h,L,Bm,T,R,0,xm,ylo,yhi,"DAK (µGy)","PV");
  if(r){const ok=r.r2>0.98,c=ok?COL.pass:COL.fail;s+=`<line x1="${px(0)}" y1="${py(r.a)}" x2="${px(xm)}" y2="${py(r.a+r.b*xm)}" stroke="${c}" stroke-width="2"/><text x="${L+8}" y="${T+14}" fill="${c}" font-weight="bold">R² = ${f(r.r2,4)} ${ok?"✓ (> 0.98)":"✗ (ต้อง > 0.98)"}</text>`}
  X.forEach((x,i)=>s+=`<circle cx="${px(x)}" cy="${py(Y[i])}" r="5" fill="#1565c0" stroke="#fff"/>`);
  return SV(w,h,s)}
function vizCNR(pn,pb,sb,bl){
  const w=360,h=190,L=14,R=14,T=14,Bm=34;if(isNaN(pn)||isNaN(pb)||!(sb>0))return PH(w,h,"กรอก PVn, PVback และ PVSDback");
  const a=Math.min(pn,pb)-4*sb,b=Math.max(pn,pb)+4*sb,X=v=>sc(v,a,b,L,w-R),Y=g=>h-Bm-g*(h-Bm-T-26);
  const path=m=>{let d="";for(let i=0;i<=100;i++){const x=a+(b-a)*i/100,g=Math.exp(-((x-m)**2)/(2*sb*sb));d+=(i?"L":"M")+X(x).toFixed(1)+" "+Y(g).toFixed(1)}return d};
  let s="";
  if(bl>0){const x1=pb+sb*bl*.9,x2=pb+sb*bl*1.1;s+=`<rect x="${X(Math.min(x1,x2))}" y="${T}" width="${Math.max(2,Math.abs(X(x2)-X(x1)))}" height="${h-Bm-T}" fill="#c8e6c9" opacity=".7"/><text x="${X((x1+x2)/2)}" y="${T+10}" text-anchor="middle" fill="#2e7d32" font-size="10">PVn ที่ผ่าน</text>`}
  s+=`<path d="${path(pb)}L${X(b)} ${Y(0)}L${X(a)} ${Y(0)}Z" fill="#b0bec5" opacity=".6" stroke="#546e7a"/><path d="${path(pn)}L${X(b)} ${Y(0)}L${X(a)} ${Y(0)}Z" fill="#ffcc80" opacity=".6" stroke="#ef6c00"/>`;
  s+=`<line x1="${X(pb)}" y1="${T+16}" x2="${X(pb)}" y2="${Y(0)}" stroke="#546e7a" stroke-dasharray="4 3"/><line x1="${X(pn)}" y1="${T+16}" x2="${X(pn)}" y2="${Y(0)}" stroke="#ef6c00" stroke-dasharray="4 3"/>`;
  const ay=T+30,c=(pn-pb)/sb;s+=`<line x1="${X(pb)}" y1="${ay}" x2="${X(pn)}" y2="${ay}" stroke="#c62828" stroke-width="2"/><text x="${(X(pb)+X(pn))/2}" y="${ay-5}" text-anchor="middle" fill="#c62828" font-weight="bold">CNR = ${f(c,2)} σ</text>`;
  s+=`<text x="${X(pb)}" y="${h-Bm+14}" text-anchor="middle" fill="#546e7a">PVback ${f(pb,1)}</text><text x="${X(pn)}" y="${h-Bm+27}" text-anchor="middle" fill="#ef6c00">PVn ${f(pn,1)}</text>`;
  return SV(w,h,s+`<line x1="${L}" y1="${Y(0)}" x2="${w-R}" y2="${Y(0)}" stroke="#607d8b"/>`)}
function vizRes(sel){
  const cols=10,tw=36,th=54,w=cols*tw+8,h=3*th+26;let s="";
  RES.forEach((lp,i)=>{const c=i%cols,r=Math.floor(i/cols),x=4+c*tw,y=22+r*th,cx=x+tw/2,cy=y+26,S=30*Math.pow(.5/lp,.45),on=sel>=0&&i<=sel,isSel=i===sel,bw=S/7;
    s+=`<g style="cursor:pointer" data-res="${i}"><rect x="${x+1}" y="${y}" width="${tw-2}" height="${th-4}" rx="4" fill="${isSel?"#e8f5e9":"#fff"}" stroke="${isSel?COL.pass:"#cfd8dc"}" stroke-width="${isSel?2.5:1}"/>`;
    s+=`<text x="${cx}" y="${y+10}" text-anchor="middle" font-size="9" fill="#78909c">G${i+1}</text>`;
    for(let k=0;k<4;k++)s+=`<rect x="${cx-S/2+k*2*bw}" y="${cy-S/2}" width="${bw}" height="${S}" fill="${on?"#263238":"#cfd8dc"}"/>`;
    s+=`<text x="${cx}" y="${y+th-8}" text-anchor="middle" font-size="9" fill="#455a64">${lp}</text></g>`});
  return SV(w,h,`<text x="6" y="14" fill="#37474f">คลิกกลุ่มสุดท้ายที่เห็นเส้นแยกกัน (lp/mm) · เข้ม = แยกได้</text>`+s)}
function vizLC(sel){
  const cols=6,cw=58,ch=66,rows=Math.ceil(LC.length/cols),w=cols*cw+8,h=rows*ch+26;let s="";
  LC.forEach((c,i)=>{const col=i%cols,row=Math.floor(i/cols),x=4+col*cw,y=22+row*ch,cx=x+cw/2,cy=y+26,g=Math.min(255,Math.round(120+c*7)),vis=sel>=0&&i<=sel;
    s+=`<g style="cursor:pointer" data-lc="${i}"><rect x="${x+1}" y="${y}" width="${cw-2}" height="${ch-4}" rx="4" fill="rgb(120,120,120)"/>`;
    s+=`<circle cx="${cx}" cy="${cy}" r="16" fill="rgb(${g},${g},${g})"/><circle cx="${cx}" cy="${cy}" r="20" fill="none" stroke="${vis?"#69f0ae":"#cfd8dc"}" stroke-width="${i===sel?3:1.5}" ${vis?"":'stroke-dasharray="3 3"'}/>`;
    s+=`<text x="${cx}" y="${y+ch-18}" text-anchor="middle" fill="#fff" font-size="10">#${i+1}${i===sel?" ✓":""}</text><text x="${cx}" y="${y+ch-7}" text-anchor="middle" fill="#fff" font-size="10">${c}%</text></g>`});
  return SV(w,h,`<text x="6" y="14" fill="#37474f">คลิกรายละเอียดสุดท้ายที่มองเห็น (วงเขียว = มองเห็น, ประ = มองไม่เห็น)</text>`+s)}
function vizDim(m,t){
  const w=360,h=170;if(isNaN(m)||!(t>0))return PH(w,h,"กรอกระยะจากภาพและระยะจริง");
  const mx=Math.max(m,t)*1.05,X=v=>sc(v,0,mx,20,w-20),e=(m-t)/t*100,ok=Math.abs(e)<=1,c=ok?COL.pass:COL.fail;
  const gx=v=>sc(Math.max(-3,Math.min(3,v)),-3,3,30,w-30);
  let s=`<rect x="20" y="14" width="${X(t)-20}" height="16" fill="#b0bec5"/><text x="24" y="26" fill="#263238">ระยะจริง ${f(t)}</text>`;
  s+=`<rect x="20" y="38" width="${X(m)-20}" height="16" fill="${c}" opacity=".85"/><text x="24" y="50" fill="#fff">ระยะจากภาพ ${f(m)}</text>`;
  s+=`<rect x="${gx(-1)}" y="96" width="${gx(1)-gx(-1)}" height="26" fill="#c8e6c9"/><line x1="30" y1="109" x2="${w-30}" y2="109" stroke="#607d8b"/>`;
  [-3,-1,0,1,3].forEach(v=>s+=`<line x1="${gx(v)}" y1="104" x2="${gx(v)}" y2="114" stroke="#607d8b"/><text x="${gx(v)}" y="134" text-anchor="middle" fill="#455a64">${v>0?"+":""}${v}%</text>`);
  s+=`<polygon points="${gx(e)-7},84 ${gx(e)+7},84 ${gx(e)},100" fill="${c}"/><text x="${w/2}" y="156" text-anchor="middle" font-weight="bold" fill="${c}" font-size="13">Error = ${f(e)} % ${ok?"✓ ผ่าน":"✗ ไม่ผ่าน"} (เกณฑ์ ±1%)</text>`;
  return SV(w,h,s)}
function vizUnif(rows,u){
  const w=330,h=250,avg=u.avg;let s=`<rect x="20" y="8" width="290" height="190" fill="#eceff1" stroke="#455a64" stroke-width="2"/>`;
  const mx=Math.max(...rows.map(r=>r.m)),mn=Math.min(...rows.map(r=>r.m));
  rows.forEach((r,i)=>{const c=CEN[i],cx=20+c[1]*290,cy=8+c[2]*190,dev=(r.m-avg)/avg*100,fill=r.m===mx?"#ffcdd2":r.m===mn?"#bbdefb":"#fff";
    s+=`<rect x="${cx-42}" y="${cy-24}" width="84" height="48" rx="4" fill="${fill}" stroke="#78909c"/><text x="${cx}" y="${cy-10}" text-anchor="middle" font-weight="bold">${r.n}</text><text x="${cx}" y="${cy+4}" text-anchor="middle">PV ${f(r.m)}</text><text x="${cx}" y="${cy+18}" text-anchor="middle" fill="#546e7a">${dev>=0?"+":""}${f(dev)}% จากเฉลี่ย</text>`});
  const ok=u.err<=10;
  s+=`<text x="165" y="222" text-anchor="middle" font-size="13" font-weight="bold" fill="${ok?COL.pass:COL.fail}">Uerror = ${f(u.err)} % ${ok?"✓ ผ่าน":"✗ ไม่ผ่าน"} (เกณฑ์ ±10%)</text><text x="165" y="240" text-anchor="middle" fill="#546e7a">แดง = ค่าสูงสุด · ฟ้า = ค่าต่ำสุด</text>`;
  return SV(w,h,s)}
