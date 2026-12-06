import http from 'node:http';
import { model, instruction } from './lib/live-config.js';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import WebSocket, { WebSocketServer } from 'ws';
import { HttpsProxyAgent } from 'https-proxy-agent';

const upstream = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent';
const setup = {
  model: 'models/' + model,
  generationConfig: { responseModalities: ['AUDIO'] },
  systemInstruction: { parts: [{ text: instruction }] }
};
const files = new Map(['index.html','style.css','app.js','visual.js','capture.js'].map(f => ['/'+f,'public/'+f]));
files.set('/', 'public/index.html');
for (const name of ['three.module.js','three.core.js']) files.set('/'+name, 'node_modules/three/build/'+name);
const mime = { html: 'text/html', css: 'text/css', js: 'text/javascript' };
const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
function connect(key) {
  return new WebSocket(upstream, { headers: { 'x-goog-api-key': key }, agent: proxy ? new HttpsProxyAgent(proxy) : undefined, handshakeTimeout: 12000 });
}
export function createServer({ key = process.env.GEMINI_API_KEY, confirmed = process.env.VECTOR_FREE_TIER_CONFIRMED === 'true', dial = connect } = {}) {
  const server = http.createServer(async (req,res) => {
    const file = files.get(req.url);
    if (!file || req.method !== 'GET') { res.writeHead(404).end(); return; }
    try {
      const body = await readFile(new URL(file,import.meta.url));
      res.writeHead(200, { 'Content-Type': mime[file.split('.').pop()]+'; charset=utf-8', 'X-Content-Type-Options':'nosniff' }).end(body);
    } catch { res.writeHead(500).end(); }
  });
  const sessions = new WebSocketServer({ noServer:true, maxPayload:8192, perMessageDeflate:false });
  server.on('upgrade',(req,socket,head) => {
    const port = server.address().port;
    if (req.url !== '/voice' || !['localhost','127.0.0.1'].some(host => req.headers.host === host+':'+port && req.headers.origin === 'http://'+req.headers.host)) {
      socket.destroy(); return;
    }
    sessions.handleUpgrade(req,socket,head,client => sessions.emit('connection',client));
  });
  sessions.on('connection', client => {
    let remote, ready = false, ended = false;
    const send = msg => { if (client.readyState === WebSocket.OPEN) client.send(JSON.stringify(msg)); };
    const timer = setTimeout(()=>end('5分間のセッションが終了しました。'),300000);
    const handshake = setTimeout(()=>end('Geminiへの接続がタイムアウトしました。'),18000);
    function end(reason) {
      if (ended) return;
      ended = true;
      clearTimeout(timer); clearTimeout(handshake);
      if (reason) send({ error: reason });
      client.close(); remote?.terminate();
    }
    client.on('error',()=>end()); client.on('close',()=>end());
    if (!key) return end('サーバーの .env に無料枠の GEMINI_API_KEY を設定してください。');
    if (!confirmed) return end('請求未設定と無料枠を確認し、.env の VECTOR_FREE_TIER_CONFIRMED を true にしてください。');
    if (sessions.clients.size > 1) return end('別の音声セッションが使用中です。');
    remote = dial(key);
    remote.on('open',()=>remote.send(JSON.stringify({setup})));
    remote.on('message',data=>{
      try {
        const msg = JSON.parse(data);
        if (msg.error) return end(failure(msg.error.code, msg.error.status));
        if (msg.setupComplete) { ready = true; clearTimeout(handshake); send({ready:true}); }
        const content = msg.serverContent;
        if (!content) return;
        if (content.interrupted) { send({interrupted:true}); return; }
        for (const part of content.modelTurn?.parts || []) {
          const audio = part.inlineData;
          if (!part.thought && audio?.mimeType?.startsWith('audio/pcm') && audio.data) send({audio:audio.data});
        }
        if (content.turnComplete) send({turnComplete:true});
      } catch { end('Geminiからの応答を処理できませんでした。'); }
    });
    remote.on('error',err=>end(failure(0,err.message)));
    remote.on('close',(code,reason)=>end(failure(code,reason.toString())));
    client.on('message',(data,binary)=>{
      if (!ready || ended || !binary || !data.length || data.length % 2 || remote.readyState !== WebSocket.OPEN) return;
      if (remote.bufferedAmount > 64000) return end('通信が遅延したため停止しました。');
      remote.send(JSON.stringify({realtimeInput:{audio:{mimeType:'audio/pcm;rate=16000',data:data.toString('base64')}}}));
    });
  });
  return server;
}
function failure(code,detail='') {
  const error = code+' '+detail;
  if (/429|quota|resource.exhausted/i.test(error)) return '無料枠の割当を超えたため停止しました。';
  if (/401|403|1008|permission|api.key/i.test(error)) return 'Geminiが接続を拒否しました。キー、無料枠の利用権限、モデルへのアクセスを確認してください。';
  return 'Geminiとの接続が終了しました。通信環境と無料枠でのモデル提供状況を確認してください。';
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  createServer().listen(3000,'127.0.0.1',()=>console.log('VECTOR http://localhost:3000'));
}
