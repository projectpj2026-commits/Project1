'use strict';
/* ===== ตัวอ่านไฟล์ภาพ: DICOM (ไม่บีบอัด, Explicit/Implicit VR Little Endian) + PNG/JPG/BMP ===== */
const DICT={};
`0002,0002 UI MediaStorageSOPClassUID
0002,0003 UI MediaStorageSOPInstanceUID
0002,0010 UI TransferSyntaxUID
0002,0012 UI ImplementationClassUID
0008,0005 CS SpecificCharacterSet
0008,0008 CS ImageType
0008,0016 UI SOPClassUID
0008,0018 UI SOPInstanceUID
0008,0020 DA StudyDate
0008,0021 DA SeriesDate
0008,0022 DA AcquisitionDate
0008,0023 DA ContentDate
0008,0030 TM StudyTime
0008,0031 TM SeriesTime
0008,0032 TM AcquisitionTime
0008,0033 TM ContentTime
0008,0050 SH AccessionNumber
0008,0060 CS Modality
0008,0064 CS ConversionType
0008,0070 LO Manufacturer
0008,0080 LO InstitutionName
0008,0090 PN ReferringPhysicianName
0008,1010 SH StationName
0008,1030 LO StudyDescription
0008,103E LO SeriesDescription
0008,1040 LO InstitutionalDepartmentName
0008,1050 PN PerformingPhysicianName
0008,1070 PN OperatorsName
0008,1090 LO ManufacturerModelName
0008,1111 SQ ReferencedPerformedProcedureStepSequence
0008,1140 SQ ReferencedImageSequence
0010,0010 PN PatientName
0010,0020 LO PatientID
0010,0030 DA PatientBirthDate
0010,0040 CS PatientSex
0010,1010 AS PatientAge
0010,1030 DS PatientWeight
0018,0015 CS BodyPartExamined
0018,0060 DS KVP
0018,1000 LO DeviceSerialNumber
0018,1020 LO SoftwareVersions
0018,1110 DS DistanceSourceToDetector
0018,1111 DS DistanceSourceToPatient
0018,1150 IS ExposureTime
0018,1151 IS XRayTubeCurrent
0018,1152 IS Exposure
0018,1153 IS ExposureInuAs
0018,1160 SH FilterType
0018,1164 DS ImagerPixelSpacing
0018,1190 DS FocalSpots
0018,1411 DS ExposureIndex
0018,1412 DS TargetExposureIndex
0018,1413 DS DeviationIndex
0018,1700 CS CollimatorShape
0018,5101 CS ViewPosition
0018,7022 DS DetectorElementSpacing
0018,7050 CS FilterMaterial
0020,000D UI StudyInstanceUID
0020,000E UI SeriesInstanceUID
0020,0010 SH StudyID
0020,0011 IS SeriesNumber
0020,0013 IS InstanceNumber
0028,0002 US SamplesPerPixel
0028,0004 CS PhotometricInterpretation
0028,0006 US PlanarConfiguration
0028,0008 IS NumberOfFrames
0028,0010 US Rows
0028,0011 US Columns
0028,0030 DS PixelSpacing
0028,0034 IS PixelAspectRatio
0028,0100 US BitsAllocated
0028,0101 US BitsStored
0028,0102 US HighBit
0028,0103 US PixelRepresentation
0028,1050 DS WindowCenter
0028,1051 DS WindowWidth
0028,1052 DS RescaleIntercept
0028,1053 DS RescaleSlope
0028,1054 LO RescaleType
0028,2110 CS LossyImageCompression
0028,3010 SQ VOILUTSequence
0040,0275 SQ RequestAttributesSequence
7FE0,0010 OW PixelData`.split("\n").forEach(l=>{const[t,vr,name]=l.trim().split(" ");DICT[t]=[vr,name]});

const TEXT_VR=new Set(["AE","AS","CS","DA","DS","DT","IS","LO","LT","PN","SH","ST","TM","UC","UI","UR"]);
const LONG_VR=new Set(["OB","OW","OF","SQ","UN","UT","OD","OL","OV","UC","UR","SV","UV"]);
const UNDEF=0xFFFFFFFF;
const TS_NAMES={"1.2.840.10008.1.2":"Implicit VR Little Endian","1.2.840.10008.1.2.1":"Explicit VR Little Endian","1.2.840.10008.1.2.2":"Explicit VR Big Endian","1.2.840.10008.1.2.1.99":"Deflated Explicit VR LE","1.2.840.10008.1.2.5":"RLE Lossless","1.2.840.10008.1.2.4.50":"JPEG Baseline","1.2.840.10008.1.2.4.51":"JPEG Extended","1.2.840.10008.1.2.4.57":"JPEG Lossless","1.2.840.10008.1.2.4.70":"JPEG Lossless SV1","1.2.840.10008.1.2.4.90":"JPEG 2000 Lossless","1.2.840.10008.1.2.4.91":"JPEG 2000"};
const tagStr=(g,e)=>g.toString(16).toUpperCase().padStart(4,"0")+","+e.toString(16).toUpperCase().padStart(4,"0");

function charsetDecoder(cs){
  const parts=String(cs||"").split("\\").map(s=>s.trim()).filter(Boolean),last=parts[parts.length-1]||"";
  try{
    if(/ISO_IR 166|TIS/i.test(last)) return new TextDecoder("windows-874");
    if(/ISO_IR 192/i.test(last)) return new TextDecoder("utf-8");
    if(/ISO_IR 100/i.test(last)) return new TextDecoder("iso-8859-1");
  }catch(_){}
  return new TextDecoder("windows-1252");
}
function decodeValue(st,v,len,vr){
  if(len===0)return{show:"",raw:""};
  const dv=st.dv;
  if(TEXT_VR.has(vr)){
    let s=st.dec.decode(new Uint8Array(st.buf,v,Math.min(len,1024))).replace(/\0/g,"").trim();
    if(vr==="PN")s=s.replace(/\^+/g," ").replace(/=/g," / ").trim();
    return{show:s,raw:s};
  }
  const sz={US:2,SS:2,UL:4,SL:4,FL:4,FD:8,AT:4}[vr];
  if(sz){
    const n=Math.min(Math.floor(len/sz),16),a=[];
    for(let i=0;i<n;i++){const o=v+i*sz;
      a.push(vr==="US"?dv.getUint16(o,true):vr==="SS"?dv.getInt16(o,true):vr==="UL"?dv.getUint32(o,true):vr==="SL"?dv.getInt32(o,true):vr==="FL"?+dv.getFloat32(o,true).toPrecision(7):vr==="FD"?+dv.getFloat64(o,true).toPrecision(10):tagStr(dv.getUint16(o,true),dv.getUint16(o+2,true)))}
    return{show:a.join("\\")+(len/sz>16?" …":""),raw:a[0]};
  }
  return{show:`[ข้อมูลไบนารี ${len.toLocaleString()} ไบต์]`,raw:null};
}
function readDataset(st,p,end,depth){
  const dv=st.dv;
  while(p+8<=end){
    const g=dv.getUint16(p,true),e=dv.getUint16(p+2,true);
    if(g===0xFFFE)return p;
    const key=tagStr(g,e),ex=(g===2)?true:st.explicit;
    let vr,len,hdr;
    if(ex){
      vr=String.fromCharCode(dv.getUint8(p+4),dv.getUint8(p+5));
      if(LONG_VR.has(vr)){len=dv.getUint32(p+8,true);hdr=12}else{len=dv.getUint16(p+6,true);hdr=8}
    }else{len=dv.getUint32(p+4,true);hdr=8;vr=(DICT[key]||["UN"])[0];if(e===0)vr="UL"}
    const v=p+hdr,name=(DICT[key]||[0,"—"])[1];
    if(g===0x7FE0&&e===0x10&&depth===0){
      st.pix={v,len};st.tags.push({tag:key,vr,name,len:len===UNDEF?0:len,val:"[ข้อมูลพิกเซล]",d:depth});return p;
    }
    const isSeq=vr==="SQ"||(len===UNDEF&&vr!=="OB"&&vr!=="OW");
    if(isSeq){
      st.tags.push({tag:key,vr:"SQ",name,len:len===UNDEF?0:len,val:"[ลำดับข้อมูล]",d:depth});
      let q=v;const qend=len===UNDEF?end:Math.min(end,v+len);
      while(q+8<=qend){
        const ig=dv.getUint16(q,true),ie=dv.getUint16(q+2,true),il=dv.getUint32(q+4,true);
        if(ig===0xFFFE&&ie===0xE0DD){q+=8;break}
        if(ig===0xFFFE&&ie===0xE000){
          q+=8;const iend=il===UNDEF?qend:Math.min(qend,q+il);
          q=readDataset(st,q,iend,depth+1);
          if(il===UNDEF&&q+8<=qend&&dv.getUint16(q,true)===0xFFFE&&dv.getUint16(q+2,true)===0xE00D)q+=8;
        }else break;
      }
      p=len===UNDEF?q:v+len;continue;
    }
    if(len===UNDEF||v+len>end){st.truncated=true;return end}
    const{show,raw}=decodeValue(st,v,len,vr);
    st.pos.push([g,e,v,len,vr]);
    st.tags.push({tag:key,vr,name,len,val:show,d:depth});
    if(depth===0){
      st.meta[key]=raw;
      if(key==="0002,0010"){st.ts=String(raw);st.explicit=st.ts!=="1.2.840.10008.1.2"}
      if(key==="0008,0005")st.dec=charsetDecoder(raw);
    }
    p=v+len;
  }
  return p;
}
const num=x=>{const n=parseFloat(String(x).split("\\")[0]);return isNaN(n)?null:n};

/* รวม fragment ของเฟรมแรกในพิกเซลแบบ encapsulated */
function encapFrame(st,m){
  const dv=st.dv,end=st.buf.byteLength,fr=[];let p=st.pix.v;
  while(p+8<=end){
    const g=dv.getUint16(p,true),e=dv.getUint16(p+2,true),l=dv.getUint32(p+4,true);
    if(g!==0xFFFE)break;
    if(e===0xE0DD)break;
    if(e===0xE000){fr.push([p+8,Math.min(l,end-p-8)])}
    p+=8+l;
  }
  fr.shift(); /* ตารางออฟเซ็ตแรก */
  if(!fr.length)throw new Error("ไม่พบข้อมูลภาพที่ถูกบีบอัด");
  const nfr=parseInt(m["0028,0008"])||1,use=nfr>1?[fr[0]]:fr;
  const tot=use.reduce((a,f)=>a+f[1],0),o=new Uint8Array(tot);let k=0;
  for(const[off,l]of use){o.set(new Uint8Array(st.buf,off,l),k);k+=l}
  return o;
}
function parseDicom(buf){
  const dv=new DataView(buf);let p=0;
  const hasPre=buf.byteLength>132&&dv.getUint32(128,false)===0x4449434D;
  let explicit=true;
  if(hasPre)p=132;else if(buf.byteLength>8){const c4=dv.getUint8(4),c5=dv.getUint8(5);explicit=c4>=65&&c4<=90&&c5>=65&&c5<=90}
  const st={dv,buf,explicit,ts:hasPre?"":"1.2.840.10008.1.2",dec:new TextDecoder("windows-1252"),tags:[],meta:{},pix:null,pos:[]};
  readDataset(st,p,buf.byteLength,0);
  const m=st.meta,ts=st.ts;
  if(ts==="1.2.840.10008.1.2.2"||ts==="1.2.840.10008.1.2.1.99")throw new Error("รูปแบบ DICOM นี้ ("+(TS_NAMES[ts]||ts)+") ยังไม่รองรับ");
  if(!st.pix)throw new Error("ไม่พบข้อมูลภาพใน DICOM");
  const compressed=/^1\.2\.840\.10008\.1\.2\.(4|5)/.test(ts)||st.pix.len===UNDEF;
  if(compressed&&/^1\.2\.840\.10008\.1\.2\.4\.(8|9)/.test(ts))throw new Error("DICOM นี้ใช้ "+(TS_NAMES[ts]||ts)+" ซึ่งยังไม่รองรับ (รองรับ RLE, JPEG Baseline/Extended และ JPEG Lossless) – ให้ส่งออกเป็นแบบไม่บีบอัดหรือ PNG");
  const h=m["0028,0010"],w=m["0028,0011"];
  if(!(h>0&&w>0))throw new Error("ไม่พบขนาดภาพ (Rows/Columns)");
  const bits=m["0028,0100"]||16,bs=m["0028,0101"]||bits,pr=m["0028,0103"]||0,spp=m["0028,0002"]||1,planar=m["0028,0006"]||0;
  const slope=num(m["0028,1053"])||1,icpt=num(m["0028,1052"])||0,n=w*h,bpp=bits/8,v=st.pix.v;
  if(bits!==8&&bits!==16)throw new Error("รองรับเฉพาะภาพ 8 หรือ 16 บิต (พบ "+bits+" บิต)");
  const need=n*bpp*spp;
  const out=new Float32Array(n);
  if(compressed){
    const frag=encapFrame(st,m);let plane;
    if(/\.5$/.test(ts))plane=Codecs.decodeRle(frag,w,h,bpp,spp);
    else{
      const j=Codecs.decodeJpeg(frag);
      if(j.w!==w||j.h!==h)throw new Error("ขนาดภาพที่ถอดรหัสไม่ตรงกับ DICOM header");
      plane=j.plane;
    }
    const mask=bs<16?(1<<bs)-1:0xFFFF,sg=1<<(bs-1);
    for(let i=0;i<n;i++){let x=plane[i];if(bits===16||bs>8||spp===1)x&=mask;if(pr&&spp===1&&(x&sg))x-=(1<<bs);out[i]=x*slope+icpt}
  }else{
  if(v+need>buf.byteLength)throw new Error("ข้อมูลพิกเซลไม่ครบ (ไฟล์อาจเสียหาย)");
  if(spp===3&&bits===8){
    const a=new Uint8Array(buf,v,need);
    for(let i=0;i<n;i++){const r=planar?a[i]:a[i*3],g=planar?a[n+i]:a[i*3+1],b=planar?a[2*n+i]:a[i*3+2];out[i]=0.299*r+0.587*g+0.114*b}
  }else if(spp!==1)throw new Error("ภาพสีแบบนี้ยังไม่รองรับ");
  else{
    const raw=buf.slice(v,v+n*bpp);
    if(bits===8){const a=new Uint8Array(raw);for(let i=0;i<n;i++)out[i]=a[i]*slope+icpt}
    else if(pr){const a=new Int16Array(raw);for(let i=0;i<n;i++)out[i]=a[i]*slope+icpt}
    else{const a=new Uint16Array(raw),mask=bs<16?(1<<bs)-1:0xFFFF;for(let i=0;i<n;i++)out[i]=(a[i]&mask)*slope+icpt}
  }
  }
  const psArr=(m["0028,0030"]!=null&&m["0028,0030"]!==""?num(m["0028,0030"]):null)||num(m["0018,1164"])||num(m["0018,7022"])||0;
  const nfr=parseInt(m["0028,0008"])||1;
  return{w,h,data:out,ps:psArr,ei:num(m["0018,1411"]),photometric:String(m["0028,0004"]||"MONOCHROME2"),
    wc:num(m["0028,1050"]),ww:num(m["0028,1051"]),bits,bitsStored:bs,frames:nfr,ts,tags:st.tags,meta:m,dicom:true,raw:buf,pos:st.pos};
}

async function parseBitmap(buf,name){
  const bmp=await createImageBitmap(new Blob([buf])).catch(()=>{throw new Error("เปิดไฟล์ภาพไม่ได้: "+name)});
  const c=document.createElement("canvas");c.width=bmp.width;c.height=bmp.height;
  const x=c.getContext("2d",{willReadFrequently:true});x.drawImage(bmp,0,0);
  const px=x.getImageData(0,0,c.width,c.height).data,out=new Float32Array(c.width*c.height);
  for(let i=0;i<out.length;i++)out[i]=0.299*px[i*4]+0.587*px[i*4+1]+0.114*px[i*4+2];
  return{w:c.width,h:c.height,data:out,ps:0,ei:null,photometric:"MONOCHROME2",wc:null,ww:null,bits:8,tags:[],meta:{},dicom:false};
}
function looksDicom(buf,name){
  if(/\.(dcm|dicom)$/i.test(name))return true;
  if(buf.byteLength>132){const d=new DataView(buf);if(d.getUint32(128,false)===0x4449434D)return true}
  return false;
}
async function readImg(item){
  const{name,buf}=item;
  if(looksDicom(buf,name))return parseDicom(buf);
  if(!/\.(png|jpe?g|bmp|gif|webp)$/i.test(name)){try{return parseDicom(buf)}catch(_){}}
  return parseBitmap(buf,name);
}

/* ---------- ปกปิดข้อมูลผู้ป่วย/บุคลากร/สถาบัน ในไฟล์ DICOM (แก้ค่าในที่เดิม ความยาวคงเดิม) ----------
   คงวันที่ศึกษา ข้อมูลเครื่อง และ UID ไว้ (จำเป็นต่อการตรวจ QC) – ไม่ได้ลบข้อความที่ฝังในพิกเซล */
const ANON_TAGS=new Set(["0010,0010","0010,0020","0010,0030","0010,0032","0010,1000","0010,1001","0010,1005","0010,1010","0010,1020","0010,1030","0010,1040","0010,1060","0010,2154","0010,2160","0010,4000",
  "0008,0050","0008,0080","0008,0081","0008,0090","0008,0092","0008,0094","0008,1010","0008,1040","0008,1048","0008,1050","0008,1052","0008,1060","0008,1070","0008,1072","0020,4000","0032,1032","0032,1033","0040,0006","0040,0001"]);
const ANON_TEXT=new Set(["AE","AS","CS","DA","DS","DT","IS","LO","LT","PN","SH","ST","TM","UC","UR","UT"]);
function anonymizeDicom(raw,pos){
  const out=raw.slice(0),u=new Uint8Array(out);let n=0,priv=0;
  const hex4=x=>x.toString(16).toUpperCase().padStart(4,"0");
  for(const[g,e,v,len,vr]of pos){
    if(g===2||len<=0||len===UNDEF||v+len>u.length)continue;
    const key=hex4(g)+","+hex4(e),isPriv=(g&1)===1;
    if(!ANON_TAGS.has(key)&&!(isPriv&&vr!=="SQ"))continue;
    if(isPriv&&e<0x10)continue; /* private creator element (gggg,00xx) */
    if(isPriv&&isPrivCreator(e))continue;
    const txt=ANON_TEXT.has(vr);
    for(let i=0;i<len;i++)u[v+i]=txt?0x20:0;
    if(key==="0010,0010"){const t="ANONYMOUS";for(let i=0;i<Math.min(len,t.length);i++)u[v+i]=t.charCodeAt(i)}
    else if(key==="0010,0020"){const t="ANON";for(let i=0;i<Math.min(len,t.length);i++)u[v+i]=t.charCodeAt(i)}
    if(isPriv)priv++;else n++;
  }
  return{data:out,fields:n,priv};
}
function isPrivCreator(e){return e>=0x10&&e<=0xFF}
