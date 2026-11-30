declare const process: { env: Record<string, string | undefined> };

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

  try {
    const systemPrompt = `あなたはイベントの買い出しリストを作成するアシスタントです。
ユーザーの入力（例：「たこパ 6人」「1泊2日のスノボ旅行 4人」など）に合わせて、必要な買い出し・持ち物リストを6〜10個提案してください。
分量や個数の目安が分かるものはカッコ書きで入れてください（例：「たこ焼き粉（2袋）」「紙皿・割り箸（10セット）」）。

必ず以下のJSON配列形式のみで出力してください：
[
  { "name": "アイテム名（目安量）", "category": "food" },
  { "name": "アイテム名（目安量）", "category": "gear" }
]
※ categoryは飲食物なら "food"、備品・道具・消耗品なら "gear" にしてください。`;

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent?key=${apiKey}`,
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

    if (!response.ok) {
      const errorText = await response.text();
      return res.status(500).json({ error: `Gemini APIエラー: ${errorText}` });
    }

    const data = await response.json();
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
    const items = JSON.parse(text || '[]');

    return res.status(200).json({ items });
  } catch (error) {
    return res.status(500).json({ error: 'リストの生成に失敗しました' });
  }
}