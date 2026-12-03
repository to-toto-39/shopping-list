type Env = {
  GROQ_API_KEY?: string;
  GEMINI_API_KEY?: string;
};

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
    const data = (await response.json()) as any;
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
    const data = (await response.json()) as any;
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
    const parsed = JSON.parse(text || '{}');
    return Array.isArray(parsed.items) ? parsed.items : Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeoutId);
  }
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export async function onRequest(context: { request: Request; env: Env }) {
  const { request, env } = context;

  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  let body: any = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const prompt = body?.prompt;
  if (!prompt || typeof prompt !== 'string') {
    return jsonResponse({ error: 'イベント内容を入力してください' }, 400);
  }

  const groqKey = env.GROQ_API_KEY;
  const geminiKey = env.GEMINI_API_KEY;

  // 1. まずGroqで生成を試みる
  if (groqKey) {
    const items = await generateWithGroq(prompt, groqKey);
    if (items && items.length > 0) {
      return jsonResponse({ items }, 200);
    }
  }

  // 2. Groqが失敗したらGeminiにフォールバック
  if (geminiKey) {
    const items = await generateWithGemini(prompt, geminiKey);
    if (items && items.length > 0) {
      return jsonResponse({ items }, 200);
    }
  }

  return jsonResponse(
    { error: 'ただいまAIが混み合っています。少し時間を空けてからもう一度お試しください。' },
    503
  );
}