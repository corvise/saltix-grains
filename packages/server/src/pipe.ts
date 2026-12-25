// A pipe (Saltix 09-relay §13.4, *a pipe*; 41-transport §18.5, *a blocked client's witnesses*): this computer's own
// connection to a relay it cannot reach, carried by one it can. What the connection sends goes to `GET /_pipe` of the
// relay between as binary messages, and that relay dials the destination and passes the bytes on. The TLS inside is
// this computer's with the destination, under the destination's pinned certificate (upload.ts, `dialed`): the relay
// between reads nothing and answers for nothing, and what comes back is the destination's own word. So a relay a
// release pins is still a witness of an old start behind a network that blocks it, which no found relay may be.
//
// - The destination is named by its node's key and its endpoint as its record publishes it: a relay carries nothing
//   anywhere else. A key or an endpoint out of date is refused there (`unknown_relay`, `not_listed`) and costs this
//   way alone, since the destination is held to its certificate at its own end.
// - A pipe is one of a few free places, two a network lent for five minutes: a place is given back as soon as its
//   connection is let go (upload.ts keeps an idle one `KEPT_IDLE_MS`, within the ten seconds a client may).
import { Duplex } from "node:stream";
import type { TLSSocket } from "node:tls";
import WebSocket from "ws";
import { type RelayEndpoint, dialedAt, showsPin } from "./relay.js";

/** The route a relay takes pipes at. */
export const PIPE_PATH = "/_pipe";

/** How long a pipe has to open, the relay between dialed and dialing: one that says nothing by then is `silent`. */
export const PIPE_OPEN_MS = 10_000;

/** A pipe's longest message, and the pieces a connection's bytes go in, well within it. */
const MESSAGE_MAX = 64 * 1024;
const PIECE = 16 * 1024;

const CLOSE = JSON.stringify({ type: "transport_close" });

/** A relay's word for a refusal, as a log takes it. */
const REASON = /^[a-z_]{1,32}$/;

/**
 * No pipe opened: `reason` is the relay's own word (`unknown_relay`, `not_listed`, `payment_required`, `unreachable`,
 * … — 09-relay §13.4), `refused` where it gave none a log takes, or what this end saw: `silent` (no word within the
 * pipe's time), `unanswered` (the relay between ended, or was not reached), `untrusted` (it showed another certificate
 * than its pin).
 */
export class PipeRefused extends Error {
  constructor(readonly reason: string) {
    super(`no pipe: ${reason}`);
    this.name = "PipeRefused";
  }
}

/**
 * A connection to the relay `to`, carried by the relay `through`: a stream whose bytes are the connection's own, to
 * be wrapped in the TLS that holds `to` to its pin. What is written before the pipe opens waits for it; a pipe that
 * does not open within `openMs` ends the stream with `PipeRefused`. The destination's end is the stream's end, and
 * destroying the stream gives the pipe's place back.
 */
export function pipe(through: RelayEndpoint, to: RelayEndpoint, openMs: number = PIPE_OPEN_MS): Duplex {
  const pinned = through.cert_sha256?.toLowerCase() ?? null;
  const at = new URL(through.url);
  at.pathname = `${at.pathname.replace(/\/+$/, "")}${PIPE_PATH}`;
  const ws = new WebSocket(at, { rejectUnauthorized: pinned === null, handshakeTimeout: openMs, maxPayload: MESSAGE_MAX, ...dialedAt(through.address) });
  /** `asking` until the relay's word, `open` while bytes go each way, `over` once the far end's are all read or
   *  the stream is let go. */
  let state: "asking" | "open" | "over" = "asking";
  /** The connection's first bytes, which wait for the pipe to open. */
  let waiting: (() => void) | null = null;
  let left = false;
  /** The pipe's end said to the relay between, once — by a stream that ended, by one let go, or by both: what the
   *  relay still sends is read until it says the pipe is over. */
  const leave = (): void => {
    if (left || state !== "open" || ws.readyState !== WebSocket.OPEN) return;
    left = true;
    ws.send(CLOSE);
  };
  const carried = new Duplex({
    write(chunk: Buffer, _encoding, done) {
      const send = (): void => {
        // Bytes for a pipe that ended go nowhere, as a connection's do once its far end left: the stream's own end
        // says so to whoever reads.
        if (state !== "open" || ws.readyState !== WebSocket.OPEN) return done();
        for (let from = 0; from < chunk.length; from += PIECE) {
          ws.send(chunk.subarray(from, from + PIECE), { binary: true }, from + PIECE < chunk.length ? undefined : () => done());
        }
      };
      if (chunk.length === 0) done();
      else if (state === "asking") waiting = send;
      else send();
    },
    final(done) {
      // A pipe has no half that stays open: a stream that ended says so, and the relay ends the pipe once the
      // destination has what was sent.
      leave();
      done();
    },
    read() {
      ws.resume();
    },
    destroy(error, done) {
      clearTimeout(timer);
      // The place is given back at once: said where the pipe stands, and the connection that asked for it let go.
      leave();
      state = "over";
      waiting = null;
      if (ws.readyState === WebSocket.OPEN) ws.close(1000);
      else ws.terminate();
      done(error);
    },
  });
  const refused = (reason: string): void => void carried.destroy(new PipeRefused(reason));
  /** Nothing more comes: what came is the connection's to read to its end. */
  const over = (): void => {
    if (state === "asking") refused("unanswered");
    else if (state === "open") {
      state = "over";
      carried.push(null);
    }
  };
  const timer = setTimeout(() => refused("silent"), openMs);
  ws.on("upgrade", (response) => {
    if (pinned !== null && !showsPin(response.socket as TLSSocket, pinned)) refused("untrusted");
  });
  ws.on("open", () => ws.send(JSON.stringify({ type: "transport_open", relay: to.key, endpoint: to.url, service: "relay" })));
  ws.on("message", (data, binary) => {
    if (binary) {
      if (state === "open" && !carried.push(data as Buffer)) ws.pause();
      return;
    }
    let said: { type?: unknown; reason?: unknown } = {};
    try {
      const read: unknown = JSON.parse(data.toString());
      if (typeof read === "object" && read !== null) said = read;
    } catch {
      return;
    }
    if (said.type === "transport_opened") {
      if (state !== "asking") return;
      clearTimeout(timer);
      state = "open";
      const first = waiting;
      waiting = null;
      first?.();
    } else if (said.type === "transport_refused") {
      refused(typeof said.reason === "string" && REASON.test(said.reason) ? said.reason : "refused");
    } else if (said.type === "transport_closed") {
      over();
    }
  });
  ws.on("close", over);
  ws.on("error", over);
  return carried;
}
