// 文迹 · 桌面版主进程（雏形）
// 只做三件事：定数据目录、开窗口、把界面加载起来。
// 进度暂存在 localStorage（userData 已指到程序旁的“数据”目录，换机可整目录带走）。

const { app, BrowserWindow, Menu, shell, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');
const https = require('https');

function postJSON(target, headers, body){
  return new Promise((resolve, reject) => {
    let u;
    try{ u = new URL(target); }catch(e){ return reject(new Error('接口地址格式不对')); }
    if(u.protocol !== 'https:' && u.protocol !== 'http:') return reject(new Error('只支持 http/https 接口'));
    const lib = u.protocol === 'https:' ? https : http;
    const req = lib.request(u, {
      method:'POST',
      headers: Object.assign({'Content-Type':'application/json','Content-Length':Buffer.byteLength(body)}, headers || {})
    }, res => {
      let data = '';
      res.on('data', d => { data += d; });
      res.on('end', () => resolve({status:res.statusCode || 0, body:data}));
    });
    req.setTimeout(60000, () => req.destroy(new Error('AI 请求超时（60 秒）')));
    req.on('error', reject);
    req.end(body);
  });
}

// v0.5 全屏独占切换
ipcMain.handle('win-fullscreen', async () => {
  if(!win) return false;
  const next = !win.isFullScreen();
  win.setFullScreen(next);
  return next;
});
ipcMain.handle('win-is-fullscreen', async () => !!(win && win.isFullScreen()));

// v0.6 标题栏随主题换色
ipcMain.handle('win-titlebar', async (_ev, dark) => {
  if(!win || typeof win.setTitleBarOverlay !== 'function') return false;
  try{
    win.setTitleBarOverlay(dark
      ? { color:'#171614', symbolColor:'#B8AF9C', height:34 }
      : { color:'#F6F0E2', symbolColor:'#5B5446', height:34 });
    return true;
  }catch(e){ return false; }
});

ipcMain.handle('ai-chat', async (_ev, payload) => {
  try{
    const p = payload || {};
    if(!/^https?:\/\//i.test(p.endpoint || '')) throw new Error('接口地址必须以 http:// 或 https:// 开头');
    if(!p.model) throw new Error('没有填模型名');
    if(!p.key) throw new Error('没有填 API Key');
    if(!Array.isArray(p.messages) || !p.messages.length) throw new Error('请求内容为空');
    const body = JSON.stringify({
      model: p.model,
      messages: p.messages,
      temperature: (typeof p.temperature === 'number' ? p.temperature : 0.2),
      stream: false
    });
    const r = await postJSON(p.endpoint, {'Authorization':'Bearer ' + p.key}, body);
    let data;
    try{ data = JSON.parse(r.body); }catch(e){ throw new Error('接口返回的不是 JSON（HTTP ' + r.status + '）'); }
    if(r.status < 200 || r.status >= 300){
      return {error:(data && data.error && data.error.message) ? data.error.message : ('接口返回 HTTP ' + r.status)};
    }
    const content = (data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content)
      || (data.choices && data.choices[0] && data.choices[0].text) || '';
    if(!content) return {error:'模型没有返回文本内容'};
    return {content, model:(data.model || p.model)};
  }catch(e){
    return {error:(e && e.message) ? e.message : 'AI 请求失败'};
  }
});

function resolveDataDir(){
  try{
    if(app.isPackaged){
      const exeDir = path.dirname(app.getPath('exe'));
      const d = path.join(exeDir, '..', '数据');
      fs.mkdirSync(d, { recursive:true });
      return d;
    }
  }catch(e){}
  try{
    const d = path.join(__dirname, '..', '..', '数据');
    fs.mkdirSync(d, { recursive:true });
    return d;
  }catch(e){}
  return path.join(app.getPath('appData'), '文迹');
}
const DATA_DIR = resolveDataDir();
try{ app.setPath('userData', path.join(DATA_DIR, '_cache')); }catch(e){}

let win = null;
function createWindow(){
  win = new BrowserWindow({
    width:1320, height:900, minWidth:1060, minHeight:700,
    title:'文迹',
    backgroundColor:'#F6F0E2',
    // v0.6 标题栏与正文同色：隐藏系统默认白条，用 overlay 画同色标题栏 + 墨棕窗口按钮
    titleBarStyle:'hidden',
    titleBarOverlay:{ color:'#F6F0E2', symbolColor:'#5B5446', height:34 },
    autoHideMenuBar:true,
    show:false,
    icon: path.join(__dirname, 'app', 'icon.ico'),
    webPreferences:{
      contextIsolation:true,
      nodeIntegration:false,
      spellcheck:false,
      preload: path.join(__dirname, 'preload.js')
    }
  });
  win.loadFile(path.join(__dirname, 'app', 'index.html'));
  win.once('ready-to-show', () => { win.show(); });
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action:'deny' };
  });
  win.webContents.on('before-input-event', (e, input) => {
    if(input.key === 'F12' && input.type === 'keyDown') win.webContents.toggleDevTools();
    if(input.key === 'F5' && input.type === 'keyDown') win.reload();
  });
  win.on('closed', () => { win = null; });
}

if(!app.requestSingleInstanceLock()){ app.quit(); }
else{
  app.on('second-instance', () => {
    if(win){ if(win.isMinimized()) win.restore(); win.focus(); }
  });
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    createWindow();
    app.on('activate', () => { if(BrowserWindow.getAllWindows().length === 0) createWindow(); });
  });
  app.on('window-all-closed', () => { if(process.platform !== 'darwin') app.quit(); });
}
