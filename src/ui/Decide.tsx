import { useEffect, useRef, useState } from "react";
import { useDraft } from "./common.tsx";
import type { Ask, Round } from "../core.ts";
export function Decide({
  body,
  draftKey,
  answer,
  busy,
}: {
  draftKey: string;
  body: Extract<Ask["body"], { type: "decide" }>;
  answer: (a: NonNullable<Round["answer"]>) => void;
  busy: boolean;
}) {
  const options = body.options.map((o, i) => ({ ...o, id: i + 1 })),
    recommended = body.recommend;
  const [text, setText] = useDraft(draftKey),
    [other, setOther] = useState(!!text);

  const list = useRef<HTMLOListElement>(null);
  const ordered = [...options].sort((a, b) => Number(b.id === recommended) - Number(a.id === recommended));
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && e.target.closest("textarea, input");
      const n = Number(e.key);
      if (
        typing ||
        document.querySelector("dialog[open],.quick-menu,.side-panel") ||
        e.altKey ||
        e.metaKey ||
        e.ctrlKey ||
        !Number.isInteger(n) ||
        n < 1
      )
        return;
      const choice = list.current?.querySelectorAll<HTMLButtonElement>(".choice")[n - 1];
      if (!choice) return;
      e.preventDefault();
      choice.focus();
    };

    addEventListener("keydown", onKey, true);
    return () => removeEventListener("keydown", onKey, true);
  }, []);
  return (
    <ol className="choices" ref={list}>
      {ordered.map((o, i) => (
        <li key={o.id}>
          <button
            className="choice"
            onClick={() => void answer({ action: "choose", choice: o.id })}
            disabled={busy}
          >
            <span className="choice-key">{i + 1}</span>
            <span className="choice-text">
              <span className="choice-label">
                {o.label}
                {o.id === recommended && <span className="choice-tag">Recommended</span>}
              </span>
              {o.note && <span className="choice-note">{o.note}</span>}
            </span>
          </button>
        </li>
      ))}
      <li>
        <button
          className={`choice other${other ? " open" : ""}`}
          onClick={() => setOther(!other)}
          disabled={busy}
          aria-expanded={other}
        >
          <span className="choice-key">{ordered.length + 1}</span>
          <span className="choice-text">
            <span className="choice-label">Something else</span>
          </span>
        </button>
        {other && (
          <div className="choice-other">
            <textarea
              maxLength={4000}
              autoFocus
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={2}
              placeholder="What you want instead"
            />
            <button
              className="btn primary"
              disabled={busy || !text.trim()}
              onClick={() => answer({ action: "change", text })}
            >
              Hand back
            </button>
          </div>
        )}
      </li>
    </ol>
  );
}
