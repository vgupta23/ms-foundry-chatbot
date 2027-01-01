import { useEffect, useRef } from "react";
import { ChatMessage } from "../api/client";
import MessageBubble from "./MessageBubble";

interface Props {
  messages: ChatMessage[];
  streaming: boolean;
  documentCount: number;
  ragEnabled: boolean;
  onPickStarter(prompt: string): void;
}

const DOC_STARTERS = [
  "Summarize the main points across my uploaded documents",
  "List any deadlines, requirements, or key figures mentioned",
  "Compare how my documents cover the core topic",
];

const GENERAL_STARTERS = [
  "Help me outline a clear technical design brief",
  "Explain retrieval-augmented generation in plain terms",
  "Draft a concise checklist for reviewing a pull request",
];

export default function ChatWindow({
  messages,
  streaming,
  documentCount,
  ragEnabled,
  onPickStarter,
}: Props) {
  const scroller = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);

  useEffect(() => {
    const el = scroller.current;
    if (el && pinned.current) el.scrollTop = el.scrollHeight;
  }, [messages]);

  function onScroll() {
    const el = scroller.current;
    if (el) pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
  }

  if (messages.length === 0) {
    const hasDocs = documentCount > 0;
    const starters = hasDocs ? DOC_STARTERS : GENERAL_STARTERS;
    const subtitle = hasDocs
      ? `${documentCount} indexed ${documentCount === 1 ? "document is" : "documents are"} ready for retrieval.`
      : ragEnabled
        ? "Start a conversation or upload PDF, text, or Markdown files in the sidebar."
        : "Start a conversation with the configured model.";

    return (
      <div className="chat chat-empty">
        <div className="empty-stage">
          <h2>Ask your knowledge base</h2>
          <p>{subtitle}</p>
          <div className="starter-list" role="list" aria-label="Suggested prompts">
            {starters.map((prompt) => (
              <button
                key={prompt}
                type="button"
                className="starter-item"
                role="listitem"
                onClick={() => onPickStarter(prompt)}
              >
                <span>{prompt}</span>
                <span className="starter-arrow" aria-hidden="true">→</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="chat" ref={scroller} onScroll={onScroll}>
      <div className="chat-inner">
        {messages.map((m, i) => (
          <MessageBubble
            key={i}
            message={m}
            pending={streaming && i === messages.length - 1 && m.role === "assistant" && !m.content}
          />
        ))}
      </div>
    </div>
  );
}
