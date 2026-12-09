'use strict';
/* ===== XR QC Workstation – ตรรกะแอพ (UI, QC, คำนวณ, รายงาน, เซสชัน) ===== */
const $=id=>document.getElementById(id),N=id=>parseFloat($(id).value);
const API=window.api||null;
let st_t=null,IMAGES=[],CUR=-1,UID=0,ROWS=[],ST={},NAME="",ATTS={},STAT={},lastMode=null,OVSIG="",PROF=null;
const R5=[0,1,2,3,4],STN=8;
const cur=()=>IMAGES[CUR]||null;
const PS=()=>+$("ps").value||0;

/* ---------- ส่วนช่วย UI ---------- */
function msg(t,ms){const e=$("toast");e.textContent=t;e.style.display="block";clearTimeout(msg.t);msg.t=setTimeout(()=>e.style.display="none",ms||3500)}
const ui={
  _show(title,html,yes,no){return new Promise(res=>{$("mT").textContent=title;$("mB").innerHTML=html;$("mYes").textContent=yes;$("mNo").style.display=no?"":"none";$("mNo").textContent=no||"";$("modal").classList.add("on");
    const done=v=>{$("modal").classList.remove("on");$("mYes").onclick=$("mNo").onclick=null;res(v)};$("mYes").onclick=()=>done(true);$("mNo").onclick=()=>done(false);$("mYes").focus()})},
  prompt(title,val){return new Promise(res=>{$("mT").textContent=title;$("mB").textContent="";const i=$("mIn");i.style.display="block";i.value=val||"";$("mYes").textContent="ตกลง";$("mNo").style.display="";$("mNo").textContent="ยกเลิก";$("modal").classList.add("on");setTimeout(()=>i.focus(),30);
    const done=v=>{$("modal").classList.remove("on");i.style.display="none";$("mYes").onclick=$("mNo").onclick=i.onkeydown=null;res(v)};
    $("mYes").onclick=()=>done(i.value.trim());$("mNo").onclick=()=>done(null);i.onkeydown=e=>{if(e.key==="Enter")done(i.value.trim());else if(e.key==="Escape")done(null)}})},
  alert(text,title){return ui._show(title||"แจ้งเตือน",String(text).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/\n/g,"<br>"),"ตกลง",null)},
  confirm(text,title){return ui._show(title||"ยืนยัน",String(text).replace(/&/g,"&amp;").replace(/</g,"&lt;"),"ตกลง","ยกเลิก")}
};
function busy(b){$("stage").classList.toggle("busy",!!b)}
const dl=(name,blob)=>{const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),4000)};
async function saveOut(name,data,filters){
  if(API){
    const payload=data instanceof Blob?new Uint8Array(await data.arrayBuffer()):data;
    const r=await API.saveFile({name,filters,data:payload});
    if(r&&r.ok){msg("บันทึกแล้ว: "+r.path,5000);return true}return false;
  }
  dl(name,data instanceof Blob?data:new Blob([data]));return true;
}
const FILT={json:[{name:"ไฟล์ JSON",extensions:["json"]}],csv:[{name:"ไฟล์ CSV",extensions:["csv"]}],png:[{name:"ภาพ PNG",extensions:["png"]}],pdf:[{name:"เอกสาร PDF",extensions:["pdf"]}]};
const u8ab=a=>a.buffer.slice(a.byteOffset,a.byteOffset+a.byteLength);
function viaInput(inp){return new Promise(res=>{inp.onchange=async()=>{const fs=[...inp.files];inp.value="";res(await Promise.all(fs.map(async f=>({name:f.name,buf:await f.arrayBuffer()}))))};inp.click()})}
async function pickFiles(kind){
  if(API){const r=await API.openFiles(kind);return(r||[]).map(f=>({name:f.name,buf:u8ab(f.data)}))}
  return viaInput(kind==="json"?$("jsonIn"):$("fileIn"));
}
const safe=s=>String(s||"QC").replace(/[^\w฀-๿-]+/g,"_");

/* ---------- รายการภาพ ---------- */
function makeEntry(im,name){im.id=++UID;return{id:im.id,name,img:im,lut:"gray",inv:im.photometric==="MONOCHROME1",ann:[],cnrs:{},dim:[],view:null,psUser:null}}
function addEntry(im,name){const E=makeEntry(im,name);restoreAnn(E);IMAGES.push(E);try{if(wlPref("open")){const r=aiWindow(im,"auto");E.wc=r.wc;E.ww=r.ww;E.wlInfo=r;E.wlAuto0=null}}catch(e){}return E}
/* ---------- AI ปรับภาพ (W/L อัตโนมัติ) ---------- */
function wlPref(k,v){const key="xrqc_wl_"+k;try{if(v===undefined){const x=localStorage.getItem(key);return x===null?true:x==="1"}localStorage.setItem(key,v?"1":"0")}catch(_){return v===undefined?true:v}}
function applyWL(E,mode){const r=aiWindow(E.img,mode);if(!E.wlPrev)E.wlPrev={wc:E.wc,ww:E.ww};E.wc=r.wc;E.ww=r.ww;E.wlInfo=r;E.dirty=true;return r}
function wlShow(r){const t=r?`AI: ${({overview:"ภาพรวม",detail:"เน้นรายละเอียด",artifact:"เน้นความผิดปกติ"})[r.mode]} · ${r.why}`:"";$("wbWhy").textContent=t;$("wbWhy").title=t;$("wlWhy").innerHTML=r?`<b>${({overview:"ภาพรวม",detail:"เน้นรายละเอียด",artifact:"เน้นความผิดปกติ"})[r.mode]}</b> · ${r.kindTh}<br>${r.why}<br>W ${+r.ww.toFixed(1)} · C ${+r.wc.toFixed(1)} <small>(ปรับเองต่อได้)</small>`:"ปรับเองได้เสมอ: ลากเมาส์ในโหมด W/L, พิมพ์ค่าด้านล่าง หรือคลิกฮิสโตแกรม"}
function aiWL(mode){const E=cur();if(!E){msg("เปิดภาพก่อน");return}
  if(!E.wlPrev)E.wlPrev={wc:E.wc,ww:E.ww};const r=aiWindow(E.img,mode||"auto");V.setWL(r.wc,r.ww);E.wlInfo=r;wlShow(r)}
/* ---------- กู้การวัดอัตโนมัติ (เก็บตามชื่อไฟล์+ขนาดภาพ) ---------- */
const annKey=E=>E.name+"|"+E.img.w+"x"+E.img.h;
let annT=null;
function schedAnn(){clearTimeout(annT);annT=setTimeout(saveAnn,700)}
function saveAnn(){
  try{
    const m=JSON.parse(localStorage.getItem("xrqc_ann")||"{}");
    IMAGES.forEach(E=>{const k=annKey(E);
      if(E.ann.length||E.dim.length||E.cnrs.obj||E.cnrs.bg){
        const box=r=>r?[r.x0,r.y0,r.x1,r.y1]:null;
        m[k]={t:Date.now(),ann:E.ann.map(a=>{const o={t:a.t};if(a.p)o.p=a.p;if(a.r)o.r=a.r;if(a.text!=null)o.text=a.text;return o}),dim:E.dim,obj:box(E.cnrs.obj),bg:box(E.cnrs.bg)}}
      else delete m[k]});
    const ks=Object.keys(m).sort((x,y)=>m[y].t-m[x].t);ks.slice(150).forEach(k=>delete m[k]);
    localStorage.setItem("xrqc_ann",JSON.stringify(m));
  }catch(_){}
}
function restoreAnn(E){
  try{
    const o=(JSON.parse(localStorage.getItem("xrqc_ann")||"{}"))[annKey(E)];if(!o)return;const im=E.img;
    E.ann=(o.ann||[]).map(a=>{
      if(a.t==="rect"||a.t==="ell")return{...a,s:roiStats(im,a.t,a.r.x0,a.r.y0,a.r.x1,a.r.y1)};
      if(a.t==="poly"){const s=roiPoly(im,a.p);return{...a,s,r:{x0:s.x0,y0:s.y0,x1:s.x1,y1:s.y1}}}
      return a}).filter(a=>a.t!=="poly"||a.s.cnt>0);
    E.dim=o.dim||[];
    if(o.obj)E.cnrs.obj=roiRect(im,"Object",...o.obj);if(o.bg)E.cnrs.bg=roiRect(im,"Background",...o.bg);
    if(E.ann.length)setTimeout(()=>msg("กู้การวัดเดิมของภาพ "+E.name+" แล้ว ("+E.ann.length+" รายการ)",3500),300);
  }catch(_){}
}
function renderThumbs(){
  const box=$("thumbList");
  box.innerHTML=IMAGES.map((E,i)=>`<div class="thumb${i===CUR?" on":""}" data-i="${i}" title="${E.name.replace(/"/g,"&quot;")}"><button class="x" data-del="${i}" title="ปิดภาพนี้">×</button>${E.ai?`<i class="aid ${E.ai.verdict}" title="AI: ${E.ai.verdict==="fail"?"พบความผิดปกติ":E.ai.verdict==="warn"?"ควรตรวจสอบ":"ไม่พบความผิดปกติ"}"></i>`:""}<canvas width="10" height="10"></canvas><span>${E.name.replace(/</g,"&lt;")}</span><em>${E.img.w}×${E.img.h}</em></div>`).join("")||`<div class="empty-t">ยังไม่มีภาพ</div>`;
  box.querySelectorAll(".thumb").forEach((el,i)=>{const E=IMAGES[i],c=V.thumb(E,96),t=el.querySelector("canvas");t.width=c.width;t.height=c.height;t.getContext("2d").drawImage(c,0,0)});
  $("stage").classList.toggle("empty",!IMAGES.length);
}
function showEntry(i){CUR=i;V.setEntry(cur());refresh();wlShow(cur()&&cur().wlInfo)}
function refresh(){
  if($("sp-ai")&&$("sp-ai").classList.contains("on"))setTimeout(aiRender,0);
  const E=cur();
  if(E){$("ps").value=E.psUser!=null?E.psUser:(E.img.ps||"");NAME=E.name.replace(/\.[^.]+$/,"")}
  OVSIG="";renderThumbs();renderTags();renderAnn();syncWL();run();
}
function closeEntry(i){
  const E=IMAGES[i];IMAGES.splice(i,1);
  for(let p=0;p<V.count;p++)if(p!==V.active&&V.paneEntry(p)===E)V.setPaneEntry(p,null);
  const ae=V.paneEntry(V.active);CUR=ae&&IMAGES.includes(ae)?IMAGES.indexOf(ae):(IMAGES.length?Math.min(i,IMAGES.length-1):-1);showEntry(CUR)}
function nextSlot(){for(let i=0;i<STN;i++)if(!$("stP"+i).value)return i;return -1}
function sideFor(im,ps){return Math.max(4,Math.min(ps>0?Math.round(20/ps):Math.round(Math.min(im.w,im.h)*.06),Math.floor(Math.min(im.w,im.h)/3)))}
async function load(items){
  if(!items||!items.length)return;busy(true);await new Promise(r=>setTimeout(r,20));
  const errs=[],added=[];
  try{
    for(const it of items){try{
      if(it.buf&&it.buf.byteLength>600*1048576)throw new Error("ไฟล์ใหญ่เกิน 600 MB – อาจทำให้เครื่องค้าง");
      if(IMAGES.length>=80)throw new Error("เปิดภาพครบ 80 ภาพแล้ว – ปิดภาพที่ไม่ใช้ก่อน");
      added.push(addEntry(await readImg(it),it.name))}catch(e){errs.push(it.name+": "+e.message)}}
    if(errs.length)await ui.alert(errs.join("\n"),"เปิดบางไฟล์ไม่ได้");
    if(!added.length){renderThumbs();return}
    if($("mode").value==="stp"&&added.length>1){
      let n=0;
      for(const E of added){const slot=nextSlot();if(slot<0){msg("ตาราง STP เต็ม "+STN+" แถว");break}
        const im=E.img,ps=im.ps||+$("ps").value||0,s=sideFor(im,ps),r=roiAt(im,"Center",.5,.5,s,s);
        $("stP"+slot).value=r.m.toFixed(3);$("stN"+slot).textContent=E.name;n++;if(im.ps)$("ps").value=im.ps}
      showEntry(IMAGES.indexOf(added[added.length-1]));calc();tab(3);msg(`ใส่ค่า PV จาก ${n} ภาพแล้ว – กรอก DAK ของแต่ละภาพในตาราง STP`);
    }else if(V.count>1&&added.length>1){
      for(let k=1;k<Math.min(V.count,added.length);k++)V.setPaneEntry(k,added[k]);
      V.activate(0);showEntry(IMAGES.indexOf(added[0]));
    }else showEntry(IMAGES.indexOf(added[0]));
    if(added.length>1&&$("mode").value!=="stp")msg(`เปิด ${added.length} ภาพ – คลิกที่แถบซ้ายเพื่อสลับภาพ`);
  }finally{busy(false)}
}

/* ---------- เครื่องมือบนแถบ ---------- */
const TOOLTXT={wl:"ลากเมาส์: ปรับความสว่าง/คอนทราสต์ (W/L)",pan:"ลากเพื่อเลื่อนภาพ",zoom:"ลากขึ้น/ลงเพื่อซูม",len:"ลากเพื่อวัดระยะ",ang:"คลิก 3 จุดเพื่อวัดมุม (จุดกลางคือยอดมุม)",rect:"ลากเพื่อวาด ROI สี่เหลี่ยม",ell:"ลากเพื่อวาด ROI วงรี",pt:"คลิกเพื่ออ่านค่าพิกเซล",txt:"คลิกบนภาพเพื่อพิมพ์ข้อความ (เช่น ค่า DAK ของภาพนั้น)",qc:"เครื่องมือ QC: ใช้กับโหมด CNR (ลากกรอบ) และ Dimensions (ลากเส้น)"};
function setTool(t){V.setTool(t);document.querySelectorAll("[data-tool]").forEach(b=>b.classList.toggle("on",b.dataset.tool===t));$("toolHint").textContent=TOOLTXT[t]||""}
const KEYS={v:"sel",g:"poly",f:"prof",x:"txt",w:"wl",p:"pan",z:"zoom",l:"len",a:"ang",r:"rect",e:"ell",t:"pt",q:"qc"};
document.addEventListener("keydown",e=>{
  const tg=e.target.tagName;if(tg==="INPUT"||tg==="TEXTAREA"||tg==="SELECT")return;
  if($("tabMeasure").classList.contains("on")===false)return;
  const k=e.key.toLowerCase();
  if((e.ctrlKey||e.metaKey)&&!e.altKey){if(k==="z"){e.preventDefault();e.shiftKey?V.redo():V.undo()}else if(k==="y"){e.preventDefault();V.redo()}return}
  if(e.ctrlKey||e.metaKey||e.altKey)return;
  if(KEYS[k])setTool(KEYS[k]);
  else if(k==="y")aiWL("auto");else if(k==="i")toggleInvert();else if(k==="0")V.fit();else if(k==="1")V.actual();
  else if(k==="+"||k==="=")V.zoomBy(1.25);else if(k==="-")V.zoomBy(.8);
  else if(k==="pagedown"||k==="arrowright"||k==="arrowdown"&&e.shiftKey){if(CUR<IMAGES.length-1)showEntry(CUR+1)}
  else if(k==="pageup"||k==="arrowleft"||k==="arrowup"&&e.shiftKey){if(CUR>0)showEntry(CUR-1)}
  else if(k==="delete"||k==="backspace"){const E=cur();if(E&&!V.deleteSel()&&E.ann.length){V.snap(E);E.ann.pop();renderAnn();V.render()}}
  else if(k==="enter"){V.finishPoly()}
  else if(k==="escape"){V.cancelDraw()}
});
function toggleInvert(){const E=cur();if(!E)return;V.setInvert(!E.inv);syncWL()}
document.querySelectorAll("[data-tool]").forEach(b=>b.onclick=()=>setTool(b.dataset.tool));
const ACT={aiwl:()=>aiWL("auto"),invert:toggleInvert,rotl:()=>V.rotate(-1),rotr:()=>V.rotate(1),fliph:()=>V.flip("h"),flipv:()=>V.flip("v"),fit:()=>V.fit(),actual:()=>V.actual(),zin:()=>V.zoomBy(1.25),zout:()=>V.zoomBy(.8),
  open:()=>openImages(),clear:()=>{const E=cur();if(E&&E.ann.length){V.snap(E);E.ann=[];E.sel=null;renderAnn();V.render()}},
  undo:()=>V.undo(),redo:()=>V.redo(),
  link:()=>{V.setLink(!V.link);$("bLink").classList.toggle("on",V.link);msg(V.link?"เชื่อมช่องภาพ: ซูม/เลื่อน/W-L ตามกัน":"ยกเลิกการเชื่อมช่อง")},
  ovl:()=>{const on=$("ovTL").classList.toggle("hide");["ovTR","ovBL","ovBR"].forEach(i=>$(i).classList.toggle("hide",on));$("bOvl").classList.toggle("on",!on)}};
document.querySelectorAll("[data-act]").forEach(b=>b.onclick=()=>ACT[b.dataset.act]());
document.querySelectorAll("[data-lay]").forEach(b=>b.onclick=()=>{
  const n=V.setLayout(b.dataset.lay);document.querySelectorAll("[data-lay]").forEach(x=>x.classList.toggle("on",x===b));
  if(n>1){ // เติมช่องว่างด้วยภาพถัดไปในรายการ
    for(let p=0;p<n;p++){if(!V.paneEntry(p)){const used=new Set();for(let q=0;q<n;q++)if(V.paneEntry(q))used.add(V.paneEntry(q));const nx=IMAGES.find(E=>!used.has(E));if(nx)V.setPaneEntry(p,nx)}}
  }
  OVSIG="";refresh();V.render()});
async function openImages(){const f=await pickFiles("image");if(f.length)load(f)}
$("btnOpen").onclick=$("btnOpen2").onclick=$("drop").onclick=openImages;
$("thumbList").addEventListener("click",e=>{const d=e.target.closest("[data-del]");if(d){e.stopPropagation();closeEntry(+d.dataset.del);return}const t=e.target.closest(".thumb");if(t)showEntry(+t.dataset.i)});

/* ---------- แผงด้านขวา (แท็บ) ---------- */
document.querySelectorAll("[data-stab]").forEach(b=>b.onclick=()=>{document.querySelectorAll("[data-stab]").forEach(x=>x.classList.toggle("on",x===b));document.querySelectorAll(".spane").forEach(p=>p.classList.toggle("on",p.id==="sp-"+b.dataset.stab));if(b.dataset.stab==="wl")requestAnimationFrame(drawHist);if(b.dataset.stab==="ann")requestAnimationFrame(drawProf);if(b.dataset.stab==="ai")aiRender()});
function syncWL(){
  const E=cur();
  $("wcI").value=E?+E.wc.toFixed(2):"";$("wwI").value=E?+E.ww.toFixed(2):"";
  $("lutSel").value=E?E.lut:"gray";$("invChk").checked=E?!!E.inv:false;drawHist();syncWB(E);
}
/* แถบ WW/WL ที่เห็นตลอดเหนือภาพ */
function syncWB(E){
  const ids=["wbAI","wbMode","wbWWr","wbWW","wbWLr","wbWL","wbUndo"];ids.forEach(i=>$(i).disabled=!E);
  if(!E){$("wbWW").value=$("wbWL").value="";return}
  const rng=(E.max-E.min)||1,a=wbSelf;
  $("wbWWr").min=0;$("wbWWr").max=rng*1.2;$("wbWLr").min=E.min-rng*.1;$("wbWLr").max=E.max+rng*.1;
  if(a!==$("wbWWr"))$("wbWWr").value=E.ww;if(a!==$("wbWLr"))$("wbWLr").value=E.wc;
  if(a!==$("wbWW"))$("wbWW").value=+E.ww.toFixed(1);if(a!==$("wbWL"))$("wbWL").value=+E.wc.toFixed(1);
}
let wbSelf=null;
function wbSet(c,w,el){const E=cur();if(!E)return;if(!isNaN(c)&&w>0){wbSelf=el||null;V.setWL(c,w);wbSelf=null}}
$("wbWWr").oninput=()=>wbSet(parseFloat($("wbWLr").value),Math.max(.01,parseFloat($("wbWWr").value)),$("wbWWr"));
$("wbWLr").oninput=()=>wbSet(parseFloat($("wbWLr").value),parseFloat($("wbWWr").value),$("wbWLr"));
$("wbWW").oninput=()=>wbSet(parseFloat($("wbWL").value),parseFloat($("wbWW").value),$("wbWW"));
$("wbWL").oninput=()=>wbSet(parseFloat($("wbWL").value),parseFloat($("wbWW").value),$("wbWL"));
$("wbAI").onclick=()=>aiWL($("wbMode").value);
$("wbMode").onchange=()=>aiWL($("wbMode").value);
$("wbUndo").onclick=()=>$("wlUndo").click();
function drawHist(){
  const c=$("hist"),r=c.getBoundingClientRect(),dpr=window.devicePixelRatio||1,w=Math.max(10,Math.round(r.width*dpr)),h=Math.max(10,Math.round(r.height*dpr));
  if(c.width!==w||c.height!==h){c.width=w;c.height=h}
  const x=c.getContext("2d"),E=cur();x.clearRect(0,0,w,h);
  const g=x.createLinearGradient(0,0,0,h);g.addColorStop(0,"#0b3b5e");g.addColorStop(1,"#06243b");x.fillStyle=g;x.fillRect(0,0,w,h);
  if(!E||!E.hist)return;
  const NBp=Math.min(160,Math.floor(w/3)),H=E.hist,per=H.length/NBp,bins=[];let mx=1;
  for(let i=0;i<NBp;i++){let s=0;for(let j=Math.floor(i*per);j<Math.floor((i+1)*per);j++)s+=H[j];bins.push(s);if(s>mx)mx=s}
  const bw=w/NBp,rng=E.max-E.min||1,lo=(E.wc-E.ww/2-E.min)/rng*w,hi=(E.wc+E.ww/2-E.min)/rng*w;
  x.fillStyle="rgba(40,230,200,.20)";x.fillRect(Math.max(0,lo),0,Math.max(2,Math.min(w,hi)-Math.max(0,lo)),h);
  bins.forEach((s,i)=>{const bh=Math.log1p(s)/Math.log1p(mx)*(h-8),bx=i*bw,inWin=bx+bw>lo&&bx<hi;x.fillStyle=inWin?"#3ee6c4":"#4a8fc2";x.fillRect(bx,h-bh,Math.max(1,bw-1),bh)});
  x.strokeStyle="#ffd23f";x.lineWidth=Math.max(1,dpr);[lo,hi].forEach(p=>{x.beginPath();x.moveTo(p,0);x.lineTo(p,h);x.stroke()});
  x.fillStyle="#bfe3f5";x.font=`${10*dpr}px Consolas,monospace`;x.fillText(E.min.toFixed(0),4,10*dpr+2);const t=E.max.toFixed(0);x.fillText(t,w-x.measureText(t).width-4,10*dpr+2);
}
function setWLFromInputs(){const c=parseFloat($("wcI").value),w=parseFloat($("wwI").value);if(!isNaN(c)&&w>0)V.setWL(c,w)}
$("wcI").oninput=$("wwI").oninput=setWLFromInputs;
document.querySelectorAll("[data-wl]").forEach(b=>b.onclick=()=>V.preset(b.dataset.wl));
$("wlAuto").onclick=()=>aiWL("auto");
document.querySelectorAll("[data-aiwl]").forEach(b=>b.onclick=()=>aiWL(b.dataset.aiwl));
$("wlAll").onclick=()=>{if(!IMAGES.length){msg("เปิดภาพก่อน");return}IMAGES.forEach(E=>applyWL(E,"auto"));V.setEntry(cur());refresh();syncWL();wlShow(cur()&&cur().wlInfo);renderThumbs();msg("AI ปรับภาพให้แล้ว "+IMAGES.length+" ภาพ",3000)};
$("wlUndo").onclick=()=>{const E=cur();if(!E||!E.wlPrev){msg("ยังไม่มีค่าก่อนปรับ");return}V.setWL(E.wlPrev.wc,E.wlPrev.ww);E.wlPrev=null;E.wlInfo=null;wlShow(null)};
$("wlOpenChk").checked=wlPref("open");$("wlOpenChk").onchange=()=>wlPref("open",$("wlOpenChk").checked);
$("wlAiChk").checked=wlPref("ai");$("wlAiChk").onchange=()=>wlPref("ai",$("wlAiChk").checked);
$("lutSel").innerHTML=Object.entries(V.LUTS).map(([k,v])=>`<option value="${k}">${v[0]}</option>`).join("");
$("lutSel").onchange=()=>V.setLut($("lutSel").value);
$("invChk").onchange=()=>{V.setInvert($("invChk").checked)};
$("anonChk").onchange=()=>{OVSIG="";updateOverlay(cur())};
(()=>{const c=$("hist");let on=false;const set=e=>{const E=cur();if(!E)return;const r=c.getBoundingClientRect();V.setWL(E.min+Math.max(0,Math.min(1,(e.clientX-r.left)/r.width))*(E.max-E.min),E.ww)};
  c.onpointerdown=e=>{on=true;c.setPointerCapture(e.pointerId);set(e)};c.onpointermove=e=>{if(on)set(e)};c.onpointerup=()=>on=false})();

function fmtDate(s){s=String(s||"");return/^\d{8}$/.test(s)?`${s.slice(6,8)}/${s.slice(4,6)}/${s.slice(0,4)}`:s}
function fmtTime(s){s=String(s||"");return/^\d{4}/.test(s)?`${s.slice(0,2)}:${s.slice(2,4)}`:s}
function updateOverlay(E){
  const z=E?Math.round(V.zoom*100):0,sig=E?[E.id,E.wc.toFixed(1),E.ww.toFixed(1),z,E.lut,E.inv,$("anonChk").checked,E.view.rot,E.view.fx,E.view.fy].join("|"):"";
  if(sig===OVSIG)return;OVSIG=sig;
  if(!E){["ovTL","ovTR","ovBL","ovBRs","ovCur"].forEach(i=>$(i).innerHTML="");$("stView").textContent="";$("scaleBar").style.display="none";return}
  const im=E.img,m=im.meta||{},esc=s=>String(s==null?"":s).replace(/</g,"&lt;"),anon=$("anonChk").checked;
  const L=[];
  if(im.dicom){
    if(!anon){L.push(`<b>${esc(m["0010,0010"]||"—")}</b>`,`${esc(m["0010,0020"]||"—")}`,esc(m["0008,1030"]||m["0008,103E"]||m["0008,0080"]||""),esc([m["0010,0040"],m["0010,1010"]].filter(Boolean).join(" / ")))}
    else L.push("<i>ซ่อนข้อมูลผู้ป่วย</i>");
  }else L.push(`<b>${esc(E.name)}</b>`);
  $("ovTL").innerHTML=L.filter(Boolean).map(t=>`<div>${t}</div>`).join("");
  $("ovTR").innerHTML=im.dicom?[esc(m["0008,0080"]||""),esc(fmtDate(m["0008,0020"])+" "+fmtTime(m["0008,0030"])),esc([m["0008,0060"],m["0018,0015"],m["0018,5101"]].filter(Boolean).join(" · ")),esc([m["0008,0070"],m["0008,1090"]].filter(Boolean).join(" ")),m["0020,0013"]?esc("#"+m["0020,0013"]):""].filter(s=>s.trim()).map(t=>`<div>${t}</div>`).join(""):"";
  $("ovBL").innerHTML=`<div>W <b>${+E.ww.toFixed(1)}</b>  C <b>${+E.wc.toFixed(1)}</b></div><div>ซูม <b>${z}%</b>${E.view.rot?" · หมุน "+E.view.rot*90+"°":""}${E.view.fx?" · กลับซ้าย-ขวา":""}${E.view.fy?" · กลับบน-ล่าง":""}</div>`;
  const ps=im.ps||+E.psUser||0,exp=[m["0018,0060"]!=null&&m["0018,0060"]!==""?"kVp "+m["0018,0060"]:"",m["0018,1152"]?"mAs "+m["0018,1152"]:"",im.ei!=null?"EI "+im.ei:""].filter(Boolean).join("  ");
  $("ovBRs").innerHTML=`<div>${im.w}×${im.h} px${im.bits?" · "+im.bits+"-bit":""}</div>`+(ps>0?`<div>${ps} mm/px</div>`:"")+(exp?`<div>${exp}</div>`:"");
  {const sb=$("scaleBar");if(ps>0&&V.zoom>0){const px=len=>len/ps*V.zoom,L=[1,2,5,10,20,50,100,200,500].find(l=>px(l)>=70)||500;sb.style.display="flex";sb.firstChild.style.width=px(L)+"px";sb.lastChild.textContent=L>=10?(L/10)+" cm":L+" mm"}else $("scaleBar").style.display="none"}
  $("stView").textContent=`ซูม ${z}%  ·  W ${+E.ww.toFixed(1)}  C ${+E.wc.toFixed(1)}`;
}
function renderTags(){
  const E=cur(),q=$("tagQ").value.trim().toLowerCase(),t=$("tagT");
  if(!E||!E.img.dicom){t.innerHTML=`<tr><td class="empty-t" colspan="4">${E?"ไฟล์นี้ไม่ใช่ DICOM (ไม่มีแท็ก)":"ยังไม่ได้เปิดภาพ"}</td></tr>`;return}
  const esc=s=>String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;");
  t.innerHTML=E.img.tags.filter(g=>!q||(g.tag+" "+g.name+" "+g.val).toLowerCase().includes(q)).map(g=>`<tr class="${g.vr==="SQ"?"sq":""}"><td class="mono" style="padding-left:${6+g.d*12}px">${g.tag}</td><td>${g.vr}</td><td>${esc(g.name)}</td><td class="val">${esc(g.val)}</td></tr>`).join("");
}
$("tagQ").oninput=renderTags;
const ANN_NAME={txt:"ข้อความ",len:"ระยะ",ang:"มุม",rect:"ROI สี่เหลี่ยม",ell:"ROI วงรี",pt:"จุด",poly:"ROI หลายเหลี่ยม",prof:"โปรไฟล์"};
function renderAnn(){
  const E=cur(),box=$("annList");
  if(!E||!E.ann.length){box.innerHTML=`<div class="empty-t">ยังไม่มีการวัด · เลือกเครื่องมือระยะ/มุม/ROI บนแถบเครื่องมือแล้วลากบนภาพ</div>`;return}
  box.innerHTML=E.ann.map((a,i)=>`<div class="annrow ${a.t}${a===E.sel?" sel":""}" data-ar="${i}"><b>${ANN_NAME[a.t]}</b><span>${V.describe(a,E,PS()).join("<br>")}</span><button data-ad="${i}" title="ลบ">×</button></div>`).join("");
}
$("annList").addEventListener("click",e=>{const b=e.target.closest("[data-ad]");const E=cur();if(!E)return;
  if(b){V.snap(E);const a=E.ann.splice(+b.dataset.ad,1)[0];if(E.sel===a)E.sel=null;renderAnn();V.render();drawProf();return}
  const r=e.target.closest("[data-ar]");if(r){E.sel=E.ann[+r.dataset.ar];renderAnn();V.render();drawProf()}});
function drawProf(){
  const E=cur(),a=E&&E.sel&&E.sel.t==="prof"?E.sel:null,box=$("profBox");box.style.display=a?"block":"none";if(!a)return;
  const c=$("profCv"),r=c.getBoundingClientRect(),dpr=window.devicePixelRatio||1,w=Math.max(50,Math.round(r.width*dpr)),h=Math.max(50,Math.round(r.height*dpr));c.width=w;c.height=h;
  const x=c.getContext("2d"),pd=V.profileData(E,a,PS());PROF=pd;
  const mn=pd.min,mx=pd.max,rg=mx-mn||1,L=36*dpr,B=16*dpr,T=8*dpr;
  x.strokeStyle="rgba(255,255,255,.15)";x.fillStyle="#bfe3f5";x.font=`${10*dpr}px Consolas,monospace`;
  for(let i=0;i<=3;i++){const yy=T+(h-T-B)*i/3;x.beginPath();x.moveTo(L,yy);x.lineTo(w,yy);x.stroke();x.fillText((mx-rg*i/3).toFixed(0),2,yy+4*dpr)}
  x.fillText("0",L,h-3*dpr);const t=pd.len.toFixed(1)+" "+pd.unit;x.fillText(t,w-x.measureText(t).width-2,h-3*dpr);
  x.strokeStyle="#22d3ee";x.lineWidth=1.6*dpr;x.beginPath();
  pd.v.forEach((v,i)=>{const X=L+(w-L)*i/(pd.v.length-1),Y=T+(h-T-B)*(1-(v-mn)/rg);i?x.lineTo(X,Y):x.moveTo(X,Y)});x.stroke();
  $("profInfo").textContent=`L ${pd.len.toFixed(2)} ${pd.unit} · Min ${pd.min.toFixed(1)} · Max ${pd.max.toFixed(1)} · Mean ${pd.mean.toFixed(1)}`;
}
$("profCsv").onclick=()=>{if(!PROF)return;saveOut((NAME||"qc")+"_profile.csv",new Blob(["﻿ระยะ ("+PROF.unit+"),PV\n"+PROF.d.map((d,i)=>d.toFixed(3)+","+PROF.v[i].toFixed(2)).join("\n")],{type:"text/csv"}),FILT.csv)};
$("annClear").onclick=ACT.clear;

/* ---------- โหมดวัดจากภาพ (QC) ---------- */
const MV={unif:["5","6"],dark:["1.1","1.2"],stp:["4"],cnr:["7"],dim:["10"]};
const HINT={unif:"วัด ROI 2×2 cm 5 ตำแหน่ง (กลาง + 4 มุม) อัตโนมัติ",dark:"วัด ROI 80% ของพื้นที่ภาพ (ภาพ dark ไม่ฉายรังสี)",
 stp:"วัด ROI 2×2 cm กลางภาพ · เลือกหลายไฟล์พร้อมกัน (ภาพที่ DAK ต่างกัน) เพื่อเติมตาราง STP อัตโนมัติ แล้วกรอก DAK",
 cnr:"ใช้เครื่องมือ QC (Q) ลากกรอบบนภาพ: เลือกชนิดกรอบด้านล่างก่อน (วัตถุ → พื้นหลัง) ระบบคำนวณ CNR ให้เมื่อครบสองกรอบ",
 dim:"ใช้เครื่องมือ QC (Q) ลากเส้นระหว่างปลายสองด้านของวัตถุที่รู้ขนาดจริง (หรือคลิก 2 จุด) แล้วใส่ระยะจริง · ต้องมีขนาดพิกเซล"};
function uiMode(){
  const m=$("mode").value;$("cnrBox").style.display=m==="cnr"?"block":"none";$("dimBox").style.display=m==="dim"?"block":"none";
  $("addstp").style.display=m==="stp"?"inline-flex":"none";$("hint").textContent=HINT[m];
  if(lastMode!==m){lastMode=m;buildV($("mv_v"),MV[m]);
    if(m==="cnr"||m==="dim")setTool("qc");else if(V.tool==="qc")setTool("wl")}
}
function run(){schedAnn();
  uiMode();const E=cur();
  if(!E){ROWS=[];ST={mode:$("mode").value};$("info").innerHTML="<small>ยังไม่ได้เลือกภาพ</small>";$("tb").innerHTML="";$("res").innerHTML="";mv();V.render();return}
  const IMG=E.img,CNRS=E.cnrs,mode=$("mode").value,{w,h}=IMG,ps=PS(),side=sideFor(IMG,ps);
  ST={mode,ps};let snr=null,txt="";
  if(mode==="dark")ROWS=[roiAt(IMG,"Dark ROI 80%",.5,.5,Math.round(w*Math.sqrt(.8)),Math.round(h*Math.sqrt(.8)))];
  else if(mode==="stp")ROWS=[roiAt(IMG,"Center",.5,.5,side,side)];
  else if(mode==="cnr"){ROWS=[];if(CNRS.obj)ROWS.push(CNRS.obj);if(CNRS.bg)ROWS.push(CNRS.bg)}
  else if(mode==="dim")ROWS=[];
  else ROWS=CEN.map(c=>roiAt(IMG,c[0],c[1],c[2],side,side));
  $("info").innerHTML=`<small>${w}×${h}px`+(IMG.ei!=null?` · EI ใน DICOM = <b>${IMG.ei}</b>`:"")+(mode==="dark"?" · ROI 80% ของพื้นที่ภาพ":ps>0?" · ขนาดพิกเซล "+ps+" mm":' · <b class="bad">ไม่ทราบขนาดพิกเซล กรุณากรอก</b>')+"</small>";
  if(mode==="unif"){
    const u=unifCalc(ROWS.map(r=>r.m));snr=snrCalc(ROWS.map(r=>r.m),ROWS.map(r=>r.sd));ST.u=u;ST.snr=snr;
    const mx=Math.max(...ROWS.map(r=>r.m)),mn=Math.min(...ROWS.map(r=>r.m));
    txt=`U<sub>avg</sub> = ${u.avg.toFixed(2)}<br>U<sub>error</sub> = (${mx.toFixed(2)} − ${mn.toFixed(2)}) / ${u.avg.toFixed(2)} × 100 = <b>${u.err.toFixed(2)} %</b><br>SNR<sub>avg</sub> = ${snr.avg.toFixed(2)} · U<sub>SNR</sub> = <b>${snr.u.toFixed(2)} %</b>`;
    setRep("5",u.err.toFixed(1));setRep("6",snr.u.toFixed(1));
  }else if(mode==="dark"){
    txt=`Mean PV = <b>${ROWS[0].m.toFixed(2)}</b> · PVSD = <b>${ROWS[0].sd.toFixed(2)}</b>`;
    setRep("1.1",ROWS[0].m.toFixed(1));setRep("1.2",ROWS[0].sd.toFixed(1));
  }else if(mode==="cnr"){
    if(CNRS.obj&&CNRS.bg){const c=(CNRS.obj.m-CNRS.bg.m)/CNRS.bg.sd;
      $("cn1").value=CNRS.obj.m.toFixed(3);$("cn2").value=CNRS.bg.m.toFixed(3);$("cn3").value=CNRS.bg.sd.toFixed(3);
      txt=`CNR = (${CNRS.obj.m.toFixed(2)} − ${CNRS.bg.m.toFixed(2)}) / ${CNRS.bg.sd.toFixed(2)} = <b>${c.toFixed(3)}</b>`;
    }else txt="ลากกรอบ "+(CNRS.obj?"พื้นหลัง (สีฟ้า)":"วัตถุ (สีแดง)")+" บนภาพ"}
  else if(mode==="dim")txt=dimText();
  else txt=`Mean PV = <b>${ROWS[0].m.toFixed(3)}</b>`;
  $("tb").innerHTML=ROWS.map((r,i)=>`<tr><td>${r.n}</td><td>${r.m.toFixed(2)}</td><td>${r.sd.toFixed(2)}</td><td>${r.md.toFixed(1)}</td><td>${r.min}</td><td>${r.max}</td><td>${snr?snr.s[i].toFixed(2):""}</td></tr>`).join("");
  $("res").innerHTML=txt;V.render();renderAnn();calc();
  if(mode==="unif")snap("unif","แนบ: Measured Uniformity (ROI 2×2 cm, 5 ตำแหน่ง)",ROWS.map(r=>`${r.n}: Mean PV = ${r.m.toFixed(2)}, PVSD = ${r.sd.toFixed(2)}`).join("<br>")+"<br>"+txt);
  if(mode==="cnr"&&CNRS.obj&&CNRS.bg)snap("cnr","แนบ: CNR (กรอบแดง = วัตถุ, กรอบฟ้า = พื้นหลัง)",txt);
  if(mode==="dim"&&E.dim.length===2)snap("dim","แนบ: Accuracy of measured dimensions",txt);
}
function dimText(){
  const E=cur(),DIM=E.dim;
  if(DIM.length<2)return DIM.length?"คลิกจุดที่ 2 (หรือลากเส้น)":"ลากเส้นบนภาพ หรือคลิกจุดที่ 1";
  const ps=PS(),px=Math.hypot(DIM[1][0]-DIM[0][0],DIM[1][1]-DIM[0][1]);
  if(!(ps>0))return `<span class="bad">ระยะ ${px.toFixed(1)} px – กรุณากรอกขนาดพิกเซล (mm) เพื่อแปลงเป็น mm</span>`;
  $("dm1").value=(px*ps).toFixed(2);
  return `ระยะจากภาพ = ${px.toFixed(1)} px × ${ps} = <b>${(px*ps).toFixed(2)} mm</b>`;
}
function snap(key,title,body){
  const E=cur();if(!E)return;const c=V.exportCanvas(E,360);
  ATTS[key]=`<table style="margin-top:14px"><tr><td style="width:40%"><img src="${c.toDataURL("image/png")}" style="max-width:100%"></td><td class="l"><b>${title}</b><br>${body}</td></tr></table>`;renderAtt();
}
function renderAtt(){$("attach").innerHTML=Object.values(ATTS).join("")}

/* hooks ของ viewer */
V.init($("cv"),{
  getPS:PS,
  askText:async(p,cb)=>{cb(await ui.prompt("พิมพ์ข้อความบนภาพ",""))},
  onView:updateOverlay,
  onStack:d=>{const n=CUR+d;if(n>=0&&n<IMAGES.length)showEntry(n)},
  onWL:()=>{syncWL();OVSIG=""},
  onAnn:()=>{renderAnn();drawProf();schedAnn()},
  onSel:()=>{renderAnn();drawProf()},
  onActivate:()=>{const E=V.paneEntry(V.active);if(E){CUR=IMAGES.indexOf(E);OVSIG="";refresh();updateOverlay(E)}},
  onPos:(p,E)=>{
    if(!p||!E){$("stPos").textContent="x: –  y: –";$("stVal").textContent="PV: –";$("ovCur").textContent="";return}
    const x=Math.floor(p[0]),y=Math.floor(p[1]),ps=E.img.ps||PS();
    $("stPos").textContent=`x: ${x}  y: ${y}`+(ps>0?`   (${(x*ps).toFixed(1)}, ${(y*ps).toFixed(1)} mm)`:"");
    $("stVal").textContent="PV: "+V.valueAt(E,x,y);
    $("ovCur").innerHTML=`X: ${x} px  Y: ${y} px<br>PV: ${V.valueAt(E,x,y)}`;
  },
  qcKind(){const m=$("mode").value;if(m==="cnr")return{shape:"rect",color:$("cnrT").value==="obj"?"#ff5252":"#40c4ff"};if(m==="dim")return{shape:"line",color:"#00e676"};return null},
  qcInfo(){msg("โหมดนี้วัดอัตโนมัติ – เลือกโหมด CNR หรือ Dimensions เพื่อใช้เครื่องมือ QC")},
  qcCommit(d){
    const E=cur(),m=$("mode").value;if(!E)return;
    if(m==="cnr"){if(d.click)return;const[x0,y0,x1,y1]=d.box;if(x1-x0<3||y1-y0<3)return;
      const t=$("cnrT").value;E.cnrs[t]=roiRect(E.img,t==="obj"?"Object":"Background",x0,y0,x1,y1);
      if(t==="obj"&&!E.cnrs.bg)$("cnrT").value="bg";run()}
    else if(m==="dim"){
      if(d.click){if(E.dim.length===1)E.dim.push([d.x1,d.y1]);else E.dim=[[d.x0,d.y0]]}else E.dim=[[d.x0,d.y0],[d.x1,d.y1]];run()}
  },
  drawQC(ctx,H){
    const E=cur();if(!E)return;const mode=$("mode").value,ps=PS(),fs=H.fs;
    ROWS.forEach(r=>{
      const col=mode==="cnr"?(r===E.cnrs.obj?"#ff5252":"#40c4ff"):"#ffd23f",pts=H.rectPts(r);H.poly(pts,col);
      const bw=r.x1-r.x0,bh=r.y1-r.y0,k=ps>0?ps:1,u=ps>0?" mm":" px";
      const L=[`Mean ${r.m.toFixed(2)}  SD ${r.sd.toFixed(2)}`,`Med ${r.md.toFixed(1)}  Min ${r.min}  Max ${r.max}`,`n=${r.cnt}  ${(bw*k).toFixed(1)}×${(bh*k).toFixed(1)}${u} = ${(bw*bh*k*k).toFixed(1)}${ps>0?" mm²":" px²"}`,`x ${r.x0}–${r.x1-1}  y ${r.y0}–${r.y1-1} px`];
      const xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]);H.bounds.up=Math.min(...ys);
      if(V.count===1)H.label(L,(Math.min(...xs)+Math.max(...xs))/2,Math.max(...ys)+fs*.4,col);
    });
    if(mode==="dim"&&E.dim.length){
      const pts=E.dim.map(q=>H.T(q[0],q[1]));pts.forEach(p=>H.dot(p,"#00e676"));
      if(pts.length===2){H.line(pts[0],pts[1],"#00e676");const px=Math.hypot(E.dim[1][0]-E.dim[0][0],E.dim[1][1]-E.dim[0][1]);
        H.label([ps>0?(px*ps).toFixed(2)+" mm":px.toFixed(1)+" px"],(pts[0][0]+pts[1][0])/2+fs*.5,(pts[0][1]+pts[1][1])/2,"#00e676")}
    }
  }
});

const tbRows=()=>ROWS.map(r=>[r.n,r.m.toFixed(3),r.sd.toFixed(3),r.md.toFixed(1),r.min,r.max,r.cnt,r.x0,r.y0,r.x1-1,r.y1-1]);
const TB_HEAD=["ตำแหน่ง","Mean PV","PVSD","Median","Min","Max","จำนวนพิกเซล","x0","y0","x1","y1"];
$("csv").onclick=()=>{if(!ROWS.length)return;
  saveOut((NAME||"qc")+"_"+ST.mode+".csv",new Blob(["﻿"+TB_HEAD.join(",")+"\n"+tbRows().map(r=>r.join(",")).join("\n")+"\n# SD = "+(SD_POP?"population (n)":"sample (n-1)")+" ; x1,y1 = พิกเซลสุดท้ายที่รวมใน ROI (นับจาก 0)"],{type:"text/csv"}),FILT.csv)};
$("copyTb").onclick=async()=>{if(!ROWS.length)return;const t=TB_HEAD.join("\t")+"\n"+tbRows().map(r=>r.join("\t")).join("\n");
  try{await navigator.clipboard.writeText(t);msg("คัดลอกตารางแล้ว – วางใน Excel ได้เลย")}catch(e){msg("คัดลอกไม่ได้ในสภาพแวดล้อมนี้")}};
function annTable(E){
  const ps=E.img.ps||+E.psUser||0,k=ps>0?ps:1,u=ps>0?"mm":"px",H=["ชนิด","x0","y0","x1","y1","Mean","SD","Median","Min","Max","n","พื้นที่ ("+u+"²)","ค่าอื่น ๆ"],f=(x,d=3)=>(+x).toFixed(d);
  const rows=E.ann.map(a=>{
    if(a.t==="rect"||a.t==="ell"){const rb=V.roiBox(a,E),s=a.s,bw=Math.abs(a.r.x1-a.r.x0),bh=Math.abs(a.r.y1-a.r.y0);return[ANN_NAME[a.t],rb[0],rb[1],rb[2]-1,rb[3]-1,f(s.m),f(s.sd),f(s.md,1),s.min,s.max,s.cnt,f((a.t==="ell"?Math.PI*bw*bh/4:bw*bh)*k*k,2),""]}
    if(a.t==="len"){const d=Math.hypot(a.p[1][0]-a.p[0][0],a.p[1][1]-a.p[0][1]);return["ระยะ",f(a.p[0][0],1),f(a.p[0][1],1),f(a.p[1][0],1),f(a.p[1][1],1),"","","","","","","","L = "+f(d*k,2)+" "+u]}
    if(a.t==="poly"){const s=a.s;return["ROI หลายเหลี่ยม",a.r.x0,a.r.y0,a.r.x1-1,a.r.y1-1,f(s.m),f(s.sd),f(s.md,1),s.min,s.max,s.cnt,f(s.cnt*k*k,2),"จุดยอด "+a.p.length+": "+a.p.map(q=>Math.round(q[0])+" "+Math.round(q[1])).join(" ; ")]}
    if(a.t==="prof"){const pd=V.profileData(E,a,ps);return["โปรไฟล์",f(a.p[0][0],1),f(a.p[0][1],1),f(a.p[1][0],1),f(a.p[1][1],1),f(pd.mean,2),"","",f(pd.min,1),f(pd.max,1),pd.v.length,"","L = "+f(pd.len,2)+" "+u]}
    if(a.t==="pt"){const x=Math.round(a.p[0]),y=Math.round(a.p[1]);return["จุด",x,y,"","","","","","","","","","PV = "+V.valueAt(E,x,y)]}
    if(a.t==="ang")return["มุม","","","","","","","","","","","",V.describe(a,E,ps)[0]];
    return["ข้อความ","","","","","","","","","","","",'"'+String(a.text).replace(/"/g,'""')+'"'];
  });

  return{H,rows,ps,hdr:"# ภาพ: "+E.name+" ("+E.img.w+"x"+E.img.h+" px, "+(ps>0?ps+" mm/px":"ไม่ทราบขนาดพิกเซล")+") ; SD = "+(SD_POP?"population (n)":"sample (n-1)")+" ; พิกัด x,y นับจาก 0 ที่มุมบนซ้าย ; x1,y1 = พิกเซลสุดท้ายที่รวมใน ROI"};
}
const csvCell=v=>{v=String(v);return/[",\n]/.test(v)&&!v.startsWith('"')?'"'+v.replace(/"/g,'""')+'"':v};
$("annCsv").onclick=()=>{const E=cur();if(!E||!E.ann.length){msg("ยังไม่มีการวัดบนภาพนี้");return}
  const t=annTable(E);
  saveOut((NAME||"qc")+"_measurements.csv",new Blob(["\ufeff"+t.hdr+"\n"+t.H.join(",")+"\n"+t.rows.map(r=>r.join(",")).join("\n")],{type:"text/csv"}),FILT.csv)};
/* ---------- ส่งออก / แชร์ ---------- */
const crcT=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0}return t})();
const crc32=u=>{let c=0xFFFFFFFF;for(let i=0;i<u.length;i++)c=crcT[(c^u[i])&255]^(c>>>8);return(c^0xFFFFFFFF)>>>0};
function makeZip(files){ /* store-only ZIP; ชื่อไฟล์ UTF-8 */
  const enc=new TextEncoder(),parts=[],cen=[];let off=0;
  const now=new Date(),dt=((now.getFullYear()-1980)<<9|(now.getMonth()+1)<<5|now.getDate()),tm=(now.getHours()<<11|now.getMinutes()<<5|now.getSeconds()>>1);
  for(const f of files){
    const nm=enc.encode(f.name),d=f.data,crc=crc32(d),h=new DataView(new ArrayBuffer(30));
    h.setUint32(0,0x04034b50,true);h.setUint16(4,20,true);h.setUint16(6,0x0800,true);h.setUint16(8,0,true);h.setUint16(10,tm,true);h.setUint16(12,dt,true);
    h.setUint32(14,crc,true);h.setUint32(18,d.length,true);h.setUint32(22,d.length,true);h.setUint16(26,nm.length,true);h.setUint16(28,0,true);
    parts.push(new Uint8Array(h.buffer),nm,d);
    const c=new DataView(new ArrayBuffer(46));
    c.setUint32(0,0x02014b50,true);c.setUint16(4,20,true);c.setUint16(6,20,true);c.setUint16(8,0x0800,true);c.setUint16(10,0,true);c.setUint16(12,tm,true);c.setUint16(14,dt,true);
    c.setUint32(16,crc,true);c.setUint32(20,d.length,true);c.setUint32(24,d.length,true);c.setUint16(28,nm.length,true);c.setUint32(42,off,true);
    cen.push(new Uint8Array(c.buffer),nm);off+=30+nm.length+d.length;
  }
  const cl=cen.reduce((s,x)=>s+x.length,0),e=new DataView(new ArrayBuffer(22));
  e.setUint32(0,0x06054b50,true);e.setUint16(8,files.length,true);e.setUint16(10,files.length,true);e.setUint32(12,cl,true);e.setUint32(16,off,true);
  return new Blob([...parts,...cen,new Uint8Array(e.buffer)],{type:"application/zip"});
}
const canvasBlob=c=>new Promise(r=>c.toBlob(r,"image/png"));
function allCsvText(){
  const out=[];let n=0;
  IMAGES.forEach(E=>{if(!E.ann.length)return;const t=annTable(E);n+=t.rows.length;out.push(t.hdr);out.push(["ไฟล์ภาพ",...t.H].join(","));t.rows.forEach(r=>out.push([E.name,...r].map(csvCell).join(",")));out.push("")});
  return{text:"\ufeff"+out.join("\n"),n};
}
$("expCopy").onclick=async()=>{const E=cur();if(!E)return;
  try{const b=await canvasBlob(V.exportCanvas(E,0,true));await navigator.clipboard.write([new ClipboardItem({"image/png":b})]);msg("คัดลอกภาพพร้อมการวัดแล้ว – กด Ctrl+V ในโปรแกรมอื่นได้เลย")}
  catch(e){msg("คัดลอกภาพไม่ได้ในสภาพแวดล้อมนี้ – ใช้ \"บันทึก PNG\" แทน",5000)}};
$("expPng").onclick=()=>$("png").onclick();
$("expAllCsv").onclick=()=>{const r=allCsvText();if(!r.n){msg("ยังไม่มีการวัดบนภาพใด ๆ");return}saveOut("XR_QC_measurements_all.csv",new Blob([r.text],{type:"text/csv"}),FILT.csv)};
$("expZip").onclick=async()=>{
  if(!IMAGES.length){msg("เปิดภาพก่อน");return}busy(true);await new Promise(r=>setTimeout(r,30));
  try{const enc=new TextEncoder(),files=[],used=new Set();
    for(const E of IMAGES){let nm=safe(E.name.replace(/\.[^.]+$/,""));while(used.has(nm))nm+="_";used.add(nm);
      const b=await canvasBlob(V.exportCanvas(E,0,true));files.push({name:nm+".png",data:new Uint8Array(await b.arrayBuffer())})}
    const r=allCsvText();if(r.n)files.push({name:"measurements_all.csv",data:enc.encode(r.text)});
    await saveOut("XR_QC_images.zip",makeZip(files),[{name:"ZIP",extensions:["zip"]}]);
  }catch(e){ui.alert("สร้างไฟล์ ZIP ไม่สำเร็จ: "+e.message)}finally{busy(false)}};
$("expAnon").onclick=async()=>{const E=cur();if(!E)return;
  if(!E.img.dicom||!E.img.raw){msg("ภาพนี้ไม่ใช่ DICOM");return}
  const r=anonymizeDicom(E.img.raw,E.img.pos);
  if(await saveOut(E.name.replace(/\.[^.]+$/,"")+"_anon.dcm",new Blob([r.data],{type:"application/dicom"}),[{name:"DICOM",extensions:["dcm"]}]))
    ui.alert(`ปกปิดแล้ว ${r.fields} ฟิลด์ + ค่าแท็กส่วนตัว ${r.priv} รายการ\n\nข้อควรระวัง: ถ้ามีชื่อผู้ป่วยฝังอยู่ในพิกเซลภาพ (burned-in) จะยังอยู่ และ UID / วันที่ศึกษายังคงไว้เพื่อให้ตรวจ QC ได้`,"บันทึกสำเนา DICOM ปกปิดชื่อแล้ว");};
$("cnrAuto").onclick=()=>{const E=cur();if(!E){msg("เปิดภาพก่อน");return}
  const r=autoPhantom(E.img);if(r.err){msg(r.err,6000);return}
  E.cnrs.obj=roiRect(E.img,"Object",...r.obj);E.cnrs.bg=roiRect(E.img,"Background",...r.bg);run();
  msg(`ตรวจพบวัตถุ (เส้นผ่านศูนย์กลางประมาณ ${Math.round(r.info.diam)} px) – วางกรอบให้แล้ว ลากแก้ด้วยเครื่องมือ QC ได้`,6000)};
$("png").onclick=async()=>{const E=cur();if(!E)return;const c=V.exportCanvas(E,0,true);c.toBlob(b=>saveOut((NAME||"qc")+".png",b,FILT.png))};
$("ps").onchange=()=>{const E=cur();if(E)E.psUser=$("ps").value;OVSIG="";run()};
$("mode").onchange=run;
$("sdMode").onchange=()=>{
  setSDPop($("sdMode").value==="pop");
  IMAGES.forEach(E=>{E.ann.forEach(a=>{if(a.t==="rect"||a.t==="ell")a.s=roiStats(E.img,a.t,a.r.x0,a.r.y0,a.r.x1,a.r.y1)});
    ["obj","bg"].forEach(t=>{const r=E.cnrs[t];if(r)E.cnrs[t]=roiRect(E.img,r.n,r.x0,r.y0,r.x1,r.y1)})});
  run();msg("ใช้ SD แบบ "+($("sdMode").value==="pop"?"ประชากร (หาร n)":"ตัวอย่าง (หาร n−1)"));
};
$("sopGo").onclick=()=>{tab(4);const el=document.getElementById("sop-"+Math.max(0,SOP.findIndex(s=>s.mode===$("mode").value)));if(el)el.scrollIntoView({behavior:"smooth",block:"start"})};
$("addstp").onclick=()=>{if(!ROWS.length)return;const i=nextSlot();if(i<0){msg("ตาราง STP เต็ม");return}$("stP"+i).value=ROWS[0].m.toFixed(3);$("stN"+i).textContent=NAME;calc();tab(3)};
$("dm2m").oninput=()=>{$("dm2").value=$("dm2m").value;calc()};

/* ลากไฟล์มาวาง (ทั้งหน้าต่าง) */
["dragover","dragenter"].forEach(t=>document.addEventListener(t,e=>{e.preventDefault();if(e.dataTransfer&&[...e.dataTransfer.types].includes("Files"))$("stage").classList.add("over")}));
["dragleave","drop"].forEach(t=>document.addEventListener(t,e=>{e.preventDefault();$("stage").classList.remove("over")}));
document.addEventListener("drop",async e=>{
  const fs=[...(e.dataTransfer?e.dataTransfer.files:[])];if(!fs.length)return;
  const items=await Promise.all(fs.map(async f=>({name:f.name,buf:await f.arrayBuffer()})));
  const js=items.filter(i=>/\.json$/i.test(i.name));
  if(js.length){openSessionText(new TextDecoder().decode(js[0].buf))}
  const imgs=items.filter(i=>!/\.json$/i.test(i.name));if(imgs.length){tab(1);load(imgs)}
});

/* ---------- ตัดสินผ่าน/ไม่ผ่าน ---------- */
const BTXT={pass:"✓ ผ่าน",fail:"✗ ไม่ผ่าน",base:"● ตั้งเป็น Baseline",none:"– ยังไม่มีข้อมูล"};
function vrow(id){const it=IT[id],bl=["rel","ge","le"].includes(it.k);
  return `<div class="vrow"><b>${it.s}</b><span class="vv" data-val="${id}">–</span><small>เกณฑ์: ${stdShort(it)}</small>${bl?`<span><small style="display:inline">baseline</small> <input class="blm" data-id="${id}" style="width:70px"></span>`:""}<span class="badge" data-b="${id}">–</span></div>`}
function buildV(el,ids){el.innerHTML=ids.map(vrow).join("");ids.forEach(judge)}
function judge(id){
  const it=IT[id],i=$("in"+id),raw=i.value.trim(),v=raw===""?NaN:parseFloat(raw),bl=$("bl"+id),b=bl&&bl.value.trim()!==""?parseFloat(bl.value):NaN;
  const st=judgeVal(it,isNaN(v)?null:v,isNaN(b)?null:b);STAT[id]=st;
  const c=$("cc"+id);if(c){c.textContent=st==="pass"?"✓ ผ่าน (ได้มาตรฐาน)":st==="fail"?"✗ ไม่ผ่าน (ไม่ได้มาตรฐาน)":st==="base"?"Baseline":"";c.className="c"+st}
  document.querySelectorAll(`[data-b="${id}"]`).forEach(e=>{e.textContent=BTXT[st];e.className="badge "+st;if(e.closest(".vrow"))e.closest(".vrow").className="vrow "+st});
  document.querySelectorAll(`[data-val="${id}"]`).forEach(e=>e.textContent=isNaN(v)?"–":v+(it.u?" "+it.u:""));
  document.querySelectorAll(`.blm[data-id="${id}"]`).forEach(e=>{if(e!==document.activeElement)e.value=bl?bl.value:""});
  summary();sched();
}
function setRep(id,v){$("in"+id).value=v;judge(id)}
function setBL(id,v){$("bl"+id).value=v;judge(id);if(id==="7")calc()}
document.addEventListener("input",e=>{const t=e.target;if(!t.classList)return;
  if(t.classList.contains("blm"))setBL(t.dataset.id,t.value);
  else if(t.closest&&t.closest("#rep")&&t.tagName==="INPUT"){if(t.id.startsWith("bl"))setBL(t.id.slice(2),t.value);else if(t.id.startsWith("in"))judge(t.id.slice(2))}});
function summary(){
  const ids=ITEMS.filter(i=>i.id).map(i=>i.id),c={pass:0,fail:0,base:0,none:0};ids.forEach(i=>c[STAT[i]||"none"]++);
  let cls,t;
  if(c.fail){cls="fail";t="✗ ไม่ผ่าน "+c.fail+" รายการ"}
  else if(c.none){cls="";t="กำลังตรวจ (กรอกแล้ว "+(ids.length-c.none)+"/"+ids.length+")"}
  else if(c.base){cls="base";t="ผ่านเกณฑ์ที่ตรวจได้ · รอเทียบ baseline "+c.base+" รายการ"}
  else{cls="pass";t="✓ ผ่านทุกรายการ"}
  const done=ids.length-c.none;
  $("sum").innerHTML=`<span class="badge ${cls}" style="min-width:0">${t}</span><span class="chip pass">ผ่าน ${c.pass}</span><span class="chip fail">ไม่ผ่าน ${c.fail}</span><span class="chip base">Baseline ${c.base}</span><span class="chip">ยังไม่กรอก ${c.none}</span><span class="prog"><i style="width:${done/ids.length*100}%"></i></span>`;
  $("overall").innerHTML="<b>สรุปผลรวม:</b> "+`<span class="badge ${cls}" style="min-width:0">${t}</span>`;
}

/* ---------- คำนวณ ---------- */
$("eiT").innerHTML="<tr><th>DAK (µGy)</th><th>EI<sub>M</sub> (หน้าจอ)</th><th>EI<sub>C</sub></th><th>%Error</th></tr>"+R5.map(i=>`<tr><td><input id="eiD${i}"></td><td><input id="eiM${i}"></td><td id="eiC${i}"></td><td id="eiE${i}"></td></tr>`).join("");
$("rpT").innerHTML=[0,1,2,3,4].map(i=>`EI<sub>${i+1}</sub> <input id="rp${i}" style="width:60px"> `).join("");
$("stT").innerHTML="<tr><th>ไฟล์</th><th>DAK (µGy)</th><th>PV</th></tr>"+Array.from({length:STN},(_,i)=>`<tr><td class="fn" id="stN${i}"></td><td><input id="stD${i}"></td><td><input id="stP${i}"></td></tr>`).join("");
$("rsG").innerHTML="<option></option>"+RES.map((v,i)=>`<option value="${v}">${i+1} (${v} lp/mm)</option>`).join("");
$("lcG").innerHTML="<option></option>"+LC.map((v,i)=>`<option value="${v}">#${i+1} (${v}%)</option>`).join("");
function stData(){const X=[],Y=[];for(let i=0;i<STN;i++){const x=N("stD"+i),y=N("stP"+i);if(!isNaN(x)&&!isNaN(y)){X.push(x);Y.push(y)}}
  let r=null;if(X.length>=3&&new Set(X).size>1){r=linreg(X,Y);if(!isFinite(r.r2))r=null}return{X,Y,r}}
function mv(){
  const m=$("mode").value;let h="";
  if(m==="unif"&&ROWS.length===5&&ST.u)h=vizUnif(ROWS,ST.u);
  else if(m==="stp"){const d=stData();h=vizSTP(d.X,d.Y,d.r)}
  else if(m==="cnr")h=vizCNR(N("cn1"),N("cn2"),N("cn3"),N("bl7"));
  else if(m==="dim")h=vizDim(N("dm1"),N("dm2"));
  $("mviz").innerHTML=h}
function calc(){
  const d1=N("dc1"),a=N("dc2"),b=N("dc3");
  $("dcR").innerHTML=d1>0&&a>0&&b>0?`DAK ที่ detector = ${d1} × (${a}/${b})² = <b>${(d1*(a/b)**2).toFixed(3)} µGy</b>`:"";
  $("vzDAK").innerHTML=vizDAK(d1,a,b);
  let worst=null;const rows=[];
  R5.forEach(i=>{const D=N("eiD"+i),M=N("eiM"+i);if(D>0&&M>0){const C=100*D,e=(C-M)/C*100;$("eiC"+i).textContent=C.toFixed(1);$("eiE"+i).innerHTML=`<span class="${Math.abs(e)<=20?"ok":"bad"}">${e.toFixed(2)} % ${Math.abs(e)<=20?"✓":"✗"}</span>`;rows.push({C,M,e});if(worst===null||Math.abs(e)>Math.abs(worst))worst=e}else{$("eiC"+i).textContent="";$("eiE"+i).textContent=""}});
  $("eiR").innerHTML=worst===null?"":`ค่าคลาดเคลื่อนสูงสุด = <b>${worst.toFixed(2)} %</b>`;
  if(worst!==null)setRep("2",Math.abs(worst).toFixed(1));
  $("vzEI").innerHTML=vizEI(rows);
  const rp=[0,1,2,3,4].map(i=>N("rp"+i)).filter(v=>!isNaN(v));
  if(rp.length>=2){const r=cvPop(rp);$("rpR").innerHTML=`x̄ = ${r.m.toFixed(2)} · SD = ${r.sd.toFixed(3)} · %CV = <b>${r.cv.toFixed(2)} %</b>`;setRep("3",r.cv.toFixed(1))}else $("rpR").innerHTML="";
  $("vzRP").innerHTML=vizRP(rp);
  const sd=stData();
  if(sd.r){$("stR").innerHTML=`PV = ${sd.r.a.toFixed(3)} + ${sd.r.b.toFixed(3)}·K · R² = <b>${sd.r.r2.toFixed(4)}</b>`;setRep("4",sd.r.r2.toFixed(4))}else $("stR").innerHTML="";
  $("vzST").innerHTML=vizSTP(sd.X,sd.Y,sd.r);
  const pn=N("cn1"),pb=N("cn2"),sb=N("cn3");
  if(!isNaN(pn)&&!isNaN(pb)&&sb>0){const c=(pn-pb)/sb;$("cnR").innerHTML=`CNR = <b>${c.toFixed(3)}</b>`;setRep("7",c.toFixed(3))}else $("cnR").innerHTML="";
  $("vzCN").innerHTML=vizCNR(pn,pb,sb,N("bl7"));
  const rs=N("rsG");if(!isNaN(rs)){$("rsR").innerHTML=`Limiting spatial resolution = <b>${rs} lp/mm</b>`;setRep("8",rs)}else $("rsR").innerHTML="";
  $("vzRS").innerHTML=vizRes(isNaN(rs)?-1:RES.indexOf(rs));
  const lc=N("lcG");if(!isNaN(lc)){$("lcR").innerHTML=`Low contrast detectability = <b>${lc} %</b>`;setRep("9",lc)}else $("lcR").innerHTML="";
  $("vzLC").innerHTML=vizLC(isNaN(lc)?-1:LC.indexOf(lc));
  const m=N("dm1"),t=N("dm2");
  if(!isNaN(m)&&t>0){const e=(m-t)/t*100;$("dmR").innerHTML=`Distance Error = <b>${e.toFixed(2)} %</b>`;setRep("10",Math.abs(e).toFixed(2))}else $("dmR").innerHTML="";
  $("vzDM").innerHTML=vizDim(m,t);
  if(document.activeElement!==$("dm2m"))$("dm2m").value=$("dm2").value;
  mv();sched();
}
function pickRes(i){$("rsG").value=String(RES[i]);calc()}
function pickLC(i){$("lcG").value=String(LC[i]);calc()}
document.addEventListener("click",e=>{const r=e.target.closest&&e.target.closest("[data-res]"),l=e.target.closest&&e.target.closest("[data-lc]");if(r)pickRes(+r.dataset.res);else if(l)pickLC(+l.dataset.lc)});
document.querySelectorAll("#tabCalc input,#tabCalc select").forEach(e=>{e.oninput=calc;e.onchange=calc});

/* ---------- รายงาน ---------- */
$("rep").innerHTML=ITEMS.map(it=>it.head?`<tr><td class="l" colspan="4">${it.t}</td></tr>`:
 `<tr><td class="l">${it.t}</td><td>${it.std}${["rel","ge","le"].includes(it.k)?`<br><span class="noprint"><small>baseline เดิม:</small> <input id="bl${it.id}" style="width:60px"></span>`:""}</td><td><input id="in${it.id}"> ${it.u||""}</td><td id="cc${it.id}"></td></tr>`).join("");

document.querySelectorAll("#tabCalc .v").forEach(el=>buildV(el,el.dataset.ids.split(",")));

/* ---------- เซสชัน / baseline ---------- */
const BL_IDS=["1.1","1.2","6","7","8","9"];
function collect(){const o={};document.querySelectorAll("input[id],select[id]").forEach(e=>{if(e.type!=="file"&&!e.classList.contains("ns"))o[e.id]=e.value});return{v:1,vals:o,att:ATTS,saved:new Date().toISOString()}}
function restore(o){
  for(const[k,v]of Object.entries(o.vals||{})){const e=$(k);if(e&&!e.classList.contains("ns"))e.value=v}
  ATTS=o.att||{};renderAtt();setSDPop($("sdMode").value==="pop");lastMode=null;uiMode();calc();Object.keys(IT).forEach(judge);if(!$("hdt").value)$("hdt").valueAsDate=new Date();run();
}
function sched(){clearTimeout(st_t);st_t=setTimeout(()=>{try{localStorage.setItem("xrqc_session",JSON.stringify(collect()))}catch(_){}},600)}
document.addEventListener("change",sched);document.addEventListener("input",sched);
async function saveSession(){const mc=safe($("hmc").value);if(await saveOut(`XR_QC_${mc}_${$("hdt").value||"session"}.json`,new Blob([JSON.stringify(collect())],{type:"application/json"}),FILT.json))msg("บันทึกเซสชันแล้ว (ภาพต้นฉบับไม่ถูกเก็บ มีเฉพาะค่าที่กรอก/คำนวณและภาพย่อในรายงาน)",5000)}
function openSessionText(t){try{restore(JSON.parse(t));msg("เปิดเซสชันแล้ว")}catch(_){ui.alert("ไฟล์เซสชันไม่ถูกต้อง")}}
async function loadSession(){const f=await pickFiles("json");if(f[0])openSessionText(new TextDecoder().decode(f[0].buf))}
async function newRound(){
  if(!await ui.confirm("ล้างค่าที่กรอกและภาพทั้งหมดเพื่อเริ่มรอบตรวจใหม่? (baseline จะถูกเก็บไว้)"))return;
  document.querySelectorAll("input[id],select[id]").forEach(e=>{if(e.type==="file"||e.classList.contains("ns")||e.id.startsWith("bl")||e.id==="mode"||e.id==="cnrT")return;e.value=""});
  $("dc2").value="127";$("dc3").value="180";document.querySelectorAll("[id^=stN]").forEach(e=>e.textContent="");
  ATTS={};IMAGES=[];CUR=-1;renderAtt();$("hdt").valueAsDate=new Date();showEntry(-1);calc();Object.keys(IT).forEach(judge);tab(1);
}
$("sSave").onclick=saveSession;$("sLoad").onclick=loadSession;$("sNew").onclick=newRound;
function applyBL(o,src){BL_IDS.forEach(id=>{if(o.vals&&o.vals[id]!==undefined)setBL(id,o.vals[id])});
  $("blInfo").textContent=`Baseline จาก${src}: ${o.machine||"-"} · วันที่ ${o.date||"-"}`;calc()}
$("blSave").onclick=async()=>{const o={v:1,machine:$("hmc").value,date:$("hdt").value,vals:{}};BL_IDS.forEach(id=>{const v=$("in"+id).value.trim();if(v!=="")o.vals[id]=v});
  if(!Object.keys(o.vals).length){ui.alert("ยังไม่มีค่าให้บันทึกเป็น baseline");return}
  try{localStorage.setItem("xrqc_baseline",JSON.stringify(o))}catch(_){}
  await saveOut(`XR_baseline_${safe($("hmc").value)}_${o.date||""}.json`,new Blob([JSON.stringify(o)],{type:"application/json"}),FILT.json);
  $("blInfo").textContent=`บันทึก baseline แล้ว (${o.machine||"-"} · ${o.date||"-"}) · เก็บในแอพและบันทึกเป็นไฟล์ · ครั้งหน้าแอพจะโหลดให้อัตโนมัติ หรือกด "โหลดไฟล์ Baseline"`};
$("blLoad").onclick=async()=>{const f=await pickFiles("json");if(!f[0])return;try{const o=JSON.parse(new TextDecoder().decode(f[0].buf));applyBL(o,"ไฟล์");try{localStorage.setItem("xrqc_baseline",JSON.stringify(o))}catch(_){}msg("โหลด baseline แล้ว")}catch(_){ui.alert("ไฟล์ baseline ไม่ถูกต้อง")}};
$("btnPrint").onclick=()=>{tab(2);setTimeout(()=>API?API.print():window.print(),80)};
$("btnPdf").onclick=async()=>{tab(2);await new Promise(r=>setTimeout(r,120));
  if(API){const r=await API.savePdf(`รายงาน_XR_QC_${safe($("hmc").value)}_${$("hdt").value||""}.pdf`);if(r&&r.ok)msg("บันทึก PDF แล้ว: "+r.path,5000)}else window.print()};

/* ---------- แท็บหลัก ---------- */
function tab(n){const T={1:"tabMeasure",3:"tabCalc",2:"tabReport",4:"tabSop"},B={1:"b1",3:"b3",2:"b2",4:"b4"};
  for(const k in T){$(T[k]).classList.toggle("on",+k===n);$(B[k]).classList.toggle("on",+k===n)}
  if(n===1)requestAnimationFrame(()=>{V.resize();drawHist();OVSIG=""})}
$("b1").onclick=()=>tab(1);$("b3").onclick=()=>tab(3);$("b2").onclick=()=>tab(2);$("b4").onclick=()=>tab(4);
renderSop($("sopBox"),mode=>{if(mode==="calc"){tab(3);return}$("mode").value=mode;run();tab(1)});
window.addEventListener("resize",()=>{drawHist()});

/* ---------- เมนูและไฟล์จากระบบ (Electron) ---------- */
if(API){
  API.onMenu(a=>{({open:openImages,saveSession,loadSession,newRound,pdf:()=>$("btnPdf").click(),print:()=>$("btnPrint").click(),tab1:()=>tab(1),tab2:()=>tab(3),tab3:()=>tab(2),tab4:()=>tab(4),fit:()=>V.fit(),about:()=>ui.alert("XR QC Workstation\nเวอร์ชัน "+($("verTag").textContent||"")+"\n\nระบบตรวจสอบคุณภาพเครื่องเอกซเรย์ระบบดิจิทัล (DR) ตามมาตรฐานกรมวิทยาศาสตร์การแพทย์ พร้อม DICOM Viewer\n\nประมวลผลทั้งหมดในเครื่อง ไม่ส่งข้อมูลออกอินเทอร์เน็ต","เกี่ยวกับโปรแกรม")}[a]||(()=>{}))()});
  API.onFiles(fs=>{tab(1);load(fs.map(f=>({name:f.name,buf:u8ab(f.data)})))});
  API.getVersion().then(v=>{API._v=v;$("verTag").textContent="v"+v});
}

/* ---------- เริ่มต้น ---------- */
$("hdt").valueAsDate=new Date();
try{const s=localStorage.getItem("xrqc_session");if(s)restore(JSON.parse(s))}catch(_){}
try{const b=localStorage.getItem("xrqc_baseline");if(b&&BL_IDS.every(id=>!$("bl"+id).value))applyBL(JSON.parse(b),"ที่บันทึกไว้ในแอพ")}catch(_){}
Object.keys(IT).forEach(judge);calc();lastMode=null;run();renderThumbs();renderTags();renderAnn();syncWL();setTool("wl");tab(1);
if(API)API.ready();

/* ---------- กันโปรแกรมล้มเงียบ ๆ ---------- */
(()=>{let last=0,n=0;
  const report=(what,e)=>{try{console.error(what,e);const t=Date.now();n++;if(t-last>4000){last=t;msg("เกิดข้อผิดพลาดภายใน – งานที่ทำไว้ยังอยู่ (ระบบกู้การวัดอัตโนมัติ) · "+String(e&&e.message||e).slice(0,90),6000)}
    if(window.api&&window.api.logError)window.api.logError(what+": "+String(e&&e.stack||e).slice(0,1500))}catch(_){}};
  window.addEventListener("error",ev=>report("error",ev.error||ev.message));
  window.addEventListener("unhandledrejection",ev=>report("promise",ev.reason));
})();

/* ================= ผู้ช่วย AI ตรวจความผิดปกติ ================= */
const AI_FIELDS=[["pixFailN","พิกเซลเสีย: ไม่ผ่านเมื่อ ≥ (จุด)",1],["lineMinRel","เส้น: ต่างขั้นต่ำ (% ของสัญญาณ)",100],["lineFailRel","เส้น: ไม่ผ่านเมื่อ ≥ (%)",100],["blobMinRel","ฝุ่น/ด่าง: ต่างขั้นต่ำ (%)",100],["blobFailRel","ฝุ่น/ด่าง: ไม่ผ่านเมื่อ ≥ (%)",100],["shadeWarn","ความไม่สม่ำเสมอ: เตือนที่ (%)",1],["shadeFail","ความไม่สม่ำเสมอ: ไม่ผ่านที่ (%)",1],["diWarn","DI: เตือนเมื่อ |DI| > ",1],["diFail","DI: ผิดปกติเมื่อ |DI| > ",1],["near","ใกล้เกณฑ์ SOP เมื่อใช้ไป (%)",100]];
(()=>{try{const o=JSON.parse(localStorage.getItem("xrqc_aicfg")||"{}");aiSetCfg(o)}catch(_){}})();
function aiBuildSettings(){
  $("aiSet").innerHTML=AI_FIELDS.map(([k,l,s])=>`<label for="ai_${k}">${l}</label><input id="ai_${k}" type="number" step="any" value="${+(AI_CFG[k]*s).toFixed(3)}">`).join("");
  AI_FIELDS.forEach(([k,,s])=>{$("ai_"+k).onchange=()=>{const v=parseFloat($("ai_"+k).value);if(!isNaN(v)){AI_CFG[k]=v/s;try{const o={};AI_FIELDS.forEach(([q])=>o[q]=AI_CFG[q]);localStorage.setItem("xrqc_aicfg",JSON.stringify(o))}catch(_){}msg("ปรับเกณฑ์แล้ว – กด \"ตรวจ\" ใหม่เพื่อใช้ค่าใหม่")}}});
}
aiBuildSettings();
$("aiReset").onclick=()=>{aiSetCfg({});try{localStorage.removeItem("xrqc_aicfg")}catch(_){}aiBuildSettings();msg("คืนค่าตั้งต้นแล้ว")};
const SEV_T={fail:"ไม่ผ่าน",warn:"เตือน",ok:"ปกติ",info:"ข้อมูล"},CAT_T={artifact:"สิ่งแปลกปลอม",exposure:"การได้รับรังสี",sop:"เกณฑ์ SOP",baseline:"เทียบ Baseline",info:"ข้อมูล"};
const escH=s=>String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;");
function aiSopRows(){
  return ITEMS.filter(i=>i.id&&i.k).map(it=>{const v=parseFloat($("in"+it.id).value),bl=$("bl"+it.id),b=bl&&bl.value.trim()!==""?parseFloat(bl.value):NaN;
    return{id:it.id,name:it.s,v:isNaN(v)?null:v,b:isNaN(b)?null:b,k:it.k,lim:it.lim,u:it.u,st:STAT[it.id]||"none"}});
}
function aiCard(f,mi){
  const m=f.marks&&f.marks.length?` data-m="${mi}"`:"";
  return `<div class="aif ${f.sev}"${m}><b>${SEV_T[f.sev]} · ${escH(f.title)}<span class="ct">${CAT_T[f.cat]||""}${f.marks&&f.marks.length?" · คลิกเพื่อดูตำแหน่งบนภาพ ("+f.marks.length+")":""}</span></b>${escH(f.detail)}${f.hint?`<div class="ht">แนวทาง: ${escH(f.hint)}</div>`:""}</div>`;
}
function aiRender(){
  const E=cur(),box=$("aiList"),vb=$("aiVerdict");
  if(!E){box.innerHTML="";vb.innerHTML="";return}
  let html="",vh="";
  if(E.ai){
    const r=E.ai,T={fail:"พบความผิดปกติ ควรตรวจสอบ/ถ่ายซ้ำ",warn:"มีข้อควรเฝ้าระวัง",ok:"ไม่พบความผิดปกติจากการตรวจอัตโนมัติ"};
    vh=`<div class="aiv ${r.verdict}">${r.verdict==="ok"?"✓":r.verdict==="warn"?"⚠":"✗"} ${T[r.verdict]}<small>ชนิดภาพ: ${r.stats.kindTh} · ${r.ms} ms</small></div>`;
    const all=[];
    html+=r.findings.map(f=>{const s=all.length;(f.marks||[]).forEach(m=>all.push(m));return aiCard(f,s+","+all.length)}).join("");
    E.marks=E.marksOff?[]:all;
  }else html='<div class="aif info">ยังไม่ได้ตรวจภาพนี้ – กด "ตรวจภาพนี้"</div>';
  if(AIB){
    html+=`<h4 style="margin:12px 0 4px">ทั้งชุด · เทียบเกณฑ์ SOP/Baseline</h4>`+(AIB.length?AIB.map(f=>aiCard(f,"")).join(""):'<div class="aif ok">ค่า QC ที่กรอกไว้ยังอยู่ในเกณฑ์ ไม่มีรายการใกล้เกณฑ์</div>');
  }
  vb.innerHTML=vh;box.innerHTML=html;V.render();aiRep();
}
let AIB=null;
function aiRunOne(E){const t=aiAnalyze(E.img,{kind:$("aiKind").value});E.ai=t;E.markSel=-1;E.marksOff=false;return t}
$("aiRun").onclick=async()=>{const E=cur();if(!E){msg("เปิดภาพก่อน");return}
  busy(true);await new Promise(r=>setTimeout(r,30));
  try{aiRunOne(E);if(wlPref("ai")&&E.ai.verdict!=="ok")aiWL("artifact");aiRender();renderThumbs()}catch(e){ui.alert("ตรวจภาพไม่สำเร็จ: "+e.message)}finally{busy(false)}};
$("aiAll").onclick=async()=>{
  if(!IMAGES.length){msg("เปิดภาพก่อน");return}
  busy(true);
  try{for(let i=0;i<IMAGES.length;i++){msg("AI กำลังตรวจภาพ "+(i+1)+"/"+IMAGES.length+" …",60000);await new Promise(r=>setTimeout(r,20));aiRunOne(IMAGES[i])}
    AIB=[...aiBatch(IMAGES),...aiSopFindings(aiSopRows())].sort((x,y)=>({fail:0,warn:1,info:2,ok:3}[x.sev]-{fail:0,warn:1,info:2,ok:3}[y.sev]));
    aiRender();renderThumbs();
    const nf=IMAGES.filter(E=>E.ai.verdict==="fail").length,nw=IMAGES.filter(E=>E.ai.verdict==="warn").length;
    msg(`ตรวจ ${IMAGES.length} ภาพเสร็จ: ผิดปกติ ${nf} · เฝ้าระวัง ${nw} · ปกติ ${IMAGES.length-nf-nw}`,5000);
  }catch(e){ui.alert("ตรวจไม่สำเร็จ: "+e.message)}finally{busy(false)}};
$("aiClear").onclick=()=>{const E=cur();if(E){E.marks=[];E.marksOff=true;E.markSel=-1;V.render()}};
$("aiList").addEventListener("click",e=>{const c=e.target.closest("[data-m]");const E=cur();if(!c||!E||!c.dataset.m)return;
  const[s]=c.dataset.m.split(",").map(Number);E.markSel=s;E.marksOff=false;if(!E.marks.length&&E.ai)aiRender();V.render();
  document.querySelectorAll("#aiList .aif").forEach(x=>x.style.outline=x===c?"2px solid #7c3aed":"")});
function aiRep(){
  const el=$("aiRep");if(!el)return;
  const done=IMAGES.filter(E=>E.ai);
  if(!done.length&&!AIB){el.innerHTML="";return}
  const T={fail:"ผิดปกติ",warn:"เฝ้าระวัง",ok:"ปกติ"},ln=[];
  done.forEach(E=>{ln.push(`<tr><td>${escH(E.name)}</td><td>${E.ai.stats.kindTh}</td><td><b>${T[E.ai.verdict]}</b></td><td>${E.ai.findings.filter(f=>f.sev==="fail"||f.sev==="warn").map(f=>escH(f.title)).join("; ")||"–"}</td></tr>`)});
  const extra=(AIB||[]).filter(f=>f.sev!=="ok").map(f=>`<li><b>${SEV_T[f.sev]}</b> ${escH(f.title)} – ${escH(f.detail)}</li>`).join("");
  el.innerHTML=`<div class="aibox"><h4>ผลการตรวจอัตโนมัติ (ผู้ช่วย AI – วิเคราะห์ภาพและกฎตามเกณฑ์)</h4>
   <table class="t" style="width:100%"><tr><th>ภาพ</th><th>ชนิดภาพ</th><th>ผล</th><th>รายการที่พบ</th></tr>${ln.join("")}</table>
   ${extra?`<ul style="margin:6px 0 0 16px;padding:0">${extra}</ul>`:""}
   <small>ผลนี้เป็นการคัดกรองเบื้องต้นด้วยโปรแกรม ไม่ใช่การวินิจฉัย การตัดสินสุดท้ายเป็นของผู้ตรวจ/ผู้รับผิดชอบ</small></div>`;
}
