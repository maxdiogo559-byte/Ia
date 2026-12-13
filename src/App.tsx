import { useEffect, useRef, useState } from 'react';
import { Camera as CapacitorCamera, CameraResultType, CameraSource } from '@capacitor/camera';
import { SpeechRecognition } from '@capacitor-community/speech-recognition';
import { TextToSpeech } from '@capacitor-community/text-to-speech';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import pdfWorker from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorker;
import { Menu, Plus, MessageSquare, Search, Paperclip, Mic, ArrowUp, Sparkles, Globe, Code2, FileText, Settings, PanelLeftClose, X, Volume2, LoaderCircle, KeyRound, Camera as CameraIcon } from 'lucide-react';

type Message = { role: 'user' | 'assistant'; text: string; image?: string };
type Attachment = { name: string; type: string; text?: string; preview?: string };
const MODEL = 'openai/gpt-oss-20b';
const API_URL = 'https://api.groq.com/openai/v1/chat/completions';

export default function App() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [prompt, setPrompt] = useState('');
  const [menu, setMenu] = useState(false);
  const [history, setHistory] = useState<string[]>(() => JSON.parse(localStorage.getItem('veloce-history') || '[]'));
  const [apiKey, setApiKey] = useState(() => localStorage.getItem('veloce-groq-key') || '');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [keyDraft, setKeyDraft] = useState(apiKey);
  const [busy, setBusy] = useState(false);
  const [attachment, setAttachment] = useState<Attachment | null>(null);
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [notice, setNotice] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => { localStorage.setItem('veloce-history', JSON.stringify(history.slice(0, 30))); }, [history]);
  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages, busy]);

  const fresh = () => { setMessages([]); setAttachment(null); setPrompt(''); };
  const saveKey = () => {
    const value = keyDraft.trim();
    if (value) localStorage.setItem('veloce-groq-key', value);
    else localStorage.removeItem('veloce-groq-key');
    setApiKey(value); setSettingsOpen(false);
    setNotice(value ? 'Chave salva neste dispositivo.' : 'Chave removida.');
  };

  const readFile = async (file?: File) => {
    if (!file) return;
    try {
      const isText = file.type.startsWith('text/') || /\\.(txt|md|csv|json|xml|html)$/i.test(file.name);
      if (isText) {
        const text = await file.text();
        setAttachment({ name: file.name, type: file.type || 'text/plain', text: text.slice(0, 24000) });
        return;
      }
      if (file.type === 'application/pdf' || /\\.pdf$/i.test(file.name)) {
        const data = await file.arrayBuffer();
        const pdf = await pdfjsLib.getDocument({ data }).promise;
        const pageTexts: string[] = [];
        for (let pageNumber = 1; pageNumber <= Math.min(pdf.numPages, 40); pageNumber++) {
          const page = await pdf.getPage(pageNumber);
          const content = await page.getTextContent();
          pageTexts.push(content.items.map(item => ('str' in item ? item.str : '')).join(' '));
        }
        const extracted = pageTexts.join('\\n\\n').trim();
        setAttachment({
          name: file.name,
          type: 'application/pdf',
          text: extracted
            ? extracted.slice(0, 24000)
            : 'Não foi possível extrair texto deste PDF. Ele pode conter apenas páginas digitalizadas; OCR ainda não está disponível.'
        });
        if (pdf.numPages > 40) setNotice('PDF longo: foram lidas as primeiras 40 páginas.');
        return;
      }
      if (file.type.startsWith('image/')) {
        const reader = new FileReader();
        reader.onload = () => setAttachment({ name: file.name, type: file.type, preview: String(reader.result || '') });
        reader.onerror = () => setNotice('Não foi possível abrir essa imagem.');
        reader.readAsDataURL(file);
        return;
      }
      setAttachment({ name: file.name, type: file.type || 'application/octet-stream' });
      setNotice('Esse tipo de arquivo pode ser anexado, mas o conteúdo ainda não é extraído.');
    } catch {
      setNotice('Não foi possível ler o arquivo. Tente outro arquivo.');
    }
  };

  const takePhoto = async () => {
    try {
      const photo = await CapacitorCamera.getPhoto({ quality: 82, allowEditing: false, resultType: CameraResultType.DataUrl, source: CameraSource.Camera });
      if (photo.dataUrl) setAttachment({ name: 'Foto da câmera', type: 'image/jpeg', preview: photo.dataUrl });
    } catch (e) { setNotice('A câmera foi cancelada ou a permissão não foi concedida.'); }
  };

  const startVoice = async () => {
    try {
      const availability = await SpeechRecognition.available();
      if (!availability.available) { setNotice('Reconhecimento de voz indisponível neste aparelho.'); return; }
      const permission = await SpeechRecognition.requestPermissions();
      if (permission.speechRecognition !== 'granted') { setNotice('Permissão do microfone não concedida.'); return; }
      setListening(true);
      const result = await SpeechRecognition.start({ language: 'pt-BR', maxResults: 1, popup: true, partialResults: false });
      const transcript = result.matches?.[0];
      if (transcript) setPrompt(p => (p ? p + ' ' : '') + transcript);
    } catch { setNotice('Não foi possível iniciar a voz. Confira a permissão do microfone e o serviço de reconhecimento do Android.'); }
    finally { setListening(false); }
  };

  const speak = async (text: string) => {
    setSpeaking(true);
    try {
      await TextToSpeech.speak({ text, lang: 'pt-BR', rate: 1.04, pitch: 1.0, volume: 1.0 });
    } catch {
      if (!('speechSynthesis' in window)) { setNotice('Leitura em voz alta indisponível.'); setSpeaking(false); return; }
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'pt-BR'; utterance.rate = 1.04;
      utterance.onend = () => setSpeaking(false);
      utterance.onerror = () => setSpeaking(false);
      window.speechSynthesis.speak(utterance);
      return;
    }
    setSpeaking(false);
  };

  const send = async () => {
    const question = prompt.trim();
    if ((!question && !attachment) || busy) return;
    if (!apiKey) { setKeyDraft(''); setSettingsOpen(true); setNotice('Adicione sua chave gratuita do Groq para ativar as respostas.'); return; }
    const attachmentInfo = attachment ? (attachment.text ? '\n\nConteúdo do arquivo ' + attachment.name + ':\n' + attachment.text : '\n\nArquivo anexado: ' + attachment.name + ' (' + attachment.type + ').') : '';
    const userText = (question || 'Analise o anexo, por favor.') + attachmentInfo;
    const userMessage: Message = { role: 'user', text: question || (attachment ? 'Anexo: ' + attachment.name : ''), image: attachment?.preview };
    const next = [...messages, userMessage];
    setMessages([...next, { role: 'assistant', text: '' }]);
    setPrompt(''); setAttachment(null); setBusy(true);
    setHistory(h => [question || 'Arquivo: ' + (attachment?.name || ''), ...h.filter(x => x !== question)].slice(0, 30));
    try {
      const response = await fetch(API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + apiKey },
        body: JSON.stringify({ model: MODEL, stream: true, temperature: 0.7, max_tokens: 1800, messages: [
          { role: 'system', content: 'Você é o Veloce AI, um assistente útil, direto e cuidadoso. Responda em português brasileiro por padrão. Seja claro e honesto sobre limitações.' },
          ...next.map(m => ({ role: m.role, content: m.role === 'user' && m === userMessage ? userText : m.text }))
        ] })
      });
      if (!response.ok) {
        const detail = await response.text();
        throw new Error(response.status === 401 ? 'Chave Groq inválida. Confira a chave nas configurações.' : response.status === 429 ? 'Limite gratuito atingido. Aguarde um pouco e tente novamente.' : 'Erro do provedor (' + response.status + '): ' + detail.slice(0, 180));
      }
      if (!response.body) throw new Error('O provedor não retornou um fluxo de resposta.');
      const reader = response.body.getReader(); const decoder = new TextDecoder(); let buffer = ''; let answer = '';
      while (true) {
        const { value, done } = await reader.read(); if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n'); buffer = lines.pop() || '';
        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          const data = line.slice(6).trim(); if (data === '[DONE]') continue;
          try { const chunk = JSON.parse(data); answer += chunk.choices?.[0]?.delta?.content || ''; setMessages([...next, { role: 'assistant', text: answer }]); } catch { /* ignore incomplete event */ }
        }
      }
      if (!answer) setMessages([...next, { role: 'assistant', text: 'Não recebi texto do modelo. Tente novamente.' }]);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Falha ao conectar com o serviço de IA.';
      setMessages([...next, { role: 'assistant', text: '⚠️ ' + message }]);
    } finally { setBusy(false); }
  };

  const openHistory = (item: string) => { setMessages([{ role: 'user', text: item }]); setMenu(false); };
  const latestAnswer = [...messages].reverse().find(m => m.role === 'assistant' && m.text)?.text || '';

  return <div className="app">
    <aside className={menu ? 'sidebar open' : 'sidebar'}>
      <div className="brand"><div className="logo">V</div><div><b>Veloce AI</b><small>Seu espaço de ideias</small></div><button className="icon-btn close" onClick={() => setMenu(false)} aria-label="Fechar menu"><X /></button></div>
      <button className="new-chat" onClick={fresh}><Plus size={18}/> Nova conversa</button>
      <div className="nav-label">ESPAÇO</div><button className="nav-item active"><MessageSquare/> Conversas</button><button className="nav-item" onClick={() => setNotice('A busca na web será ativada em uma próxima atualização.')}><Search/> Explorar</button>
      <div className="nav-label recent">RECENTES</div>{history.slice(0, 10).map((h, i) => <button className="history" key={i} onClick={() => openHistory(h)}>{h}</button>)}
      <div className="side-bottom"><button className="nav-item" onClick={() => { setKeyDraft(apiKey); setSettingsOpen(true); }}><Settings/> Configurações</button><div className="profile"><div className="avatar">V</div><div><b>Veloce AI</b><small>{apiKey ? 'Modelo conectado' : 'Configure seu modelo'}</small></div></div></div>
    </aside>
    <main className="main">
      <header><button className="icon-btn mobile" onClick={() => setMenu(!menu)} aria-label="Abrir menu"><Menu/></button><div className="model">Veloce AI <span>• {apiKey ? 'Groq · ' + MODEL : 'Assistente'}</span></div><button className="icon-btn desktop" onClick={() => setMenu(!menu)} aria-label="Menu"><PanelLeftClose/></button></header>
      <section className="conversation">
        {messages.length === 0 ? <div className="welcome"><div className="spark"><Sparkles size={25}/></div><h1>O que vamos fazer hoje?</h1><p>Uma conversa simples, rápida e inteligente.</p><div className="suggestions">
          <button onClick={() => setPrompt('Me ajude a organizar minhas ideias')}><Sparkles/><span><b>Organize suas ideias</b><small>Transforme pensamentos em planos</small></span></button>
          <button onClick={() => setPrompt('Explique um assunto de forma simples')}><Globe/><span><b>Aprenda algo novo</b><small>Explicações claras e objetivas</small></span></button>
          <button onClick={() => setPrompt('Crie um exemplo de código')}><Code2/><span><b>Ajuda com programação</b><small>Entenda e crie código</small></span></button>
          <button onClick={() => setPrompt('Me ajude a escrever um texto')}><FileText/><span><b>Escreva melhor</b><small>Textos, ideias e rascunhos</small></span></button>
        </div></div> : <div className="messages">{messages.map((m, i) => <div className={'message ' + m.role} key={i}><div className="message-avatar">{m.role === 'assistant' ? 'V' : 'U'}</div><div className="message-content">{m.image && <img className="attachment-preview" src={m.image} alt="Anexo"/>}<div className="message-text">{m.text || (busy && i === messages.length - 1 ? ' ' : '')}</div>{m.role === 'assistant' && m.text && <button className="speak-btn" onClick={() => speak(m.text)}><Volume2 size={15}/> Ouvir resposta</button>}</div></div>)}{busy && <div className="typing"><LoaderCircle size={16}/> Veloce está respondendo…</div>}<div ref={bottomRef}/></div>}
      </section>
      <footer>
        {attachment && <div className="attachment-chip">{attachment.preview && <img src={attachment.preview} alt="Prévia"/>}<span>{attachment.name}</span><button onClick={() => setAttachment(null)} aria-label="Remover anexo"><X size={15}/></button></div>}
        <div className="composer"><textarea value={prompt} onChange={e => setPrompt(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} placeholder="Mensagem para o Veloce AI…" rows={1}/>
          <div className="composer-actions"><div><button className="tool" title="Anexar arquivo" onClick={() => fileRef.current?.click()}><Paperclip/></button><button className="tool" title="Tirar foto" onClick={takePhoto}><CameraIcon size={18}/></button><button className={listening ? 'tool listening' : 'tool'} title="Falar" onClick={startVoice}><Mic/></button></div><button className="send" onClick={send} disabled={busy || (!prompt.trim() && !attachment)} aria-label="Enviar"><ArrowUp/></button></div>
        </div>
        <input ref={fileRef} type="file" hidden accept="image/*,.txt,.md,.csv,.json,.xml,.html,.pdf" onChange={e => readFile(e.target.files?.[0])}/>
        <small className="disclaimer">O Veloce AI pode cometer erros. Confira informações importantes.</small>
      </footer>
    </main>{menu && <button className="scrim" onClick={() => setMenu(false)} aria-label="Fechar menu"/>}
    {settingsOpen && <div className="modal-backdrop" onClick={() => setSettingsOpen(false)}><section className="settings-modal" onClick={e => e.stopPropagation()}><div className="modal-head"><div><h2>Configurações</h2><p>Conecte o modelo gratuito do Groq.</p></div><button className="icon-btn" onClick={() => setSettingsOpen(false)}><X/></button></div><label className="field-label" htmlFor="groq-key">Chave de API do Groq</label><input id="groq-key" className="key-input" type="password" value={keyDraft} onChange={e => setKeyDraft(e.target.value)} placeholder="gsk_…"/><p className="helper">Crie uma chave gratuita em <a href="https://console.groq.com/keys" target="_blank" rel="noreferrer">console.groq.com/keys</a>. O Veloce usa o modelo {MODEL} com respostas em streaming.</p><p className="security-note"><KeyRound size={15}/> A chave fica salva localmente neste aparelho. Para um app distribuído ao público, o ideal é movê-la para um servidor seguro.</p><div className="modal-actions"><button className="secondary-btn" onClick={() => { setKeyDraft(''); localStorage.removeItem('veloce-groq-key'); setApiKey(''); setSettingsOpen(false); }}>Remover chave</button><button className="primary-btn" onClick={saveKey}>Salvar conexão</button></div></section></div>}
    {notice && <button className="toast" onClick={() => setNotice('')}>{notice} <X size={14}/></button>}
  </div>;
}
