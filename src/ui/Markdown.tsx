import { type ReactNode } from "react";

import "./markdown.css";

type Block =
  | { kind: "p"; lines: string[] }
  | { kind: "ul" | "ol"; items: string[]; start?: number }
  | { kind: "h"; level: number; text: string }
  | { kind: "quote"; lines: string[] }
  | { kind: "table"; rows: string[][] }
  | { kind: "hr" };

const BULLET = /^\s*[-*•]\s+/;
const NUMBER = /^\s*\d+[.)]\s+/;
const HEADING = /^\s*(#{1,6})\s+/;
const RULE = /^\s*([-*_])(\s*\1){2,}\s*$/;
const QUOTE = /^\s*>\s?/;
const TABLE_ROW = /^\s*\|.*\|\s*$/;
const TABLE_DIVIDER = /^\s*\|?(\s*:?-{3,}:?\s*\|)+\s*(:?-{3,}:?\s*)?$/;
const cells = (line: string) =>
  line
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((c) => c.trim());
// Keep links as visible, inert text. Never resolve an image or URL from a worker.
const INLINE =
  /\*\*(.+?)\*\*|__(.+?)__|`([^`]+)`|\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)|(?<![\w*])\*(?!\s)([^*]+?)\*(?![\w*])|(?<![\w_])_(?!\s)([^_]+?)_(?![\w_])|(https?:\/\/[^\s)]+)/g;

function blocks(text: string): Block[] {
  const out: Block[] = [];
  for (const line of text.replace(/\r\n/g, "\n").split("\n")) {
    const last = out.at(-1);
    if (!line.trim()) {
      out.push({ kind: "p", lines: [] });
      continue;
    }
    if (RULE.test(line)) {
      out.push({ kind: "hr" });
      continue;
    }
    if (TABLE_ROW.test(line)) {
      if (TABLE_DIVIDER.test(line)) continue;
      if (last?.kind === "table") last.rows.push(cells(line));
      else out.push({ kind: "table", rows: [cells(line)] });
      continue;
    }
    if (QUOTE.test(line)) {
      const text = line.replace(QUOTE, "");
      if (last?.kind === "quote") last.lines.push(text);
      else out.push({ kind: "quote", lines: [text] });
      continue;
    }
    const heading = HEADING.exec(line);
    const list = BULLET.test(line) ? "ul" : NUMBER.test(line) ? "ol" : null;
    if (list) {
      const item = line.replace(list === "ul" ? BULLET : NUMBER, "");
      if (last?.kind === list) last.items.push(item);
      else if (list === "ol") out.push({ kind: list, items: [item], start: parseInt(line, 10) });
      else out.push({ kind: list, items: [item] });
    } else if (heading) {
      out.push({ kind: "h", level: heading[1]?.length ?? 1, text: line.replace(HEADING, "") });
    } else if (last?.kind === "p") {
      last.lines.push(line);
    } else if ((last?.kind === "ul" || last?.kind === "ol") && /^\s{2,}/.test(line)) {
      last.items[last.items.length - 1] += ` ${line.trim()}`;
    } else {
      out.push({ kind: "p", lines: [line] });
    }
  }
  return out.filter((b) => b.kind !== "p" || b.lines.length > 0);
}

function inline(text: string): ReactNode[] {
  if (text.length > 4096) return [text];
  const out: ReactNode[] = [];
  let at = 0;
  for (const m of text.matchAll(INLINE)) {
    if (m.index > at) out.push(text.slice(at, m.index));
    const key = m.index;
    const [, bold, bold2, code, label, href, em, em2, bare] = m;
    if (bold ?? bold2) out.push(<strong key={key}>{bold ?? bold2}</strong>);
    else if (code) out.push(<code key={key}>{code}</code>);
    else if (label && href)
      out.push(
        <span key={key}>
          {label} ({href})
        </span>,
      );
    else if (em ?? em2) out.push(<em key={key}>{em ?? em2}</em>);
    else if (bare) out.push(bare);
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push(text.slice(at));
  return out;
}

const lines = (rows: string[]) =>
  rows.map((line, j) => (
    <span key={j}>
      {j > 0 && <br />}
      {inline(line)}
    </span>
  ));
function Heading({ level, text, doc }: { level: number; text: string; doc: boolean }) {
  if (!doc)
    return (
      <p>
        <strong>{inline(text)}</strong>
      </p>
    );
  switch (Math.min(level, 4)) {
    case 1:
      return <h1>{inline(text)}</h1>;
    case 2:
      return <h2>{inline(text)}</h2>;
    case 3:
      return <h3>{inline(text)}</h3>;
    default:
      return <h4>{inline(text)}</h4>;
  }
}

export function Markdown({
  text,
  className = "",
  doc = false,
}: {
  text: string;
  className?: string;
  doc?: boolean;
}) {
  return (
    <div className={`md ${doc ? "md-doc " : ""}${className}`}>
      {blocks(text).map((b, i) => {
        switch (b.kind) {
          case "p":
            return <p key={i}>{lines(b.lines)}</p>;
          case "ul":
            return (
              <ul key={i}>
                {b.items.map((item, j) => (
                  <li key={j}>{inline(item)}</li>
                ))}
              </ul>
            );
          case "ol":
            return (
              <ol key={i} start={b.start}>
                {b.items.map((item, j) => (
                  <li key={j}>{inline(item)}</li>
                ))}
              </ol>
            );
          case "h":
            return <Heading key={i} level={b.level} text={b.text} doc={doc} />;
          case "quote":
            return <blockquote key={i}>{lines(b.lines)}</blockquote>;
          case "hr":
            return <hr key={i} />;
          case "table": {
            const [head = [], ...body] = b.rows;
            return (
              <div key={i} className="md-table">
                <table>
                  <thead>
                    <tr>
                      {head.map((c, j) => (
                        <th key={j}>{inline(c)}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {body.map((row, r) => (
                      <tr key={r}>
                        {row.map((c, j) => (
                          <td key={j}>{inline(c)}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          }
          default: {
            const unknown: never = b;
            return unknown;
          }
        }
      })}
    </div>
  );
}
