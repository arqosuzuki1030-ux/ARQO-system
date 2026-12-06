import test from 'node:test';
import assert from 'node:assert/strict';
import handler from '../api/voice-token.js';

test('hosted voice checks access before issuing a constrained single-use token', async t => {
  const response = { setHeader() {}, status(code) { this.code=code; return this; }, json(body) { this.body=body; } };
  const request = { method:'POST', headers:{host:'vector.test', origin:'https://vector.test'}, body:{code:'wrong'} };
  // This test file runs in its own Node process. No provider credentials are used.
  Object.assign(process.env,{GEMINI_API_KEY:'fixture',VECTOR_ACCESS_CODE:'owner-fixture',VECTOR_FREE_TIER_CONFIRMED:'false'});
  let payload;
  const fetchMock = t.mock.method(globalThis,'fetch',async (url,options) => {
    assert.match(String(url),/v1alpha\/auth_tokens/);
    payload=JSON.parse(options.body);
    return Response.json({name:'auth_tokens/test'});
  });
  await handler(request,response);assert.equal(response.code,503);
  process.env.VECTOR_FREE_TIER_CONFIRMED='true';
  await handler(request,response);assert.equal(response.code,401);
  assert.equal(fetchMock.mock.callCount(),0);
  request.body.code='owner-fixture';
  await handler(request,response);assert.equal(response.code,200);
  assert.deepEqual(response.body,{model:'models/gemini-3.8-live',token:'auth_tokens/test'});
  assert.equal(payload.uses,1);
  assert.equal(payload.bidiGenerateContentSetup.model,response.body.model);
  assert.deepEqual(payload.bidiGenerateContentSetup.generationConfig.responseModalities,['AUDIO']);
  assert.ok(Date.parse(payload.expireTime)-Date.parse(payload.newSessionExpireTime)===240000);
  fetchMock.mock.mockImplementation(()=>Promise.resolve(Response.json({error:{code:429,message:'quota'}},{status:429})));
  await handler(request,response);assert.equal(response.code,429);
});
