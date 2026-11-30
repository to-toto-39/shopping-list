declare const process: { env: Record<string, string | undefined> };

const MODEL = 'gemini-3.8-flash';
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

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

  // 混雑(503)時は最大2回まで試行（1.5秒空けて自動リトライ）
  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10000);

    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${apiKey}`,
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

      if (response.status === 503 && attempt === 0) {
        await sleep(1500);
        continue;
      }

      if (response.status === 503 || response.status === 429) {
        return res.status(503).json({
          error: 'ただいまAIが混み合っています。少し時間を空けてからもう一度お試しください。',
        });
      }

      break;
    } catch {
      clearTimeout(timeoutId);
      if (attempt === 0) {
        await sleep(1500);
        continue;
      }
    }
  }

  return res.status(503).json({
    error: 'ただいまAIが混み合っています。少し時間を空けてからもう一度お試しください。',
  });
}