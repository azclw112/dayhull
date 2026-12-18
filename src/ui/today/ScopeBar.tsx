import { type ReactNode, useEffect, useRef, useState } from "react";
import { type Board } from "../common.tsx";
import { FilterIcon, SearchIcon, DisplayIcon, CloseIcon } from "../icons.tsx";
import {
  chosen,
  fields,
  flip,
  groups,
  sorts,
  titles,
  type Scope,
  type Group,
  type Sort,
  type scopeView,
} from "./scope.ts";
import { dropZone } from "./Drag.tsx";

export type Display = { group: Group; sort: Sort };
export function ScopeBar({
  b,
  visible,
  layoutPicker,
  scope,
  setScope,
  search,
  q,
  view,
  display,
  setDisplay,
  compact,
  shrink,
  save,
  hasDefault,
}: {
  b: Board;
  visible: boolean;
  layoutPicker: ReactNode;
  scope: Scope;
  setScope: (v: Scope) => void;
  search: (q: string) => void;
  q: string;
  view: ReturnType<typeof scopeView>;
  display: Display;
  setDisplay: (d: Display) => void;
  compact: boolean;
  shrink: (v: boolean) => void;
  save: (scope: Scope) => void;
  hasDefault: boolean;
}) {
  const [panel, set] = useState(q ? "search" : "");
  const searchBox = useRef<HTMLInputElement>(null);
  const selected = chosen(scope);
  const tags = selected.filter((x) => x.field !== "area");
  const area = scope.area?.[0];
  const { counts, total, active, past } = view;
  const choices = [undefined, ...[...counts.area.keys()].sort()];
  function select(value?: string) {
    setScope({ ...scope, area: value === undefined ? [] : [value] });
  }
  function clear() {
    setScope({});
    search("");
  }
  function toggle(name: string) {
    if (panel === name && name === "search") search("");
    set(panel === name ? "" : name);
  }
  useEffect(() => {
    if (!visible) return;
    const onKey = (e: KeyboardEvent) => {
      if (
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        e.defaultPrevented ||
        e.isComposing ||
        document.querySelector("dialog[open],.quick-menu") ||
        (e.target as Element)?.closest?.(".side-panel,.chat-panel")
      )
        return;
      if (e.key === "Escape") {
        set("");
        search("");
        return;
      }
      if ((e.target as Element)?.closest?.("input,textarea,select,[contenteditable]")) return;
      if (e.key === "/") {
        e.preventDefault();
        set("search");
        searchBox.current?.focus();
      }
      if (e.key === "v") toggle("display");
      if (e.key === "f") toggle("filter");
      if (["[", "]"].includes(e.key))
        select(choices[(choices.indexOf(area) + (e.key === "[" ? -1 : 1) + choices.length) % choices.length]);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });
  const query = q.trim();
  const hits = active.length + past.length;
  return (
    <div className="scope-bar">
      <div className="scope-head">
        <div className="scope-tabs" role="tablist" aria-label="Areas">
          {choices.map((a) => (
            <span
              key={a === undefined ? "all" : "a" + a}
              className={"scope-tab" + (area === a ? " on" : "")}
              {...(a ? dropZone(b, { area: a }) : {})}
            >
              <button
                role="tab"
                aria-selected={area === a}
                title={a ? "Drop a card to file under " + a : undefined}
                onClick={() => select(a)}
              >
                <span>{a === undefined ? "All" : a || "Unfiled"}</span>
                <span className="scope-count">{a === undefined ? total : counts.area.get(a)}</span>
              </button>
            </span>
          ))}
        </div>
        {layoutPicker}
        <div className="scope-tools">
          <button
            className={"scope-icon" + (query ? " on" : "")}
            aria-label="Search"
            title="Search (/)"
            aria-expanded={panel === "search"}
            onClick={() => toggle("search")}
          >
            <SearchIcon />
          </button>
          <button
            className={"scope-icon" + (tags.length ? " on" : "")}
            aria-label="Filters"
            title="Filters (f)"
            aria-expanded={panel === "filter"}
            onClick={() => toggle("filter")}
          >
            <FilterIcon />
            {!!tags.length && <span className="scope-count">{tags.length}</span>}
          </button>
          <button
            className={
              "scope-icon" + (display.group !== "Priority" || display.sort !== "Priority" ? " on" : "")
            }
            aria-label="Display"
            title="Display (v)"
            aria-expanded={panel === "display"}
            onClick={() => toggle("display")}
          >
            <DisplayIcon />
          </button>
        </div>
      </div>
      {(panel === "search" || !!query) && (
        <div className="filters-line">
          <input
            ref={searchBox}
            autoFocus
            className="scope-search"
            placeholder="Search titles, notes, results or #123"
            aria-label="Search cards"
            value={q}
            onChange={(e) => search(e.target.value)}
            onKeyDown={(e) => {
              if (!query || e.nativeEvent.isComposing) return;
              const cards = active.length ? active : past;
              if (!cards.length) return;
              if (e.key === "Enter") {
                e.preventDefault();
                b.open(cards[0], cards, active.length ? "Active" : "Past");
              }
              if (e.key === "ArrowDown") {
                e.preventDefault();
                e.currentTarget.closest(".home")?.querySelector<HTMLElement>("[data-open]")?.focus();
              }
            }}
          />
          <button
            className="scope-icon"
            aria-label="Close search"
            onClick={() => {
              search("");
              if (panel === "search") set("");
            }}
          >
            <CloseIcon />
          </button>
        </div>
      )}
      {panel === "filter" && (
        <div className="scope-filters">
          {fields.map(
            (k) =>
              k !== "area" &&
              counts[k].size > 0 && (
                <div key={k} className="scope-group">
                  <div className="scope-group-label">{titles[k]}</div>
                  <div className="scope-streams">
                    {[...counts[k]]
                      .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
                      .map(([value, count]) => (
                        <button
                          key={value}
                          className="scope-btn"
                          aria-pressed={scope[k]?.includes(value) ?? false}
                          onClick={() => setScope(flip(scope, k, value))}
                        >
                          <span>{value}</span>
                          <span className="chip-count">{count}</span>
                        </button>
                      ))}
                  </div>
                </div>
              ),
          )}
          <div className="filters-line">
            <button className="btn small secondary" onClick={() => set("")}>
              Done
            </button>
            <button className="btn small plain" onClick={clear}>
              Clear
            </button>
            {!DEMO && selected.length > 0 && (
              <button
                className="btn small plain"
                onClick={() => {
                  save(scope);
                  b.toast({ text: "These filters will open on this browser. Search text isn’t saved." });
                }}
              >
                Open with these filters
              </button>
            )}
            {hasDefault && (
              <button className="btn small plain" onClick={() => save({})}>
                Remove default
              </button>
            )}
          </div>
        </div>
      )}
      {panel === "display" && (
        <div className="filters-line">
          {layoutPicker}
          <label>
            Group by{" "}
            <select
              value={display.group}
              onChange={(e) => setDisplay({ ...display, group: e.target.value as Group })}
            >
              {groups.map((g) => (
                <option key={g}>{g}</option>
              ))}
            </select>
          </label>
          <label>
            Sort by{" "}
            <select
              value={display.sort}
              onChange={(e) => setDisplay({ ...display, sort: e.target.value as Sort })}
            >
              {sorts.map((g) => (
                <option key={g}>{g}</option>
              ))}
            </select>
          </label>
          <label>
            <input type="checkbox" checked={compact} onChange={(e) => shrink(e.target.checked)} /> Compact
            rows
          </label>
          <button className="btn plain" onClick={() => b.show("help")}>
            Keyboard shortcuts
          </button>
        </div>
      )}
      {(selected.length > 0 || !!query) && (
        <div className="scope-active">
          <span role="status">
            {query ? hits + " " + (hits === 1 ? "match" : "matches") : view.open + " open"}
          </span>
          {selected.map(({ field, value }) => (
            <button
              key={field + ":" + value}
              className="scope-on"
              aria-label={"Remove " + titles[field] + " filter " + (value || "Unfiled")}
              onClick={() => setScope(flip(scope, field, value))}
            >
              <span>{value || "Unfiled"}</span>
              <CloseIcon />
            </button>
          ))}
          <button className="link-inline" onClick={clear}>
            Clear filters
          </button>
        </div>
      )}
    </div>
  );
}
