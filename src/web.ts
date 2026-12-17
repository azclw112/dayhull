import { localPaths } from "./connect.ts";
import { build } from "./build.ts";
import { act } from "./core.ts";
import { storage } from "./storage.ts";

const port = Number(process.env.DAYHULL_PORT ?? 4327);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error("Choose a valid DAYHULL_PORT.");
const host = "127.0.0.1:" + port,
  origin = "http://" + host;
const db = storage();
const [assets, demo] = await Promise.all([build(), build(true)]);
const instance = crypto.randomUUID();
const headers = {
  "Cache-Control": "no-store",
  "Content-Security-Policy":
    "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Cross-Origin-Resource-Policy": "same-origin",
  "X-DayHull-Build": assets.buildId,
};
const file = (text: string, type: string) =>
  new Response(text, { headers: { ...headers, "Content-Type": type + "; charset=utf-8" } });
const deny = () => new Response(null, { status: 403 });
Bun.serve({
  hostname: "127.0.0.1",
  port,
  maxRequestBodySize: 128 * 1024,
  async fetch(req) {
    const path = new URL(req.url).pathname,
      from = req.headers.get("origin");
    if (req.headers.get("host") !== host || (from && from !== origin)) return deny();
    if (req.method === "GET") {
      if (path === "/") return file(assets.html, "text/html");
      if (path === "/demo")
        return file(
          '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>DayHull · Demo</title><link rel="stylesheet" href="/style.css"></head><body><div id="root"></div><script src="/demo.js"></script></body></html>',
          "text/html",
        );
      if (path === "/demo.js") return file(demo.js, "text/javascript");
      if (path === "/app.js") return file(assets.js, "text/javascript");
      if (path === "/style.css") return file(assets.css, "text/css");
      if (path === "/favicon.ico") return new Response(null, { status: 204 });
      if (path === "/setup" && req.headers.get("x-dayhull") === "1")
        return Response.json(localPaths(), { headers });
      if (path === "/board" && req.headers.get("x-dayhull") === "1") {
        const state = db.read();
        const etag = '"' + instance + "-" + state.version + '"';
        return req.headers.get("if-none-match") === etag
          ? new Response(null, { status: 304, headers })
          : Response.json(state, { headers: { ...headers, ETag: etag } });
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
        const change = await req.json();
        return Response.json(
          db.write((s) => {
            act(s, change);
            return s;
          }),
          { headers },
        );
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
console.log("Open " + origin);
console.log("Try the sample board at " + origin + "/demo or print agent setup with bun run connect.");
