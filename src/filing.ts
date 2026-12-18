import { z } from "zod";
import type { Card } from "./core.ts";

const part = z
  .string()
  .trim()
  .min(1)
  .max(280)
  .regex(/^[^\0\n\r]+$/);
export const filing = z.strictObject({ area: part, stream: part.optional(), matter: part.optional() });
export type Filing = z.infer<typeof filing>;

// User filing is separate from the historical proposal. Clearing it restores
// exactly what the worker supplied on the current revision.
export function facets(c: Card): Partial<Filing> {
  const { area, stream, matter } = c.filing ?? c.history.at(-1)!.ask;
  return { area, stream, matter };
}
