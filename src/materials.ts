import { z } from "zod";

// The board stores a manifest. File bytes stay outside status polls and model context.
export const maxBytes = 12 * 1024 * 1024;
export const formats = [
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
  "audio/mpeg",
  "audio/wav",
  "audio/webm",
  "audio/mp4",
  "audio/ogg",
  "video/mp4",
  "video/quicktime",
  "text/plain",
] as const;
export const fileTypes: Record<string, (typeof formats)[number]> = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  webm: "audio/webm",
  m4a: "audio/mp4",
  ogg: "audio/ogg",
  mp4: "video/mp4",
  mov: "video/quicktime",
  txt: "text/plain",
  md: "text/plain",
  csv: "text/plain",
  json: "text/plain",
};
export const attachment = z.strictObject({
  id: z.uuid(),
  name: z
    .string()
    .trim()
    .min(1)
    .max(120)
    .regex(/^[^/\\\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]+$/u),
  type: z.enum(formats),
  bytes: z.number().int().positive().max(maxBytes),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
});
export type Attachment = z.infer<typeof attachment>;
export const files = z.array(attachment).min(1).max(8);
export const modelPreset = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,47}$/);
const line = z
  .string()
  .trim()
  .min(1)
  .max(280)
  .regex(/^[^\r\n\0]+$/);
const draft = z.string().trim().min(1).max(16000);
const addresses = z.array(line).max(16);

// Review a specific draft. Returning it to the agent does not send anything.
export const email = z.strictObject({
  kind: z.enum(["new", "reply", "forward", "follow-up"]),
  from: line,
  to: addresses.min(1),
  cc: addresses.optional(),
  bcc: addresses.optional(),
  subject: line,
  thread: z
    .array(
      z.strictObject({
        from: line,
        to: addresses.optional(),
        sentAt: z.iso.datetime({ offset: true }),
        text: draft,
      }),
    )
    .max(12)
    .optional(),
});
export const edited = z.strictObject({ subject: line.optional(), draft });
export const take = z.strictObject({
  label: line,
  note: z.string().trim().min(1).max(1000).optional(),
  draft: draft.optional(),
  lens: line.optional(),
  file: attachment.optional(),
});
export const variations = z
  .strictObject({
    what: z.string().trim().min(1).max(300),
    count: z.number().int().min(2).max(8),
    lens: z.enum(["today", "rivals", "eras", "mixed", "custom"]),
    custom: z.string().trim().min(1).max(200).optional(),
  })
  .refine((v) => (v.lens === "custom") === !!v.custom, "Describe the custom perspectives.");
export type Variations = z.infer<typeof variations>;
export type Take = z.infer<typeof take>;

export function variationCommand(text: string, fallback: string): Variations | undefined {
  const m = text
    .trim()
    .match(/^\/v(?:ariations)?(?:\s+(\d{1,2}))?(?:\s+(eras|rivals|wild)\b)?(?:\s+(?:of\s+)?([\s\S]*))?$/i);
  if (!m) return;
  const what = (m[3]?.trim() || fallback).slice(0, 300);
  const how = m[2]?.toLowerCase();
  return {
    what,
    count: m[1]
      ? Math.min(8, Math.max(2, Number(m[1])))
      : /\b(pics?|logo|photos?|images?|pictures?|covers?|posters?|banners?)\b/i.test(what)
        ? 5
        : 3,
    lens: how === "wild" ? "mixed" : how === "eras" || how === "rivals" ? how : "today",
  };
}
export function variationText(v: Variations) {
  const lens = {
    today: "today’s experts",
    rivals: "rival schools",
    eras: "different eras",
    mixed: "wildly different fields",
    custom: v.custom,
  }[v.lens];
  return "Show me " + v.count + " variations of " + v.what + " through the eyes of " + lens + ".";
}

export function matches(b: Uint8Array, type: Attachment["type"]) {
  const starts = (s: string, offset = 0) => Array.from(s).every((c, i) => b[i + offset] === c.charCodeAt(0));
  switch (type) {
    case "application/pdf":
      return starts("%PDF-");
    case "image/png":
      return starts("\x89PNG\r\n\x1a\n");
    case "image/jpeg":
      return starts("\xff\xd8\xff");
    case "image/webp":
      return starts("RIFF") && starts("WEBP", 8);
    case "audio/mpeg":
      return starts("ID3") || (b[0] === 255 && (b[1] & 224) === 224);
    case "audio/wav":
      return starts("RIFF") && starts("WAVE", 8);
    case "audio/webm":
      return starts("\x1a\x45\xdf\xa3");
    case "audio/ogg":
      return starts("OggS");
    case "audio/mp4":
    case "video/quicktime":
    case "video/mp4":
      return starts("ftyp", 4);
    case "text/plain":
      try {
        return !new TextDecoder("utf-8", { fatal: true }).decode(b).includes("\0");
      } catch {
        return false;
      }
  }
}
