// A page's request that a wallet sign for its person on another EVM network, and the way to it (Saltix
// 70-evm-for-apps §10): a code of the page's own for each request, read by the wallet's camera or carried by the link of
// the phone the page is on, and an answer at the page's slot of a relay. The forms are Salarium's `connect::ask`'s, byte
// for byte vectors/connect-ask-v1.json. What a request says, whether it may be asked and what the person is shown are
// the wallet's alone: nothing here reads a transaction.
import { Reader, Writer, concat, derive } from "@saltix/grain-server/web";
import { b64url, equal } from "./codec.js";
import { LINK_PREFIX, OFFER_SCHEME, appLink } from "./offer.js";
import { openLinkPayload, sealLinkPayload } from "./seal.js";

/** A code's text starts so: Connect's scheme, so that a wallet's link and its camera take it where they take an offer. */
export const ASK_PREFIX = `${OFFER_SCHEME}:ask:1:`;
export const REQUEST_DOMAIN = "Salarium page request v1";
export const REQUEST_VERSION = 1;
/** An `AskRead`'s first byte. */
export const READ_TAG = 8;
/** An `AskPart`'s first byte. */
export const PART_TAG = 9;
/** How long a request may be answered, from its `at` to its `until`. */
export const REQUEST_LIFE_MS = 10 * 60_000;
/** What a part holds at most: with its own bytes and its seal, written in base64url, it is within a delivery (8 KiB). */
export const PART_BYTES = 6_000;
/** The parts of one request or one answer, at most. */
export const PARTS_MOST = 34;
/** The longest request a page asks, bytes of its JSON: with what is signed around it, and with the answer made of it, it is
 *  within `PARTS_MOST` parts. The longest data Saltix signs, 64 KiB, is 131 072 of them. */
export const REQUEST_MOST = 200_000;
/** The networks one request names, at most. */
export const CHAINS_MOST = 16;
/** The longest request a link carries: a browser hands the link to the app in one message of the system's, whose room
 *  others share —, and the answer made of it is within the eight payloads a relay holds for a page that is behind the
 *  wallet. A longer one the page hands over itself, for as long as its browser lets it run there. */
export const LINK_REQUEST_MOST = 45_000;

/** What is asked: the address on `chains` with leave to ask for signatures there, or one signature — the calls of a
 *  mini-app's bridge, their requests as JSON. */
export type PageAsk =
  | { is: "account"; chains: readonly number[] }
  | { is: "transaction" | "typed_data" | "message"; request: string };

/** Where the page waits for one request's answer. */
export interface AskSlot {
  /** The node key of the relay that holds the slot. */
  relay: Uint8Array;
  /** The slot, opened for this request alone. */
  sid: Uint8Array;
  /** `Q`: an X25519 key of this request, which payloads to the slot are sealed to. */
  boxKey: Uint8Array;
  origin: string;
}

export interface PageRequest {
  sid: Uint8Array;
  origin: string;
  /** `P`: the page's Ed25519 key for this origin in this browser. The person's yes is given to it. */
  key: Uint8Array;
  /** When it was asked, and until when it may be answered, Unix ms. */
  at: number;
  until: number;
  ask: PageAsk;
}

/** "A wallet read the code": where the page hands the request over, and the key it is sealed to. */
export interface AskRead {
  at: number;
  relay: Uint8Array;
  sid: Uint8Array;
  key: Uint8Array;
}

/** A piece of a message longer than a delivery: a request's on its way to the wallet, an answer's on its way back. */
export interface AskPart {
  index: number;
  count: number;
  bytes: Uint8Array;
}

const KINDS = ["account", "transaction", "typed_data", "message"] as const;

/** The code's text: what a QR code holds, and with the request, signed, what a link does. */
export function askText(slot: AskSlot, request: Uint8Array | null = null): string {
  const values = [slot.relay, slot.sid, slot.boxKey, new TextEncoder().encode(slot.origin), ...(request ? [request] : [])];
  return ASK_PREFIX + values.map(b64url).join(":");
}

/** Whether a code's links carry the request: one longer is read off this screen by a phone, which this page hands it to. */
export const fitsLink = (signed: Uint8Array): boolean => signed.length <= LINK_REQUEST_MOST;

/** The links of a code: the one that opens Saltix from anywhere, and the one that opens it on this device and keeps the
 *  page. Both carry the request, since a page behind the wallet hands nothing over. */
export function askLinks(slot: AskSlot, signed: Uint8Array, userAgent: string): { link: string; app: string } {
  const text = askText(slot, fitsLink(signed) ? signed : null);
  return { link: LINK_PREFIX + text, app: appLink(text, userAgent) };
}

function encodeRequest(r: PageRequest): Uint8Array {
  const w = new Writer().u8(REQUEST_VERSION).fixed(r.sid, 32).string(r.origin).fixed(r.key, 32).u64(r.at).u64(r.until).u8(KINDS.indexOf(r.ask.is));
  if (r.ask.is !== "account") return w.string(r.ask.request).done();
  w.u32(r.ask.chains.length);
  for (const chain of r.ask.chains) w.u64(chain);
  return w.done();
}

/** A request under its page's signature: what the wallet is given. */
export async function signRequest(r: PageRequest, sign: (message: Uint8Array) => Promise<Uint8Array>): Promise<Uint8Array> {
  const bytes = encodeRequest(r);
  const signature = await sign(derive(REQUEST_DOMAIN, bytes));
  if (signature.length !== 64) throw new TypeError("an Ed25519 signature is 64 bytes");
  return concat(bytes, signature);
}

/** What came to the page's slot, opened with its key: null for what is not of this exchange — anyone who saw the code can
 *  deliver to it. */
export function openAsk(secret: Uint8Array, slot: AskSlot, payload: Uint8Array): { read: AskRead } | { part: AskPart } | null {
  const plain = openLinkPayload(secret, slot.sid, slot.boxKey, payload);
  if (!plain) return null;
  try {
    const r = new Reader(plain);
    const tag = r.u8();
    if (tag === READ_TAG) {
      const read = { at: Number(r.u64()), relay: r.fixed(32), sid: r.fixed(32), key: r.fixed(32) };
      r.end();
      return { read };
    }
    if (tag !== PART_TAG) return null;
    const part = { index: r.u8(), count: r.u8(), bytes: r.fixed(r.u32()) };
    r.end();
    return { part };
  } catch {
    return null;
  }
}

/** `message` in parts: none of a message longer than `PARTS_MOST` of them, or of an empty one. */
export function cut(message: Uint8Array): Uint8Array[] | null {
  const count = Math.ceil(message.length / PART_BYTES);
  if (count < 1 || count > PARTS_MOST) return null;
  return Array.from({ length: count }, (_, index) =>
    new Writer().u8(PART_TAG).u8(index).u8(count).bytes(message.slice(index * PART_BYTES, (index + 1) * PART_BYTES)).done());
}

/** A part sealed for the wallet that read the code. */
export const sealBack = (slot: AskSlot, read: AskRead, part: Uint8Array, oneTime?: Uint8Array): Uint8Array =>
  sealLinkPayload(read.key, read.sid, slot.boxKey, part, oneTime);

/** A message as its parts come, in any order and as often as a relay hands them. A part of another message than the one
 *  under way begins that one: whoever saw the code can send a part, and must not hold the wallet's answer back with it. */
export class Gathered {
  private parts: Array<Uint8Array | undefined> = [];

  /** `part` taken: the message once no part of it is wanting. */
  take(part: AskPart): Uint8Array | null {
    const last = part.index + 1 === part.count;
    const formed = part.count >= 1 && part.count <= PARTS_MOST && part.index < part.count && part.bytes.length >= 1 && (last || part.bytes.length === PART_BYTES);
    if (!formed) return null;
    const held = this.parts[part.index];
    if (this.parts.length !== part.count || (held && !equal(held, part.bytes))) this.parts = new Array<Uint8Array | undefined>(part.count).fill(undefined);
    this.parts[part.index] = part.bytes;
    return this.parts.every((p) => p !== undefined) ? concat(...(this.parts as Uint8Array[])) : null;
  }
}
