import { localPaths } from "./connect.ts";
import { build } from "./build.ts";
import { join } from "node:path";
import { createResume } from "./resume.ts";
import { maxBytes } from "./materials.ts";
import { act, human, slug, type State } from "./core.ts";
import { storage, dataDirectory } from "./storage.ts";

const trial = process.env.DAYHULL_TRIAL === "1";
const port = Number(process.env.DAYHULL_PORT ?? (trial ? "0" : "4327"));
if (!Number.isInteger(port) || port < (trial ? 0 : 1) || port > 65535)
  throw Error("Choose a valid DAYHULL_PORT.");

if (process.argv.length > 3 || (process.argv[2] && process.argv[2] !== "--linked"))
  throw Error("Use bun run start [--linked].");
const db = storage();
const resume = createResume(
  db,
  process.argv[2] === "--linked" ? join(dataDirectory(), "resume.json") : process.env.DAYHULL_RESUME,
);
const [assets, demo] = await Promise.all([build(), build(true)]);
const instance = crypto.randomUUID();
const page = assets.html.replace(
  "data-build=",
  (trial ? 'data-trial="true" ' : "") +
    'data-instance="' +
    instance +
    '" data-profile="' +
    db.profile +
    '" data-build=',
);
const headers = {
  "Cache-Control": "no-store",
  "Content-Security-Policy":
    "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data: blob:; media-src blob:; worker-src blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Cross-Origin-Resource-Policy": "same-origin",
  "X-DayHull-Build": assets.buildId,
};
const file = (text: string, type: string) =>
  new Response(text, { headers: { ...headers, "Content-Type": type + "; charset=utf-8" } });
// Configuration fingerprints have no use in the browser. The dispatcher
// compares them only inside local board transactions.
function forBrowser(state: State) {
  return { ...state, resume: state.resume?.map(({ binding: _binding, ...event }) => event) };
}
const deny = () => new Response(null, { status: 403 });
const server = Bun.serve({
  hostname: "127.0.0.1",
  port,
  maxRequestBodySize: maxBytes,
  async fetch(req) {
    const path = new URL(req.url).pathname,
      from = req.headers.get("origin");
    if (req.headers.get("host") !== host || (from && from !== origin)) return deny();
    if (req.headers.get("x-dayhull") === "1" && req.headers.get("x-dayhull-instance") !== instance) {
      return new Response(null, { status: req.headers.has("x-dayhull-instance") ? 412 : 403, headers });
    }
    if (req.method === "GET") {
      if (path === "/")
        return new Response(page, {
          headers: { ...headers, "Content-Type": "text/html; charset=utf-8", "X-DayHull-Instance": instance },
        });
      if (path === "/demo")
        return file(
          '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>DayHull · Demo</title><link rel="stylesheet" href="/style.css"></head><body><div id="root"></div><script type="module" src="/demo.js"></script></body></html>',
          "text/html",
        );
      if (path === "/demo.js") return file(demo.js, "text/javascript");
      if (path === "/app.js") return file(assets.js, "text/javascript");
      if (path === "/style.css") return file(assets.css, "text/css");
      if (path === "/favicon.ico") return new Response(null, { status: 204 });
      if (path === "/setup" && req.headers.get("x-dayhull") === "1")
        return Response.json(localPaths(), { headers });
      if (path === "/routes" && req.headers.get("x-dayhull") === "1")
        return Response.json(resume.options(), { headers });
      if (req.headers.get("x-dayhull") === "1" && /^\/files\/[0-9a-f-]{36}$/.test(path)) {
        try {
          const { manifest, data } = db.files.get(path.slice(7));
          return new Response(new Uint8Array(data), {
            headers: { ...headers, "Content-Type": manifest.type, "Content-Disposition": "attachment" },
          });
        } catch {
          return new Response(null, { status: 404, headers });
        }
      }
      if (path === "/board" && req.headers.get("x-dayhull") === "1") {
        const state = db.read();
        const etag = '"' + instance + "-" + state.version + '"';
        return req.headers.get("if-none-match") === etag
          ? new Response(null, { status: 304, headers })
          : Response.json(forBrowser(state), { headers: { ...headers, ETag: etag } });
      }
    }
    if (
      /^\/files\/[0-9a-f-]{36}$/.test(path) &&
      req.method === "DELETE" &&
      from === origin &&
      req.headers.get("x-dayhull") === "1"
    ) {
      const owner = slug.safeParse(req.headers.get("x-worker"));
      if (!owner.success) return deny();
      const removed = db.files.discard(owner.data, path.slice(7));
      return new Response(null, { status: removed ? 204 : 404, headers });
    }
    if (
      path === "/files" &&
      req.method === "POST" &&
      from === origin &&
      req.headers.get("x-dayhull") === "1" &&
      req.headers.get("content-type") === "application/octet-stream"
    ) {
      try {
        const owner = slug.parse(req.headers.get("x-worker")),
          name = decodeURIComponent(req.headers.get("x-name") ?? "");
        const data = new Uint8Array(await req.arrayBuffer());
        return Response.json(db.files.put(owner, name, data, true), { headers });
      } catch {
        return new Response("Unsupported, empty or oversized file.", { status: 400, headers });
      }
    }
    if (
      path === "/board" &&
      req.method === "POST" &&
      from === origin &&
      req.headers.get("x-dayhull") === "1" &&
      req.headers.get("content-type") === "application/json"
    ) {
      try {
        const change = human.parse(await req.json());
        const next = db.write((s) => {
          const before = s.version;
          act(s, change);
          const owner =
            "owner" in change
              ? change.owner
              : "id" in change
                ? s.cards.find((c) => c.id === change.id)?.owner
                : undefined;
          if (owner) db.files.validate(owner, change, true);
          resume.capture(s, change, before);
          return s;
        });
        resume.kick();
        return Response.json(forBrowser(next), { headers });
      } catch {
        return new Response(
          "The board changed or that action is unavailable. Check the card and try again.",
          { status: 409, headers },
        );
      }
    }
    return deny();
  },
  error() {
    return new Response("DayHull could not read the board.", { status: 500, headers });
  },
});
const host = "127.0.0.1:" + server.port,
  origin = "http://" + host;
db.files.cleanup();
const cleanup = setInterval(() => {
  try {
    db.files.cleanup();
  } catch {
    console.error("Could not remove expired uploads.");
  }
}, 30 * 60000);
cleanup.unref();
resume.start();
let stopping = false;
async function shutdown() {
  if (stopping) return;
  stopping = true;
  clearInterval(cleanup);
  await server.stop(true);
  await resume.stop();
  db.close();
}
process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
console.log("Open " + origin);
console.log(resume.options().length + " worker sessions linked for automatic resume.");
if (!trial)
  console.log("Try the sample board at " + origin + "/demo or print agent setup with bun run connect.");
