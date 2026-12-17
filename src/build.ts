import { resolve } from "node:path";

// Both entry points render the same interface. Only the data source changes.
export async function build(demo = false) {
  const brand: Record<string, string> = {};
  for (const name of ["dayhull-black", "dayhull-white", "mark-black", "mark-white"]) {
    const data = await Bun.file(resolve(import.meta.dir, "brand", name + ".png")).arrayBuffer();
    brand[name] = "data:image/png;base64," + Buffer.from(data).toString("base64");
  }
  const bundle = await Bun.build({
    entrypoints: [resolve(import.meta.dir, "app.tsx")],
    target: "browser",
    format: "iife",
    minify: true,

    define: {
      BRAND: JSON.stringify(brand),
      DEMO: JSON.stringify(demo),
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
    ? "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'\"><meta name=\"referrer\" content=\"no-referrer\"><meta name=\"description\" content=\"See the decisions your agents need, choose what moves your goal forward and follow the work through to a result. An interactive demo with sample data.\">"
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
      ? "<script>" + js.replace(/<\/script/gi, "<\\/script") + "</script>"
      : '<script src="/app.js" data-build="' + buildId + '"></script>') +
    "</body></html>";
  return { html, js, css, buildId };
}
