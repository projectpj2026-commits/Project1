'use strict';
/* ===== DICOM Viewer engine: W/L, ซูม/แพน/หมุน/กลับด้าน, พาเลตต์สี, เครื่องมือวัด ===== */
function createViewer(id){
  const S={id,cv:null,ctx:null,E:null,tool:"wl",hooks:{},cw:1,ch:1,dpr:1,drag:null,angPts:[],polyPts:[],mouse:null,raf:0};
  const PAL={};
  const LUTS={gray:["เทา (Gray)",[[0,0,0,0],[1,255,255,255]]],
    hot:["ร้อน (Hot)",[[0,0,0,0],[.35,230,0,0],[.7,255,200,0],[1,255,255,255]]],
    bone:["กระดูก (Bone)",[[0,0,0,0],[.375,84,84,116],[.75,167,199,199],[1,255,255,255]]],
    jet:["รุ้ง (Jet)",[[0,0,0,143],[.125,0,0,255],[.375,0,255,255],[.625,255,255,0],[.875,255,0,0],[1,128,0,0]]],
    ocean:["มหาสมุทร (Ocean)",[[0,0,8,40],[.5,0,150,170],[1,230,255,255]]],
    spectrum:["สเปกตรัม (Spectrum)",[[0,10,0,60],[.2,60,0,200],[.4,0,160,255],[.6,0,220,120],[.8,255,230,0],[1,255,60,60]]]};
  function palette(name,inv){
    const key=name+(inv?"!":"");if(PAL[key])return PAL[key];
    const stops=(LUTS[name]||LUTS.gray)[1],p=new Uint32Array(256);
    for(let i=0;i<256;i++){
      const t=inv?1-i/255:i/255;let k=0;while(k<stops.length-2&&t>stops[k+1][0])k++;
      const a=stops[k],b=stops[k+1],u=Math.max(0,Math.min(1,(t-a[0])/((b[0]-a[0])||1)));
      const r=Math.round(a[1]+(b[1]-a[1])*u),g=Math.round(a[2]+(b[2]-a[2])*u),bl=Math.round(a[3]+(b[3]-a[3])*u);
      p[i]=(0xFF000000|(bl<<16)|(g<<8)|r)>>>0;
    }
    return PAL[key]=p;
  }
  /* ---------- เตรียมภาพ ---------- */
  const NB=4096;
  function prep(E){
    if(E.off)return;const{w,h,data}=E.img;
    E.off=document.createElement("canvas");E.off.width=w;E.off.height=h;E.octx=E.off.getContext("2d");
    E.idata=E.octx.createImageData(w,h);E.u32=new Uint32Array(E.idata.data.buffer);
    let mn=Infinity,mx=-Infinity;for(let i=0;i<data.length;i++){const v=data[i];if(v<mn)mn=v;if(v>mx)mx=v}
    if(!(mx>mn)){mx=mn+1}
    E.min=mn;E.max=mx;const H=new Uint32Array(NB),k=(NB-1)/(mx-mn);
    for(let i=0;i<data.length;i++)H[((data[i]-mn)*k)|0]++;
    E.hist=H;E.dirty=true;
    if(E.wc==null){
      const im=E.img;
      if(im.wc!=null&&im.ww>0&&im.dicom){E.wc=im.wc;E.ww=im.ww}else autoWL(E,"auto");
    }
  }
  function pct(E,p){const n=E.img.data.length,t=n*p;let c=0;for(let i=0;i<NB;i++){c+=E.hist[i];if(c>=t)return E.min+i/(NB-1)*(E.max-E.min)}return E.max}
  function autoWL(E,kind){
    prep(E);let lo,hi;
    if(kind==="full"){lo=E.min;hi=E.max}
    else if(kind==="wide"){lo=pct(E,.001);hi=pct(E,.999)}
    else if(kind==="dicom"&&E.img.wc!=null&&E.img.ww>0){lo=E.img.wc-E.img.ww/2;hi=E.img.wc+E.img.ww/2}
    else{lo=pct(E,.01);hi=pct(E,.99)}
    if(!(hi>lo)){lo=E.min;hi=E.max}
    E.wc=(lo+hi)/2;E.ww=Math.max(1e-6,hi-lo);E.dirty=true;
  }
  function shade(E){
    prep(E);if(!E.dirty)return;
    const d=E.img.data,u=E.u32,pal=palette(E.lut,E.inv),lo=E.wc-E.ww/2,k=255/Math.max(E.ww,1e-9),n=d.length;
    for(let i=0;i<n;i++){let g=(d[i]-lo)*k;g=g<0?0:g>255?255:g;u[i]=pal[g|0]}
    E.octx.putImageData(E.idata,0,0);E.dirty=false;
  }
  /* ---------- เมทริกซ์มุมมอง (พิกัดภาพ → พิกเซลแคนวาส) ---------- */
  function fitZoom(E,cw,ch){const{w,h}=E.img,o=E.view.rot%2;return Math.min(cw/(o?h:w),ch/(o?w:h))*.96}
  function matrix(E,cw,ch){
    const v=E.view;if(v.fit){v.zoom=fitZoom(E,cw,ch);v.px=0;v.py=0}
    const M=new DOMMatrix();M.translateSelf(cw/2+v.px,ch/2+v.py);
    M.scaleSelf(v.zoom*(v.fx?-1:1),v.zoom*(v.fy?-1:1));M.rotateSelf(v.rot*90);M.translateSelf(-E.img.w/2,-E.img.h/2);return M;
  }
  const T=(M,x,y)=>[M.a*x+M.c*y+M.e,M.b*x+M.d*y+M.f];
  /* ---------- วาดป้าย ---------- */
  function label(ctx,lines,sx,sy,color,fs,bounds){
    ctx.font=`${fs}px Consolas,"Cascadia Mono","Leelawadee UI",monospace`;
    const lh=fs*1.32,tw=Math.max(...lines.map(t=>ctx.measureText(t).width))+fs*.9,th=lines.length*lh+fs*.5;
    let x=sx-tw/2,y=sy;
    if(bounds){x=Math.max(2,Math.min(bounds.w-tw-2,x));if(y+th>bounds.h-2)y=Math.max(2,bounds.up-th-6)}
    ctx.fillStyle="rgba(6,32,56,.88)";ctx.fillRect(x,y,tw,th);
    ctx.fillStyle=color;ctx.fillRect(x,y,Math.max(3,fs*.22),th);
    ctx.fillStyle="#f4fbff";lines.forEach((t,i)=>ctx.fillText(t,x+fs*.55,y+lh*(i+.85)+fs*.1));
  }
  function ellipsePts(r,M,n=72){const cx=(r.x0+r.x1)/2,cy=(r.y0+r.y1)/2,rx=Math.abs(r.x1-r.x0)/2,ry=Math.abs(r.y1-r.y0)/2,a=[];
    for(let i=0;i<n;i++){const t=i/n*Math.PI*2;a.push(T(M,cx+rx*Math.cos(t),cy+ry*Math.sin(t)))}return a}
  function rectPts(r,M){return[T(M,r.x0,r.y0),T(M,r.x1,r.y0),T(M,r.x1,r.y1),T(M,r.x0,r.y1)]}
  function poly(ctx,pts,color,lw,dash){ctx.beginPath();pts.forEach((p,i)=>i?ctx.lineTo(p[0],p[1]):ctx.moveTo(p[0],p[1]));ctx.closePath();
    ctx.setLineDash(dash||[]);ctx.lineWidth=lw;ctx.strokeStyle=color;ctx.stroke();ctx.setLineDash([])}
  function line(ctx,a,b,color,lw,dash){ctx.beginPath();ctx.moveTo(a[0],a[1]);ctx.lineTo(b[0],b[1]);ctx.setLineDash(dash||[]);ctx.lineWidth=lw;ctx.strokeStyle=color;ctx.stroke();ctx.setLineDash([])}
  function dot(ctx,p,r,color){ctx.beginPath();ctx.arc(p[0],p[1],r,0,7);ctx.fillStyle=color;ctx.fill();ctx.lineWidth=r*.4;ctx.strokeStyle="#fff";ctx.stroke()}
  function bbox(pts){const xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]);return{x0:Math.min(...xs),x1:Math.max(...xs),y0:Math.min(...ys),y1:Math.max(...ys)}}
  const ANN_COL={txt:"#ffffff",len:"#ffc233",ang:"#ff8a3d",rect:"#2ee6a6",ell:"#b794ff",pt:"#4cc9ff",poly:"#f472b6",prof:"#22d3ee"};

  function roiBox(a,E){const x0=Math.max(0,Math.round(Math.min(a.r.x0,a.r.x1))),y0=Math.max(0,Math.round(Math.min(a.r.y0,a.r.y1))),x1=Math.min(E.img.w,Math.round(Math.max(a.r.x0,a.r.x1))),y1=Math.min(E.img.h,Math.round(Math.max(a.r.y0,a.r.y1)));return[x0,y0,x1,y1]}
  function describe(a,E,ps){
    const u=ps>0?" mm":" px",k=ps>0?ps:1,fx=x=>(x*k).toFixed(2),nf=(x,d)=>x==null||isNaN(x)?"–":(+x).toFixed(d);
    if(a.t==="txt")return[a.text];
    if(a.t==="len"){const d=Math.hypot(a.p[1][0]-a.p[0][0],a.p[1][1]-a.p[0][1]);return["L = "+fx(d)+u]}
    if(a.t==="ang"){const[p0,p1,p2]=a.p,v1=[p0[0]-p1[0],p0[1]-p1[1]],v2=[p2[0]-p1[0],p2[1]-p1[1]],c=(v1[0]*v2[0]+v1[1]*v2[1])/((Math.hypot(...v1)*Math.hypot(...v2))||1);return["∠ = "+(Math.acos(Math.max(-1,Math.min(1,c)))*180/Math.PI).toFixed(1)+"°"]}
    if(a.t==="pt"){const x=Math.round(a.p[0]),y=Math.round(a.p[1]);return["("+x+", "+y+")","PV = "+valueAt(E,x,y)]}
    if(a.t==="prof"){const pd=profileData(E,a,ps);return["Profile  L = "+pd.len.toFixed(2)+u,"Min "+pd.min.toFixed(1)+"  Max "+pd.max.toFixed(1)+"  Mean "+pd.mean.toFixed(1)]}
    if(a.t==="poly"){const s=a.s;return["Mean "+nf(s.m,2)+"  SD "+nf(s.sd,2),"Med "+nf(s.md,1)+"  Min "+s.min+"  Max "+s.max,"n="+s.cnt+"  Area "+(s.cnt*k*k).toFixed(2)+(ps>0?" mm²":" px²"),"จุดยอด "+a.p.length+"  x "+a.r.x0+"–"+(a.r.x1-1)+"  y "+a.r.y0+"–"+(a.r.y1-1)+" px"]}
    const rb=roiBox(a,E),s=a.s,bw=Math.abs(a.r.x1-a.r.x0),bh=Math.abs(a.r.y1-a.r.y0),area=a.t==="ell"?Math.PI*bw*bh/4:bw*bh;
    return["Mean "+nf(s.m,2)+"  SD "+nf(s.sd,2),"Med "+nf(s.md,1)+"  Min "+s.min+"  Max "+s.max,"n="+s.cnt+"  Area "+(area*k*k).toFixed(2)+(ps>0?" mm²":" px²"),"x "+rb[0]+"–"+(rb[2]-1)+"  y "+rb[1]+"–"+(rb[3]-1)+" px"];
  }
  function sampleBi(E,x,y){const{w,h,data}=E.img;x-=.5;y-=.5;let x0=Math.floor(x),y0=Math.floor(y);const fx=x-x0,fy=y-y0;
    const cx=i=>i<0?0:i>=w?w-1:i,cy=j=>j<0?0:j>=h?h-1:j,X0=cx(x0),X1=cx(x0+1),Y0=cy(y0),Y1=cy(y0+1);
    return(data[Y0*w+X0]*(1-fx)+data[Y0*w+X1]*fx)*(1-fy)+(data[Y1*w+X0]*(1-fx)+data[Y1*w+X1]*fx)*fy}
  function profileData(E,a,ps){
    const k=ps>0?ps:1,[p0,p1]=a.p,len=Math.hypot(p1[0]-p0[0],p1[1]-p0[1]),n=Math.max(2,Math.min(4000,Math.ceil(len)+1)),d=new Array(n),val=new Array(n);
    let mn=Infinity,mx=-Infinity,s=0;
    for(let i=0;i<n;i++){const t=i/(n-1),x=p0[0]+(p1[0]-p0[0])*t,y=p0[1]+(p1[1]-p0[1])*t,q=sampleBi(E,x,y);d[i]=t*len*k;val[i]=q;if(q<mn)mn=q;if(q>mx)mx=q;s+=q}
    return{d,v:val,len:len*k,min:mn,max:mx,mean:s/n,unit:ps>0?"mm":"px"};
  }
  function ctrlPts(a){
    if(a.t==="rect"||a.t==="ell")return[[a.r.x0,a.r.y0],[a.r.x1,a.r.y0],[a.r.x1,a.r.y1],[a.r.x0,a.r.y1]];
    if(a.t==="len"||a.t==="prof"||a.t==="ang"||a.t==="poly")return a.p;
    return[a.p];
  }
  function distSeg(p,a,b){const dx=b[0]-a[0],dy=b[1]-a[1],l2=dx*dx+dy*dy;let t=l2?((p[0]-a[0])*dx+(p[1]-a[1])*dy)/l2:0;t=Math.max(0,Math.min(1,t));return Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dy)}
  function inPoly(p,pts){let c=false;for(let i=0,j=pts.length-1;i<pts.length;j=i++){const a=pts[i],b=pts[j];if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])c=!c}return c}
  function inside(a,p,tol,z){
    if(a.t==="rect"){const x0=Math.min(a.r.x0,a.r.x1),x1=Math.max(a.r.x0,a.r.x1),y0=Math.min(a.r.y0,a.r.y1),y1=Math.max(a.r.y0,a.r.y1);return p[0]>=x0-tol&&p[0]<=x1+tol&&p[1]>=y0-tol&&p[1]<=y1+tol}
    if(a.t==="ell"){const cx=(a.r.x0+a.r.x1)/2,cy=(a.r.y0+a.r.y1)/2,rx=Math.abs(a.r.x1-a.r.x0)/2+tol,ry=Math.abs(a.r.y1-a.r.y0)/2+tol;return((p[0]-cx)/rx)**2+((p[1]-cy)/ry)**2<=1}
    if(a.t==="len"||a.t==="prof")return distSeg(p,a.p[0],a.p[1])<=tol;
    if(a.t==="ang")return distSeg(p,a.p[0],a.p[1])<=tol||distSeg(p,a.p[1],a.p[2])<=tol;
    if(a.t==="poly"){if(inPoly(p,a.p))return true;for(let i=0;i<a.p.length;i++)if(distSeg(p,a.p[i],a.p[(i+1)%a.p.length])<=tol)return true;return false}
    if(a.t==="pt")return Math.hypot(p[0]-a.p[0],p[1]-a.p[1])<=tol*1.4;
    if(a.t==="txt"){const f=11*S.dpr*1.9/z,w=a.text.length*f*.62;return p[0]>=a.p[0]-tol&&p[0]<=a.p[0]+w+tol&&p[1]<=a.p[1]+tol&&p[1]>=a.p[1]-f-tol}
    return false;
  }
  function hit(E,p,z){
    const tol=9*S.dpr/z;
    if(E.sel&&E.ann.includes(E.sel)){const cp=ctrlPts(E.sel);for(let i=0;i<cp.length;i++)if(Math.hypot(cp[i][0]-p[0],cp[i][1]-p[1])<=tol*1.3)return{a:E.sel,h:cp.length>1?i:-1}}
    for(let i=E.ann.length-1;i>=0;i--)if(inside(E.ann[i],p,tol,z))return{a:E.ann[i],h:-1};
    return null;
  }
  function polyUpdate(a,E){a.s=roiPoly(E.img,a.p);a.r={x0:a.s.x0,y0:a.s.y0,x1:a.s.x1,y1:a.s.y1}}
  function finishPoly(){const E=S.E,pts=S.polyPts;S.polyPts=[];if(!E)return false;
    if(pts.length>=3){const a={t:"poly",p:pts};polyUpdate(a,E);if(a.s.cnt>0){snap(E);E.ann.push(a);E.sel=a;S.hooks.onAnn&&S.hooks.onAnn();S.hooks.onSel&&S.hooks.onSel(a);render();return true}}
    render();return false}
  function snap(E){E=E||S.E;if(!E)return;(E.undo||(E.undo=[])).push(JSON.stringify(E.ann));if(E.undo.length>60)E.undo.shift();E.redo=[]}
  function reAnn(E,json){const L=JSON.parse(json);L.forEach(a=>{if(a.t==='rect'||a.t==='ell')a.s=roiStats(E.img,a.t,a.r.x0,a.r.y0,a.r.x1,a.r.y1);else if(a.t==='poly')polyUpdate(a,E)});return L}
  function undo(){const E=S.E;if(!E||!E.undo||!E.undo.length)return false;(E.redo||(E.redo=[])).push(JSON.stringify(E.ann));E.ann=reAnn(E,E.undo.pop());E.sel=null;S.hooks.onAnn&&S.hooks.onAnn();S.hooks.onSel&&S.hooks.onSel(null);render();return true}
  function redo(){const E=S.E;if(!E||!E.redo||!E.redo.length)return false;(E.undo||(E.undo=[])).push(JSON.stringify(E.ann));E.ann=reAnn(E,E.redo.pop());E.sel=null;S.hooks.onAnn&&S.hooks.onAnn();S.hooks.onSel&&S.hooks.onSel(null);render();return true}
  function deleteSel(){const E=S.E;if(!E||!E.sel)return false;const i=E.ann.indexOf(E.sel);if(i<0){E.sel=null;return false}snap(E);E.ann.splice(i,1);E.sel=null;S.hooks.onAnn&&S.hooks.onAnn();S.hooks.onSel&&S.hooks.onSel(null);render();return true}
  function cancelDraw(){S.polyPts=[];S.angPts=[];S.drag=null;render()}
  function valueAt(E,x,y){const{w,h,data}=E.img;if(x<0||y<0||x>=w||y>=h)return"–";const v=data[y*w+x];return Number.isInteger(v)?String(v):v.toFixed(2)}
  function annList(E){return E.ann}

  /* ---------- วาดทั้งฉาก (ใช้ทั้งหน้าจอและส่งออก) ---------- */
  function paint(ctx,E,M,cw,ch,o){
    ctx.setTransform(1,0,0,1,0,0);ctx.fillStyle="#000";ctx.fillRect(0,0,cw,ch);
    shade(E);const z=Math.hypot(M.a,M.b);
    ctx.save();ctx.setTransform(M);ctx.imageSmoothingEnabled=z<2.5*o.dpr;ctx.imageSmoothingQuality="high";ctx.drawImage(E.off,0,0);ctx.restore();
    const lw=o.lw,fs=o.fs,bounds={w:cw,h:ch,up:0},ps=S.hooks.getPS?S.hooks.getPS(E):0;
    ctx.lineJoin="round";ctx.lineCap="round";
    if(E.marks&&E.marks.length){ /* กรอบไฮไลต์จากผู้ช่วย AI */
      E.marks.forEach((m,i)=>{const p0=T(M,m.x0,m.y0),p1=T(M,m.x1,m.y1),sel=E.markSel===i,x=Math.min(p0[0],p1[0]),y=Math.min(p0[1],p1[1]),w=Math.abs(p1[0]-p0[0]),h=Math.abs(p1[1]-p0[1]);
        ctx.save();ctx.strokeStyle=sel?"#fff":"#e879f9";ctx.lineWidth=(sel?2.6:1.8)*S.dpr;ctx.setLineDash([6*S.dpr,4*S.dpr]);ctx.strokeRect(x-2*S.dpr,y-2*S.dpr,Math.max(w,8*S.dpr)+4*S.dpr,Math.max(h,8*S.dpr)+4*S.dpr);ctx.setLineDash([]);
        if(m.label&&!(o.live&&S.cw<620*S.dpr&&!sel)){ctx.font=`${Math.max(10,fs*.85)}px sans-serif`;ctx.fillStyle="#e879f9";ctx.fillText((i+1)+" "+m.label,x,Math.max(12*S.dpr,y-5*S.dpr))}ctx.restore()});
    }
    for(const a of E.ann){
      const col=ANN_COL[a.t],hideL=o.live&&S.cw<620*S.dpr&&a!==E.sel;
      if(a.t==="txt"){const p=T(M,...a.p),f=Math.round(fs*1.9);ctx.font=`bold ${f}px "Leelawadee UI","Segoe UI",sans-serif`;ctx.lineWidth=Math.max(3,f/6);ctx.strokeStyle="rgba(0,0,0,.85)";ctx.strokeText(a.text,p[0],p[1]);ctx.fillStyle="#fff";ctx.fillText(a.text,p[0],p[1]);continue}
      if(a.t==="len"){const p0=T(M,...a.p[0]),p1=T(M,...a.p[1]);line(ctx,p0,p1,col,lw);dot(ctx,p0,lw*1.6,col);dot(ctx,p1,lw*1.6,col);
        hideL||label(ctx,describe(a,E,ps),(p0[0]+p1[0])/2,(p0[1]+p1[1])/2+fs*.8,col,fs,bounds)}
      else if(a.t==="ang"){const p=a.p.map(q=>T(M,...q));line(ctx,p[1],p[0],col,lw);line(ctx,p[1],p[2],col,lw);p.forEach(q=>dot(ctx,q,lw*1.6,col));
        hideL||label(ctx,describe(a,E,ps),p[1][0],p[1][1]+fs,col,fs,bounds)}
      else if(a.t==="pt"){const p=T(M,...a.p);line(ctx,[p[0]-fs,p[1]],[p[0]+fs,p[1]],col,lw);line(ctx,[p[0],p[1]-fs],[p[0],p[1]+fs],col,lw);
        hideL||label(ctx,describe(a,E,ps),p[0],p[1]+fs*1.1,col,fs,bounds)}
      else if(a.t==="poly"){const pts=a.p.map(q=>T(M,...q));poly(ctx,pts,col,lw);const bb=bbox(pts);bounds.up=bb.y0;
        hideL||label(ctx,describe(a,E,ps),(bb.x0+bb.x1)/2,bb.y1+fs*.4,col,fs,bounds)}
      else if(a.t==="prof"){const p0=T(M,...a.p[0]),p1=T(M,...a.p[1]);line(ctx,p0,p1,col,lw,[10,5]);dot(ctx,p0,lw*1.6,col);dot(ctx,p1,lw*1.6,col);
        hideL||label(ctx,describe(a,E,ps),(p0[0]+p1[0])/2,(p0[1]+p1[1])/2+fs*.8,col,fs,bounds)}
      else{const pts=a.t==="ell"?ellipsePts(a.r,M):rectPts(a.r,M);poly(ctx,pts,col,lw);const bb=bbox(pts);bounds.up=bb.y0;
        hideL||label(ctx,describe(a,E,ps),(bb.x0+bb.x1)/2,bb.y1+fs*.4,col,fs,bounds)}
    }
    if(o.live&&E.sel&&E.ann.includes(E.sel)){const hs=Math.max(4,lw*2.2);ctx.lineWidth=Math.max(1.5,lw*.8);ctx.strokeStyle="#fff";ctx.fillStyle="#0a2540";
      for(const q of ctrlPts(E.sel)){const p=T(M,q[0],q[1]);ctx.fillRect(p[0]-hs,p[1]-hs,hs*2,hs*2);ctx.strokeRect(p[0]-hs,p[1]-hs,hs*2,hs*2)}}
    if(S.hooks.drawQC)S.hooks.drawQC(ctx,{T:(x,y)=>T(M,x,y),label:(l,x,y,c)=>label(ctx,l,x,y,c,fs,bounds),poly:(p,c,d)=>poly(ctx,p,c,lw,d),line:(a,b,c)=>line(ctx,a,b,c,lw),dot:(p,c)=>dot(ctx,p,lw*1.8,c),rectPts:r=>rectPts(r,M),lw,fs,cw,ch,bounds});
    if(o.live)paintDrag(ctx,E,M,lw,fs,ps);
  }
  function paintDrag(ctx,E,M,lw,fs,ps){
    const d=S.drag;
    const prev=(t,r)=>{
      if(t==="rect"||t==="ell"){const pts=t==="ell"?ellipsePts(r,M):rectPts(r,M);poly(ctx,pts,d.color,lw,[8,6])}
      else if(t==="len"||t==="line"||t==="prof"){const a=T(M,r.x0,r.y0),b=T(M,r.x1,r.y1);line(ctx,a,b,d.color,lw,[8,6]);
        if(t==="len")label(ctx,describe({t:"len",p:[[r.x0,r.y0],[r.x1,r.y1]]},E,ps),b[0],b[1]+fs,d.color,fs)}
    };
    if(d&&d.kind){prev(d.kind,{x0:d.x0,y0:d.y0,x1:d.x1,y1:d.y1})}
    if(S.polyPts.length){const pts=S.polyPts.concat(S.mouse?[S.mouse]:[]).map(q=>T(M,q[0],q[1]));
      for(let i=1;i<pts.length;i++)line(ctx,pts[i-1],pts[i],ANN_COL.poly,lw,[8,6]);S.polyPts.forEach((q,i)=>dot(ctx,T(M,q[0],q[1]),lw*(i?1.4:2.4),ANN_COL.poly))}
    if(S.angPts.length&&S.mouse){const pts=S.angPts.concat([S.mouse]).map(q=>T(M,q[0],q[1]));
      for(let i=1;i<pts.length;i++)line(ctx,pts[i-1],pts[i],ANN_COL.ang,lw,[8,6]);pts.forEach(q=>dot(ctx,q,lw*1.4,ANN_COL.ang))}
  }
  function draw(){
    S.raf=0;const{cv,ctx,E}=S;if(!cv)return;
    if(!E){ctx.setTransform(1,0,0,1,0,0);ctx.fillStyle="#02080f";ctx.fillRect(0,0,S.cw,S.ch);if(S.hooks.onView)S.hooks.onView(null);return}
    const M=matrix(E,S.cw,S.ch);S.M=M;
    paint(ctx,E,M,S.cw,S.ch,{dpr:S.dpr,lw:Math.max(1.5,1.6*S.dpr),fs:Math.round(11*S.dpr),live:true});
    if(S.hooks.onView)S.hooks.onView(E);
  }
  function render(){if(!S.raf)S.raf=requestAnimationFrame(draw)}
  function exportCanvas(E,maxW,keepNative){
    prep(E);const{w,h}=E.img,k=keepNative?1:Math.min(1,maxW/w),c=document.createElement("canvas");
    c.width=Math.max(1,Math.round(w*k));c.height=Math.max(1,Math.round(h*k));
    const M=new DOMMatrix().scaleSelf(k,k),px=Math.max(1,c.width/900);
    paint(c.getContext("2d"),E,M,c.width,c.height,{dpr:px,lw:Math.max(1.5,c.width/420),fs:Math.max(11,Math.round(c.width/62)),live:false});
    return c;
  }
  /* ---------- พิกัด/เหตุการณ์เมาส์ ---------- */
  function evPx(ev){const r=S.cv.getBoundingClientRect();return[(ev.clientX-r.left)*S.cv.width/r.width,(ev.clientY-r.top)*S.cv.height/r.height]}
  function toImg(ev){const[x,y]=evPx(ev),p=S.M.inverse().transformPoint(new DOMPoint(x,y));return[p.x,p.y]}
  function userView(E){E.view.fit=false}
  function zoomAt(cx,cy,f){
    const E=S.E;if(!E)return;const v=E.view;S.M=matrix(E,S.cw,S.ch);userView(E);
    const z2=Math.max(.02*S.dpr,Math.min(80*S.dpr,v.zoom*f)),ff=z2/v.zoom;
    v.px=(cx-S.cw/2)*(1-ff)+ff*v.px;v.py=(cy-S.ch/2)*(1-ff)+ff*v.py;v.zoom=z2;render();
  }
  function down(ev){
    const E=S.E;if(!E)return;ev.preventDefault();S.cv.setPointerCapture(ev.pointerId);S.M=matrix(E,S.cw,S.ch);
    let tool=ev.button===1?"pan":ev.button===2?"wl":S.tool;
    const p=toImg(ev),[sx,sy]=evPx(ev);
    if(tool==="ang"){S.angPts.push(p);if(S.angPts.length===3){snap(E);E.ann.push({t:"ang",p:S.angPts});S.angPts=[];S.hooks.onAnn&&S.hooks.onAnn()}render();return}
    if(tool==="txt"){S.hooks.askText&&S.hooks.askText(p,t=>{if(t){snap(E);E.ann.push({t:"txt",p,text:t});S.hooks.onAnn&&S.hooks.onAnn();render()}});return}
    if(tool==="pt"){snap(E);E.ann.push({t:"pt",p});S.hooks.onAnn&&S.hooks.onAnn();render();return}
    if(tool==="poly"){if(S.polyPts.length>=3){const f=T(S.M,...S.polyPts[0]);if(Math.hypot(f[0]-sx,f[1]-sy)<12*S.dpr){finishPoly();return}}S.polyPts.push(p);render();return}
    if(tool==="sel"){const z=Math.hypot(S.M.a,S.M.b),h=hit(E,p,z);E.sel=h?h.a:null;
      if(h)S.drag={tool:"sel",a:h.a,h:h.h,x0:p[0],y0:p[1],x1:p[0],y1:p[1],sx,sy,orig:JSON.parse(JSON.stringify(h.a)),moved:false};
      S.hooks.onSel&&S.hooks.onSel(E.sel);render();return}
    const d={tool,sx,sy,x0:p[0],y0:p[1],x1:p[0],y1:p[1],wc0:E.wc,ww0:E.ww,px0:E.view.px,py0:E.view.py};
    if(tool==="len"){d.kind="len";d.color=ANN_COL.len}
    else if(tool==="prof"){d.kind="prof";d.color=ANN_COL.prof}
    else if(tool==="rect"||tool==="ell"){d.kind=tool;d.color=ANN_COL[tool]}
    else if(tool==="qc"){const q=S.hooks.qcKind&&S.hooks.qcKind();if(!q){S.hooks.qcInfo&&S.hooks.qcInfo();S.drag=null;return}d.kind=q.shape==="rect"?"rect":"line";d.color=q.color;d.qc=q}
    S.drag=d;
  }
  function move(ev){
    const E=S.E;if(!E)return;S.M=matrix(E,S.cw,S.ch);const p=toImg(ev),d=S.drag;S.mouse=p;
    if(S.hooks.onPos)S.hooks.onPos(p,E);
    if(!d){if(S.angPts.length||S.polyPts.length)render();return}
    const[sx,sy]=evPx(ev),dx=sx-d.sx,dy=sy-d.sy;
    if(d.tool==="sel"){
      const ix=p[0]-d.x0,iy=p[1]-d.y0;
      if(!d.moved){if(Math.hypot(dx,dy)<3*S.dpr)return;d.moved=true;snap(E)}
      const a=d.a,o=d.orig;
      if(d.h===-1){
        if(a.t==="rect"||a.t==="ell"){a.r={x0:o.r.x0+ix,y0:o.r.y0+iy,x1:o.r.x1+ix,y1:o.r.y1+iy}}
        else if(a.t==="pt"||a.t==="txt")a.p=[o.p[0]+ix,o.p[1]+iy];
        else a.p=o.p.map(q=>[q[0]+ix,q[1]+iy]);
      }else{
        if(a.t==="rect"||a.t==="ell"){const r=Object.assign({},o.r);if(d.h===0||d.h===3)r.x0=p[0];else r.x1=p[0];if(d.h===0||d.h===1)r.y0=p[1];else r.y1=p[1];a.r=r}
        else{a.p=o.p.map((q,i)=>i===d.h?[p[0],p[1]]:q)}
      }
      render();return}
    if(d.tool==="wl"){const k=(E.max-E.min)/(500*S.dpr);E.ww=Math.max(1e-6,d.ww0+dx*k);E.wc=d.wc0+dy*k;E.dirty=true;S.hooks.onWL&&S.hooks.onWL(E)}
    else if(d.tool==="pan"){userView(E);E.view.px=d.px0+dx;E.view.py=d.py0+dy}
    else if(d.tool==="zoom"){zoomAt(d.sx,d.sy,Math.exp(-(sy-(d.last||d.sy))*.01));d.last=sy;return}
    else{d.x1=p[0];d.y1=p[1]}
    render();
  }
  function up(ev){
    const E=S.E,d=S.drag;if(!E||!d)return;S.drag=null;
    if(d.tool==="sel"){
      if(d.moved){const a=d.a;
        if(a.t==="rect"||a.t==="ell"){const r={x0:Math.min(a.r.x0,a.r.x1),y0:Math.min(a.r.y0,a.r.y1),x1:Math.max(a.r.x0,a.r.x1),y1:Math.max(a.r.y0,a.r.y1)};a.r=r;a.s=roiStats(E.img,a.t,r.x0,r.y0,r.x1,r.y1)}
        else if(a.t==="poly")polyUpdate(a,E);
        S.hooks.onAnn&&S.hooks.onAnn();S.hooks.onSel&&S.hooks.onSel(a)}
      render();return}
    const x0=Math.min(d.x0,d.x1),x1=Math.max(d.x0,d.x1),y0=Math.min(d.y0,d.y1),y1=Math.max(d.y0,d.y1),len=Math.hypot(d.x1-d.x0,d.y1-d.y0);
    const small=Math.min(S.M?Math.hypot(S.M.a,S.M.b):1,99)*len<4*S.dpr;
    if(d.tool==="qc"){S.hooks.qcCommit&&S.hooks.qcCommit({kind:d.kind,x0:d.x0,y0:d.y0,x1:d.x1,y1:d.y1,box:[x0,y0,x1,y1],click:small,q:d.qc})}
    else if(d.tool==="rect"||d.tool==="ell"){
      if(!small&&x1-x0>=2&&y1-y0>=2){snap(E);const r={x0,y0,x1,y1};E.ann.push({t:d.tool,r,s:roiStats(E.img,d.tool,x0,y0,x1,y1)});S.hooks.onAnn&&S.hooks.onAnn()}}
    else if(d.tool==="prof"){if(!small){snap(E);const a={t:"prof",p:[[d.x0,d.y0],[d.x1,d.y1]]};E.ann.push(a);E.sel=a;S.hooks.onAnn&&S.hooks.onAnn();S.hooks.onSel&&S.hooks.onSel(a)}}
    else if(d.tool==="len"){if(!small){snap(E);E.ann.push({t:"len",p:[[d.x0,d.y0],[d.x1,d.y1]]});S.hooks.onAnn&&S.hooks.onAnn()}}
    render();
  }
  function init(cv,hooks){
    S.cv=cv;S.ctx=cv.getContext("2d");S.hooks=hooks||{};
    cv.addEventListener("pointerdown",down);cv.addEventListener("pointermove",move);cv.addEventListener("pointerup",up);cv.addEventListener("pointercancel",()=>{S.drag=null;render()});
    cv.addEventListener("pointerleave",()=>{S.mouse=null;S.hooks.onPos&&S.hooks.onPos(null)});
    cv.addEventListener("contextmenu",e=>e.preventDefault());
    cv.addEventListener("wheel",e=>{if(!S.E)return;e.preventDefault();if(e.shiftKey&&S.hooks.onStack){S.hooks.onStack(e.deltaY>0?1:-1);return}const[x,y]=evPx(e);zoomAt(x,y,Math.exp(-e.deltaY*.0016))},{passive:false});
    cv.addEventListener("dblclick",()=>{
      if(S.tool==="poly"){if(S.polyPts.length>=2)S.polyPts.pop();finishPoly();return}
      if(S.E&&!["len","ang","rect","ell","qc","sel","prof","poly"].includes(S.tool)){fit()}});
    new ResizeObserver(resize).observe(cv.parentElement);resize();
  }
  function resize(){
    const p=S.cv.parentElement,r=p.getBoundingClientRect();if(r.width<2||r.height<2)return;
    S.dpr=window.devicePixelRatio||1;S.cw=Math.round(r.width*S.dpr);S.ch=Math.round(r.height*S.dpr);
    if(S.cv.width!==S.cw||S.cv.height!==S.ch){S.cv.width=S.cw;S.cv.height=S.ch}render();
  }
  function setEntry(E){S.polyPts=[];if(E){prep(E);if(!E.view)E.view={zoom:1,px:0,py:0,rot:0,fx:false,fy:false,fit:true}}S.E=E;S.angPts=[];S.drag=null;resize();render()}
  function fit(){const E=S.E;if(!E)return;E.view.fit=true;render()}
  function actual(){const E=S.E;if(!E)return;S.M=matrix(E,S.cw,S.ch);userView(E);E.view.zoom=S.dpr;E.view.px=0;E.view.py=0;render()}
  function zoomBy(f){zoomAt(S.cw/2,S.ch/2,f)}
  function rotate(dir){const E=S.E;if(!E)return;const v=E.view;v.rot=(v.rot+(dir>0?1:3))%4;render()}
  function flip(ax){const E=S.E;if(!E)return;const v=E.view;if(ax==="h")v.fx=!v.fx;else v.fy=!v.fy;render()}
  function setWL(c,w){const E=S.E;if(!E)return;E.wc=c;E.ww=Math.max(1e-6,w);E.dirty=true;render();S.hooks.onWL&&S.hooks.onWL(E)}
  function preset(kind){const E=S.E;if(!E)return;autoWL(E,kind);render();S.hooks.onWL&&S.hooks.onWL(E)}
  function setLut(n){const E=S.E;if(!E)return;E.lut=n;E.dirty=true;render()}
  function setInvert(b){const E=S.E;if(!E)return;E.inv=!!b;E.dirty=true;render()}
  function toClient(x,y){const E=S.E;if(!E)return null;const M=matrix(E,S.cw,S.ch),p=T(M,x,y),r=S.cv.getBoundingClientRect();return[r.left+p[0]*r.width/S.cv.width,r.top+p[1]*r.height/S.cv.height]}
  function thumb(E,tw){prep(E);shade(E);const c=document.createElement("canvas"),k=tw/E.img.w;c.width=tw;c.height=Math.max(1,Math.round(E.img.h*k));c.getContext("2d").drawImage(E.off,0,0,c.width,c.height);return c}
  function setTool(t){S.tool=t;S.angPts=[];S.polyPts=[];S.drag=null;S.cv&&(S.cv.style.cursor=({wl:"ns-resize",pan:"grab",zoom:"zoom-in",len:"crosshair",ang:"crosshair",rect:"crosshair",ell:"crosshair",pt:"crosshair",txt:"text",qc:"crosshair",sel:"default",prof:"crosshair",poly:"crosshair"})[t]||"default");render()}
  return{init,setEntry,render,resize,fit,actual,zoomBy,rotate,flip,setWL,preset,setLut,setInvert,setTool,thumb,toClient,exportCanvas,prep,shade,describe,roiBox,valueAt,profileData,snap,undo,redo,deleteSel,finishPoly,cancelDraw,LUTS,get E(){return S.E},get tool(){return S.tool},get zoom(){return S.E&&S.M?Math.hypot(S.M.a,S.M.b)/S.dpr:1}};
}

/* ===== ตัวควบคุมหลายช่องภาพ (1×1, 1×2, 2×1, 2×2) – ทำหน้าที่เป็น V เดิม โดยส่งต่อไปยังช่องที่ active ===== */
const V=(()=>{
  const vs=[],caps=[],LAY={"1":{n:1,c:"1fr",r:"1fr"},"1x2":{n:2,c:"1fr 1fr",r:"1fr"},"2x1":{n:2,c:"1fr",r:"1fr 1fr"},"2x2":{n:4,c:"1fr 1fr",r:"1fr 1fr"}};
  let act=0,tool="wl",lay="1",link=false,H={},panes=null,lastSig="";
  const cnt=()=>LAY[lay].n;
  function caption(i,E){
    const c=caps[i];if(!c)return;
    c.textContent=E?`${E.name}  ·  W ${+E.ww.toFixed(0)} C ${+E.wc.toFixed(0)}  ·  ซูม ${Math.round(vs[i].zoom*100)}%`:"ว่าง – คลิกภาพที่แถบซ้ายเพื่อแสดงในช่องนี้";
  }
  function sync(){
    if(!link||cnt()<2)return;const E=vs[act]&&vs[act].E;if(!E||!E.view)return;
    const v=E.view,sig=[E.wc,E.ww,v.zoom,v.px,v.py,v.rot,v.fx,v.fy,v.fit].join("|");if(sig===lastSig)return;lastSig=sig;
    for(let i=0;i<cnt();i++){if(i===act)continue;const o=vs[i]&&vs[i].E;if(!o||!o.view)continue;
      o.wc=E.wc;o.ww=E.ww;o.dirty=true;Object.assign(o.view,{fit:v.fit,zoom:v.zoom,px:v.px,py:v.py,rot:v.rot,fx:v.fx,fy:v.fy});vs[i].render()}
  }
  function wrap(i){return{
    getPS:E=>H.getPS?H.getPS(E):0,
    askText:(p,cb)=>H.askText&&H.askText(p,cb),
    onView:E=>{if(i===act){H.onView&&H.onView(E);sync()}caption(i,E)},
    onWL:E=>{if(i===act&&H.onWL)H.onWL(E)},
    onPos:(p,E)=>{if(i===act&&H.onPos)H.onPos(p,E)},
    onAnn:()=>{if(i===act&&H.onAnn)H.onAnn()},
    onSel:s=>{if(i===act&&H.onSel)H.onSel(s)},
    onStack:d=>H.onStack&&H.onStack(d),
    qcKind:()=>H.qcKind?H.qcKind():null,qcInfo:()=>H.qcInfo&&H.qcInfo(),qcCommit:d=>H.qcCommit&&H.qcCommit(d),
    drawQC:(ctx,h)=>{if(i===act&&H.drawQC)H.drawQC(ctx,h)}
  }}
  function ensure(i){
    if(vs[i])return;
    const pane=document.createElement("div");pane.className="vp";pane.dataset.p=i;
    const cv=document.createElement("canvas"),cap=document.createElement("div");cap.className="pcap";pane.append(cv,cap);panes.appendChild(pane);caps[i]=cap;
    vs[i]=createViewer(i);vs[i].init(cv,wrap(i));vs[i].setTool(tool);
    pane.addEventListener("pointerdown",()=>activate(i),true);
  }
  function mark(){[...panes.children].forEach((p,i)=>p.classList.toggle("on",+p.dataset.p===act))}
  function activate(i){if(i===act)return;act=i;lastSig="";mark();if(H.onActivate)H.onActivate(i)}
  function init(cv,hooks){
    H=hooks||{};panes=cv.parentElement.parentElement;const p0=cv.parentElement;caps[0]=p0.querySelector(".pcap");
    vs[0]=createViewer(0);vs[0].init(cv,wrap(0));p0.addEventListener("pointerdown",()=>activate(0),true);mark();
  }
  function setLayout(name){
    if(!LAY[name])name="1";lay=name;const L=LAY[name];
    panes.style.gridTemplateColumns=L.c;panes.style.gridTemplateRows=L.r;
    for(let i=0;i<4;i++){if(i<L.n)ensure(i);const el=panes.querySelector(`[data-p="${i}"]`);if(el)el.style.display=i<L.n?"":"none"}
    if(act>=L.n){act=0;if(H.onActivate)H.onActivate(0)}
    panes.parentElement.classList.toggle("multi",L.n>1);mark();lastSig="";
    vs.forEach(v=>{v.resize()});return L.n;
  }
  const NOP=new Proxy({},{get:()=>()=>undefined});let tmpV=null;
  const A=()=>vs[act]||NOP;
  return{
    init,setLayout,setLink:b=>{link=!!b;lastSig=""},get link(){return link},get layout(){return lay},get count(){return cnt()},get active(){return act},activate,
    setEntry:E=>A().setEntry(E),setPaneEntry:(i,E)=>{ensure(i);vs[i].setEntry(E)},paneEntry:i=>vs[i]?vs[i].E:null,
    render:()=>vs.forEach(v=>v.render()),resize:()=>vs.forEach(v=>v.resize()),
    fit:()=>A().fit(),actual:()=>A().actual(),zoomBy:f=>A().zoomBy(f),rotate:d=>A().rotate(d),flip:a=>A().flip(a),
    setWL:(c,w)=>A().setWL(c,w),preset:k=>A().preset(k),setLut:n=>A().setLut(n),setInvert:b=>A().setInvert(b),
    setTool:t=>{tool=t;vs.forEach(v=>v.setTool(t))},toClient:(x,y)=>A().toClient(x,y),
    snap:E=>A().snap(E),undo:()=>A().undo(),redo:()=>A().redo(),deleteSel:()=>A().deleteSel(),finishPoly:()=>A().finishPoly(),cancelDraw:()=>A().cancelDraw(),
    thumb:(E,w)=>vs[0].thumb(E,w),exportCanvas:(E,w,n)=>vs[0].exportCanvas(E,w,n),prep:E=>vs[0].prep(E),shade:E=>vs[0].shade(E),
    describe:(a,E,ps)=>vs[0].describe(a,E,ps),roiBox:(a,E)=>vs[0].roiBox(a,E),valueAt:(E,x,y)=>vs[0].valueAt(E,x,y),profileData:(E,a,ps)=>vs[0].profileData(E,a,ps),
    get LUTS(){return (vs[0]||tmpV||(tmpV=createViewer(-1))).LUTS},get tool(){return tool},get zoom(){return A().zoom},get E(){return A().E}
  };
})();
