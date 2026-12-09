'use strict';
/* ระบบอัปเดตอัตโนมัติ (ผ่าน GitHub Releases) – ที่อยู่ที่เช็กอัปเดตตั้งใน package.json > build.publish ที่เดียว
   ส่งไปเซิร์ฟเวอร์เฉพาะ "เลขเวอร์ชัน" ไม่ส่งภาพหรือข้อมูลผู้ป่วย */
const {app,dialog}=require('electron');

let autoUpdater=null,getWin=()=>null,log=()=>{},manual=false,downloading=false,ready=false;

function init(opts){
  getWin=opts.getWin;log=opts.log||log;
  // โหมดพัฒนา (npm start) และรุ่น portable ไม่รองรับอัปเดตอัตโนมัติ
  if(!app.isPackaged||process.env.PORTABLE_EXECUTABLE_DIR)return false;
  try{({autoUpdater}=require('electron-updater'))}catch(e){log('updater load: '+e.message);return false}
  autoUpdater.autoDownload=false;            // ถามผู้ใช้ก่อนโหลด
  autoUpdater.autoInstallOnAppQuit=true;     // ถ้าโหลดแล้วแต่ยังไม่กดติดตั้ง จะติดตั้งตอนปิดโปรแกรม
  autoUpdater.logger={info:m=>log('upd: '+m),warn:m=>log('upd warn: '+m),error:m=>log('upd error: '+m),debug(){}};

  autoUpdater.on('update-available',async info=>{
    const r=await dialog.showMessageBox(getWin(),{type:'info',buttons:['ดาวน์โหลดและติดตั้ง','ไว้ทีหลัง'],defaultId:0,cancelId:1,
      title:'มีเวอร์ชันใหม่',message:'มี XR QC Workstation เวอร์ชัน '+info.version+' (ปัจจุบัน '+app.getVersion()+')',
      detail:'ระหว่างดาวน์โหลดยังใช้งานต่อได้ ข้อมูลที่กรอกและการวัดจะถูกบันทึกอัตโนมัติ'});
    if(r.response===0){downloading=true;autoUpdater.downloadUpdate().catch(e=>fail(e))}
  });
  autoUpdater.on('update-not-available',()=>{
    if(manual)dialog.showMessageBox(getWin(),{type:'info',buttons:['ตกลง'],title:'ตรวจสอบอัปเดต',message:'คุณใช้เวอร์ชันล่าสุดแล้ว ('+app.getVersion()+')'});
    manual=false;
  });
  autoUpdater.on('download-progress',p=>{const w=getWin();if(w)w.setProgressBar(p.percent/100)});
  autoUpdater.on('update-downloaded',async info=>{
    downloading=false;ready=true;const w=getWin();if(w)w.setProgressBar(-1);
    const r=await dialog.showMessageBox(w,{type:'question',buttons:['รีสตาร์ทและติดตั้งเลย','ติดตั้งตอนปิดโปรแกรม'],defaultId:0,cancelId:1,
      title:'พร้อมติดตั้ง',message:'ดาวน์โหลดเวอร์ชัน '+info.version+' เสร็จแล้ว',detail:'ถ้ากำลังตรวจงานอยู่ ให้บันทึกเซสชันก่อน แล้วเลือก "ติดตั้งตอนปิดโปรแกรม" ได้'});
    if(r.response===0)autoUpdater.quitAndInstall();
  });
  autoUpdater.on('error',e=>fail(e));
  return true;
}
function fail(e){
  downloading=false;const w=getWin();if(w)w.setProgressBar(-1);
  log('update error: '+(e&&e.stack||e));
  if(manual)dialog.showMessageBox(w,{type:'warning',buttons:['ตกลง'],title:'ตรวจสอบอัปเดต',message:'ตรวจสอบอัปเดตไม่สำเร็จ',detail:'ตรวจสอบการเชื่อมต่ออินเทอร์เน็ต หรือลองใหม่ภายหลัง'});
  manual=false;
}
/* เช็กเงียบ ๆ ตอนเปิดโปรแกรม – ถ้าไม่มีเน็ตก็ไม่รบกวนผู้ใช้ */
function checkQuiet(){if(autoUpdater&&!downloading&&!ready)setTimeout(()=>autoUpdater.checkForUpdates().catch(e=>fail(e)),4000)}
/* เช็กจากเมนู ช่วยเหลือ > ตรวจสอบอัปเดต */
function checkManual(){
  manual=true;
  if(!autoUpdater){manual=false;dialog.showMessageBox(getWin(),{type:'info',buttons:['ตกลง'],title:'ตรวจสอบอัปเดต',message:'รุ่นนี้ไม่รองรับอัปเดตอัตโนมัติ',detail:'ใช้ได้เฉพาะรุ่นติดตั้ง (XR-QC-Setup) – รุ่น Portable และโหมดพัฒนาให้โหลดไฟล์ใหม่เอง'});return}
  if(ready){autoUpdater.quitAndInstall();return}
  if(downloading){dialog.showMessageBox(getWin(),{type:'info',buttons:['ตกลง'],message:'กำลังดาวน์โหลดเวอร์ชันใหม่อยู่'});return}
  autoUpdater.checkForUpdates().catch(e=>fail(e));
}
module.exports={init,checkQuiet,checkManual};
