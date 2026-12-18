import type { ReactNode } from "react";
import type { Brief } from "../../brief.ts";
export type IssueKind =
  | NonNullable<Brief["sections"][number]["kind"]>
  | "day"
  | "about"
  | "team"
  | "weather"
  | "prepared"
  | "health"
  | "travel"
  | "people";
function Svg({ children, size }: { children: ReactNode; size: number }) {
  return (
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
    >
      {children}
    </svg>
  );
}

export function SectionIcon({ kind, size = 16 }: { kind: IssueKind; size?: number }) {
  switch (kind) {
    case "day":
      return (
        <Svg size={size}>
          <circle cx="8" cy="8" r="2.8" />
          <path d="M8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M12.6 3.4l-1.1 1.1M4.5 11.5l-1.1 1.1" />
        </Svg>
      );
    case "focus":
      return (
        <Svg size={size}>
          <circle cx="8" cy="8" r="5.8" />
          <circle cx="8" cy="8" r="2.8" />
          <circle cx="8" cy="8" r="0.4" />
        </Svg>
      );
    case "weather":
      return (
        <Svg size={size}>
          <circle cx="5.6" cy="5.6" r="2" />
          <path d="M5.6 1.6v.9M1.6 5.6h.9M2.8 2.8l.6.6M8.4 2.8l-.6.6" />
          <path d="M6.2 13.4h5.4a2.5 2.5 0 0 0 .2-5 3.4 3.4 0 0 0-6.4 1.2 1.9 1.9 0 0 0 .8 3.8z" />
        </Svg>
      );
    case "watch":
      return (
        <Svg size={size}>
          <path d="M1.5 8S3.9 3.6 8 3.6 14.5 8 14.5 8 12.1 12.4 8 12.4 1.5 8 1.5 8z" />
          <circle cx="8" cy="8" r="2" />
        </Svg>
      );
    case "coming":
      return (
        <Svg size={size}>
          <rect x="2" y="3" width="12" height="10.5" rx="2" />
          <path d="M2 6.3h12M5.2 1.6v2.6M10.8 1.6v2.6M6.3 10h3.6M8.6 8.6 10 10l-1.4 1.4" />
        </Svg>
      );
    case "team":
      return (
        <Svg size={size}>
          <circle cx="6" cy="5.4" r="2.1" />
          <path d="M2.2 13.2c0-2.2 1.7-3.8 3.8-3.8s3.8 1.6 3.8 3.8" />
          <circle cx="11.4" cy="6" r="1.6" />
          <path d="M10.9 9.5c1.8 0 3 1.4 3 3.3" />
        </Svg>
      );

    case "prepared":
      return (
        <Svg size={size}>
          <path d="M4 1.8h5.2L12 4.6v9.6H4z" />
          <path d="M9 1.8v3h3M6.2 9.4l1.4 1.4 2.5-2.7" />
        </Svg>
      );
    case "money":
      return (
        <Svg size={size}>
          <circle cx="8" cy="8" r="6" />
          <path d="M9.8 6.1a2.1 2.1 0 0 0-1.8-.8c-1.1 0-1.9.6-1.9 1.4 0 2 3.9 1 3.9 3 0 .8-.9 1.5-2 1.5a2.3 2.3 0 0 1-1.9-.9M8 4.2v1.1M8 10.7v1.1" />
        </Svg>
      );
    case "health":
      return (
        <Svg size={size}>
          <path d="M8 13.6S2 10.2 2 6.2a3 3 0 0 1 6-1 3 3 0 0 1 6 1c0 4-6 7.4-6 7.4z" />
          <path d="M4.6 8.2h1.7l1-1.6 1.4 3 1-1.4h1.7" />
        </Svg>
      );
    case "travel":
      return (
        <Svg size={size}>
          <path d="M14.4 1.6 1.6 7l5 2.2 2.2 5z" />
          <path d="M6.6 9.2 14.4 1.6" />
        </Svg>
      );
    case "people":
      return (
        <Svg size={size}>
          <circle cx="8" cy="8" r="6" />
          <path d="M5.5 9.6c.7 1 1.5 1.5 2.5 1.5s1.8-.5 2.5-1.5M6 6.4h.01M10 6.4h.01" />
        </Svg>
      );
    case "prep":
      return (
        <Svg size={size}>
          <rect x="3" y="2.4" width="10" height="11.8" rx="1.8" />
          <path d="M6 1.6v1.6M10 1.6v1.6M5.6 6.6h4.8M5.6 9h4.8M5.6 11.4h2.6" />
        </Svg>
      );
    case "wins":
      return (
        <Svg size={size}>
          <path d="M4.6 2h6.8v3.4a3.4 3.4 0 0 1-6.8 0zM4.6 3.4H2.4a2.2 2.2 0 0 0 2.4 2.8M11.4 3.4h2.2a2.2 2.2 0 0 1-2.4 2.8M8 8.8v2.6M5.4 14h5.2M6.2 14l.4-2.6h2.8l.4 2.6" />
        </Svg>
      );
    case "handoff":
      return (
        <Svg size={size}>
          <path d="M2 8h9.6M8.4 4.6 11.8 8l-3.4 3.4M14 3v10" />
        </Svg>
      );
    case "about":
      return (
        <Svg size={size}>
          <circle cx="8" cy="8" r="6" />
          <path d="M8 7.4v3.6M8 5h.01" />
        </Svg>
      );
    case "other":
      return (
        <Svg size={size}>
          <path d="M8 2v3M8 11v3M2 8h3M11 8h3M4.2 4.2l1.6 1.6M10.2 10.2l1.6 1.6M11.8 4.2l-1.6 1.6M5.8 10.2l-1.6 1.6" />
        </Svg>
      );
    default: {
      const never: never = kind;
      return never;
    }
  }
}

export type EventKind = "call" | "meal" | "move" | "travel" | "health" | "party" | "work" | "other";

const EVENT_KINDS: [EventKind, RegExp][] = [
  ["health", /doctor|\bdr\.?\s|clinic|cardiolog|dentist|therap|physio/i],
  ["travel", /flight|\bdrive\b|train|airport|transfer|check-?in|check-?out|taxi/i],
  ["meal", /lunch|dinner|breakfast|brunch|coffee/i],
  ["move", /gym|\brun\b|running|boulder|climb|yoga|training|workout|swim|padel|tennis/i],
  ["party", /party|wedding|birthday|celebrat|drinks|concert/i],
  ["call", /meeting|meet\b|\bcall\b|video|phone|interview/i],
  ["work", /work|block|focus|writing|deep|newsletter|test|review|prepare|clear/i],
];

export const eventKind = (what: string): EventKind =>
  EVENT_KINDS.find(([, re]) => re.test(what))?.[0] ?? "other";

export function EventIcon({ kind, size = 15 }: { kind: EventKind | "now"; size?: number }) {
  switch (kind) {
    case "call":
      return (
        <Svg size={size}>
          <rect x="1.5" y="4.2" width="9" height="7.6" rx="1.8" />
          <path d="m10.5 7 4-2.2v6.4l-4-2.2" />
        </Svg>
      );
    case "meal":
      return (
        <Svg size={size}>
          <path d="M4.4 1.8v4a1.5 1.5 0 0 0 3 0v-4M5.9 1.8v12.4M11.4 14.2V1.8c-1.7 0-2.6 2-2.6 4.6 0 2 .9 2.8 2.6 2.8" />
        </Svg>
      );
    case "move":
      return (
        <Svg size={size}>
          <path d="M1.5 8.4h2.8l1.9-4.6 3.2 8.8 1.9-4.2h3.2" />
        </Svg>
      );
    case "travel":
      return (
        <Svg size={size}>
          <path d="M14.4 1.6 1.6 7l5 2.2 2.2 5z" />
          <path d="M6.6 9.2 14.4 1.6" />
        </Svg>
      );
    case "health":
      return (
        <Svg size={size}>
          <path d="M6.3 2.4h3.4v3.9h3.9v3.4H9.7v3.9H6.3V9.7H2.4V6.3h3.9z" />
        </Svg>
      );
    case "party":
      return (
        <Svg size={size}>
          <path d="M4.6 1.8h6.8L10.3 7a2.3 2.3 0 0 1-4.6 0zM8 9.4v4.6M5.4 14.2h5.2" />
        </Svg>
      );
    case "work":
      return (
        <Svg size={size}>
          <rect x="2.6" y="3" width="10.8" height="7.4" rx="1.2" />
          <path d="M1.2 12.8h13.6" />
        </Svg>
      );
    case "other":
      return (
        <Svg size={size}>
          <rect x="2" y="3" width="12" height="10.5" rx="2" />
          <path d="M2 6.3h12M5.2 1.6v2.6M10.8 1.6v2.6" />
        </Svg>
      );

    case "now":
      return (
        <Svg size={size}>
          <circle cx="8" cy="8" r="5.8" />
          <path d="M8 4.6V8l2.3 1.5" />
        </Svg>
      );
    default: {
      const never: never = kind;
      return never;
    }
  }
}
