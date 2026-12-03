// The grains' registry on the beacon chain (Saltix 12-grains §3, 24-app-studio §2–§6a, 19-connect §11): the owner's
// transactions that register, update, configure, open or close and retire a grain, set its Connect profile, a username
// bound to it, anyone's rating, encoded and signed as the node checks them, the deposit a slug needs, and what a node
// says of a slug.
import { ed25519 } from "@noble/curves/ed25519";
import { ID_BYTES, accountId } from "./address.js";
import { Writer, derive, fromHex, toHex } from "./bytes.js";
import { type Handle, handleProblem, writeHandle } from "./handle.js";
import { verifyEd25519 } from "./keys.js";
import { encodeManifest, type Manifest, type SignedManifest } from "./manifest.js";
import {
  PROFILE_VERSION, PROFILE_VERSION_2, SUPPORT_ADDRESS_VERSION, type SignedConnectProfile, checkGrainProfile, encodeSignedProfile, grainOwnerPayload,
} from "./profile.js";
import { UNOWNED } from "./publish.js";
import { type NodeLike, nodeCall } from "./node.js";
import { type TxFields, encodeTx, minimumTxFee, signTx, txId } from "./tx.js";
import { SLUG_FORM, slugOk } from "./handle.js";

export type { TxFields } from "./tx.js";

/** What `RegisterGrain` needs for a slug of 3–5 characters, and the most a grain keeps as its deposit: 100 SALT. */
export const GRAIN_DEPOSIT = 100_000_000_000n;
/** For a slug of 6–7 characters: 30 SALT. */
export const GRAIN_DEPOSIT_MEDIUM = 30_000_000_000n;
/** For a slug of 8 characters or more: 10 SALT. */
export const GRAIN_DEPOSIT_LONG = 10_000_000_000n;

/** Server keys a grain's registry record names, at most (24-app-studio §2). */
export const MAX_SERVERS = 4;
/** Members of a grain, at most (24-app-studio §2a). */
export const MAX_MEMBERS = 64;
/** A rating's review, at most, in characters (24-app-studio §6a). */
export const MAX_REVIEW = 140;
/** A member's roles (24-app-studio §2a), a bit set: uses the app while it is private; holds a server key and may sign
 *  its price-free specs; sees its page in My apps read-only. */
export const ROLES = { user: 1, developer: 2, viewer: 4 } as const;
/** The categories (24-app-studio §6), by number. */
export const CATEGORIES = ["other", "tools", "finance", "social", "games", "shopping", "education", "news", "business", "developer"] as const;
export type Category = (typeof CATEGORIES)[number];


/**
 * What `RegisterGrain` needs for `slug` (24-app-studio §5): 100 SALT for 3–5 characters, 30 for 6–7, 10 for 8 or more.
 * The registry keeps what the call sends up to 100 SALT; a node quotes it as `grain_get`'s `deposit`, which a
 * registration should send exactly (`grainQuote`).
 */
export function grainDeposit(slug: string): bigint {
  const n = new TextEncoder().encode(slug).length;
  return n <= 5 ? GRAIN_DEPOSIT : n <= 7 ? GRAIN_DEPOSIT_MEDIUM : GRAIN_DEPOSIT_LONG;
}

/** A member's roles from a number (1–7) or names joined by `+` (`user+developer`); null when they are none or unknown. */
export function parseRoles(text: string): number | null {
  const roles = /^\d+$/.test(text)
    ? Number(text)
    : text.split(/[+,]/).reduce<number | null>((all, name) => {
      const role = ROLES[name.trim() as keyof typeof ROLES];
      return all === null || role === undefined ? null : all | role;
    }, 0);
  return roles !== null && rolesOk(roles) ? roles : null;
}

/** Whether `roles` is a member's: some of the known bits and nothing else. */
export const rolesOk = (roles: number): boolean => Number.isInteger(roles) && roles >= 1 && roles <= 7;

/** The names of `roles`: `["user", "developer"]`. */
export const roleNames = (roles: number): string[] => (Object.keys(ROLES) as Array<keyof typeof ROLES>).filter((r) => (roles & ROLES[r]) !== 0);

/** A category's number from its number or name (`games`), or null. */
export function categoryOf(text: string | number): number | null {
  const n = typeof text === "number" ? text : /^\d+$/.test(text) ? Number(text) : CATEGORIES.indexOf(text as Category);
  return Number.isInteger(n) && n >= 0 && n < CATEGORIES.length ? n : null;
}

/** The domain a server key signs its proof for an app and owner under, in a registry's `ConfigureGrain` (24-app-studio
 *  §2). On the Salarium chain a server key's word is the chain's own (54-apps §6.1; `serverWord` in documents.ts). */
export const SERVER_KEY_DOMAIN = "Salarium grain server v1";

/** What a server key signs for `owner`'s (hex account) app `slug` on the chain of `genesis` (hash, hex):
 *  Borsh((genesis_hash, slug, owner)), as a support address's consent does in a domain of its own (`grainOwnerPayload`). */
export const serverKeyProofPayload: (genesis: string, slug: string, owner: string) => Uint8Array = grainOwnerPayload;

/** The server key `secret`'s proof that it serves `owner`'s app `slug` (hex, 64 bytes): the `ServerKeyProof.proof` a
 *  `ConfigureGrain` of tag 39 carries (24-app-studio §2). */
export function signServerKeyProof(secret: Uint8Array, genesis: string, slug: string, owner: string): string {
  return toHex(ed25519.sign(derive(SERVER_KEY_DOMAIN, serverKeyProofPayload(genesis, slug, owner)), secret));
}

/** Whether `proof` is `key`'s for `owner`'s app `slug` on the chain of `genesis` (strict Ed25519). */
export function verifyServerKeyProof(key: string, proof: string, genesis: string, slug: string, owner: string): boolean {
  if (!/^[0-9a-f]{64}$/.test(key) || !/^[0-9a-f]{128}$/.test(proof)) return false;
  return verifyEd25519(fromHex(key, 32), derive(SERVER_KEY_DOMAIN, serverKeyProofPayload(genesis, slug, owner)), fromHex(proof, 64));
}

/** A registry call of the owner, or of a rater (Saltix 06-licenses §4, 12-grains §3, 21-names §5a, 24-app-studio §9).
 *  `deposit` overrides a registration's value (a node's quote); by default it is `grainDeposit(slug)`. */
export type GrainCall =
  | { register: SignedManifest; deposit?: bigint }
  | { update: SignedManifest }
  | { retire: string }
  | { configure: { slug: string; servers: string[]; category: number } }
  /** `ConfigureGrain` of protocol version 2 (tag 39, 24-app-studio §2): each key with its proof that its holder names it
   *  for this app and owner (`signServerKeyProof`). Tag 34
   *  (`configure`) while the network runs version 1 (`callVersions`). */
  | { configureProven: { slug: string; servers: Array<{ key: string; proof: string }>; category: number } }
  | { bind: { handle: Handle; slug: string | null } }
  | { access: { slug: string; public: boolean; members: Array<{ account: string; roles: number }> } }
  | { rate: { slug: string; score: number; review: string } }
  /** The grain's Connect profile (19-connect §11), signed by a key that speaks for the owner, of a revision above the
   *  registry's; null clears it. */
  | { profile: { slug: string; profile: SignedConnectProfile | null } };

// Action::Registry is tag 1; RegisterGrain, UpdateGrain and RetireGrain are calls 7, 8 and 9; ConfigureGrain,
// BindHandle, SetGrainAccess and RateGrain 34 to 37; SetGrainProfile 38; ConfigureGrain with proofs 39.
const ACTION_REGISTRY = 1;
const CALL = { register: 7, update: 8, retire: 9, configure: 34, bind: 35, access: 36, rate: 37, profile: 38, configureProven: 39 } as const;

/**
 * The protocol versions whose blocks take `call` (23-upgrades §6a: every tag applies from a version, a retired one until
 * a later one): `since`, the first; `until`, the first that refuses it, or null. `ConfigureGrain` with bare keys (tag
 * 34) is version 1's only, the one with proofs (tag 39) version 2's on; a sealed manifest that names no source is
 * version 2's on (12-grains §2, 32-images §10); a Connect profile of format 2 (a support address, 19-connect §11.1)
 * version 9's on. Every other call here is version 1's, and every version's after it.
 */
export function callVersions(call: GrainCall): { since: number; until: number | null } {
  if ("configure" in call) return { since: 1, until: 2 };
  if ("configureProven" in call) return { since: 2, until: null };
  if ("register" in call || "update" in call) {
    const entry = ("register" in call ? call.register : call.update).manifest.entry;
    if ("sealed" in entry && entry.sealed.sources.length === 0) return { since: 2, until: null };
  }
  if ("profile" in call && (call.profile.profile?.profile.version ?? PROFILE_VERSION) >= PROFILE_VERSION_2) {
    return { since: SUPPORT_ADDRESS_VERSION, until: null };
  }
  return { since: 1, until: null };
}

/** Why `call` would be refused before it leaves the shard (24-app-studio §9), or null; the registry checks the rest.
 *  With the network's `genesis` (hex), a Connect profile's consent is checked on it too, as the shard does. */
export function grainCallProblem(call: GrainCall, sender?: string, genesis?: string): string | null {
  const slug = (s: string) => (slugOk(s) ? null : `slug: ${SLUG_FORM}`);
  if ("retire" in call) return slug(call.retire);
  if ("configure" in call || "configureProven" in call) {
    const c = "configure" in call ? call.configure : call.configureProven;
    const servers = "configure" in call ? call.configure.servers : call.configureProven.servers.map((s) => s.key);
    const keysOk = servers.length <= MAX_SERVERS && new Set(servers).size === servers.length && servers.every(serverKeyOk);
    if (!keysOk) return `servers: at most ${MAX_SERVERS} Ed25519 keys in lowercase hex, valid, none twice`;
    // Each proof's signature is the shard's to verify, with the network's genesis (verifyServerKeyProof).
    if ("configureProven" in call && !call.configureProven.servers.every((s) => /^[0-9a-f]{128}$/.test(s.proof))) {
      return "servers: each key's proof, 64 bytes in lowercase hex";
    }
    if (categoryOf(c.category) === null) return "category: 0 to 9";
    return slug(c.slug);
  }
  if ("bind" in call) {
    if (handleProblem(call.bind.handle)) return "handle: not a name in its canonical form";
    return call.bind.slug === null ? null : slug(call.bind.slug);
  }
  if ("access" in call) {
    const { members } = call.access;
    const accounts = members.map((m) => m.account);
    const ok = members.length <= MAX_MEMBERS && new Set(accounts).size === accounts.length &&
      members.every((m) => /^[0-9a-f]{40}$/.test(m.account) && m.account !== sender && rolesOk(m.roles));
    if (!ok) return `members: at most ${MAX_MEMBERS}, none twice, not the owner, roles 1 to 7`;
    return slug(call.access.slug);
  }
  if ("rate" in call) {
    const { score, review } = call.rate;
    if (!Number.isInteger(score) || score < 0 || score > 5) return "score: 1 to 5, or 0 to withdraw";
    if ([...review].length > MAX_REVIEW || /\p{Cc}/u.test(review) || /[\uD800-\uDFFF]/u.test(review)) {
      return `review: at most ${MAX_REVIEW} characters, no control characters`;
    }
    return slug(call.rate.slug);
  }
  if ("profile" in call) {
    const { profile } = call.profile;
    if (profile !== null) {
      // As the shard checks it before it leaves (12-grains §3): in bounds, signed, the grain's, the sender's when the
      // sender is known, and its consent signed for this network when the network is known. That its key speaks for the
      // owner, and its revision, are the registry's to check; the block's version is `callVersions`' (`windowFor`).
      const problem = checkGrainProfile(profile, call.profile.slug, sender ?? profile.profile.owner, genesis === undefined ? {} : { genesis });
      if (problem) return `profile: ${problem} (Saltix 19-connect §11)`;
    }
    return slug(call.profile.slug);
  }
  return null;
}

/** Whether `hex` is a server key the registry takes: lowercase hex of a valid Ed25519 point not of small order. */
export function serverKeyOk(hex: string): boolean {
  if (!/^[0-9a-f]{64}$/.test(hex)) return false;
  try {
    // A point of the curve that is not of small order, as the node's `is_valid_public_key` takes it.
    const point = ed25519.ExtendedPoint.fromHex(hex);
    point.assertValidity();
    return !point.isSmallOrder();
  } catch {
    return false;
  }
}

/** The registry call's action: `Action::Registry { call, amount }`. */
function grainAction(call: GrainCall, sender?: string, genesis?: string): Uint8Array {
  const problem = grainCallProblem(call, sender, genesis);
  if (problem) throw new TypeError(problem);
  const w = new Writer().u8(ACTION_REGISTRY);
  let amount = 0n;
  if ("register" in call || "update" in call) {
    const signed = "register" in call ? call.register : call.update;
    w.u8("register" in call ? CALL.register : CALL.update).raw(encodeManifest(signed.manifest)).fixed(fromHex(signed.signature, 64), 64);
    if ("register" in call) amount = call.deposit ?? grainDeposit(call.register.manifest.slug);
  } else if ("retire" in call) {
    w.u8(CALL.retire).string(call.retire);
  } else if ("configure" in call) {
    const c = call.configure;
    w.u8(CALL.configure).string(c.slug).u32(c.servers.length);
    for (const key of c.servers) w.fixed(fromHex(key, 32), 32);
    w.u8(c.category);
  } else if ("configureProven" in call) {
    const c = call.configureProven;
    w.u8(CALL.configureProven).string(c.slug).u32(c.servers.length);
    for (const s of c.servers) w.fixed(fromHex(s.key, 32), 32).fixed(fromHex(s.proof, 64), 64);
    w.u8(c.category);
  } else if ("bind" in call) {
    writeHandle(w.u8(CALL.bind), call.bind.handle).option(call.bind.slug, (w, slug) => w.string(slug));
  } else if ("access" in call) {
    const a = call.access;
    w.u8(CALL.access).string(a.slug).bool(a.public).u32(a.members.length);
    for (const m of a.members) w.fixed(fromHex(m.account, ID_BYTES), ID_BYTES).u8(m.roles);
  } else if ("rate" in call) {
    w.u8(CALL.rate).string(call.rate.slug).u8(call.rate.score).string(call.rate.review);
  } else if ("profile" in call) {
    w.u8(CALL.profile).string(call.profile.slug).option(call.profile.profile, (w, p) => w.raw(encodeSignedProfile(p)));
  } else {
    throw new TypeError("a grain's registry call");
  }
  return w.u64(amount).done();
}

/** The value a call sends: a registration's deposit, nothing otherwise. */
export function callAmount(call: GrainCall): bigint {
  return "register" in call ? call.deposit ?? grainDeposit(call.register.manifest.slug) : 0n;
}

/** The transaction's Borsh form: what its id and signature cover. */
export function encodeGrainTx(tx: TxFields, call: GrainCall): Uint8Array {
  return encodeTx(tx, grainAction(call, toHex(accountId(fromHex(tx.sender, 32)))));
}

/** The transaction's id and what the sender signs: bound to the network's genesis. */
export const grainTxId = txId;

/** Sign `call` with a plain account's 32-byte secret: the signed transaction in hex, as `transaction_submit` takes it,
 *  and its id. For a registration or an update, the manifest's `owner` must be the key's account and its `owner_key`
 *  the key (a managed owner publishes from its wallet). */
export function signGrainTx(secret: Uint8Array, fields: Omit<TxFields, "sender">, call: GrainCall, genesisHash: string): { hex: string; id: string } {
  const sender = ed25519.getPublicKey(secret);
  if ("register" in call || "update" in call) {
    const { manifest } = "register" in call ? call.register : call.update;
    if (!("ed25519" in manifest.owner_key) || manifest.owner_key.ed25519 !== toHex(sender)) {
      throw new TypeError("the manifest's owner_key is not this key");
    }
    if (manifest.owner !== toHex(accountId(sender))) throw new TypeError("the manifest's owner is not this key's account");
  }
  return signTx(secret, fields, grainAction(call, toHex(accountId(sender)), genesisHash), genesisHash);
}

/** The least fee a node's pool takes for `call`: its size times `MIN_FEE_PER_BYTE` (the fee does not change it). */
export function minimumFee(call: GrainCall): bigint {
  return minimumTxFee(grainAction(call));
}

/** A grain's ratings (24-app-studio §6a): their count and sum, overall and from accounts that held a mining license. */
export interface GrainRatings {
  count: number;
  sum: number;
  miners_count: number;
  miners_sum: number;
}

/** A slug in the registry as a node serves it (`grain_get`, Saltix 08-node §6). The app studio's fields are absent on
 *  a node from before it. */
export interface RegisteredGrain {
  slug: string;
  owner: string;
  version: number;
  id: string;
  registered: number;
  updated: number;
  retired: number | null;
  /** What the grain keeps, base units. */
  deposit: string;
  manifest: SignedManifest | null;
  /** The server keys the registry names (hex): wallets trust them in its chat and notifications. */
  servers?: string[];
  category?: number;
  /** True until the owner makes it private. */
  public?: boolean;
  members?: Array<{ account: string; roles: number }>;
  /** The usernames pointing at it, as wallets write them (`@chess_coach`). */
  handles?: string[];
  ratings?: GrainRatings;
  /** Its Connect profile (19-connect §11) in its signed JSON form, or null; absent on a node from before it. Check it
   *  with `checkGrainProfile` against this record's slug and owner before showing it. */
  profile?: SignedConnectProfile | null;
  /** The highest revision of a profile the grain took, 0 for none: a new one must be higher, a cleared one's included
   *  (`grain_get`'s `profile_revision`); absent on a node from before it. */
  profile_revision?: number;
  /** Whether its owner takes donations (24-app-studio §2b, protocol version 9): wallets offer *Support the developer*, a
   *  transfer to `owner`, never to an address anyone types; absent on a node from before it, which offers none. */
  donations?: boolean;
}

/** What the registry holds under `slug`; null when nobody registered it. */
export async function grainGet(node: NodeLike, slug: string): Promise<RegisteredGrain | null> {
  return (await grainQuote(node, slug)).grain;
}

/** What the registry holds under `slug`, and the deposit registering it needs: the node's quote, or 100 SALT from a node
 *  that quotes none (it predates deposits by length and takes 100 SALT for any slug). */
export async function grainQuote(node: NodeLike, slug: string): Promise<{ grain: RegisteredGrain | null; deposit: bigint }> {
  const answer = await nodeCall<{ grain: RegisteredGrain | null; deposit?: string }>(node, "grain_get", { slug });
  return { grain: answer.grain, deposit: typeof answer.deposit === "string" ? BigInt(answer.deposit) : GRAIN_DEPOSIT };
}


/** Whether `a` and `b` are the same manifest but for its owner and owner key: what a wallet published from a link. */
export function sameManifest(a: Manifest, b: Manifest): boolean {
  return toHex(encodeManifest({ ...a, ...UNOWNED })) === toHex(encodeManifest({ ...b, ...UNOWNED }));
}

/**
 * Whether the registry's manifest says what ours says: the same content but for the owner (a wallet fills in its own),
 * the version (the registry's number may move on: a wallet's own change of the icon or the details makes a version too,
 * and a publishing link's version is a proposal) and a sealed one's relays' copies (they follow the relay list).
 * Compared in the manifest's canonical form (its Borsh bytes, 12-grains §2), never as JSON text: a node answers with its
 * objects' keys sorted, so the same manifest reads as other JSON than grain.json's.
 */
export function sameContent(registered: Manifest, ours: Manifest): boolean {
  const plain = (m: Manifest): Manifest => ({
    ...m, ...UNOWNED, version: 1, ...("sealed" in m.entry ? { entry: { sealed: { ...m.entry.sealed, sources: [] } } } : {}),
  });
  try {
    return toHex(encodeManifest(plain(registered))) === toHex(encodeManifest(plain(ours)));
  } catch {
    // A manifest that does not encode is not one the registry holds.
    return false;
  }
}
