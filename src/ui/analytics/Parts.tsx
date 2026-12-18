import { useBoardSetting } from "../common.tsx";
import { useEffect, type CSSProperties, type ReactNode } from "react";

export const plural = (n: number, one: string, many = one + "s") => n + " " + (n === 1 ? one : many);

export function Block({
  title,
  note,
  children,
  aside,
}: {
  title: string;
  note?: ReactNode;
  children?: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <section className="r-block">
      <div className="u-block-head">
        <h2 className="group-label">{title}</h2>
        {aside}
      </div>
      {note && <p className="r-note">{note}</p>}
      {children}
    </section>
  );
}

export function Tile({
  label,
  value,
  sub,
  tone = "",
  i,
  onClick,
}: {
  label: string;
  value: string | number;
  sub: string;
  tone?: string;
  i: number;
  onClick?: () => void;
}) {
  const El = onClick ? "button" : "div";
  return (
    <El className={"r-tile " + tone} style={{ "--i": i } as CSSProperties} onClick={onClick}>
      <span className="r-tile-label">{label}</span>
      <span className="r-tile-value">{value}</span>
      <span className="r-tile-sub">{sub}</span>
    </El>
  );
}

const memory = new Map<string, unknown>();
export function useChartSetting<T extends string | number>(key: string, initial: T) {
  const [value, setValue] = useBoardSetting<T>(key, (memory.get(key) as T | undefined) ?? initial);
  useEffect(() => {
    memory.set(key, value);
  }, [key, value]);
  return [value, setValue] as const;
}
