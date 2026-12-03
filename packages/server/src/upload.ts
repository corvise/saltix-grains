// Files next to the relay (Saltix 09-relay §10.5): a server seals a file, reserves it on its relay connection
// (`file_new`), sends the ciphertext in pieces over the relay's own certificate and names it in a `FileRef` for a chat's
// `File` block. What the relay answers, and what follows (as Saltix's own uploads do):
// - `200 {received}`, or `409 {received}` (the piece was not where the relay stands): the next piece from there;
// - `404`: the relay dropped the reservation. The upload starts over once under a new one; a second 404 ends it;
// - `507`: the relay has no room for the rest now. The piece is tried again after waits that grow from 2 s to 60 s, ten
//   times in all, then the upload fails;
// - anything else, or no answer: tried again after a short wait, six times in a row without progress.
import { Agent, request } from "node:http";
import { type TLSSocket, connect } from "node:tls";
import { createHash } from "node:crypto";
import { isIP } from "node:net";
import { type FileRef, fileRefProblem, openFile, relayOfEndpoint, sealFile } from "./file.js";
import { MAX_ANSWER_BYTES } from "./node.js";
import type { RelayClient, RelayEndpoint } from "./relay.js";

/** The largest piece of one `PUT`. */
export const FILE_PIECE = 1024 * 1024;
const MAX_TRIES = 6;
const RETRY_MS = 500;
const FULL_FIRST_MS = 2_000;
const FULL_MAX_MS = 60_000;
const FULL_TRIES = 10;
const REQUEST_TIMEOUT_MS = 60_000;
/** How long a connection kept for the next request waits for one: well under the ten seconds a relay keeps a
 *  connection that asks nothing more (09-relay §13.4), so that a request is seldom written to one being closed. */
const KEPT_IDLE_MS = 4_000;
/** The connections to one relay at once: what its gateway answers one client at once (09-relay §13.4). */
const AT_ONCE = 4;
/** The relays whose connections are kept, at the most: past them the one unused the longest is let go. */
const KEPT_RELAYS = 64;

export interface UploadOptions {
  /** The file's name for the reader: at most 255 bytes, no control characters, no `/` or `\`. */
  name: string;
  /** Its media type, e.g. `text/csv`. */
  mime: string;
  /** Events worth logging (never an id or a key). */
  log?: (level: "info" | "warn", event: string, meta?: Record<string, unknown>) => void;
  /** Waits between tries; tests pass one that does not wait. */
  pause?: (ms: number) => Promise<void>;
}

interface Answer {
  status: number;
  body: Buffer;
  /** The answer's headers, their names in lower case; one that came more than once, its first. */
  headers: Record<string, string>;
}

/** Why a request to a relay was given up on: its `signal`'s reason when it gave one, else no answer in time (an abort
 *  with no reason of its own is a deadline). */
function abortReason(signal: AbortSignal | undefined): Error {
  const reason = signal?.reason as unknown;
  return reason instanceof Error && reason.name !== "AbortError"
    ? reason : Object.assign(new Error("the relay did not answer in time"), { code: "ETIMEDOUT" });
}

const timedOut = (): Error => Object.assign(new Error("the relay did not answer in time"), { code: "ETIMEDOUT" });

/** What the request a connection is made for gives its making: the time its handshake has, and what gives it up. */
interface Dial {
  withinMs: number;
  signal: AbortSignal | undefined;
}

/**
 * A connection to a relay's client port, made for the request that waits for it: over TLS that shows exactly the
 * certificate `pin` names — checked here, before a byte of any request is written to it —, or one a CA vouches for
 * without a pin. Given up when the handshake takes longer than the request has, and at once when the request is
 * given up: nothing of it outlives its request.
 */
function dialed(endpoint: RelayEndpoint, host: string, port: number, pin: string | null, dial: Dial): Promise<TLSSocket> {
  return new Promise((resolve, reject) => {
    const tls = connect({
      host: endpoint.address ?? host, port, servername: isIP(host) ? undefined : host, rejectUnauthorized: pin === null, ALPNProtocols: ["http/1.1"],
    });
    const settled = (): void => {
      clearTimeout(timer);
      dial.signal?.removeEventListener("abort", given);
    };
    const failed = (e: Error): void => {
      settled();
      tls.destroy();
      reject(e);
    };
    const given = (): void => failed(abortReason(dial.signal));
    const timer = setTimeout(() => failed(timedOut()), dial.withinMs);
    dial.signal?.addEventListener("abort", given, { once: true });
    tls.once("error", failed);
    tls.once("secureConnect", () => {
      const raw = tls.getPeerCertificate()?.raw;
      if (pin !== null && (!raw || createHash("sha256").update(raw).digest("hex") !== pin)) {
        return failed(new Error("certificate does not match the relay record"));
      }
      // Whoever takes the connection listens for what it comes to from here on: the request it carries, or the
      // connections kept for the next one.
      settled();
      tls.removeListener("error", failed);
      resolve(tls);
    });
  });
}

/** A relay's connections: those in use and those kept, and the requests under way on them or waiting for a place —
 *  the agent counts a connection only once it is made, and a pinned one is made before it is handed over. */
interface Carrier {
  agent: Agent;
  under: number;
  waiting: Set<() => void>;
}

/**
 * The connections kept to each relay, by what a connection is of: the endpoint's host and port, the address it is
 * dialed at and the certificate it is pinned to — a connection checked under one pin never carries a request meant
 * for another. In the order they were last used.
 */
const keptRelays = new Map<string, Carrier>();

/**
 * Where requests to `endpoint` are carried: connections made as a request needs one (`dialed`), at most `AT_ONCE` to
 * a relay, each kept `KEPT_IDLE_MS` for the next request once its answer was read. **A request no longer begins a
 * connection of its own**: a relay bounds the connections an address begins (09-relay §13.4: thirty-two in ten
 * seconds, shared by everything behind that address — a developer's phone on the same network among it), and a
 * command that reads the chain asks many times in a row; one TLS handshake a request, it met that bound, and a
 * connection past it is closed before its handshake (found by the rehearsal against real members, 2026-12-03). A
 * kept connection asks nothing of the process: it is let go when the process has nothing else to do.
 */
function carrier(endpoint: RelayEndpoint, secure: boolean, host: string, port: number): Carrier {
  const pin = secure ? endpoint.cert_sha256?.toLowerCase() ?? null : null;
  const key = `${secure ? "tls" : "plain"} ${host} ${port} ${endpoint.address ?? ""} ${pin ?? ""}`;
  const known = keptRelays.get(key);
  if (known !== undefined) {
    keptRelays.delete(key);
    keptRelays.set(key, known);
    return known;
  }
  const agent = new Agent({ keepAlive: true, maxSockets: AT_ONCE, maxFreeSockets: AT_ONCE, timeout: KEPT_IDLE_MS, scheduling: "lifo" });
  if (secure) {
    agent.createConnection = (options, made) => {
      const dial = (options as { dial?: Dial }).dial ?? { withinMs: REQUEST_TIMEOUT_MS, signal: undefined };
      dialed(endpoint, host, port, pin, dial).then((socket) => made?.(null, socket), (e: Error) => made?.(e, undefined as never));
      return undefined;
    };
  }
  const made: Carrier = { agent, under: 0, waiting: new Set() };
  keptRelays.set(key, made);
  // Past the bound, the relay unused the longest that carries nothing now is let go.
  if (keptRelays.size > KEPT_RELAYS) {
    for (const [name, idle] of keptRelays) {
      if (idle.under > 0 || idle.waiting.size > 0 || idle === made) continue;
      keptRelays.delete(name);
      idle.agent.destroy();
      break;
    }
  }
  return made;
}

/** A request's place among the `AT_ONCE` a relay carries: now, or once one of those under way is done; given up
 *  with the request. */
function place(carried: Carrier, signal: AbortSignal | undefined): Promise<void> {
  if (carried.under < AT_ONCE) {
    carried.under++;
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    const taken = (): void => {
      signal?.removeEventListener("abort", given);
      carried.under++;
      resolve();
    };
    const given = (): void => {
      carried.waiting.delete(taken);
      reject(abortReason(signal));
    };
    carried.waiting.add(taken);
    signal?.addEventListener("abort", given, { once: true });
  });
}

function placeLeft(carried: Carrier): void {
  carried.under--;
  const next = carried.waiting.values().next().value;
  if (next === undefined) return;
  carried.waiting.delete(next);
  next();
}

/** Whether `e` is of a kept connection its relay had closed by the time the request was written to it: nothing of an
 *  answer came, and the same request on another connection is the request. */
const closedMeanwhile = (e: unknown): boolean => {
  const code = (e as { code?: unknown } | null)?.code;
  return code === "ECONNRESET" || code === "EPIPE" || (e instanceof Error && e.message === "socket hang up");
};

/**
 * One HTTP request to a relay's client port (the host and port of its WebSocket endpoint): over TLS that shows exactly
 * the certificate `cert_sha256` pins (checked before a byte of a request is sent on a connection), or one a CA vouches
 * for without a pin; plain HTTP only for a developer's `ws://` relay on loopback. An endpoint whose name was found at a
 * checked address (`address`) is dialed there, its name the TLS server name. The connection is the relay's kept one
 * where there is one (`carrier`). `timeoutMs` bounds the connection and every silence of the answer on the socket in use
 * (a minute by default; a probe of many relays at once gives a few seconds); `signal` gives the request up whenever it
 * fires, its socket destroyed; `maxBytes` is the most of an answer that is read (`MAX_ANSWER_BYTES` unless told: what
 * an answer's kind may hold is its asker's to say).
 *
 * **A request written to a kept connection that its relay had closed meanwhile is made again**, on another: every
 * request the SDK makes of a relay may be made twice — a read, a blob named by its hash, a piece by its offset, a
 * transaction by its envelope.
 */
export async function relayRequest(endpoint: RelayEndpoint, method: string, path: string, headers: Record<string, string> = {}, body?: Uint8Array,
  options: { timeoutMs?: number; signal?: AbortSignal; maxBytes?: number } = {}): Promise<Answer> {
  const timeoutMs = options.timeoutMs ?? REQUEST_TIMEOUT_MS;
  const maxBytes = options.maxBytes ?? MAX_ANSWER_BYTES;
  const signal = options.signal;
  if (signal?.aborted) throw abortReason(signal);
  const url = new URL(endpoint.url);
  const secure = url.protocol === "wss:";
  if (!secure && url.protocol !== "ws:") throw new Error("a relay endpoint is wss:// (or ws:// on loopback)");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const port = Number(url.port) || (secure ? 443 : 80);
  const carried = carrier(endpoint, secure, host, port);
  const dial: Dial = { withinMs: timeoutMs, signal };
  const once = (): Promise<Answer> => new Promise<Answer>((resolve, reject) => {
    const req = request({
      agent: carried.agent, host, port, method, path,
      headers: { ...headers, ...(body ? { "content-length": String(body.length) } : {}) },
      // A connection made for this request is given the request's own time, and given up with it (`dialed`).
      ...({ dial }),
    }, (res) => {
      const chunks: Buffer[] = [];
      let size = 0;
      res.on("data", (c: Buffer) => {
        size += c.length;
        // A relay answers at most what its asker reads of an answer's kind: past that it is no answer.
        if (size > maxBytes) {
          res.destroy(new Error(`the relay's answer is longer than ${maxBytes} bytes`));
          return;
        }
        chunks.push(c);
      });
      const said = Object.fromEntries(Object.entries(res.headers).flatMap(([name, value]) =>
        value === undefined ? [] : [[name, Array.isArray(value) ? value[0] ?? "" : value] as const]));
      res.on("end", () => settle(() => resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks), headers: said })));
      res.on("error", (e) => settle(() => reject(e)));
    });
    const abort = () => req.destroy(abortReason(signal));
    const settle = (then: () => void) => {
      signal?.removeEventListener("abort", abort);
      then();
    };
    signal?.addEventListener("abort", abort, { once: true });
    // On the socket in use, a kept one included: the request's own option arms only a socket made for it.
    req.setTimeout(timeoutMs, () => req.destroy(timedOut()));
    // A kept connection that failed before anything of an answer came was closed under the request: said so, for
    // the request to be made again.
    req.on("error", (e) => settle(() => reject(req.reusedSocket && !signal?.aborted && closedMeanwhile(e) ? new ClosedMeanwhile() : e)));
    req.end(body ? Buffer.from(body.buffer, body.byteOffset, body.length) : undefined);
  });
  await place(carried, signal);
  try {
    // Each such failure is of one kept connection, which is gone with it: at most as many as are kept, then a
    // connection made for the request, whose failure is the request's.
    for (;;) {
      try {
        return await once();
      } catch (e) {
        if (!(e instanceof ClosedMeanwhile)) throw e;
      }
    }
  } finally {
    placeLeft(carried);
  }
}

/** A kept connection was closed by its relay as a request was written to it. */
class ClosedMeanwhile extends Error {}

const received = (a: Pick<Answer, "status" | "body"> | null): number | null => {
  if (!a || (a.status !== 200 && a.status !== 409)) return null;
  try {
    const n = (JSON.parse(a.body.toString("utf8")) as { received?: unknown }).received;
    return typeof n === "number" && Number.isSafeInteger(n) && n >= 0 ? n : null;
  } catch {
    return null;
  }
};

const fullWait = (n: number) => Math.min(FULL_MAX_MS, FULL_FIRST_MS * 2 ** (n - 1));

/** The pieces of `ciphertext` from where the relay stands, then `done`: `"done"`, or `"gone"` when the relay dropped
 *  the reservation. Throws when it gives up. */
async function send(slot: { id: string; endpoint: RelayEndpoint }, ciphertext: Uint8Array, options: UploadOptions): Promise<"done" | "gone"> {
  const pause = options.pause ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const size = ciphertext.length;
  const path = `/_file/${slot.id}`;
  let off = 0;
  let tries = 0;
  let full = 0;
  const call = (method: string, at: string, headers?: Record<string, string>, body?: Uint8Array) =>
    relayRequest(slot.endpoint, method, at, headers, body).catch(() => null);
  for (;;) {
    while (off < size) {
      const piece = ciphertext.subarray(off, Math.min(off + FILE_PIECE, size));
      const answer = await call("PUT", path, { "x-offset": String(off), "content-type": "application/octet-stream" }, piece);
      if (answer?.status === 404) return "gone";
      if (answer?.status === 413) throw new Error("the relay took the file as smaller than it was reserved");
      if (answer?.status === 507) {
        if (full === 0) options.log?.("warn", "file_wait", { reason: "full", done_pct: Math.floor((100 * off) / size) });
        if (++full >= FULL_TRIES) throw new Error("the relay has no room for the file now (full)");
        await pause(fullWait(full));
        continue;
      }
      // Where the relay stands: ahead after a piece, or back where a 409 says. A 409 that names no offset: ask.
      let at = received(answer);
      if (at === null && answer?.status === 409) {
        const status = await call("GET", `${path}/status`);
        at = status?.status === 200 ? received({ status: 200, body: status.body }) : null;
      }
      if (at !== null && at !== off && at <= size) {
        off = at;
        tries = 0;
        full = 0;
        continue;
      }
      if (++tries > MAX_TRIES) throw new Error(`the relay did not take the file (${answer?.status ?? "no answer"})`);
      await pause(RETRY_MS * tries);
    }
    const done = await call("POST", `${path}/done`, { "content-type": "application/json" }, new TextEncoder().encode("{}"));
    if (done && done.status >= 200 && done.status < 300) return "done";
    if (done?.status === 404) return "gone";
    const at = received(done);
    if (done?.status === 409 && at !== null && at < size) {
      off = at; // the relay lost bytes: send them again
      continue;
    }
    if (++tries > MAX_TRIES) throw new Error(`the relay did not finish the file (${done?.status ?? "no answer"})`);
    await pause(RETRY_MS * tries);
  }
}

/**
 * Seal `plaintext` (1 byte to 50 MiB) under a fresh AES-256-GCM key, upload it next to the relay `relay` is registered
 * at, and return its reference: what a chat's `File` block names (09-relay §10.5.2). The relay keeps it 30 days.
 */
export async function uploadFile(relay: RelayClient, plaintext: Uint8Array, options: UploadOptions): Promise<FileRef> {
  const sealed = await sealFile(plaintext);
  const named = (id: string, endpoint: RelayEndpoint | null): FileRef => ({
    relay: endpoint ? relayOfEndpoint(endpoint) : null, id, key: sealed.key, iv: sealed.iv, hash: sealed.hash, size: sealed.size,
    name: options.name, mime: options.mime,
  });
  const problem = fileRefProblem(named("A".repeat(22), null));
  if (problem) throw new TypeError(`file: ${problem}`);
  for (let attempt = 0; ; attempt++) {
    const slot = await relay.reserveFile(sealed.ciphertext.length);
    const outcome = await send(slot, sealed.ciphertext, options);
    if (outcome === "done") {
      options.log?.("info", "file_uploaded", { bytes: sealed.size, restarted: attempt > 0 });
      return named(slot.id, slot.endpoint);
    }
    if (attempt > 0) throw new Error("the relay dropped the upload again");
    options.log?.("warn", "file_restart", { reason: "gone" });
  }
}

/**
 * The plaintext of the file `ref` names, fetched from its relay (or `own`, the reader's own relay, when it names none)
 * and checked against its hash: what a wallet does before it shows a file. For tests and TypeScript clients.
 */
export async function downloadFile(ref: FileRef, own: RelayEndpoint | null): Promise<Uint8Array> {
  const named = ref.relay === null ? null : { url: ref.relay.split("#")[0]!, cert_sha256: ref.relay.includes("#") ? ref.relay.split("#")[1]! : null };
  const endpoint = named ?? own;
  if (!endpoint) throw new Error("the reference names no relay, and no own relay was given");
  const answer = await relayRequest(endpoint, "GET", `/_file/${ref.id}`);
  if (answer.status === 404) throw new Error("the file is gone");
  if (answer.status !== 200) throw new Error(`the relay answered ${answer.status}`);
  return openFile(new Uint8Array(answer.body), ref);
}
