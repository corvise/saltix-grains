// Files next to the relay (Saltix 09-relay §10.5): a server seals a file, reserves it on its relay connection
// (`file_new`), sends the ciphertext in pieces over the relay's own certificate and names it in a `FileRef` for a chat's
// `File` block. What the relay answers, and what follows (as Saltix's own uploads do):
// - `200 {received}`, or `409 {received}` (the piece was not where the relay stands): the next piece from there;
// - `404`: the relay dropped the reservation. The upload starts over once under a new one; a second 404 ends it;
// - `507`: the relay has no room for the rest now. The piece is tried again after waits that grow from 2 s to 60 s, ten
//   times in all, then the upload fails;
// - anything else, or no answer: tried again after a short wait, six times in a row without progress.
import { Agent, type IncomingMessage, request } from "node:http";
import { type TLSSocket, connect } from "node:tls";
import { createHash, randomBytes } from "node:crypto";
import { open, rename, rm } from "node:fs/promises";
import { isIP } from "node:net";
import { ARCHIVE_PIECE, type FilePinForm, type FilePinMade, type Hex, type Module, filePiece, filePinMessage, filePinSigned, fileRoot } from "@salarium/client";
import { ed25519 } from "@noble/curves/ed25519";
import { fromHex, toHex } from "./bytes.js";
import {
  FILE_PIECE_BYTES, FILE_TAG_BYTES, type FileRef, type SealedFile, fileRefEndpoint, fileRefProblem, openFile, openPiece, piecesOf,
  relayOfEndpoint, sealFile, sealUnder, sealedBytesOf,
} from "./file.js";
import { MAX_ANSWER_BYTES } from "./node.js";
import { pipe } from "./pipe.js";
import { type FileSlot, type RelayClient, type RelayEndpoint, relayId, showsPin } from "./relay.js";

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

export interface SendOptions {
  /** Events worth logging (never an id or a key). */
  log?: (level: "info" | "warn", event: string, meta?: Record<string, unknown>) => void;
  /** Waits between tries; tests pass one that does not wait. */
  pause?: (ms: number) => Promise<void>;
}

export interface UploadOptions extends SendOptions {
  /** The file's name for the reader: at most 255 bytes, no control characters, no `/` or `\`. */
  name: string;
  /** Its media type, e.g. `text/csv`. */
  mime: string;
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
 * given up: nothing of it outlives its request. **Where another relay carries it** (`endpoint.through`, pipe.ts) the
 * handshake is this computer's with `endpoint` all the same, under the same pin: the relay between passes bytes it
 * cannot read, and a pipe that does not open is the connection's failure (`PipeRefused`). The pipe is the stream
 * under the connection: what fails it fails the connection, and it is let go with the connection — its place at the
 * relay between given back whichever goes first.
 */
function dialed(endpoint: RelayEndpoint, host: string, port: number, pin: string | null, dial: Dial): Promise<TLSSocket> {
  return new Promise((resolve, reject) => {
    const carried = endpoint.through ? pipe(endpoint.through, endpoint) : null;
    const tls = connect({
      ...(carried === null ? { host: endpoint.address ?? host, port } : { socket: carried }),
      servername: isIP(host) ? undefined : host, rejectUnauthorized: pin === null, ALPNProtocols: ["http/1.1"],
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
      if (pin !== null && !showsPin(tls, pin)) {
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
  /** How many connections it holds at once. */
  most: number;
  under: number;
  waiting: Set<() => void>;
}

/**
 * The connections kept to each relay, by what a connection is of: the endpoint's host and port, the address it is
 * dialed at and the certificate it is pinned to — a connection checked under one pin never carries a request meant
 * for another —, and the relay that carries it there, where one does, with the node's key its pipe is asked for by: the
 * relay between leads where that key's record says, so a pipe opened under one key answers for no other — a key out
 * of date is refused by the relay between even while a pipe under the right one stands. In the order they were last
 * used.
 */
const keptRelays = new Map<string, Carrier>();

/**
 * Where requests to `endpoint` are carried: connections made as a request needs one (`dialed`), at most `AT_ONCE` to
 * a relay, each kept `KEPT_IDLE_MS` for the next request once its answer was read. **A request no longer begins a
 * connection of its own**: a relay bounds the connections an address begins (09-relay §13.4: thirty-two in ten
 * seconds, shared by everything behind that address — a developer's phone on the same network among it), and a
 * command that reads the chain asks many times in a row; one TLS handshake a request, it met that bound, and a
 * connection past it is closed before its handshake (found by the rehearsal against real members, 2026-12-03). A
 * kept connection asks nothing of the process: it is let go when the process has nothing else to do. **A relay asked
 * through another's pipe is asked on one connection**: a pipe is one of the two places a network has at a relay
 * (09-relay §13.4), and an old start's witnesses need as many.
 */
function carrier(endpoint: RelayEndpoint, secure: boolean, host: string, port: number): Carrier {
  const pin = secure ? endpoint.cert_sha256?.toLowerCase() ?? null : null;
  const through = endpoint.through ?? null;
  const key = `${secure ? "tls" : "plain"} ${host} ${port} ${endpoint.address ?? ""} ${pin ?? ""}${through === null ? "" : ` through ${relayId(through)} ${through.address ?? ""} as ${endpoint.key ?? ""}`}`;
  const known = keptRelays.get(key);
  if (known !== undefined) {
    keptRelays.delete(key);
    keptRelays.set(key, known);
    return known;
  }
  const most = through === null ? AT_ONCE : 1;
  const agent = new Agent({ keepAlive: true, maxSockets: most, maxFreeSockets: most, timeout: KEPT_IDLE_MS, scheduling: "lifo" });
  if (secure) {
    agent.createConnection = (options, made) => {
      const dial = (options as { dial?: Dial }).dial ?? { withinMs: REQUEST_TIMEOUT_MS, signal: undefined };
      dialed(endpoint, host, port, pin, dial).then((socket) => made?.(null, socket), (e: Error) => made?.(e, undefined as never));
      return undefined;
    };
  }
  const made: Carrier = { agent, most, under: 0, waiting: new Set() };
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

/** A request's place among those a relay carries at once (`Carrier.most`): now, or once one of those under way is
 *  done; given up with the request. */
function place(carried: Carrier, signal: AbortSignal | undefined): Promise<void> {
  if (carried.under < carried.most) {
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
 * One HTTP request to a relay's client port (the host and port of its WebSocket endpoint), `path` standing under the
 * endpoint's own: an endpoint's URL is a base (Saltix 41-transport §18.13), `/` at a relay's own port and a path only
 * its record says at its second entry. Over TLS that shows exactly the certificate `cert_sha256` pins (checked before a
 * byte of a request is sent on a connection), or one a CA vouches for without a pin; plain HTTP only for a developer's
 * `ws://` relay on loopback. An endpoint whose name was found at a checked address (`address`) is dialed there, its
 * name the TLS server name. The connection is the relay's kept one where there is one (`carrier`). `timeoutMs` bounds
 * the connection and every silence of the answer on the socket in use (a minute by default; a probe of many relays at
 * once gives a few seconds); `signal` gives the request up whenever it fires, its socket destroyed; `maxBytes` is the
 * most of an answer that is read (`MAX_ANSWER_BYTES` unless told: what an answer's kind may hold is its asker's to
 * say).
 *
 * **A request written to a kept connection that its relay had closed meanwhile is made again**, on another: every
 * request the SDK makes of a relay may be made twice — a read, a blob named by its hash, a piece by its offset, a
 * transaction by its envelope.
 */
export async function relayRequest(endpoint: RelayEndpoint, method: string, path: string, headers: Record<string, string> = {}, body?: Uint8Array,
  options: { timeoutMs?: number; signal?: AbortSignal; maxBytes?: number } = {}): Promise<Answer> {
  const maxBytes = options.maxBytes ?? MAX_ANSWER_BYTES;
  return exchange(endpoint, method, path, headers, body, options, (res) => wholeAnswer(res, maxBytes));
}

/** An answer read whole: at most `maxBytes` of its body, past which it is no answer. */
function wholeAnswer(res: IncomingMessage, maxBytes: number): Promise<Answer> {
  return new Promise<Answer>((resolve, reject) => {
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
    res.on("end", () => resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks), headers: headersOf(res) }));
    res.on("error", reject);
  });
}

/** An answer's headers, their names in lower case; one that came more than once, its first. */
const headersOf = (res: IncomingMessage): Record<string, string> =>
  Object.fromEntries(Object.entries(res.headers).flatMap(([name, value]) =>
    value === undefined ? [] : [[name, Array.isArray(value) ? value[0] ?? "" : value] as const]));

/**
 * One request to a relay's client port, as `relayRequest` says, its answer handed to `take` as it comes — read whole
 * within a bound (`relayRequest`), or a piece at a time (`downloadFileTo`) — and settled once `take` is: the one path every
 * request to a relay goes by, over its kept, pinned connection.
 */
async function exchange<T>(endpoint: RelayEndpoint, method: string, path: string, headers: Record<string, string>, body: Uint8Array | undefined,
  options: { timeoutMs?: number; signal?: AbortSignal }, take: (res: IncomingMessage) => Promise<T>): Promise<T> {
  const timeoutMs = options.timeoutMs ?? REQUEST_TIMEOUT_MS;
  const signal = options.signal;
  if (signal?.aborted) throw abortReason(signal);
  const url = new URL(endpoint.url);
  const secure = url.protocol === "wss:";
  if (!secure && url.protocol !== "ws:") throw new Error("a relay endpoint is wss:// (or ws:// on loopback)");
  if (endpoint.through && !(secure && endpoint.cert_sha256 && /^[0-9a-f]{64}$/.test(endpoint.key ?? ""))) {
    throw new TypeError("a relay is asked through another under its pin and by its node's key");
  }
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const port = Number(url.port) || (secure ? 443 : 80);
  const under = `${url.pathname.replace(/\/+$/, "")}${path}`;
  const carried = carrier(endpoint, secure, host, port);
  const dial: Dial = { withinMs: timeoutMs, signal };
  const once = (): Promise<T> => new Promise<T>((resolve, reject) => {
    const req = request({
      agent: carried.agent, host, port, method, path: under,
      headers: { ...headers, ...(body ? { "content-length": String(body.length) } : {}) },
      // A connection made for this request is given the request's own time, and given up with it (`dialed`).
      ...({ dial }),
    }, (res) => {
      take(res).then((value) => settle(() => resolve(value)), (e: unknown) => settle(() => reject(e)));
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
async function send(slot: FileSlot, ciphertext: Uint8Array, options: SendOptions): Promise<"done" | "gone"> {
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
  const reference = referenceOf(sealed, options);
  return reference(await uploaded(relay, sealed.ciphertext, options));
}

/** `bytes` uploaded as they are next to the relay `relay` is registered at: where they stand. */
async function uploaded(relay: RelayClient, bytes: Uint8Array, options: SendOptions): Promise<FileSlot> {
  for (let attempt = 0; ; attempt++) {
    const slot = await relay.reserveFile(bytes.length);
    const outcome = await send(slot, bytes, options);
    if (outcome === "done") {
      options.log?.("info", "file_uploaded", { bytes: bytes.length, restarted: attempt > 0 });
      return slot;
    }
    if (attempt > 0) throw new Error("the relay dropped the upload again");
    options.log?.("warn", "file_restart", { reason: "gone" });
  }
}

/** The reference of `sealed`, told to its reader by `options`, wherever it is uploaded: refused before a byte is sent
 *  where no reference can name it. */
function referenceOf(sealed: SealedFile, options: UploadOptions): (slot: FileSlot) => FileRef {
  const named = (id: string, endpoint: RelayEndpoint | null): FileRef => ({
    relay: endpoint ? relayOfEndpoint(endpoint) : null, id, key: sealed.key, iv: sealed.iv, hash: sealed.hash, size: sealed.size,
    name: options.name, mime: options.mime,
  });
  const problem = fileRefProblem(named("A".repeat(22), null));
  if (problem) throw new TypeError(`file: ${problem}`);
  return (slot) => named(slot.id, slot.endpoint);
}

/** Who keeps a file past its relay's days: the account whose key `secret` is (it signs here and never leaves), at
 *  `address` — its network's text of it, the reference's `owner` —, counting its days past the chain's day that the
 *  chain's client — `module`, which makes the pin and counts what it names, asked and never doubted here — reads of
 *  `clock` (the state's clock record as a read gave it). */
export interface KeepAs {
  module: Module;
  secret: Uint8Array;
  address: string;
  clock: Hex;
  now?: () => number;
}

/** What a kept file's pin names — for a pin made again to renew or drop it (`pinAgain`) —, and the day it counts to. */
export interface KeptPin {
  blob: Hex;
  size: number;
  dataRoot: Hex;
  until: number;
}

/** A file kept: its reference, and its pin. */
export interface KeptFile {
  ref: FileRef;
  pin: KeptPin;
}

/** Bytes kept as they are: their id at the network's relays, the relay that took them, and their pin. */
export interface KeptBytes {
  id: string;
  endpoint: RelayEndpoint;
  pin: KeptPin;
}

/**
 * `bytes` uploaded **as they are** next to the relay `relay` is registered at, and kept by their uploader's own account
 * for `days` past the chain's day, as `uploadKeptFile` keeps a file: for what is public, or sealed already by whoever
 * calls this — up to the relay's own bound (2 GiB), where a chat's file ends at 50 MiB. Whoever knows the id and the
 * account reads them at any relay (`GET /_file/<id>?account=<address>`), whole or from any byte on.
 */
export async function uploadKeptBytes(
  relay: RelayClient, bytes: Uint8Array, keep: KeepAs, days: number, options: SendOptions = {},
): Promise<KeptBytes> {
  const dataRoot = dataRootOf(keep.module, bytes);
  const slot = await uploaded(relay, bytes, options);
  const signed = pinOf(keep, { id: slot.id, size: bytes.length, dataRoot }, days);
  const kept = await relay.keepFile(slot.id, signed.pin);
  return { id: slot.id, endpoint: slot.endpoint, pin: { blob: signed.blob, size: bytes.length, dataRoot, until: kept.until } };
}

/**
 * `plaintext` sealed, uploaded as `uploadFile` does, and **kept by its uploader's own account** for `days` past the
 * chain's day (Saltix 26-archive §5, §18; 48-agents §23.1): its data root counted by the chain's client a piece at a
 * time, the pin made by the client and signed here by the account's key, handed to the relay (`file_keep`) and its
 * keeping heard (`file_kept`); the reference names the account as its `owner`, by which any relay serves it from the
 * network's archive once its own days are over. Rejects with `KeepRefused` by the relay's word — the file stays its
 * 30 days.
 */
export async function uploadKeptFile(
  relay: RelayClient, plaintext: Uint8Array, options: UploadOptions, keep: KeepAs, days: number,
): Promise<KeptFile> {
  const sealed = await sealFile(plaintext);
  const reference = referenceOf(sealed, options);
  const kept = await uploadKeptBytes(relay, sealed.ciphertext, keep, days, options);
  return { ref: { ...reference(kept), owner: keep.address }, pin: kept.pin };
}

/**
 * The file `file` — one `uploadKeptFile` kept — pinned anew by its account for `days` past the chain's day (0 drops
 * it): what renews a pin before it ends and lets one go, put where the account's light data lives (`pin_put`) — the
 * relay that took the upload keeps the file 30 days, the full nodes keep it by its pin. Stored, or `KeepRefused`.
 */
export async function pinAgain(
  relay: RelayClient, keep: KeepAs, file: { id: string; size: number; dataRoot: Hex }, days: number,
): Promise<{ blob: Hex; until: number }> {
  const signed = pinOf(keep, file, days);
  await relay.putPin(signed.pin, signed.blob);
  return { blob: signed.blob, until: signed.until };
}

/**
 * What a kept file's pin names, of its reference and its plaintext (Saltix 48-agents §23.3): the sealed bytes made again
 * under the reference's own key and nonce, their size, and their data root as the chain's client counts it — so that an
 * account that brings its files back renews and lets go the pins it made before (`pinAgain`), with nothing sent again.
 * A file sealed whole alone; a plaintext that is not the one the reference names is refused.
 */
export async function keptFileOf(ref: FileRef, plaintext: Uint8Array, module: Module): Promise<{ id: string; size: number; dataRoot: Hex }> {
  if (ref.piece !== undefined) throw new Error("a file sealed a piece at a time is kept by no pin made here");
  const sealed = await sealUnder(plaintext, fromHex(ref.key, 32), fromHex(ref.iv, 12));
  if (sealed.hash !== ref.hash.toLowerCase()) throw new Error("the plaintext is not the file its reference names");
  return { id: ref.id, size: sealed.ciphertext.length, dataRoot: dataRootOf(module, sealed.ciphertext) };
}

/** A kept file's data root — of the bytes as the relay holds them — as the chain's client counts it: a root of each piece of `ARCHIVE_PIECE`, then theirs. */
function dataRootOf(module: Module, bytes: Uint8Array): Hex {
  const pieces: Hex[] = [];
  for (let at = 0; at < bytes.length; at += ARCHIVE_PIECE) pieces.push(filePiece(module, `0x${toHex(bytes.subarray(at, at + ARCHIVE_PIECE))}`));
  return fileRoot(module, bytes.length, pieces);
}

/** The pin of `file` for `days`, made by the chain's client and signed here by the account's key. */
function pinOf(keep: KeepAs, file: { id: string; size: number; dataRoot: Hex }, days: number): FilePinMade {
  const now = (keep.now ?? Date.now)();
  const form: FilePinForm = {
    key: `0x${toHex(ed25519.getPublicKey(keep.secret))}`,
    id: file.id,
    size: file.size,
    data_root: file.dataRoot,
    version: now,
    days,
    clock: keep.clock,
    now,
  };
  const asked = filePinMessage(keep.module, form);
  const signature: Hex = `0x${toHex(ed25519.sign(fromHex(asked.message.slice(2)), keep.secret))}`;
  return filePinSigned(keep.module, form, signature);
}

/** Where a file is asked of a relay: by its id, and by its uploader where the reference names one — any relay serves a
 *  kept file it does not hold, from the network's archive, to a reader that names whose pin keeps it (09-relay §13.4). */
function filePath(ref: FileRef): string {
  return ref.owner === undefined ? `/_file/${ref.id}` : `/_file/${ref.id}?account=${encodeURIComponent(ref.owner)}`;
}

/** The relay that keeps the file `ref` names: the one it names, or `own`, the reader's own relay, where it names none. */
function keeperOf(ref: FileRef, own: RelayEndpoint | null): RelayEndpoint {
  const named = fileRefEndpoint(ref);
  const endpoint = named ?? own;
  if (!endpoint) throw new Error("the reference names no relay, and no own relay was given");
  return endpoint;
}

/**
 * The plaintext of the file `ref` names, sealed whole (at most 50 MiB), fetched from its relay (or `own`, the reader's
 * own relay, when it names none) and checked against its hash: what a wallet does before it shows a file. Its answer is
 * read up to the ciphertext the reference names, never an answer's bound of another kind (`MAX_ANSWER_BYTES`, which
 * refused every file past 4 MiB). A file sealed a piece at a time goes to a file, a piece at a time: `downloadFileTo`.
 */
export async function downloadFile(ref: FileRef, own: RelayEndpoint | null): Promise<Uint8Array> {
  if (ref.piece !== undefined) throw new Error("a file sealed a piece at a time is taken to a file (downloadFileTo), never whole");
  const answer = await relayRequest(keeperOf(ref, own), "GET", filePath(ref), {}, undefined, { maxBytes: sealedBytesOf(ref) });
  if (answer.status === 404) throw new FileGone();
  if (answer.status !== 200) throw new Error(`the relay answered ${answer.status}`);
  return openFile(new Uint8Array(answer.body), ref);
}

/** Why a file taken was not the file its reference names: never tried again, since its relay would give the same. */
export class NotTheFile extends Error {}

/** The file's relay keeps it no more (`404`): its sender sends it again, or it is had no more. */
export class FileGone extends Error {
  constructor() {
    super("the file is gone");
  }
}

export interface DownloadOptions {
  /** Gives the taking up: the file half taken is removed, nothing is left at the path. */
  signal?: AbortSignal;
  /** The plaintext's bytes written so far, of its size: as each piece is open and on the disk. */
  onProgress?: (done: number, size: number) => void;
  /** Events worth logging (never an id or a key). */
  log?: UploadOptions["log"];
  /** Waits between tries; tests pass one that does not wait. */
  pause?: (ms: number) => Promise<void>;
  /** The file's mode once taken (0600 unless told: what reads it may be a group's). */
  mode?: number;
}

/** A `Content-Range`'s parts — `bytes <from>-<to>/<length>`, or a `416`'s, whose range is a star and its length the
 *  file's —, or null. */
function rangeOf(header: string | string[] | undefined): { from: number | null; to: number | null; length: number } | null {
  const text = Array.isArray(header) ? header[0] ?? "" : header ?? "";
  const m = /^bytes (?:(\d+)-(\d+)|\*)\/(\d+)$/.exec(text);
  return m === null ? null : { from: m[1] === undefined ? null : Number(m[1]), to: m[2] === undefined ? null : Number(m[2]), length: Number(m[3]) };
}

/** The length of the file a relay's answer says it keeps: a `200`'s body, a `206`'s or a `416`'s range; null where it
 *  says none. */
function lengthSaid(res: IncomingMessage): number | null {
  const status = res.statusCode ?? 0;
  if (status === 200) {
    const n = Number(res.headers["content-length"]);
    return Number.isSafeInteger(n) ? n : null;
  }
  return status === 206 || status === 416 ? rangeOf(res.headers["content-range"])?.length ?? null : null;
}

/**
 * The file `ref` names, fetched from its relay (or `own`) into `path` and checked as it comes (09-relay §10.5.2) — never
 * held whole: a file sealed a piece at a time is taken a piece at a time, each piece opened by itself before a byte of it
 * is written, the plaintext's hash counted as the pieces open and held to the reference's at the end; one sealed whole
 * (at most 50 MiB) is opened whole. It is written beside `path` and renamed over it only once whole and the file its
 * reference names, so nothing at `path` is ever a file half taken. A stream cut short goes on from where it stood
 * (`Range: bytes=<n>-`), tried again `MAX_TRIES` times in a row that bring nothing; a relay that gives what is not the
 * file — longer, shorter, a piece that does not open, another place than asked — is not asked again (`NotTheFile`);
 * nor for what the disk refused, which is thrown as it came (its `code`: `ENOSPC` where there is no room for it).
 */
export async function downloadFileTo(ref: FileRef, own: RelayEndpoint | null, path: string, options: DownloadOptions = {}): Promise<void> {
  const problem = fileRefProblem(ref);
  if (problem) throw new TypeError(`file: ${problem}`);
  const signal = options.signal;
  const pause = options.pause ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const keeper = keeperOf(ref, own);
  const part = `${path}.${randomBytes(6).toString("hex")}.part`;
  const out = await open(part, "wx", options.mode ?? 0o600);
  let whole = false;
  try {
    if (ref.piece === undefined) {
      const plain = await downloadFile(ref, own);
      await out.write(plain, 0, plain.length, 0);
      options.onProgress?.(plain.length, ref.size);
    } else {
      const key = fromHex(ref.key, 32);
      const iv = fromHex(ref.iv, 12);
      const pieces = piecesOf(ref.size);
      const total = sealedBytesOf(ref);
      const sealedOf = (n: number): number => (n === pieces - 1 ? ref.size - n * FILE_PIECE_BYTES : FILE_PIECE_BYTES) + FILE_TAG_BYTES;
      const hash = createHash("sha256");
      let got = 0;
      let next = 0;
      let held: Buffer[] = [];
      let heldBytes = 0;
      let written = 0;
      // What the disk refused: the file is not taken, and the relay is not asked again — a stream is gone on with only
      // where the network cut it.
      let disk: unknown = null;
      // A piece is opened once all its bytes are here, written, and only then counted in the file's hash.
      const feed = async (chunk: Buffer): Promise<void> => {
        let at = 0;
        while (at < chunk.length) {
          if (next >= pieces) throw new NotTheFile("the relay's file is longer than its reference names");
          const taken = chunk.subarray(at, at + sealedOf(next) - heldBytes);
          held.push(taken);
          heldBytes += taken.length;
          at += taken.length;
          got += taken.length;
          if (heldBytes < sealedOf(next)) continue;
          let plain: Uint8Array;
          try {
            plain = await openPiece(key, iv, next, next === pieces - 1, Buffer.concat(held, heldBytes));
          } catch (e) {
            throw new NotTheFile((e as Error).message);
          }
          try {
            await out.write(plain, 0, plain.length, written);
          } catch (e) {
            disk = e;
            throw e;
          }
          hash.update(plain);
          written += plain.length;
          next += 1;
          held = [];
          heldBytes = 0;
          options.onProgress?.(written, ref.size);
        }
      };
      let tries = 0;
      while (got < total) {
        const from = got;
        const said = await exchange(keeper, "GET", filePath(ref), from > 0 ? { range: `bytes=${from}-` } : {}, undefined, { signal },
          async (res): Promise<string> => {
            const status = res.statusCode ?? 0;
            if (status === 404) {
              res.resume();
              return "gone";
            }
            // A relay's file of another length than the reference names is no file, whatever part of it came first.
            const length = lengthSaid(res);
            if (length !== null && length !== total) {
              res.resume();
              throw new NotTheFile("the relay's file is not the length its reference names");
            }
            const range = rangeOf(res.headers["content-range"]);
            if (status !== (from > 0 ? 206 : 200) || (from > 0 && (range?.from !== from || range.to !== total - 1))) {
              res.resume();
              return `status ${status}`;
            }
            for await (const c of res) await feed(c as Buffer);
            return "taken";
          }).catch((e: unknown) => {
          if (e instanceof NotTheFile || e === disk || signal?.aborted) throw e;
          return `failed: ${e instanceof Error ? e.message : String(e)}`;
        });
        if (said === "gone") throw new FileGone();
        if (got >= total) break;
        if (got > from) tries = 0;
        else if (++tries > MAX_TRIES) throw new Error(`the relay did not give the file (${said})`);
        options.log?.("warn", "file_resume", { done_pct: Math.floor((100 * got) / total), tries });
        await pause(RETRY_MS * Math.max(1, tries));
      }
      if (next !== pieces) throw new NotTheFile("the relay's file is shorter than its reference names");
      if (hash.digest("hex") !== ref.hash) throw new NotTheFile("the file's hash is not the one its reference names");
    }
    await out.sync();
    await out.close();
    await rename(part, path);
    whole = true;
    options.log?.("info", "file_taken", { bytes: ref.size, pieced: ref.piece !== undefined });
  } finally {
    if (!whole) {
      await out.close().catch(() => undefined);
      await rm(part, { force: true });
    }
  }
}
