import React, { createContext, useContext, useRef, useState } from 'react';
import { useApp } from './AppContext';
import {
  AiPermissions,
  DEFAULT_AI_PERMISSIONS,
  SavedChatSession,
  createNewChatSession,
  getActiveChatId,
  getLocalAiPermissions,
  getLocalGeminiKey,
  loadSavedChats,
  runGeminiCopilotTurn,
  saveAllChats,
  setActiveChatId,
} from '../ai/geminiCopilot';

interface PendingImage {
  base64: string;
  mimeType: string;
  previewUrl: string;
}

interface AiCopilotContextValue {
  drawerOpen: boolean;
  setDrawerOpen: (open: boolean) => void;
  sessions: SavedChatSession[];
  currentSession: SavedChatSession;
  busy: boolean;
  statusText: string;
  draftInput: string;
  setDraftInput: (v: string) => void;
  pendingImage: PendingImage | null;
  setPendingImage: (img: PendingImage | null) => void;
  sendMessage: (rawText?: string) => Promise<void>;
  stopRequest: () => void;
  switchSession: (id: string) => void;
  startNewChat: () => void;
  deleteSession: (id: string) => void;
  effectiveApiKey: string;
  effectivePermissions: AiPermissions;
  lastReplyEvent: { id: number; text: string } | null;
}

const AiCopilotContext = createContext<AiCopilotContextValue | null>(null);

export function AiCopilotProvider({ children }: { children: React.ReactNode }) {
  const { settings, refreshSettings, bumpDataVersion } = useApp();

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [sessions, setSessions] = useState<SavedChatSession[]>(() => {
    const existing = loadSavedChats();
    if (existing.length > 0) return existing;
    const fresh = createNewChatSession();
    saveAllChats([fresh]);
    setActiveChatId(fresh.id);
    return [fresh];
  });
  const [currentId, setCurrentId] = useState<string>(() => {
    const all = loadSavedChats();
    const savedActive = getActiveChatId();
    return all.find((s) => s.id === savedActive)?.id || all[0]?.id || createNewChatSession().id;
  });

  const [busy, setBusy] = useState(false);
  const [statusText, setStatusText] = useState('');
  const [draftInput, setDraftInput] = useState('');
  const [pendingImage, setPendingImage] = useState<PendingImage | null>(null);
  const [lastReplyEvent, setLastReplyEvent] = useState<{ id: number; text: string } | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const currentSession = sessions.find((s) => s.id === currentId) || sessions[0];

  const effectiveApiKey = (settings?.geminiApiKey || getLocalGeminiKey() || '').trim();
  const effectivePermissions: AiPermissions =
    getLocalAiPermissions() || settings?.aiPermissions || DEFAULT_AI_PERMISSIONS;

  const upsertSession = (updated: SavedChatSession) => {
    setSessions((prev) => {
      const next = [updated, ...prev.filter((s) => s.id !== updated.id)];
      saveAllChats(next);
      return next;
    });
  };

  const switchSession = (id: string) => {
    abortRef.current?.abort();
    setBusy(false);
    setStatusText('');
    setCurrentId(id);
    setActiveChatId(id);
  };

  const startNewChat = () => {
    abortRef.current?.abort();
    setBusy(false);
    setStatusText('');
    const fresh = createNewChatSession();
    upsertSession(fresh);
    setCurrentId(fresh.id);
    setActiveChatId(fresh.id);
  };

  const deleteSession = (id: string) => {
    if (id === currentId) {
      abortRef.current?.abort();
      setBusy(false);
      setStatusText('');
    }
    setSessions((prev) => {
      const remaining = prev.filter((s) => s.id !== id);
      const nextList = remaining.length > 0 ? remaining : [createNewChatSession()];
      saveAllChats(nextList);
      if (id === currentId) {
        setCurrentId(nextList[0].id);
        setActiveChatId(nextList[0].id);
      }
      return nextList;
    });
  };

  const stopRequest = () => {
    abortRef.current?.abort();
  };

  const sendMessage = async (rawText?: string) => {
    if (busy) return;
    const text = (rawText ?? draftInput).trim();
    const img = pendingImage;
    if (!text && !img) return;

    const finalPrompt =
      text || 'Extract details from this image and create or update the appropriate business record.';
    if (!rawText) setDraftInput('');
    setPendingImage(null);

    const sessionAtStart = currentSession;
    const userBubble = {
      id: `u_${Date.now()}`,
      isUser: true,
      text: img ? `[Image Attached]\n${finalPrompt}` : finalPrompt,
      timestampMs: Date.now(),
    };
    const nextTitle =
      sessionAtStart.title === 'New Conversation'
        ? finalPrompt.slice(0, 38) + (finalPrompt.length > 38 ? '...' : '')
        : sessionAtStart.title;

    const withUser: SavedChatSession = {
      ...sessionAtStart,
      title: nextTitle,
      updatedAtMs: Date.now(),
      messages: [...sessionAtStart.messages, userBubble],
    };
    upsertSession(withUser);

    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);
    setStatusText('Connecting to Gemini...');

    try {
      const { response, updatedTurns } = await runGeminiCopilotTurn({
        prompt: finalPrompt,
        imageBase64: img?.base64,
        imageMimeType: img?.mimeType,
        apiKey: effectiveApiKey,
        permissions: effectivePermissions,
        previousTurns: sessionAtStart.memoryTurns || [],
        signal: controller.signal,
        onProgress: setStatusText,
      });

      const botBubble = {
        id: `b_${Date.now()}`,
        isUser: false,
        text: response.reply,
        actions: response.actionsExecuted,
        links: response.changedRoutes,
        timestampMs: Date.now(),
      };

      upsertSession({
        ...withUser,
        updatedAtMs: Date.now(),
        messages: [...withUser.messages, botBubble],
        memoryTurns: updatedTurns,
      });

      if (response.settingsChanged) {
        await refreshSettings();
      }
      if (response.requiresRefresh) {
        bumpDataVersion();
        window.dispatchEvent(new CustomEvent('ol-data-mutated'));
      }
      setLastReplyEvent({ id: Date.now(), text: response.reply });
    } catch (err) {
      const isAbort = err instanceof DOMException && err.name === 'AbortError';
      const botBubble = {
        id: `b_${Date.now()}`,
        isUser: false,
        text: isAbort
          ? 'Stopped request.'
          : `Gemini execution error: ${err instanceof Error ? err.message : 'Unexpected failure'}`,
        timestampMs: Date.now(),
      };
      upsertSession({
        ...withUser,
        updatedAtMs: Date.now(),
        messages: [...withUser.messages, botBubble],
      });
    } finally {
      setBusy(false);
      setStatusText('');
      abortRef.current = null;
    }
  };

  return (
    <AiCopilotContext.Provider
      value={{
        drawerOpen,
        setDrawerOpen,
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
      }}
    >
      {children}
    </AiCopilotContext.Provider>
  );
}

export function useAiCopilot() {
  const ctx = useContext(AiCopilotContext);
  if (!ctx) throw new Error('useAiCopilot must be used inside AiCopilotProvider');
  return ctx;
}

