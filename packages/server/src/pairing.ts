// Pairing an app's server with its owner's Saltix by a QR code, on the Salarium chain (Saltix 24-app-studio §3a,
// version 3; docs/protocol/app-studio.md#3a-pairing-a-server-by-qr-code). The server key is made on the computer that
// runs the app's program, and its secret never leaves it:
//
// - the app's page in Saltix shows one command naming three public facts, the `PairTarget`: the app's name, its owner
//   and the network (`pairCommand`, `parsePairCommand`); nothing in it is secret;
// - the computer reads the key that signs the app's documents, signs the server key's word for the app — what the
//   chain's client says a server key signs (`serverWord` in documents.ts), the very word the app's document of server
//   keys names a key by — and shows a `PairingOffer` (`makeOffer`): the key, its word, the app, the owner, the network,
//   a name for the server, a nonce and the times; as a QR code of its link `salt:grain-pair?o=…` (`offerLink`), with
//   a 6-digit code to compare on both screens (`offerCode`);
// - the owner's Saltix scans it and checks everything by itself (`offerProblem`: the form, its network, the clock,
//   the owner is this account; then what the chain says of the name, `judgeSlug`, and the word against the app's key,
//   `offerWordHolds`), and signs the app's document that names the key (`offerServerKey`): no transaction;
// - the computer watches the app's documents until one names its key: no frame travels either way. An offer of
//   version 2 (a registry's) or 1 is read for its version only, to say that it is from an older SDK;
// - where the app names a server key already, that key may put another computer's offer before the owner in the
//   app's chat, as a card (`offerText`; 22-grain-chats §4, `Pair`; `ChatServer.offerServerKey`): nothing to scan.
//
// Byte for byte the reference's (the chain's `app::pairing`, vectors/server-pairing-v3.json). **Nothing here is
// secret, and nothing here signs**: the word is signed where the server key is held, over the message the chain's
// client gives. **Whether an offer's app is a name of the network is the chain's to say**, where the name is read:
// the form asks only that it can be written as a name's thirty-two bytes, and holds no copy of the chain's rule.
// No Node APIs.
import { ID_BYTES, type NetworkName, accountId, decodeAddress, encodeAddress, networkOf, prefixOf } from "./address.js";
import { Reader, Writer, derive, fromBase64, fromHex, toBase64, toHex } from "./bytes.js";
import { ed25519KeyValid, verifyEd25519 } from "./keys.js";
import { refusedChar } from "./profile.js";

/** The domain of an offer's code. */
export const PAIRING_CODE_DOMAIN = "Salarium grain pairing code v1";
/** The version of an offer this SDK makes and takes. */
export const PAIR_OFFER_VERSION = 3;
/** An offer lives at most 30 minutes after it is made (`PAIR_OFFER_LIFE`), ms. */
export const PAIR_OFFER_LIFE_MS = 30 * 60_000;
/** How far ahead of a reader's clock an offer may have been made (`PAIR_SKEW`), ms. */
export const PAIR_SKEW_MS = 5 * 60_000;
/** The server's name in an offer, at most, in characters. */
export const MAX_PAIR_NAME = 32;
/** What an offer's link starts with. */
export const PAIR_LINK_PREFIX = "salt:grain-pair?o=";
/** The SDK's command the app's page shows, before the target's three fields. */
export const PAIR_COMMAND = "grain pair";

const lowerHex = (text: string, bytes: number) => new RegExp(`^[0-9a-f]{${2 * bytes}}$`).test(text);

/** The three public facts the command from the app's page names (§3a, *The command*): the app's name, its owner and
 *  the network. Without them the computer cannot make an offer; with them, it reads the app's key of the name's record
 *  and signs the server key's word before it shows one. */
export interface PairTarget {
  /** The app: its name on the network, as written. */
  slug: string;
  /** The owner's address: its prefix names the network, its 20 bytes are the offer's owner. */
  owner: string;
  /** The first 8 bytes of the network's genesis id, 16 hex. */
  genesis: string;
}

/** "Name this server key for an app": what the computer shows. Keys, ids and the word are lower-case hex; times
 *  Unix ms. Nothing in it is secret, and nothing is signed but the word. */
export interface PairingOffer {
  version: number;
  /** The network's address prefix: `salt`, `tsalt` or `dsalt`. */
  hrp: string;
  /** The first 8 bytes of the network's genesis id (16 hex). */
  genesis: string;
  /** The server key's Ed25519 public key. */
  key: string;
  /** Random, 16 bytes: the offer's id. */
  nonce: string;
  /** The app: its name on the network, as written. */
  slug: string;
  /** The owner's account (20 bytes). */
  owner: string;
  /** The key's word for the app (54-apps §6.1), 64 bytes: by `key` over what the chain's client says a server key
   *  signs — the network, the name and the key that signs the app's documents. */
  proof: string;
  /** What to call this server: at most 32 characters, or "". */
  name: string;
  createdAt: number;
  expiresAt: number;
}

/** A name as a reader has it of the chain, proven: who holds it (hex account), whether it carries an app, and the
 *  server keys the app's document names. */
export interface NameRecord {
  owner: string;
  carries: boolean;
  servers: string[];
}

/** What an offer's name is to the owner the offer names, from the chain's record of it (§3a, *Version 3*): the name
 *  carries no app — nobody's, or the owner's own with none under it — (`no_app`: the app is created first); the
 *  owner's app (`own`); one that names the key already (`paired_already`: nothing to sign); another account's. */
export const SLUG_VERDICTS = ["no_app", "own", "paired_already", "another_account"] as const;
export type SlugVerdict = (typeof SLUG_VERDICTS)[number];

/** Whether a verdict leaves something to sign: the owner's own app that does not name the key yet. */
export const verdictPairs = (verdict: SlugVerdict): boolean => verdict === "own";

/** Why an offer or a command is refused, as the reference names it. */
export type PairingProblem =
  | "not_pairing" | "malformed" | "version" | "unknown_network" | "key" | "slug" | "name" | "life" | "other_network" | "ahead"
  | "expired" | "other_owner" | "proof";

const EXPLAINED: Record<Exclude<PairingProblem, "version">, string> = {
  not_pairing: "not a pairing offer's link, nor the pairing command",
  malformed: "a malformed or non-canonical pairing offer or command",
  unknown_network: "an offer of an unknown network",
  key: "the offer's key is not a valid Ed25519 public key",
  slug: "the app's name is 1 to 32 bytes, none of them zero",
  name: "a server's name is at most 32 characters, with no control or format characters",
  life: "an offer expires after it is made, and at most 30 minutes after",
  other_network: "this computer is set up for another network",
  ahead: "the offer was made ahead of this clock",
  expired: "the offer has expired: run `grain pair` again for a new one",
  other_owner: "this computer is set up for another owner",
  proof: "the offer's word is not its key's for this app: run `grain pair` again",
};

/** What a reader says of an offer of another version (24-app-studio §3a): below this SDK's, from an older SDK; above,
 *  from a newer one than this reader. */
export function versionMessage(version: number): string {
  return version < PAIR_OFFER_VERSION
    ? "this offer is from an older SDK: update it and run `grain pair` again"
    : "an offer of an unknown version: update Saltix";
}

/** An offer or a command refused; `problem` is the reference's reason, and for `version` the offer's version says
 *  which side is to update. */
export class PairingError extends Error {
  constructor(readonly problem: PairingProblem, readonly version?: number) {
    super(problem === "version" ? versionMessage(version ?? PAIR_OFFER_VERSION + 1) : EXPLAINED[problem]);
    this.name = "PairingError";
  }
}

/** A server key's fingerprint, where people tell keys apart: its first 4 bytes in lower-case hex. */
export const keyFingerprint = (key: string): string => key.slice(0, 8);

/** Whether `slug` can be written as a name's thirty-two bytes — 1 to 32 bytes of UTF-8, none of them zero. Whether
 *  what is written is a name of the network is the chain's to say. */
function slugWritten(slug: string): boolean {
  if (/\p{Cs}/u.test(slug)) return false;
  const bytes = new TextEncoder().encode(slug);
  return bytes.length >= 1 && bytes.length <= 32 && !bytes.includes(0);
}

function nameOk(name: string): boolean {
  if (/\p{Cs}/u.test(name)) return false;
  const chars = [...name];
  return chars.length <= MAX_PAIR_NAME && chars.every((c) => !refusedChar(c.codePointAt(0)!));
}

/** What `address` names, in its canonical form; throws a `PairingError`: `unknown_network` for a prefix no network has,
 *  `malformed` for anything else that is not an address. */
function addressOf(address: string): { network: NetworkName; kind: number; id: Uint8Array; text: string } {
  const decoded = decodeAddress(address);
  if (decoded) return { ...decoded, text: encodeAddress(decoded.network, decoded.id) };
  const lower = address.toLowerCase();
  const sep = lower.lastIndexOf("1");
  throw new PairingError(sep > 0 && networkOf(lower.slice(0, sep)) === null ? "unknown_network" : "malformed");
}

/** `grain pair --app <name> --owner <address> --genesis <16 hex>`: what the app's page shows and a developer copies.
 *  The syntax is the SDK's; the three fields are the protocol's. */
export function pairCommand(target: PairTarget): string {
  return `${PAIR_COMMAND} --app ${target.slug} --owner ${target.owner} --genesis ${target.genesis}`;
}

/** Read a command: `grain pair` and the three flags, each with its value, each once, in any order, nothing else; white
 *  space around and between the words is free. The genesis is 16 lower-case hex digits; the address of a known
 *  network (kept in its canonical form). Throws a `PairingError` (`not_pairing`, `malformed`, `slug`,
 *  `unknown_network`). */
export function parsePairCommand(text: string): PairTarget {
  const words = text.split(/\s+/).filter((w) => w !== "");
  const command = PAIR_COMMAND.split(" ");
  if (command.some((word, i) => words[i] !== word)) throw new PairingError("not_pairing");
  const values: Partial<Record<"app" | "owner" | "genesis", string>> = {};
  for (let i = command.length; i < words.length; i += 2) {
    const value = words[i + 1];
    if (value === undefined) throw new PairingError("malformed");
    const flag = words[i]!;
    const name = flag === "--app" ? "app" : flag === "--owner" ? "owner" : flag === "--genesis" ? "genesis" : null;
    if (name === null || values[name] !== undefined) throw new PairingError("malformed");
    values[name] = value;
  }
  const { app, owner, genesis } = values;
  if (app === undefined || owner === undefined || genesis === undefined) throw new PairingError("malformed");
  if (!slugWritten(app)) throw new PairingError("slug");
  const address = addressOf(owner);
  if (!lowerHex(genesis, 8)) throw new PairingError("malformed");
  return { slug: app, owner: address.text, genesis };
}

/** The target of `owner`'s (an address) app `slug` on the network `network` of id `genesis` (hex): the name one that
 *  can be written, the address of this network (throws a `PairingError`: `slug`, `malformed`, `unknown_network`,
 *  `other_network`). */
export function pairTarget(network: NetworkName, genesis: string, slug: string, owner: string): PairTarget {
  if (!slugWritten(slug)) throw new PairingError("slug");
  const address = addressOf(owner);
  if (address.network !== network) throw new PairingError("other_network");
  return { slug, owner: address.text, genesis: genesis.slice(0, 16) };
}

/** The network the target's owner address names, or null when it is not an address. */
export function targetNetwork(target: PairTarget): NetworkName | null {
  return decodeAddress(target.owner)?.network ?? null;
}

/** The owner's account the target names (hex): the offer's `owner`. Throws a `PairingError` for an address out of form. */
export function targetOwner(target: PairTarget): string {
  return toHex(addressOf(target.owner).id);
}

/** Whether the target names the network `network` of id `genesis` (the id, or its first 8 bytes, hex). */
export function targetIsFor(target: PairTarget, network: NetworkName, genesis: string): boolean {
  return targetNetwork(target) === network && target.genesis === genesis.slice(0, 16);
}

/** Why `offer` is out of form (what every reader requires first), or null: its version, a known network, a valid key,
 *  an app's name that can be written as one, a server's name within its bounds, a life within 30 minutes. The word is
 *  held by whoever read the app (`offerWordHolds`): an offer names no app key. */
export function offerFormProblem(offer: PairingOffer): PairingProblem | null {
  if (offer.version !== PAIR_OFFER_VERSION) return "version";
  if (!lowerHex(offer.genesis, 8) || !lowerHex(offer.key, 32) || !lowerHex(offer.nonce, 16) || !lowerHex(offer.owner, ID_BYTES) || !lowerHex(offer.proof, 64)) {
    return "malformed";
  }
  if (!Number.isSafeInteger(offer.createdAt) || !Number.isSafeInteger(offer.expiresAt) || offer.createdAt < 0 || offer.expiresAt < 0) return "malformed";
  if (networkOf(offer.hrp) === null) return "unknown_network";
  if (!ed25519KeyValid(fromHex(offer.key, 32))) return "key";
  if (!slugWritten(offer.slug)) return "slug";
  if (!nameOk(offer.name)) return "name";
  if (offer.expiresAt <= offer.createdAt || offer.expiresAt - offer.createdAt > PAIR_OFFER_LIFE_MS) return "life";
  return null;
}

/**
 * The offer of the server key `word.key` for `target` on the network `network` of id `genesis` (hex), the server named
 * `name`, made at `createdAt` for the longest life. `word` is the key with its word for the app — its own signature of
 * what the chain's client says a server key signs for the app's name under the key that signs the app's documents
 * (`serverWord`, documents.ts): signed where the key is held, never here. A target of another network is refused
 * (`PairingError` `other_network`), as is an offer out of form (`name`, `slug`).
 */
export function makeOffer(o: {
  network: NetworkName; genesis: string; word: { key: string; proof: string }; target: PairTarget; nonce: string; name: string; createdAt: number;
}): PairingOffer {
  const bare = (hex: string) => hex.replace(/^0x/, "");
  if (!lowerHex(o.genesis, 32)) throw new TypeError("genesis: the genesis id, 64 lower-case hex");
  if (!lowerHex(o.nonce, 16)) throw new TypeError("nonce: 16 bytes, lower-case hex");
  if (!lowerHex(bare(o.word.key), 32) || !lowerHex(bare(o.word.proof), 64)) throw new TypeError("word: the server key and its word, 32 and 64 bytes in lower-case hex");
  if (!targetIsFor(o.target, o.network, o.genesis)) throw new PairingError("other_network");
  const offer: PairingOffer = {
    version: PAIR_OFFER_VERSION, hrp: prefixOf(o.network), genesis: o.genesis.slice(0, 16), key: bare(o.word.key), nonce: o.nonce, slug: o.target.slug,
    owner: targetOwner(o.target), proof: bare(o.word.proof), name: o.name, createdAt: o.createdAt, expiresAt: o.createdAt + PAIR_OFFER_LIFE_MS,
  };
  const problem = offerFormProblem(offer);
  if (problem) throw new PairingError(problem, offer.version);
  return offer;
}

/**
 * Why the wallet of `account` (hex) on the network `network` of id `genesis` (hex) would refuse `offer` at `now`, or
 * null, in the order §3a names: out of form; another network or genesis (`other_network`); made more than 5 minutes
 * ahead (`ahead`); expired; for another owner (`other_owner`). The name is then read of the chain (`judgeSlug`) and
 * the word held to the app's key (`offerWordHolds`). Nothing travels to the computer, which watches the app's
 * documents.
 */
export function offerProblem(offer: PairingOffer, network: NetworkName, genesis: string, account: string, now: number): PairingProblem | null {
  const form = offerFormProblem(offer);
  if (form) return form;
  if (networkOf(offer.hrp) !== network || offer.genesis !== genesis.slice(0, 16)) return "other_network";
  if (offer.createdAt > now + PAIR_SKEW_MS) return "ahead";
  if (now >= offer.expiresAt) return "expired";
  if (offer.owner !== account) return "other_owner";
  return null;
}

/** Whether the offer's word is its key's signature (strict Ed25519) of `message` (32 bytes, hex): what the chain's
 *  client says a server key signs for the offer's name on the reader's network while the app's key signs its
 *  documents (`Light.serverWord`). Where it does not hold, the reference's refusal is `proof`. */
export function offerWordHolds(offer: PairingOffer, message: string): boolean {
  const bare = message.replace(/^0x/, "");
  if (!lowerHex(offer.key, 32) || !lowerHex(offer.proof, 64) || !lowerHex(bare, 32)) return false;
  return verifyEd25519(fromHex(offer.key, 32), fromHex(bare, 32), fromHex(offer.proof, 64));
}

/** The key with its word for the app as the offer carries them: what the wallet names in the app's document of
 *  server keys once `offerProblem` took the offer and `offerWordHolds` held its word, and keeps for the documents
 *  that keep the key. */
export const offerServerKey = (offer: PairingOffer): { key: string; proof: string } => ({ key: offer.key, proof: offer.proof });

/** Borsh(PairingOffer). */
export function encodeOffer(offer: PairingOffer): Uint8Array {
  return new Writer()
    .u8(offer.version).string(offer.hrp).fixed(fromHex(offer.genesis, 8), 8).fixed(fromHex(offer.key, 32), 32)
    .fixed(fromHex(offer.nonce, 16), 16).string(offer.slug).fixed(fromHex(offer.owner, ID_BYTES), ID_BYTES).fixed(fromHex(offer.proof, 64), 64)
    .string(offer.name).u64(offer.createdAt).u64(offer.expiresAt).done();
}

/** Read exactly the Borsh form, of form; throws a `PairingError`. An offer of another version is read for its version
 *  only: `version`, whose message says whether to update the SDK or the wallet. */
export function decodeOffer(bytes: Uint8Array): PairingOffer {
  if (bytes.length === 0) throw new PairingError("malformed");
  if (bytes[0] !== PAIR_OFFER_VERSION) throw new PairingError("version", bytes[0]);
  let offer: PairingOffer;
  try {
    const r = new Reader(bytes);
    offer = {
      version: r.u8(), hrp: r.string(), genesis: toHex(r.fixed(8)), key: toHex(r.fixed(32)), nonce: toHex(r.fixed(16)), slug: r.string(),
      owner: toHex(r.fixed(ID_BYTES)), proof: toHex(r.fixed(64)), name: r.string(), createdAt: r.u64n(), expiresAt: r.u64n(),
    };
    r.end();
  } catch {
    throw new PairingError("malformed");
  }
  const problem = offerFormProblem(offer);
  if (problem) throw new PairingError(problem, offer.version);
  return offer;
}

/** The offer's text: the base64url without padding of its Borsh — what its link carries after its prefix, and what a
 *  card of the app's chat carries (22-grain-chats §4, `Pair`). */
export const offerText = (offer: PairingOffer): string => toBase64(encodeOffer(offer), true);

/** Read an offer's text: exactly what `offerText` writes — no padding, no spare bits, nothing around it; throws a
 *  `PairingError`. Its form bounds it: the longest offer is 334 bytes, 446 characters of text. */
export function parseOfferText(text: string): PairingOffer {
  let bytes: Uint8Array;
  try {
    if (!/^[A-Za-z0-9_-]*$/.test(text)) throw new Error("not base64url without padding");
    bytes = fromBase64(text, true);
  } catch {
    throw new PairingError("malformed");
  }
  return decodeOffer(bytes);
}

/** `salt:grain-pair?o=<its text>`: what the QR code holds. */
export const offerLink = (offer: PairingOffer): string => PAIR_LINK_PREFIX + offerText(offer);

/** Read a link: exactly the form `offerLink` writes (no padding, no spare bits, no further parameter), white space
 *  around it allowed; throws a `PairingError`. */
export function parseOfferLink(text: string): PairingOffer {
  const body = text.trim();
  if (!body.startsWith(PAIR_LINK_PREFIX)) throw new PairingError("not_pairing");
  return parseOfferText(body.slice(PAIR_LINK_PREFIX.length));
}

/** What a card carries of an offer given as its link or as its text (`Card.pair`): the text. */
export const pairTextOf = (offer: string): string => {
  const body = offer.trim();
  return body.startsWith(PAIR_LINK_PREFIX) ? body.slice(PAIR_LINK_PREFIX.length) : body;
};

/** The code both screens show: the first 4 bytes of derive_key("Salarium grain pairing code v1", Borsh(offer)) as a
 *  big-endian u32, modulo 1 000 000. Derived from everything in the offer, the key and its word included. */
export function offerCode(offer: PairingOffer): number {
  const digest = derive(PAIRING_CODE_DOMAIN, encodeOffer(offer));
  return new DataView(digest.buffer, digest.byteOffset, 4).getUint32(0, false) % 1_000_000;
}

/** The code as people read it: six digits in two groups, `482 913`. */
export function offerCodeText(offer: PairingOffer): string {
  const digits = String(offerCode(offer)).padStart(6, "0");
  return `${digits.slice(0, 3)} ${digits.slice(3)}`;
}

/** The server key's personal address on the offer's network: where the app's chat registers once the key is named. */
export function offerAddress(offer: PairingOffer): string {
  const network = networkOf(offer.hrp);
  if (network === null) throw new PairingError("unknown_network");
  return encodeAddress(network, accountId(fromHex(offer.key, 32)));
}

/**
 * What the name is to the owner the offer names (`key`, `owner`: the offer's, or the computer's before it has one),
 * from the chain's record of it (null: nobody holds the name), in the order §3a names: another account's, no app
 * under it, the key named already, else the owner's own. A wallet signs for `own` only; the computer checks the same
 * before it shows an offer, and takes itself as paired at `paired_already`.
 */
export function judgeSlug(offer: Pick<PairingOffer, "key" | "owner">, record: NameRecord | null): SlugVerdict {
  if (record === null) return "no_app";
  if (record.owner !== offer.owner) return "another_account";
  if (!record.carries) return "no_app";
  if (record.servers.includes(offer.key)) return "paired_already";
  return "own";
}
