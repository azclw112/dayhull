import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { slug } from "../core.ts";
import { maxBytes } from "../materials.ts";
import "./voice.css";

type Props = {
  owner: string;
  disabled: boolean;
  onFile: (file: File) => Promise<void>;
  onBusy: (busy: boolean) => void;
};
type Phase = "idle" | "permission" | "recording" | "finishing" | "preview" | "attaching" | "error";
const limit = 300;
const formats = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus", "audio/webm", "audio/ogg"];
function supported() {
  if (
    !window.isSecureContext ||
    typeof navigator.mediaDevices?.getUserMedia !== "function" ||
    typeof MediaRecorder === "undefined" ||
    typeof MediaRecorder.isTypeSupported !== "function" ||
    typeof HTMLDialogElement === "undefined" ||
    typeof HTMLDialogElement.prototype.showModal !== "function" ||
    typeof URL.createObjectURL !== "function"
  )
    return;
  return formats.find((type) => MediaRecorder.isTypeSupported(type));
}

// Called from the mic button only. No stream, upload or permission request
// belongs in a mount effect, including on a second mount in development.
function capture(
  type: string,
  phase: (v: Phase) => void,
  tick: (n: number) => void,
  preview: (file: File) => void,
  error: (message: string) => void,
) {
  const chunks: Blob[] = [];
  let bytes = 0,
    ended = false,
    stopping = false;
  let stream: MediaStream | undefined, recorder: MediaRecorder | undefined;
  let clock: number | undefined;
  let timeout = window.setTimeout(
    () => fail("Microphone access timed out. Try again when you’re ready."),
    45000,
  );

  function release() {
    window.clearTimeout(timeout);
    window.clearInterval(clock);
    stream?.getTracks().forEach((t) => t.stop());
    stream = undefined;
  }
  function cancel() {
    if (ended) return;
    ended = true;
    if (recorder) {
      recorder.ondataavailable = recorder.onstop = recorder.onerror = null;
      try {
        if (recorder.state !== "inactive") recorder.stop();
      } catch {
        /* Already disconnected. */
      }
    }
    release();
    chunks.length = 0;
  }
  function fail(message: string) {
    if (ended) return;
    cancel();
    error(message);
  }
  const interrupted = () => fail("Recording stopped unexpectedly. Please try again.");
  function stop() {
    if (ended || stopping || !recorder) return;
    stopping = true;
    phase("finishing");
    try {
      if (recorder.state !== "inactive") recorder.stop();
    } catch {
      return interrupted();
    }
    release();
    if (!ended) timeout = window.setTimeout(interrupted, 5000);
  }
  async function begin() {
    try {
      const input = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      // Browsers cannot dismiss an outstanding permission prompt for us.
      if (ended || document.hidden) {
        input.getTracks().forEach((t) => t.stop());
        if (!ended) interrupted();
        return;
      }
      stream = input;
      const tracks = input.getAudioTracks();
      if (!tracks.length || tracks.some((track) => track.readyState !== "live")) return interrupted();
      for (const track of tracks)
        track.addEventListener(
          "ended",
          () => {
            if (!stopping) interrupted();
          },
          { once: true },
        );
      const rec = new MediaRecorder(input, { mimeType: type, audioBitsPerSecond: 64000 });
      recorder = rec;
      rec.onerror = interrupted;
      rec.ondataavailable = ({ data }) => {
        if (!data.size || ended) return;
        bytes += data.size;
        if (bytes > maxBytes) return fail("This recording is too large. Try a shorter voice note.");
        chunks.push(data);
      };
      rec.onstop = () => {
        if (ended) return;
        if (!stopping) return interrupted();
        if (!chunks.length) return fail("No sound was recorded. Try again.");
        const mime = (chunks[0].type || rec.mimeType || type).split(";")[0].trim().toLowerCase();
        const ext =
          mime === "audio/mp4"
            ? "m4a"
            : mime === "audio/webm"
              ? "webm"
              : mime === "audio/ogg"
                ? "ogg"
                : undefined;
        if (!ext) return fail("This browser recorded an unsupported format.");
        try {
          const file = new File(chunks, "voice-" + Date.now() + "." + ext, { type: mime });
          preview(file);
          cancel();
        } catch {
          interrupted();
        }
      };
      rec.start(1000);
      phase("recording");
      const start = performance.now();
      window.clearTimeout(timeout);
      clock = window.setInterval(
        () => tick(Math.min(limit, Math.floor((performance.now() - start) / 1000))),
        250,
      );
      timeout = window.setTimeout(() => {
        tick(limit);
        stop();
      }, limit * 1000);
    } catch {
      fail("Microphone unavailable. Check your browser’s permission and audio input.");
    }
  }
  void begin();
  return { cancel, stop };
}

export function VoiceNote(props: Props) {
  return DEMO ? null : <Recorder key={props.owner} {...props} />;
}

function Recorder({ owner, disabled, onBusy, onFile }: Props) {
  const [type] = useState(supported);
  const [phase, set] = useState<Phase>("idle");
  const [elapsed, tick] = useState(0);
  const [error, warn] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const player = useRef<HTMLAudioElement>(null);
  const session = useRef<ReturnType<typeof capture> | null>(null);
  const take = useRef<{ file: File; url: string } | null>(null);
  const busy = useRef(onBusy);
  busy.current = onBusy;
  function release() {
    if (!session.current) return;
    session.current.cancel();
    session.current = null;
    player.current?.pause();
    if (take.current) URL.revokeObjectURL(take.current.url);
    take.current = null;
    busy.current(false);
  }
  function close() {
    release();
    set("idle");
  }
  const open = phase !== "idle";
  useLayoutEffect(() => {
    if (!open) return;
    const node = dialog.current!;
    try {
      node.showModal();
    } catch {
      close();
      return;
    }
    const hidden = () => {
      if (document.hidden) close();
    };
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("pagehide", close);
    window.addEventListener("popstate", close);
    window.addEventListener("hashchange", close);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("pagehide", close);
      window.removeEventListener("popstate", close);
      window.removeEventListener("hashchange", close);
      release();
      node.close();
    };
  }, [open]);
  function start() {
    if (!type || disabled || document.hidden || session.current || !slug.safeParse(owner).success) return;
    onBusy(true);
    warn("");
    tick(0);
    set("permission");
    session.current = capture(
      type,
      set,
      tick,
      (file) => {
        take.current = { file, url: URL.createObjectURL(file) };
        set("preview");
      },
      (message) => {
        warn(message);
        set("error");
      },
    );
  }
  async function attach() {
    const current = take.current;
    if (!current || phase !== "preview" || disabled) return;
    set("attaching");
    warn("");
    try {
      await onFile(current.file);
      if (take.current === current) close();
    } catch {
      if (take.current !== current) return;
      set("preview");
      warn("Couldn’t attach this note. Try again or cancel.");
    }
  }
  const valid = slug.safeParse(owner).success;
  const time = Math.floor(elapsed / 60) + ":" + String(elapsed % 60).padStart(2, "0");
  return (
    <>
      <button
        className="voice-mic"
        type="button"
        aria-label="Record a voice note"
        aria-haspopup="dialog"
        title={
          !type
            ? "Recording unavailable in this browser"
            : !valid
              ? "Choose a worker first"
              : "Record a voice note"
        }
        disabled={!type || disabled || !valid || open}
        onClick={(event) => {
          if (event.nativeEvent.isTrusted) start();
        }}
      >
        <svg
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.65"
          strokeLinecap="round"
          width="18"
          height="18"
          aria-hidden="true"
        >
          <rect x="7" y="1.8" width="6" height="10.6" rx="3" />
          <path d="M4.2 9a5.8 5.8 0 0 0 11.6 0M10 15v3M7 18h6" />
        </svg>
      </button>
      {open &&
        createPortal(
          <dialog
            className="modal voice-dialog"
            ref={dialog}
            aria-label="Voice note"
            onClick={(event) => event.stopPropagation()}
            onCancel={(event) => {
              event.preventDefault();
              event.stopPropagation();
              if (phase !== "attaching") close();
            }}
          >
            <h2>Voice note</h2>
            <p className="hint">
              For {owner} ·{" "}
              {take.current
                ? "Attach this recording to your draft, then send when ready."
                : "Up to five minutes. Review before attaching."}
            </p>
            {!error && (
              <div className="voice-state" role="status">
                {phase === "recording" && <span className="voice-dot" />}
                {phase === "permission"
                  ? "Waiting for microphone access…"
                  : phase === "recording"
                    ? "Recording"
                    : phase === "finishing"
                      ? "Finishing…"
                      : phase === "attaching"
                        ? "Attaching…"
                        : "Preview"}
                {phase !== "permission" && <time aria-live="off">{time}</time>}
              </div>
            )}
            {take.current && (
              <audio
                ref={player}
                controls
                preload="metadata"
                src={take.current.url}
                aria-label="Preview voice note"
              />
            )}
            {error && <p role="alert">{error}</p>}
            <div className="buttons">
              <button className="btn plain" type="button" disabled={phase === "attaching"} onClick={close}>
                {phase === "error" ? "Close" : "Cancel"}
              </button>
              {phase === "recording" && (
                <button type="button" className="btn primary" onClick={() => session.current?.stop()}>
                  Stop
                </button>
              )}
              {phase === "preview" && (
                <button
                  type="button"
                  className="btn primary"
                  disabled={disabled}
                  onClick={(event) => {
                    if (event.nativeEvent.isTrusted) void attach();
                  }}
                >
                  Attach
                </button>
              )}
            </div>
          </dialog>,
          document.body,
        )}
    </>
  );
}
