import { useCallback, useEffect, useRef, useState } from "react";
import {
  ChatMessage,
  Conversation,
  DocumentInfo,
  deleteConversation,
  deleteDocument,
  getHealth,
  getMessages,
  listConversations,
  listDocuments,
  streamChat,
  uploadDocument,
} from "./api/client";
import Sidebar from "./components/Sidebar";
import ChatWindow from "./components/ChatWindow";
import Composer from "./components/Composer";
import ModeBadge from "./components/ModeBadge";

export default function App() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [documents, setDocuments] = useState<DocumentInfo[]>([]);
  const [activeId, setActiveId] = useState<string>();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [streaming, setStreaming] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [toast, setToast] = useState<string>();
  const [ragEnabled, setRagEnabled] = useState(true);
  const [mode, setMode] = useState<string>();
  const abortRef = useRef<AbortController>();
  const toastTimerRef = useRef<number>();

  const notify = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(undefined), 4000);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!sidebarOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setSidebarOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [sidebarOpen]);

  const refreshConversations = useCallback(
    () => listConversations().then(setConversations).catch((e) => notify(e.message)),
    [notify],
  );
  const refreshDocuments = useCallback(
    () => listDocuments().then(setDocuments).catch((e) => notify(e.message)),
    [notify],
  );

  useEffect(() => {
    getHealth()
      .then((h) => {
        setRagEnabled(h.rag_enabled);
        setMode(h.provider);
      })
      .catch(() => undefined);
    refreshConversations();
    refreshDocuments();
  }, [refreshConversations, refreshDocuments]);

  const updateLastAssistant = (fn: (m: ChatMessage) => ChatMessage) =>
    setMessages((prev) => [...prev.slice(0, -1), fn(prev[prev.length - 1])]);

  async function send(text: string) {
    if (streaming) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setStreaming(true);
    setMessages((prev) => [...prev, { role: "user", content: text }, { role: "assistant", content: "" }]);
    try {
      await streamChat(
        text,
        activeId,
        {
          meta: (id) => {
            if (id !== activeId) setActiveId(id);
            refreshConversations();
          },
          token: (t) => updateLastAssistant((m) => ({ ...m, content: m.content + t })),
          done: () => refreshConversations(),
          error: (msg) => updateLastAssistant((m) => ({ ...m, error: msg })),
        },
        controller.signal,
      );
    } catch (e) {
      if (!controller.signal.aborted) {
        updateLastAssistant((m) => ({ ...m, error: (e as Error).message }));
      }
    } finally {
      setStreaming(false);
      abortRef.current = undefined;
    }
  }

  async function selectConversation(id: string) {
    if (streaming) return;
    setActiveId(id);
    setSidebarOpen(false);
    try {
      setMessages(await getMessages(id));
    } catch (e) {
      notify((e as Error).message);
    }
  }

  function newChat() {
    if (streaming) return;
    setActiveId(undefined);
    setMessages([]);
    setSidebarOpen(false);
  }

  async function removeConversation(id: string) {
    try {
      await deleteConversation(id);
      if (id === activeId) newChat();
      refreshConversations();
      notify("Conversation deleted");
    } catch (e) {
      notify((e as Error).message);
    }
  }

  async function upload(file: File) {
    const doc = await uploadDocument(file);
    notify(`Indexed ${doc.source} (${doc.chunks} chunks)`);
    refreshDocuments();
  }

  async function removeDocument(doc: DocumentInfo) {
    try {
      await deleteDocument(doc.document_id);
      refreshDocuments();
      notify(`Removed ${doc.source}`);
    } catch (e) {
      notify((e as Error).message);
    }
  }

  const activeTitle = conversations.find((c) => c.id === activeId)?.title ?? "New chat";

  return (
    <div className={`app ${sidebarOpen ? "sidebar-open" : ""}`}>
      <header className="topbar">
        <button
          className="menu-btn"
          type="button"
          aria-label={sidebarOpen ? "Close sidebar" : "Open sidebar"}
          aria-expanded={sidebarOpen}
          onClick={() => setSidebarOpen((o) => !o)}
        >
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round">
            <path d="M3 5h14M3 10h14M3 15h14" />
          </svg>
        </button>
        <span className="brand">
          <svg className="brand-mark" viewBox="0 0 32 32" aria-hidden="true">
            <rect width="32" height="32" rx="9" fill="#3f6fb5" />
            <path d="M8 11a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3h-6l-4 3v-3a3 3 0 0 1-3-3z" fill="#ffffff" />
          </svg>
          <span className="brand-wordmark">Foundry</span>
        </span>
        <h1 className="topbar-title">{activeTitle}</h1>
        <ModeBadge mode={mode} />
      </header>
      <div className="app-body">
      <Sidebar
        conversations={conversations}
        documents={documents}
        activeId={activeId}
        ragEnabled={ragEnabled}
        onNewChat={newChat}
        onSelect={selectConversation}
        onDelete={removeConversation}
        onUpload={upload}
        onDeleteDocument={removeDocument}
        onUploadError={notify}
      />
      <div className="scrim" aria-hidden="true" onClick={() => setSidebarOpen(false)} />
      <main className="main">
        <ChatWindow
          messages={messages}
          streaming={streaming}
          documentCount={documents.length}
          ragEnabled={ragEnabled}
          onPickStarter={send}
        />
        <Composer streaming={streaming} onSend={send} onStop={() => abortRef.current?.abort()} />
      </main>
      </div>
      {toast && (
        <div className="toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  );
}
