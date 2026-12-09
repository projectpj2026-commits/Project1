/* qc-ai.js – ผู้ช่วยตรวจความผิดปกติของภาพ DR (วิเคราะห์ภาพ + กฎตามเกณฑ์ ไม่ใช่โมเดลเรียนรู้)
   ทุกข้อสรุปอธิบายเหตุผลและบอกตัวเลขได้ · ค่าเกณฑ์ที่ SOP ไม่ได้ระบุเป็นค่าตั้งต้นของผู้พัฒนา ปรับได้ใน AI_CFG
   ใช้ได้ทั้งในเบราว์เซอร์และ node (ทดสอบ) – ไม่พึ่ง DOM */
const AI_DEF={
  pixSigma:7,        /* พิกเซลเสีย: ค่าเบี่ยงจากเพื่อนบ้าน 8 จุด เกิน N เท่าของสัญญาณรบกวน */
  pixWarnN:1,pixFailN:20,pixFailCluster:4,   /* >=1 จุด = เตือน ; >=20 จุด หรือกลุ่มติดกัน >=4 พิกเซล = ไม่ผ่าน */
  lineSigma:6,lineMinRel:0.004,lineMaxWidth:6,lineFailRel:0.02, /* เส้นแนวตั้ง/นอน: ความต่างอย่างน้อย 0.4% ของระดับสัญญาณ (>=2% = ไม่ผ่าน) */
  blobSigma:4,blobMinRel:0.004,blobMinCells:3,blobFailRel:0.03,  /* จุดฝุ่น/รอยด่าง: ต่าง >=0.4% (>=3% = ไม่ผ่าน) */
  shadeWarn:7,shadeFail:10,   /* ความไม่สม่ำเสมอรวมทั้งภาพ (%) – SOP ข้อ 5 กำหนด ±10% */
  satWarn:0.005,satFail:0.05, /* สัดส่วนพิกเซลอิ่มตัว */
  diWarn:1,diFail:3,          /* Deviation Index (อ้างอิง AAPM TG-116 / IEC 62494-1) */
  near:0.7,                   /* ใกล้เกณฑ์ = ใช้ไป >=70% ของเกณฑ์ */
  cvLim:10,                   /* EI repeatability %CV (SOP ข้อ 3) */
  maxMarks:40
};
const AI_CFG=Object.assign({},AI_DEF);
function aiSetCfg(o){Object.assign(AI_CFG,AI_DEF,o||{})}

/* ---------- ตัวช่วยสถิติ ---------- */
function _med(a){const n=a.length;if(!n)return NaN;const b=Float32Array.from(a).sort();return n&1?b[n>>1]:(b[n/2-1]+b[n/2])/2}
function _mad(a,m){const b=new Float32Array(a.length);for(let i=0;i<a.length;i++)b[i]=Math.abs(a[i]-m);return 1.4826*_med(b)}
function _runMed(p,win){const n=p.length,h=win>>1,o=new Float32Array(n),buf=[];
  for(let i=0;i<n;i++){buf.length=0;for(let j=Math.max(0,i-h);j<=Math.min(n-1,i+h);j++)buf.push(p[j]);buf.sort((a,b)=>a-b);o[i]=buf[buf.length>>1]}return o}
function _fmt(x,d){return Number.isFinite(x)?(+x).toFixed(d):"–"}
function _mm(im,px){return im.ps>0?` (≈ ${_fmt(px*(Array.isArray(im.ps)?im.ps[0]:im.ps),2)} mm)`:""}
function _psv(im){return Array.isArray(im.ps)?(im.ps[0]||0):(im.ps||0)}

/* ---------- ชนิดภาพ + ระดับสัญญาณ ---------- */
function aiMaxPossible(im){
  if(!im.dicom){let m=0;const d=im.data,st=Math.max(1,d.length>>16);for(let i=0;i<d.length;i+=st)if(d[i]>m)m=d[i];return m<=255?255:65535}
  const bs=im.bitsStored||im.bits||16,sl=1,top=Math.pow(2,bs)-1;
  const m=im.meta||{},slope=parseFloat(m["0028,1053"])||1,icpt=parseFloat(m["0028,1052"])||0;
  return top*slope+icpt;
}
function aiBlocks(im,bs,x0,y0,x1,y1){
  const nx=Math.floor((x1-x0)/bs),ny=Math.floor((y1-y0)/bs),m=new Float32Array(nx*ny),d=im.data,w=im.w;
  for(let by=0;by<ny;by++)for(let bx=0;bx<nx;bx++){let s=0;const yy=y0+by*bs,xx=x0+bx*bs;
    for(let y=yy;y<yy+bs;y++){const o=y*w+xx;for(let x=0;x<bs;x++)s+=d[o+x]}m[by*nx+bx]=s/(bs*bs)}
  return{nx,ny,m,bs,x0,y0};
}
function aiClassify(im,force){
  const w=im.w,h=im.h,mx=aiMaxPossible(im),bs=Math.max(8,Math.round(Math.min(w,h)/64));
  const B=aiBlocks(im,bs,Math.round(w*.1),Math.round(h*.1),Math.round(w*.9),Math.round(h*.9));
  const med=_med(B.m),sorted=Float32Array.from(B.m).sort(),p5=sorted[Math.floor(sorted.length*.05)],p95=sorted[Math.floor(sorted.length*.95)];
  const spread=Math.abs(med)>1e-9?(p95-p5)/Math.abs(med):Infinity;
  let off=0;for(let i=0;i<B.m.length;i++)if(Math.abs(B.m[i]-med)>0.25*Math.abs(med)+3*mx*1e-4)off++;
  const offFrac=off/B.m.length;
  let kind=med<0.02*mx?"dark":(spread<0.30&&offFrac<0.003?"flat":"structured");
  if(force&&force!=="auto")kind=force;
  return{kind,level:med,spread,offFrac,maxPossible:mx};
}

/* ---------- 1) พิกเซลเสีย (ร้อน/ตาย) ---------- */
function aiPixels(im,cfg){
  const w=im.w,h=im.h,d=im.data,out={n:0,hot:0,dead:0,clusters:[],sigma:0};
  /* ประเมิน noise: residual จากค่าเฉลี่ยเพื่อนบ้าน 8 จุด (สุ่มทุก 3 พิกเซล) */
  const samp=[];
  for(let y=1;y<h-1;y+=3)for(let x=1;x<w-1;x+=3){const i=y*w+x,s=d[i-w-1]+d[i-w]+d[i-w+1]+d[i-1]+d[i+1]+d[i+w-1]+d[i+w]+d[i+w+1];samp.push(d[i]-s/8)}
  const sr=Float32Array.from(samp),m0=_med(sr);let sigR=Math.max(_mad(sr,m0),0.35);
  out.sigma=sigR/Math.sqrt(1+1/8);const T=cfg.pixSigma*sigR,ISO=4.5*out.sigma;
  const flag=[];
  for(let y=1;y<h-1;y++){let i=y*w+1;
    for(let x=1;x<w-1;x++,i++){
      const v=d[i],a=d[i-w-1],b=d[i-w],c=d[i-w+1],e=d[i-1],f=d[i+1],g=d[i+w-1],k=d[i+w],l=d[i+w+1];
      const r=v-(a+b+c+e+f+g+k+l)/8;
      if(r>T){if(v-ISO>a&&v-ISO>b&&v-ISO>c&&v-ISO>e&&v-ISO>f&&v-ISO>g&&v-ISO>k&&v-ISO>l)flag.push(i)}
      else if(-r>T){if(v+ISO<a&&v+ISO<b&&v+ISO<c&&v+ISO<e&&v+ISO<f&&v+ISO<g&&v+ISO<k&&v+ISO<l)flag.push(-i-1)}
    }
    if(flag.length>200000)break;
  }
  out.n=flag.length;
  /* จัดกลุ่มพิกเซลติดกัน */
  const set=new Map();flag.forEach(f=>{const i=f<0?-f-1:f;set.set(i,f<0?-1:1);if(f<0)out.dead++;else out.hot++});
  const seen=new Set();
  for(const i0 of set.keys()){if(seen.has(i0))continue;
    const st=[i0];seen.add(i0);let n=0,x0=1e9,y0=1e9,x1=-1,y1=-1;
    while(st.length){const i=st.pop(),x=i%w,y=(i-x)/w;n++;x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);
      for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){if(!dx&&!dy)continue;const j=i+dy*w+dx;if(set.has(j)&&!seen.has(j)){seen.add(j);st.push(j)}}}
    out.clusters.push({n,x0,y0,x1:x1+1,y1:y1+1,pol:set.get(i0)});
    if(out.clusters.length>5000)break;
  }
  out.clusters.sort((a,b)=>b.n-a.n);
  return out;
}

/* ---------- 2) เส้นแนวตั้ง/แนวนอน ---------- */
function aiLines(im,cfg,sigPix,level){
  const w=im.w,h=im.h,d=im.data,res=[];
  for(const axis of[0,1]){ /* 0 = เส้นแนวตั้ง (วิเคราะห์ค่าเฉลี่ยตามคอลัมน์) */
    const L=axis?h:w,O=axis?w:h,mg=Math.max(4,Math.round(L*.03)),oMg=Math.max(4,Math.round(O*.03)),NB=4,found=[];
    for(let b=0;b<NB;b++){
      const o0=oMg+Math.floor((O-2*oMg)*b/NB),o1=oMg+Math.floor((O-2*oMg)*(b+1)/NB),n=o1-o0;if(n<8)continue;
      const prof=new Float32Array(L);
      const col=new Float32Array(n);
      for(let p=0;p<L;p++){if(axis===0){for(let y=o0;y<o1;y++)col[y-o0]=d[y*w+p]}else{const r=p*w;for(let x=o0;x<o1;x++)col[x-o0]=d[r+x]}col.sort();prof[p]=n&1?col[n>>1]:(col[n/2-1]+col[n/2])/2}
      const base=_runMed(prof,21),e=new Float32Array(L);for(let p=0;p<L;p++)e[p]=prof[p]-base[p];
      const sub=e.subarray(mg,L-mg),m0=_med(sub),sE=Math.max(_mad(sub,m0),1.25*sigPix/Math.sqrt(n),1e-6);
      const thr=Math.max(cfg.lineSigma*sE,cfg.lineMinRel*Math.abs(level),0.2*sigPix/Math.sqrt(Math.max(1,n/64)));
      let p=mg;
      while(p<L-mg){
        if(Math.abs(e[p]-m0)>thr){let q=p,pk=0;while(q<L-mg&&Math.abs(e[q]-m0)>thr){if(Math.abs(e[q]-m0)>Math.abs(pk))pk=e[q]-m0;q++}
          const wd=q-p;if(wd<=cfg.lineMaxWidth)found.push({pos:p,w:wd,amp:pk,o0,o1});p=q}else p++}
    }
    /* รวมแถบที่เส้นอยู่ตำแหน่งเดียวกัน */
    found.sort((a,b)=>a.pos-b.pos||a.o0-b.o0);
    const used=new Array(found.length).fill(false);
    for(let i=0;i<found.length;i++){if(used[i])continue;const f=found[i],g={axis,pos:f.pos,w:f.w,amp:f.amp,o0:f.o0,o1:f.o1,n:1};used[i]=true;
      for(let j=i+1;j<found.length;j++){if(!used[j]&&Math.abs(found[j].pos-g.pos)<=1&&found[j].o0<=g.o1+1&&Math.sign(found[j].amp)===Math.sign(g.amp)){g.o1=Math.max(g.o1,found[j].o1);if(Math.abs(found[j].amp)>Math.abs(g.amp))g.amp=found[j].amp;g.n++;used[j]=true}}
      res.push(g)}
  }
  return res;
}

/* ---------- 3) ความไม่สม่ำเสมอรวม + 4) จุดฝุ่น/รอยด่าง (เฉพาะภาพ flat) ---------- */
function aiShading(im){
  const w=im.w,h=im.h,bs=Math.max(8,Math.round(Math.min(w,h)/32)),B=aiBlocks(im,bs,Math.round(w*.1),Math.round(h*.1),Math.round(w*.9),Math.round(h*.9));
  let mn=1e30,mx=-1e30,s=0,imn=0,imx=0;
  for(let i=0;i<B.m.length;i++){const v=B.m[i];s+=v;if(v<mn){mn=v;imn=i}if(v>mx){mx=v;imx=i}}
  const avg=s/B.m.length,cell=i=>({x:B.x0+(i%B.nx)*bs+bs/2,y:B.y0+Math.floor(i/B.nx)*bs+bs/2});
  /* ความชันเชิงระนาบ (เช่น heel effect) */
  let sx=0,sy=0,cx=(B.nx-1)/2,cy=(B.ny-1)/2,vx=0,vy=0;
  for(let i=0;i<B.m.length;i++){const x=i%B.nx-cx,y=Math.floor(i/B.nx)-cy,v=B.m[i]-avg;sx+=x*v;sy+=y*v;vx+=x*x;vy+=y*y}
  const gx=sx/vx*(B.nx-1)/avg*100,gy=sy/vy*(B.ny-1)/avg*100;
  return{avg,range:(mx-mn)/avg*100,max:cell(imx),min:cell(imn),gx,gy,bs};
}
function aiBlobs(im,cfg,sigPix,level,pixC,lines){
  const w=im.w,h=im.h,d=im.data,c=8,gw=Math.floor(w/c),gh=Math.floor(h/c),g=new Float32Array(gw*gh);
  for(let y=0;y<gh;y++)for(let x=0;x<gw;x++){let s=0;for(let j=0;j<c;j++){const o=(y*c+j)*w+x*c;for(let i=0;i<c;i++)s+=d[o+i]}g[y*gw+x]=s/(c*c)}
  /* พื้นหลัง = ค่าเฉลี่ยกล่องใหญ่ (integral image) */
  const R=Math.max(6,Math.round(Math.min(gw,gh)/8)),I=new Float64Array((gw+1)*(gh+1));
  for(let y=0;y<gh;y++){let rs=0;for(let x=0;x<gw;x++){rs+=g[y*gw+x];I[(y+1)*(gw+1)+x+1]=I[y*(gw+1)+x+1]+rs}}
  const res=new Float32Array(gw*gh);
  for(let y=0;y<gh;y++){const ry=Math.min(R,y,gh-1-y),ya=y-ry,yb=y+ry+1;
    for(let x=0;x<gw;x++){const rx=Math.min(R,x,gw-1-x),xa=x-rx,xb=x+rx+1,A=I[yb*(gw+1)+xb]-I[ya*(gw+1)+xb]-I[yb*(gw+1)+xa]+I[ya*(gw+1)+xa];res[y*gw+x]=g[y*gw+x]-A/((xb-xa)*(yb-ya))}}
  const mgx=Math.round(gw*.04),mgy=Math.round(gh*.04),inner=[];
  for(let y=mgy;y<gh-mgy;y++)for(let x=mgx;x<gw-mgx;x++)inner.push(res[y*gw+x]);
  const iv=Float32Array.from(inner),m0=_med(iv),sC=Math.max(_mad(iv,m0),sigPix/c,1e-6),thr=Math.max(cfg.blobSigma*sC,cfg.blobMinRel*Math.abs(level));
  const mask=new Uint8Array(gw*gh);
  for(let y=mgy;y<gh-mgy;y++)for(let x=mgx;x<gw-mgx;x++)if(Math.abs(res[y*gw+x]-m0)>thr)mask[y*gw+x]=1;
  const out=[],seen=new Uint8Array(gw*gh);
  for(let i0=0;i0<mask.length;i0++){if(!mask[i0]||seen[i0])continue;
    const st=[i0];seen[i0]=1;let n=0,x0=1e9,y0=1e9,x1=-1,y1=-1,sum=0,pk=0;
    while(st.length){const i=st.pop(),x=i%gw,y=(i-x)/gw;n++;sum+=res[i]-m0;pk=Math.max(pk,Math.abs(res[i]-m0));x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);
      for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){if(!dx&&!dy)continue;const xx=x+dx,yy=y+dy;if(xx<0||yy<0||xx>=gw||yy>=gh)continue;const j=yy*gw+xx;if(mask[j]&&!seen[j]){seen[j]=1;st.push(j)}}}
    if(n>=cfg.blobMinCells||pk>12*sC){const bw=(x1-x0+1)*c,bh=(y1-y0+1)*c;
      const X0=x0*c,Y0=y0*c,X1=(x1+1)*c,Y1=(y1+1)*c;
      if(n<cfg.blobMinCells&&(pixC||[]).some(p=>p.x0>=X0-2&&p.x1<=X1+2&&p.y0>=Y0-2&&p.y1<=Y1+2))continue; /* อธิบายได้ด้วยพิกเซลเสีย */
      if((lines||[]).some(g=>g.axis===0?(X0>=g.pos-c-2&&X1<=g.pos+g.w+c+2&&Y1>g.o0&&Y0<g.o1):(Y0>=g.pos-c-2&&Y1<=g.pos+g.w+c+2&&X1>g.o0&&X0<g.o1)))continue; /* อธิบายได้ด้วยเส้น */
      out.push({n,area:n*c*c,x0:x0*c,y0:y0*c,x1:(x1+1)*c,y1:(y1+1)*c,dev:sum/n/Math.abs(level)*100,aspect:Math.max(bw,bh)/Math.min(bw,bh)})}
    if(out.length>300)break;
  }
  out.sort((a,b)=>Math.abs(b.dev)*b.n-Math.abs(a.dev)*a.n);
  return out;
}

/* ---------- 5) อิ่มตัว / ค่าดัชนีการได้รับรังสี ---------- */
function aiSaturation(im,mx){
  const d=im.data,n=d.length,t=mx*0.998;let c=0,top=-1e30;
  for(let i=0;i<n;i++){const v=d[i];if(v>=t)c++;if(v>top)top=v}
  return{frac:c/n,top};
}
function aiExposure(im,cfg){
  const m=im.meta||{},num=x=>{const n=parseFloat(String(x).split("\\")[0]);return isNaN(n)?null:n};
  const ei=im.ei!=null?im.ei:num(m["0018,1411"]),eit=num(m["0018,1412"]);let di=num(m["0018,1413"]),src="จากแท็ก DICOM";
  if(di==null&&ei>0&&eit>0){di=10*Math.log10(ei/eit);src="คำนวณจาก EI/EI เป้าหมาย"}
  return{ei,eit,di,src,kvp:num(m["0018,0060"]),uas:num(m["0018,1153"])||(num(m["0018,1152"])),sid:num(m["0018,1110"])};
}

/* ---------- ตัวหลัก: วิเคราะห์ภาพเดียว ---------- */

/* ---------- AI ปรับภาพ (Window Width / Level อัตโนมัติ) ----------
   วิเคราะห์ฮิสโตแกรมของภาพนั้นจริง แล้วเลือก W/L ให้ – ไม่ใช่ค่ามาตรฐานของกรมวิทย์
   โหมด: auto (เลือกตามชนิดภาพ) · overview (ภาพรวม) · detail (เน้นรายละเอียด) · artifact (เน้นความผิดปกติ/ความไม่สม่ำเสมอ) */
function _pctS(sorted,p){const n=sorted.length;return sorted[Math.max(0,Math.min(n-1,Math.round((n-1)*p)))]}
function aiWindow(im,mode){
  mode=mode||"auto";
  const d=im.data,n=d.length,step=Math.max(1,Math.floor(Math.sqrt(n/300000))),w=im.w,h=im.h;
  const S=[];for(let y=0;y<h;y+=step)for(let x=0;x<w;x+=step)S.push(d[y*w+x]);
  let all=Float32Array.from(S).sort();
  const lo0=_pctS(all,.005),hi0=_pctS(all,.995);
  /* แยกพื้นที่นอกขอบ collimator / ไม่ถูกรังสี (ค่าต่ำใกล้ศูนย์เทียบกับบริเวณที่ถูกรังสี) ออกจากการคำนวณ */
  let fg=all,note="";
  const ref=_pctS(all,.9),thr=0.12*ref;
  if(ref>0){let nb=0;for(let i=0;i<all.length;i++){if(all[i]<thr)nb++;else break}
    const fr=nb/all.length;
    if(fr>0.03&&fr<0.75){fg=all.subarray(nb);note="ตัดพื้นที่มืดนอกขอบ collimator "+Math.round(fr*100)+"% ออกจากการคำนวณ"}}
  const cls=aiClassify(im),kind=cls.kind;
  let use=mode;if(mode==="auto")use=(kind==="structured")?"overview":"artifact";
  let lo,hi,why;
  if(use==="artifact"){
    /* ค่ากลาง = median ของบริเวณภาพ, ความกว้าง = ขยายให้เห็นความไม่สม่ำเสมอเล็ก ๆ (อิงสัญญาณรบกวนของเฉลี่ยบล็อก) */
    const cx0=Math.round(w*.15),cx1=Math.round(w*.85),cy0=Math.round(h*.15),cy1=Math.round(h*.85),bs=Math.max(8,Math.round(Math.min(w,h)/64)),bm=[];
    for(let y=cy0;y+bs<=cy1;y+=bs)for(let x=cx0;x+bs<=cx1;x+=bs){let t=0,c=0;for(let j=0;j<bs;j+=2)for(let i=0;i<bs;i+=2){t+=d[(y+j)*w+x+i];c++}bm.push(t/c)}
    const bf=Float32Array.from(bm),med=_med(bf),sd=_mad(bf,med);
    const ref=Math.abs(med)>1e-9?Math.abs(med):1;
    let ww=Math.max(8*sd,0.04*ref);ww=Math.min(ww,Math.max(hi0-lo0,1e-6));
    lo=med-ww/2;hi=med+ww/2;
    why="ขยายคอนทราสต์รอบค่ากลาง ±"+(ww/2/ref*100).toFixed(1)+"% ของสัญญาณ เพื่อให้เห็นคราบ เส้น หรือความไม่สม่ำเสมอ"+(kind==="structured"?" (ภาพมีวัตถุ จึงอาจเห็นโครงสร้างอิ่มตัว)":"");
  }else if(use==="detail"){
    lo=_pctS(fg,.05);hi=_pctS(fg,.95);why="เน้นรายละเอียดช่วง 5–95% ของบริเวณภาพ";
  }else{
    lo=_pctS(fg,.01);hi=_pctS(fg,.995);const pad=(hi-lo)*.04;lo-=pad;hi+=pad;why="ครอบคลุม 1–99.5% ของบริเวณภาพ"+(note?" · "+note:"");
  }
  if(!(hi>lo)){lo=lo0;hi=hi0>lo0?hi0:lo0+1}
  const integer=im.bits&&im.bits>=8&&!im.ps&&true;
  let ww=Math.max(hi-lo,integer?2:1e-6);
  return{wc:(lo+hi)/2,ww,mode:use,kind,kindTh:{dark:"ภาพมืด (Dark field)",flat:"ภาพสม่ำเสมอ (Flat field)",structured:"ภาพมีโครงสร้าง/วัตถุ"}[kind],why};
}

function aiAnalyze(im,opt){
  opt=opt||{};const cfg=Object.assign({},AI_CFG,opt.cfg||{});const t0=Date.now();
  const F=[],cls=aiClassify(im,opt.kind),kind=cls.kind,level=cls.level,mx=cls.maxPossible;
  const add=(sev,cat,title,detail,marks,hint)=>F.push({sev,cat,title,detail,marks:(marks||[]).slice(0,cfg.maxMarks),hint:hint||""});
  const kindTh={dark:"ภาพมืด (Dark field)",flat:"ภาพสม่ำเสมอ (Flat field)",structured:"ภาพมีโครงสร้าง/วัตถุ"}[kind];
  const stats={kind,kindTh,level,spread:cls.spread};

  /* 1) พิกเซลเสีย */
  const px=aiPixels(im,cfg);stats.noise=px.sigma;stats.pix=px;
  const bigC=px.clusters.length?px.clusters[0].n:0;
  const pm=px.clusters.slice(0,cfg.maxMarks).map(c=>({x0:c.x0-3,y0:c.y0-3,x1:c.x1+3,y1:c.y1+3,label:c.n>1?"กลุ่ม "+c.n+" px":(c.pol>0?"สว่าง":"มืด")}));
  if(px.n===0)add("ok","artifact","ไม่พบพิกเซลเสีย","ไม่มีพิกเซลโดด ๆ ที่ผิดจากเพื่อนบ้านเกิน "+cfg.pixSigma+" เท่าของสัญญาณรบกวน");
  else{
    const sev=(px.n>=cfg.pixFailN||bigC>=cfg.pixFailCluster)?"fail":"warn";
    add(sev,"artifact","พบพิกเซลผิดปกติ "+px.n+" จุด",`สว่างผิดปกติ (hot) ${px.hot} จุด · มืดผิดปกติ (dead) ${px.dead} จุด · กลุ่มที่ติดกันใหญ่สุด ${bigC} พิกเซล · เกณฑ์เตือน ≥${cfg.pixWarnN} จุด, ไม่ผ่าน ≥${cfg.pixFailN} จุด หรือกลุ่ม ≥${cfg.pixFailCluster} พิกเซล`,pm,
      "ตรวจแผนที่พิกเซลเสีย (defect map) ของเครื่อง · ทำ detector calibration ใหม่ · แจ้งผู้ผลิตถ้าเพิ่มขึ้นจากครั้งก่อน");
  }

  /* 2) เส้น */
  const ln=aiLines(im,cfg,Math.max(px.sigma,0.3),level);
  if(!ln.length)add("ok","artifact","ไม่พบเส้นแนวตั้ง/แนวนอน","ไม่พบคอลัมน์หรือแถวที่ค่าเฉลี่ยต่างจากบริเวณข้างเคียงผิดปกติ");
  else{
    const rel=a=>Math.abs(a)/Math.max(1e-9,Math.abs(level));
    const marks=ln.slice(0,cfg.maxMarks).map(g=>g.axis===0?{x0:g.pos-2,y0:g.o0,x1:g.pos+g.w+2,y1:g.o1,label:"เส้นตั้ง"}:{x0:g.o0,y0:g.pos-2,x1:g.o1,y1:g.pos+g.w+2,label:"เส้นนอน"});
    const worst=Math.max(...ln.map(g=>rel(g.amp)));
    add(worst>=cfg.lineFailRel?"fail":"warn","artifact","พบเส้นผิดปกติ "+ln.length+" เส้น",
      ln.slice(0,6).map(g=>(g.axis===0?"เส้นตั้งที่ x=":"เส้นนอนที่ y=")+g.pos+" กว้าง "+g.w+" px "+(g.amp>0?"สว่างกว่า":"มืดกว่า")+" "+_fmt(rel(g.amp)*100,2)+"% ของระดับสัญญาณ").join(" · ")+(ln.length>6?" · …":""),
      marks,"มักเกิดจากแถวหรือคอลัมน์ของตัวรับภาพ/อิเล็กทรอนิกส์อ่านค่าเสีย หรือ gain calibration ผิด · ทำ calibration ใหม่ แล้วถ่ายซ้ำ");
  }

  /* 3-4) เฉพาะภาพสม่ำเสมอ/มืด: ความไม่สม่ำเสมอ + ฝุ่น */
  if(kind==="flat"||kind==="dark"){
    if(kind==="flat"){
      const sh=aiShading(im);stats.shading=sh;
      const dir=Math.abs(sh.gx)>=Math.abs(sh.gy)?(sh.gx>0?"ขวาสว่างกว่าซ้าย":"ซ้ายสว่างกว่าขวา")+" "+_fmt(Math.abs(sh.gx),1)+"%":(sh.gy>0?"ล่างสว่างกว่าบน":"บนสว่างกว่าล่าง")+" "+_fmt(Math.abs(sh.gy),1)+"%";
      const sev=sh.range>=cfg.shadeFail?"fail":sh.range>=cfg.shadeWarn?"warn":"ok";
      add(sev,"sop","ความสม่ำเสมอของภาพรวม (ประมาณ) "+_fmt(sh.range,1)+"%",
        `(สูงสุด−ต่ำสุด)/ค่าเฉลี่ยของบล็อกทั้งภาพ = ${_fmt(sh.range,2)}% · แนวโน้มความชัน: ${dir} · สว่างสุดแถว (${Math.round(sh.max.x)},${Math.round(sh.max.y)}) มืดสุดแถว (${Math.round(sh.min.x)},${Math.round(sh.min.y)}) · เทียบ SOP ข้อ 5 (±10%) · เป็นค่าประมาณจากทั้งภาพ ใช้ตัดสินจริงจากค่า ROI 5 จุดในแท็บ QC`,
        sev==="ok"?[]:[{x0:sh.max.x-sh.bs*1.5,y0:sh.max.y-sh.bs*1.5,x1:sh.max.x+sh.bs*1.5,y1:sh.max.y+sh.bs*1.5,label:"สว่างสุด"},{x0:sh.min.x-sh.bs*1.5,y0:sh.min.y-sh.bs*1.5,x1:sh.min.x+sh.bs*1.5,y1:sh.min.y+sh.bs*1.5,label:"มืดสุด"}],
        sev==="ok"?"":"ตรวจ flat-field calibration, heel effect/การจัดวางหลอดรังสี, วัตถุบนตัวรับภาพ");
    }
    const bl=aiBlobs(im,cfg,Math.max(px.sigma,0.3),Math.max(Math.abs(level),kind==="dark"?Math.max(px.sigma*4,1):0),px.clusters,ln);
    {
      if(!bl.length)add("ok","artifact","ไม่พบจุดฝุ่น/รอยด่าง","ไม่พบบริเวณที่ต่างจากพื้นหลังโดยรอบอย่างมีนัยสำคัญ");
      else{
        const worst=Math.max(...bl.map(b=>Math.abs(b.dev)));
        add(worst>=cfg.blobFailRel*100?"fail":"warn","artifact","พบบริเวณผิดปกติ "+bl.length+" แห่ง",
          bl.slice(0,5).map(b=>`(${b.x0},${b.y0})–(${b.x1},${b.y1}) ${b.dev>0?"สว่าง":"มืด"} ${_fmt(Math.abs(b.dev),2)}%${b.aspect>4?" แนวยาว (อาจเป็นรอยขีด)":""}${_mm(im,Math.sqrt(b.area))}`).join(" · ")+(bl.length>5?" · …":""),
          bl.slice(0,cfg.maxMarks).map(b=>({x0:b.x0,y0:b.y0,x1:b.x1,y1:b.y1,label:(b.dev>0?"+":"−")+_fmt(Math.abs(b.dev),1)+"%"})),
          "ทำความสะอาดผิวตัวรับภาพ/แผ่นครอบ ถ่ายซ้ำ · ถ้ายังอยู่ที่เดิมหลังทำความสะอาด อาจเป็นความเสียหายของตัวรับภาพ");
      }
    }
    if(kind==="dark")add("info","artifact","ภาพมืด: ค่า dark",`PV ≈ ${_fmt(level,1)} · สัญญาณรบกวน (PVSD) ≈ ${_fmt(px.sigma,2)} · ใช้เทียบ baseline ข้อ 1.1/1.2 (±50%)`);
  }else{
    add("info","info","ภาพมีโครงสร้าง","ภาพนี้มีวัตถุ/คอนทราสต์ จึงตรวจเฉพาะพิกเซลเสียและเส้น · ข้ามการตรวจความสม่ำเสมอและฝุ่น (ถ้าเป็นภาพ flat field ให้เลือกชนิดภาพเป็น \"สม่ำเสมอ\" ด้วยตนเอง)");
  }

  /* 5) อิ่มตัว */
  if(kind!=="dark"){
    const st=aiSaturation(im,mx);stats.sat=st;
    if(st.frac>=cfg.satWarn)add(st.frac>=cfg.satFail?"fail":"warn","exposure","พบพิกเซลอิ่มตัว "+_fmt(st.frac*100,2)+"% ของภาพ",`ค่าสูงสุดของภาพ ${_fmt(st.top,0)} ใกล้เพดานของระบบ (${_fmt(mx,0)}) · เกณฑ์เตือน ≥${cfg.satWarn*100}% ไม่ผ่าน ≥${cfg.satFail*100}% · ได้รับรังสีมากเกินหรือ window กว้างเกินช่วงตัวรับภาพ`,[],"ตรวจเทคนิคการถ่าย (kVp/mAs) และการตั้ง EI");
    else add("ok","exposure","ไม่มีบริเวณอิ่มตัว","สัดส่วนพิกเซลที่ถึงเพดาน "+_fmt(st.frac*100,3)+"%");
  }
  /* 6) EI / DI จากแท็ก */
  const ex=aiExposure(im,cfg);stats.exp=ex;
  if(ex.di!=null){
    const a=Math.abs(ex.di),sev=a>cfg.diFail?"fail":a>cfg.diWarn?"warn":"ok";
    add(sev,"exposure","Deviation Index (DI) = "+_fmt(ex.di,2),`EI ${_fmt(ex.ei,0)}${ex.eit?" · EI เป้าหมาย "+_fmt(ex.eit,0):""} (${ex.src}) · |DI| ≤ ${cfg.diWarn} = เหมาะสม, ≤ ${cfg.diFail} = ต้องจับตา, > ${cfg.diFail} = ผิดปกติ · ${ex.di>0?"ได้รับรังสีมากกว่าเป้า":"ได้รับรังสีน้อยกว่าเป้า"}`,[],sev==="ok"?"":"เกณฑ์ตั้งต้นอ้างอิง TG-116 – ยืนยันกับเกณฑ์ของศูนย์ฯ");
  }else if(ex.ei!=null)add("info","exposure","EI = "+_fmt(ex.ei,0),"ไม่มี EI เป้าหมาย/DI ในไฟล์ จึงประเมินความเหมาะสมของการได้รับรังสีไม่ได้ – ใช้ตรวจความสม่ำเสมอของ EI ระหว่างภาพแทน");
  else add("info","exposure","ไม่มีค่า EI ในไฟล์","ภาพนี้ไม่มีแท็ก Exposure Index (0018,1411) – ตรวจ EI ได้จากการกรอกค่า EI ที่แสดงบนเครื่องในแท็บ QC ข้อ 2");
  if(!_psv(im))add("info","info","ไม่มี Pixel Spacing","ไม่ทราบขนาดพิกเซล จึงแสดงขนาดเป็น px · ใส่ค่า mm/พิกเซลในแท็บ QC เพื่อให้ได้หน่วย mm");

  const order={fail:0,warn:1,info:2,ok:3};F.sort((a,b)=>order[a.sev]-order[b.sev]);
  const verdict=F.some(f=>f.sev==="fail")?"fail":F.some(f=>f.sev==="warn")?"warn":"ok";
  return{verdict,kind,stats,findings:F,ms:Date.now()-t0};
}

/* ---------- เทียบเกณฑ์ SOP + Baseline (รับแถวค่าจากหน้า QC) ----------
   rows: [{id,name,v,b,k,lim,u,st}] k = rel|abs|lt|gt|ge|le , st = pass|fail|base|none */
const SOP_HINT={
  "1.1":"ตรวจอุณหภูมิ/ฟิล์มดาร์กออฟเซ็ต ทำ dark calibration ใหม่","1.2":"ตรวจพิกเซลเสียและสัญญาณรบกวนอิเล็กทรอนิกส์ ทำ dark calibration ใหม่",
  "2":"สอบเทียบ EI ใหม่ ตรวจเครื่องวัดรังสีที่ใช้อ้างอิง (DAK) และสภาพการวัด","3":"ตรวจความคงที่ของเอาต์พุตหลอดรังสี (kVp/mAs) และการตั้งค่า",
  "4":"ตรวจความเป็นเชิงเส้นของการตอบสนอง ลำดับการถ่าย และค่า DAK ที่ป้อน","5":"ตรวจ flat-field calibration, heel effect และสิ่งแปลกปลอมบนตัวรับภาพ",
  "6":"ตรวจความสม่ำเสมอของสัญญาณและสัญญาณรบกวนทั่วภาพ เทียบกับ baseline","7":"ตรวจเทคนิคการถ่ายและวัตถุทดสอบ เทียบ baseline",
  "8":"ตรวจโฟกัสหลอดรังสี ระยะ/การวางวัตถุทดสอบ และสภาพตัวรับภาพ","9":"ตรวจเทคนิคการถ่ายและสัญญาณรบกวน เทียบ baseline","10":"ตรวจการวัดระยะและค่า Pixel Spacing"
};
function aiSopFindings(rows,cfg){
  cfg=Object.assign({},AI_CFG,cfg||{});const F=[];
  for(const r of rows){
    const v=r.v,b=r.b;if(v==null||isNaN(v))continue;const hint=SOP_HINT[r.id]||"";
    const lim=r.lim,u=r.u?" "+r.u:"";
    if(r.st==="fail"){
      let d="";
      if(r.k==="rel")d=`ค่า ${_fmt(v,3)}${u} ต่างจาก baseline ${_fmt(b,3)} เป็น ${_fmt((v-b)/b*100,1)}% (เกณฑ์ ±${lim}%)`;
      else if(r.k==="abs")d=`ค่า ${_fmt(v,2)}${u} เกินเกณฑ์ ±${lim}${u}`;
      else if(r.k==="lt")d=`ค่า ${_fmt(v,2)}${u} ไม่ผ่านเกณฑ์ < ${lim}${u}`;
      else if(r.k==="gt")d=`ค่า ${_fmt(v,4)} ไม่ผ่านเกณฑ์ > ${lim}`;
      else d=`ค่า ${_fmt(v,3)}${u} ${r.k==="ge"?"ต่ำกว่า":"สูงกว่า"} baseline ${_fmt(b,3)}`;
      F.push({sev:"fail",cat:"sop",title:r.name+" ไม่ผ่านเกณฑ์",detail:d,marks:[],hint,id:r.id});
    }else if(r.st==="pass"){
      let used=null,txt="";
      if(r.k==="abs"){used=Math.abs(v)/lim;txt=`ใช้ไป ${_fmt(used*100,0)}% ของเกณฑ์ (±${lim}${u})`}
      else if(r.k==="lt"){used=v/lim;txt=`ใช้ไป ${_fmt(used*100,0)}% ของเกณฑ์ (< ${lim}${u})`}
      else if(r.k==="gt"){used=(1-v)/(1-lim);txt=`R² = ${_fmt(v,4)} เกณฑ์ > ${lim} (เหลือช่วงปลอดภัยน้อย)`}
      else if(r.k==="rel"&&b){used=Math.abs(v-b)/Math.abs(b)*100/lim;txt=`เปลี่ยนจาก baseline ${_fmt((v-b)/b*100,1)}% (เกณฑ์ ±${lim}%) ${v>b?"ขึ้น":"ลง"}`}
      if(used!=null&&used>=cfg.near)F.push({sev:"warn",cat:r.k==="rel"?"baseline":"sop",title:r.name+" ใกล้เกณฑ์",detail:"ผ่านแต่"+txt+" – ควรเฝ้าระวังแนวโน้ม",marks:[],hint,id:r.id});
    }
  }
  return F;
}

/* ---------- ทั้งชุดภาพ: ความสม่ำเสมอของ EI (SOP ข้อ 3) ---------- */
function aiBatch(entries,cfg){
  cfg=Object.assign({},AI_CFG,cfg||{});const F=[],g=new Map();
  entries.forEach(E=>{const ex=aiExposure(E.img,cfg);if(ex.ei==null)return;
    const k=[ex.kvp,ex.uas,ex.sid].map(x=>x==null?"-":Math.round(x*10)/10).join("|");(g.get(k)||g.set(k,[]).get(k)).push({E,ei:ex.ei})});
  for(const[k,a]of g){
    if(a.length<3)continue;const v=a.map(x=>x.ei),m=v.reduce((p,q)=>p+q,0)/v.length,sd=Math.sqrt(v.reduce((p,q)=>p+(q-m)**2,0)/v.length),cv=sd/m*100;
    const[kv,ua,sid]=k.split("|");
    const tag=`เทคนิคเดียวกัน kVp ${kv} · µAs ${ua} · SID ${sid} (${a.length} ภาพ)`;
    const out=a.filter(x=>Math.abs(x.ei-m)/m*100>cfg.cvLim);
    F.push({sev:cv>=cfg.cvLim?"fail":cv>=cfg.cvLim*cfg.near?"warn":"ok",cat:"exposure",title:"ความสม่ำเสมอของ EI: %CV = "+_fmt(cv,2),
      detail:`${tag} · EI เฉลี่ย ${_fmt(m,0)} · เกณฑ์ SOP ข้อ 3: < ${cfg.cvLim}% CV`+(out.length?" · ภาพที่เบี่ยงมาก: "+out.map(x=>x.E.name).join(", "):""),marks:[],hint:cv>=cfg.cvLim?SOP_HINT["3"]:"",id:"3"});
  }
  return F;
}
if(typeof module!=="undefined")module.exports={aiWindow,aiAnalyze,aiSopFindings,aiBatch,aiSetCfg,AI_CFG,AI_DEF,aiClassify,aiPixels,aiLines,aiBlobs,aiShading};
