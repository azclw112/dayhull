// Bind every request to the server that loaded this page. Never submit old
// drafts after a profile, session configuration or application restart.
const identity =
  typeof document === "undefined"
    ? undefined
    : document.querySelector<HTMLScriptElement>("script[data-instance]")?.dataset;
export const trial = identity?.trial === "true";
export const namespace = "dayhull." + (identity?.profile ?? "sample") + ".";
export const restartEvent = "dayhull:restart";
let invalid = false;
export async function api(path: string, options: RequestInit = {}) {
  if (DEMO || invalid || !identity?.instance) throw Error("Reload this board.");
  const headers = new Headers(options.headers);
  headers.set("X-DayHull", "1");
  headers.set("X-DayHull-Instance", identity.instance);
  const response = await fetch(path, {
    ...options,
    headers,
    redirect: "error",
    credentials: "omit",
    cache: "no-store",
  });
  if (response.status === 412) {
    invalid = true;
    window.dispatchEvent(new Event(restartEvent));
    throw Error("DayHull was restarted.");
  }
  return response;
}
