import { build } from "./build.ts";
import { resolve } from "node:path";
const notices = await Promise.all(
  ["react", "react-dom", "scheduler", "zod", "pdfjs-dist"].map(
    async (name) =>
      name + "\n" + (await Bun.file(resolve(import.meta.dir, "../node_modules", name, "LICENSE")).text()),
  ),
);
notices.unshift("DayHull\n" + (await Bun.file(resolve(import.meta.dir, "../LICENSE")).text()));
if (notices.some((text) => text.includes("-->"))) throw Error("Unexpected HTML in license text.");
await Bun.write("preview.html", (await build(true)).html + "\n<!--\n" + notices.join("\n") + "\n-->\n");
