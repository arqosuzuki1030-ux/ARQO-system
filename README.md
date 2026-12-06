# VECTOR — ARQO Internal Intelligence

日本語のリアルタイム音声対話用のローカルアプリ。Node.js 24 以上と、マイク付きの Chrome または Edge を使用します。

## 起動

1. プロジェクト直下で `npm ci` を実行します。
2. `.env.example` を `.env` にコピーします。Google AI Studio でプロジェクトの請求が未設定であり、使用するモデルに無料の Live API 割当があることを確認します。そのプロジェクトのキーを `GEMINI_API_KEY` に設定し、`VECTOR_FREE_TIER_CONFIRMED=true` にします。アプリから請求状態を照会する機能はありません。無料枠の入力は製品改善に使われる場合があるため、機密情報や個人情報は話さないでください。
3. `npm start` を実行し、同じマシンのブラウザで http://localhost:3000 を開きます。マイクを押し、使用を許可して日本語で話します。再生途中でも話しかけられます。マイクを再度押すかホームを押すと停止します。.env を変更した場合はサーバーを再起動します。

接続は Gemini Developer API の `gemini-3.8-live` に固定しています。キーは Node サーバーのみで使用します。割当超過やエラーでセッションは終了します。再試行は手動です。最大5分、同時に1セッションです。

[Google AI Studio](https://aistudio.google.com/api-keys) · [公式料金表](https://ai.google.dev/gemini-api/docs/pricing) · [無料枠の利用条件](https://ai.google.dev/gemini-api/terms) · [Google 公式 Live API サンプル](https://github.com/google-gemini/cookbook/blob/main/quickstarts/Get_started_LiveAPI.ipynb)

## 音声と画面

AudioWorklet がマイク入力を 16 kHz モノラル PCM16 の20 ms単位で中継します。Gemini の 24 kHz 音声を Web Audio で再生し、自動音声区間検出による割り込み通知で再生中と予約済みの音を破棄します。マイクの入力はスピーカーに流しません。音声は保存しません。

Three.js の回転する多層ワイヤーフレームと独立した Canvas の波形が、入出力の実測音量に反応します。THINKING は入力の発声終了から推定した応答待ち表示です。SPEAKING は再生信号の音量に連動します。報告カードは次段階です。

## 検証

`npm test` でローカルの中継・エラー処理を検証できます。実機確認は無料枠のキーで接続し、「日本語で三つ数えて」と話します。返答中に「二つで止めて」と話し、先の音声が止まり、新しい返答を聞けることを確認します。最後にマイクを押し、録音終了と STANDBY への復帰を確認します。

### Vercelで画面を表示する

`npm run build` で画面と描画用モジュールを `dist/` に出力します。Vercel のビルド設定は `vercel.json` に含まれています。回転するコアと波形は静的配信で動作します。音声対話には上記の `npm start` で起動するローカル中継が必要です。
