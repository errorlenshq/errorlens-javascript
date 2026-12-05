/**
 * Session replay: records what the visitor sees with rrweb (which you install and pass in, so pages
 * without replay don't download it) and sends it in segments.
 *
 *   import { record } from "rrweb";
 *   ErrorLens.init({ dsn, replay: { record, sessionSampleRate: 0.1, onErrorSampleRate: 1 } });
 *
 * Privacy first: all text is masked, every input is masked, and images, video, canvas, iframes and SVG
 * are replaced by placeholders, in the browser, before anything is sent.
 */
import { uuid4, type Client, type ErrorLensEvent } from "@errorlenshq/core";

type RrwebEvent = { type: number; timestamp: number; data?: unknown };
type RecordFn = (options: Record<string, unknown>) => (() => void) | undefined;

export interface ReplayOptions {
  /** rrweb's `record` function: `import { record } from "rrweb"`. */
  record: RecordFn;
  /** Share of sessions recorded from the start (0–1). Default 0. */
  sessionSampleRate?: number;
  /** Share of other sessions whose last minute is kept in memory and sent when an error happens (0–1). Default 1. */
  onErrorSampleRate?: number;
  /** Mask all text (default true). Set false and add class "el-mask" to the elements to mask instead. */
  maskAllText?: boolean;
  /** Mask the values of all inputs (default true). */
  maskAllInputs?: boolean;
  /** Replace images, video, audio, canvas, SVG and iframes with placeholders (default true). */
  blockAllMedia?: boolean;
  /** Extra CSS selector of elements never recorded (always applies, as does [data-errorlens-block]). */
  block?: string;
}

const FLUSH_MS = 5_000;
const BUFFER_MS = 60_000; // kept in memory before an error, in buffer mode
const MAX_SESSION_MS = 60 * 60_000; // a replay stops after an hour
const IDLE_MS = 15 * 60_000; // a new replay starts after this long without activity
const STORE_KEY = "errorlens:replay";
const MEDIA = "img,picture,video,audio,canvas,svg,iframe,object,embed";

interface State { id: string; segment: number; started: number; last: number; mode: "session" | "buffer" }

function load(): State | null {
  try {
    const s = JSON.parse(sessionStorage.getItem(STORE_KEY) || "null") as State | null;
    if (s && typeof s.id === "string" && /^[0-9a-f]{32}$/.test(s.id) && Date.now() - s.last < IDLE_MS && Date.now() - s.started < MAX_SESSION_MS) return s;
  } catch { /* storage blocked */ }
  return null;
}

function save(s: State): void {
  try { sessionStorage.setItem(STORE_KEY, JSON.stringify(s)); } catch { /* storage blocked */ }
}

export function startReplay(client: Client, options: ReplayOptions, contexts: () => Record<string, unknown> = () => ({})): { replayId: () => string | undefined; stop: () => void } {
  const none = { replayId: () => undefined, stop: () => {} };
  if (typeof window === "undefined" || typeof options?.record !== "function") return none;
  let state = load();
  if (!state) {
    const mode = Math.random() < (options.sessionSampleRate ?? 0) ? "session" : Math.random() < (options.onErrorSampleRate ?? 1) ? "buffer" : null;
    if (!mode) return none;
    state = { id: uuid4(), segment: 0, started: Date.now(), last: Date.now(), mode };
  }
  const st = state;
  let events: RrwebEvent[] = [];
  let checkouts: number[] = []; // indexes of full snapshots, in buffer mode
  let errorIds: string[] = [];
  let traceIds: string[] = [];
  let urls: string[] = [location.href];
  let segmentStart = Date.now();
  let timer: ReturnType<typeof setInterval> | undefined;
  let stopRecording: (() => void) | undefined;

  const flush = (): void => {
    if (st.mode !== "session" || events.length === 0) return;
    const batch = events;
    events = [];
    const start = Math.min(segmentStart, batch[0]!.timestamp);
    const end = batch[batch.length - 1]!.timestamp;
    const replayEvent = {
      type: "replay_event", replay_id: st.id, segment_id: st.segment, replay_type: "session",
      timestamp: end / 1000, replay_start_timestamp: st.started / 1000,
      urls, error_ids: errorIds, trace_ids: traceIds,
      release: client.options.release, environment: client.options.environment,
      user: client.store.isolation().user || client.globalScope.user,
      contexts: contexts(),
    };
    client.sendItems([
      [{ type: "replay_event" }, JSON.stringify(replayEvent)],
      [{ type: "replay_recording" }, `{"segment_id":${st.segment}}\n${JSON.stringify(batch)}`],
    ]);
    st.segment++;
    segmentStart = end;
    urls = [];
    errorIds = [];
    traceIds = [];
    save(st);
    if (start - st.started > MAX_SESSION_MS || st.segment >= 1000) stop();
  };

  const stop = (): void => {
    flush();
    stopRecording?.();
    stopRecording = undefined;
    if (timer) clearInterval(timer);
    timer = undefined;
  };

  const block = [options.blockAllMedia === false ? "" : MEDIA, "[data-errorlens-block]", options.block || ""].filter(Boolean).join(",");
  stopRecording = options.record({
    emit(ev: RrwebEvent, isCheckout?: boolean) {
      st.last = Date.now();
      if (st.mode === "buffer") {
        if (isCheckout) {
          // keep from the full snapshot before last, so at least BUFFER_MS of context remains
          checkouts.push(events.length);
          if (checkouts.length > 2) {
            const cut = checkouts[checkouts.length - 2]!;
            events = events.slice(cut);
            checkouts = checkouts.slice(-2).map((i) => i - cut);
          }
        }
      }
      events.push(ev);
      if (st.mode === "session" && events.length > 5000) flush();
    },
    checkoutEveryNms: st.mode === "buffer" ? BUFFER_MS : 10 * 60_000,
    maskAllInputs: options.maskAllInputs !== false,
    maskTextSelector: options.maskAllText === false ? ".el-mask" : "*",
    maskTextClass: "el-mask",
    blockSelector: block,
    blockClass: "el-block",
    inlineImages: false,
    recordCanvas: false,
    collectFonts: false,
    inlineStylesheet: true,
    slimDOMOptions: "all",
    sampling: { mousemove: 50, scroll: 150, input: "last" },
  }) || undefined;
  if (!stopRecording) return none;

  timer = setInterval(flush, FLUSH_MS);
  addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flush(); });
  addEventListener("pagehide", flush);
  const track = (): void => { if (!urls.includes(location.href) && urls.length < 50) urls.push(location.href); };
  addEventListener("popstate", track);
  const push = history.pushState;
  history.pushState = function (...args: Parameters<History["pushState"]>) { const r = push.apply(this, args); track(); return r; };

  // Errors and transactions carry the replay id; an error switches a buffered replay to sending.
  client.globalScope.addEventProcessor((event: ErrorLensEvent) => {
    if (!stopRecording) return event;
    event.contexts = { ...(event.contexts || {}), replay: { replay_id: st.id } };
    event.tags = { ...(event.tags || {}), replayId: st.id };
    const traceId = (event.contexts as { trace?: { trace_id?: string } }).trace?.trace_id;
    if (event.type === "transaction") {
      if (traceId && !traceIds.includes(traceId) && traceIds.length < 50) traceIds.push(traceId);
      return event;
    }
    if (event.event_id && errorIds.length < 50) errorIds.push(event.event_id);
    if (st.mode === "buffer" && (event.exception || event.level === "error" || event.level === "fatal")) {
      st.mode = "session";
      st.started = events[0]?.timestamp || Date.now();
      segmentStart = st.started;
      save(st);
      setTimeout(flush, 0); // after the error itself is queued
    }
    return event;
  });
  save(st);
  return { replayId: () => (st.mode === "session" ? st.id : undefined), stop };
}
