import { createHash, timingSafeEqual } from 'node:crypto';
import { GoogleGenAI } from '@google/genai';
import { model, instruction } from '../lib/live-config.js';

function digest(text) {
  return createHash('sha256').update(text).digest();
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'POSTで接続を開始してください。' });
  }
  if (req.headers.origin !== 'https://' + req.headers.host) {
    return res.status(403).json({ error: 'VECTORの公開URLから接続してください。' });
  }
  const { GEMINI_API_KEY, VECTOR_ACCESS_CODE, VECTOR_FREE_TIER_CONFIRMED } = process.env;
  if (!GEMINI_API_KEY || !VECTOR_ACCESS_CODE || VECTOR_FREE_TIER_CONFIRMED !== 'true') {
    return res.status(503).json({ error: 'VercelのProduction環境でキー・無料枠確認・アクセスコードを設定し、再デプロイしてください。' });
  }
  const code = req.body?.code;
  if (typeof code !== 'string' || !timingSafeEqual(digest(code), digest(VECTOR_ACCESS_CODE))) {
    return res.status(401).json({ error: 'アクセスコードを確認してください。' });
  }
  const now = Date.now();
  try {
    const ai = new GoogleGenAI({ apiKey: GEMINI_API_KEY, vertexai: false, httpOptions: { apiVersion: 'v1alpha', timeout: 12000 } });
    const token = await ai.authTokens.create({ config: {
      uses: 1,
      newSessionExpireTime: new Date(now + 60000).toISOString(),
      expireTime: new Date(now + 300000).toISOString(),
      liveConnectConstraints: { model, config: { responseModalities: ['AUDIO'], systemInstruction: instruction } }
    } });
    if (!token.name?.startsWith('auth_tokens/')) throw new Error('Invalid token response');
    return res.status(200).json({ token: token.name, model: 'models/' + model });
  } catch (error) {
    if (error.status === 429) return res.status(429).json({ error: '無料枠の割当を超えたため停止しました。' });
    return res.status(502).json({ error: 'Geminiに接続できません。APIキーと対象モデルの無料割当を確認してください。' });
  }
}
