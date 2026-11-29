import type { RunRequestBody } from "./handlers";
import type { RunLog } from "./run-log";
import { OBSERVER_ERROR_MESSAGE, type RunEventSource, type RunStreamObserver } from "./sse";

/** One event of the run stream, as the API sent it. `data` is the parsed JSON. */
export interface RunEvent {
  event: string;
  data: unknown;
}

/** What the run callbacks get besides the event or outcome. The same object for the whole run. */
export interface RunCallbackContext<Ctx = undefined> {
  /** The validated body of the `run` request: after any `authorizeRun` rewrite. */
  body: RunRequestBody;
  /** The browser's request to the `run` handler. */
  request: Request;
  /**
   * The app's context for this request: what the `context` option returned, or
   * what `withContext(ctx)` was given. The same value the access-control hooks
   * get. `undefined` without either.
   */
  context: Ctx;
}

export type RunOutcomeStatus = "completed" | "failed" | "cancelled";

/** A file the run produced, as stored with the outcome. Fetch it with the `download` handler. */
export interface RunOutcomeAttachment {
  id: string;
  name: string | null;
  mime: string;
}

/** How a run ended, as reported to `onRunEnd`. */
export interface RunOutcome {
  /** From `init` or `done`. `null` if the stream ended before either. */
  runId: string | null;
  status: RunOutcomeStatus;
  /**
   * Set when `status` is `cancelled`:
   *
   * - `not-sent`: the browser left before the run was sent. Nothing reached
   *   Seclai.
   * - `stopped`: the browser left once the handler had started sending the
   *   run, so it stopped reading. The run may have reached Seclai, and may still finish
   *   there and be billed.
   * - `run-cancelled`: the run was cancelled on Seclai and is over. Its `done`
   *   has status `cancelled`, from API version `2026-11-08`.
   */
  reason?: "not-sent" | "stopped" | "run-cancelled";
  /** The run's output when it completed, otherwise the text streamed so far. */
  output: string;
  /** Files from `done`. Empty unless the run sent `done`. */
  attachments: RunOutcomeAttachment[];
  /** Why the run failed. `null` unless `status` is `failed`. */
  error: string | null;
}

export type RunEventCallback<Ctx = undefined> = (
  event: RunEvent,
  ctx: RunCallbackContext<Ctx>,
) => void | Promise<void>;
export type RunEndCallback<Ctx = undefined> = (
  outcome: RunOutcome,
  ctx: RunCallbackContext<Ctx>,
) => void | Promise<void>;

const NO_RESULT_MESSAGE = "The stream ended without a result.";
const TIMEOUT_MESSAGE = "Stopped waiting for the run. It may still finish on Seclai.";
const FAILED_MESSAGE = "The run failed.";

interface RunSnapshot {
  run_id?: unknown;
  status?: unknown;
  output?: unknown;
  attachments?: unknown;
  attempts?: unknown;
}

/** The error of the run's last attempt that has one. */
export function lastAttemptError(run: RunSnapshot): string | null {
  if (!Array.isArray(run.attempts)) return null;
  for (let i = run.attempts.length - 1; i >= 0; i--) {
    const error = (run.attempts[i] as { error?: unknown } | null)?.error;
    if (typeof error === "string" && error) return error;
  }
  return null;
}

function toAttachments(raw: unknown): RunOutcomeAttachment[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item: { id?: unknown; name?: unknown; mime?: unknown } | null) =>
    typeof item?.id === "string"
      ? [
          {
            id: item.id,
            name: typeof item.name === "string" ? item.name : null,
            mime: typeof item.mime === "string" ? item.mime : "application/octet-stream",
          },
        ]
      : [],
  );
}

/** Report a throw from `onEvent` or `onRunEnd`: to the run's log, or to `console` without one. */
function reportCallbackError(log: RunLog | undefined, err: unknown) {
  if (log) log.callbackError(err);
  else console.error("@seclai/handlers: an onEvent or onRunEnd callback threw.", err);
}

/**
 * Tell `onRunEnd` about a run that ended before it streamed: the API refused
 * it, or couldn't be reached. `error` is the message the browser gets.
 * `cancelled` means the browser left before the stream opened, which aborted
 * it: before the run was sent (`not-sent`) or while it was connecting
 * (`stopped`). A throw from `onRunEnd` is reported as other callback errors
 * are, and never rejects, so the browser still gets the original error.
 */
export async function reportRefusedRun<Ctx>(
  callbacks: { onRunEnd?: RunEndCallback<Ctx>; log?: RunLog },
  ctx: RunCallbackContext<Ctx>,
  how: { cancelled: "not-sent" | "stopped" } | { error: string },
): Promise<void> {
  const { onRunEnd, log } = callbacks;
  if (!onRunEnd) return;
  const outcome: RunOutcome =
    "error" in how
      ? { runId: null, status: "failed", output: "", attachments: [], error: how.error }
      : { runId: null, status: "cancelled", reason: how.cancelled, output: "", attachments: [], error: null };
  try {
    await onRunEnd(outcome, ctx);
  } catch (err) {
    reportCallbackError(log, err);
  }
}

/**
 * Turn the `onEvent` and `onRunEnd` options, and the run's log, into an
 * observer for `relayRunEvents`. `onRunEnd` gets exactly one outcome: on
 * `done`, `error` or `timeout`, or when the stream ends, is cancelled or fails
 * without one. Each event is logged before the callbacks see it, but how the
 * run ended is logged after they have handled it, so the line matches the
 * outcome they reported.
 */
export function createRunObserver<Ctx>(
  callbacks: { onEvent?: RunEventCallback<Ctx>; onRunEnd?: RunEndCallback<Ctx>; log?: RunLog },
  ctx: RunCallbackContext<Ctx>,
  { keepReading = false }: { keepReading?: boolean } = {},
): RunStreamObserver {
  const { onEvent, onRunEnd, log } = callbacks;
  /**
   * Whether the browser leaving stopped the upstream. When the relay keeps
   * reading after a disconnect it doesn't, so a lost connection or a quiet end
   * is a real failure, not the browser leaving.
   */
  const browserStoppedUpstream = () => !keepReading && !!ctx.request.signal?.aborted;
  let runId: string | null = null;
  let text = "";
  /** How the run ended, once an event has said so. Not reported until its `onEvent` resolves. */
  let terminal: RunOutcome | undefined;
  /** The event that set `terminal`, for the log. */
  let terminalEvent: { event: RunEvent; source: RunEventSource } | undefined;
  let ended = false;

  const outcome = (o: Omit<RunOutcome, "runId" | "attachments"> & Partial<RunOutcome>): RunOutcome => ({
    runId,
    attachments: [],
    ...o,
  });

  const end = async (o: RunOutcome) => {
    if (ended) return;
    // Set before awaiting, so a cancel that lands meanwhile can't report again.
    ended = true;
    await onRunEnd?.(o, ctx);
  };

  const failed = (error: string) => outcome({ status: "failed", output: text, error });
  const cancelled = () => outcome({ status: "cancelled", reason: "stopped", output: text, error: null });

  /**
   * Note what an event says about the run. Runs before the user's `onEvent` is
   * awaited, so the outcome is complete however a cancel is timed.
   */
  const record = (event: RunEvent, source: RunEventSource) => {
    note(event, source);
    if (terminal && !terminalEvent) terminalEvent = { event, source };
  };

  const note = (event: RunEvent, source: RunEventSource) => {
    const payload = (
      typeof event.data === "object" && event.data !== null ? event.data : {}
    ) as Record<string, unknown>;
    if (typeof payload.run_id === "string" && runId === null) runId = payload.run_id;
    if (terminal) return;

    switch (event.event) {
      case "stream_token":
        if (typeof payload.token === "string") text += payload.token;
        return;
      case "done": {
        const run = payload as RunSnapshot;
        if (typeof run.run_id === "string") runId = run.run_id;
        const attachments = toAttachments(run.attachments);
        // A failed run's `output` can hold text that failed validation, so
        // the streamed text is kept instead.
        // From API version 2026-11-08, a run cancelled on Seclai ends with
        // `cancelled` (it was `failed` before).
        if (run.status === "cancelled") {
          terminal = outcome({ status: "cancelled", reason: "run-cancelled", output: text, attachments, error: null });
          return;
        }
        terminal =
          run.status === "failed"
            ? outcome({
                status: "failed",
                output: text,
                attachments,
                error: lastAttemptError(run) ?? FAILED_MESSAGE,
              })
            : outcome({
                status: "completed",
                // Agents with no streaming step send no tokens, so `output`
                // may be the only text.
                output: (typeof run.output === "string" && run.output) || text,
                attachments,
                error: null,
              });
        return;
      }
      case "error":
        // On some runtimes the request's signal fires before the stream is
        // cancelled. The aborted upstream then looks like a lost connection,
        // but it was the browser leaving. An `error` from the API is a real
        // failure either way.
        terminal =
          source === "connection-lost" && browserStoppedUpstream()
            ? cancelled()
            : failed(typeof payload.error === "string" && payload.error ? payload.error : FAILED_MESSAGE);
        return;
      case "timeout":
        terminal = failed(TIMEOUT_MESSAGE);
        return;
    }
  };

  return {
    async onEvent(event, source) {
      log?.event(event);
      record(event, source);
      await onEvent?.(event, ctx);
      if (terminal) await end(terminal);
      if (terminalEvent?.event === event) log?.result(event, source);
    },

    onUnrelayed(event) {
      // Logged too, so a disconnect line still carries the run id from `init`.
      log?.event(event);
      record(event, "upstream");
    },

    async onClose(reason) {
      try {
        switch (reason) {
          case "end":
            // See `record`: an upstream aborted by the browser can end quietly too.
            return await end(
              terminal ?? (browserStoppedUpstream() ? cancelled() : failed(NO_RESULT_MESSAGE)),
            );
          case "error":
            return await end(failed(OBSERVER_ERROR_MESSAGE));
          case "cancel":
            return await end(terminal ?? cancelled());
        }
      } finally {
        // A cancel reports the terminal event's outcome even if its callbacks
        // never finished, so its log line goes out here.
        if (reason === "cancel" && terminalEvent) {
          log?.result(terminalEvent.event, terminalEvent.source);
        }
        log?.close(reason);
      }
    },

    onError(err) {
      // The browser only sees a generic error, so this is the one place the
      // cause shows up.
      reportCallbackError(log, err);
    },

    onKeepalive: log && (() => log.keepalive()),
    onDisconnect: log && (() => log.readingOn()),

    onConnectionError: log && ((err) => log.connectionError(err)),
  };
}
