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
  session=null;clearTimeout(s.timeout);clearTimeout(s.limit);s.abort.abort();flush(s);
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
  if(!navigator.mediaDevices?.getUserMedia)throw Error('マイクを利用できません。マイク対応のブラウザで開いてください。');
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
    if(s.hosted){
      const pcm=btoa(String.fromCharCode(...new Uint8Array(data)));
      s.socket.send(JSON.stringify({realtimeInput:{audio:{mimeType:'audio/pcm;rate=16000',data:pcm}}}));
    }else s.socket.send(data);
  };
  s.ready=true;clearTimeout(s.timeout);notice();state('LISTENING');
}
function describe(err){
  if(err.name==='NotAllowedError')return 'マイクまたは音声再生が許可されていません。サイトの権限を確認してください。';
  if(err.name==='NotFoundError')return 'マイクが見つかりません。入力機器を接続してください。';
  return err.message || '音声を開始できませんでした。';
}
const hosted = location.protocol === 'https:';
const access = document.querySelector('#access');
const codeInput = document.querySelector('#code');

async function start(code){
  const s={sources:new Set(),next:0,lastVoice:0,thinking:0,hosted,abort:new AbortController()};
  session=s;state('CONNECTING');notice();
  s.timeout=setTimeout(()=>stop(s,'接続またはマイクの許可がタイムアウトしました。'),45000);
  try{
    s.output=new AudioContext();s.input=new AudioContext({sampleRate:16000});
    await Promise.all([s.output.resume(),s.input.resume()]);if(session!==s)return;
    s.speaker=s.output.createAnalyser();s.speaker.fftSize=512;s.speaker.connect(s.output.destination);s.outLevel=meter(s.speaker);
    for(const ctx of [s.output,s.input])ctx.onstatechange=()=>{if(session===s && ctx.state!=='running')stop(s,'音声が中断されました。マイクを押して再接続してください。')};
    if(hosted){
      const response=await fetch('/api/voice-token',{
        method:'POST',cache:'no-store',signal:s.abort.signal,
        headers:{'Content-Type':'application/json'},body:JSON.stringify({code})
      });
      const result=await response.json();
      if(session!==s)return;
      if(!response.ok)throw Error(result.error || '音声トークンを取得できませんでした。');
      const endpoint=new URL('wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1alpha.GenerativeService.BidiGenerateContentConstrained');
      endpoint.searchParams.set('access_token',result.token);
      s.socket=new WebSocket(endpoint);
      s.socket.binaryType='arraybuffer';
      s.socket.onopen=()=>{
        if(session!==s)return;
        s.socket.send(JSON.stringify({setup:{model:result.model}}));
        s.limit=setTimeout(()=>stop(s,'5分間のセッションが終了しました。'),300000);
      };
    }else s.socket=new WebSocket('ws://'+location.host+'/voice');
    s.socket.onerror=()=>stop(s,'音声サーバーに接続できません。起動状態を確認してください。');
    s.socket.onclose=event=>stop(s,/quota|429|RESOURCE_EXHAUSTED/i.test(event.reason)
      ? '無料枠の割当を超えたため停止しました。' : '通信が切断されました。マイクを押して再接続してください。');
    s.socket.onmessage=async event=>{
      if(session!==s)return;
      try{
        const msg=JSON.parse(typeof event.data==='string'?event.data:new TextDecoder().decode(event.data));
        if(hosted){
          if(msg.error)return stop(s,msg.error.code===429?'無料枠の割当を超えたため停止しました。':'Geminiが音声接続を拒否しました。設定を確認してください。');
          if(msg.setupComplete)await capture(s);
          if(session!==s)return;
          const content=msg.serverContent;
          if(!content)return;
          if(content.interrupted){flush(s);s.thinking=0;s.lastVoice=0;state('LISTENING');return}
          for(const part of content.modelTurn?.parts || []){
            if(!part.thought && part.inlineData?.mimeType?.startsWith('audio/pcm')){
              s.thinking=0;play(s,part.inlineData.data);
            }
          }
          if(content.turnComplete){s.thinking=0;s.lastVoice=0}
          return;
        }
        if(msg.error)return stop(s,msg.error);
        if(msg.ready)await capture(s);
        if(msg.interrupted){flush(s);s.thinking=0;s.lastVoice=0;state('LISTENING')}
        if(msg.audio){s.thinking=0;play(s,msg.audio)}
        if(msg.turnComplete){s.thinking=0;s.lastVoice=0}
      }catch(e){stop(s,describe(e))}
    };
  }catch(e){stop(s,describe(e))}
}
mic.onclick=()=>{
  if(session)return stop(session);
  if(!hosted)return start();
  access.returnValue='';access.showModal();codeInput.focus();
};
access.addEventListener('close',()=>{
  const code=codeInput.value;codeInput.value='';
  if(access.returnValue==='connect' && !session)start(code);
});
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
