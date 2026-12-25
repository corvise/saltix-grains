import { EventEmitter } from "node:events";
import { createHash, randomBytes } from "node:crypto";
import type { IncomingMessage } from "node:http";
import { type LookupFunction, isIP } from "node:net";
import type { TLSSocket } from "node:tls";
import WebSocket from "ws";
import { ed25519 } from "@noble/curves/ed25519";
import { ACCOUNT_PROFILE_RENEW_MS, type AccountName, accountProfileIssuedAt, sameAccountName, signAccountProfile } from "./account-profile.js";
import { type NetworkName, accountId, encodeAddress } from "./address.js";
import { toHex } from "./bytes.js";
import type { LogRules } from "./keylog.js";
import { logRulesOf, managedMessagingKey } from "./managed.js";
import { rpc } from "./node.js";
import { type People, messagingKeyFor } from "./person-keys.js";
import {
  FUTURE_SKEW_MS,
  type KeyBinding, encodeAddressRecord, fromBase64Url, messagingKeyOf, signAddressRecord, signKeyBinding, signMailboxAck, toBase64Url,
} from "./records.js";
import { messagingPublic, openFrame, sealFrame, serverMessagingSecret } from "./seal.js";
import { type SignedGrainStats, encodeSignedGrainStats } from "./stats.js";
import { TICKETS, TicketRefused, readTicket } from "./tickets.js";

/** A relay's client endpoint: `cert_sha256` pins a self-signed certificate (null: a public CA's certificate, which the
 *  CAs Node trusts verify). */
export interface RelayEndpoint {
  url: string;
  cert_sha256: string | null;
  /** The relay's node key, hex, when its ticket named it: what logs and errors name the relay by. */
  key?: string | null;
  /** The address a name was found at and checked public (a ticket handed out): where a connection goes, the name its
   *  TLS server name, so that the name is never found again elsewhere. */
  address?: string | null;
  /** The relay that carries this computer's own connection to this one (pipe.ts): set where this one is out of the
   *  computer's reach, and only for a request — what is asked is still this relay's word, under `cert_sha256`, and
   *  the relay between is named `key` to carry it by. Never part of what tells relays apart. */
  through?: RelayEndpoint | null;
}

/** An endpoint's identity, by which relays are told apart: its URL and its pin. One URL under two pins is two relays to
 *  try — the one whose certificate it shows answers — and neither pin replaces the other. */
export const relayId = (e: RelayEndpoint): string => `${e.url}#${e.cert_sha256?.toLowerCase() ?? "ca"}`;

/**
 * How logs and errors name a relay, never by its address (Saltix 41-transport §18): `key:` and its node key's first 8 hex
 * digits when a ticket named it, else `cert:` and its certificate pin's, else `ca` for one a public CA vouches for, or
 * `local` for a developer's plain relay on loopback.
 */
export function relayName(e: RelayEndpoint): string {
  if (e.key) return `key:${e.key.slice(0, 8).toLowerCase()}`;
  if (e.cert_sha256) return `cert:${e.cert_sha256.slice(0, 8).toLowerCase()}`;
  return e.url.startsWith("ws://") ? "local" : "ca";
}

const seconds = (ms: number) => (ms % 1000 === 0 ? `${ms / 1000} s` : `${ms} ms`);

/** `text` with every URL, IP address (and its port) taken out: what an error from the network says, told without a
 *  relay's address. */
export function withoutAddresses(text: string): string {
  return text
    .replace(/\b[a-z][a-z0-9+.-]*:\/\/[^\s'"<>]+/gi, "<relay>")
    .replace(/\[[0-9a-f:.]+\](:\d+)?/gi, "<relay>")
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}(:\d+)?\b/g, "<relay>")
    .replace(/(?<![\w:])(?=[0-9a-f:]*::|(?:[0-9a-f]{1,4}:){4})[0-9a-f]{0,4}(?::[0-9a-f]{0,4}){2,7}(?::\d+)?(?![\w:])/gi, "<relay>");
}

/** Whether a request failed because the relay showed another certificate than the one its record names: the cause as
 *  code reads it, where `relayFailure` gives its words. */
function pinMismatch(e: unknown): boolean {
  return /certificate does not match/.test(e instanceof Error ? e.message : String(e));
}

/** Why a request to a relay failed, in a person's words and never with its address: the system's codes in words, what
 *  else it says with addresses taken out. */
export function relayFailure(e: unknown, timeoutMs: number): string {
  const message = e instanceof Error ? e.message : String(e);
  const code = (e as { code?: unknown } | null)?.code;
  if (pinMismatch(e)) return "showed another certificate than its pin (not this relay, or it was replaced)";
  if (code === "ECONNREFUSED") return "refused the connection";
  if (code === "ECONNRESET" || code === "EPIPE") return "closed the connection";
  if (code === "EHOSTUNREACH" || code === "ENETUNREACH") return "unreachable from here";
  if (code === "ENOTFOUND" || code === "EAI_AGAIN") return "its name does not resolve";
  if (code === "ETIMEDOUT" || /in time|timed? ?out/i.test(message)) return `no answer within ${seconds(timeoutMs)}`;
  if (code === "ERR_TLS_CERT_ALTNAME_INVALID") return "its certificate is for another name";
  if (typeof code === "string" && /^(CERT_|UNABLE_TO_|SELF_SIGNED|DEPTH_ZERO)/.test(code)) {
    return "its certificate is not one a public CA vouches for (a relay's own is pinned: wss://host:port/#<its SHA-256>)";
  }
  return withoutAddresses(message);
}

export interface RelayOptions {
  /** Your node's wallet interface (plain HTTP: your own node or a tunnel): relays come from its `relay_tickets` — its
   *  choice of the network's relays and its own, each ticket checked here (Saltix 41-transport §18.3). */
  node?: string;
  /** Or the endpoints to use, tried in random order. */
  endpoints?: RelayEndpoint[];
  /** Endpoints tried first in each round, in this order, before the others — a server beside its own node prefers the
   *  computer's relay (Saltix 48-agents §4) and goes to the network's when that one does not take it. A function is
   *  asked before each round: a host whose order follows the relays that answer — an app's server of the chain, by
   *  its reach (`Reached.round`) — says it anew each time. */
  preferred?: RelayEndpoint[] | (() => RelayEndpoint[]);
  /** More endpoints, asked before each round of relays (`ChatServer` asks a wallet of relays' gateways for its relays
   *  as they are then). */
  discover?: () => Promise<RelayEndpoint[]>;
  /** The Ed25519 secret of the address you write from — your grain's server key. It never leaves the process. */
  secret: Uint8Array;
  network: NetworkName;
  /** The X25519 secret users seal frames to you with; by default `serverMessagingSecret(secret)`. */
  messagingSecret?: Uint8Array;
  /**
   * The app this address is a server of, by its name on the network (Saltix 09-relay §13.4, *An app's chat*): once
   * registered the client asks its relay to speak as the app's server (`app_serve`), and is ready only when the relay
   * says it does — by its own read of the app's server keys, the app's document of them. A server's frames then pass
   * whatever its own address's messenger activation, and what its users wrote while it was away is handed to it.
   * Without it the address is a person's to the relays: what it sends is held to its activation.
   */
  app?: string;
  /** Events worth logging (no keys, no payloads). */
  log?: (level: "info" | "warn", event: string, meta?: Record<string, unknown>) => void;
  /** How long `send` waits for a connection, an alias to be held and a file's slot, ms: 15 s by default. */
  timeoutMs?: number;
  /** How long a file's keeping is waited for (`keepFile`): a minute unless told. */
  keepTimeoutMs?: number;
  /**
   * When a kept frame leaves the mailbox: `"on_receipt"` (the default) acknowledges it as it arrives; `"by_handler"`
   * leaves it there until the `frame` event's `ack()`, so a frame your server took but had not finished with comes
   * again after a restart (`ChatServer` does this, and answers each request once).
   */
  ackKept?: "on_receipt" | "by_handler";
  /**
   * What a managed account's key event log is checked under (its network's genesis hash and first account policy,
   * Saltix 13-accounts §7): the client takes such an account's messaging key — a new wallet's is one — from its record
   * checked against its log (09-relay §1.4). By default `node`'s `node_status` gives them, once; with neither, a managed
   * account's key is not taken, and nothing is sealed to it or opened from it.
   */
  accounts?: LogRules;
  /**
   * On the Salarium chain: who signs for the people this address writes to (`peopleOf` a reached chain). Every key is
   * then taken by `messagingKeyFor` — a key's account's, a person's held to the chain's own reading of who signs for
   * it, and an account's whose key a signing device holds —, and no key event log is asked for, since this chain's
   * relays keep none. An app's server that writes to its users alone needs none: a user's key in an app is a key's
   * account.
   */
  people?: People;
}

/** What a relay's node made of the numbers `reportStats` sent (Saltix 09-relay §3): taken, or why not. */
export type StatsOutcome = { taken: true; slug: string; at: number } | { taken: false; reason: string };

/** This address's messenger activation as its relay tells it (44-messenger-activation §5); `price` in base units. */
export interface RelayActivation {
  activated: boolean;
  price: string | null;
}

/** A frame to your address, opened. `kept`: it was kept in your mailbox. */
export interface RelayFrame {
  from: string;
  /** Whom it is for: the client's own address, or one of its grain aliases (`alias`). */
  to: string;
  payload: Uint8Array;
  kept: boolean;
  /** The sender's id of the frame; null for a live one. */
  msgId: string | null;
  /** Take a kept frame off the mailbox with a signed proof (once; nothing for a live frame, or with `ackKept`
   *  `"on_receipt"`, which did it already). Without a connection it stays, and comes again on the next one. */
  ack(): void;
}

/** A user's key in an app that a connection speaks as too (Saltix 09-relay §3, §13.4: a grain alias with its app): the
 *  key's Ed25519 secret, its X25519 messaging secret, and the app by its name. Neither secret leaves the process. */
export interface GrainAlias {
  secret: Uint8Array;
  messagingSecret: Uint8Array;
  app: string;
}

/** How a grain alias stands at the registered connection: held, or refused with the relay's word. */
export interface AliasStanding {
  address: string;
  held: boolean;
  detail?: string;
}

/** A file reserved next to the relay a client is registered at (09-relay §10.5): where its pieces go. */
export interface FileSlot {
  /** 16 bytes, base64url without padding. */
  id: string;
  /** The relay's endpoint: uploads go to its host and port, over its pinned certificate. */
  endpoint: RelayEndpoint;
}

/** A relay refused `file_new`: `detail` is `too_large`, `too_many`, `quota`, `full`, `unavailable`, or
 *  `payment_required` (the paid lane, which servers do not use yet). */
export class FileRefused extends Error {
  constructor(public readonly detail: string) {
    super(`the relay refused the file: ${detail}`);
    this.name = "FileRefused";
  }
}

/** A file's pin the relay did not keep (`file_keep`, Saltix 26-archive §5): `detail` its word (`unavailable`,
 *  `bad_pin`, `quota`, `stale`, `rate_limited`, `bad_frame`…), and of a `bad_pin` the check it failed, `reason`. */
export class KeepRefused extends Error {
  constructor(
    public readonly detail: string,
    public readonly reason: string | null = null,
  ) {
    super(`the relay did not keep the file: ${detail}${reason === null ? "" : ` (${reason})`}`);
    this.name = "KeepRefused";
  }
}

/** How long a file's keeping is waited for: its pin goes to the account's replicas and the archive takes the file to
 *  its disk at the relay's next tick before `file_kept` comes. */
const KEEP_TIMEOUT_MS = 60_000;

/** What the relays take in a `message` payload: base64url of the sealed frame, at most 64 KiB (09-relay §3). */
const MAX_PAYLOAD_TEXT = 64 * 1024;
const KEY_TTL_MS = 10 * 60_000;
/** An address without a record may register any moment: ask again soon. */
const NO_KEY_TTL_MS = 30_000;
const KEY_TIMEOUT_MS = 10_000;
/** How long a wait for the connection, an alias or a slot takes by default (`timeoutMs`). */
const DEFAULT_TIMEOUT_MS = 15_000;
/** How long a relay's TLS and WebSocket handshake may take. */
const HANDSHAKE_MS = 10_000;
const PING_MS = 30_000;
/** A relay that could not read an app's server keys is asked again this often (it takes one ask a second, 09-relay
 *  §13.4), this many times; then the connection is given up for the next relay's. */
const SERVE_AGAIN_MS = 3_000;
const SERVE_TRIES = 10;
/** How long a relay's answer to `app_serve` is waited for: its node's round of the app's keepers is at most 30 s. */
const SERVE_ANSWER_MS = 40_000;
/** A frame refused while its relay reads the app's keys comes again this much later (09-relay §13.4: "in a second"),
 *  this many times at the most. */
const PENDING_AGAIN_MS = 1_000;
const PENDING_TRIES = 5;
/** A profile past the account's rate at a relay is put again this much later (09-relay §6: a new one a minute). */
const PROFILE_AGAIN_MS = 60_000;
/** The frames sent that a relay may yet name in a refusal, at the most, and for how long each is kept. */
const SENT_KEPT = 256;
const SENT_KEPT_MS = 60_000;
/** The kept frames of one connection remembered by their ids, at the most: a mailbox handed over twice — as the
 *  connection registered and as it began to serve — hands each frame on once. */
const SEEN_KEPT = 4_096;
/** The frames held for a listener that is yet to come, at the most, and their bytes: twice what a mailbox holds
 *  (09-relay §6: 500 frames and 1 MiB an address). */
const UNHEARD_KEPT = 1_024;
const UNHEARD_BYTES = 2 * 1024 * 1024;
const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** Whether the client dials `endpoint`: `wss://` (pinned by `cert_sha256`, or a CA's certificate), or plain `ws://` on loopback only. */
export function usableEndpoint(endpoint: RelayEndpoint): boolean {
  let url: URL;
  try {
    url = new URL(endpoint.url);
  } catch {
    return false;
  }
  if (endpoint.cert_sha256 != null && !/^[0-9a-fA-F]{64}$/.test(endpoint.cert_sha256)) return false;
  return url.protocol === "wss:" || (url.protocol === "ws:" && LOOPBACK.has(url.hostname));
}

/** Whether the connection `socket` shows the certificate `pinned` names (its SHA-256, lower-case hex): the one check
 *  a relay is held to its pin by, whatever is asked of it — a request, a client's connection, a pipe. */
export function showsPin(socket: TLSSocket, pinned: string): boolean {
  const raw = socket.getPeerCertificate?.()?.raw;
  return !!raw && createHash("sha256").update(raw).digest("hex") === pinned;
}

/** How a connection reaches a name found at a checked address: that address, whatever the name resolves to now. */
export function dialedAt(address: string | null | undefined): { lookup?: LookupFunction } {
  if (!address) return {};
  const family = isIP(address);
  const lookup = ((_host: string, options: { all?: boolean }, callback: (...args: unknown[]) => void) => {
    if (options?.all) callback(null, [{ address, family }]);
    else callback(null, address, family);
  }) as unknown as LookupFunction;
  return { lookup };
}

/**
 * A connection to the relay at `endpoint`: `frame` hears each frame it writes, and none before its certificate showed the
 * pin the endpoint names; `wrong` is told where it shows another, the connection ended. The socket's own events — its
 * errors, its end — are its caller's to hear.
 */
export function relaySocket(endpoint: RelayEndpoint, on: { frame(frame: Record<string, unknown>): void; wrong(error: Error): void }): WebSocket {
  const pinned = endpoint.cert_sha256?.toLowerCase() ?? null;
  const ws = new WebSocket(endpoint.url, {
    rejectUnauthorized: pinned === null, handshakeTimeout: HANDSHAKE_MS, maxPayload: 512 * 1024, ...dialedAt(endpoint.address),
  });
  let trusted = !endpoint.url.startsWith("wss:") || pinned === null;
  ws.on("upgrade", (response: IncomingMessage) => {
    if (pinned === null) return;
    trusted = showsPin(response.socket as TLSSocket, pinned);
    if (!trusted) {
      ws.terminate();
      on.wrong(new Error("certificate does not match the relay record"));
    }
  });
  ws.on("message", (data) => {
    if (!trusted) return;
    let frame: unknown;
    try {
      frame = JSON.parse(data.toString());
    } catch {
      return;
    }
    // JSON that is no object is no frame, and nothing that reads one is handed it.
    if (typeof frame === "object" && frame !== null) on.frame(frame as Record<string, unknown>);
  });
  return ws;
}

/** What a relay's `hello` says of it: its key and its network; null where it is no hello's form. */
export function helloOf(frame: Record<string, unknown>): { relay: Uint8Array; nonce: Uint8Array; sts: number; network: string } | null {
  const sts = momentOf(frame.sts);
  try {
    const [nonce, relay] = [fromBase64Url(String(frame.nonce)), fromBase64Url(String(frame.relay))];
    return sts === null || nonce.length !== 16 || relay.length !== 32 ? null : { relay, nonce, sts, network: String(frame.network) };
  } catch {
    return null;
  }
}

/** A moment a relay says, in milliseconds since 1970; null where it is none. */
const momentOf = (said: unknown): number | null => (typeof said === "number" && Number.isSafeInteger(said) && said >= 0 ? said : null);

/** Whether a relay whose clock says `now` takes a record dated `at`: one dated further ahead it refuses. */
const takes = (now: number, at: number): boolean => at <= now + FUTURE_SKEW_MS;

/**
 * What to date a record by for a relay whose clock says `now`: past `after`, the latest this key signed or was told of,
 * where that relay takes such a date, else that relay's own time. A date it would refuse was some other relay's word —
 * its clock wrong, or a lie —, and held to it the address would be registered nowhere else again.
 */
const datedPast = (now: number, after: number): number => (after >= now && takes(now, after + 1) ? after + 1 : now);

/** The binding to register by at a relay whose clock says `now`: `held` where that relay takes its date, else one signed
 *  anew. */
const bindingFor = (now: number, held: KeyBinding | null, after: number, secret: Uint8Array, messagingSecret: Uint8Array): KeyBinding =>
  held !== null && takes(now, held.issuedAt) ? held : signKeyBinding(secret, messagingPublic(messagingSecret), datedPast(now, after));

/**
 * The relays your own node names (`relay_tickets` on its own interface, Saltix 41-transport §18.4: its choice of the
 * network's relays and its own relay), each ticket read here as every reader reads it — at most `TICKETS` and its own, a
 * refused one left out. Your node is yours to trust: what it names needs no second relay's word.
 */
export async function relaysOfNode(node: string, now: number = Date.now()): Promise<RelayEndpoint[]> {
  const answer = await rpc<{ self?: unknown; tickets?: unknown }>(node, "relay_tickets", {});
  const texts = [answer.self, ...(Array.isArray(answer.tickets) ? answer.tickets.slice(0, TICKETS) : [])];
  const found: RelayEndpoint[] = [];
  for (const text of texts) {
    if (typeof text !== "string") continue;
    try {
      const ticket = readTicket(text, { now });
      for (const e of ticket.endpoints) if (usableEndpoint(e)) found.push({ ...e, key: ticket.nodeKey });
    } catch (e) {
      if (!(e instanceof TicketRefused)) throw e;
    }
  }
  return found;
}

/**
 * Your grain server's connection to the relays (09-relay §3, 12-grains §5.4–5.5): registered under the
 * address of your server key with a record that key signs, it sends frames sealed to users' keys in
 * your grain — live, or kept in their mailboxes, which is how notifications reach a closed grain — and
 * hears frames sent to it (`frame` events). It reconnects by itself, to another relay when one fails.
 *
 * Your frames use the relay's free share (11-access §3); a paid lane for servers comes later.
 *
 * ```ts
 * const relay = await RelayClient.connect({ node: "http://127.0.0.1:30334", secret, network: "testnet" });
 * await relay.notify(userAddress, signNotification({ slug, title: "Your move", body: "", at: Date.now() }, secret, genesis, cert));
 * relay.on("frame", ({ from, payload }) => …);
 * ```
 */
export class RelayClient extends EventEmitter {
  /** The address frames come from. */
  readonly address: string;
  private readonly secret: Uint8Array;
  private readonly messagingSecret: Uint8Array;
  private readonly accountKey: Uint8Array;
  private readonly log: NonNullable<RelayOptions["log"]>;
  private ws: WebSocket | null = null;
  /** The connection being set up, closed with the client. */
  private dialing: WebSocket | null = null;
  /** Ends the pause between rounds of relays early, on `close`. */
  private wake: (() => void) | null = null;
  private closed = false;
  private binding: KeyBinding | null = null;
  /** A relay knew a later binding of ours: the next one is issued after this (Unix ms). */
  private bindingAfter = 0;
  private readonly keys = new Map<string, { key: Uint8Array | null; until: number }>();
  private readonly asked = new Map<string, { resolvers: Array<(key: Uint8Array | null) => void>; timer: NodeJS.Timeout }>();
  /** Who waits for the connection: `serving` for one frames may be sent on (`usable`), else for one registered. */
  private waiters: Array<{ serving: boolean; done: (error?: Error) => void }> = [];
  /** The endpoint of the registered connection. */
  private current: RelayEndpoint | null = null;
  /** Whether the registered connection serves `options.app` (always false without one). */
  private serves = false;
  /** Frames sent on the registered connection, by `msgId`: what a refusal that names one sends again. */
  private readonly sent = new Map<string, { frame: object; tries: number; at: number }>();
  /** The kept frames the registered connection handed on, by sender and `msgId`. */
  private readonly seen = new Set<string>();
  /** The grain aliases this client speaks as too (09-relay §3), by their addresses: each one's keys and binding, and
   *  whether the registered connection holds it now. */
  private readonly aliases = new Map<string, { alias: GrainAlias; binding: KeyBinding | null; held: boolean; refused: string | null }>();
  /** Who waits for an alias to be held, by its address. */
  private readonly aliasWaiters = new Map<string, Array<(held: boolean) => void>>();
  /** The challenge the connection being registered was given: an alias's record is signed over it as the connection's
   *  own is. */
  private challenge: { relay: Uint8Array; nonce: Uint8Array; sts: number } | null = null;
  /**
   * The frames opened while nobody listened for one yet. A relay hands a mailbox over the moment a connection
   * registers, and again the moment it begins to serve its app, while whoever made the connection may still be
   * reading what it needs before it listens — a chat server its app's record, of a network that takes its time. A
   * frame emitted to nobody would be gone for the connection, a kept one remembered as handed on: they wait here, in
   * their order, for the first listener.
   */
  private unheard: RelayFrame[] = [];
  private unheardBytes = 0;
  /** The wait for the relay's answer to `app_serve`, and how often this connection was told to ask again. */
  private serveTimer: NodeJS.Timeout | undefined;
  private serveTries = 0;
  private readonly slots = new Map<string, { resolve: (slot: FileSlot) => void; reject: (e: Error) => void; timer: NodeJS.Timeout }>();
  /** The one keeping under way (`file_keep`), by its file's id: one at a time, so that a refusal that names no file —
   *  `bad_frame`, `rate_limited` — is the one under way's. */
  private keeping: { id: string; resolve: (until: number) => void; reject: (e: Error) => void; timer: NodeJS.Timeout } | null = null;
  private keepTurn: Promise<unknown> = Promise.resolve();
  /** The one pin under way (`pin_put`), by its blob as relays write it. */
  private pinning: { blob: string; resolve: () => void; reject: (e: Error) => void; timer: NodeJS.Timeout } | null = null;
  /** The newest numbers the app reported: sent again whenever the client registers. */
  private stats: SignedGrainStats | null = null;
  /** What this address is called (`present`), and the profile last signed that says so, put at every registration. */
  private name: AccountName | null = null;
  private profile: { bytes: Uint8Array; issuedAt: number } | null = null;
  /** The next profile is dated after this: the last one signed, or a later one a relay keeps. */
  private profileAfter = 0;
  /** Whether this connection's relay showed a later profile than ours: signed past it once a connection. */
  private profileStale = false;
  private profileTimer: NodeJS.Timeout | undefined;
  /** How far the relay's clock is ahead of this computer's, by its hello. */
  private ahead = 0;
  /** The rules managed accounts' logs are checked under, as the node gave them (asked once, again after a failure). */
  private rules: Promise<LogRules | null> | null = null;

  private constructor(private readonly options: RelayOptions) {
    super();
    if (options.secret.length !== 32) throw new TypeError("secret: 32 bytes");
    this.secret = options.secret;
    this.messagingSecret = options.messagingSecret ?? serverMessagingSecret(options.secret);
    this.accountKey = ed25519.getPublicKey(options.secret);
    this.address = encodeAddress(options.network, accountId(this.accountKey));
    this.log = options.log ?? (() => {});
    // What waited for a listener is handed to the first one, once it is added — the event comes before that.
    this.on("newListener", (event) => {
      if (event === "frame" && this.unheard.length > 0) queueMicrotask(() => this.hand());
    });
  }

  /** Hand `frame` on to who listens, or hold it for the first who will. A frame there is no room to hold is given
   *  up, and a kept one forgotten with it: it stays in the mailbox, and is handed on when it comes again. */
  private heard(frame: RelayFrame): void {
    if (this.listenerCount("frame") > 0) {
      this.emit("frame", frame);
    } else if (this.unheard.length < UNHEARD_KEPT && this.unheardBytes + frame.payload.length <= UNHEARD_BYTES) {
      this.unheard.push(frame);
      this.unheardBytes += frame.payload.length;
    } else {
      if (frame.kept) this.seen.delete(`${frame.from} ${frame.msgId}`);
      this.log("warn", "relay_frame_unheard", { held: this.unheard.length, bytes: this.unheardBytes });
    }
  }

  /** One frame at a time, while somebody listens: a listener that takes one frame and leaves (`once`) leaves the
   *  rest held for the next. */
  private hand(): void {
    while (this.unheard.length > 0 && this.listenerCount("frame") > 0) {
      const frame = this.unheard.shift()!;
      this.unheardBytes -= frame.payload.length;
      this.emit("frame", frame);
    }
  }

  /** Hold no more of what `gone` says is gone. */
  private unhold(gone: (frame: RelayFrame) => boolean): void {
    this.unheard = this.unheard.filter((frame) => !gone(frame));
    this.unheardBytes = this.unheard.reduce((sum, frame) => sum + frame.payload.length, 0);
  }

  /** Connect and register; resolves once a relay took the registration. */
  static async connect(options: RelayOptions): Promise<RelayClient> {
    const client = new RelayClient(options);
    void client.run();
    try {
      await client.ready();
    } catch (e) {
      client.close();
      throw e;
    }
    return client;
  }

  /** Whether a frame may be sent now: registered at a relay, and — an app's server — serving there. */
  private get usable(): boolean {
    return this.ws !== null && (this.options.app === undefined || this.serves);
  }

  /** Resolves while registered at a relay — an app's server: while it serves there —; rejects after `timeoutMs`
   *  without one. */
  ready(): Promise<void> {
    return this.waitFor(true);
  }

  /** Resolves while registered at a relay, serving there too where `serving` asks it; rejects after `timeoutMs`. What
   *  a relay answers any registered address — an address's key — waits for no more than the registration. */
  private waitFor(serving: boolean): Promise<void> {
    if (serving ? this.usable : this.ws !== null) return Promise.resolve();
    if (this.closed) return Promise.reject(new Error("relay client closed"));
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiters = this.waiters.filter((w) => w !== waiter);
        reject(new Error(serving && this.options.app !== undefined
          ? "no relay took the registration and said this key serves the app in time"
          : "no relay took the registration in time"));
      }, this.options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
      const waiter = {
        serving,
        done: (error?: Error) => {
          clearTimeout(timer);
          if (error) reject(error);
          else resolve();
        },
      };
      this.waiters.push(waiter);
    });
  }

  /** Those who waited for what the connection has become are told: all of them once frames may be sent, else those
   *  who waited for the registration alone. */
  private arrived(): void {
    const usable = this.usable;
    const told = this.waiters.filter((w) => usable || !w.serving);
    this.waiters = this.waiters.filter((w) => !told.includes(w));
    told.forEach((w) => w.done());
  }

  /** The checked messaging key of `address`, or null when no relay knows a valid record of it. */
  async keyOf(address: string): Promise<Uint8Array | null> {
    const known = this.keys.get(address);
    if (known && Date.now() < known.until) return known.key;
    await this.waitFor(false);
    return new Promise((resolve) => {
      const pending = this.asked.get(address);
      if (pending) {
        pending.resolvers.push(resolve);
        return;
      }
      const timer = setTimeout(() => this.answerKey(address, null, false), KEY_TIMEOUT_MS);
      this.asked.set(address, { resolvers: [resolve], timer });
      this.write({ type: "get_key", pubkey: address });
    });
  }

  /**
   * Seal `payload` to `to` (a user's key in your grain) and send it: live only, or with `keep` kept in
   * `to`'s mailbox until a wallet takes it. Throws when `to` has no valid record or no relay is reachable.
   */
  async send(to: string, payload: Uint8Array, options: { keep?: boolean; as?: string } = {}): Promise<void> {
    const alias = options.as === undefined ? null : this.aliases.get(options.as);
    if (alias === undefined) throw new Error("not an alias of this client: alias() it first");
    const key = await this.keyOf(to);
    if (!key) throw new Error(`no messaging key for ${to}: its wallet has not registered it at a relay`);
    const sealed = toBase64Url(sealFrame(payload, key, alias?.alias.messagingSecret ?? this.messagingSecret));
    if (sealed.length > MAX_PAYLOAD_TEXT) throw new RangeError("payload too large for a relay frame");
    await this.ready();
    if (alias !== null) await this.aliasHeld(options.as!);
    const msgId = toHex(randomBytes(16));
    const frame = {
      type: "message", to, payload: sealed, msgId, ...(alias !== null ? { from: options.as } : {}), ...(options.keep ? {} : { ephemeral: true }),
    };
    this.write(frame);
    this.remember(msgId, frame);
  }

  /**
   * Speak as a user's key in an app too (Saltix 09-relay §3, §13.4): a grain alias registered with its app on the
   * connection now and on every one after, its own record signed by its own key. Frames to it come as `frame`s with
   * `to` its address; `send` with `as` writes as it. Returns its address.
   */
  alias(alias: GrainAlias): string {
    const address = encodeAddress(this.options.network, accountId(ed25519.getPublicKey(alias.secret)));
    const was = this.aliases.get(address);
    this.aliases.set(address, { alias, binding: was?.binding ?? null, held: false, refused: null });
    if (this.ws !== null && this.challenge !== null) this.registerAlias(this.ws, address);
    return address;
  }

  /** Speak as `address` no more: it leaves the connection, and no later one registers it. */
  unalias(address: string): void {
    if (!this.aliases.delete(address)) return;
    this.settleAlias(address, false);
    if (this.ws !== null) this.write({ type: "unregister_alias", aliasPubkey: address });
  }

  /** Resolves once the registered connection holds the alias; rejects where the relay refused it, or after
   *  `timeoutMs`. */
  private aliasHeld(address: string): Promise<void> {
    const entry = this.aliases.get(address);
    if (entry?.held) return Promise.resolve();
    if (entry?.refused) return Promise.reject(new Error(`the relay holds no such alias of this connection: ${entry.refused}`));
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => done(false), this.options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
      const done = (held: boolean) => {
        clearTimeout(timer);
        const waiting = this.aliasWaiters.get(address) ?? [];
        this.aliasWaiters.set(address, waiting.filter((w) => w !== done));
        if (held) resolve();
        else reject(new Error("the relay holds no such alias of this connection"));
      };
      this.aliasWaiters.set(address, [...(this.aliasWaiters.get(address) ?? []), done]);
    });
  }

  private settleAlias(address: string, held: boolean): void {
    for (const done of this.aliasWaiters.get(address) ?? []) done(held);
    this.aliasWaiters.delete(address);
  }

  /** `register_alias {record, grain: true, app}` on `ws`, the alias's record signed over the connection's challenge. */
  private registerAlias(ws: WebSocket, address: string): void {
    const entry = this.aliases.get(address);
    const c = this.challenge;
    if (!entry || !c) return;
    entry.held = false;
    entry.refused = null;
    entry.binding = bindingFor(c.sts, entry.binding, 0, entry.alias.secret, entry.alias.messagingSecret);
    const record = signAddressRecord(entry.alias.secret, entry.binding, c.relay, c.nonce, Math.max(c.sts, entry.binding.issuedAt));
    ws.send(JSON.stringify({ type: "register_alias", record: toBase64Url(encodeAddressRecord(record)), grain: true, app: entry.alias.app }));
  }

  /** Keep a frame sent, by its id, for the refusal that may name it (`app_pending`): the newest `SENT_KEPT`, each for
   *  a minute. */
  private remember(msgId: string, frame: object): void {
    const now = Date.now();
    for (const [id, kept] of this.sent) {
      if (now - kept.at < SENT_KEPT_MS && this.sent.size < SENT_KEPT) break;
      this.sent.delete(id);
    }
    this.sent.set(msgId, { frame, tries: 0, at: now });
  }

  /** A frame the relay refused while it reads the app's server keys (09-relay §13.4) comes again in a second — the
   *  one the refusal names, and no other; one named no more, or refused `PENDING_TRIES` times, is said to be lost. */
  private again(ws: WebSocket, msgId: string | null, endpoint: RelayEndpoint): void {
    const kept = msgId === null ? undefined : this.sent.get(msgId);
    if (!kept || kept.tries >= PENDING_TRIES) {
      if (msgId !== null) this.sent.delete(msgId);
      this.log("warn", "relay_pending_lost", { relay: relayName(endpoint), known: kept !== undefined });
      this.emit("relayError", { message: "app_pending", detail: "lost" });
      return;
    }
    kept.tries++;
    setTimeout(() => {
      if (this.ws === ws && this.usable) ws.send(JSON.stringify(kept.frame));
    }, PENDING_AGAIN_MS).unref();
  }

  /** The endpoint of the relay this client is registered at, or null between connections. */
  get endpoint(): RelayEndpoint | null {
    return this.current;
  }

  /**
   * Keep the file `id` — one this connection's account uploaded, done — past its relay's days by its pin `pin` (base64url,
   * as the chain's client makes it: Saltix 26-archive §5, §18): `file_keep`, resolved with the last day it counts in
   * once the relay's archive took it (`file_kept`), rejected with `KeepRefused` by the relay's word. One at a time.
   */
  keepFile(id: string, pin: string): Promise<{ until: number }> {
    const turn = this.keepTurn.then(() => this.keepOne(id, pin));
    this.keepTurn = turn.catch(() => undefined);
    return turn;
  }

  private async keepOne(id: string, pin: string): Promise<{ until: number }> {
    await this.ready();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => this.answerKeep(new Error("the relay did not answer the keeping in time")), this.options.keepTimeoutMs ?? KEEP_TIMEOUT_MS);
      this.keeping = { id, resolve: (until) => resolve({ until }), reject, timer };
      try {
        this.write({ type: "file_keep", id, pin });
      } catch (e) {
        this.answerKeep(e as Error);
      }
    });
  }

  /**
   * A pin this connection's account made anew — renewed for its days, or dropped (`until` 0) — put where the account's
   * light data lives (`pin_put`, Saltix 26-archive §5): resolved once its replicas stored it (`pin_stored`), rejected
   * with `KeepRefused` by the relay's word. `blob` is the pin's, hex, as the chain's client says it. One at a time, with
   * the keepings.
   */
  putPin(pin: string, blob: string): Promise<void> {
    const turn = this.keepTurn.then(() => this.putOne(pin, Buffer.from(blob.replace(/^0x/, ""), "hex").toString("base64url")));
    this.keepTurn = turn.catch(() => undefined);
    return turn;
  }

  private async putOne(pin: string, blob: string): Promise<void> {
    await this.ready();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => this.answerPin(new Error("the relay did not answer the pin in time")), this.options.keepTimeoutMs ?? KEEP_TIMEOUT_MS);
      this.pinning = { blob, resolve, reject, timer };
      try {
        this.write({ type: "pin_put", pins: [pin] });
      } catch (e) {
        this.answerPin(e as Error);
      }
    });
  }

  private answerPin(outcome: Error | null): void {
    const pending = this.pinning;
    if (!pending) return;
    this.pinning = null;
    clearTimeout(pending.timer);
    if (outcome instanceof Error) pending.reject(outcome);
    else pending.resolve();
  }

  private answerKeep(outcome: number | Error): void {
    const pending = this.keeping;
    if (!pending) return;
    this.keeping = null;
    clearTimeout(pending.timer);
    if (outcome instanceof Error) pending.reject(outcome);
    else pending.resolve(outcome);
  }

  /**
   * Reserve an upload of `size` bytes of ciphertext next to the relay (`file_new`, 09-relay §10.5): resolves with the
   * file's id and the endpoint to send its pieces to; rejects with `FileRefused` when the relay says no.
   */
  async reserveFile(size: number): Promise<FileSlot> {
    await this.ready();
    const ref = toHex(randomBytes(8));
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => this.answerSlot(ref, new Error("the relay did not answer file_new in time")), this.options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
      this.slots.set(ref, { resolve: (slot) => resolve(slot), reject, timer });
      try {
        this.write({ type: "file_new", size, ref });
      } catch (e) {
        this.answerSlot(ref, e as Error);
        return;
      }
    });
  }

  /**
   * Hand the app's newest signed numbers (`signGrainStats`, 24-app-studio §6a) to the relay (`grain_stats`, Saltix
   * 09-relay §3): its node checks them against the registry and gossips them, so every node answers `grain_stats` for
   * the marketplace and the explorer. Kept and sent again whenever the client registers, at this relay or another; the
   * `stats` event says what the node made of them. Nothing goes on chain.
   */
  reportStats(signed: SignedGrainStats): void {
    this.stats = signed;
    if (this.ws) this.sendStats(this.ws, signed);
  }

  /**
   * Forget the numbers `reportStats` kept, so that none go to a relay again when the client registers: a private
   * app's numbers are not published (Saltix 22-grain-chats §4), and its relay's node refuses them (`private`).
   */
  clearStats(): void {
    this.stats = null;
  }

  /**
   * Say what this address is called (Saltix 09-relay §1.5): a program that writes to people from an address of its own
   * is shown by this name in their chats, where they gave it none, and by its bare address without it. Signed by the
   * address's key, put at the relay now and at each registration, signed again before it lapses; public, and no
   * identity. An app's server needs none: its app's name is the chain's. With `shown` it asks to be shown by a name of
   * the chain's or an address under one, which each app proves for itself. Throws a `TypeError` for a name no relay takes
   * (`accountNameOk`, `shownByOk`).
   */
  present(name: AccountName): void {
    const said: AccountName = { ...name, ...(name.shown ? { shown: { ...name.shown } } : {}) };
    if (this.name && sameAccountName(this.name, said)) return;
    this.profile = this.signProfile(said);
    this.name = said;
    if (this.ws) this.putProfile(this.ws);
  }

  private signProfile(name: AccountName): { bytes: Uint8Array; issuedAt: number } {
    const issuedAt = datedPast(Date.now() + this.ahead, this.profileAfter);
    const bytes = signAccountProfile(this.secret, name, issuedAt);
    this.profileAfter = issuedAt;
    return { bytes, issuedAt };
  }

  /** Whether the profile is signed anew before it is put: its week is over by the relay's clock, or that relay would
   *  take none of its date. */
  private get profileDue(): boolean {
    const now = Date.now() + this.ahead;
    return this.profile !== null && (now - this.profile.issuedAt >= ACCOUNT_PROFILE_RENEW_MS || !takes(now, this.profile.issuedAt));
  }

  private putProfile(ws: WebSocket): void {
    if (!this.name || !this.profile) return;
    if (this.profileDue) this.profile = this.signProfile(this.name);
    ws.send(JSON.stringify({ type: "profile_put", profile: toBase64Url(this.profile.bytes) }));
  }

  /** The relay took no profile of ours: one it keeps is later (`kept`) — this address's name is what it was told last,
   *  so it is signed again past that one, once a connection —, or it took too many: again in a minute. */
  private profileRefused(ws: WebSocket, detail: string, kept: unknown, endpoint: RelayEndpoint): void {
    this.log("warn", "relay_profile_refused", { relay: relayName(endpoint), detail });
    if (ws !== this.ws || !this.name) return;
    if (detail === "rate_limited") {
      clearTimeout(this.profileTimer);
      this.profileTimer = setTimeout(() => {
        if (this.ws === ws) this.putProfile(ws);
      }, PROFILE_AGAIN_MS);
      this.profileTimer.unref();
    } else if (detail === "stale" && !this.profileStale && typeof kept === "string") {
      let later: number | null = null;
      try {
        later = accountProfileIssuedAt(fromBase64Url(kept));
      } catch {
        // No profile at all: nothing says what to sign past.
      }
      if (later === null) return;
      this.profileStale = true;
      this.profileAfter = Math.max(this.profileAfter, later);
      this.profile = this.signProfile(this.name);
      this.putProfile(ws);
    }
  }

  private sendStats(ws: WebSocket, signed: SignedGrainStats): void {
    ws.send(JSON.stringify({ type: "grain_stats", stats: toBase64Url(encodeSignedGrainStats(signed)) }));
  }

  /** Send a notification (`signNotification`'s bytes) to `to`: kept, so it reaches the wallet with the grain closed. */
  notify(to: string, signedNotification: Uint8Array): Promise<void> {
    return this.send(to, signedNotification, { keep: true });
  }

  /**
   * Tell `to` this address is typing, or stopped (Saltix 09-relay §3 `typing`; `activity` as vectors/activity-v1.json
   * names one). Live only and best effort: nothing is sent without a connection.
   */
  typing(to: string, on: boolean, activity?: string): void {
    if (!this.usable) return;
    this.write({ type: "typing", to, typing: on, ...(activity ? { activity } : {}) });
  }

  /** Tell `to` its message `msgId` was read (09-relay §3 `message_read`), with this address's signed proof. */
  read(to: string, msgId: string): void {
    if (!this.ws) return;
    const proof = toBase64Url(signMailboxAck(this.secret, msgId, Date.now()));
    this.write({ type: "message_read", to, msgId, proof });
  }

  close(): void {
    this.closed = true;
    clearTimeout(this.serveTimer);
    clearTimeout(this.profileTimer);
    this.ws?.close();
    this.ws = null;
    this.serves = false;
    this.unhold(() => true);
    this.dialing?.terminate();
    this.wake?.();
    for (const address of [...this.asked.keys()]) this.answerKey(address, null, false);
    for (const ref of [...this.slots.keys()]) this.answerSlot(ref, new Error("relay client closed"));
    this.answerKeep(new Error("relay client closed"));
    this.answerPin(new Error("relay client closed"));
    const waiters = this.waiters;
    this.waiters = [];
    waiters.forEach((w) => w.done(new Error("relay client closed")));
  }

  private answerSlot(ref: string, outcome: FileSlot | Error): void {
    const pending = this.slots.get(ref);
    if (!pending) return;
    this.slots.delete(ref);
    clearTimeout(pending.timer);
    if (outcome instanceof Error) pending.reject(outcome);
    else pending.resolve(outcome);
  }

  private write(frame: object): void {
    if (!this.ws) throw new Error("not connected to a relay");
    this.ws.send(JSON.stringify(frame));
  }

  /** The rules a managed account's log is checked under: given, or `node`'s (asked once, and again after a failure). */
  private logRules(): Promise<LogRules | null> {
    if (this.options.accounts) return Promise.resolve(this.options.accounts);
    const node = this.options.node;
    if (!node) {
      this.log("warn", "relay_no_account_rules", { why: "neither accounts nor node given: a managed account's key is not taken" });
      return Promise.resolve(null);
    }
    this.rules ??= logRulesOf(node, this.options.network).catch((e: unknown) => {
      this.log("warn", "relay_account_rules_failed", { reason: relayFailure(e, KEY_TIMEOUT_MS) });
      this.rules = null;
      return null;
    });
    return this.rules;
  }

  private answerKey(address: string, key: Uint8Array | null, cache: boolean): void {
    if (cache) this.keys.set(address, { key, until: Date.now() + (key ? KEY_TTL_MS : NO_KEY_TTL_MS) });
    const pending = this.asked.get(address);
    if (!pending) return;
    this.asked.delete(address);
    clearTimeout(pending.timer);
    pending.resolvers.forEach((resolve) => resolve(key));
  }

  private async endpoints(): Promise<RelayEndpoint[]> {
    let list = this.options.endpoints ?? [];
    if (this.options.node) {
      try {
        list = [...list, ...(await relaysOfNode(this.options.node))];
      } catch (e) {
        this.log("warn", "relay_tickets_failed", { reason: relayFailure(e, KEY_TIMEOUT_MS) });
      }
    }
    if (this.options.discover) {
      try {
        list = [...list, ...(await this.options.discover())];
      } catch (e) {
        this.log("warn", "relay_discover_failed", { reason: relayFailure(e, KEY_TIMEOUT_MS) });
      }
    }
    // One entry an endpoint and pin, the first source's: a later one never replaces a pin given before it (one URL under
    // two pins is tried under both, and only the certificate it shows passes).
    const byId = new Map<string, RelayEndpoint>();
    for (const e of list.filter(usableEndpoint)) if (!byId.has(relayId(e))) byId.set(relayId(e), e);
    const given = this.options.preferred ?? [];
    const preferred = (typeof given === "function" ? given() : given).filter(usableEndpoint);
    const first = new Set(preferred.map(relayId));
    return [...preferred, ...[...byId.values()].filter((e) => !first.has(relayId(e))).sort(() => Math.random() - 0.5)];
  }

  private async run(): Promise<void> {
    let failures = 0;
    while (!this.closed) {
      for (const endpoint of await this.endpoints()) {
        if (this.closed) return;
        const registered = await this.session(endpoint).catch((e: Error) => {
          this.log("warn", "relay_failed", { relay: relayName(endpoint), reason: relayFailure(e, HANDSHAKE_MS) });
          return false;
        });
        if (registered) failures = 0;
        if (this.closed) return;
      }
      failures++;
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, Math.min(30_000, 1000 * 2 ** Math.min(failures, 5)));
        this.wake = () => {
          clearTimeout(timer);
          resolve();
        };
      });
      this.wake = null;
    }
  }

  /** One connection: resolves when it ends, with whether it came to what it was made for. */
  private session(endpoint: RelayEndpoint): Promise<boolean> {
    return new Promise((resolve, reject) => {
      let registered = false;
      // Whether the connection came to what it was made for: registered, and — an app's server — serving. One that
      // never did counts with the relays that failed, so that a key no relay takes for the app's is not offered to
      // each of them every other second.
      let useful = false;
      let ping: NodeJS.Timeout | undefined;
      const ws = relaySocket(endpoint, { wrong: reject, frame: (frame) => {
        const r = this.onFrame(ws, frame, endpoint);
        if (r === "registered") {
          registered = true;
          this.dialing = null;
          this.ws = ws;
          this.current = endpoint;
          // What a connection remembers is its own: whether it serves, the frames it sent, the kept ones it handed on.
          this.serves = false;
          this.serveTries = 0;
          this.sent.clear();
          this.seen.clear();
          // A kept frame nobody listened for comes again with this connection's mailbox: held twice, it would be
          // handed on twice.
          this.unhold((frame) => frame.kept);
          this.profileStale = false;
          ping = setInterval(() => {
            ws.ping();
            if (this.profileDue) this.putProfile(ws);
          }, PING_MS);
          this.log("info", "relay_registered", { relay: relayName(endpoint) });
          // The aliases are the connection's own to hold: each registered again on it.
          for (const address of this.aliases.keys()) this.registerAlias(ws, address);
          if (this.stats) this.sendStats(ws, this.stats);
          this.putProfile(ws);
          if (this.options.app === undefined) useful = true;
          else this.askToServe(ws, endpoint);
          this.arrived();
        } else if (r === "served") {
          useful = true;
          this.arrived();
        } else if (r instanceof Error) {
          ws.close();
          reject(r);
        }
      } });
      this.dialing = ws;
      ws.on("error", (e) => {
        if (!registered) reject(e);
      });
      ws.on("close", () => {
        clearInterval(ping);
        if (this.dialing === ws) this.dialing = null;
        if (this.ws === ws) {
          this.ws = null;
          this.current = null;
          this.serves = false;
          clearTimeout(this.serveTimer);
          clearTimeout(this.profileTimer);
          this.log("warn", "relay_lost", { relay: relayName(endpoint) });
          for (const address of [...this.asked.keys()]) this.answerKey(address, null, false);
          // A reservation is the connection's: one whose answer did not come is not coming.
          for (const ref of [...this.slots.keys()]) this.answerSlot(ref, new Error("the relay connection was lost"));
          // Not the relay's word: the connection went with the answer. The file stays its 30 days; a pin is made again.
          this.answerKeep(new Error("the relay's connection was lost"));
          this.answerPin(new Error("the relay's connection was lost"));
        }
        resolve(useful);
      });
    });
  }

  /** Ask once more in a while: the relay could not read the app's keys, or was asked past its rate. */
  private askAgain(ws: WebSocket, endpoint: RelayEndpoint): void {
    clearTimeout(this.serveTimer);
    this.serveTimer = setTimeout(() => {
      if (this.ws === ws && !this.serves) this.askToServe(ws, endpoint);
    }, SERVE_AGAIN_MS);
    this.serveTimer.unref();
  }

  /** Ask the relay to take this connection for the server of `options.app` (09-relay §13.4), and wait for its answer
   *  no longer than its node's read of the app's keys may take: a relay that says nothing is left for the next. */
  private askToServe(ws: WebSocket, endpoint: RelayEndpoint): void {
    clearTimeout(this.serveTimer);
    ws.send(JSON.stringify({ type: "app_serve", app: this.options.app }));
    this.serveTimer = setTimeout(() => {
      if (this.ws !== ws || this.serves) return;
      this.log("warn", "relay_serve_unanswered", { relay: relayName(endpoint) });
      ws.terminate();
    }, SERVE_ANSWER_MS);
    this.serveTimer.unref();
  }

  /** Handle one frame from the relay; `"registered"`, `"served"` — the relay took the connection for its app's
   *  server — or an Error for the connection's outcome. */
  private onFrame(ws: WebSocket, f: Record<string, unknown>, endpoint: RelayEndpoint): "registered" | "served" | Error | void {
    switch (f.type) {
      case "hello": {
        if (f.network !== this.options.network) return new Error(`the relay is on ${String(f.network)}, not ${this.options.network}`);
        const hello = helloOf(f);
        if (hello === null) return new Error("malformed hello");
        this.register(ws, hello.relay, hello.nonce, hello.sts);
        return;
      }
      case "registered":
        return "registered";
      case "alias_registered":
      case "alias_refused": {
        const address = String(f.aliasPubkey);
        const entry = ws === this.ws ? this.aliases.get(address) : undefined;
        if (!entry) return;
        const held = f.type === "alias_registered";
        const standing: AliasStanding = held ? { address, held } : { address, held, detail: String(f.detail) };
        entry.held = held;
        entry.refused = held ? null : standing.detail!;
        if (!held) this.log("warn", "relay_alias_refused", { relay: relayName(endpoint), detail: standing.detail });
        this.settleAlias(address, held);
        this.emit("alias", standing);
        return;
      }
      case "app_serving": {
        // 09-relay §13.4: the relay read the app's server keys, and this address is one of them.
        if (ws !== this.ws || f.app !== this.options.app) return;
        clearTimeout(this.serveTimer);
        if (this.serves) return;
        this.serves = true;
        this.log("info", "relay_serving", { relay: relayName(endpoint) });
        this.emit("serving", true);
        return "served";
      }
      case "app_refused": {
        if (ws !== this.ws || this.options.app === undefined) return;
        clearTimeout(this.serveTimer);
        const detail = String(f.detail);
        const served = this.serves;
        this.serves = false;
        this.log("warn", "relay_not_serving", { relay: relayName(endpoint), detail, served });
        if (served) this.emit("serving", false);
        // Its node could not read the app's keys: the same relay is asked again. Told so too often, or told that the
        // app does not name this key — at the start, or of a connection that served —, the connection is given up:
        // the next relay reads for itself, and a registration anew is what a relay gathers a server's mailbox by.
        if (detail === "unavailable" && !served && ++this.serveTries < SERVE_TRIES) {
          this.askAgain(ws, endpoint);
          return;
        }
        this.emit("appRefused", { detail });
        return new Error(`the relay does not take this key for the app's server: ${detail}`);
      }
      case "error": {
        if (f.message === "app_pending") {
          this.again(ws, typeof f.msgId === "string" ? f.msgId : null, endpoint);
          return;
        }
        if (f.message === "rate_limited" && f.detail === "app_serve" && this.options.app !== undefined && ws === this.ws && !this.serves) {
          this.askAgain(ws, endpoint);
          return;
        }
        if (f.message === "unsupported" && f.detail === "app_serve" && this.options.app !== undefined && ws === this.ws && !this.serves) {
          // A relay of a release from before an app's server was asked for: it will never say that it serves, so the
          // next relay is tried now rather than after the wait a silent one is given.
          clearTimeout(this.serveTimer);
          this.log("warn", "relay_not_serving", { relay: relayName(endpoint), detail: "unsupported", served: false });
          return new Error("the relay takes no app's server: its release is from before one was asked for");
        }
        if (f.message === "auth_failed" && f.detail === "stale" && this.binding) {
          // The relays know a later binding of ours (another relay's clock was ahead): sign one after it.
          this.bindingAfter = Math.max(momentOf(f.keyIssuedAt) ?? 0, momentOf(f.issuedAt) ?? 0, this.binding.issuedAt);
          this.binding = null;
          this.log("info", "relay_stale", { relay: relayName(endpoint) });
          return new Error("stale registration: signing a later binding");
        }
        // A pin refused: by its blob, or — `bad_frame`, `rate_limited` — the one under way's.
        if (this.pinning !== null && (((f.message === "pin_not_stored" || f.message === "bad_pin") && f.blob === this.pinning.blob) || ((f.message === "bad_frame" || f.message === "rate_limited" || f.message === "unsupported") && f.detail === "pin_put"))) {
          // The relay's word, and of a pin it judged, the check it failed.
          this.answerPin(new KeepRefused(String(f.message), f.message === "bad_pin" || f.message === "pin_not_stored" ? String(f.detail ?? "") || null : null));
          return;
        }
        // A keeping refused: by its file's id, or — `bad_frame`, `rate_limited`, a relay of a release before it
        // (`unsupported`) — the one under way's.
        if (this.keeping !== null && ((f.message === "file_refused" && f.id === this.keeping.id) || ((f.message === "bad_frame" || f.message === "rate_limited" || f.message === "unsupported") && f.detail === "file_keep"))) {
          const word = f.message === "file_refused" ? String(f.detail) : String(f.message);
          this.answerKeep(new KeepRefused(word, typeof f.reason === "string" ? f.reason : null));
          return;
        }
        if ((f.message === "file_refused" || f.message === "payment_required") && typeof f.ref === "string" && this.slots.has(f.ref)) {
          this.answerSlot(f.ref, new FileRefused(f.message === "file_refused" ? String(f.detail) : "payment_required"));
          return;
        }
        if (f.message === "profile_refused" || (f.message === "rate_limited" && f.detail === "profile_put")) {
          this.profileRefused(ws, f.message === "rate_limited" ? "rate_limited" : String(f.detail), f.profile, endpoint);
          return;
        }
        this.log("warn", "relay_error", { relay: relayName(endpoint), message: f.message, detail: f.detail });
        if (f.message === "auth_failed") return new Error(`registration refused: ${String(f.detail)}`);
        this.emit("relayError", { message: f.message, detail: f.detail });
        return;
      }
      case "key_response": {
        const address = String(f.pubkey);
        if (!this.asked.has(address)) return;
        if (this.options.people) {
          void messagingKeyFor(address, f, this.options.people, Date.now(), this.options.network).then((found) => {
            const refused = "refused" in found ? found.refused : null;
            if (refused !== null && refused !== "missing") this.log("warn", "relay_key_refused", { problem: refused });
            // What the chain could not say now is asked again at the next frame, never remembered as no key.
            this.answerKey(address, "key" in found ? found.key : null, refused !== "unread");
          });
          return;
        }
        if (f.record != null || typeof f.managed !== "string") {
          this.answerKey(address, messagingKeyOf(address, f.record as string | null, Date.now(), this.options.network), true);
          return;
        }
        // A managed account (09-relay §1.4): its record is checked against its log, which the network's rules check.
        const managed = f.managed;
        const log = typeof f.log === "string" ? f.log : "";
        void this.logRules().then((rules) => {
          if (!rules) return this.answerKey(address, null, true);
          const found = managedMessagingKey(address, managed, log, Date.now(), this.options.network, rules);
          if ("problem" in found) this.log("warn", "relay_key_refused", { problem: found.problem, ...(found.detail ? { detail: found.detail } : {}) });
          this.answerKey(address, "key" in found ? found.key : null, true);
        });
        return;
      }
      case "pin_stored": {
        if (this.pinning !== null && f.blob === this.pinning.blob) this.answerPin(null);
        return;
      }
      case "file_kept": {
        if (this.keeping === null || f.id !== this.keeping.id) return;
        const until = Number(f.until);
        this.answerKeep(Number.isSafeInteger(until) && until >= 0 ? until : new Error("the relay's file_kept named no day"));
        return;
      }
      case "file_slot": {
        if (typeof f.ref !== "string" || !this.slots.has(f.ref)) return;
        const id = String(f.id);
        if (!/^[A-Za-z0-9_-]{22}$/.test(id)) return this.answerSlot(f.ref, new Error("the relay answered file_new with a malformed id"));
        this.answerSlot(f.ref, { id, endpoint });
        return;
      }
      case "message":
        void this.onMessage(f);
        return;
      case "activation": {
        // 44-messenger-activation §5: after `registered` and on each change, this address's activation and the price.
        const activation: RelayActivation = {
          activated: f.activated === true,
          price: typeof f.price === "string" && /^\d{1,30}$/.test(f.price) ? f.price : null,
        };
        this.emit("activation", activation);
        return;
      }
      case "account":
      case "shared":
        // On the Salarium chain a hint and nothing more (09-relay §13.4): the height of a header that proves this
        // connection's own account as it stands — `shared`, the shared accounts it takes part in —, read of the chain
        // by whoever listens. A registry's relay names the account it tells of.
        if (f.address === undefined ? Number.isSafeInteger(f.height) : f.address === this.address) this.emit(f.type, f);
        return;
      case "profile_stored":
        if (f.address === this.address) this.log("info", "relay_profile_stored", { relay: relayName(endpoint) });
        return;
      case "grain_stats_taken": {
        const outcome: StatsOutcome = { taken: true, slug: String(f.slug), at: Number(f.at) };
        this.log("info", "relay_stats_taken", { relay: relayName(endpoint), slug: outcome.slug, at: outcome.at });
        this.emit("stats", outcome);
        return;
      }
      case "grain_stats_refused": {
        const outcome: StatsOutcome = { taken: false, reason: String(f.reason) };
        this.log("warn", "relay_stats_refused", { relay: relayName(endpoint), reason: outcome.reason });
        this.emit("stats", outcome);
        return;
      }
    }
  }

  private register(ws: WebSocket, relay: Uint8Array, nonce: Uint8Array, sts: number): void {
    this.ahead = sts - Date.now();
    this.challenge = { relay, nonce, sts };
    this.binding = bindingFor(sts, this.binding, this.bindingAfter, this.secret, this.messagingSecret);
    const issuedAt = Math.max(sts, this.binding.issuedAt);
    const record = signAddressRecord(this.secret, this.binding, relay, nonce, issuedAt);
    ws.send(JSON.stringify({ type: "register", record: toBase64Url(encodeAddressRecord(record)) }));
  }

  private async onMessage(f: Record<string, unknown>): Promise<void> {
    if (typeof f.to !== "string" || typeof f.from !== "string" || typeof f.payload !== "string") return;
    const to = f.to;
    // For the client's own address, or a grain alias it speaks as: opened, and taken off its mailbox, by that one's keys.
    const alias = to === this.address ? null : this.aliases.get(to)?.alias;
    if (alias === undefined) return;
    const from = f.from;
    const kept = f.ephemeral !== true && typeof f.msgId === "string";
    const msgId = typeof f.msgId === "string" ? f.msgId : null;
    if (kept) {
      // A relay hands a server's mailbox over as it registers and again as it begins to serve (09-relay §13.4): a
      // frame that came by both is handed on once. A connection's memory only — after the next registration a frame
      // not acknowledged comes again, as it must.
      const id = `${to} ${from} ${msgId}`;
      if (this.seen.has(id)) return;
      if (this.seen.size >= SEEN_KEPT) this.seen.clear();
      this.seen.add(id);
    }
    let payload: Uint8Array | null = null;
    try {
      const key = await this.keyOf(from);
      if (key) payload = openFrame(fromBase64Url(f.payload), key, alias?.messagingSecret ?? this.messagingSecret);
    } catch {
      payload = null;
    }
    let acked = false;
    const ack = () => {
      if (!kept || acked || !this.ws) return;
      acked = true;
      const proof = toBase64Url(signMailboxAck(alias?.secret ?? this.secret, msgId!, Date.now()));
      this.write({ type: "message_ack", to: from, msgId, proof, ...(alias ? { from: to } : {}) });
    };
    // What does not open is nobody's to handle: it leaves the mailbox now.
    if (!payload || this.options.ackKept !== "by_handler") ack();
    if (!payload) {
      this.log("warn", "relay_unopened", { kept });
      return;
    }
    this.heard({ from, to, payload, kept, msgId, ack });
  }
}
