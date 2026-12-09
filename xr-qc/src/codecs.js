/* ตัวถอดรหัสภาพ DICOM แบบบีบอัด: RLE Lossless, JPEG Baseline/Extended (8/12 บิต), JPEG Lossless (SV1 และ predictor 1-7)
   เขียนเองทั้งหมด ไม่พึ่งไลบรารีภายนอก ผลลัพธ์เป็นระนาบเทา (Uint16Array) */
const Codecs=(()=>{
const ZZ=[0,1,8,16,9,2,3,10,17,24,32,25,18,11,4,5,12,19,26,33,40,48,41,34,27,20,13,6,7,14,21,28,35,42,49,56,57,50,43,36,29,22,15,23,30,37,44,51,58,59,52,45,38,31,39,46,53,60,61,54,47,55,62,63];
const COS=(()=>{const t=new Float64Array(64);for(let x=0;x<8;x++)for(let u=0;u<8;u++)t[x*8+u]=(u===0?Math.SQRT1_2:1)*Math.cos((2*x+1)*u*Math.PI/16)/2;return t})();
function buildHuff(counts,syms){
  const look=new Int32Array(65536);let code=0,k=0;
  for(let l=1;l<=16;l++){
    for(let i=0;i<counts[l-1];i++){const sym=syms[k++],lo=code<<(16-l),hi=(code+1)<<(16-l);for(let j=lo;j<hi&&j<65536;j++)look[j]=(l<<8)|sym;code++}
    code<<=1;
  }
  return look;
}
function decodeJpeg(u8){
  let p=2;if(u8[0]!==0xFF||u8[1]!==0xD8)throw new Error("ไม่ใช่ข้อมูล JPEG");
  const q=[],hdc=[],hac=[];let F=null,ri=0,sos=null;
  while(p<u8.length){
    if(u8[p]!==0xFF){p++;continue}
    let m=u8[p+1];if(m===0xFF){p++;continue}
    p+=2;if(m===0xD8||m===0x01||(m>=0xD0&&m<=0xD7))continue;if(m===0xD9)break;
    const len=(u8[p]<<8)|u8[p+1],end=p+len;let o=p+2;
    if(m===0xDB){while(o<end){const pq=u8[o]>>4,tq=u8[o]&15;o++;const t=new Int32Array(64);for(let i=0;i<64;i++){t[ZZ[i]]=pq?((u8[o]<<8)|u8[o+1]):u8[o];o+=pq?2:1}q[tq]=t}}
    else if(m===0xC4){while(o<end){const tc=u8[o]>>4,th=u8[o]&15;o++;const counts=u8.subarray(o,o+16);o+=16;let n=0;for(let i=0;i<16;i++)n+=counts[i];const syms=u8.subarray(o,o+n);o+=n;(tc?hac:hdc)[th]=buildHuff(counts,syms)}}
    else if(m===0xC0||m===0xC1||m===0xC3){
      F={lossless:m===0xC3,P:u8[o],Y:(u8[o+1]<<8)|u8[o+2],X:(u8[o+3]<<8)|u8[o+4],comps:[]};const nf=u8[o+5];o+=6;
      for(let i=0;i<nf;i++){F.comps.push({id:u8[o],h:u8[o+1]>>4,v:u8[o+1]&15,tq:u8[o+2]});o+=3}
    }
    else if(m===0xC2||(m>=0xC5&&m<=0xCF&&m!==0xC8&&m!==0xCC))throw new Error("JPEG ชนิดนี้ (Progressive/Arithmetic/JPEG-LS/JPEG 2000) ยังไม่รองรับ");
    else if(m===0xDD){ri=(u8[o]<<8)|u8[o+1]}
    else if(m===0xDA){
      const ns=u8[o++],sc=[];for(let i=0;i<ns;i++){sc.push({cs:u8[o],td:u8[o+1]>>4,ta:u8[o+1]&15});o+=2}
      sos={sc,ss:u8[o],se:u8[o+1],al:u8[o+2]&15};p=end;break;
    }
    p=end;
  }
  if(!F||!sos)throw new Error("ข้อมูล JPEG ไม่ครบ");
  /* แยกข้อมูล entropy ออกเป็นช่วง restart และถอด byte-stuffing */
  const buf=new Uint8Array(u8.length-p),starts=[0];let n=0;
  for(let i=p;i<u8.length;i++){
    const b=u8[i];
    if(b===0xFF){const c=u8[i+1];if(c===0){buf[n++]=0xFF;i++}else if(c>=0xD0&&c<=0xD7){starts.push(n);i++}else if(c===0xFF){continue}else break}
    else buf[n++]=b;
  }
  starts.push(n);
  let seg=0,pos=0,segEnd=0,bb=0,bc=0;
  const setSeg=i=>{seg=i;pos=starts[i]||0;segEnd=starts[i+1]===undefined?n:starts[i+1];bb=0;bc=0};
  const fill=()=>{while(bc<=24){bb=(bb<<8)|(pos<segEnd?buf[pos++]:0);bc+=8}};
  const bits=k=>{if(k===0)return 0;fill();const v=(bb>>>(bc-k))&((1<<k)-1);bc-=k;return v};
  const sym=t=>{fill();const e=t[(bb>>>(bc-16))&0xFFFF];if(!e)throw new Error("ข้อมูล JPEG เสียหาย");bc-=e>>8;return e&255};
  const ext=(v,s)=>v<(1<<(s-1))?v-(1<<s)+1:v;
  const {X,Y,P}=F;
  if(F.lossless){
    if(F.comps.length!==1)throw new Error("JPEG Lossless หลายองค์ประกอบสียังไม่รองรับ");
    const dc=hdc[sos.sc[0].td],pt=sos.al,Ss=sos.ss,out=new Uint16Array(X*Y);setSeg(0);
    const init=1<<(P-pt-1);let cnt=0,rst=true;
    for(let y=0;y<Y;y++)for(let x=0;x<X;x++){
      if(ri&&cnt===ri){setSeg(seg+1);cnt=0;rst=true}
      const s=sym(dc);const diff=s===0?0:s===16?32768:ext(bits(s),s);
      const i=y*X+x;let pr;
      if(rst){pr=init;rst=false}
      else if(y===0)pr=out[i-1]>>pt;
      else if(x===0)pr=out[i-X]>>pt;
      else{const a=out[i-1]>>pt,b=out[i-X]>>pt,c=out[i-X-1]>>pt;
        pr=Ss===1?a:Ss===2?b:Ss===3?c:Ss===4?a+b-c:Ss===5?a+((b-c)>>1):Ss===6?b+((a-c)>>1):Ss===7?(a+b)>>1:a}
      out[i]=(((pr+diff)&0xFFFF)<<pt)&0xFFFF;cnt++;
    }
    return{w:X,h:Y,prec:P,plane:out};
  }
  /* Baseline / Extended sequential */
  const comps=F.comps,nc=comps.length,ns=sos.sc.length;
  if(ns!==nc&&nc>1)throw new Error("JPEG หลายสแกนยังไม่รองรับ");
  let hmax=1,vmax=1;comps.forEach(c=>{hmax=Math.max(hmax,c.h);vmax=Math.max(vmax,c.v)});
  const single=nc===1;if(single){comps[0].h=1;comps[0].v=1;hmax=1;vmax=1}
  const mcux=Math.ceil(X/(8*hmax)),mcuy=Math.ceil(Y/(8*vmax));
  comps.forEach((c,i)=>{c.pw=mcux*c.h*8;c.ph=mcuy*c.v*8;c.pl=new Uint16Array(c.pw*c.ph);c.pred=0;c.td=sos.sc[i].td;c.ta=sos.sc[i].ta});
  const maxv=(1<<P)-1,shift=1<<(P-1),blk=new Float64Array(64),tmp=new Float64Array(64);
  setSeg(0);let cnt=0;
  for(let my=0;my<mcuy;my++)for(let mx=0;mx<mcux;mx++){
    if(ri&&cnt===ri){setSeg(seg+1);cnt=0;comps.forEach(c=>c.pred=0)}
    for(const c of comps){
      const qt=q[c.tq],dct=hdc[c.td],act=hac[c.ta];
      for(let by=0;by<c.v;by++)for(let bx=0;bx<c.h;bx++){
        blk.fill(0);
        const s=sym(dct);c.pred+=s===0?0:ext(bits(s),s);blk[0]=c.pred*qt[0];
        let nz=0;
        for(let k=1;k<64;){
          const rs=sym(act),r=rs>>4,sz=rs&15;
          if(sz===0){if(r===15){k+=16;continue}break}
          k+=r;if(k>63)break;
          blk[ZZ[k]]=ext(bits(sz),sz)*qt[ZZ[k]];nz=1;k++;
        }
        const ox=(mx*c.h+bx)*8,oy=(my*c.v+by)*8;
        if(!nz){const v=Math.min(maxv,Math.max(0,Math.round(blk[0]/8+shift)));for(let y=0;y<8;y++){const r=(oy+y)*c.pw+ox;for(let x=0;x<8;x++)c.pl[r+x]=v}}
        else{
          for(let v=0;v<8;v++)for(let x=0;x<8;x++){let a=0;for(let u=0;u<8;u++)a+=COS[x*8+u]*blk[v*8+u];tmp[v*8+x]=a}
          for(let x=0;x<8;x++)for(let y=0;y<8;y++){let a=0;for(let v=0;v<8;v++)a+=COS[y*8+v]*tmp[v*8+x];
            c.pl[(oy+y)*c.pw+ox+x]=Math.min(maxv,Math.max(0,Math.round(a+shift)))}
        }
      }
    }
    cnt++;
  }
  const c0=comps[0],out=new Uint16Array(X*Y);
  for(let y=0;y<Y;y++)out.set(c0.pl.subarray(y*c0.pw,y*c0.pw+X),y*X);
  return{w:X,h:Y,prec:P,plane:out,ncomp:nc};
}
function decodeRle(u8,w,h,bps,spp){
  const dv=new DataView(u8.buffer,u8.byteOffset,u8.byteLength),nseg=dv.getUint32(0,true),n=w*h,segs=[];
  if(nseg<1||nseg>15)throw new Error("ข้อมูล RLE ไม่ถูกต้อง");
  for(let s=0;s<nseg;s++){
    const o=dv.getUint32(4+s*4,true),out=new Uint8Array(n);let i=o,k=0;
    while(k<n&&i<u8.length){
      const c=u8[i++]<<24>>24;
      if(c>=0){const l=c+1;for(let j=0;j<l&&k<n;j++)out[k++]=u8[i++]}
      else if(c!==-128){const l=1-c,b=u8[i++];for(let j=0;j<l&&k<n;j++)out[k++]=b}
    }
    segs.push(out);
  }
  const res=new Uint16Array(n);
  if(spp===1){
    if(bps===1&&segs.length>=1)for(let i=0;i<n;i++)res[i]=segs[0][i];
    else if(bps===2&&segs.length>=2)for(let i=0;i<n;i++)res[i]=(segs[0][i]<<8)|segs[1][i];
    else throw new Error("โครงสร้าง RLE ไม่ตรงกับภาพ");
  }else if(spp===3&&bps===1&&segs.length>=3){
    for(let i=0;i<n;i++)res[i]=Math.round(0.299*segs[0][i]+0.587*segs[1][i]+0.114*segs[2][i]);
  }else throw new Error("โครงสร้าง RLE ไม่ตรงกับภาพ");
  return res;
}
return{decodeJpeg,decodeRle};
})();
if(typeof module!=="undefined")module.exports=Codecs;
