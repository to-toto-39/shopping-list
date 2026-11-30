declare const process: { env: Record<string, string | undefined> };

// 試行するモデル（古い2.x系を外し、現行の軽量系を試す）
const MODELS = [
  'gemini-3.8-flash',
  'gemini-3.8-flash-lite',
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
ユーザーの入力に合わせて、必要な買い出し・持ち物リストを6〜10個提案してください。
分量や個数の目安が分かるものはカッコ書きで入れてください。
必ず以下のJSON配列形式のみで出力してください：
[
  { "name": "アイテム名（目安量）", "category": "food" },
  { "name": "アイテム名（目安量）", "category": "gear" }
]
※ categoryは飲食物なら "food"、備品・道具・消耗品なら "gear" にしてください。`;

  const errors: string[] = [];

  for (const model of MODELS) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10000); // 10秒でタイムアウト

    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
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

      clearTimeout(timeoutId);

      if (response.ok) {
        const data = await response.json();
        const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
        const items = JSON.parse(text || '[]');
        return res.status(200).json({ items });
      }

      errors.push(`${model}: ${response.status}`);
    } catch (err: any) {
      clearTimeout(timeoutId);
      errors.push(`${model}: ${err.name === 'AbortError' ? 'タイムアウト(10秒)' : '通信エラー'}`);
    }
  }

  return res.status(503).json({
    error: `生成できませんでした（詳細: ${errors.join(' / ')}）`,
  });
}