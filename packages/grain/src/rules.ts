// The wallet's side of the bridge as Saltix applies it (Saltix 12-grains §5, §7, §8, docs/protocol/grains.md; as its
// Android app's bridge, container, storage and sealed site do): what needs a tap of the user, what the manifest must ask for, who
// may open the app's page, how often each method may be asked, how long an answer or an event may be, what storage
// keeps, and how a sealed grain is served. The simulator plays by these, so that a page meets Saltix's refusals on a
// computer first; a page never needs them (`@saltix/grain/rules`, not part of `index.js`).
import { GrainError } from "./wire.js";

/** Every method the bridge answers (bridge version 6): anything else is 4200, and is never counted. */
export const BRIDGE_METHODS = [
  "grain_info", "grain_ready", "grain_close", "grain_expand", "grain_setHeader", "grain_haptic", "grain_copy", "grain_share",
  "grain_openLink", "grain_scanQr", "grain_login", "grain_requestAddress", "grain_pickContact", "grain_pay",
  "grain_storage_get", "grain_storage_set", "grain_storage_remove", "grain_storage_keys",
  "grain_relay_open", "grain_relay_send", "grain_relay_close", "grain_chat_open", "grain_manage_open", "grain_notifications_allow",
  "grain_permissions",
  "grain_files_list", "grain_files_put", "grain_files_pick", "grain_files_get", "grain_files_move", "grain_files_remove",
  "grain_files_usage", "grain_files_allow", "grain_cloud_pick",
  "grain_evm_account", "grain_evm_signTransaction", "grain_evm_signTypedData", "grain_evm_signMessage",
] as const;

/** The bridge version this file's rules are of: 5 added the app's folder of the person's cloud (Saltix 65-cloud §7), 6
 *  the person's key on other EVM networks (70-evm-for-apps §9). */
export const RULES_BRIDGE = 6;

export type BridgeMethod = (typeof BRIDGE_METHODS)[number];

const KNOWN: ReadonlySet<string> = new Set(BRIDGE_METHODS);

/** Whether `method` is one the bridge answers. */
export const isBridgeMethod = (method: string): method is BridgeMethod => KNOWN.has(method);

/** A refusal as the page reads it (`{code, message}`). */
export interface Refusal {
  refuse: number;
  message: string;
}

// ── A tap of the user ────────────────────────────────────────────────────────

/** How long after the user touched the app a request counts as theirs (the wallet's own record, never the page's word). */
export const USER_ACTIVATION_MS = 5_000;

/** What a request may do as to the user: go ahead (`ask`: the user is asked first), be refused, or have its answer. */
export type TapOutcome = { go: true; ask: boolean } | Refusal | { answer: unknown };

/**
 * A request's rule as to the user (`tapped`: within `USER_ACTIVATION_MS` of a touch; `consented`: the user's yes kept
 * for this app, as the Connect sheet or an earlier ask left it): a payment, the app's chat and its page in the wallet
 * only on a tap; the address and notifications asked again only on a tap; a sign-in asked once, tap or not.
 */
export function tapRule(method: string, o: { tapped: boolean; consented: boolean }): TapOutcome {
  switch (method) {
    case "grain_pay":
      return o.tapped ? { go: true, ask: false } : { refuse: 4100, message: "a payment needs a tap of the user" };
    case "grain_chat_open":
      return o.tapped ? { go: true, ask: false } : { refuse: 4100, message: "opening the chat needs a tap of the user" };
    case "grain_manage_open":
      return o.tapped ? { go: true, ask: false } : { refuse: 4100, message: "opening the app's page needs a tap of the user" };
    case "grain_requestAddress":
      if (o.consented) return { go: true, ask: false };
      return o.tapped ? { go: true, ask: true } : { refuse: 4001, message: "the user has not shared the address: ask from a tap" };
    case "grain_notifications_allow":
      if (o.consented) return { answer: { allowed: true } };
      return o.tapped ? { go: true, ask: true } : { answer: { allowed: false } };
    case "grain_login":
      return { go: true, ask: !o.consented };
    case "grain_files_pick":
    case "grain_cloud_pick":
      return o.tapped ? { go: true, ask: true } : { refuse: 4100, message: "a picker opens only on a tap of the user" };
    case "grain_files_allow":
      return o.tapped ? { go: true, ask: true } : { refuse: 4100, message: "asking for more of the person's storage needs a tap of the user" };
    default:
      return { go: true, ask: false };
  }
}

// ── The manifest's permissions and the team ──────────────────────────────────

/** The permission bit (12-grains §2, `PERMISSIONS`) each method needs. */
const NEEDS: Partial<Record<BridgeMethod, number>> = {
  grain_storage_get: 1, grain_storage_set: 1, grain_storage_remove: 1, grain_storage_keys: 1,
  grain_files_list: 1, grain_files_put: 1, grain_files_pick: 1, grain_files_get: 1, grain_files_move: 1, grain_files_remove: 1,
  grain_files_usage: 1, grain_files_allow: 1,
  grain_relay_open: 2, grain_relay_send: 2, grain_relay_close: 2,
  grain_notifications_allow: 4,
  grain_requestAddress: 64,
};

/** Why the manifest's `permissions` do not let `method` through, or null. */
export function permissionRule(method: string, permissions: number): Refusal | null {
  const bit = NEEDS[method as BridgeMethod];
  if (bit === undefined || (permissions & bit) !== 0) return null;
  return { refuse: 4100, message: method === "grain_requestAddress" ? "the manifest does not ask for the address" : "the manifest does not ask for this" };
}

/** `grain_manage_open`'s rule once tapped: the app's page is for its team (`onTeam` by the registry; null when it
 *  cannot be read now). */
export function manageRule(onTeam: boolean | null): Refusal | null {
  if (onTeam === true) return null;
  return onTeam === false ? { refuse: 4100, message: "the app's page is for its team" } : { refuse: 5000, message: "the wallet cannot read the app's team now" };
}

// ── How often ────────────────────────────────────────────────────────────────

/** Requests a second and the burst a method may have; any other known method has `DEFAULT_BRIDGE_RATE`. */
export const BRIDGE_RATES: Readonly<Partial<Record<BridgeMethod, readonly [number, number]>>> = {
  grain_pay: [0.5, 1],
  grain_login: [1, 3],
  grain_scanQr: [0.5, 1],
  grain_share: [0.5, 2],
  grain_openLink: [1, 3],
  grain_storage_get: [100, 200],
  grain_storage_set: [50, 100],
  grain_storage_remove: [50, 100],
  grain_storage_keys: [20, 40],
  grain_relay_open: [1, 3],
  grain_notifications_allow: [0.5, 1],
  grain_chat_open: [0.5, 1],
  grain_manage_open: [0.5, 1],
  grain_files_put: [10, 20],
  grain_files_get: [20, 40],
  grain_files_pick: [0.5, 1],
  grain_files_allow: [0.5, 1],
  grain_cloud_pick: [0.5, 1],
  // Two signatures may come of one tap (`EvmDoor`).
  grain_evm_signTransaction: [0.5, 2],
  grain_evm_signTypedData: [0.5, 2],
  grain_evm_signMessage: [0.5, 2],
};

export const DEFAULT_BRIDGE_RATE = [20, 40] as const;

/**
 * A page's requests counted per method, a token bucket each. Only a method the bridge answers has a bucket: a name made
 * up by the page is `unsupported` and costs nothing to keep, so a page cannot grow the wallet's memory one name at a
 * time.
 */
export class BridgeLimiter {
  private readonly buckets = new Map<BridgeMethod, { tokens: number; at: number }>();

  /** Buckets kept: one per known method asked. */
  get size(): number {
    return this.buckets.size;
  }

  /** Count one request of `method` at `now` (ms). */
  take(method: string, now: number): "ok" | "rate_limited" | "unsupported" {
    if (!isBridgeMethod(method)) return "unsupported";
    const [rate, burst] = BRIDGE_RATES[method] ?? DEFAULT_BRIDGE_RATE;
    const b = this.buckets.get(method) ?? { tokens: burst, at: now };
    b.tokens = Math.min(burst, b.tokens + (Math.max(0, now - b.at) * rate) / 1000);
    b.at = now;
    this.buckets.set(method, b);
    if (b.tokens < 1) return "rate_limited";
    b.tokens -= 1;
    return "ok";
  }
}

// ── How long ─────────────────────────────────────────────────────────────────

/** The most a message between the page and the wallet carries, as JSON text (its length in UTF-16 units). */
export const BRIDGE_MESSAGE_MAX = 64 * 1024;

/** The answer to request `id` as the wallet posts it: `body` and the id, or in its place the error Saltix answers when
 *  that is over `BRIDGE_MESSAGE_MAX` (a value of storage escaped as JSON may be, a relay frame's hex may be). */
export function bridgeAnswer(id: number | string, body: { result: unknown } | { error: { code: number; message: string } }): string {
  const text = JSON.stringify({ ...body, id });
  return text.length <= BRIDGE_MESSAGE_MAX ? text : JSON.stringify({ id, error: { code: 5000, message: "the answer is over 64 KiB" } });
}

/** The event as the wallet posts it, or null when it is over `BRIDGE_MESSAGE_MAX`: Saltix drops it and says nothing.
 *  A relay frame arrives as hex, twice its size: one over about 32 KB never reaches the page. */
export function bridgeEvent(event: string, data: unknown): string | null {
  const text = JSON.stringify({ event, data });
  return text.length <= BRIDGE_MESSAGE_MAX ? text : null;
}

// ── Storage ──────────────────────────────────────────────────────────────────

export const STORAGE_MAX_KEY_BYTES = 128;
export const STORAGE_MAX_VALUE_BYTES = 60 * 1024;
export const STORAGE_MAX_GRAIN_BYTES = 1 << 20;

const utf8 = (text: string) => new TextEncoder().encode(text).length;

/**
 * Why a storage request (`get`, `set`, `remove`; `keys` takes nothing) is refused with what the app keeps now (`kept`),
 * or null: a key of 1 to 128 bytes without U+0000, a string value of at most 60 KiB, and at most 1 MiB of keys and values
 * in all.
 */
export function storageRule(op: "get" | "set" | "remove", params: { key?: unknown; value?: unknown }, kept: ReadonlyMap<string, string>): Refusal | null {
  const key = params.key;
  if (typeof key !== "string" || key.length === 0 || utf8(key) > STORAGE_MAX_KEY_BYTES || key.includes("\u0000")) {
    return { refuse: -32602, message: `key: 1 to ${STORAGE_MAX_KEY_BYTES} bytes` };
  }
  if (op !== "set") return null;
  const value = params.value;
  if (typeof value !== "string") return { refuse: -32602, message: "value: a string" };
  if (utf8(value) > STORAGE_MAX_VALUE_BYTES) return { refuse: -32602, message: `value: at most ${STORAGE_MAX_VALUE_BYTES} bytes` };
  let used = 0;
  for (const [k, v] of kept) if (k !== key) used += utf8(k) + utf8(v);
  if (used + utf8(key) + utf8(value) > STORAGE_MAX_GRAIN_BYTES) return { refuse: 4100, message: "the grain's storage holds at most 1 MiB" };
  return null;
}

// ── Files: the app's folder of the person's cloud (Saltix 65-cloud §7; bridge version 5) ──

/** A name of an entry, in UTF-8 bytes; a path's names and bytes (65-cloud §3, §7.1). */
export const FILE_NAME_MAX_BYTES = 255;
export const FILE_PATH_MAX_NAMES = 16;
export const FILE_PATH_MAX_BYTES = 1024;
/** The most a file holds: the relays' `FILE_MOST`, 2 GiB (09-relay §10.5.2). */
export const FILE_MAX_BYTES = 2 * 1024 ** 3;
/** What an app may hold of the person's storage with nothing asked (`FILES_UNASKED`, 65-cloud §7.2). */
export const FILES_UNASKED = 100 * 1024 ** 2;
/** The allowances the wallet's sheet offers, beside all that is left (65-cloud §7.2). */
export const FILE_ALLOWANCES: readonly number[] = [1, 2, 5].map((g) => g * 1024 ** 3);
/** A write's piece: its head (the write, 16 bytes, and the offset, 8 bytes big-endian) and its bytes (65-cloud §7.1). */
export const FILE_WRITE_HEAD = 16 + 8;
export const FILE_PIECE_MAX = 1 << 20;
/** A write nothing came to for this long is ended. */
export const FILE_WRITE_IDLE_MS = 10 * 60_000;
/** The entries of one page of a listing. */
export const FILES_PAGE = 256;
/** Where a page reads a file of its folder, and a file the person picked from the cloud, at its own origin. */
export const FILES_PATH = "/.well-known/saltix-files/";
export const CLOUD_PATH = "/.well-known/saltix-cloud/";
/** Bridge 5's codes: nothing stands at that path; the person's storage has no room for it (65-cloud §7.1). */
export const NOTHING_AT_PATH = 4404;
export const STORAGE_FULL = 4507;

/** Why a name is no name of an entry, as every reader says it (65-cloud §3). */
export type NameRefusal = "empty" | "long" | "dots" | "slash" | "nfc" | "char";
/** Why a text is no path of the app's folder: empty or too long, too many names, or its first refused name's reason. */
export type PathRefusal = "path" | "names" | NameRefusal;

/** The Unicode format characters (Cf) as of 15.1: the protocol's fixed list (19-connect §3), as `@saltix/grain-server`'s
 *  `refusedChar` holds it — a test holds the two to one answer for every code point —, so that no reader's Unicode
 *  tables decide. */
const FORMAT: readonly (readonly [number, number])[] = [
  [0x00ad, 0x00ad], [0x0600, 0x0605], [0x061c, 0x061c], [0x06dd, 0x06dd], [0x070f, 0x070f], [0x0890, 0x0891],
  [0x08e2, 0x08e2], [0x180e, 0x180e], [0x200b, 0x200f], [0x202a, 0x202e], [0x2060, 0x2064], [0x2066, 0x206f],
  [0xfeff, 0xfeff], [0xfff9, 0xfffb], [0x110bd, 0x110bd], [0x110cd, 0x110cd], [0x13430, 0x1343f], [0x1bca0, 0x1bca3],
  [0x1d173, 0x1d17a], [0xe0001, 0xe0001], [0xe0020, 0xe007f],
];

/** Whether the text rule of names refuses the code point: Unicode's Cc, its Cf as of 15.1, the line and paragraph
 *  separators. */
export function nameCharRefused(code: number): boolean {
  return code <= 0x1f || (code >= 0x7f && code <= 0x9f) || code === 0x2028 || code === 0x2029 || FORMAT.some(([lo, hi]) => code >= lo && code <= hi);
}

/**
 * Why `name` is no name of an entry, or null where it is one (65-cloud §3): 1–255 bytes of UTF-8 in NFC, no character
 * the text rule of names refuses (`nameCharRefused`), no "/" or a backslash, not "." or "..". Held to
 * `vectors/cloud-names-v1.json`, which the chain's formats write.
 */
export function fileNameRefusal(name: string): NameRefusal | null {
  if (name.length === 0) return "empty";
  if (utf8(name) > FILE_NAME_MAX_BYTES) return "long";
  if (name === "." || name === "..") return "dots";
  if (name.includes("/") || name.includes("\\")) return "slash";
  if (name.normalize("NFC") !== name) return "nfc";
  for (const c of name) if (nameCharRefused(c.codePointAt(0)!)) return "char";
  return null;
}

/** Why `path` is no path of the app's folder, or null (65-cloud §7.1): 1 to 16 names joined by `/`, at most 1 024
 *  bytes. */
export function filePathRefusal(path: string): PathRefusal | null {
  if (path.length === 0 || utf8(path) > FILE_PATH_MAX_BYTES) return "path";
  const names = path.split("/");
  if (names.length > FILE_PATH_MAX_NAMES) return "names";
  for (const name of names) {
    const why = fileNameRefusal(name);
    if (why) return why;
  }
  return null;
}

/** The names of a path of the app's folder, or the refusal the page gets. What a page sends is held as it is:
 *  `@saltix/grain` puts a path in NFC before it sends it. */
export function filePath(path: unknown): { names: string[] } | Refusal {
  if (typeof path !== "string") return { refuse: -32602, message: "path: a text" };
  const why = filePathRefusal(path);
  if (why === "path") return { refuse: -32602, message: `path: 1 to ${FILE_PATH_MAX_BYTES} bytes` };
  if (why === "names") return { refuse: -32602, message: `path: at most ${FILE_PATH_MAX_NAMES} names` };
  if (why) return { refuse: -32602, message: `path: a name is refused (${why})` };
  return { names: path.split("/") };
}

/** What the app's folder and the person's storage hold, as `grain_files_put` is judged against them. */
export interface FilesRoom {
  /** The bytes of the app's folder, with what the writes open now add to it: each is counted from its opening. */
  used: number;
  /** The app's allowance: `FILES_UNASKED`, or what the person allowed. */
  allowance: number;
  /** What the person's storage has room for now, beside those writes. */
  free: number;
}

/**
 * Why `grain_files_put {path, size, type}` is refused, or null (65-cloud §7.1, §7.2): a path, 1 byte to 2 GiB, a media
 * type of at most 127 bytes where one is given; `4100` with `needs` past the app's allowance (counting what the file it
 * writes over held, `replaced`), `4507` past the person's storage.
 */
export function filePutRule(params: { path?: unknown; size?: unknown; type?: unknown }, room: FilesRoom, replaced = 0): (Refusal & { needs?: number }) | null {
  const path = filePath(params.path);
  if ("refuse" in path) return path;
  const size = params.size;
  if (typeof size !== "number" || !Number.isSafeInteger(size) || size < 1 || size > FILE_MAX_BYTES) {
    return { refuse: -32602, message: "size: 1 byte to 2 GiB" };
  }
  const type = params.type;
  if (type !== undefined && (typeof type !== "string" || !/^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/i.test(type) || type.length > 127)) {
    return { refuse: -32602, message: "type: a media type, at most 127 bytes" };
  }
  const after = room.used - replaced + size;
  if (after > room.allowance) return { refuse: 4100, message: "past the app's allowance: grain.files.allow asks the person for more", needs: after - room.allowance };
  if (size - replaced > room.free) return { refuse: STORAGE_FULL, message: "the person's storage has no room for it" };
  return null;
}

/** `grain_files_move {from, to}`'s rule: two paths, and never a folder into itself. */
export function fileMoveRule(params: { from?: unknown; to?: unknown }): Refusal | null {
  for (const p of [params.from, params.to]) {
    const path = filePath(p);
    if ("refuse" in path) return path;
  }
  const from = params.from as string, to = params.to as string;
  if (to === from || to.startsWith(from + "/")) return { refuse: -32602, message: "to: neither the entry itself nor inside it" };
  return null;
}

/** A write's piece as the wallet reads the binary message a page posts (65-cloud §7.1). */
export interface WritePiece {
  /** The write `grain_files_put` gave, 32 lowercase hex characters. */
  write: string;
  offset: number;
  bytes: Uint8Array;
}

/** A binary message read as a write's piece, or why it is none: its head whole, and 1 byte to 1 MiB after it. */
export function readWritePiece(message: Uint8Array): WritePiece | Refusal {
  if (message.length <= FILE_WRITE_HEAD || message.length > FILE_WRITE_HEAD + FILE_PIECE_MAX) {
    return { refuse: -32602, message: "a piece: its head and 1 byte to 1 MiB" };
  }
  const view = new DataView(message.buffer, message.byteOffset, message.byteLength);
  const offset = view.getBigUint64(16);
  if (offset > BigInt(FILE_MAX_BYTES)) return { refuse: -32602, message: "a piece's offset is past any file" };
  const write = Array.from(message.subarray(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
  return { write, offset: Number(offset), bytes: message.subarray(FILE_WRITE_HEAD) };
}

/** Why a piece of an open write (its `size`, and `next`, the offset it holds up to) is refused, or null: in order, within
 *  the size. A refused piece ends its write; a piece of no open write (`open` undefined) is refused. */
export function writePieceRule(open: { size: number; next: number } | undefined, piece: WritePiece): Refusal | null {
  if (!open) return { refuse: -32602, message: "no such write: it ended, or it was never opened" };
  if (piece.offset !== open.next) return { refuse: -32602, message: `a piece out of order: ${open.next} expected` };
  if (piece.offset + piece.bytes.length > open.size) return { refuse: -32602, message: "a piece past the file's size" };
  return null;
}

/** An entry of the app's folder as a listing gives it (65-cloud §7.1). */
export interface FolderEntry {
  path: string;
  kind: "file" | "folder";
  size: number;
  type: string;
  modified: number;
  here: boolean;
  kept: "kept" | "sending" | "waiting" | "quota";
}

/**
 * The app's folder as the wallet keeps it (65-cloud §7.1, §7.2), its bytes in memory: what the simulator plays, by the
 * rules above, as Saltix's own folder does. Every method answers its result or the refusal the page gets.
 */
export class AppFolder {
  private readonly entries = new Map<string, { kind: "file" | "folder"; bytes: Uint8Array; type: string; modified: number }>();
  private readonly writes = new Map<string, { path: string; size: number; type: string; next: number; parts: Uint8Array[]; at: number }>();
  /** What the person allowed the app; `FILES_UNASKED` until they allow more. */
  allowance = FILES_UNASKED;

  /** `free`: what the person's storage has room for beside this folder. */
  constructor(private readonly free: () => number = () => 5 * 1024 ** 3) {}

  /** The bytes the folder holds. */
  get used(): number {
    let n = 0;
    for (const e of this.entries.values()) n += e.bytes.length;
    return n;
  }

  usage(): { used: number; allowance: number; room: number } {
    const used = this.used;
    return { used, allowance: this.allowance, room: Math.max(0, Math.min(this.allowance - used, this.free()) - this.opened()) };
  }

  /** What the writes open now add to the folder as they end, but those at `path`: each is counted from its opening, or of
   *  several opened at once every one would pass as the only one; of two at one path the larger. */
  private opened(path?: string): number {
    const at = new Map<string, number>();
    for (const open of this.writes.values()) if (open.path !== path) at.set(open.path, Math.max(open.size, at.get(open.path) ?? 0));
    let n = 0;
    for (const [one, size] of at) n += size - (this.entries.get(one)?.bytes.length ?? 0);
    return n;
  }

  /** A folder's entries, by name, a page of `FILES_PAGE` at a time after the name `after`. */
  list(params: { path?: unknown; after?: unknown }): { files: FolderEntry[]; next: string | null } | Refusal {
    let base = "";
    if (params.path !== undefined) {
      const p = filePath(params.path);
      if ("refuse" in p) return p;
      if (this.entries.get(params.path as string)?.kind !== "folder") return { refuse: NOTHING_AT_PATH, message: "no folder stands at that path" };
      base = (params.path as string) + "/";
    }
    const after = typeof params.after === "string" ? params.after : null;
    const names = [...this.entries.keys()].filter((k) => k.startsWith(base) && !k.slice(base.length).includes("/")).sort();
    const from = after === null ? 0 : names.findIndex((k) => k > base + after);
    const page = from < 0 ? [] : names.slice(from, from + FILES_PAGE);
    const files = page.map((path) => {
      const e = this.entries.get(path)!;
      return { path, kind: e.kind, size: e.bytes.length, type: e.type, modified: e.modified, here: true, kept: "kept" as const };
    });
    const last = page[page.length - 1];
    return { files, next: from >= 0 && from + FILES_PAGE < names.length && last ? last.slice(base.length) : null };
  }

  /** Open a write: refused as `filePutRule` says, or the write's 16 bytes in hex. */
  put(params: { path?: unknown; size?: unknown; type?: unknown }, now: number): { write: string } | (Refusal & { needs?: number }) {
    const at = this.entries.get(params.path as string);
    if (at?.kind === "folder") return { refuse: -32602, message: "path: a folder stands there" };
    this.expire(now);
    const opened = this.opened(params.path as string);
    const refused = filePutRule(params, { used: this.used + opened, allowance: this.allowance, free: this.free() - opened }, at?.bytes.length ?? 0);
    if (refused) return refused;
    const names = (params.path as string).split("/");
    for (let i = 1; i < names.length; i++) {
      if (this.entries.get(names.slice(0, i).join("/"))?.kind === "file") return { refuse: -32602, message: "path: a file stands where a folder would" };
    }
    const id = new Uint8Array(16);
    globalThis.crypto.getRandomValues(id);
    const write = Array.from(id, (b) => b.toString(16).padStart(2, "0")).join("");
    this.writes.set(write, { path: params.path as string, size: params.size as number, type: typeof params.type === "string" ? params.type : "application/octet-stream", next: 0, parts: [], at: now });
    return { write };
  }

  /** A piece of an open write, as its binary message; the file stands once its last piece is in. A refused piece ends
   *  its write. */
  piece(message: Uint8Array, now: number): { path: string; done: boolean } | Refusal {
    this.expire(now);
    const piece = readWritePiece(message);
    if ("refuse" in piece) return piece;
    const open = this.writes.get(piece.write);
    const refused = writePieceRule(open, piece);
    if (refused) {
      this.writes.delete(piece.write);
      return refused;
    }
    open!.parts.push(piece.bytes.slice());
    open!.next += piece.bytes.length;
    open!.at = now;
    if (open!.next < open!.size) return { path: open!.path, done: false };
    this.writes.delete(piece.write);
    const bytes = new Uint8Array(open!.size);
    let at = 0;
    for (const part of open!.parts) {
      bytes.set(part, at);
      at += part.length;
    }
    this.stand(open!.path, bytes, open!.type, now);
    return { path: open!.path, done: true };
  }

  /** A file the person picked, put into the folder at `path` by the wallet itself (`grain_files_pick`): the same rule
   *  as a page's write, its bytes whole. */
  place(path: string, bytes: Uint8Array, type: string, now: number): FolderEntry | Refusal {
    const opened = this.put({ path, size: bytes.length, type }, now);
    if ("refuse" in opened) return opened;
    const write = this.writes.get(opened.write)!;
    write.parts.push(bytes.slice());
    write.next = bytes.length;
    this.writes.delete(opened.write);
    this.stand(write.path, bytes, write.type, now);
    return { path, kind: "file", size: bytes.length, type: write.type, modified: now, here: true, kept: "kept" };
  }

  /** A file standing at `path`, its folders made. */
  private stand(path: string, bytes: Uint8Array, type: string, now: number): void {
    const names = path.split("/");
    for (let i = 1; i < names.length; i++) {
      const folder = names.slice(0, i).join("/");
      if (!this.entries.has(folder)) this.entries.set(folder, { kind: "folder", bytes: new Uint8Array(0), type: "", modified: now });
    }
    this.entries.set(path, { kind: "file", bytes, type, modified: now });
  }

  /** Writes nothing came to for `FILE_WRITE_IDLE_MS` are ended. */
  expire(now: number): void {
    for (const [w, open] of this.writes) if (now - open.at > FILE_WRITE_IDLE_MS) this.writes.delete(w);
  }

  /** The file's bytes and type, or null: what the reserved path serves. */
  read(path: string): { bytes: Uint8Array; type: string } | null {
    const e = this.entries.get(path);
    return e?.kind === "file" ? { bytes: e.bytes, type: e.type } : null;
  }

  get(params: { path?: unknown }): { here: true } | Refusal {
    const p = filePath(params.path);
    if ("refuse" in p) return p;
    return this.read(params.path as string) ? { here: true } : { refuse: NOTHING_AT_PATH, message: "nothing stands at that path" };
  }

  move(params: { from?: unknown; to?: unknown }, now: number): null | Refusal {
    const refused = fileMoveRule(params);
    if (refused) return refused;
    const from = params.from as string, to = params.to as string;
    if (!this.entries.has(from)) return { refuse: NOTHING_AT_PATH, message: "nothing stands at that path" };
    if (this.entries.has(to)) return { refuse: -32602, message: "to: something stands there" };
    const parent = to.includes("/") ? to.slice(0, to.lastIndexOf("/")) : null;
    if (parent !== null && this.entries.get(parent)?.kind !== "folder") return { refuse: NOTHING_AT_PATH, message: "to: no folder stands where it would go" };
    for (const [k, e] of [...this.entries]) {
      if (k === from || k.startsWith(from + "/")) {
        this.entries.delete(k);
        this.entries.set(to + k.slice(from.length), k === from ? { ...e, modified: now } : e);
      }
    }
    return null;
  }

  remove(params: { path?: unknown }): null | Refusal {
    const p = filePath(params.path);
    if ("refuse" in p) return p;
    const path = params.path as string;
    if (!this.entries.has(path)) return { refuse: NOTHING_AT_PATH, message: "nothing stands at that path" };
    for (const k of [...this.entries.keys()]) if (k === path || k.startsWith(path + "/")) this.entries.delete(k);
    return null;
  }

  /** The person's answer to `grain_files_allow`: one of `FILE_ALLOWANCES`, or all that is left (`all`). */
  allow(choice: number | "all"): { allowance: number } {
    this.allowance = choice === "all" ? this.used + this.free() : Math.max(this.allowance, choice);
    return { allowance: this.allowance };
  }
}

/** A `Range` header's one span of a file of `size` bytes (RFC 9110 §14.1.2), or null where it asks none the wallet
 *  serves: the reserved path answers it with 206. */
export function byteRange(header: string | null | undefined, size: number): { start: number; end: number } | null {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header?.trim() ?? "");
  if (!m || (m[1] === "" && m[2] === "")) return null;
  if (m[1] === "") {
    const n = Math.min(Number(m[2]), size);
    return n > 0 ? { start: size - n, end: size - 1 } : null;
  }
  const start = Number(m[1]);
  const end = m[2] === "" ? size - 1 : Math.min(Number(m[2]), size - 1);
  // The end is below the size, so a start up to it is within the file.
  return start <= end ? { start, end } : null;
}

/** Where the simulator hands a development server what the page asks of its folder, and a file the person picked. */
export const DEV_FILES = "/_simulator/files";
export const DEV_PIECE = "/_simulator/files/piece";
export const DEV_PICKED = "/_simulator/cloud";
/** Where the simulator puts a file the person picked into the app's folder (`?path=&type=`). */
export const DEV_PLACE = "/_simulator/files/place";

/** A request to a development server, and its answer, with nothing of Node's own: `grain dev` and `npm run dev` adapt
 *  them in a few lines each. */
export interface DevRequest {
  method: string;
  /** The path, query and all, as the request named it. */
  url: string;
  body?: Uint8Array;
  range?: string | null;
}
export interface DevAnswer {
  status: number;
  headers: Record<string, string>;
  body: Uint8Array | string;
}

/**
 * The person's cloud as a development server plays it for the simulator (65-cloud §7): the app's folder
 * (`AppFolder`), each file the person picked from their cloud by a token, and the two reserved paths the page reads them
 * at — `200` with the file's type, `206` to a `Range`, `404` where nothing stands. Kept in memory while the server runs.
 */
export class DevFiles {
  readonly folder = new AppFolder();
  private readonly picked = new Map<string, { bytes: Uint8Array; type: string }>();

  /** The answer to a request it serves, or null for any other. */
  answer(req: DevRequest, now: number): DevAnswer | null {
    const url = new URL(req.url, "http://dev.invalid");
    const json = (body: unknown): DevAnswer => ({ status: 200, headers: { "content-type": "application/json", "cache-control": "no-store" }, body: JSON.stringify(body) });
    const answered = (r: unknown) => (r !== null && typeof r === "object" && "refuse" in r
      ? json({ error: { code: (r as Refusal).refuse, message: (r as Refusal).message, ...("needs" in r ? { data: { needs: (r as { needs: number }).needs } } : {}) } })
      : json({ result: r }));
    if (req.method === "POST" && url.pathname === DEV_FILES) {
      let asked: { method?: unknown; params?: Record<string, unknown> };
      try {
        asked = JSON.parse(new TextDecoder().decode(req.body ?? new Uint8Array(0))) as typeof asked;
      } catch {
        return { status: 400, headers: {}, body: "JSON" };
      }
      const params = asked.params ?? {};
      switch (asked.method) {
        case "grain_files_list": return answered(this.folder.list(params));
        case "grain_files_put": return answered(this.folder.put(params, now));
        case "grain_files_get": return answered(this.folder.get(params));
        case "grain_files_move": return answered(this.folder.move(params, now));
        case "grain_files_remove": return answered(this.folder.remove(params));
        case "grain_files_usage": return answered(this.folder.usage());
        case "grain_files_allow": return answered(this.folder.allow(params.choice === "all" ? "all" : Number(params.choice)));
        default: return answered({ refuse: 4200, message: `unsupported method ${String(asked.method)}` });
      }
    }
    if (req.method === "POST" && url.pathname === DEV_PIECE) return answered(this.folder.piece(req.body ?? new Uint8Array(0), now));
    if (req.method === "POST" && url.pathname === DEV_PLACE) {
      return answered(this.folder.place(url.searchParams.get("path") ?? "", req.body ?? new Uint8Array(0), url.searchParams.get("type") || "application/octet-stream", now));
    }
    if (req.method === "POST" && url.pathname === DEV_PICKED) {
      const id = new Uint8Array(16);
      globalThis.crypto.getRandomValues(id);
      const token = Array.from(id, (b) => b.toString(16).padStart(2, "0")).join("");
      this.picked.set(token, { bytes: req.body ?? new Uint8Array(0), type: url.searchParams.get("type") || "application/octet-stream" });
      return json({ result: { token } });
    }
    if (req.method !== "GET" && req.method !== "HEAD") return null;
    let file: { bytes: Uint8Array; type: string } | null | undefined;
    if (url.pathname.startsWith(FILES_PATH)) {
      let path: string;
      try {
        path = url.pathname.slice(FILES_PATH.length).split("/").map(decodeURIComponent).join("/");
      } catch {
        return { status: 404, headers: {}, body: "" };
      }
      file = this.folder.read(path);
    } else if (url.pathname.startsWith(CLOUD_PATH)) {
      file = this.picked.get(decodeURIComponent(url.pathname.slice(CLOUD_PATH.length)));
    } else return null;
    if (!file) return { status: 404, headers: { "cache-control": "no-store" }, body: "" };
    const headers = { "content-type": file.type, "cache-control": "no-store", "accept-ranges": "bytes" };
    const range = byteRange(req.range, file.bytes.length);
    if (!range) return { status: 200, headers, body: file.bytes };
    return {
      status: 206,
      headers: { ...headers, "content-range": `bytes ${range.start}-${range.end}/${file.bytes.length}` },
      body: file.bytes.subarray(range.start, range.end + 1),
    };
  }
}

/** The address of a file of the app's folder at the page's origin: `FILES_PATH` and each name percent-encoded. */
export const filesUrl = (path: string): string => FILES_PATH + path.split("/").map(encodeURIComponent).join("/");

// ── The person's key on other EVM networks ───────────────────────────────────

/** Where a sealed app names the networks it asks signatures on, at its bundle's root (70-evm-for-apps §8). */
export const EVM_DECLARED_IN = "evm.json";
/** How long after a signature given to a tap the app may ask for the next one with no tap (§6.4). */
export const EVM_NEXT_MS = 15_000;

/** What a request of a signature is, as the judge names it. */
export type EvmKind = "transaction" | "typed_data" | "message";
export const EVM_KINDS: Readonly<Record<string, EvmKind>> = {
  grain_evm_signTransaction: "transaction", grain_evm_signTypedData: "typed_data", grain_evm_signMessage: "message",
};

/** A network of the wallet's table. */
export interface EvmNetwork {
  id: number;
  name: string;
  coin: string;
  decimals: number;
  test: boolean;
}

/** An address of the account's as the wallet keeps it: `signer` null where nothing here holds its key. */
export interface EvmKept {
  address: string;
  signer: "phone" | "keystone" | null;
  retired?: boolean;
}

/** A request with who asks it, as the judge takes it: read for the sheet, then signed as it was read. */
export interface EvmAsked {
  door: { declared: readonly number[]; agreed: readonly number[]; hosts: readonly string[]; accounts: readonly EvmKept[] };
  kind: EvmKind;
  request: unknown;
}

/** A request as the judge read it: what a sheet shows (§6). */
export interface EvmReading {
  from: EvmKept;
  network: EvmNetwork | null;
  class: string;
  action: Record<string, unknown>;
  /** Why the person says a second yes, none where one is enough. */
  second: string[];
  digest: string;
  fee?: { raw: string; written: string; symbol: string };
  details: Record<string, unknown> | null;
}

/** What `EvmDoor` asks of the wallet it stands in front of. */
export interface EvmWalletSide {
  /** The judge: the chain's client's request `evm` (`{is: "read", …}`), which reads, refuses and signs. */
  judge(ask: Record<string, unknown>): unknown;
  /** The account's addresses, the one in use first; none where it has none. */
  accounts(): readonly EvmKept[];
  /** Whether an address would be made once the person agrees, where the account has none yet. */
  makes(): boolean;
  /** The networks the person agreed to for the app. */
  agreed(): readonly number[];
  /** The row of the person's agreement, alone: every network they have agreed to now, whether or not the account turned
   *  out to have an address; null where they declined. A `GrainError` is the wallet's own refusal, told as it is. */
  agree(networks: readonly EvmNetwork[]): Promise<readonly number[] | null>;
  /** The request before the person until it is answered: what the page is given, null where they declined. A `GrainError`
   *  is the wallet's own refusal, told as it is; any other throw is a wallet that failed, whose signature may exist. */
  sign(asked: EvmAsked, reading: EvmReading): Promise<unknown | null>;
}

/** A refusal with the word a page reads in its `data.why`. */
export interface EvmRefusal extends Refusal {
  why?: string;
}
/** What a page is told of its request. */
export type EvmAnswer = { answer: unknown } | EvmRefusal;
/** A wallet's own refusal, as the page is told it. */
const refusalOf = ({ code, message, data }: GrainError): EvmRefusal => ({ refuse: code, message, ...(typeof data?.why === "string" ? { why: data.why } : {}) });

/**
 * An app's requests of the person's key on other EVM networks (70-evm-for-apps §5–§7), one for an app's run: as Saltix's
 * own door plays it. What a request says and what is never signed are the judge's answers; the door's own are the tap,
 * the one request that may follow a signature with none (`EVM_NEXT_MS`), and that one is before the person at a time.
 */
export class EvmDoor {
  private follows = 0;
  private asking = false;

  /** `declared`: what the judge read of the app's `evm.json`; null for a hosted app, or one without it. `hosts`: those
   *  the app may ask a sign-in for, its own and its `connect`'s. */
  constructor(
    private readonly declared: { chains: readonly number[]; known: readonly EvmNetwork[] } | null,
    private readonly hosts: readonly string[],
    private readonly wallet: EvmWalletSide,
    private readonly now: () => number = Date.now,
  ) {}

  private door(agreed = this.wallet.agreed()): EvmAsked["door"] {
    return { declared: this.declared?.chains ?? [], agreed, hosts: this.hosts, accounts: this.wallet.accounts() };
  }

  /** What the page is told of the account, by `grain_evm_account` and the event `evm`: nothing is asked of the person. */
  account(agreed?: readonly number[]): unknown {
    return this.wallet.judge({ is: "account", door: this.door(agreed) });
  }

  /** `grain_evm_account {ask: true}`: the person is asked, on a tap, for what the app declares and they have not agreed
   *  to; an app that has a part of it is answered with that part otherwise. */
  async request(tapped: boolean): Promise<EvmAnswer> {
    const agreed = this.wallet.agreed();
    const missing = (this.declared?.known ?? []).filter((n) => !agreed.includes(n.id));
    if (missing.length === 0) return { answer: this.account() };
    // Nothing to agree to: there is no address, and none can be made here.
    if (this.wallet.accounts().length === 0 && !this.wallet.makes()) return { answer: this.account([...agreed, ...missing.map((n) => n.id)]) };
    if (!tapped) return agreed.length > 0 ? { answer: this.account() } : { refuse: 4100, why: "no_tap", message: "asking for the address needs a tap of the user" };
    try {
      const now = await this.wallet.agree(missing);
      if (!now && agreed.length === 0) return { refuse: 4001, message: "the user declined" };
      return { answer: this.account(now ?? agreed) };
    } catch (e) {
      if (e instanceof GrainError) return refusalOf(e);
      throw e;
    }
  }

  /** A request of a signature: refused by the judge's rules first, then by the door's. */
  async sign(kind: EvmKind, request: unknown, tapped: boolean): Promise<EvmAnswer> {
    const asked: EvmAsked = { door: this.door(), kind, request };
    const read = this.wallet.judge({ is: "read", ...asked }) as { read: EvmReading } | { refused: { code: number; why: string; message: string } };
    if ("refused" in read) return { refuse: read.refused.code, why: read.refused.why, message: read.refused.message };
    if (this.asking) return { refuse: 4290, why: "busy", message: "another request is before the user" };
    const may = tapped || this.now() <= this.follows;
    // One request a signature given to a tap, whatever comes of it.
    this.follows = 0;
    if (!may) return { refuse: 4100, why: "no_tap", message: "a signature needs a tap of the user" };
    this.asking = true;
    try {
      const answer = await this.wallet.sign(asked, read.read);
      if (answer === null) return { refuse: 4001, message: "the user declined" };
      if (tapped) this.follows = this.now() + EVM_NEXT_MS;
      return { answer };
    } catch (e) {
      return e instanceof GrainError ? refusalOf(e) : { refuse: 5000, message: "the wallet could not sign: ask again with the same nonce" };
    } finally {
      this.asking = false;
    }
  }
}

// ── A development wallet ─────────────────────────────────────────────────────

/** Where a development server serves the chain's client's module: the simulator reads and signs for other EVM networks by
 *  the very rules Saltix does. */
export const DEV_CLIENT = "/_simulator/client.wasm";

/**
 * Where a development wallet opens a grain's first page, from its manifest loaded at `manifestUrl`: a hosted grain at its
 * `url`; a sealed grain at its `start` page from the root of the bundle, which Saltix serves at the grain's own origin
 * (`https://<slug>.grain.invalid/<start>`) and a development server (`grain dev`) at the root of its own origin, where
 * it serves `public/` (the bundle's files); null for a chat-only grain, which has no page. Never relative to the
 * manifest's own path (`/.well-known/`), where no page is.
 */
export function devPageUrl(entry: { hosted?: { url: string }; sealed?: { start: string }; chat?: unknown }, manifestUrl: string): string | null {
  if (entry.hosted) return entry.hosted.url;
  if (entry.sealed) return new URL(entry.sealed.start.replace(/^\/+/, ""), new URL("/", manifestUrl)).href;
  return null;
}
