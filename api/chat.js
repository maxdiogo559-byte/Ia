export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-OpenRouter-Key');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método não permitido.' });

  const key = process.env.OPENROUTER_API_KEY || req.headers['x-openrouter-key'];
  if (!key) return res.status(503).json({ error: 'OpenRouter não configurado. Adicione OPENROUTER_API_KEY no servidor ou uma chave nas configurações.' });

  const body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body)) return res.status(400).json({ error: 'Corpo da requisição inválido.' });
  if (typeof body.model !== 'string' || body.model.length > 160) return res.status(400).json({ error: 'Modelo inválido.' });
  if (!Array.isArray(body.messages) || body.messages.length < 1 || body.messages.length > 80) return res.status(400).json({ error: 'Histórico de mensagens inválido.' });
  if (!body.messages.every(m => m && ['system','user','assistant'].includes(m.role) && (typeof m.content === 'string' || Array.isArray(m.content)))) return res.status(400).json({ error: 'Formato de mensagem inválido.' });
  const maxTokens = Number(body.max_tokens ?? 3000);
  const temperature = Number(body.temperature ?? 0.7);
  const topP = Number(body.top_p ?? 1);
  if (!Number.isFinite(maxTokens) || maxTokens < 1 || maxTokens > 12000 || !Number.isFinite(temperature) || temperature < 0 || temperature > 2 || !Number.isFinite(topP) || topP <= 0 || topP > 1) {
    return res.status(400).json({ error: 'Parâmetros de geração fora dos limites permitidos.' });
  }
  try {
    const upstream = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', 'HTTP-Referer': 'https://veloce-ai-maxdiogo559-byte.vercel.app', 'X-Title': 'Veloce AI' },
      body: JSON.stringify({ ...body, max_tokens: maxTokens, temperature, top_p: topP }),
      signal: AbortSignal.timeout(120000)
    });
    res.status(upstream.status);
    res.setHeader('Content-Type', upstream.headers.get('content-type') || 'application/json');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    if (!upstream.body) return res.end();
    const reader = upstream.body.getReader();
    req.on('close', () => reader.cancel().catch(() => {}));
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (!res.write(Buffer.from(value))) await new Promise(resolve => res.once('drain', resolve));
    }
    res.end();
  } catch (error) {
    const timedOut = error?.name === 'TimeoutError' || error?.name === 'AbortError';
    if (!res.headersSent) res.status(timedOut ? 504 : 502).json({ error: timedOut ? 'O provedor demorou demais para responder. Tente novamente.' : 'Falha temporária ao conectar ao provedor de IA.' });
    else res.end();
  }
}
