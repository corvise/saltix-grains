// The messaging key of whoever a program writes to on the Salarium chain (Saltix 09-relay §3, §13.3;
// salarium/specs/04-kind6-relays.md §2), taken only from a record that checks here and never on a relay's word. Three
// kinds of account register at a relay, and each record is held to what vouches for it:
//
//   - a key's account (`records.ts`): the record is signed by the key that makes the address;
//   - a person's account: the record is signed by a root or a device of the account, and **who signs for the account
//     now is the chain's to say** — its client's key `signers`, read with its proof. This chain's relays carry no key
//     event log, so nothing a relay sends could say it;
//   - an account whose key a signing device holds (a Keystone): the record is an enrolled device's, under the
//     enrollment the account signed for that device as typed data of this network — the account's word **only while its
//     protection is off** (68-protected-key-accounts §7), which is the chain's to say too: of a protected account
//     whoever holds the signing device could have made it. With it on, the account's record is a person's.
//
// Ported from the web wallet's `protocol/peers.ts`, `protocol/signers.ts` and `protocol/kind6.ts`, whose reasons and
// order of checks these are, and held to the same vectors (relay-v1.json). No rule of who signs is here: the chain's
// client says it, and a reading it does not give whole is taken for none.
import { secp256k1 } from "@noble/curves/secp256k1";
import { keccak_256 } from "@noble/hashes/sha3";
import { ID_BYTES, type NetworkName, accountId, decodeAddress } from "./address.js";
import { Reader, Writer, derive, fromHex } from "./bytes.js";
import type { Reached } from "./chain.js";
import { type DeviceKey, sameDeviceKey, verifyEd25519 } from "./keys.js";
import { rootDigest } from "./keylog.js";
import {
  type ManagedRecord, type ManagedSigner, decodeManagedRecord, managedBindingMessage, managedRecordMessage, managedSignerVerifies,
} from "./managed.js";
import { fromBase64Url, messagingKeyOf } from "./records.js";

/** How far ahead of a reader's clock a record may be dated, as every record's. */
const FUTURE_SKEW_MS = 10 * 60_000;
/** An enrollment lasts 400 days at the most, a browser's 30 (09-relay §10.8). */
const MAX_ENROLLMENT_MS = 400n * 86_400_000n;
const MAX_BROWSER_ENROLLMENT_MS = 30n * 86_400_000n;

const same = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((x, i) => x === b[i]);

// ── Who signs for a person's account ─────────────────────────────────────────────────────────────────────────

/** The kinds of device that sign at relays (49-kernel §6.5): a phone, a browser, a service. One of another kind signs
 *  nothing there and is left out, as a relay's node leaves it out. */
const DEVICE_SERVICE = 2;

/** The root that speaks for an account off the chain, as the chain's client names it: `first`, of an address whose
 *  record holds no controller — the first root, whose digest makes the address —; the `current` one's digest;
 *  `silent`, none: a protected account's, a shared account's. */
export type SignerRoot = { kind: "first" } | { kind: "current"; digest: Uint8Array } | { kind: "silent" };

/** Who signs for an account off the chain now (the client's key `signers`). */
export interface Signers {
  account: Uint8Array;
  /** The account's count of key events: a record made at a later one is ahead of this reading. */
  logSeq: number;
  root: SignerRoot;
  devices: DeviceKey[];
}

/**
 * `view` — what the chain's client shows for the key `signers` — as the signers of `account`; null for a reading that
 * does not hold together (a root's form or a device's key this release does not know): nothing is taken on half of one.
 */
export function signersOf(account: Uint8Array, view: unknown): Signers | null {
  if (typeof view !== "object" || view === null) return null;
  const { log_seq: logSeq, root, root_digest: digest, devices } = view as Record<string, unknown>;
  if (typeof logSeq !== "number" || !Number.isSafeInteger(logSeq) || logSeq < 0 || !Array.isArray(devices)) return null;
  let speaks: SignerRoot;
  if (root === "first" && digest === null) speaks = { kind: "first" };
  else if (root === "silent" && digest === null) speaks = { kind: "silent" };
  else if (root === "current" && typeof digest === "string" && /^0x[0-9a-f]{64}$/.test(digest)) speaks = { kind: "current", digest: fromHex(digest.slice(2), 32) };
  else return null;
  const listed: DeviceKey[] = [];
  for (const device of devices as unknown[]) {
    const { key, kind } = (device ?? {}) as Record<string, unknown>;
    const named = shownKey(key);
    if (named === null || typeof kind !== "number" || !Number.isInteger(kind) || kind < 0) return null;
    if (kind <= DEVICE_SERVICE) listed.push(named);
  }
  return { account, logSeq, root: speaks, devices: listed };
}

/** A device's key as the client shows one. */
function shownKey(key: unknown): DeviceKey | null {
  const { Ed25519: ed, P256: p } = (key ?? {}) as Record<string, unknown>;
  if (typeof ed === "string" && /^0x[0-9a-f]{64}$/.test(ed)) return { ed25519: ed.slice(2) };
  if (typeof p === "string" && /^0x0[23][0-9a-f]{64}$/.test(p)) return { p256: p.slice(2) };
  return null;
}

/** Whether an enrollment by the account's signing device says who one of its devices is: where the reading names the first
 *  root — an account that speaks by its key, as one with no controller does —, and not while its protection is on. */
export const enrolls = (signers: Signers): boolean => signers.root.kind === "first";

/** Whether `signer` speaks for the account now: the root the reading names, or one of the devices it lists. */
export function signerSpeaks(signer: ManagedSigner, signers: Signers): boolean {
  if ("device" in signer) return signers.devices.some((key) => sameDeviceKey(key, signer.device));
  const digest = rootDigest(signer.root);
  switch (signers.root.kind) {
    case "first": return same(accountId(digest, 5), signers.account);
    case "current": return same(digest, signers.root.digest);
    case "silent": return false;
  }
}

// ── An account on a signing device ───────────────────────────────────────────────────────────────────────────

/** The network a signing device's typed signatures are made for: the domain's chain id, and the genesis id its salt. */
export interface TypedNetwork {
  chainId: number;
  genesis: Uint8Array;
}

/** A device of the account: its key, its term and the account's messaging key, signed once on the signing device. */
export interface EthereumEnrollment {
  account: Uint8Array;
  messagingKey: Uint8Array;
  keyEpoch: number;
  /** Devices enrolled before this time (Unix ms) no longer count. */
  devicesAfter: bigint;
  deviceKey: Uint8Array;
  /** 0 a phone, 1 a browser. */
  kind: number;
  issuedAt: bigint;
  expiresAt: bigint;
  signature: Uint8Array;
}

const DOMAIN_TYPE = "EIP712Domain(string name,string version,uint256 chainId,bytes32 salt)";
const DEVICE_TYPE =
  "SalariumDevice(address account,bytes32 messagingKey,uint32 keyEpoch,uint64 devicesAfter,bytes32 deviceKey,uint8 kind,uint64 issuedAt,uint64 expiresAt)";
const ETHEREUM_RECORD = "Salarium ethereum address record v2";

const utf8 = (text: string): Uint8Array => new TextEncoder().encode(text);

/** A number as a word of typed data: 32 bytes, big-endian. */
function word(n: bigint | number): Uint8Array {
  const out = new Uint8Array(32);
  let v = BigInt(n);
  for (let i = 31; i >= 0 && v > 0n; i--, v >>= 8n) out[i] = Number(v & 0xffn);
  return out;
}

function struct(type: string, ...words: Uint8Array[]): Uint8Array {
  const w = new Writer().raw(keccak_256(utf8(type)));
  for (const each of words) w.raw(each);
  return keccak_256(w.done());
}

/** What the signing device is shown and signs for `e` on `network`. */
export function enrollmentDigest(network: TypedNetwork, e: EthereumEnrollment): Uint8Array {
  const domain = struct(DOMAIN_TYPE, keccak_256(utf8("Salarium")), keccak_256(utf8("1")), word(network.chainId), network.genesis);
  const account = new Uint8Array(32);
  account.set(e.account, 32 - e.account.length);
  const message = struct(DEVICE_TYPE, account, e.messagingKey, word(e.keyEpoch), word(e.devicesAfter), e.deviceKey, word(e.kind), word(e.issuedAt), word(e.expiresAt));
  return keccak_256(new Writer().raw(Uint8Array.of(0x19, 0x01)).raw(domain).raw(message).done());
}

/** Whether `signature` — EIP-2098's compact form with a low `s` — is the account's over `digest`: the key it recovers
 *  makes the address. Any other encoding recovers nothing. */
function signedByAccount(account: Uint8Array, digest: Uint8Array, signature: Uint8Array): boolean {
  const n = secp256k1.CURVE.n;
  const big = (bytes: Uint8Array) => bytes.reduce((sum, b) => (sum << 8n) | BigInt(b), 0n);
  const r = big(signature.subarray(0, 32));
  const s = big(signature.subarray(32)) & ((1n << 255n) - 1n);
  if (r <= 0n || r >= n || s <= 0n || s > n / 2n) return false;
  try {
    const key = new secp256k1.Signature(r, s).addRecoveryBit(signature[32]! >> 7).recoverPublicKey(digest).toRawBytes(false);
    return same(keccak_256(key.subarray(1)).subarray(12), account);
  } catch {
    return false;
  }
}

/** Why `e` is no enrollment of its account's at `now` (Unix ms), or null: the relays' check, in their order. */
export function enrollmentProblem(e: EthereumEnrollment, network: TypedNetwork, now: number): "time" | "signature" | null {
  const t = BigInt(now);
  const term = e.kind === 1 ? MAX_BROWSER_ENROLLMENT_MS : MAX_ENROLLMENT_MS;
  if (e.devicesAfter > e.issuedAt || e.issuedAt > t + BigInt(FUTURE_SKEW_MS) || e.expiresAt <= t || e.expiresAt <= e.issuedAt ||
    e.expiresAt - e.issuedAt > term) return "time";
  return signedByAccount(e.account, enrollmentDigest(network, e), e.signature) ? null : "signature";
}

/** An enrollment's fields; a kind that is neither a phone's nor a browser's is no enrollment. */
export function readEnrollment(r: Reader): EthereumEnrollment {
  const e = {
    account: r.fixed(ID_BYTES), messagingKey: r.fixed(32), keyEpoch: r.u32(), devicesAfter: r.u64(), deviceKey: r.fixed(32),
    kind: r.u8(), issuedAt: r.u64(), expiresAt: r.u64(), signature: r.fixed(64),
  };
  if (e.kind > 1) throw new TypeError("an enrolled device is a phone or a browser");
  return e;
}

/** The enrollment of the record `bytes` hold where it stands at `now` on `network`: the enrollment the account's, the
 *  device's signature over the record, nothing dated ahead and nothing left over; null for anything else. */
function checkedEnrollment(bytes: Uint8Array, network: TypedNetwork, now: number): EthereumEnrollment | null {
  try {
    const r = new Reader(bytes);
    const e = readEnrollment(r);
    r.fixed(32);
    const issuedAt = r.u64();
    r.fixed(16);
    const body = r.since(0);
    const signature = r.fixed(64);
    r.end();
    if (enrollmentProblem(e, network, now) !== null || issuedAt > BigInt(now + FUTURE_SKEW_MS)) return null;
    return verifyEd25519(e.deviceKey, derive(ETHEREUM_RECORD, body), signature) ? e : null;
  } catch {
    return null;
  }
}

// ── A key taken ──────────────────────────────────────────────────────────────────────────────────────────────

/** What a relay's `key_response` carries, base64url: the record of one of the three kinds of account. */
export interface KeyRecord {
  record?: unknown;
  managed?: unknown;
  ethereum?: unknown;
}

/** Why no key was taken: `missing` (no record: nobody registered there), `invalid` (no record, or its signatures do not
 *  hold), `other_account`, `unread` (the chain could not be read, so who signs is not known), `log_behind` (the record
 *  was made at a later key event than the state read holds), `revoked` (a signer the account holds no more), `future`,
 *  `protected` (a signing device's enrollment, of an account whose protection is on). */
export type KeyRefusal = "missing" | "invalid" | "other_account" | "unread" | "log_behind" | "revoked" | "future" | "protected";

/** What a header one block behind the record refuses it for, and the next one may not: a key event it does not hold yet, a
 *  protection that went off a block ago. */
const AHEAD: ReadonlySet<KeyRefusal> = new Set(["log_behind", "protected"]);

/** Who signs for people's accounts, and the network their signing devices sign for. */
export interface People {
  /** Who signs for `address`, read of the chain with its proof under a header of height `from` at the least where it
   *  is given; null where the chain could not be read. */
  signers(address: string, from?: number): Promise<{ signers: Signers | null; height: number } | null>;
  typed: TypedNetwork;
}

/** Why a person's record, its signatures verified, does not hold for `signers` at `now`, or null: a relay's own order. */
function personProblem(r: ManagedRecord, signers: Signers, now: number): KeyRefusal | null {
  if (!same(r.key.account, signers.account)) return "other_account";
  if (signers.logSeq < r.key.seq) return "log_behind";
  if (!signerSpeaks(r.key.signer, signers)) return "revoked";
  if (r.key.issuedAt > now + FUTURE_SKEW_MS) return "future";
  if (!signerSpeaks(r.signer, signers)) return "revoked";
  return r.issuedAt > now + FUTURE_SKEW_MS ? "future" : null;
}

const textOf = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);

/**
 * The messaging key of `address` from what a relay gave for it, or why not. A record that says nothing by itself of who
 * speaks for its account — any but a key's — is held to the account's signers, read of the chain ([heldTo]).
 */
export async function messagingKeyFor(
  address: string, given: KeyRecord, people: People, now: number, network?: NetworkName,
): Promise<{ key: Uint8Array } | { refused: KeyRefusal }> {
  const wanted = decodeAddress(address);
  if (wanted === null || (network !== undefined && wanted.network !== network)) return { refused: "other_account" };
  const managed = textOf(given.managed);
  if (managed !== null) return personKey(address, wanted.id, managed, people, now);
  const ethereum = textOf(given.ethereum);
  if (ethereum !== null) {
    const e = checkedEnrollment(bytesOf(ethereum), people.typed, now);
    if (e === null) return { refused: "invalid" };
    if (!same(e.account, wanted.id)) return { refused: "other_account" };
    return heldTo(address, e.messagingKey, people, (signers) =>
      !same(signers.account, wanted.id) ? "other_account" : enrolls(signers) ? null : "protected");
  }
  const record = textOf(given.record);
  if (record === null) return { refused: "missing" };
  const key = messagingKeyOf(address, record, now, network);
  return key === null ? { refused: "invalid" } : { key };
}

async function personKey(address: string, account: Uint8Array, managed: string, people: People, now: number): Promise<{ key: Uint8Array } | { refused: KeyRefusal }> {
  let record: ManagedRecord;
  try {
    record = decodeManagedRecord(bytesOf(managed));
  } catch {
    return { refused: "invalid" };
  }
  // What the record is by itself comes first, so that the chain is read only for one whose signatures hold.
  if (!managedSignerVerifies(record.key.signer, managedBindingMessage(record.key), record.key.signature) ||
    !managedSignerVerifies(record.signer, managedRecordMessage(record), record.signature)) return { refused: "invalid" };
  if (!same(record.key.account, account)) return { refused: "other_account" };
  return heldTo(address, record.key.messagingKey, people, (signers) => personProblem(record, signers, now));
}

/** `key` where who signs for `address` now has no `problem` with its record. A record ahead of the header read — the account
 *  changed its signers a block ago ([AHEAD]) — is judged once more under the next header, and refused only if that one does
 *  not hold it either; a chain that could not be read vouches for nothing. */
async function heldTo(
  address: string, key: Uint8Array, people: People, problem: (signers: Signers) => KeyRefusal | null,
): Promise<{ key: Uint8Array } | { refused: KeyRefusal }> {
  let read = await people.signers(address);
  const first = read?.signers ? problem(read.signers) : null;
  if (read && first !== null && AHEAD.has(first)) read = await people.signers(address, read.height + 1);
  if (!read?.signers) return { refused: "unread" };
  const found = problem(read.signers);
  return found === null ? { key } : { refused: found };
}

/** Base64url read, or no bytes at all for a text that is none: no record is empty. */
function bytesOf(text: string): Uint8Array {
  try {
    return fromBase64Url(text);
  } catch {
    return new Uint8Array(0);
  }
}

/** Who signs for people's accounts on the chain `reached`, by its client's proven reading, and that chain as a signing
 *  device's typed signatures name it. */
export function peopleOf(reached: Reached): People {
  const { chain_id: chainId, genesis } = reached.light.status.chain;
  return {
    typed: { chainId, genesis: fromHex(genesis.replace(/^0x/, ""), 32) },
    signers: async (address, from) => {
      const account = decodeAddress(address);
      if (account === null) return null;
      try {
        return await reached.run(async (chain) => {
          const read = await chain.records([{ signers: address }], from);
          return { signers: signersOf(account.id, read.records[0]?.record), height: read.header.height };
        });
      } catch {
        return null;
      }
    },
  };
}
