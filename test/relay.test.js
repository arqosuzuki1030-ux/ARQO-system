import test from 'node:test';
import assert from 'node:assert/strict';
import { once,EventEmitter } from 'node:events';
import WebSocket from 'ws';
import { createServer } from '../server.js';

async function open(t,opts){
  const server=createServer(opts).listen(0,'127.0.0.1');
  await once(server,'listening');
  const host='127.0.0.1:'+server.address().port;
  const client=new WebSocket('ws://'+host+'/voice',{origin:'http://'+host});
  const messages=EventEmitter.on(client,'message');
  t.after(()=>{client.terminate();server.close()});
  return {client,next:async()=>JSON.parse((await messages.next()).value[0])};
}
for(const [name,key,confirmed,expected] of [
  ['missing key','',true,/GEMINI_API_KEY/],['unconfirmed billing','test',false,/無料枠/]
]){
  test(name,async t=>{
    const {next}=await open(t,{key,confirmed,dial:()=>assert.fail('unexpected upstream connection')});
    assert.match((await next()).error,expected);
  });
}
test('Gemini setup, PCM relay, interruption and quota stop',async t=>{
  const upstream=new EventEmitter(),sent=[];let connects=0;
  Object.assign(upstream,{readyState:1,send:data=>{sent.push(JSON.parse(data));upstream.emit('sent')},terminate:()=>{}});
  const {client,next}=await open(t,{key:'fixture',confirmed:true,dial:()=>{connects++;return upstream}});
  await once(client,'open');
  upstream.emit('open');
  assert.equal(sent[0].setup.model,'models/gemini-3.8-live');
  const reply=obj=>upstream.emit('message',JSON.stringify(obj));
  reply({setupComplete:{}});assert.deepEqual(await next(),{ready:true});
  const uploaded=once(upstream,'sent');client.send(Buffer.alloc(640,1));await uploaded;
  assert.deepEqual(sent[1].realtimeInput.audio,{mimeType:'audio/pcm;rate=16000',data:Buffer.alloc(640,1).toString('base64')});
  reply({serverContent:{modelTurn:{parts:[{inlineData:{mimeType:'audio/pcm;rate=24000',data:'AAA='}}]}}});
  assert.deepEqual(await next(),{audio:'AAA='});
  reply({serverContent:{interrupted:true}});assert.deepEqual(await next(),{interrupted:true});
  reply({serverContent:{turnComplete:true}});assert.deepEqual(await next(),{turnComplete:true});
  reply({error:{code:429}});assert.match((await next()).error,/割当/);assert.equal(connects,1);
});
