import { useState } from "react";
import { createPortal } from "react-dom";
import { latest, type Card } from "../../core.ts";
import { facets, filing, type Filing } from "../../filing.ts";
import { Modal, ref, type Board } from "../common.tsx";

export async function fileUnder(b: Board, card: Card, filing: Filing | null) {
  const prior = card.filing ?? null;
  const next = await b.submit({ op: "file", ...ref(card), filing });
  if (!next) return false;
  b.toast({
    text: filing ? "Filed under " + filing.area + "." : "Restored the agent’s filing.",
    label: "Undo",
    action: () => {
      void b.submit({ op: "file", ...ref(card), filing: prior });
    },
  });
  return true;
}

export function FileCard({ b, c, close }: { b: Board; c: Card; close: () => void }) {
  const [original] = useState(c);
  const initial = facets(original);
  const [area, select] = useState(initial.area ?? "");
  const [stream, setStream] = useState(initial.stream ?? "");
  const [matter, setMatter] = useState(initial.matter ?? "");
  const [error, warn] = useState("");
  const options = b.s.cards.map(facets);
  const info = [
    {
      field: "area",
      label: "Area",
      value: area,
      change: (next: string) => {
        select(next);
        setStream("");
        setMatter("");
      },
      values: options.map((a) => a.area),
    },
    {
      field: "stream",
      label: "Stream (optional)",
      value: stream,
      change: (next: string) => {
        setStream(next);
        setMatter("");
      },
      values: options.filter((a) => a.area === area).map((a) => a.stream),
    },
    {
      field: "matter",
      label: "Matter (optional)",
      value: matter,
      change: setMatter,
      values: options
        .filter((a) => a.area === area && a.stream === (stream || undefined))
        .map((a) => a.matter),
    },
  ];
  async function save(next: Filing | null) {
    if (
      latest(c).revision !== latest(original).revision ||
      JSON.stringify(c.filing) !== JSON.stringify(original.filing)
    )
      return warn("The card changed. Reopen this form to review the latest filing.");
    if (await fileUnder(b, c, next)) close();
    else warn("Couldn’t save. Check the latest card and retry.");
  }
  return createPortal(
    <Modal title="File card" close={close}>
      <form
        className="today-file"
        onSubmit={(e) => {
          e.preventDefault();
          const parsed = filing.safeParse({
            area,
            stream: stream.trim() || undefined,
            matter: matter.trim() || undefined,
          });
          if (!parsed.success) warn("Enter an area and use one line for each field.");
          else void save(parsed.data);
        }}
      >
        <p>{latest(c).ask.title}</p>
        {info.map(({ field, label, value, change, values }) => (
          <label key={field}>
            {label}
            <input
              type="text"
              list={"today-" + field}
              value={value}
              onChange={(e) => change(e.target.value)}
              maxLength={280}
              required={field === "area"}
              autoFocus={field === "area"}
            />
            <datalist id={"today-" + field}>
              {[...new Set(values.filter(Boolean))].map((v) => (
                <option key={v} value={v} />
              ))}
            </datalist>
          </label>
        ))}
        <p className="hint">
          Your filing stays with this card across revisions. It leaves the worker’s original request intact.
        </p>
        {error && <p role="alert">{error}</p>}
        <div className="buttons">
          <button className="btn primary" disabled={b.busy}>
            Save filing
          </button>
          {c.filing && (
            <button type="button" className="btn plain" disabled={b.busy} onClick={() => void save(null)}>
              Use agent’s filing
            </button>
          )}
        </div>
      </form>
    </Modal>,
    document.body,
  );
}
