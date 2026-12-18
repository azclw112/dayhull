import { useEffect, useRef, useState, type ClipboardEvent, type DragEvent } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { Modal } from "./common.tsx";
import { VoiceNote } from "./VoiceNote.tsx";
import { attachment, fileTypes, matches, maxBytes, type Attachment } from "../materials.ts";
import { slug } from "../core.ts";
import { AttachIcon, CloseIcon, FileIcon } from "./icons.tsx";
import { api } from "./session.ts";
import "./files.css";

const demoFiles = new Map<string, Blob>();
const fixtures = DEMO ? EXAMPLE_BYTES : {};
export const sampleURL = (file: Attachment) => "data:" + file.type + ";base64," + fixtures[file.id];
const accepted = Object.keys(fileTypes)
  .map((ext) => "." + ext)
  .join(",");
const sizeOf = (n: number) => (n >= 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.ceil(n / 1024) + " KB");

async function load(file: Attachment, signal: AbortSignal) {
  if (DEMO) {
    const local = demoFiles.get(file.id);
    if (local) return local;
    if (!fixtures[file.id]) throw Error();
    return new Blob([Uint8Array.from(atob(fixtures[file.id]), (c) => c.charCodeAt(0))], { type: file.type });
  }
  const response = await api("/files/" + encodeURIComponent(file.id), { signal });
  if (!response.ok || response.headers.get("content-type") !== file.type) throw Error();
  const blob = await response.blob();
  if (blob.size !== file.bytes) throw Error();
  return blob;
}
async function stage(owner: string, file: File): Promise<Attachment> {
  if (!file.size || file.size > maxBytes) throw Error();
  if (DEMO) {
    const raw = await file.arrayBuffer();
    const format = fileTypes[file.name.split(".").at(-1)?.toLowerCase() ?? ""];
    if (!file.name.includes(".") || !matches(new Uint8Array(raw), format)) throw Error();
    const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", raw));
    const sha256 = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    const ref = attachment.parse({
      id: crypto.randomUUID(),
      name: file.name,
      type: format,
      bytes: file.size,
      sha256,
    });
    demoFiles.set(ref.id, new Blob([file], { type: ref.type }));
    return ref;
  }
  const response = await api("/files", {
    method: "POST",
    headers: {
      "X-Worker": owner,
      "X-Name": encodeURIComponent(file.name),
      "Content-Type": "application/octet-stream",
    },
    body: file,
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw Error();
  return attachment.parse(await response.json());
}
async function discard(owner: string, id: string) {
  if (DEMO) {
    demoFiles.delete(id);
    return;
  }
  await api("/files/" + encodeURIComponent(id), {
    method: "DELETE",
    headers: { "X-Worker": owner },
    keepalive: true,
  });
}
export function useAttachments(owner: string, disabled = false) {
  const [pending, set] = useState<{ owner: string; files: Attachment[] }>();
  const files = pending?.owner === owner && pending.files.length ? pending.files : undefined;
  const [error, warn] = useState(""),
    [loading, lock] = useState(false);
  const [recording, setRecording] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const staged = useRef(new Set<string>());
  const generation = useRef(0),
    locked = useRef(false);
  useEffect(() => {
    set(undefined);
    warn("");
    return () => {
      generation.current++;
      for (const id of staged.current) void discard(owner, id).catch(() => {});
      staged.current.clear();
    };
  }, [owner]);
  async function add(items: File[]) {
    if (!items.length || disabled || locked.current) return;
    if (!slug.safeParse(owner).success) {
      warn("Choose a worker first.");
      return;
    }
    if (items.length + (files?.length ?? 0) > 8) {
      warn("Attach up to eight files.");
      return;
    }
    warn("");
    locked.current = true;
    lock(true);
    // A drop is atomic. A failed second file must not silently send the first.
    const batch: Attachment[] = [];
    const round = generation.current;
    try {
      for (const f of items) {
        const result = await stage(owner, f);
        if (round !== generation.current) {
          void discard(owner, result.id).catch(() => {});
          return;
        }
        staged.current.add(result.id);
        batch.push(result);
      }
      set({ owner, files: [...(files ?? []), ...batch] });
      return true;
    } catch {
      for (const f of batch) {
        staged.current.delete(f.id);
        void discard(owner, f.id).catch(() => {});
      }
      if (round === generation.current)
        warn(
          "None of the new files were attached. Choose a PDF, photo, audio, video or plain text file up to 12 MB.",
        );
    } finally {
      locked.current = false;
      lock(false);
    }
  }
  const fromPage = (items: File[]) => {
    if (!recording) void add(items);
  };
  const dropzone = {
    onPaste(e: ClipboardEvent<HTMLElement>) {
      const files = e.clipboardData.files;
      if (!files?.length) return;
      e.preventDefault();
      e.stopPropagation();
      fromPage(Array.from(files));
    },
    onDragOver(e: DragEvent<HTMLElement>) {
      if (!e.dataTransfer.types.includes("Files")) return;
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = loading || disabled || recording ? "none" : "copy";
    },
    onDrop(e: DragEvent<HTMLElement>) {
      if (!e.dataTransfer.types.includes("Files")) return;
      e.preventDefault();
      e.stopPropagation();
      fromPage(Array.from(e.dataTransfer.files));
    },
  };
  const button = (
    <>
      <input
        hidden
        ref={input}
        type="file"
        aria-label="Attach files"
        accept={accepted}
        multiple
        onChange={(e) => {
          fromPage(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />
      <button
        className="file-add"
        type="button"
        disabled={disabled || loading || recording || (files?.length ?? 0) >= 8}
        onClick={() => input.current?.click()}
        aria-label="Attach a file"
        title="Attach files up to 12 MB"
      >
        <AttachIcon />
      </button>
      {!DEMO && (
        <VoiceNote
          owner={owner}
          disabled={disabled || loading || (files?.length ?? 0) >= 8}
          onFile={async (f) => {
            if (!(await add([f]))) throw Error("Could not attach voice note.");
          }}
          onBusy={setRecording}
        />
      )}
    </>
  );
  const list = (
    <>
      {(files || loading) && (
        <div className="file-pending">
          {files?.map((f) => (
            <button
              type="button"
              key={f.id}
              title={"Remove " + f.name}
              disabled={disabled || recording || loading}
              onClick={() => {
                staged.current.delete(f.id);
                void discard(owner, f.id).catch(() =>
                  warn("Could not confirm removal. Unsent uploads expire on the server."),
                );
                set({ owner, files: files.filter((x) => x.id !== f.id) });
              }}
            >
              <FileIcon />
              <span>{f.name}</span>
              <CloseIcon />
            </button>
          ))}
          {loading && "Attaching…"}
        </div>
      )}
      {error && (
        <p className="file-error" role="alert">
          {error}{" "}
          <button type="button" className="link-inline" onClick={() => warn("")}>
            Dismiss
          </button>
        </p>
      )}
    </>
  );
  function clear() {
    staged.current.clear();
    set(undefined);
    warn("");
  }
  return {
    files,
    dropzone,
    loading: loading || recording || !!error,
    button,
    list,
    clear,
    discardAll() {
      generation.current++;
      for (const id of staged.current)
        void discard(owner, id).catch(() => warn("Could not confirm removal."));
      clear();
    },
  };
}

type Pager = { page: number; go: (page: number) => void };
function Pdf({
  blob,
  name,
  comment,
  page,
  go,
}: { blob: Blob; name: string; comment?: (page: number) => void } & Pager) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [doc, ready] = useState<PDFDocumentProxy>(),
    [zoom, scale] = useState(1);
  const [error, fail] = useState(false),
    [plain, show] = useState(false),
    [text, write] = useState("");
  useEffect(() => {
    let closed = false;
    let release: (() => void) | undefined;
    void (async () => {
      try {
        const [pdf, data] = await Promise.all([import("pdfjs-dist"), blob.arrayBuffer()]);
        if (closed) return;
        // Dedicated bundled worker. No remote fonts, PDF actions or active links.
        const url = URL.createObjectURL(new Blob([PDF_WORKER], { type: "text/javascript" }));
        const port = new Worker(url);
        const worker = pdf.PDFWorker.create({ port });
        const task = pdf.getDocument({
          data: new Uint8Array(data),
          worker,
          useWorkerFetch: false,
          useWasm: false,
          isOffscreenCanvasSupported: false,
          maxImageSize: 16_000_000,
          canvasMaxAreaInBytes: 64_000_000,
          disableFontFace: false,
        });
        const end = () => {
          if (!closed) fail(true);
          release?.();
        };
        const timer = setTimeout(end, 20000);
        release = () => {
          release = undefined;
          clearTimeout(timer);
          void task.destroy().catch(() => {});
          worker.destroy();
          port.terminate();
          URL.revokeObjectURL(url);
        };
        port.onerror = end;
        const result = await task.promise;
        clearTimeout(timer);
        if (!closed) ready(result);
      } catch {
        release?.();
        if (!closed) fail(true);
      }
    })();
    return () => {
      closed = true;
      release?.();
    };
  }, [blob]);
  useEffect(() => {
    if (!doc || !canvas.current) return;
    const node = canvas.current;
    write("");
    node.parentElement?.scrollTo(0, 0);
    let cancel: (() => void) | undefined,
      closed = false;
    void (async () => {
      try {
        const p = await doc.getPage(page);
        if (closed) return;
        const original = p.getViewport({ scale: 1 });
        const viewport = p.getViewport({
          scale: Math.min(3, 2400 / Math.max(original.width, original.height)),
        });
        node.width = viewport.width;
        node.height = viewport.height;
        const task = p.render({ canvas: node, viewport });
        cancel = () => task.cancel();
        await task.promise;
        if (!closed) {
          const extracted = await p.getTextContent();
          if (!closed)
            write(
              extracted.items
                .map((i) => ("str" in i ? i.str + (i.hasEOL ? "\n" : " ") : ""))
                .join("")
                .trim(),
            );
        }
      } catch {
        if (!closed) fail(true);
      }
    })();
    return () => {
      closed = true;
      cancel?.();
    };
  }, [doc, page]);
  if (error) return <p className="file-error">Preview unavailable. Download this PDF to review it.</p>;
  return (
    <div className="pdf-preview">
      <div className="file-tools">
        <button
          type="button"
          aria-label="Previous page"
          disabled={!doc || page <= 1}
          onClick={() => go(page - 1)}
        >
          ‹
        </button>
        <span role="status">{doc ? page + " / " + doc.numPages : "Opening PDF…"}</span>
        <button
          type="button"
          aria-label="Next page"
          disabled={!doc || page >= doc.numPages}
          onClick={() => go(page + 1)}
        >
          ›
        </button>
        <i />
        <button
          type="button"
          disabled={zoom <= 1 || plain}
          aria-label="Zoom out"
          onClick={() => scale(Math.max(1, zoom - 0.25))}
        >
          −
        </button>
        <button type="button" disabled={plain} onClick={() => scale(1)} title="Fit page">
          {zoom === 1 ? "Fit" : String(zoom * 100) + "%"}
        </button>
        <button
          type="button"
          disabled={zoom >= 3 || plain}
          aria-label="Zoom in"
          onClick={() => scale(Math.min(3, zoom + 0.25))}
        >
          +
        </button>
        <button type="button" onClick={() => show(!plain)} disabled={!doc} aria-pressed={plain}>
          {plain ? "Page" : "Text"}
        </button>
      </div>
      <div className="file-scroll" key={name}>
        <canvas
          ref={canvas}
          hidden={plain || !doc}
          aria-label={name + ", page " + page}
          style={{ width: zoom * 100 + "%" }}
        />
        {plain && <pre>{text || "No readable text on this page."}</pre>}
      </div>
      {comment && doc && (
        <button type="button" className="file-comment" onClick={() => comment(page)}>
          Comment on page {page}
        </button>
      )}
    </div>
  );
}
export function Thumbnail({ file }: { file: Attachment }) {
  const [src, set] = useState<string>();
  useEffect(() => {
    let url: string | undefined;
    const ctrl = new AbortController();
    void load(file, ctrl.signal)
      .then((blob) => {
        if (!ctrl.signal.aborted) {
          url = URL.createObjectURL(blob);
          set(url);
        }
      })
      .catch(() => {});
    return () => {
      ctrl.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [file.id]);
  return src ? (
    <img src={src} alt={file.name} draggable={false} />
  ) : (
    <span className="file-load">{file.name}</span>
  );
}
function Asset({
  file,
  comment,
  compact = false,
  open,
  page,
  go,
}: { file: Attachment; comment?: (page: number) => void; compact?: boolean; open?: () => void } & Pager) {
  const [asset, set] = useState<{ blob: Blob; url: string; text?: string }>(),
    [error, fail] = useState(false);
  const [zoom, scale] = useState(1);
  useEffect(() => {
    let url: string | undefined;
    const ctrl = new AbortController();
    void load(file, ctrl.signal)
      .then(async (blob) => {
        const text = file.type === "text/plain" ? await blob.slice(0, 200000).text() : undefined;
        if (ctrl.signal.aborted) return;
        url = URL.createObjectURL(blob);
        set({ blob, url, text });
      })
      .catch(() => {
        if (!ctrl.signal.aborted) fail(true);
      });
    return () => {
      ctrl.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [file.id]);
  if (error || !asset)
    return (
      <div role="status" className="file-load">
        {error ? "File unavailable." : "Opening " + file.name + "…"}
      </div>
    );
  const { blob, url, text } = asset;
  return (
    <div className={"asset" + (compact ? " asset-small" : "")}>
      {file.type.startsWith("image/") ? (
        <div className="file-scroll">
          <button
            type="button"
            className="image-zoom"
            style={{ width: zoom * 100 + "%" }}
            title={zoom === 1 ? "Enlarge" : "Fit"}
            aria-label={(zoom === 1 ? "Enlarge " : "Fit ") + file.name}
            onClick={() => scale(zoom === 1 ? 2 : 1)}
          >
            <img alt={file.name} src={url} onError={() => fail(true)} />
          </button>
        </div>
      ) : file.type === "application/pdf" ? (
        <Pdf blob={blob} name={file.name} comment={comment} page={page} go={go} />
      ) : file.type.startsWith("video/") ? (
        <video controls preload="metadata" playsInline src={url} />
      ) : file.type.startsWith("audio") ? (
        <audio controls preload="metadata" src={url} />
      ) : (
        <div className="file-scroll">
          <pre>
            {text}
            {file.bytes > 200000 ? "\n… Download the full text to keep reading." : ""}
          </pre>
        </div>
      )}
      <div className="file-caption">
        <span>
          {file.name} · {sizeOf(file.bytes)}
        </span>
        {open && (
          <button type="button" className="file-open" onClick={open}>
            Expand
          </button>
        )}
        <a download={file.name} href={url}>
          Download
        </a>
      </div>
    </div>
  );
}
type FileProps = {
  files?: Attachment[];
  comment?: (text: string) => void;
  compact?: boolean;
  embedded?: boolean;
};

export function FileDetails({
  files,
  label,
  comment,
}: {
  files: Attachment[];
  label: string;
  comment?: (text: string) => void;
}) {
  const [open, show] = useState(false);
  return (
    <details className="mail-attachments" onToggle={(e) => show(e.currentTarget.open)}>
      <summary>
        {label} · {files.map((f) => f.name).join(", ")}
      </summary>
      {open && <Files files={files} comment={comment} />}
    </details>
  );
}
export function Files({ files, comment, compact, embedded }: FileProps) {
  const [id, choose] = useState(0);
  const [expanded, expand] = useState(false);
  const [full, show] = useState(false);
  const [visited, remember] = useState<Record<string, number>>({});
  const frame = useRef<HTMLDivElement>(null);
  if (!files?.length) return null;
  const file = files[id] ?? files[0];
  const page = visited[file.id] ?? 1;
  function go(n: number) {
    remember((p) => ({ ...p, [file.id]: n }));
  }
  function open() {
    frame.current?.querySelectorAll<HTMLMediaElement>("video,audio").forEach((m) => m.pause());
    show(true);
  }
  const position = files.indexOf(file);
  const shift = (n: number) => choose((position + n + files.length) % files.length);
  const send = comment
    ? (page: number) => {
        show(false);
        comment(file.name + " · page " + page + " — ");
      }
    : undefined;
  const keys = (e: React.KeyboardEvent) => {
    if (
      e.ctrlKey ||
      e.metaKey ||
      e.altKey ||
      e.nativeEvent.isComposing ||
      (e.target as HTMLElement)?.closest("video,audio,textarea,input")
    )
      return;
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    const delta = e.key === "ArrowLeft" ? -1 : 1;
    if (files.length > 1) {
      shift(delta);
      e.preventDefault();
    }
  };
  const asset = { file, page, go, comment: send };
  return (
    <div className="file-view" ref={frame}>
      {files.length > 1 && (
        <div className="file-tools">
          {files.map((f, i) => (
            <button type="button" key={i} aria-pressed={i === position} onClick={() => choose(i)}>
              {f.name}
            </button>
          ))}
        </div>
      )}
      {compact && !file.type.startsWith("image/") && (
        <button
          type="button"
          className="file-comment"
          aria-expanded={expanded}
          onClick={() => expand(!expanded)}
        >
          {expanded ? "Hide " : "Open "}
          {file.name}
        </button>
      )}
      {(!compact || expanded || file.type.startsWith("image/")) && (
        <Asset key={file.id} {...asset} compact={compact} open={embedded ? undefined : open} />
      )}
      {full && (
        <Modal title={file.name} close={() => show(false)}>
          <div className="file-reader" onKeyDown={keys}>
            {files.length > 1 && (
              <div className="file-tools">
                <button type="button" autoFocus aria-label="Previous file" onClick={() => shift(-1)}>
                  ‹
                </button>
                <span>
                  {position + 1} of {files.length}
                </span>
                <button type="button" aria-label="Next file" onClick={() => shift(1)}>
                  ›
                </button>
              </div>
            )}
            <Asset key={file.id} {...asset} />
          </div>
        </Modal>
      )}
    </div>
  );
}
