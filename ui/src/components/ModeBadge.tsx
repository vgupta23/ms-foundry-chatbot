// Shows which APP_MODE the API is running in, so it is always clear where chat and embeddings come from.
const MODES: Record<string, { label: string; detail: string }> = {
  local: { label: "Local", detail: "Chat: OpenAI API · Embeddings: local Ollama" },
  gemini: { label: "Gemini", detail: "Chat and embeddings: Google Gemini" },
  azure: { label: "Azure", detail: "Chat and embeddings: Azure AI Foundry" },
};

export default function ModeBadge({ mode }: { mode?: string }) {
  if (!mode) return <span className="mode-badge mode-unknown" title="API mode unavailable">Mode: unknown</span>;
  const info = MODES[mode] ?? { label: mode, detail: `App mode: ${mode}` };
  return (
    <span className={`mode-badge mode-${MODES[mode] ? mode : "unknown"}`} title={info.detail} role="status">
      <span className="mode-dot" aria-hidden="true" />
      {info.label} mode
    </span>
  );
}
