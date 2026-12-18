import { resolve } from "node:path";
import { describeFile } from "./vault.ts";
import manifest from "./examples/files.json";

// Both entry points render the same interface. Only the data source changes.
export async function build(demo = false) {
  const brand: Record<string, string> = {};
  for (const name of ["dayhull-black", "dayhull-white", "mark-black", "mark-white"]) {
    const data = await Bun.file(resolve(import.meta.dir, "brand", name + ".png")).arrayBuffer();
    brand[name] = "data:image/png;base64," + Buffer.from(data).toString("base64");
  }
  // Only explicitly reviewed fixtures may be included in the offline demo.
  const examples: Record<string, string> = {};
  if (demo) {
    for (const [name, info] of Object.entries(manifest)) {
      if (!/^[a-z-]+\.(pdf|jpg)$/.test(name)) throw Error("Unexpected example.");
      const bytes = await Bun.file(resolve(import.meta.dir, "examples", "files", name)).bytes();
      const f = describeFile(name, bytes, info.id);
      if (f.sha256 !== info.sha256 || f.bytes !== info.bytes || f.type !== info.type)
        throw Error("Example manifest mismatch.");
      examples[f.id] = Buffer.from(bytes).toString("base64");
    }
  }
  // A classic, self-contained worker also works when the demo is opened as a
  // local file. Module workers on opaque file origins fail in some browsers.
  const worker = await Bun.build({
    entrypoints: [resolve(import.meta.dir, "../node_modules/pdfjs-dist/build/pdf.worker.mjs")],
    target: "browser",
    format: "iife",
    minify: true,
    env: "disable",
    define: { "import.meta.url": "self.location.href" },
  });
  if (!worker.success) throw new AggregateError(worker.logs, "Could not build the PDF worker.");
  const pdfWorker = await worker.outputs[0].text();
  const bundle = await Bun.build({
    entrypoints: [resolve(import.meta.dir, "app.tsx")],
    target: "browser",
    env: "disable",
    format: "iife",
    minify: true,

    define: {
      BRAND: JSON.stringify(brand),
      DEMO: JSON.stringify(demo),
      EXAMPLE_BYTES: JSON.stringify(examples),
      PDF_WORKER: JSON.stringify(pdfWorker),
      "process.env.NODE_ENV": '"production"',
    },
  });
  if (!bundle.success) throw new AggregateError(bundle.logs, "Could not build DayHull");
  const part = (ext: string) => bundle.outputs.find((file) => file.path.endsWith(ext))!.text();
  const [js, css] = await Promise.all([part(".js"), part(".css")]);
  const buildId = Bun.hash(js + css).toString(36);
  const title = demo ? "DayHull · Demo" : "DayHull";
  const meta =
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta name="color-scheme" content="light dark"><title>' +
    title +
    "</title>";
  const extras = '<link rel="icon" type="image/png" href="' + brand["mark-black"] + '">';
  const localOnly = demo
    ? "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src blob:; worker-src blob:; connect-src 'none'; base-uri 'none'; form-action 'none'\"><meta name=\"referrer\" content=\"no-referrer\"><meta name=\"description\" content=\"See the decisions your agents need, choose what moves your goal forward and follow the work through to a result. An interactive demo with sample data.\">"
    : "";
  const main =
    '</head><body><div id="root"></div><noscript>DayHull needs JavaScript to display your board.</noscript>';
  const html =
    meta +
    localOnly +
    extras +
    (demo ? "<style>" + css + "</style>" : '<link rel="stylesheet" href="/style.css">') +
    main +
    (demo
      ? '<script type="module">' + js.replace(/<\/script/gi, "<\\/script") + "</script>"
      : '<script type="module" src="/app.js" data-build="' + buildId + '"></script>') +
    "</body></html>";
  return { html, js, css, buildId };
}
