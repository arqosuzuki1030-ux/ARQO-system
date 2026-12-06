import { animate } from './visual.js';
const mic=document.querySelector('#mic'),message=document.querySelector('#message');
const status=document.querySelector('#status');
let session=null;
function state(name){
  if(status.textContent!==name) status.textContent=name;
  mic.setAttribute('aria-pressed',String(!!session));
  mic.title=session?'音声会話を停止':'音声会話を開始';mic.setAttribute('aria-label',mic.title);
}
function notice(text=''){message.textContent=text;message.hidden=!text;}
function flush(s){
  for(const source of s.sources){source.onended=null;source.stop();source.disconnect();}
  s.sources.clear();s.next=0;
}
function stop(s,reason=''){
  if(!s || session!==s)return;
  session=null;clearTimeout(s.timeout);flush(s);
  s.socket?.close();s.stream?.getTracks().forEach(track=>track.stop());
  s.worklet?.disconnect();
  for(const ctx of [s.input,s.output])ctx?.close().catch(()=>{});
  state('STANDBY');notice(reason);
}
function meter(analyser){
  const values=new Float32Array(analyser.fftSize);
  return ()=>{analyser.getFloatTimeDomainData(values);let sum=0;for(const n of values)sum+=n*n;return Math.sqrt(sum/values.length)};
}
function play(s,b64){
  if(s.output.state!=='running')throw Error('音声出力が停止しています。ブラウザの再生設定を確認してください。');
  const bytes=Uint8Array.from(atob(b64),c=>c.charCodeAt(0));
  const samples=new DataView(bytes.buffer),buffer=s.output.createBuffer(1,bytes.length/2,24000);
  const channel=buffer.getChannelData(0);
  for(let i=0;i<channel.length;i++)channel[i]=samples.getInt16(i*2,true)/32768;
  if(s.next-s.output.currentTime>15)throw Error('再生が遅延したため停止しました。');
  const source=s.output.createBufferSource();source.buffer=buffer;source.connect(s.speaker);s.sources.add(source);
  const start=Math.max(s.output.currentTime,s.next);source.start(start);s.next=start+buffer.duration;
  source.onended=()=>{s.sources.delete(source);source.disconnect()};
}
async function capture(s){
  if(!navigator.mediaDevices?.getUserMedia)throw Error('マイクを利用できません。localhost のChromeまたはEdgeで開いてください。');
  const stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true}});
  if(s!==session){stream.getTracks().forEach(t=>t.stop());return}
  s.stream=stream;
  stream.getAudioTracks()[0].onended=()=>stop(s,'マイクが切断されました。');
  await s.input.audioWorklet.addModule('/capture.js');
  if(s!==session)return;
  const src=s.input.createMediaStreamSource(stream),an=s.input.createAnalyser();an.fftSize=512;
  src.connect(an);s.micLevel=meter(an);
  s.worklet=new AudioWorkletNode(s.input,'vector-capture',{numberOfOutputs:0});
  src.connect(s.worklet);
  s.worklet.port.onmessage=({data})=>{
    if(session!==s || s.socket.readyState!==WebSocket.OPEN)return;
    if(s.socket.bufferedAmount>64000)return stop(s,'音声の送信が遅延したため停止しました。');
    s.socket.send(data);
  };
  s.ready=true;clearTimeout(s.timeout);notice();state('LISTENING');
}
function describe(err){
  if(err.name==='NotAllowedError')return 'マイクまたは音声再生が許可されていません。サイトの権限を確認してください。';
  if(err.name==='NotFoundError')return 'マイクが見つかりません。入力機器を接続してください。';
  return err.message || '音声を開始できませんでした。';
}
async function start(){
  if(location.protocol!=='http:' || !['localhost','127.0.0.1'].includes(location.hostname)){
    notice('音声対話はローカル版で利用できます。npm start で起動し、localhost:3000 を開いてください。');
    return;
  }
  const s={sources:new Set(),next:0,lastVoice:0,thinking:0};session=s;state('CONNECTING');notice();
  s.timeout=setTimeout(()=>stop(s,'接続またはマイクの許可がタイムアウトしました。'),45000);
  try{
    s.output=new AudioContext();s.input=new AudioContext({sampleRate:16000});
    await Promise.all([s.output.resume(),s.input.resume()]);if(session!==s)return;
    s.speaker=s.output.createAnalyser();s.speaker.fftSize=512;s.speaker.connect(s.output.destination);s.outLevel=meter(s.speaker);
    for(const ctx of [s.output,s.input])ctx.onstatechange=()=>{if(session===s && ctx.state!=='running')stop(s,'音声が中断されました。マイクを押して再接続してください。')};
    s.socket=new WebSocket('ws://'+location.host+'/voice');
    s.socket.onerror=()=>stop(s,'音声サーバーに接続できません。起動状態を確認してください。');
    s.socket.onclose=()=>stop(s,'通信が切断されました。マイクを押して再接続してください。');
    s.socket.onmessage=async event=>{
      if(session!==s)return;
      try{
        const msg=JSON.parse(event.data);
        if(msg.error)return stop(s,msg.error);
        if(msg.ready)await capture(s);
        if(msg.interrupted){flush(s);s.thinking=0;s.lastVoice=0;state('LISTENING')}
        if(msg.audio){s.thinking=0;play(s,msg.audio)}
        if(msg.turnComplete){s.thinking=0;s.lastVoice=0}
      }catch(e){stop(s,describe(e))}
    };
  }catch(e){stop(s,describe(e))}
}
mic.onclick=()=>session?stop(session):start();
document.querySelector('.home').onclick=()=>{if(session)stop(session);else notice()};
window.addEventListener('pagehide',()=>stop(session));
animate(()=>{
  const s=session;if(!s?.ready)return 0;
  const input=s.micLevel(),out=s.sources.size?s.outLevel():0,now=performance.now();
  if(input>.014){s.lastVoice=now;s.thinking=0}
  else if(s.lastVoice && now-s.lastVoice>400){s.lastVoice=0;s.thinking=now+10000}
  state(out>.0003?'SPEAKING':s.thinking>now?'THINKING':'LISTENING');
  return Math.max(input,out);
});
