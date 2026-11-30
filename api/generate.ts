declare const process: { env: Record<string, string | undefined> };

// 混雑時に自動で切り替えるモデルの優先順位
const MODELS = [
  'gemini-3.8-flash',
  'gemini-2.5-flash-lite',
  'gemini-2.0-flash',
];

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { prompt } = req.body || {};
  if (!prompt || typeof prompt !== 'string') {
    return res.status(400).json({ error: 'イベント内容を入力してください' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'APIキーが設定されていません' });
  }

  const systemPrompt = `あなたはイベントの買い出しリストを作成するアシスタントです。
ユーザーの入力（例：「たこパ 6人」「1泊2日のスノボ旅行 4人」など）に合わせて、必要な買い出し・持ち物リストを6〜10個提案してください。
分量や個数の目安が分かるものはカッコ書きで入れてください（例：「たこ焼き粉（2袋）」「紙皿・割り箸（10セット）」）。

必ず以下のJSON配列形式のみで出力してください：
[
  { "name": "アイテム名（目安量）", "category": "food" },
  { "name": "アイテム名（目安量）", "category": "gear" }
]
※ categoryは飲食物なら "food"、備品・道具・消耗品なら "gear" にしてください。`;

  let lastStatus = 500;

  for (const model of MODELS) {
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [
              {
                parts: [{ text: `${systemPrompt}\n\nユーザーの入力: ${prompt}` }],
              },
            ],
            generationConfig: {
              responseMimeType: 'application/json',
            },
          }),
        }
      );

      if (response.ok) {
        const data = await response.json();
        const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
        const items = JSON.parse(text || '[]');
        return res.status(200).json({ items });
      }

      lastStatus = response.status;
      // 503(混雑) や 404(モデル非対応) の場合は次のモデルを試す
      if (response.status === 503 || response.status === 404 || response.status === 429) {
        continue;
      }

      break;
    } catch {
      continue;
    }
  }

  if (lastStatus === 503 || lastStatus === 429) {
    return res.status(503).json({
      error: 'ただいまAIが混み合っています。少し時間を空けてからもう一度お試しください。',
    });
  }

  return res.status(500).json({ error: 'リストの生成に失敗しました。もう一度お試しください。' });
}