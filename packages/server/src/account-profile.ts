// The name an account gives itself for everyone who writes to it (Saltix 09-relay §1.5): a first name and an optional
// last one, signed by the account's key, kept by the relays that keep the account and shown by every app in the place of
// a bare address. Never an identity: two accounts may take one name, and nothing checks it. What a service says of
// itself on Saltix Connect's sheet is another thing, `profile.ts`.
//
// Here a key's account writes its own (a program with an address of its own: `RelayClient.present`), in version 1 of
// the format; a photo, a name of the chain's and a person's signers are the wallets'. Byte for byte the network's
// (vectors/relay-v1.json, `profile` and `profile_name`).
import { ed25519 } from "@noble/curves/ed25519";
import { ID_BYTES, accountId } from "./address.js";
import { Reader, Writer, derive } from "./bytes.js";
import { refusedChar } from "./profile.js";

const DOMAIN = "Salarium profile v1";
const VERSION = 1;
/** A first or a last name, at most: characters (Unicode scalar values). */
export const ACCOUNT_NAME_MAX = 64;
/** A profile this old is signed again with a later time, long before relays let it go (30 days). */
export const ACCOUNT_PROFILE_RENEW_MS = 7 * 86_400_000;

/** What an account is called: `lastName` absent or empty where it gives none. */
export interface AccountName {
  firstName: string;
  lastName?: string;
}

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
  if (!accountNameOk(name.firstName)) throw new TypeError("firstName: not a name an account can give itself (accountNameOk)");
  if (!accountNameOk(last, false)) throw new TypeError("lastName: not a name an account can give itself (accountNameOk)");
  const key = ed25519.getPublicKey(secret);
  // The signer: 0, the account's own key, with no device's certificate.
  const body = new Writer().u8(VERSION).fixed(accountId(key), ID_BYTES).string(name.firstName).string(last).u64(issuedAt).u8(0).fixed(key, 32).u8(0).done();
  return new Writer().raw(body).fixed(ed25519.sign(derive(DOMAIN, body), secret), 64).done();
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
