# Veloce AI

Aplicativo Android e web construído com React, TypeScript, Vite e Capacitor.

## Recursos
- Conversas com streaming via OpenRouter (requer `OPENROUTER_API_KEY` no servidor ou chave individual configurada no app).
- Exportação real de apresentações em PowerPoint (`.pptx`) a partir da resposta estruturada em slides.
- Leitura de documentos Word `.docx` via Mammoth.
- Leitura de planilhas `.xlsx` e `.xls`, incluindo todas as abas.
- OCR local no navegador/aplicativo com Tesseract.js (português e inglês).
- Geração de imagens Nano Banana via Gemini 3.1 Flash Image.

## Variáveis de ambiente da Vercel
Configure em **Project → Settings → Environment Variables**:
- `OPENROUTER_API_KEY` — necessário para respostas de chat sem chave individual.
- `GEMINI_API_KEY` — necessário para geração Nano Banana.

Crie uma chave Gemini no [Google AI Studio](https://aistudio.google.com/apikey). A chave fica somente no servidor; nunca a coloque no código do frontend ou no APK. O uso está sujeito à disponibilidade, cotas e preços da conta Google.

## APK automático
Cada envio para a branch `main` inicia o GitHub Actions. Ao terminar, abra **Actions → Build Android APK → Artifacts** e baixe `veloce-ai-debug-apk`.

## Desenvolvimento
```bash
npm install
npm run dev
npm run build
```

## Observações técnicas
- O PPTX é gerado no dispositivo a partir da resposta da IA. Para melhor diagramação, solicite títulos Markdown para cada slide e tópicos curtos.
- DOCX extrai texto corrido; layouts e elementos visuais complexos não são preservados.
- XLSX converte todas as abas em CSV textual para análise pelo modelo; fórmulas são lidas como valores conforme o parser.
- OCR é executado no dispositivo e pode baixar os dados de idioma do Tesseract na primeira execução.
- Nano Banana usa a rota serverless `/api/generate-image` e o modelo `gemini-3.1-flash-image`.
