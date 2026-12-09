'use strict';
/* ===== ตรรกะ QC หลัก (ย้ายมาจากแอพเดิมแบบไม่เปลี่ยนสูตร) ===== */
const sum=a=>a.reduce((x,y)=>x+y,0);
function linreg(x,y){const n=x.length,sx=sum(x),sy=sum(y),sxy=sum(x.map((v,i)=>v*y[i])),sxx=sum(x.map(v=>v*v)),b=(n*sxy-sx*sy)/(n*sxx-sx*sx),a=(sy-b*sx)/n,my=sy/n,sst=sum(y.map(v=>(v-my)**2)),ssr=sum(y.map((v,i)=>(v-(a+b*x[i]))**2));return{a,b,r2:1-ssr/sst}}
function cvPop(x){const n=x.length,m=sum(x)/n,sd=Math.sqrt(sum(x.map(v=>(v-m)**2))/n);return{m,sd,cv:sd/m*100}}
function unifCalc(ms){const avg=sum(ms)/ms.length;return{avg,err:(Math.max(...ms)-Math.min(...ms))/avg*100}}
function snrCalc(ms,sds){const s=ms.map((m,i)=>m/sds[i]),avg=sum(s)/s.length;return{s,avg,u:(Math.max(...s)-Math.min(...s))/avg*100}}
const RES=[0.5,0.56,0.63,0.71,0.8,0.9,1,1.12,1.25,1.4,1.6,1.8,2,2.24,2.5,2.8,3.15,3.55,4,4.5,5,5.6,6.3,7.1,8,8.9,10,11.1,12.5,14.3];
const LC=[7.5,6.7,5.3,4.5,3.9,3.2,2.7,2.2,1.7,1.5,1.3,1.1,0.9,0.7,0.5,0.3,0.2];
const B="Baseline",LP="ต้องไม่น้อยกว่าครั้งก่อนหน้าหรือการตรวจรับครั้งแรก";
const ITEMS=[
 {t:"1. สัญญาณรบกวนมืด (Dark Noise)",head:1},
 {id:"1.1",s:"Dark noise: PV",t:"&nbsp;&nbsp;&nbsp;1.1 ค่าพิกเซล (PV)",std:B+"<br><small>±50% ของ baseline</small>",k:"rel",lim:50,u:""},
 {id:"1.2",s:"Dark noise: PVSD",t:"&nbsp;&nbsp;&nbsp;1.2 ค่าเบี่ยงเบนมาตรฐานของค่าพิกเซล (PVSD)",std:B+"<br><small>±50% ของ baseline</small>",k:"rel",lim:50,u:""},
 {id:"2",s:"EI Calibration (คลาดเคลื่อนสูงสุด)",t:"2. การสอบเทียบค่าดัชนีปริมาณรังสีที่ได้รับภาพ<br><small>(Calibration of DR unit Exposure Index; EI)</small>",std:"EI ± 20%",k:"abs",lim:20,u:"%"},
 {id:"3",s:"EI repeatability (%CV)",t:"3. การทดสอบความสม่ำเสมอของค่าดัชนีปริมาณรังสี<br><small>(Exposure Index repeatability; EI repeatability)</small>",std:"&lt; 10% CV",k:"lt",lim:10,u:"%"},
 {t:"4. คุณสมบัติการส่งผ่านสัญญาณ (Signal Transfer Properties, STP)",head:1},
 {id:"4",s:"STP (R²)",t:"&nbsp;&nbsp;&nbsp;- สัมประสิทธิ์สหสัมพันธ์ (R²)",std:"&gt; 0.98",k:"gt",lim:0.98,u:""},
 {t:"5. ความสม่ำเสมอของภาพ (Measured Uniformity)",head:1},
 {id:"5",s:"Uniformity (U_error)",t:"&nbsp;&nbsp;&nbsp;- ค่าเปอร์เซ็นต์ความสม่ำเสมอของภาพ",std:"&lt; ± 10 %",k:"abs",lim:10,u:"%"},
 {id:"6",s:"SNR Uniformity",t:"6. ความไม่สม่ำเสมอของอัตราส่วนสัญญาณภาพรังสีต่อสัญญาณรบกวน<br><small>(SNR Uniformity)</small>",std:B+"<br><small>±30% ของ baseline</small>",k:"rel",lim:30,u:"%"},
 {id:"7",s:"CNR",t:"7. อัตราส่วนความคมชัดของภาพต่อสัญญาณรบกวนของภาพ<br><small>(Contrast-to-Noise Ratio; CNR)</small>",std:B+"<br><small>±10% ของ baseline</small>",k:"rel",lim:10,u:""},
 {id:"8",s:"Limiting spatial resolution",t:"8. กำลังแยกเชิงพื้นที่ (Limiting spatial resolution)",std:LP,k:"ge",u:"lp/mm"},
 {id:"9",s:"Low contrast detectability",t:"9. ความสามารถในการตรวจพบคอนทราสต์ต่ำ<br><small>(Low contrast detectability)</small>",std:LP,k:"le",u:"%"},
 {id:"10",s:"Accuracy of dimensions (error)",t:"10. ความผิดพลาดของสเกล (Accuracy of measured dimensions)",std:"± 1 %",k:"abs",lim:1,u:"%"}
];
const IT={};ITEMS.forEach(i=>{if(i.id)IT[i.id]=i});
function judgeVal(it,v,b){
  if(v===null||v===undefined||isNaN(v))return"none";
  if(it.k==="rel"||it.k==="ge"||it.k==="le"){
    if(b===null||b===undefined||isNaN(b))return"base";
    if(it.k==="rel")return b===0?(v===0?"pass":"fail"):(Math.abs(v-b)/Math.abs(b)*100<=it.lim?"pass":"fail");
    return it.k==="ge"?(v>=b?"pass":"fail"):(v<=b?"pass":"fail");
  }
  return it.k==="abs"?(Math.abs(v)<=it.lim?"pass":"fail"):it.k==="lt"?(v<it.lim?"pass":"fail"):(v>it.lim?"pass":"fail");
}
function stdShort(it){return it.k==="rel"?`±${it.lim}% ของ baseline`:it.k==="ge"?"ไม่น้อยกว่า baseline":it.k==="le"?"ไม่มากกว่า baseline":it.k==="abs"?`±${it.lim} ${it.u||""}`:it.k==="lt"?`< ${it.lim} ${it.u||""}`:`> ${it.lim}`}

/* ===== สถิติ ROI (สี่เหลี่ยม / วงรี) – SD แบบ sample (n-1) เหมือนเดิม ===== */
const _roiCache=new Map();
let SD_POP=false;
function setSDPop(b){SD_POP=!!b;_roiCache.clear()}
function roiStats(im,shape,x0,y0,x1,y1){
  x0=Math.max(0,Math.round(x0));y0=Math.max(0,Math.round(y0));x1=Math.min(im.w,Math.round(x1));y1=Math.min(im.h,Math.round(y1));
  const key=im.id+"|"+shape+"|"+x0+","+y0+","+x1+","+y1,hit=_roiCache.get(key);if(hit)return hit;
  const w=im.w,d=im.data,bw=Math.max(0,x1-x0),bh=Math.max(0,y1-y0);
  const cx=(x0+x1)/2,cy=(y0+y1)/2,rx=bw/2,ry=bh/2,ell=shape==="ell";
  const arr=new Float32Array(bw*bh);let c=0,s=0,mn=Infinity,mx=-Infinity;
  for(let y=y0;y<y1;y++){const dy=ell?((y+.5-cy)/ry)**2:0;
    for(let x=x0;x<x1;x++){
      if(ell&&(((x+.5-cx)/rx)**2+dy)>1)continue;
      const v=d[y*w+x];arr[c++]=v;s+=v;if(v<mn)mn=v;if(v>mx)mx=v}}
  let r;
  if(!c)r={x0,y0,x1,y1,cnt:0,m:NaN,sd:NaN,md:NaN,min:NaN,max:NaN};
  else{
    const m=s/c;let q=0;for(let i=0;i<c;i++){const t=arr[i]-m;q+=t*t}
    const sub=arr.subarray(0,c);sub.sort();
    const md=c%2?sub[(c-1)/2]:(sub[c/2-1]+sub[c/2])/2;
    r={x0,y0,x1,y1,cnt:c,m,sd:c>1?Math.sqrt(q/(SD_POP?c:c-1)):0,md,min:mn,max:mx};
  }
  if(_roiCache.size>300)_roiCache.clear();
  _roiCache.set(key,r);return r;
}
function roiRect(im,n,x0,y0,x1,y1){return Object.assign({n},roiStats(im,"rect",x0,y0,x1,y1))}
function roiAt(im,n,fx,fy,sw,sh){const x0=im.w*fx-sw/2,y0=im.h*fy-sh/2;return roiRect(im,n,x0,y0,x0+sw,y0+sh)}

/* ===== ตรวจจับวัตถุ/พื้นหลังอัตโนมัติ (สำหรับ CNR) =====
   ย่อภาพ → หาเกณฑ์แบ่ง (Otsu) → เลือกก้อนวัตถุที่ใหญ่ที่สุดที่ไม่ติดขอบภาพ
   (ถ้าก้อนที่เจอคือขอบ collimator จะตัดออกแล้วหาซ้ำ)
   → วาง ROI สี่เหลี่ยมในวัตถุ และ ROI ขนาดเท่ากันในพื้นหลังที่ใกล้ที่สุด */
function autoPhantom(im){
  const W=im.w,H=im.h,st=Math.max(1,Math.ceil(Math.max(W,H)/256)),gw=Math.floor(W/st),gh=Math.floor(H/st);
  if(gw<16||gh<16)return{err:"ภาพเล็กเกินไป"};
  const g=new Float32Array(gw*gh),valid=new Uint8Array(gw*gh).fill(1);
  for(let y=0;y<gh;y++)for(let x=0;x<gw;x++){let s=0;for(let j=0;j<st;j++)for(let i=0;i<st;i++)s+=im.data[(y*st+j)*W+x*st+i];g[y*gw+x]=s/(st*st)}
  let o=null,T=0,objHigh=true,isObj=null;
  for(let pass=0;pass<3&&!o;pass++){
    const vals=[];for(let i=0;i<g.length;i++)if(valid[i])vals.push(g[i]);
    if(vals.length<gw*gh*.05)break;
    const sorted=Float32Array.from(vals).sort(),lo=sorted[Math.floor(sorted.length*.01)],hi=sorted[Math.floor(sorted.length*.99)];
    if(!(hi>lo))return{err:"ภาพไม่มีความต่างของระดับสัญญาณ"};
    const NB=128,hist=new Float64Array(NB);
    for(const v of vals){hist[Math.min(NB-1,Math.max(0,Math.floor((v-lo)/(hi-lo)*NB)))]++}
    const tot=vals.length;let sumAll=0;for(let i=0;i<NB;i++)sumAll+=i*hist[i];
    let wB=0,sB=0,best=-1,thr=NB/2;
    for(let i=0;i<NB;i++){wB+=hist[i];if(!wB)continue;const wF=tot-wB;if(!wF)break;sB+=i*hist[i];const mB=sB/wB,mF=(sumAll-sB)/wF,v=wB*wF*(mB-mF)*(mB-mF);if(v>best){best=v;thr=i}}
    T=lo+(thr+1)/NB*(hi-lo);let nHi=0;for(const v of vals)if(v>T)nHi++;
    objHigh=nHi<=tot/2;
    isObj=i=>valid[i]&&(objHigh?g[i]>T:g[i]<=T);
    const lab=new Int32Array(gw*gh),comps=[],stack=[];let nl=0;
    for(let s=0;s<gw*gh;s++){
      if(lab[s]||!isObj(s))continue;nl++;lab[s]=nl;stack.push(s);
      const c={area:0,x0:gw,y0:gh,x1:0,y1:0,sx:0,sy:0,border:false,id:nl};
      while(stack.length){const p=stack.pop(),x=p%gw,y=(p-x)/gw;c.area++;c.sx+=x;c.sy+=y;
        if(x<c.x0)c.x0=x;if(x>c.x1)c.x1=x;if(y<c.y0)c.y0=y;if(y>c.y1)c.y1=y;
        if(x===0||y===0||x===gw-1||y===gh-1)c.border=true;
        for(const q of[x>0?p-1:-1,x<gw-1?p+1:-1,y>0?p-gw:-1,y<gh-1?p+gw:-1])if(q>=0&&!lab[q]&&isObj(q)){lab[q]=nl;stack.push(q)}}
      comps.push(c);
    }
    const cand=comps.filter(c=>!c.border&&c.area>=12).sort((a,b)=>b.area-a.area);
    if(cand.length){o=cand[0];break}
    const ids=new Set(comps.filter(c=>c.border&&c.area>tot*.01).map(c=>c.id));
    if(!ids.size)break;
    for(let i=0;i<lab.length;i++)if(ids.has(lab[i]))valid[i]=0;
    /* ขยายส่วนที่ตัดออกอีก 2 พิกเซลเพื่อกันขอบเบลอ */
    const inv=valid.slice();for(let y=0;y<gh;y++)for(let x=0;x<gw;x++)if(!valid[y*gw+x])for(let j=-2;j<=2;j++)for(let i=-2;i<=2;i++){const xx=x+i,yy=y+j;if(xx>=0&&yy>=0&&xx<gw&&yy<gh)inv[yy*gw+xx]=0}
    valid.set(inv);
  }
  if(!o)return{err:"ไม่พบวัตถุที่แยกจากขอบภาพได้ชัดเจน – ใช้เครื่องมือ QC ลากกรอบเอง"};
  const bw=o.x1-o.x0+1,bh=o.y1-o.y0+1,d=2*Math.sqrt(o.area/Math.PI);
  const side=Math.max(3,Math.floor(Math.min(.6*d,.8*Math.min(bw,bh))));
  const cx=o.sx/o.area,cy=o.sy/o.area,ox0=Math.round(cx-side/2),oy0=Math.round(cy-side/2);
  const mrg=Math.ceil(gw*.03),gap=Math.ceil(1.0*d),step=Math.max(1,side>>2);let bestP=null,bestD=Infinity;
  for(let y=mrg;y+side<=gh-mrg;y+=step)for(let x=mrg;x+side<=gw-mrg;x+=step){
    if(!(x+side<o.x0-gap||x>o.x1+gap||y+side<o.y0-gap||y>o.y1+gap))continue;
    let ok=true;for(let j=y;j<y+side&&ok;j++)for(let i=x;i<x+side;i++){const k=j*gw+i;if(!valid[k]||isObj(k)){ok=false;break}}
    if(!ok)continue;
    const dist=Math.hypot(x+side/2-cx,y+side/2-cy);if(dist<bestD){bestD=dist;bestP=[x,y]}
  }
  if(!bestP)return{err:"หาตำแหน่งพื้นหลังที่เหมาะสมไม่พบ – ใช้เครื่องมือ QC ลากกรอบเอง"};
  return{obj:[ox0*st,oy0*st,(ox0+side)*st,(oy0+side)*st],bg:[bestP[0]*st,bestP[1]*st,(bestP[0]+side)*st,(bestP[1]+side)*st],info:{thr:T,side:side*st,diam:d*st,brighter:objHigh}};
}

/* ===== ROI รูปหลายเหลี่ยม: นับพิกเซลที่ "จุดกึ่งกลางพิกเซล" อยู่ในรูป (even-odd, scanline) ===== */
function roiPoly(im,pts){
  const W=im.w,H=im.h;let minx=Infinity,miny=Infinity,maxx=-Infinity,maxy=-Infinity;
  for(const p of pts){if(p[0]<minx)minx=p[0];if(p[0]>maxx)maxx=p[0];if(p[1]<miny)miny=p[1];if(p[1]>maxy)maxy=p[1]}
  const x0=Math.max(0,Math.floor(minx)),y0=Math.max(0,Math.floor(miny)),x1=Math.min(W,Math.ceil(maxx)),y1=Math.min(H,Math.ceil(maxy));
  const arr=[];let s=0,mn=Infinity,mx=-Infinity;const n=pts.length;
  for(let y=y0;y<y1;y++){
    const yc=y+.5,xs=[];
    for(let i=0,j=n-1;i<n;j=i++){const a=pts[i],b=pts[j];if((a[1]>yc)!==(b[1]>yc))xs.push(a[0]+(yc-a[1])*(b[0]-a[0])/(b[1]-a[1]))}
    xs.sort((p,q)=>p-q);
    for(let k=0;k+1<xs.length;k+=2){
      const xa=Math.max(x0,Math.ceil(xs[k]-.5)),xb=Math.min(x1-1,Math.ceil(xs[k+1]-.5)-1);
      for(let x=xa;x<=xb;x++){const v=im.data[y*W+x];arr.push(v);s+=v;if(v<mn)mn=v;if(v>mx)mx=v}
    }
  }
  const c=arr.length;
  if(!c)return{x0,y0,x1:Math.max(x1,x0+1),y1:Math.max(y1,y0+1),cnt:0,m:NaN,sd:NaN,md:NaN,min:NaN,max:NaN};
  const m=s/c;let q=0;for(let i=0;i<c;i++){const t=arr[i]-m;q+=t*t}
  const sub=Float32Array.from(arr).sort(),md=c%2?sub[(c-1)/2]:(sub[c/2-1]+sub[c/2])/2;
  return{x0,y0,x1,y1,cnt:c,m,sd:c>1?Math.sqrt(q/(SD_POP?c:c-1)):0,md,min:mn,max:mx};
}
