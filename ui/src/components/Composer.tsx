import { KeyboardEvent, useState } from "react";

interface Props {
  streaming: boolean;
  onSend(text: string): void;
  onStop(): void;
}

export default function Composer({ streaming, onSend, onStop }: Props) {
  const [text, setText] = useState("");

  function submit() {
    const value = text.trim();
    if (!value || streaming) return;
    onSend(value);
    setText("");
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  }

  return (
    <div className="composer-wrap">
      <div className="composer">
        <div className="composer-row">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Message the assistant"
            rows={1}
            aria-label="Message"
            aria-describedby="composer-hint"
          />
          {streaming ? (
            <button className="send stop" type="button" onClick={onStop}>
              Stop
            </button>
          ) : (
            <button className="send" type="button" onClick={submit} disabled={!text.trim()}>
              Send
            </button>
          )}
        </div>
        <span id="composer-hint" className="composer-hint">
          Press Enter to send, Shift+Enter for a new line.
        </span>
      </div>
    </div>
  );
}
