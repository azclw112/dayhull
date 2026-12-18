import type { ReactNode } from "react";
type RankTier = "now" | "today" | "week" | "later" | "drop";

const Svg = ({ children, size = 14 }: { children: ReactNode; size?: number }) => (
  <svg
    viewBox="0 0 16 16"
    width={size}
    height={size}
    fill="none"
    stroke="currentColor"
    strokeWidth={1.6}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden
    className="icon"
  >
    {children}
  </svg>
);

export const SideQuestIcon = ({ size = 14 }: { size?: number }) => (
  <Svg size={size}>
    <path d="M12.9 10.1A5.5 5.5 0 0 1 5.9 3.1a5.5 5.5 0 1 0 7 7z" />
  </Svg>
);
export const TargetIcon = () => (
  <Svg>
    <circle cx="8" cy="8" r="5.6" />
    <circle cx="8" cy="8" r="2.6" />
  </Svg>
);
export const CheckIcon = () => (
  <Svg>
    <path d="m3.4 8.4 3 3 6.2-7" />
  </Svg>
);
export const ClockIcon = () => (
  <Svg>
    <circle cx="8" cy="8" r="5.6" />
    <path d="M8 5v3.2l2.1 1.4" />
  </Svg>
);
export const MoreIcon = () => (
  <Svg>
    <circle cx="3.5" cy="8" r=".6" />
    <circle cx="8" cy="8" r=".6" />
    <circle cx="12.5" cy="8" r=".6" />
  </Svg>
);
export const SearchIcon = () => (
  <Svg>
    <circle cx="7" cy="7" r="4.5" />
    <path d="M10.5 10.5 14 14" />
  </Svg>
);
export const FilterIcon = () => (
  <Svg>
    <path d="M2.5 4h11M4.5 8h7M6.5 12h3" />
  </Svg>
);
export const DisplayIcon = () => (
  <Svg>
    <path d="M2.5 4.5h4M9.5 4.5h4M2.5 11.5h7M12.5 11.5h1" />
    <circle cx="8" cy="4.5" r="1.5" />
    <circle cx="11" cy="11.5" r="1.5" />
  </Svg>
);
export const CloseIcon = () => (
  <Svg>
    <path d="m4 4 8 8M12 4l-8 8" />
  </Svg>
);
export const TodayIcon = ({ size = 14 }: { size?: number }) => (
  <Svg size={size}>
    <path d="M2.5 9h3l1 2h3l1-2h3" />
    <path d="M2.5 9 4.2 3.5h7.6L13.5 9v3.5h-11z" />
  </Svg>
);
export const TeamIcon = ({ size = 14 }: { size?: number }) => (
  <Svg size={size}>
    <circle cx="6" cy="5.5" r="2.2" />
    <path d="M2 13c.5-2.2 2-3.4 4-3.4s3.5 1.2 4 3.4" />
    <circle cx="11.2" cy="5.8" r="1.8" />
    <path d="M11.1 9.7c1.5.1 2.5 1.2 2.9 3" />
  </Svg>
);
export const LaterIcon = ({ size = 14 }: { size?: number }) => (
  <Svg size={size}>
    <rect x="2.5" y="3.5" width="11" height="10" rx="2" />
    <path d="M2.5 6.5h11M5.5 2v3M10.5 2v3M8 8.6v2.2l1.4.9" />
  </Svg>
);
export const ReviewIcon = ({ size = 14 }: { size?: number }) => (
  <Svg size={size}>
    <path d="M2.5 13.5h11" />
    <path d="M4 11V8.5M7 11V5M10 11V7M13 11V3" />
  </Svg>
);
export const BellIcon = ({ size = 14 }: { size?: number }) => (
  <Svg size={size}>
    <path d="M4 11.2V7.4a4 4 0 0 1 8 0v3.8l1.2 1.3H2.8z" />
    <path d="M6.6 14a1.5 1.5 0 0 0 2.8 0" />
  </Svg>
);
export const SettingsIcon = ({ size = 14 }: { size?: number }) => (
  <Svg size={size}>
    <path d="M2.5 4.5h6.5M12.5 4.5h1M2.5 11.5h1M7 11.5h6.5" />
    <circle cx="10.7" cy="4.5" r="1.6" />
    <circle cx="5.3" cy="11.5" r="1.6" />
  </Svg>
);
export const SidebarIcon = ({ size = 14 }: { size?: number }) => (
  <Svg size={size}>
    <rect x="2" y="3" width="12" height="10" rx="2.2" />
    <path d="M6.2 3v10" />
  </Svg>
);
/** A pencil over a page: starting a new conversation. */
export const ComposeIcon = ({ size = 14 }: { size?: number }) => (
  <Svg size={size}>
    <path d="M7.4 2.6H4a1.6 1.6 0 0 0-1.6 1.6V12A1.6 1.6 0 0 0 4 13.6h7.8a1.6 1.6 0 0 0 1.6-1.6V8.6" />
    <path d="m11.9 2.1 2 2L8.6 9.4l-2.7.7.7-2.7z" />
  </Svg>
);

export type LaneGlyph = "today" | "surfaced" | "later" | "stalled" | "past";

const LANE_GLYPHS: Record<LaneGlyph, ReactNode> = {
  today: (
    <>
      <circle cx="8" cy="8" r="2.7" fill="currentColor" />
      <path d="M8 1.8v1.4M8 12.8v1.4M1.8 8h1.4M12.8 8h1.4M3.6 3.6l1 1M11.4 11.4l1 1M3.6 12.4l1-1M11.4 4.6l1-1" />
    </>
  ),
  surfaced: (
    <>
      <path d="M2.4 9.4h2.9l.9 1.7h3.6l.9-1.7h2.9" />
      <path d="M2.4 9.4v2.5c0 .9.7 1.6 1.6 1.6h8c.9 0 1.6-.7 1.6-1.6V9.4" />
      <path d="M8 7.3V2.4M5.9 4.5 8 2.4l2.1 2.1" />
    </>
  ),
  later: (
    <>
      <path d="M12.9 10A5.3 5.3 0 0 1 6 3.1a5.3 5.3 0 1 0 6.9 6.9z" fill="currentColor" />
      <path d="M12 2.4v2M11 3.4h2" />
    </>
  ),
  stalled: (
    <path d="M8 1.9v12.2M2.7 4.9l10.6 6.2M2.7 11.1l10.6-6.2M6.6 2.8 8 4.2l1.4-1.4M6.6 13.2 8 11.8l1.4 1.4" />
  ),
  past: (
    <>
      <path d="M2.9 8a5.1 5.1 0 1 0 1.5-3.6" />
      <path d="M2.6 2.6v2.3h2.3" />
      <path d="M8 5.3V8l1.9 1.2" />
    </>
  ),
};

/** A part of Today as a small tile: a sun for Today, a tray things rise from, a moon for Later, ice, a clock turning back. */
export const LaneIcon = ({ lane }: { lane: LaneGlyph }) => (
  <span className={`lane-glyph ${lane}`}>
    <Svg size={14}>{LANE_GLYPHS[lane]}</Svg>
  </span>
);

const PrioritySvg = ({ children }: { children: ReactNode }) => (
  <svg viewBox="0 0 16 16" width={14} height={14} aria-hidden className="icon priority-icon">
    {children}
  </svg>
);

/** Up to three bars, the rest faint: indicating priority. */
const Bars = ({ on }: { on: number }) => (
  <PrioritySvg>
    {[4, 7.5, 11].map((h, i) => (
      <rect
        key={h}
        x={2 + i * 4.5}
        y={14 - h}
        width={3}
        height={h}
        rx={1}
        fill="currentColor"
        opacity={i < on ? 1 : 0.25}
      />
    ))}
  </PrioritySvg>
);

/** A card's priority: a filled square for urgent, three bars down to one, dashes until ranked. */
export function PriorityIcon({ tier }: { tier: RankTier | null }) {
  switch (tier) {
    case "now":
      return (
        <PrioritySvg>
          <rect x="1.5" y="1.5" width="13" height="13" rx="3.5" fill="currentColor" />
          <path
            d="M8 4.6v4.2M8 11.2v.2"
            style={{ stroke: "var(--surface)" }}
            strokeWidth={1.8}
            strokeLinecap="round"
          />
        </PrioritySvg>
      );
    case "today":
      return <Bars on={3} />;
    case "week":
      return <Bars on={2} />;
    case "later":
      return <Bars on={1} />;
    case "drop":
      return <Bars on={0} />;
    case null:
      return (
        <PrioritySvg>
          <path
            d="M2 8h2.6M6.7 8h2.6M11.4 8H14"
            stroke="currentColor"
            strokeWidth={1.6}
            strokeLinecap="round"
            opacity={0.5}
          />
        </PrioritySvg>
      );
    default: {
      const unknown: never = tier;
      return unknown;
    }
  }
}

export const LibraryIcon = ({ size = 14 }: { size?: number }) => (
  <Svg size={size}>
    <path d="M3 3.5h2.6v9H3zM6.9 3.5h2.6v9H6.9z" />
    <path d="m10.7 4.3 2.4-.7 2.2 8.4-2.4.7z" />
  </Svg>
);
export const VariationsIcon = () => (
  <Svg>
    <rect x="1.8" y="4.6" width="5" height="7.4" rx="1.3" />
    <rect x="9.2" y="4.6" width="5" height="7.4" rx="1.3" />
    <path d="M8 2.2v1.6M8 12.2v1.6" />
  </Svg>
);
export const ChatIcon = ({ size = 14 }: { size?: number }) => (
  <Svg size={size}>
    <path d="M3 3.5h10a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H7.2L4.4 13.8v-2.3H3a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1z" />
  </Svg>
);
export const AutopilotIcon = ({ size = 14 }: { size?: number }) => (
  <Svg size={size}>
    <circle cx="8" cy="8" r="5.6" />
    <circle cx="8" cy="8" r="1.6" />
    <path d="M2.6 7.2 6.4 8M13.4 7.2 9.6 8M8 9.6v3.9" />
  </Svg>
);
export const FileIcon = () => (
  <Svg>
    <path d="M4 2.2h5l3 3v8.6H4z" />
    <path d="M9 2.2v3h3M6 8.6h4M6 11h4" />
  </Svg>
);
export const AttachIcon = () => (
  <Svg size={17}>
    <path d="M6 8.2l4.8-4.8a2 2 0 1 1 2.9 2.8l-6.5 6.5a3.1 3.1 0 0 1-4.4-4.5l6.3-6.3M5.2 9.1a1 1 0 1 0 1.4 1.4l5-5" />
  </Svg>
);
export const SendIcon = () => (
  <Svg size={16}>
    <path d="M8 13V3m-5 5 5-5 5 5" />
  </Svg>
);
export const PlusIcon = ({ size = 16 }: { size?: number }) => (
  <Svg size={size}>
    <path d="M8 3.2v9.6M3.2 8h9.6" />
  </Svg>
);
