export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método não permitido.' });
  const key = process.env.GEMINI_API_KEY;
  if (!key) return res.status(503).json({ error: 'Nano Banana não configurado. Adicione GEMINI_API_KEY nas variáveis de ambiente da Vercel.' });
  const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
  if (!prompt || prompt.length > 4000) return res.status(400).json({ error: 'Descreva a imagem em até 4.000 caracteres.' });
  const model = 'gemini-3.1-flash-image';
  try {
    const upstream = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent?key=' + encodeURIComponent(key), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { responseModalities: ['TEXT', 'IMAGE'], imageConfig: { aspectRatio: '1:1' } }
      }),
      signal: AbortSignal.timeout(120000)
    });
    const data = await upstream.json();
    if (!upstream.ok) {
      const detail = data?.error?.message || 'O Google não conseguiu gerar a imagem.';
      return res.status(upstream.status).json({ error: detail.slice(0, 300) });
    }
    const parts = data?.candidates?.[0]?.content?.parts || [];
    const imagePart = parts.find(part => part.inlineData?.data);
    const textPart = parts.find(part => part.text)?.text || '';
    if (!imagePart) return res.status(502).json({ error: textPart || 'O modelo não retornou uma imagem. Tente descrever de outra forma.' });
    return res.status(200).json({ image: imagePart.inlineData.data, mimeType: imagePart.inlineData.mimeType || 'image/png', text: textPart });
  } catch (error) {
    const timeout = error?.name === 'TimeoutError' || error?.name === 'AbortError';
    return res.status(timeout ? 504 : 502).json({ error: timeout ? 'A geração demorou demais. Tente novamente.' : 'Falha ao conectar ao serviço de imagens do Google.' });
  }
}
