import { useEffect, useRef, useState } from "react";
import type { Ask, Round } from "../core.ts";
import { useDraft, Modal } from "./common.tsx";
import { Files, Thumbnail } from "./Files.tsx";
import { CheckIcon } from "./icons.tsx";

export type Decision = Extract<Ask["body"], { type: "decide" }>;
type Props = {
  body: Decision;
  busy?: boolean;
  chosen?: number;
  draftKey: string;
  answer?: (a: NonNullable<Round["answer"]>) => unknown;
};
export function Variants({ body, answer, busy, chosen, draftKey }: Props) {
  const { options, recommend } = body;
  const [index, show] = useState<number | null>(null);
  const [feedback, write] = useDraft(draftKey + "-feedback"),
    [change, edit] = useState<number | null>(feedback ? 0 : null);
  const field = useRef<HTMLTextAreaElement>(null);
  const visual = options.some((o) => o.file?.type.startsWith("image/"));
  const take = index === null ? null : options[index];
  const tag = (i: number) =>
    chosen === i + 1 ? "Picked" : !chosen && recommend === i + 1 ? "Recommended" : "";
  const subject = visual ? "these pictures" : "the original concept";
  const another = (i?: number) =>
    answer?.({
      action: "change",
      fromChoice: i === undefined ? undefined : i + 1,
      text:
        i === undefined
          ? "Show a new set of different approaches."
          : "Bring back new options in the direction of “" + options[i].label + "”.",
      variations: {
        count: options.length,
        what: i === undefined ? subject : ("more like " + options[i].label).slice(0, 300),
        lens: i === undefined ? "mixed" : "rivals",
      },
    });
  useEffect(() => {
    if (!answer && index === null) return;
    function key(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        (e.target as HTMLElement)?.closest?.("textarea,input,select,[contenteditable=true]")
      )
        return;
      if (index === null && document.querySelector("dialog[open],.side-panel,.quick-menu")) return;
      const n = Number(e.key);
      if (Number.isInteger(n) && n >= 1 && n <= options.length) {
        e.preventDefault();
        show(n - 1);
      }
      if (index !== null && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
        e.preventDefault();
        show((index + (e.key === "ArrowRight" ? 1 : -1) + options.length) % options.length);
      }
    }
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [index, answer, options]);
  useEffect(() => {
    if (change !== null) field.current?.focus();
  }, [change]);
  return (
    <section className="variant-picker">
      <ol className={"variant-options" + (visual ? " visual" : "")}>
        {options.map((o, i) => (
          <li className={tag(i) ? "fav" : chosen ? "other-choice" : ""} key={i}>
            <button
              className="variant-show"
              type="button"
              aria-label={"Inspect " + o.label}
              onClick={() => show(i)}
            >
              {o.file?.type.startsWith("image/") && <Thumbnail file={o.file} />}
              <span className="variant-head">
                <kbd>{i + 1}</kbd>
                {o.lens && <span>{o.lens}</span>}
                {tag(i) && <small>{tag(i)}</small>}
              </span>
              <b>{o.label}</b>
              {o.draft && <span className="variant-draft">{o.draft}</span>}
              {o.note && <span className="variant-note">{o.note}</span>}
            </button>
            {answer && (
              <div className="variant-actions">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => answer({ action: "choose", choice: i + 1 })}
                >
                  Pick {String.fromCharCode(i + 65)}
                </button>
                <button type="button" disabled={busy} onClick={() => another(i)}>
                  More like this
                </button>
              </div>
            )}
          </li>
        ))}
      </ol>
      {answer && (
        <>
          <div className="buttons">
            <button className="btn plain" type="button" disabled={busy} onClick={() => another()}>
              Another round, all different
            </button>
            <button className="btn plain" type="button" onClick={() => edit(0)}>
              None of these…
            </button>
          </div>
          {change !== null && (
            <div className="choice-other">
              <textarea
                ref={field}
                maxLength={4000}
                placeholder={
                  change ? "What should change in " + options[change - 1].label + "?" : "What should change?"
                }
                value={feedback}
                onChange={(e) => write(e.target.value)}
              />
              <div className="buttons">
                <button
                  className="btn primary"
                  type="button"
                  disabled={busy || !feedback.trim()}
                  onClick={() =>
                    answer({ action: "change", fromChoice: change || undefined, text: feedback })
                  }
                >
                  Send changes
                </button>
                <button className="btn plain" type="button" onClick={() => edit(null)}>
                  Cancel
                </button>
              </div>
            </div>
          )}
        </>
      )}
      {take && index !== null && (
        <Modal title={take.label} close={() => show(null)}>
          <div className="variant-stage">
            <div className="file-tools">
              <button
                type="button"
                aria-label="Previous option"
                onClick={() => show((index - 1 + options.length) % options.length)}
              >
                ‹
              </button>
              <span>
                {index + 1} of {options.length}
                {take.lens ? " · " + take.lens : ""}
                {tag(index) ? " · " + tag(index) : ""}
              </span>
              <button
                type="button"
                aria-label="Next option"
                onClick={() => show((index + 1) % options.length)}
              >
                ›
              </button>
            </div>
            {take.file && <Files files={[take.file]} embedded />}
            {take.draft && <div className="draft">{take.draft}</div>}
            {take.note && <p>{take.note}</p>}
            {answer && (
              <div className="buttons">
                <button
                  type="button"
                  className="btn primary"
                  disabled={busy}
                  onClick={() => answer({ action: "choose", choice: index + 1 })}
                >
                  <CheckIcon /> Pick this one
                </button>
                <button
                  type="button"
                  className="btn secondary"
                  disabled={busy}
                  onClick={() => another(index)}
                >
                  More like this
                </button>
                <button
                  type="button"
                  className="btn plain"
                  onClick={() => {
                    edit(index + 1);
                    show(null);
                  }}
                >
                  Change this one…
                </button>
              </div>
            )}
          </div>
        </Modal>
      )}
    </section>
  );
}
