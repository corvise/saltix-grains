// The name an account gives itself for everyone who writes to it (Saltix 09-relay §1.5): a first name and an optional
// last one, signed by the account's key, kept by the relays that keep the account and shown by every app in the place of
// a bare address. Never an identity: two accounts may take one name, and nothing checks it. What a service says of
// itself on Saltix Connect's sheet is another thing, `profile.ts`.
//
// Here a key's account writes its own (a program with an address of its own: `RelayClient.present`), in version 1 of
// the format, or in version 3 where it is shown by a name of the chain's or an address under one; a photo and a person's
// signers are the wallets'. Byte for byte the network's (vectors/relay-v1.json: `profile`, `profile_name`, `profile_v3`,
// `profile_shown_form`).
import { ed25519 } from "@noble/curves/ed25519";
import { ID_BYTES, accountId } from "./address.js";
import { Reader, Writer, derive } from "./bytes.js";
import { handleProblem } from "./handle.js";
import { refusedChar } from "./profile.js";

const DOMAIN = "Salarium profile v1";
/** The version of a profile that says a name alone, and of one that says what its account is shown by too. */
const VERSION = 1;
const VERSION_SHOWN = 3;
/** A name's or a label's characters as the chain writes them: from the left, the rest zero. */
const SHOWN_BYTES = 32;
/** A first or a last name, at most: characters (Unicode scalar values). */
export const ACCOUNT_NAME_MAX = 64;
/** A profile this old is signed again with a later time, long before relays let it go (30 days). */
export const ACCOUNT_PROFILE_RENEW_MS = 7 * 86_400_000;

/** What an account asks to be shown by: the name `anna`, which it holds, or the address `vanya.anna` — the label under
 *  the name —, which leads to it. Without `@`. */
export interface ShownBy {
  name: string;
  label?: string;
}

/** What an account is called: `lastName` absent or empty where it gives none. */
export interface AccountName {
  /** 1 to 64 characters; it may be empty only where the account is `shown` and gives no last name. */
  firstName: string;
  lastName?: string;
  /** The name or the address the account is shown by. An app shows it only where it proved it: the name the account's,
   *  or the address leading to it. */
  shown?: ShownBy;
}

/** Whether a profile may say `shown`, by its form alone: a name of the network, and a label of the same form. A relay
 *  refuses any other (`shown_name`); whose the name is it does not say. */
export const shownByOk = (shown: ShownBy): boolean =>
  handleProblem({ name: shown.name }) === null && (shown.label === undefined || handleProblem({ name: shown.label }) === null);

/** `shown` as people write it: `@anna`, `@vanya.anna`. */
export const shownWritten = (shown: ShownBy): string => `@${shown.label === undefined ? "" : `${shown.label}.`}${shown.name}`;

/** Whether two names of an account say one thing. */
export const sameAccountName = (a: AccountName, b: AccountName): boolean =>
  a.firstName === b.firstName && (a.lastName ?? "") === (b.lastName ?? "") && a.shown?.name === b.shown?.name && a.shown?.label === b.shown?.label;

/** Unicode's `White_Space`, which no name starts or ends with, and the private use characters, which every device draws
 *  its own way: code points, as ranges. */
const WHITE: [number, number][] = [
  [0x09, 0x0d], [0x20, 0x20], [0x85, 0x85], [0xa0, 0xa0], [0x1680, 0x1680], [0x2000, 0x200a], [0x2028, 0x2029], [0x202f, 0x202f],
  [0x205f, 0x205f], [0x3000, 0x3000],
];
const PRIVATE_USE: [number, number][] = [[0xe000, 0xf8ff], [0xf0000, 0xffffd], [0x100000, 0x10fffd]];
const within = (code: number, ranges: [number, number][]): boolean => ranges.some(([lo, hi]) => code >= lo && code <= hi);

/**
 * Whether `name` may be a part of an account's name: 1 to 64 characters (none where it is not `required`) in NFC, no
 * control, format or private use character, no white space at either end, and no `@` first, which starts a username in
 * every app. A relay refuses a profile of any other (`first_name`, `last_name`).
 */
export function accountNameOk(name: unknown, required = true): name is string {
  if (typeof name !== "string" || /\p{Cs}/u.test(name) || name.normalize("NFC") !== name) return false;
  const codes = [...name].map((c) => c.codePointAt(0)!);
  if (codes.length === 0) return !required;
  if (codes.length > ACCOUNT_NAME_MAX || codes.some((c) => refusedChar(c) || within(c, PRIVATE_USE))) return false;
  return !within(codes[0]!, WHITE) && !within(codes.at(-1)!, WHITE) && !name.startsWith("@");
}

/**
 * The name nearest to `text` that an account can give itself: in NFC, without the characters a name does not hold —
 * the joiners of an emoji made of several among them, so that its parts stand side by side —, white space and `@` first
 * taken off, the rest past 64 characters left out. Null where nothing remains. For a name a person gave a program for
 * its own use; one they type for the world is checked by `accountNameOk`, and they are told.
 */
export function accountNameOf(text: string): string | null {
  const codes = [...text.normalize("NFC")].map((c) => c.codePointAt(0)!);
  const lasting = codes.filter((c) => (c < 0xd800 || c > 0xdfff) && !within(c, PRIVATE_USE) && (!refusedChar(c) || within(c, WHITE)));
  // What stood apart by a character left out may compose now; a line break or a tab between two words is a space.
  const name = [...lasting.map((c) => (refusedChar(c) ? " " : String.fromCodePoint(c))).join("").normalize("NFC")];
  while (name.length > 0 && (within(name[0]!.codePointAt(0)!, WHITE) || name[0] === "@")) name.shift();
  name.length = Math.min(name.length, ACCOUNT_NAME_MAX);
  while (name.length > 0 && within(name.at(-1)!.codePointAt(0)!, WHITE)) name.pop();
  return name.length > 0 ? name.join("") : null;
}

/**
 * The account of `secret` says what it is called: the `SignedProfile` a relay takes (`profile_put`). Of two of one
 * account the later `issuedAt` counts (Unix ms, at most 10 minutes ahead of a relay's clock). Throws a `TypeError` for a
 * name no relay takes.
 */
export function signAccountProfile(secret: Uint8Array, name: AccountName, issuedAt: number): Uint8Array {
  const last = name.lastName ?? "";
  const { shown } = name;
  if (!accountNameOk(name.firstName, shown === undefined || last !== "")) throw new TypeError("firstName: not a name an account can give itself (accountNameOk)");
  if (!accountNameOk(last, false)) throw new TypeError("lastName: not a name an account can give itself (accountNameOk)");
  if (shown !== undefined && !shownByOk(shown)) throw new TypeError("shown: not a name of the network, or an address under one (shownByOk)");
  const key = ed25519.getPublicKey(secret);
  const said = new Writer().u8(shown === undefined ? VERSION : VERSION_SHOWN).fixed(accountId(key), ID_BYTES).string(name.firstName).string(last).u64(issuedAt);
  // The signer: 0, the account's own key, with no device's certificate.
  said.u8(0).fixed(key, 32).u8(0);
  // Version 3: no photo, then what the account is shown by.
  if (shown !== undefined) {
    said.u8(0).fixed(shownBytes(shown.name), SHOWN_BYTES);
    if (shown.label === undefined) said.u8(0);
    else said.u8(1).fixed(shownBytes(shown.label), SHOWN_BYTES);
  }
  const body = said.done();
  return new Writer().raw(body).fixed(ed25519.sign(derive(DOMAIN, body), secret), 64).done();
}

function shownBytes(name: string): Uint8Array {
  const bytes = new Uint8Array(SHOWN_BYTES);
  bytes.set(new TextEncoder().encode(name));
  return bytes;
}

/** When a profile was signed, whatever its version and its signer — what a relay that keeps a later one of the account
 *  shows with its refusal (`stale`) —, or null for bytes that begin no profile. Nothing is checked: it says only what a
 *  next one must be later than. */
export function accountProfileIssuedAt(bytes: Uint8Array): number | null {
  try {
    const r = new Reader(bytes);
    r.u8();
    r.fixed(ID_BYTES);
    r.string();
    r.string();
    const at = Number(r.u64());
    return Number.isSafeInteger(at) ? at : null;
  } catch {
    return null;
  }
}
