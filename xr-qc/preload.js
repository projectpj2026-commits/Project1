'use strict';
const {contextBridge,ipcRenderer}=require('electron');
let version='';
ipcRenderer.invoke('app-version').then(v=>{version=v});
contextBridge.exposeInMainWorld('api',{
  openFiles:kind=>ipcRenderer.invoke('open-files',kind),
  saveFile:opts=>ipcRenderer.invoke('save-file',opts),
  savePdf:name=>ipcRenderer.invoke('save-pdf',name),
  print:()=>ipcRenderer.invoke('print'),
  onMenu:cb=>ipcRenderer.on('menu',(_e,a)=>cb(a)),
  onFiles:cb=>ipcRenderer.on('open-files',(_e,f)=>cb(f)),
  logError:t=>ipcRenderer.send('log-error',String(t)),
  ready:()=>ipcRenderer.send('renderer-ready'),
  getVersion:()=>ipcRenderer.invoke('app-version'),
  get version(){return version}
});
