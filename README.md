# Veloce AI

Aplicativo Android construído com React, TypeScript, Vite e Capacitor.

## APK automático
Cada envio para a branch `main` inicia o GitHub Actions. Ao terminar, abra **Actions → Build Android APK → Artifacts** e baixe `veloce-ai-debug-apk`.

## Desenvolvimento
```bash
npm install
npm run dev
npm run build
```

## Estado atual
A interface inicial e o fluxo local de conversa estão implementados. As respostas ainda são demonstrativas: para IA real, é necessário configurar um backend seguro e um provedor de IA. Chaves de API não devem ser colocadas no aplicativo.
