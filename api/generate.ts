declare const process: { env: Record<string, string | undefined> };

const SYSTEM_PROMPT = `あなたはイベントの買い出しリストを作成するアシスタントです。
ユーザーの入力に合わせて、必要な買い出し・持ち物リストを6〜10個提案してください。
分量や個数の目安が分かるものはカッコ書きで入れてください（例：「たこ焼き粉（2袋）」）。
必ず以下のJSON形式のみで出力してください：
{
  "items": [
    { "name": "アイテム名（目安量）", "category": "food" },
    { "name": "アイテム名（目安量）", "category": "gear" }
  ]
}
※ categoryは飲食物なら "food"、備品・道具・消耗品なら "gear" にしてください。`;

async function generateWithGroq(prompt: string, apiKey: string) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 8000);

  try {
    const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      signal: controller.signal,
      body: JSON.stringify({
        model: 'openai/gpt-oss-20b',
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: `ユーザーの入力: ${prompt}` },
        ],
        response_format: { type: 'json_object' },
      }),
    });

    if (!response.ok) return null;
    const data = await response.json();
    const text = data.choices?.[0]?.message?.content;
    const parsed = JSON.parse(text || '{}');
    return Array.isArray(parsed.items) ? parsed.items : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeoutId);
  }
}

async function generateWithGemini(prompt: string, apiKey: string) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 8000);

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ parts: [{ text: `${SYSTEM_PROMPT}\n\nユーザーの入力: ${prompt}` }] }],
          generationConfig: { responseMimeType: 'application/json' },
        }),
      }
    );

    if (!response.ok) return null;
    const data = await response.json();
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
    const parsed = JSON.parse(text || '{}');
    return Array.isArray(parsed.items) ? parsed.items : Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeoutId);
  }
}

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { prompt } = req.body || {};
  if (!prompt || typeof prompt !== 'string') {
    return res.status(400).json({ error: 'イベント内容を入力してください' });
  }

  const groqKey = process.env.GROQ_API_KEY;
  const geminiKey = process.env.GEMINI_API_KEY;

  // 1. まずGroqで生成を試みる
  if (groqKey) {
    const items = await generateWithGroq(prompt, groqKey);
    if (items && items.length > 0) {
      return res.status(200).json({ items });
    }
  }

  // 2. Groqが失敗したらGeminiにフォールバック
  if (geminiKey) {
    const items = await generateWithGemini(prompt, geminiKey);
    if (items && items.length > 0) {
      return res.status(200).json({ items });
    }
  }

  return res.status(503).json({
    error: 'ただいまAIが混み合っています。少し時間を空けてからもう一度お試しください。',
  });
}