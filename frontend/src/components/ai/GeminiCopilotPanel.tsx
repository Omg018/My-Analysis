import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Sparkles,
  Send,
  StopCircle,
  Mic,
  Camera,
  History,
  MessageSquarePlus,
  Trash2,
  Volume2,
  VolumeX,
  Settings as SettingsIcon,
  X,
  CheckCircle2,
  MapPin,
} from 'lucide-react';
import { useAiCopilot } from '../../context/AiCopilotContext';
import { useApp } from '../../context/AppContext';
import { apiRequest } from '../../api/client';
import {
  AiPermissions,
  DEFAULT_AI_PERMISSIONS,
  setLocalAiPermissions,
  setLocalGeminiKey,
} from '../../ai/geminiCopilot';

const QUICK_PROMPTS = [
  'How much did I earn this month?',
  'Show pending payments',
  'Which software is most profitable?',
  'List upcoming follow-ups',
  'Log expense ₹1500 for Hosting via UPI',
  'List active projects',
];

function MarkdownText({ text }: { text: string }) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');

  const renderInline = (line: string) => {
    const parts: React.ReactNode[] = [];
    const regex = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g;
    let last = 0;
    let match: RegExpExecArray | null;
    let idx = 0;
    while ((match = regex.exec(line)) !== null) {
      if (match.index > last) {
        parts.push(line.slice(last, match.index));
      }
      const token = match[0];
      if (token.startsWith('**') && token.endsWith('**')) {
        parts.push(<strong key={idx++} className="font-bold">{token.slice(2, -2)}</strong>);
      } else if (token.startsWith('`') && token.endsWith('`')) {
        parts.push(
          <code key={idx++} className="px-1 py-0.5 rounded bg-black/20 font-mono text-[11px]">
            {token.slice(1, -1)}
          </code>
        );
      } else if (token.startsWith('*') && token.endsWith('*')) {
        parts.push(<em key={idx++}>{token.slice(1, -1)}</em>);
      }
      last = regex.lastIndex;
    }
    if (last < line.length) parts.push(line.slice(last));
    return parts;
  };

  return (
    <div className="space-y-1 leading-relaxed whitespace-pre-wrap break-words">
      {lines.map((rawLine, i) => {
        const heading = rawLine.match(/^#{1,6}\s+(.*)$/);
        if (heading) {
          return (
            <p key={i} className="font-bold text-xs pt-0.5">
              {renderInline(heading[1])}
            </p>
          );
        }
        const trimmed = rawLine.trimStart();
        if (trimmed.startsWith('* ') || trimmed.startsWith('- ')) {
          return (
            <p key={i} className="pl-2">
              • {renderInline(trimmed.slice(2))}
            </p>
          );
        }
        return <p key={i}>{rawLine ? renderInline(rawLine) : '\u00A0'}</p>;
      })}
    </div>
  );
}

async function compressImageFile(file: File): Promise<{ base64: string; mimeType: string; previewUrl: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 1280;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
        resolve({
          base64: dataUrl.split(',')[1] || '',
          mimeType: 'image/jpeg',
          previewUrl: dataUrl,
        });
      };
      img.onerror = reject;
      img.src = String(reader.result);
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export function GeminiCopilotPanel({
  onCloseDrawer,
  className = '',
}: {
  onCloseDrawer?: () => void;
  className?: string;
}) {
  const navigate = useNavigate();
  const { settings, refreshSettings, notify } = useApp();
  const {
    sessions,
    currentSession,
    busy,
    statusText,
    draftInput,
    setDraftInput,
    pendingImage,
    setPendingImage,
    sendMessage,
    stopRequest,
    switchSession,
    startNewChat,
    deleteSession,
    effectiveApiKey,
    effectivePermissions,
    lastReplyEvent,
  } = useAiCopilot();

  const [speakReplies, setSpeakReplies] = useState(false);
  const [showSaved, setShowSaved] = useState(false);
  const [showConfig, setShowConfig] = useState(false);
  const [listening, setListening] = useState(false);
  const [keyInput, setKeyInput] = useState(effectiveApiKey);
  const [permsInput, setPermsInput] = useState<AiPermissions>(effectivePermissions);

  const listEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setKeyInput(effectiveApiKey);
    setPermsInput(effectivePermissions);
  }, [effectiveApiKey, settings?.aiPermissions]);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [currentSession.messages.length, busy]);

  const speakText = (text: string) => {
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const clean = text.replace(/\*\*|\*|`|#{1,6}\s?/g, '').slice(0, 600);
    const u = new SpeechSynthesisUtterance(clean);
    u.lang = 'en-IN';
    window.speechSynthesis.speak(u);
  };

  useEffect(() => {
    if (speakReplies && lastReplyEvent) {
      speakText(lastReplyEvent.text);
    }
  }, [lastReplyEvent?.id]);

  const handleVoiceDictation = () => {
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      notify('Voice dictation is not supported in this browser (use Chrome/Edge).', 'info');
      return;
    }
    const rec = new SpeechRec();
    rec.lang = 'en-IN';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    setListening(true);
    rec.onresult = (event: any) => {
      const spoken = event.results?.[0]?.[0]?.transcript || '';
      if (spoken.trim()) {
        setDraftInput(draftInput.trim() ? `${draftInput.trimEnd()} ${spoken}` : spoken);
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    rec.start();
  };

  const handleImagePick = async (file?: File) => {
    if (!file) return;
    try {
      const img = await compressImageFile(file);
      setPendingImage(img);
    } catch {
      notify('Could not read image file', 'error');
    }
  };

  const saveQuickConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalGeminiKey(keyInput);
    setLocalAiPermissions(permsInput);
    try {
      await apiRequest('/settings', {
        method: 'PUT',
        body: JSON.stringify({
          geminiApiKey: keyInput.trim() || null,
          aiPermissions: permsInput,
        }),
      });
      await refreshSettings();
      notify('Gemini API key & permissions saved to account settings');
    } catch {
      notify('Saved locally in this browser (Admin role needed to save company-wide)');
    }
    setShowConfig(false);
  };

  const openRoute = (route: string) => {
    navigate(route);
    onCloseDrawer?.();
  };

  return (
    <div className={`flex flex-col h-full bg-slate-900 text-slate-100 ${className}`}>
      {/* Header */}
      <div className="px-4 py-3 border-b border-navy-700 flex items-center justify-between gap-2 shrink-0 bg-navy-900">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-brand-400 shrink-0" />
            <h2 className="font-bold text-sm truncate">{currentSession.title}</h2>
          </div>
          <p className="text-[10px] text-slate-400">
            Gemini 4 Hydrogen • Full Software Control ({sessions.length} saved chats)
          </p>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => {
              setShowSaved((v) => !v);
              setShowConfig(false);
            }}
            title="Saved Chats"
            className={`p-1.5 rounded-lg hover:bg-navy-800 ${showSaved ? 'bg-brand-600 text-white' : 'text-slate-300'}`}
          >
            <History className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={startNewChat}
            title="New Conversation"
            className="p-1.5 rounded-lg text-slate-300 hover:bg-navy-800"
          >
            <MessageSquarePlus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              if (speakReplies) {
                setSpeakReplies(false);
                window.speechSynthesis?.cancel();
              } else {
                setSpeakReplies(true);
              }
            }}
            title={speakReplies ? 'Mute Voice Replies' : 'Speak Replies'}
            className={`p-1.5 rounded-lg hover:bg-navy-800 ${speakReplies ? 'text-emerald-400' : 'text-slate-400'}`}
          >
            {speakReplies ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => {
              setShowConfig((v) => !v);
              setShowSaved(false);
            }}
            title="Gemini API Key & Permissions"
            className={`p-1.5 rounded-lg hover:bg-navy-800 ${showConfig ? 'bg-brand-600 text-white' : effectiveApiKey ? 'text-slate-300' : 'text-amber-400'}`}
          >
            <SettingsIcon className="w-4 h-4" />
          </button>
          {onCloseDrawer && (
            <button type="button" onClick={onCloseDrawer} className="p-1.5 rounded-lg text-slate-400 hover:bg-navy-800">
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Inline Quick Settings */}
      {showConfig && (
        <form onSubmit={saveQuickConfig} className="p-3 bg-navy-950 border-b border-navy-700 space-y-2.5 text-xs shrink-0">
          <div>
            <label className="block text-[11px] font-semibold mb-1 text-slate-300">Gemini API Key</label>
            <input
              type="password"
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value)}
              placeholder="Paste AIza... Gemini API key"
              className="w-full px-2.5 py-1.5 rounded bg-navy-900 border border-navy-700 text-white font-mono text-xs"
            />
          </div>
          <div className="grid grid-cols-2 gap-1.5 text-[11px]">
            {[
              { key: 'read', label: 'Read & Search' },
              { key: 'create', label: 'Create Records' },
              { key: 'edit', label: 'Edit & Update' },
              { key: 'finance', label: 'Billing & Finance' },
              { key: 'delete', label: 'Delete / Trash' },
            ].map((p) => (
              <label key={p.key} className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean((permsInput || DEFAULT_AI_PERMISSIONS)[p.key as keyof AiPermissions])}
                  onChange={(e) => setPermsInput({ ...permsInput, [p.key]: e.target.checked })}
                />
                <span>{p.label}</span>
              </label>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowConfig(false)} className="px-2.5 py-1 rounded border border-navy-700">
              Cancel
            </button>
            <button type="submit" className="px-3 py-1 rounded bg-brand-600 text-white font-semibold">
              Save
            </button>
          </div>
        </form>
      )}

      {/* Saved Chats Drawer */}
      {showSaved && (
        <div className="p-3 bg-navy-950 border-b border-navy-700 max-h-56 overflow-y-auto space-y-1.5 text-xs shrink-0">
          <p className="font-semibold text-slate-400 text-[11px] uppercase">Saved Conversations</p>
          {sessions.map((s) => (
            <div
              key={s.id}
              className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg cursor-pointer ${
                s.id === currentSession.id ? 'bg-brand-600/30 border border-brand-500/40' : 'bg-navy-900 hover:bg-navy-800'
              }`}
              onClick={() => {
                switchSession(s.id);
                setShowSaved(false);
              }}
            >
              <div className="min-w-0">
                <p className="font-medium truncate">{s.title}</p>
                <p className="text-[10px] text-slate-400">
                  {s.messages.length} msgs • {new Date(s.updatedAtMs).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' })}
                </p>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  deleteSession(s.id);
                }}
                className="p-1 rounded text-red-400 hover:bg-red-500/10 shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Quick Prompts */}
      <div className="px-3 py-2 flex gap-1.5 overflow-x-auto border-b border-navy-800 shrink-0">
        {QUICK_PROMPTS.map((qp) => (
          <button
            key={qp}
            type="button"
            disabled={busy}
            onClick={() => sendMessage(qp)}
            className="text-[11px] px-2.5 py-1 rounded-full bg-navy-800 hover:bg-brand-600 text-slate-200 whitespace-nowrap transition-colors"
          >
            {qp}
          </button>
        ))}
      </div>

      {/* Chat Messages */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-3 text-xs">
        {!effectiveApiKey && (
          <div className="p-2.5 rounded-lg bg-amber-950/50 border border-amber-500/40 text-amber-200 text-[11px] flex items-center justify-between gap-2">
            <span>No Gemini key set yet — using basic Q&A mode.</span>
            <button type="button" onClick={() => setShowConfig(true)} className="px-2 py-1 rounded bg-amber-600 text-white font-semibold shrink-0">
              Add Key
            </button>
          </div>
        )}

        {currentSession.messages.map((m) => (
          <div key={m.id} className={`flex ${m.isUser ? 'justify-end' : 'justify-start'}`}>
            <div
              className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 space-y-2 ${
                m.isUser ? 'bg-brand-600 text-white' : 'bg-navy-800 border border-navy-700 text-slate-100'
              }`}
            >
              <MarkdownText text={m.text} />

              {m.actions && m.actions.length > 0 && (
                <div className="space-y-0.5 pt-1 border-t border-white/10">
                  {m.actions.map((act, idx) => (
                    <p key={idx} className="text-[11px] text-emerald-400 font-semibold flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3 shrink-0" /> {act}
                    </p>
                  ))}
                </div>
              )}

              {m.links && m.links.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {m.links.map((route) => (
                    <button
                      key={route}
                      type="button"
                      onClick={() => openRoute(route)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-brand-600/25 hover:bg-brand-600/50 border border-brand-500/40 text-brand-200 text-[11px] font-medium"
                    >
                      <MapPin className="w-3 h-3" /> Open {route}
                    </button>
                  ))}
                </div>
              )}

              {!m.isUser && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => speakText(m.text)}
                    className="text-[10px] text-brand-300 hover:underline inline-flex items-center gap-1"
                  >
                    <Volume2 className="w-3 h-3" /> Read
                  </button>
                </div>
              )}
            </div>
          </div>
        ))}

        {busy && (
          <div className="flex items-center justify-between bg-navy-800/70 border border-navy-700 rounded-xl px-3 py-2">
            <div className="flex items-center gap-2 text-slate-300">
              <span className="w-2 h-2 rounded-full bg-brand-400 animate-ping" />
              <span>{statusText || 'Gemini is executing...'}</span>
            </div>
            <button
              type="button"
              onClick={stopRequest}
              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-red-600/20 text-red-400 hover:bg-red-600/30 font-semibold"
            >
              <StopCircle className="w-3.5 h-3.5" /> Stop
            </button>
          </div>
        )}

        <div ref={listEndRef} />
      </div>

      {/* Pending Image Preview */}
      {pendingImage && (
        <div className="px-3 py-2 bg-navy-950 border-t border-navy-800 flex items-center justify-between gap-2 text-xs shrink-0">
          <div className="flex items-center gap-2">
            <img src={pendingImage.previewUrl} alt="Attachment" className="w-10 h-10 object-cover rounded border border-navy-700" />
            <span className="text-slate-300">Photo ready to send</span>
          </div>
          <button type="button" onClick={() => setPendingImage(null)} className="text-red-400 hover:underline">
            Remove
          </button>
        </div>
      )}

      {/* Composer */}
      <div className="p-3 border-t border-navy-700 bg-navy-900 shrink-0">
        <div className="flex items-end gap-1.5">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              handleImagePick(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            title="Upload / Capture Image"
            className="p-2 rounded-lg bg-navy-800 hover:bg-navy-700 text-slate-200 shrink-0"
          >
            <Camera className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleVoiceDictation}
            title="Voice Dictation (inserts into text box)"
            className={`p-2 rounded-lg shrink-0 ${listening ? 'bg-red-600 text-white animate-pulse' : 'bg-brand-700 hover:bg-brand-600 text-white'}`}
          >
            <Mic className="w-4 h-4" />
          </button>
          <textarea
            rows={2}
            value={draftInput}
            onChange={(e) => setDraftInput(e.target.value)}
            onPaste={(e) => {
              const imgItem = Array.from(e.clipboardData?.items || []).find((i) => i.type.startsWith('image/'));
              const f = imgItem?.getAsFile();
              if (f) handleImagePick(f);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                sendMessage();
              }
            }}
            placeholder="Ask, dictate, paste image, or tell AI to edit anything..."
            className="flex-1 px-3 py-2 text-xs rounded-xl bg-navy-950 border border-navy-700 text-white resize-y max-h-28 focus:outline-none focus:ring-2 focus:ring-brand-500"
          />
          {busy ? (
            <button
              type="button"
              onClick={stopRequest}
              title="Stop Request"
              className="p-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white shrink-0"
            >
              <StopCircle className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              disabled={!draftInput.trim() && !pendingImage}
              onClick={() => sendMessage()}
              title="Send"
              className="p-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-40 text-white shrink-0"
            >
              <Send className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

