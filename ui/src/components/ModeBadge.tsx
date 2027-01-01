// Plain typographic provider readout showing which APP_MODE the API is running in.
const MODES: Record<string, { label: string; detail: string }> = {
  local: { label: "Local", detail: "Chat: OpenAI API. Embeddings: local Ollama." },
  gemini: { label: "Gemini", detail: "Chat and embeddings: Google Gemini." },
  azure: { label: "Azure", detail: "Chat and embeddings: Azure AI Foundry." },
};

export default function ModeBadge({ mode }: { mode?: string }) {
  if (!mode) {
    return (
      <span className="mode-readout" title="API provider unavailable" role="status">
        Provider: unavailable
      </span>
    );
  }
  const info = MODES[mode] ?? { label: mode, detail: `App mode: ${mode}` };
  return (
    <span className="mode-readout" title={info.detail} role="status">
      Provider: <strong>{info.label}</strong>
    </span>
  );
}
