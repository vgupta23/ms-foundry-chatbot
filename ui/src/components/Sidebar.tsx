import { useState } from "react";
import { Conversation, DocumentInfo } from "../api/client";
import UploadButton from "./UploadButton";

interface Props {
  conversations: Conversation[];
  documents: DocumentInfo[];
  activeId?: string;
  ragEnabled: boolean;
  onNewChat(): void;
  onSelect(id: string): void;
  onDelete(id: string): void;
  onUpload(file: File): Promise<void>;
  onDeleteDocument(doc: DocumentInfo): void;
  onUploadError(message: string): void;
}

function relativeTime(iso: string): string {
  const seconds = (Date.now() - new Date(iso).getTime()) / 1000;
  if (seconds < 60) return "Just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  return new Date(iso).toLocaleDateString();
}

export default function Sidebar(p: Props) {
  const [confirmConvId, setConfirmConvId] = useState<string>();
  const [confirmDocId, setConfirmDocId] = useState<string>();

  return (
    <aside className="sidebar" aria-label="Workspace navigation">
      <button className="new-chat" type="button" onClick={p.onNewChat}>
        New chat
      </button>

      <section className="conversations-section" aria-label="Conversations">
        <h2 className="section-label">Conversations</h2>
        <nav className="conversations" aria-label="Conversation history">
          {p.conversations.length === 0 && <p className="sidebar-empty">No conversations yet.</p>}
          {p.conversations.map((c) => {
            const confirming = confirmConvId === c.id;
            return (
              <div key={c.id} className={`conv ${c.id === p.activeId ? "active" : ""}`}>
                <button
                  className="conv-main"
                  type="button"
                  onClick={() => {
                    setConfirmConvId(undefined);
                    p.onSelect(c.id);
                  }}
                  title={c.title}
                >
                  <span className="conv-title">{c.title}</span>
                  <span className="conv-time">{relativeTime(c.updated_at)}</span>
                </button>
                {confirming ? (
                  <span className="inline-confirm">
                    <button
                      className="confirm-btn delete"
                      type="button"
                      aria-label={`Confirm delete ${c.title}`}
                      onClick={() => {
                        setConfirmConvId(undefined);
                        p.onDelete(c.id);
                      }}
                    >
                      Delete
                    </button>
                    <button
                      className="confirm-btn cancel"
                      type="button"
                      aria-label="Cancel delete"
                      onClick={() => setConfirmConvId(undefined)}
                    >
                      Cancel
                    </button>
                  </span>
                ) : (
                  <button
                    className="row-action danger"
                    type="button"
                    aria-label={`Delete ${c.title}`}
                    onClick={() => setConfirmConvId(c.id)}
                  >
                    Remove
                  </button>
                )}
              </div>
            );
          })}
        </nav>
      </section>

      <section className="documents" aria-label="Documents">
        <div className="documents-header">
          <h2 className="section-label">Documents</h2>
          {p.documents.length > 0 && <span className="doc-count">{p.documents.length}</span>}
        </div>
        <ul className="doc-list">
          {p.documents.length === 0 && <li className="sidebar-empty">None uploaded.</li>}
          {p.documents.map((d) => {
            const confirming = confirmDocId === d.document_id;
            return (
              <li key={d.document_id} className="doc">
                <div className="doc-info" title={`${d.source} (${d.chunks} chunks)`}>
                  <span className="doc-name">{d.source}</span>
                  <span className="doc-meta">{d.chunks} chunks</span>
                </div>
                {confirming ? (
                  <span className="inline-confirm">
                    <button
                      className="confirm-btn delete"
                      type="button"
                      aria-label={`Confirm delete ${d.source}`}
                      onClick={() => {
                        setConfirmDocId(undefined);
                        p.onDeleteDocument(d);
                      }}
                    >
                      Delete
                    </button>
                    <button
                      className="confirm-btn cancel"
                      type="button"
                      aria-label="Cancel delete"
                      onClick={() => setConfirmDocId(undefined)}
                    >
                      Cancel
                    </button>
                  </span>
                ) : (
                  <button
                    className="row-action danger"
                    type="button"
                    aria-label={`Delete ${d.source}`}
                    onClick={() => setConfirmDocId(d.document_id)}
                  >
                    Remove
                  </button>
                )}
              </li>
            );
          })}
        </ul>
        {p.ragEnabled ? (
          <UploadButton onUpload={p.onUpload} onError={p.onUploadError} />
        ) : (
          <p className="upload-disabled">Upload disabled: no embedding model is configured on the server.</p>
        )}
      </section>
    </aside>
  );
}
