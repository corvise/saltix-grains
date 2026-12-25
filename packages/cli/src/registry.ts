// `grain publish`, `grain retire` and `grain show`: the owner's registry calls through a node's wallet interface
// (Saltix 12-grains §3, 08-node §6: a node of your own, `--node`), signed with the owner's key file; and what every
// signed registry call shares.
import {
  type Manifest, type SignedManifest, type GrainCall, type NodeLike, nodeCall, grainGet, grainQuote, signGrainTx, minimumFee, callAmount, accountId, toHex,
  fromHex, type RegisteredGrain, sameContent, sameManifest,
} from "@saltix/grain-server";
import { UsageError } from "./args.js";
import { publishLink } from "./publish.js";
import { publicKeyOf } from "./project.js";
import { notYours } from "./studio.js";
import { type VersionStatus, windowFor } from "./versions.js";

/** A registry as a command reaches it: `node`, its wallet interface's URL, and `flags`, the words that reach it again
 *  in a command the tool suggests. */
export interface Reach {
  node: string;
  flags: string;
}

/**
 * Where a command of the registry goes: `--node URL`, a node of your own over plain HTTP — the development registry
 * `grain dev` serves, or a node of that kind. Null where none is named: the release's network is the Salarium chain,
 * which holds no registry and is reached another way (`reach.ts`). `--node` with `--relay` is refused: one place
 * answers, and relays are the chain's.
 */
export function reachOf(flags: ReadonlyMap<string, string | true>, relays: readonly string[]): Reach | null {
  const node = flags.get("node");
  if (node === true) throw new UsageError("--node URL: your node's wallet interface, such as http://127.0.0.1:30334");
  if (node === undefined) return null;
  if (relays.length > 0) throw new UsageError("--node, or --relay: a command goes to one of them");
  return { node, flags: ` --node ${node}` };
}

export interface Signing {
  /** Where the registry's wallet interface is: your node's URL (`reachOf`), or a stand-in's calls (tests). */
  node: NodeLike;
  /** Refuse a node of another network. */
  genesis?: string;
  /** Base units of SALT; the pool's floor for the size by default. */
  fee?: bigint;
  /** Slots the transaction stays valid. */
  validFor: number;
}

export interface Sent {
  call: "register" | "update" | "retire" | "configure" | "access" | "rate" | "bind" | "profile";
  id: string;
  fee: bigint;
  /** What the call sent besides its fee: a registration's deposit. */
  amount: bigint;
  /** The account's nonce it carries, and the last slot it is valid in. */
  nonce: number;
  validUntil: number;
}

export interface SubmitOptions {
  /** The account as the node held it **before the call was built** (`accountNow`); read now when absent, which is
   *  right only for a call built from nothing the registry holds. The call carries this nonce, so one built on what
   *  the registry held before another call of the account landed is refused by the pool, never taken. */
  account?: Account;
  /** The nonce to sign with, when it is not the account's next one: a call sent right behind another still in the pool
   *  takes the one after it (the pool takes a transaction up to 64 nonces ahead, and the chain applies them in order). */
  nonce?: number;
  /** Base units of SALT the account must hold besides this call's value and fee: the fees of calls sent right after it. */
  reserve?: bigint;
}

/** Base units of SALT as SALT, for people: `10`, `30.5`. */
export function salt(units: bigint): string {
  const whole = units / 1_000_000_000n;
  const fraction = (units % 1_000_000_000n).toString().padStart(9, "0").replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : `${whole}`;
}

interface Status extends VersionStatus { genesis: string; slot: number; network: string }
export interface Account { nonce: number; salt: string }

/**
 * The account of `secret` as the node holds it now: its next nonce and its SALT. **Read before the call is built**
 * from what the registry holds, never after. Another command's call may land between the two reads. Read in this
 * order, the call then carries a nonce that is used already: the pool refuses it, and it is built again or its
 * command says so. Read the other way round it would carry what the registry held before under the account's new
 * nonce, and the pool would take it — a profile sent twice at one revision, an update below the version registered
 * (2026-12-24: two `grain profile` at once on a busy machine, the second a few seconds between its two reads).
 */
export async function accountNow(node: NodeLike, secret: Uint8Array): Promise<Account> {
  return nodeCall<Account>(node, "account_get", { address: toHex(accountId(fromHex(publicKeyOf(secret), 32))) });
}

/** The call that registers `signed` with the deposit the node quotes for its slug, or updates it when its owner
 *  registered the slug before: built from what the registry holds now. */
export async function publishCall(signed: SignedManifest, node: NodeLike, secret: Uint8Array): Promise<GrainCall> {
  const m = signed.manifest;
  const { grain: now, deposit } = await grainQuote(node, m.slug);
  const mine = toHex(accountId(fromHex(publicKeyOf(secret), 32)));
  let call: GrainCall;
  if (now === null) {
    call = { register: signed, deposit };
  } else if (now.owner !== mine) {
    throw new Error(notYours(m.slug, now.owner, "otherwise pick another slug"));
  } else if (now.retired !== null) {
    throw new Error(`${m.slug}: retired at slot ${now.retired}; a retired slug is never used again`);
  } else if (m.version <= now.version) {
    throw new Error(`${m.slug}: version ${now.version} is registered; raise "version" above it`);
  } else {
    call = { update: signed };
  }
  return call;
}

/** Register or update `signed` (`publishCall`), signed with the key file's secret. */
export async function publish(signed: SignedManifest, secret: Uint8Array, s: Signing): Promise<Sent> {
  const account = await accountNow(s.node, secret);
  return submit(await publishCall(signed, s.node, secret), secret, s, { account });
}

/** The call that closes the slug for good (the deposit returns 30 days later), once the registry says it may. */
export async function retireCall(slug: string, node: NodeLike, secret: Uint8Array): Promise<GrainCall> {
  const now = await grainGet(node, slug);
  const mine = toHex(accountId(fromHex(publicKeyOf(secret), 32)));
  if (now === null) throw new Error(`${slug}: not registered`);
  if (now.owner !== mine) throw new Error(`${slug}: registered by another owner`);
  if (now.retired !== null) throw new Error(`${slug}: retired already`);
  return { retire: slug };
}

/** Retire `slug` (`retireCall`), signed with the key file's secret. */
export async function retire(slug: string, secret: Uint8Array, s: Signing): Promise<Sent> {
  const account = await accountNow(s.node, secret);
  return submit(await retireCall(slug, s.node, secret), secret, s, { account });
}

export async function show(node: NodeLike, slug: string): Promise<RegisteredGrain | null> {
  return grainGet(node, slug);
}

/**
 * A key file signs on test networks only (12-grains §10): on the main network the owner's Saltix signs, from a QR code,
 * so no app, username or deposit there is ever a plaintext file's. Throws for `mainnet`; `what` names what the key file
 * would have done.
 */
export function refuseKeyFileOn(network: string, what = "a key file's call"): void {
  if (network === "mainnet") {
    throw new Error(`${what} is refused on the main network: the owner's Saltix signs there (a QR code, without --key); ` +
      "a key file signs on the test network only (12-grains §10)");
  }
}

/** Sign `call` with the key file's secret and submit it, after the network, the balance, the protocol version and the
 *  call's own bounds are checked: what a node would refuse is refused before a transaction is made. */
export async function submit(call: GrainCall, secret: Uint8Array, s: Signing, o: SubmitOptions = {}): Promise<Sent> {
  const status = await nodeCall<Status>(s.node, "node_status");
  refuseKeyFileOn(status.network);
  if (s.genesis !== undefined && status.genesis !== s.genesis.toLowerCase()) {
    throw new Error(`the node is on genesis ${status.genesis}, not ${s.genesis}`);
  }
  const account = o.account ?? await accountNow(s.node, secret);
  const fee = s.fee ?? minimumFee(call);
  const amount = callAmount(call);
  const needs = amount + fee + (o.reserve ?? 0n);
  if (BigInt(account.salt) < needs) {
    throw new Error(`the account has ${account.salt} base units of SALT; this needs ${needs}`);
  }
  const nonce = o.nonce ?? account.nonce;
  // Valid while blocks of the network's versions take its form: up to the slot before a version that refuses it.
  const validUntil = windowFor(call, status, s.validFor);
  const signed = signGrainTx(secret, { nonce, fee, validUntilSlot: validUntil }, call, status.genesis);
  const answer = await nodeCall<{ id: string }>(s.node, "transaction_submit", { transaction: signed.hex });
  // Either form of ConfigureGrain is the same call to its sender (tag 34 or 39, 24-app-studio §2).
  const kind = "configureProven" in call ? "configure" : (["register", "update", "retire", "configure", "access", "rate", "bind", "profile"] as const).find((k) => k in call)!;
  return { call: kind, id: answer.id, fee, amount, nonce, validUntil };
}

/** Wait until the registry shows `done`, at most `ms`, asking every `every` ms; `onWait` is told each time it does not. */
export async function waitFor(node: NodeLike, slug: string, done: (g: RegisteredGrain | null) => boolean, ms: number, every = 3000, onWait?: () => void): Promise<boolean> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (done(await grainGet(node, slug))) return true;
    onWait?.();
    await new Promise((r) => setTimeout(r, every));
  }
  return false;
}

/** The link that asks the owner's wallet to publish `m` (12-grains §10), after what the registry says rules it out:
 *  a retired slug, or a version not above the registered one. Whose the slug is, the wallet checks. */
export async function walletLink(m: Manifest, node: NodeLike): Promise<string> {
  const now = await grainGet(node, m.slug);
  if (now?.retired != null) throw new Error(`${m.slug}: retired at slot ${now.retired}; a retired slug is never used again`);
  if (now && m.version <= now.version) throw new Error(`${m.slug}: version ${now.version} is registered; raise "version" above it`);
  return publishLink(m);
}

/** The signed manifest once the registry holds `m` as a wallet published it (any owner key); null after `ms`. */
export async function waitForPublished(node: NodeLike, m: Manifest, ms: number, every?: number, onWait?: () => void): Promise<SignedManifest | null> {
  let found: SignedManifest | null = null;
  // The content, whatever version the owner's Saltix gave it (12-grains §10: a publishing link proposes the content, the
  // wallet sets the number where the registry moved on), never only the number: the registry at or above our version
  // with other content is somebody else's version, waited past.
  await waitFor(node, m.slug, (g) => {
    if (g?.manifest && g.retired === null && g.manifest.manifest.version >= m.version && sameContent(g.manifest.manifest, m)) found = g.manifest;
    return found !== null;
  }, ms, every, onWait);
  return found;
}
