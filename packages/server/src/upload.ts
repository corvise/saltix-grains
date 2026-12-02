// Files next to the relay (Saltix 09-relay §10.5): a server seals a file, reserves it on its relay connection
// (`file_new`), sends the ciphertext in pieces over the relay's own certificate and names it in a `FileRef` for a chat's
// `File` block. What the relay answers, and what follows (as Saltix's own uploads do):
// - `200 {received}`, or `409 {received}` (the piece was not where the relay stands): the next piece from there;
// - `404`: the relay dropped the reservation. The upload starts over once under a new one; a second 404 ends it;
// - `507`: the relay has no room for the rest now. The piece is tried again after waits that grow from 2 s to 60 s, ten
//   times in all, then the upload fails;
// - anything else, or no answer: tried again after a short wait, six times in a row without progress.
import { request } from "node:http";
import { connect } from "node:tls";
import { createHash } from "node:crypto";
import { isIP } from "node:net";
import type { Socket } from "node:net";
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

/**
 * One HTTP request to a relay's client port (the host and port of its WebSocket endpoint): over TLS that shows exactly
 * the certificate `cert_sha256` pins (checked before a byte of the request is sent), or one a CA vouches for without a
 * pin; plain HTTP only for a developer's `ws://` relay on loopback. An endpoint whose name was found at a checked
 * address (`address`) is dialed there, its name the TLS server name. `timeoutMs` bounds the connection and every silence
 * of the answer on the socket in use (a minute by default; a probe of many relays at once gives a few seconds);
 * `signal` gives the request up whenever it fires, the socket destroyed; `maxBytes` is the most of an answer that is
 * read (`MAX_ANSWER_BYTES` unless told: what an answer's kind may hold is its asker's to say).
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
  let socket: Socket | undefined;
  if (secure) {
    const pin = endpoint.cert_sha256?.toLowerCase() ?? null;
    const tls = connect({
      host: endpoint.address ?? host, port, servername: isIP(host) ? undefined : host, rejectUnauthorized: pin === null, ALPNProtocols: ["http/1.1"],
    });
    const abort = () => tls.destroy(abortReason(signal));
    signal?.addEventListener("abort", abort, { once: true });
    try {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(Object.assign(new Error("the relay did not answer in time"), { code: "ETIMEDOUT" })), timeoutMs);
        tls.once("secureConnect", () => { clearTimeout(timer); resolve(); });
        tls.once("error", (e) => { clearTimeout(timer); reject(e); });
      });
    } catch (e) {
      tls.destroy();
      throw e;
    } finally {
      signal?.removeEventListener("abort", abort);
    }
    const raw = tls.getPeerCertificate()?.raw;
    if (pin !== null && (!raw || createHash("sha256").update(raw).digest("hex") !== pin)) {
      tls.destroy();
      throw new Error("certificate does not match the relay record");
    }
    socket = tls;
  }
  return new Promise<Answer>((resolve, reject) => {
    const req = request({
      host, port, method, path,
      headers: { ...headers, ...(body ? { "content-length": String(body.length) } : {}) },
      ...(socket ? { createConnection: () => socket! } : {}),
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
    // On the socket in use, the pinned one handed over included: the request's own option arms only a socket it makes.
    req.setTimeout(timeoutMs, () => req.destroy(Object.assign(new Error("the relay did not answer in time"), { code: "ETIMEDOUT" })));
    req.on("error", (e) => settle(() => reject(e)));
    req.end(body ? Buffer.from(body.buffer, body.byteOffset, body.length) : undefined);
  });
}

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
