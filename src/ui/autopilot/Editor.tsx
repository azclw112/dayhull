import { useId, useState } from "react";
import { autopilotOf, type Draft, type Change } from "../../autopilot.ts";
import { latest, slug } from "../../core.ts";
import type { Board } from "../common.tsx";

export function recurring(b: Board) {
  const groups = new Map<string, { owner: string; area: string; count: number }>();
  const items = autopilotOf(b.s).items;
  for (const card of b.s.cards) {
    const { owner } = card;
    const { ask, askedAt } = latest(card);
    const area = ask.area;
    if (
      !area ||
      area.length > 100 ||
      card.droppedAt !== undefined ||
      askedAt < b.now - 30 * 86400000 ||
      items.some((r) => r.owner === owner && r.area === area)
    )
      continue;
    const key = owner + "\0" + area;
    const item = groups.get(key) ?? { owner, area, count: 0 };
    item.count++;
    groups.set(key, item);
  }
  return [...groups.values()].filter((g) => g.count >= 5).sort((a, b) => b.count - a.count);
}

type Props = {
  b: Board;
  draft: Draft;
  id?: number;
  close: () => void;
  save: (change: Change) => Promise<boolean>;
};
export function Editor({ b, draft, id, close, save }: Props) {
  const list = useId();
  const a = autopilotOf(b.s);
  const owners = [
    ...new Set([...b.routes, ...b.s.cards, ...(b.s.chats ?? []), ...a.items].map((x) => x.owner)),
  ].sort();
  const [error, warn] = useState("");
  return (
    <form
      className="ap-form"
      onSubmit={async (e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        const field = (k: string) => String(form.get(k) ?? "").trim();
        const owner = field("owner"),
          title = field("title"),
          covers = field("covers");
        if (!slug.safeParse(owner).success) {
          warn("Enter the exact worker name you used when connecting the agent.");
          return;
        }
        if (!title || !covers) {
          warn("Add a short name and describe the scope.");
          return;
        }
        if (
          a.items.some(
            (r) => r.id !== id && r.owner === owner && r.title.toLowerCase() === title.toLowerCase(),
          )
        ) {
          warn("This agent already has a responsibility with that name.");
          return;
        }
        const fields = {
          owner,
          title,
          covers,
          area: field("area") || undefined,
          alwaysAsk: field("alwaysAsk") || undefined,
        };
        if (!(await save(id ? { kind: "edit", id, ...fields } : { kind: "add", ...fields }))) {
          warn("Could not save this responsibility. Check the board and try again.");
        }
      }}
    >
      <div className="ap-pair">
        <label>
          Agent
          <input
            name="owner"
            autoFocus
            autoComplete="off"
            autoCapitalize="none"
            list={list}
            required
            maxLength={48}
            defaultValue={draft.owner}
            placeholder="Worker name"
          />
        </label>
        <datalist id={list}>
          {owners.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
        <label>
          Area (optional)
          <input name="area" maxLength={100} defaultValue={draft.area} placeholder="Research" />
        </label>
      </div>
      <label>
        Responsibility
        <input name="title" required maxLength={100} defaultValue={draft.title} placeholder="Pilot report" />
      </label>
      <label>
        What it covers
        <textarea
          name="covers"
          required
          maxLength={500}
          defaultValue={draft.covers}
          rows={3}
          placeholder="Compare the pilot cohorts using the agreed activation event."
        />
      </label>
      <label>
        Always ask me about (optional)
        <textarea
          name="alwaysAsk"
          maxLength={500}
          defaultValue={draft.alwaysAsk}
          rows={2}
          placeholder="Changes to the metric or who can see the report."
        />
      </label>
      <p>
        {id
          ? "Changing the scope or owner resets this responsibility to Asks first."
          : "Every responsibility starts at Asks first. You can raise it one level at a time."}
      </p>
      {error && <p role="alert">{error}</p>}
      <div className="ap-actions">
        <button type="button" className="btn small plain" onClick={close}>
          Cancel
        </button>
        <button type="submit" className="btn small primary" disabled={b.busy}>
          {id ? "Save changes" : "Add responsibility"}
        </button>
      </div>
    </form>
  );
}
