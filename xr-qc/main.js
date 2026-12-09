'use strict';
const {app,BrowserWindow,Menu,dialog,ipcMain}=require('electron');
const path=require('path');
const fs=require('fs');
const updater=require('./updater');

let win=null,rendererReady=false,pending=[];

/* ---------- บันทึกข้อผิดพลาด + กันโปรแกรมล้ม ---------- */
function logPath(){try{return path.join(app.getPath('userData'),'xrqc-error.log')}catch(e){return null}}
function logErr(t){
  try{const p=logPath();if(!p)return;
    try{if(fs.statSync(p).size>512*1024)fs.renameSync(p,p+'.old')}catch(e){}
    fs.appendFileSync(p,'['+new Date().toISOString()+'] '+t+'\n')}catch(e){}
}
process.on('uncaughtException',e=>{logErr('main uncaught: '+(e&&e.stack||e))});
process.on('unhandledRejection',e=>{logErr('main rejection: '+(e&&e.stack||e))});

/* ---------- ไฟล์ที่ส่งมากับการเปิดโปรแกรม (ดับเบิลคลิก .dcm) ---------- */
function argFiles(argv){
  const skip=app.isPackaged?1:2;
  return argv.slice(skip).filter(a=>a&&!a.startsWith('-')&&fs.existsSync(a)&&fs.statSync(a).isFile());
}
function readFiles(paths){
  const out=[];
  for(const p of paths){try{out.push({name:path.basename(p),data:fs.readFileSync(p)})}catch(e){}}
  return out;
}
function deliver(paths){
  const files=readFiles(paths);if(!files.length)return;
  if(win&&rendererReady){win.webContents.send('open-files',files);if(win.isMinimized())win.restore();win.focus()}
  else pending.push(...files);
}

/* ---------- เปิดแอพเดียว (ดับเบิลคลิกไฟล์ที่สองจะส่งเข้าหน้าต่างเดิม) ---------- */
if(!app.requestSingleInstanceLock()){app.quit()}
else{
  app.on('second-instance',(_e,argv)=>deliver(argFiles(argv)));
  app.on('open-file',(e,p)=>{e.preventDefault();deliver([p])});
  app.whenReady().then(()=>{createWindow();buildMenu();updater.init({getWin:()=>win,log:logErr});updater.checkQuiet();pending.push(...readFiles(argFiles(process.argv)))});
  app.on('window-all-closed',()=>{app.quit()});
}

function createWindow(){
  win=new BrowserWindow({
    width:1480,height:920,minWidth:1180,minHeight:720,show:false,
    backgroundColor:'#0a2540',title:'XR QC Workstation',
    icon:path.join(__dirname,'build','icon.png'),
    webPreferences:{preload:path.join(__dirname,'preload.js'),contextIsolation:true,nodeIntegration:false,sandbox:true,spellcheck:false}
  });
  win.once('ready-to-show',()=>win.show());
  win.loadFile(path.join(__dirname,'src','index.html'));
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  win.webContents.on('will-navigate',e=>e.preventDefault());
  win.on('closed',()=>{win=null;rendererReady=false});
  win.webContents.on('render-process-gone',(_e,d)=>{
    logErr('render-process-gone: '+JSON.stringify(d));
    const r=dialog.showMessageBoxSync(win,{type:'error',buttons:['เปิดหน้าต่างใหม่','ปิดโปรแกรม'],defaultId:0,title:'XR QC Workstation',
      message:'หน้าต่างโปรแกรมหยุดทำงาน ('+d.reason+')',detail:'ค่าที่กรอกและการวัดบนภาพถูกบันทึกอัตโนมัติไว้แล้ว จะกู้คืนให้เมื่อเปิดใหม่ (ต้องเปิดไฟล์ภาพซ้ำเพื่อให้การวัดกลับมา)'});
    if(r===0){rendererReady=false;win.reload()}else app.quit();
  });
  win.on('unresponsive',()=>{
    logErr('window unresponsive');
    const r=dialog.showMessageBoxSync(win,{type:'warning',buttons:['รอต่อ','เปิดใหม่'],defaultId:0,title:'XR QC Workstation',message:'โปรแกรมไม่ตอบสนอง',detail:'อาจกำลังอ่านไฟล์ขนาดใหญ่ – เลือก "รอต่อ" ก่อน ถ้ายังค้างค่อยเลือก "เปิดใหม่"'});
    if(r===1){rendererReady=false;win.reload()}
  });
}
const send=a=>()=>{if(win)win.webContents.send('menu',a)};
function buildMenu(){
  const tpl=[
    {label:'ไฟล์',submenu:[
      {label:'เปิดภาพ DICOM / รูปภาพ…',accelerator:'CmdOrCtrl+O',click:send('open')},
      {type:'separator'},
      {label:'เปิดเซสชัน…',click:send('loadSession')},
      {label:'บันทึกเซสชัน…',accelerator:'CmdOrCtrl+S',click:send('saveSession')},
      {label:'เริ่มรอบตรวจใหม่ (คง baseline)',click:send('newRound')},
      {type:'separator'},
      {label:'บันทึกรายงานเป็น PDF…',accelerator:'CmdOrCtrl+Shift+P',click:send('pdf')},
      {label:'พิมพ์รายงาน…',accelerator:'CmdOrCtrl+P',click:send('print')},
      {type:'separator'},
      {label:'ออกจากโปรแกรม',role:'quit'}]},
    {label:'มุมมอง',submenu:[
      {label:'1) วัดจากภาพ',accelerator:'CmdOrCtrl+1',click:send('tab1')},
      {label:'2) คำนวณ + ภาพประกอบ',accelerator:'CmdOrCtrl+2',click:send('tab2')},
      {label:'3) รายงานผล',accelerator:'CmdOrCtrl+3',click:send('tab3')},
      {label:'4) คู่มือ SOP',accelerator:'CmdOrCtrl+4',click:send('tab4')},
      {type:'separator'},
      {label:'ภาพพอดีหน้าจอ',click:send('fit')},
      {role:'togglefullscreen',label:'เต็มหน้าจอ'},
      ...(app.isPackaged?[]:[{type:'separator'},{role:'toggleDevTools',label:'เครื่องมือนักพัฒนา'}])]},
    {label:'ช่วยเหลือ',submenu:[{label:'ตรวจสอบอัปเดต…',click:()=>updater.checkManual()},{label:'เกี่ยวกับโปรแกรม',click:send('about')}]}
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(tpl));
}

/* ---------- IPC ---------- */
ipcMain.on('renderer-ready',()=>{
  rendererReady=true;
  if(pending.length&&win){win.webContents.send('open-files',pending);pending=[]}
});
ipcMain.handle('open-files',async(_e,kind)=>{
  const filters=kind==='json'
    ?[{name:'ไฟล์ JSON',extensions:['json']},{name:'ทุกไฟล์',extensions:['*']}]
    :[{name:'DICOM / รูปภาพ',extensions:['dcm','dicom','png','jpg','jpeg','bmp']},{name:'ทุกไฟล์ (รวม DICOM ที่ไม่มีนามสกุล)',extensions:['*']}];
  const r=await dialog.showOpenDialog(win,{title:kind==='json'?'เลือกไฟล์ JSON':'เลือกภาพ',properties:kind==='json'?['openFile']:['openFile','multiSelections'],filters});
  if(r.canceled)return[];
  return readFiles(r.filePaths);
});
async function writeWithDialog(name,filters,bytes){
  const r=await dialog.showSaveDialog(win,{defaultPath:path.join(app.getPath('documents'),name),filters});
  if(r.canceled||!r.filePath)return{ok:false};
  fs.writeFileSync(r.filePath,bytes);
  return{ok:true,path:r.filePath};
}
ipcMain.handle('save-file',async(_e,{name,filters,data})=>{
  const bytes=typeof data==='string'?Buffer.from(data,'utf8'):Buffer.from(data);
  return writeWithDialog(String(name||'file'),filters,bytes);
});
ipcMain.handle('save-pdf',async(_e,name)=>{
  const pdf=await win.webContents.printToPDF({printBackground:true,preferCSSPageSize:true});
  return writeWithDialog(String(name||'report.pdf'),[{name:'เอกสาร PDF',extensions:['pdf']}],pdf);
});
ipcMain.handle('print',async()=>new Promise(res=>{win.webContents.print({silent:false,printBackground:true},ok=>res(ok))}));
ipcMain.on('log-error',(_e,t)=>logErr('renderer: '+t));
ipcMain.handle('app-version',()=>app.getVersion());
