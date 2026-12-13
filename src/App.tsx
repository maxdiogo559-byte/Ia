import { useEffect, useMemo, useRef, useState } from 'react';
import { Camera as NativeCamera, CameraResultType, CameraSource } from '@capacitor/camera';
import { SpeechRecognition } from '@capacitor-community/speech-recognition';
import { TextToSpeech } from '@capacitor-community/text-to-speech';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import pdfWorker from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import mammoth from 'mammoth/mammoth.browser';
import * as XLSX from 'xlsx';
import pptxgen from 'pptxgenjs';
import { createWorker } from 'tesseract.js';
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorker;
import { ideaCategories } from './ideas';
import { Menu, Plus, MessageSquare, Search, Paperclip, Mic, ArrowUp, Sparkles, Globe, Code2, FileText, Settings, PanelLeftClose, X, Volume2, LoaderCircle, Camera, Copy, Download, Trash2, Sun, Moon, Pencil, SquarePen, Image as ImageIcon, SlidersHorizontal } from 'lucide-react';

type Attachment = { name: string; type: string; text?: string; dataUrl?: string };
type Message = { role: 'user' | 'assistant'; text: string; image?: string };
type Chat = { id: string; title: string; messages: Message[]; updatedAt: number; pinned?: boolean; favorite?: boolean; archived?: boolean };
type AdvancedSettings = { temperature:number; maxTokens:number; topP:number; timeout:number; systemPrompt:string; memory:boolean; contextWindow:number; maxFileMb:number; readMode:'fast'|'detailed'; slideStyle:string; slideCount:number; language:string };
const DEFAULT_SETTINGS: AdvancedSettings = { temperature:0.7, maxTokens:3000, topP:1, timeout:60000, systemPrompt:'Você é o Veloce AI, um assistente útil e cuidadoso. Responda em português brasileiro, com clareza e honestidade.', memory:true, contextWindow:20, maxFileMb:20, readMode:'detailed', slideStyle:'Moderno', slideCount:8, language:'pt-BR' };
const DEFAULT_MODEL = 'openrouter/free';
const API_ENDPOINT = 'https://veloce-ai-maxdiogo559-byte.vercel.app/api/chat';

export default function App() {
  const [chats, setChats] = useState<Chat[]>(() => { try { return JSON.parse(localStorage.getItem('veloce-chats') || '[]'); } catch { return []; } });
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [prompt, setPrompt] = useState('');
  const [menu, setMenu] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [apiKey, setApiKey] = useState(() => localStorage.getItem('veloce-openrouter-key') || '');
  const [keyDraft, setKeyDraft] = useState(apiKey);
  const [model, setModel] = useState(() => localStorage.getItem('veloce-model') || DEFAULT_MODEL);
  const [modelDraft, setModelDraft] = useState(model);
  const [theme, setTheme] = useState(() => localStorage.getItem('veloce-theme') || 'dark');
  const [showArchived, setShowArchived] = useState(false);
  const [editingChat, setEditingChat] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [showFavorites, setShowFavorites] = useState(false);
  const [fontSize, setFontSize] = useState(() => Number(localStorage.getItem('veloce-font-size') || 14));
  const [advanced, setAdvanced] = useState<AdvancedSettings>(() => { try { return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem('veloce-settings') || '{}') }; } catch { return DEFAULT_SETTINGS; } });
  const [advancedDraft, setAdvancedDraft] = useState<AdvancedSettings>(advanced);
  const [mode, setMode] = useState('chat');
  const [aborter, setAborter] = useState<AbortController | null>(null);
  const [ideasOpen, setIdeasOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [attachment, setAttachment] = useState<Attachment | null>(null);
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const settingsFileRef = useRef<HTMLInputElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => { localStorage.setItem('veloce-chats', JSON.stringify(chats.slice(0, 60))); }, [chats]);
  useEffect(() => { const handler=(e:KeyboardEvent)=>{ if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();setMenu(true);window.setTimeout(()=>searchRef.current?.focus(),50);} if((e.ctrlKey||e.metaKey)&&e.key==='/'){e.preventDefault();setNotice('Atalhos: Ctrl/Cmd+K busca conversas · Enter envia · Shift+Enter quebra linha · Esc fecha janelas.');} if(e.key==='Escape'){setSettingsOpen(false);setIdeasOpen(false);setMenu(false);} };window.addEventListener('keydown',handler);return()=>window.removeEventListener('keydown',handler);},[]);
  useEffect(() => { localStorage.setItem('veloce-theme', theme); }, [theme]);
  useEffect(() => { localStorage.setItem('veloce-font-size', String(fontSize)); }, [fontSize]);
  useEffect(() => { if (theme !== 'system') return; const media = window.matchMedia('(prefers-color-scheme: light)'); const update = () => document.documentElement.dataset.systemTheme = media.matches ? 'light' : 'dark'; update(); media.addEventListener('change', update); return () => media.removeEventListener('change', update); }, [theme]);
  useEffect(() => { localStorage.setItem('veloce-settings', JSON.stringify(advanced)); }, [advanced]);
  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages, busy]);
  const filteredChats = useMemo(() => chats.filter(c => (showArchived ? !!c.archived : !c.archived) && (!showFavorites || c.favorite) && (c.title.toLowerCase().includes(search.toLowerCase()) || c.messages.some(m => m.text.toLowerCase().includes(search.toLowerCase())))).sort((a,b) => Number(!!b.pinned)-Number(!!a.pinned) || b.updatedAt-a.updatedAt), [chats, search, showArchived, showFavorites]);
  const groupedChats = useMemo(() => { const now = new Date(); const startToday = new Date(now.getFullYear(),now.getMonth(),now.getDate()).getTime(); const startYesterday = startToday-86400000; const week = startToday-7*86400000; const groups: Record<string,Chat[]> = {'Fixadas':[], 'Hoje':[], 'Ontem':[], 'Últimos 7 dias':[], 'Anteriores':[]}; filteredChats.forEach(chat => { if(chat.pinned) groups['Fixadas'].push(chat); else if(chat.updatedAt>=startToday) groups['Hoje'].push(chat); else if(chat.updatedAt>=startYesterday) groups['Ontem'].push(chat); else if(chat.updatedAt>=week) groups['Últimos 7 dias'].push(chat); else groups['Anteriores'].push(chat); }); return Object.entries(groups).filter(([,items])=>items.length); },[filteredChats]);
  const updateChat = (id:string, patch:Partial<Chat>) => setChats(prev=>prev.map(chat=>chat.id===id?{...chat,...patch}:chat));
  const saveRename = () => { if(editingChat && editingTitle.trim()) updateChat(editingChat,{title:editingTitle.trim()}); setEditingChat(null); };

  const fresh = () => { setActiveId(null); setMessages([]); setAttachment(null); setPrompt(''); setMenu(false); };
  const openChat = (chat: Chat) => { setActiveId(chat.id); setMessages(chat.messages); setAttachment(null); setMenu(false); };
  const saveCurrent = (next: Message[]) => {
    if (!next.length) return;
    const id = activeId || crypto.randomUUID();
    const previous = chats.find(c=>c.id===id);
    const title = previous?.title || (next.find(m => m.role === 'user')?.text || 'Nova conversa').slice(0, 54);
    setActiveId(id);
    setChats(prev => [{ ...previous, id, title, messages: next, updatedAt: Date.now() }, ...prev.filter(c => c.id !== id)].slice(0, 60));
  };
  const removeChat = (id: string) => { setChats(prev => prev.filter(c => c.id !== id)); if (activeId === id) fresh(); };
  const saveSettings = () => {
    const k = keyDraft.trim(); const m = modelDraft.trim() || DEFAULT_MODEL;
    if (k) localStorage.setItem('veloce-openrouter-key', k); else localStorage.removeItem('veloce-openrouter-key');
    localStorage.setItem('veloce-model', m); setApiKey(k); setModel(m); setAdvanced(advancedDraft); setSettingsOpen(false);
    setNotice('Configurações salvas neste aparelho.');
  };

  const readFile = async (file?: File) => {
    if (!file) return;
    if(file.size > advanced.maxFileMb*1024*1024){setNotice('O arquivo excede o limite de '+advanced.maxFileMb+' MB.');return;}
    try {
      if (file.type.startsWith('image/')) {
        const reader = new FileReader();
        reader.onload = async () => {
          const dataUrl=String(reader.result||'');
          setAttachment({name:file.name,type:file.type,dataUrl});
          try {
            setNotice('Executando OCR na imagem…');
            const worker=await createWorker('por+eng');
            const result=await worker.recognize(file);
            await worker.terminate();
            const extracted=result.data.text.trim();
            setAttachment({name:file.name,type:file.type,dataUrl,text:extracted||'Nenhum texto reconhecível foi encontrado na imagem.'});
            setNotice(extracted?'OCR concluído. Texto extraído e anexado à conversa.':'OCR concluído, mas nenhum texto foi identificado.');
          } catch(error) { console.error(error); setNotice('Imagem anexada. Não foi possível executar OCR neste momento.'); }
        };
        reader.onerror = () => setNotice('Não foi possível abrir a imagem.');
        reader.readAsDataURL(file); return;
      }
      if (file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' || /\.docx$/i.test(file.name)) {
        const result=await mammoth.extractRawText({arrayBuffer:await file.arrayBuffer()});
        setAttachment({name:file.name,type:file.type||'application/vnd.openxmlformats-officedocument.wordprocessingml.document',text:result.value.slice(0,100000)});
        if(result.messages.length) setNotice('DOCX lido. Elementos complexos de formatação podem não aparecer no texto extraído.');
        return;
      }
      if (file.type === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' || file.type === 'application/vnd.ms-excel' || /\.(xlsx|xls)$/i.test(file.name)) {
        const workbook=XLSX.read(await file.arrayBuffer(),{type:'array'});
        const extracted=workbook.SheetNames.map(name=>'ABA: '+name+'\n'+XLSX.utils.sheet_to_csv(workbook.Sheets[name])).join('\n\n');
        setAttachment({name:file.name,type:file.type||'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',text:extracted.slice(0,100000)});
        if(extracted.length>100000) setNotice('Planilha lida. Conteúdo limitado a 100 mil caracteres.');
        return;
      }
      if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
        const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
        const pages: string[] = [];
        const pageLimit = advanced.readMode==='fast' ? Math.min(pdf.numPages,5) : Math.min(pdf.numPages,50);
        for (let n = 1; n <= pageLimit; n++) {
          const page = await pdf.getPage(n); const content = await page.getTextContent();
          pages.push(content.items.map(x => ('str' in x ? x.str : '')).join(' '));
        }
        setAttachment({ name: file.name, type: file.type, text: pages.join('\n\n').slice(0, 50000) || 'PDF sem texto extraível; pode ser um documento digitalizado.' });
        if (pdf.numPages > pageLimit) setNotice('PDF: '+pageLimit+' de '+pdf.numPages+' páginas lidas no modo '+(advanced.readMode==='fast'?'rápido':'detalhado')+'.'); return;
      }
      if (file.type.startsWith('text/') || /\.(txt|md|csv|json|xml|html|js|ts|css|py)$/i.test(file.name)) {
        setAttachment({ name: file.name, type: file.type || 'text/plain', text: (await file.text()).slice(0, 50000) }); return;
      }
      setNotice('Formato ainda não suportado para leitura. Use PDF, imagem ou arquivo de texto.');
    } catch { setNotice('Falha ao ler o arquivo. Tente outro.'); }
  };

  const takePhoto = async () => {
    try {
      const photo = await NativeCamera.getPhoto({ quality: 85, allowEditing: false, resultType: CameraResultType.DataUrl, source: CameraSource.Camera });
      if (photo.dataUrl) setAttachment({ name: 'Foto da câmera', type: 'image/jpeg', dataUrl: photo.dataUrl });
    } catch { setNotice('Câmera cancelada ou permissão não concedida.'); }
  };
  const startVoice = async () => {
    try {
      const available = await SpeechRecognition.available();
      if (!available.available) { setNotice('Reconhecimento de voz indisponível neste aparelho.'); return; }
      const permission = await SpeechRecognition.requestPermissions();
      if (permission.speechRecognition !== 'granted') { setNotice('Permissão de microfone não concedida.'); return; }
      setListening(true);
      const result = await SpeechRecognition.start({ language: 'pt-BR', maxResults: 1, popup: true, partialResults: false });
      const transcript = result.matches?.[0]; if (transcript) setPrompt(p => (p ? p + ' ' : '') + transcript);
    } catch { setNotice('Não foi possível iniciar o microfone. Verifique as permissões do Android.'); }
    finally { setListening(false); }
  };
  const speak = async (text: string) => {
    setSpeaking(true);
    try { await TextToSpeech.speak({ text, lang: 'pt-BR', rate: 1, pitch: 1, volume: 1 }); }
    catch { if ('speechSynthesis' in window) { const u = new SpeechSynthesisUtterance(text); u.lang = 'pt-BR'; u.onend = () => setSpeaking(false); window.speechSynthesis.speak(u); return; } setNotice('Leitura em voz alta indisponível.'); }
    setSpeaking(false);
  };
  const generateImage = async () => {
    const imagePrompt=prompt.trim();
    if(!imagePrompt||busy)return;
    setBusy(true);setPrompt('');
    const userMessage:Message={role:'user',text:'🎨 Gerar imagem: '+imagePrompt};
    const next=[...messages,userMessage];
    setMessages([...next,{role:'assistant',text:'Gerando imagem com Nano Banana…'}]);
    try{
      const response=await fetch('https://veloce-ai-maxdiogo559-byte.vercel.app/api/generate-image',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({prompt:imagePrompt})});
      const data=await response.json();
      if(!response.ok)throw new Error(data.error||'Falha na geração de imagem.');
      const image='data:'+(data.mimeType||'image/png')+';base64,'+data.image;
      const completed=[...next,{role:'assistant' as const,text:data.text||'Imagem gerada com Nano Banana.',image}];
      setMessages(completed);saveCurrent(completed);
    }catch(error){
      const failed=[...next,{role:'assistant' as const,text:'⚠️ '+(error instanceof Error?error.message:'Erro ao gerar imagem.')}];
      setMessages(failed);saveCurrent(failed);
    }finally{setBusy(false);}
  };

  const send = async (overrideQuestion?: string, baseMessages?: Message[]) => {
    if(mode==='image' && overrideQuestion===undefined){await generateImage();return;}
    const question = (overrideQuestion ?? prompt).trim();
    const currentMessages = baseMessages ?? messages;
    if ((!question && !attachment) || busy) return;
    // A chave do servidor é preferida; a chave local é opcional.
    const attachedText = attachment?.text ? '\n\nConteúdo do arquivo ' + attachment.name + ':\n' + attachment.text : '';
    const modeInstructions:Record<string,string> = { slides:`Crie um roteiro de apresentação com ${advanced.slideCount} slides, estilo ${advanced.slideStyle}. Para cada slide inclua título, tópicos e notas do apresentador. Não afirme que gerou arquivo PPTX.`, file:'Analise o conteúdo anexado com profundidade: faça resumo executivo, pontos principais, dados relevantes e recomendações.', explain:'Explique de forma simples, com analogias e exemplos curtos.', summarize:'Resuma em tópicos, preservando os fatos e conclusões essenciais.', review:'Revise o texto enviado, corrija gramática e clareza e apresente uma versão melhorada.', code:'Atue como especialista em programação. Explique a solução, forneça código funcional e destaque como testar.', plan:'Monte um plano de ação organizado por etapas, prioridades e prazos sugeridos.', brainstorm:'Gere várias ideias distintas, com vantagens e possíveis limitações.', translate:'Traduza preservando a formatação, o contexto e os termos técnicos.' };
    const modeInstruction = modeInstructions[mode] ? '\n\nModo selecionado: '+modeInstructions[mode] : '';
    const userText = (question || 'Analise o anexo, por favor.') + attachedText + modeInstruction;
    const userMessage: Message = { role: 'user', text: question || 'Anexo: ' + (attachment?.name || ''), image: attachment?.dataUrl };
    const next = [...currentMessages, userMessage];
    setMessages([...next, { role: 'assistant', text: '' }]); setPrompt(''); setAttachment(null); setBusy(true);
    const controller = new AbortController(); setAborter(controller);
    const timeoutId = window.setTimeout(() => controller.abort(), advanced.timeout);
    try {
      const content: any[] = [{ type: 'text', text: userText }];
      if (userMessage.image) content.push({ type: 'image_url', image_url: { url: userMessage.image } });
      const apiMessages = [
        { role: 'system', content: advanced.systemPrompt + `\nIdioma: ${advanced.language}.` },
        ...next.slice(advanced.memory ? -advanced.contextWindow : -1).map((m, i, arr) => ({ role: m.role, content: m.role === 'user' && i === arr.length - 1 ? (userMessage.image ? content : userText) : m.text }))
      ];
      let response: Response | undefined; let lastNetworkError: unknown;
      for(let attempt=0;attempt<3;attempt++){
        try { response = await fetch(API_ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(apiKey ? { 'X-OpenRouter-Key': apiKey } : {}) }, body: JSON.stringify({ model, messages: apiMessages, stream: true, temperature: advanced.temperature, top_p: advanced.topP, max_tokens: advanced.maxTokens }), signal: controller.signal }); if(![429,502,503,504].includes(response.status)||attempt===2) break; await new Promise(resolve=>window.setTimeout(resolve,500*Math.pow(2,attempt))); }
        catch(error){ lastNetworkError=error; if(controller.signal.aborted||attempt===2) throw error; await new Promise(resolve=>window.setTimeout(resolve,500*Math.pow(2,attempt))); }
      }
      if(!response) throw lastNetworkError instanceof Error?lastNetworkError:new Error('Não foi possível conectar ao servidor.');
      if (!response.ok) {
        const detail = await response.text();
        throw new Error(response.status === 401 ? 'Chave OpenRouter inválida. Confira as configurações.' : response.status === 429 ? 'Limite do provedor atingido. Aguarde e tente novamente.' : response.status===503 ? 'Servidor sem chave OpenRouter configurada. Adicione a chave nas configurações.' : response.status===413 ? 'Arquivo ou mensagem excede o limite permitido.' : detail.slice(0, 240) || 'Falha ao conectar ao modelo.');
      }
      if (!response.body) throw new Error('O serviço não retornou resposta em streaming.');
      const reader = response.body.getReader(); const decoder = new TextDecoder(); let buffer = ''; let answer = '';
      while (true) {
        const { value, done } = await reader.read(); if (done) break;
        buffer += decoder.decode(value, { stream: true }); const lines = buffer.split('\n'); buffer = lines.pop() || '';
        for (const line of lines) {
          if (!line.startsWith('data:')) continue;
          const data = line.slice(5).trim(); if (!data || data === '[DONE]') continue;
          try { const chunk = JSON.parse(data); answer += chunk.choices?.[0]?.delta?.content || ''; setMessages([...next, { role: 'assistant', text: answer }]); }
          catch { /* ignore incomplete stream event */ }
        }
      }
      const completed = [...next, { role: 'assistant' as const, text: answer || 'Não recebi texto do modelo. Tente novamente.' }];
      setMessages(completed); saveCurrent(completed);
    } catch (err) {
      const msg = controller.signal.aborted ? 'Tempo limite excedido ou geração interrompida.' : err instanceof Error ? err.message : 'Erro de conexão.';
      const failed = [...next, { role: 'assistant' as const, text: '⚠️ ' + msg }];
      setMessages(failed); saveCurrent(failed);
    } finally { window.clearTimeout(timeoutId); setAborter(null); setBusy(false); }
  };
  const stopGeneration = () => aborter?.abort();
  const regenerateLast = () => { const userIndex = [...messages].map(m=>m.role).lastIndexOf('user'); if(userIndex<0 || busy) return; const last=messages[userIndex]; send(last.text, messages.slice(0,userIndex)); };
  const editUserMessage = (index:number) => { const message=messages[index]; if(message?.role!=='user') return; setPrompt(message.text); setMessages(messages.slice(0,index)); };
  const exportPptx = async () => {
    const source=[...messages].reverse().find(m=>m.role==='assistant'&&m.text.trim())?.text;
    if(!source){setNotice('Gere primeiro o conteúdo da apresentação.');return;}
    try {
      const pptx=new pptxgen(); pptx.layout='LAYOUT_WIDE'; pptx.author='Veloce AI'; pptx.title=chats.find(c=>c.id===activeId)?.title||'Apresentação Veloce AI';
      const lines=source.split(/\r?\n/).map(x=>x.trim()).filter(Boolean); const sections: {title:string; bullets:string[]}[]=[]; let current:{title:string;bullets:string[]}={title:'Apresentação',bullets:[]};
      for(const line of lines){ const h=line.match(/^#{1,3}\s+(.+)$/)||line.match(/^(?:Slide|Página)\s+\d+[:：. -]+(.+)$/i); if(h){if(current.title!=='Apresentação'||current.bullets.length)sections.push(current);current={title:h[1].replace(/[*_]/g,''),bullets:[]};}else{current.bullets.push(line.replace(/^(?:[-*•]|\d+[.)])\s+/,'').replace(/[*_]/g,''));} }
      if(current.title!=='Apresentação'||current.bullets.length)sections.push(current);
      const colors=advanced.slideStyle==='Corporativo'?{bg:'10243A',accent:'38BDF8',fg:'FFFFFF'}:advanced.slideStyle==='Acadêmico'?{bg:'F7F7F2',accent:'2563EB',fg:'1F2937'}:advanced.slideStyle==='Minimalista'?{bg:'FFFFFF',accent:'111827',fg:'222222'}:{bg:'111827',accent:'8B5CF6',fg:'FFFFFF'};
      const cover=pptx.addSlide(); cover.background={color:colors.bg}; cover.addText(pptx.title,{x:.8,y:1.7,w:11.5,h:1.1,fontFace:'Aptos Display',fontSize:30,bold:true,color:colors.fg,margin:0}); cover.addText('Apresentação criada com Veloce AI',{x:.85,y:3,w:10,h:.5,fontSize:16,color:colors.accent,margin:0});
      for(const section of sections.slice(0,30)){const slide=pptx.addSlide();slide.background={color:colors.bg};slide.addShape(pptx.ShapeType.rect,{x:0,y:0,w:.16,h:7.5,line:{color:colors.accent,transparency:100},fill:{color:colors.accent}});slide.addText(section.title.slice(0,120),{x:.65,y:.45,w:12,h:.8,fontFace:'Aptos Display',fontSize:25,bold:true,color:colors.fg,margin:0});const bullets=section.bullets.slice(0,10);if(bullets.length)slide.addText(bullets.map(t=>({text:t,options:{bullet:{indent:18},hanging:4,breakLine:true}})),{x:.85,y:1.55,w:11.5,h:5.2,fontFace:'Aptos',fontSize:18,color:colors.fg,paraSpaceAfterPt:14,fit:'shrink',margin:.08});slide.addText('VELOCE AI',{x:10.8,y:7.08,w:1.6,h:.2,fontSize:8,color:colors.accent,align:'right',margin:0});}
      await pptx.writeFile({fileName:'veloce-apresentacao.pptx'}); setNotice('Apresentação PowerPoint criada e baixada.');
    } catch(error) { console.error(error); setNotice('Não foi possível criar o PPTX. Tente novamente.'); }
  };
  const exportChatAs = (format:'txt'|'md'|'json') => { const payload = format==='json' ? JSON.stringify({title:chats.find(c=>c.id===activeId)?.title||'Conversa',messages},null,2) : messages.map(m=>format==='md'?(m.role==='user'?'## Você':'## Veloce AI')+'\n\n'+m.text:(m.role==='user'?'Você: ':'Veloce AI: ')+m.text).join('\n\n'); const blob=new Blob([payload],{type:format==='json'?'application/json':'text/plain;charset=utf-8'}); const url=URL.createObjectURL(blob); const a=document.createElement('a'); a.href=url; a.download='veloce-conversa.'+format; a.click(); URL.revokeObjectURL(url); };
  const exportChat = () => {
    const body = messages.map(m => (m.role === 'user' ? 'Você' : 'Veloce AI') + ':\n' + m.text).join('\n\n');
    const blob = new Blob([body], { type: 'text/plain;charset=utf-8' }); const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = 'conversa-veloce-ai.txt'; a.click(); URL.revokeObjectURL(url);
  };
  const copyText = async (text: string) => { try { await navigator.clipboard.writeText(text); setNotice('Resposta copiada.'); } catch { setNotice('Não foi possível copiar neste aparelho.'); } };

  return <div className={'app ' + (theme === 'light' || (theme==='system' && window.matchMedia('(prefers-color-scheme: light)').matches) ? 'light' : '')} style={{'--chat-font-size':fontSize+'px'} as React.CSSProperties}>
    <aside className={menu ? 'sidebar open' : 'sidebar'}>
      <div className="brand"><div className="logo">V</div><div><b>Veloce AI</b><small>Seu espaço de ideias</small></div><button className="icon-btn close" onClick={() => setMenu(false)} aria-label="Fechar"><X/></button></div>
      <button className="new-chat" onClick={fresh}><SquarePen size={18}/> Nova conversa</button>
      <div className="nav-label">SEU ESPAÇO</div><button className="nav-item active"><MessageSquare/> Conversas</button>
      <button className="nav-item" onClick={() => setIdeasOpen(true)}><Sparkles/> Recursos e roadmap</button><button className="nav-item" onClick={() => setNotice('A pesquisa na web ainda precisa de um serviço de busca conectado.')}><Globe/> Explorar</button>
      <div className="history-search"><Search size={15}/><input ref={searchRef} value={search} onChange={e => setSearch(e.target.value)} placeholder="Buscar conversas"/></div>
      <div className="history-filters"><button onClick={()=>{setShowFavorites(!showFavorites);setShowArchived(false)}} className={showFavorites?'selected':''}>★ Favoritos</button><button onClick={()=>{setShowArchived(!showArchived);setShowFavorites(false)}} className={showArchived?'selected':''}>Arquivados</button></div>
      <div className="nav-label recent">{showArchived?'ARQUIVADOS':showFavorites?'FAVORITOS':'HISTÓRICO'}</div>
      <div className="history-list">{groupedChats.map(([group,items])=><section className="history-group" key={group}><div className="history-group-title">{group}</div>{items.map(chat => <div className={'history-row ' + (chat.id === activeId ? 'selected' : '')} key={chat.id}>{editingChat===chat.id?<input className="rename-input" value={editingTitle} autoFocus onChange={e=>setEditingTitle(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')saveRename();if(e.key==='Escape')setEditingChat(null)}} onBlur={saveRename}/>:<button className="history" onClick={() => openChat(chat)}>{chat.title}</button>}<div className="history-actions"><button title={chat.favorite?'Remover favorito':'Favoritar'} onClick={()=>updateChat(chat.id,{favorite:!chat.favorite})}>{chat.favorite?'★':'☆'}</button><button title={chat.pinned?'Desafixar':'Fixar'} onClick={()=>updateChat(chat.id,{pinned:!chat.pinned})}>⌖</button><button title="Renomear" onClick={()=>{setEditingChat(chat.id);setEditingTitle(chat.title)}}>✎</button><button title={chat.archived?'Desarquivar':'Arquivar'} onClick={()=>updateChat(chat.id,{archived:!chat.archived})}>▣</button><button title="Excluir" onClick={()=>removeChat(chat.id)}><Trash2 size={13}/></button></div></div>)}</section>)}</div>
      <div className="side-bottom"><button className="nav-item" onClick={() => { setKeyDraft(apiKey); setModelDraft(model); setAdvancedDraft(advanced); setSettingsOpen(true); }}><Settings/> Configurações</button><div className="profile"><div className="avatar">V</div><div><b>Veloce AI</b><small>{apiKey ? 'OpenRouter configurado' : 'Configure seu modelo'}</small></div></div></div>
    </aside>
    <main className="main">
      <header><button className="icon-btn mobile" onClick={() => setMenu(!menu)} aria-label="Abrir menu"><Menu/></button><div className="model">Veloce AI <span>• {model}</span></div><div className="header-actions"><button className="icon-btn" onClick={() => setTheme(theme === 'dark' ? 'light' : theme==='light'?'system':'dark')} title="Alternar tema: escuro, claro, sistema">{theme === 'dark' ? <Moon/> : <Sun/>}</button>{messages.length > 0 && <><button className="icon-btn" onClick={()=>exportChatAs('txt')} title="Exportar TXT"><Download/></button><button className="icon-btn" onClick={()=>exportChatAs('md')} title="Exportar Markdown"><FileText/></button><button className="icon-btn" onClick={()=>exportChatAs('json')} title="Exportar JSON">JSON</button><button className="icon-btn" onClick={exportPptx} title="Exportar apresentação PowerPoint">PPTX</button></>}<button className="icon-btn desktop" onClick={() => setMenu(!menu)} aria-label="Menu"><PanelLeftClose/></button></div></header>
      <section className="conversation" onDragOver={e=>{e.preventDefault();e.dataTransfer.dropEffect='copy'}} onDrop={e=>{e.preventDefault();const files=Array.from(e.dataTransfer.files);if(files[0])readFile(files[0]);}}>
        {messages.length === 0 ? <div className="welcome"><div className="spark"><Sparkles size={25}/></div><h1>Olá! O que vamos criar?</h1><p>Uma inteligência artificial para suas ideias, estudos e projetos.</p><div className="suggestions">
          <button onClick={() => setPrompt('Me ajude a organizar minhas ideias')}><Sparkles/><span><b>Organize suas ideias</b><small>Transforme pensamentos em planos</small></span></button>
          <button onClick={() => setPrompt('Explique um assunto de forma simples')}><Globe/><span><b>Aprenda algo novo</b><small>Explicações claras e objetivas</small></span></button>
          <button onClick={() => setPrompt('Crie e explique um exemplo de código')}><Code2/><span><b>Ajuda com programação</b><small>Entenda e crie código</small></span></button>
          <button onClick={() => setPrompt('Me ajude a escrever um texto')}><FileText/><span><b>Escreva melhor</b><small>Textos, ideias e rascunhos</small></span></button>
        </div></div> : <div className="messages">{messages.map((m, i) => <div className={'message ' + m.role} key={i}><div className="message-avatar">{m.role === 'assistant' ? 'V' : 'U'}</div><div className="message-content">{m.image && <img className="attachment-preview" src={m.image} alt="Anexo"/>}<div className="message-text">{m.text || (busy && i === messages.length - 1 ? ' ' : '')}</div>{m.text && <div className="message-tools"><button onClick={() => copyText(m.text)}><Copy size={14}/> Copiar</button>{m.role==='assistant' && <><button onClick={() => speak(m.text)}><Volume2 size={14}/> {speaking ? 'Falando…' : 'Ouvir'}</button>{i===messages.length-1 && <button onClick={regenerateLast}>↻ Regenerar</button>}</>}{m.role==='user' && <button onClick={()=>editUserMessage(i)}><Pencil size={14}/> Editar</button>}</div>}</div></div>)}{busy && <div className="typing"><LoaderCircle size={16}/> Veloce está respondendo…</div>}<div ref={bottomRef}/></div>}
      </section>
      <footer>
        {attachment && <div className="attachment-chip">{attachment.dataUrl && <img src={attachment.dataUrl} alt="Prévia"/>}<span>{attachment.name}</span><button onClick={() => setAttachment(null)} aria-label="Remover anexo"><X size={15}/></button></div>}
        <div className="composer"><div className="composer-mode"><select value={mode} onChange={e => setMode(e.target.value)}><option value="chat">Chat normal</option><option value="explain">Explicar simples</option><option value="summarize">Resumir</option><option value="review">Revisar texto</option><option value="code">Programar</option><option value="plan">Planejar</option><option value="brainstorm">Brainstorming</option><option value="translate">Traduzir</option><option value="file">Análise de arquivo</option><option value="slides">Criar roteiro de slides</option><option value="image">Gerar imagem · Nano Banana</option></select><span>{prompt.length} caracteres</span></div><textarea style={{fontSize:fontSize+'px'}} value={prompt} onChange={e => setPrompt(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} placeholder="Pergunte ao Veloce AI…" rows={1}/>
          <div className="composer-actions"><div><button className="tool" title="Anexar arquivo" onClick={() => fileRef.current?.click()}><Paperclip/></button><button className="tool" title="Tirar foto" onClick={takePhoto}><Camera size={18}/></button><button className={listening ? 'tool listening' : 'tool'} title="Ditado por voz" onClick={startVoice}><Mic/></button></div>{busy ? <button className="send" onClick={stopGeneration} aria-label="Parar geração"><X/></button> : <button className="send" onClick={() => send()} disabled={!prompt.trim() && !attachment} aria-label="Enviar"><ArrowUp/></button>}</div>
        </div>
        <input ref={fileRef} type="file" hidden accept="image/*,.txt,.md,.csv,.json,.xml,.html,.pdf,.docx,.xlsx,.xls,.js,.ts,.css,.py" onChange={e => { readFile(e.target.files?.[0]); e.currentTarget.value=''; }}/>
        <small className="disclaimer">O Veloce AI pode cometer erros. Confira informações importantes.</small>
      </footer>
    </main>{menu && <button className="scrim" onClick={() => setMenu(false)} aria-label="Fechar menu"/>}
    {settingsOpen && <div className="modal-backdrop" onClick={() => setSettingsOpen(false)}><section className="settings-modal" onClick={e => e.stopPropagation()}><div className="modal-head"><div><h2>Configurações</h2><p>Personalize o Veloce AI.</p></div><button className="icon-btn" onClick={() => setSettingsOpen(false)}><X/></button></div>
      <label className="field-label" htmlFor="or-key">Chave OpenRouter (opcional se o servidor estiver configurado)</label><input id="or-key" className="key-input" type="password" value={keyDraft} onChange={e => setKeyDraft(e.target.value)} placeholder="sk-or-…"/>
      <p className="helper">Crie sua chave em <a href="https://openrouter.ai/keys" target="_blank" rel="noreferrer">openrouter.ai/keys</a>. Não compartilhe sua chave. Para uso público, configure-a no servidor, não no APK.</p>
      <label className="field-label" htmlFor="model-select">Modelo de IA</label><select id="model-select" className="key-input" value={modelDraft} onChange={e => setModelDraft(e.target.value)}><option value="openrouter/free">Roteador de modelos gratuitos (automático)</option><option value="meta-llama/llama-3.3-70b-instruct:free">Llama 3.3 70B (gratuito, se disponível)</option><option value="google/gemma-3-27b-it:free">Gemma 3 27B (gratuito, se disponível)</option><option value="qwen/qwen3-4b:free">Qwen 3 4B (gratuito, se disponível)</option></select>
      <div className="settings-info"><SlidersHorizontal size={16}/> O catálogo e os limites gratuitos podem mudar conforme o OpenRouter.</div>
      <div className="advanced-grid"><label>Tema<select value={theme} onChange={e=>setTheme(e.target.value)}><option value="dark">Escuro</option><option value="light">Claro</option><option value="system">Sistema</option></select></label><label>Tamanho da fonte<input type="number" min="12" max="20" value={fontSize} onChange={e=>setFontSize(Math.max(12,Math.min(20,Number(e.target.value)||14)))}/></label>
        <label>Temperatura <b>{advancedDraft.temperature.toFixed(1)}</b><input type="range" min="0" max="2" step="0.1" value={advancedDraft.temperature} onChange={e=>setAdvancedDraft({...advancedDraft,temperature:Number(e.target.value)})}/></label>
        <label>Top-p <b>{advancedDraft.topP.toFixed(2)}</b><input type="range" min="0.1" max="1" step="0.05" value={advancedDraft.topP} onChange={e=>setAdvancedDraft({...advancedDraft,topP:Number(e.target.value)})}/></label>
        <label>Máximo de tokens<input type="number" min="128" max="12000" value={advancedDraft.maxTokens} onChange={e=>setAdvancedDraft({...advancedDraft,maxTokens:Math.max(128,Math.min(12000,Number(e.target.value)||128))})}/></label>
        <label>Timeout (segundos)<input type="number" min="10" max="180" value={advancedDraft.timeout/1000} onChange={e=>setAdvancedDraft({...advancedDraft,timeout:Math.max(10,Math.min(180,Number(e.target.value)||10))*1000})}/></label>
        <label>Janela de contexto<input type="number" min="1" max="60" value={advancedDraft.contextWindow} onChange={e=>setAdvancedDraft({...advancedDraft,contextWindow:Math.max(1,Math.min(60,Number(e.target.value)||1))})}/></label>
        <label>Limite por arquivo (MB)<input type="number" min="1" max="50" value={advancedDraft.maxFileMb} onChange={e=>setAdvancedDraft({...advancedDraft,maxFileMb:Math.max(1,Math.min(50,Number(e.target.value)||1))})}/></label><label>Leitura de PDF<select value={advancedDraft.readMode} onChange={e=>setAdvancedDraft({...advancedDraft,readMode:e.target.value as "fast"|"detailed"})}><option value="fast">Rápida (5 páginas)</option><option value="detailed">Detalhada (até 50 páginas)</option></select></label>
        <label>Estilo dos slides<select value={advancedDraft.slideStyle} onChange={e=>setAdvancedDraft({...advancedDraft,slideStyle:e.target.value})}><option>Moderno</option><option>Minimalista</option><option>Corporativo</option><option>Acadêmico</option></select></label>
        <label>Quantidade padrão de slides<input type="number" min="3" max="30" value={advancedDraft.slideCount} onChange={e=>setAdvancedDraft({...advancedDraft,slideCount:Math.max(3,Math.min(30,Number(e.target.value)||3))})}/></label>
        <label>Idioma<select value={advancedDraft.language} onChange={e=>setAdvancedDraft({...advancedDraft,language:e.target.value})}><option value="pt-BR">Português</option><option value="en">English</option><option value="es">Español</option></select></label>
      </div>
      <label className="field-label">System prompt editável</label><textarea className="key-input prompt-settings" value={advancedDraft.systemPrompt} onChange={e=>setAdvancedDraft({...advancedDraft,systemPrompt:e.target.value})}/>
      <label className="toggle-setting"><input type="checkbox" checked={advancedDraft.memory} onChange={e=>setAdvancedDraft({...advancedDraft,memory:e.target.checked})}/> Usar histórico como memória de conversa</label>
      <div className="modal-actions settings-actions"><button className="secondary-btn" onClick={() => setAdvancedDraft(DEFAULT_SETTINGS)}>Padrão</button><button className="secondary-btn" onClick={() => {const blob=new Blob([JSON.stringify(advancedDraft,null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='veloce-config.json';a.click();URL.revokeObjectURL(url);}}>Exportar JSON</button><button className="secondary-btn" onClick={()=>settingsFileRef.current?.click()}>Importar JSON</button><button className="primary-btn" onClick={saveSettings}>Salvar</button></div><input ref={settingsFileRef} type="file" hidden accept="application/json,.json" onChange={async e=>{const file=e.target.files?.[0];if(file){try{const value=JSON.parse(await file.text());setAdvancedDraft({...DEFAULT_SETTINGS,...value});setNotice('Configuração importada. Revise e salve.');}catch{setNotice('Arquivo JSON de configuração inválido.');}}e.currentTarget.value='';}}/></section></div>}
    {ideasOpen && <div className="modal-backdrop" onClick={() => setIdeasOpen(false)}><section className="settings-modal ideas-modal" onClick={e => e.stopPropagation()}><div className="modal-head"><div><h2>105 ideias para o Veloce AI</h2><p>Biblioteca organizada por categoria para planejar as próximas versões.</p></div><button className="icon-btn" onClick={() => setIdeasOpen(false)}><X/></button></div><div className="ideas-content">{ideaCategories.map((group,i)=><div className="idea-group" key={i}><h3>{group.title} <small>{group.items.length} ideias</small></h3><ol>{group.items.map((idea,j)=><li key={j}>{idea}</li>)}</ol></div>)}</div></section></div>}
    {notice && <button className="toast" onClick={() => setNotice('')}>{notice} <X size={14}/></button>}
  </div>;
}
