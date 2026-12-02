// An app put into the Salarium network with no server of its developer's (Saltix 54-apps §4, §5.1, §8.3, §10.5, §11):
// a package on the nodes and a record on the chain. The name's record says which bytes are the app and to which day
// their keeping is paid; the nodes the network places the package on keep it and hand it out, and nobody can switch
// it off — anyone may pay for its keeping, and no keeper's leaving takes it away.
//
// What is published is decided by the chain's own code: the package is made and checked by the chain's client
// (`packageOf`), the price of its keeping is the kernel's (`app_keep`), and every read a decision rests on is proven.
// This module holds the order of the steps and nothing of the rules:
//
//   1. the name — the account's own already, or bought of the network's name issuer where it is free and sold at once;
//   2. the record — `set_app_paid` with what pays for the days asked, what the record already holds counted; the same
//      package set again is nothing to send, and one whose days ran out is paid for longer (`fund_app`);
//   3. the bytes — the core brought through a relay, the manifest first, each blob whole;
//   4. the proof — the keepers counted, then the app opened through another relay as a phone opens it, every byte
//      held to the record.
//
// Each run reads where the chain stands and goes on from there, so one that was cut short is finished by the next:
// no step is sent twice, since a transaction takes its account's nonce as a proven read gave it.
//
// And an app's keeping paid for longer by whoever cares to (`fundApp`): the call is anyone's, which is what keeps
// an app in the network when its owner is gone.
import {
  Refused, packageOf,
  type AppKeepView, type By, type Call, type Chain, type Fields, type Hex, type Judge, type Module, type NameSaleView, type OpenedApp,
  type Package, type PackageForm,
} from "@salarium/client";
import { toHex } from "./bytes.js";
import type { Reached } from "./chain.js";
import { DOCUMENT_KINDS, DocumentRefused, bringDocument, standingOf } from "./documents.js";

/** A name as the chain holds it, of what an app's publisher reads of it (`name_held`). */
export interface HeldName {
  /** The owner's account, its twenty bytes in hex. */
  owner: string;
  version: number;
  /** The app it carries, paid for by the day: its package, its declared bytes, the last day paid for. */
  kept: { package: string; size: string; paid: number; class: number } | null;
}

/** Where a name and its publisher stand, proven under one header. */
export interface Standing {
  /** The header's height, its protocol version, its slot and its base fee, in wei. */
  height: number;
  version: number;
  slot: number;
  baseFee: bigint;
  /** What the publisher's account can spend, in wei, and its nonce; nothing where the state holds no such account. */
  account: { nonce: string; spendable: bigint } | null;
  held: HeldName | null;
  sale: NameSaleView | null;
  /** What the call that sets or funds the app must carry — of a name nobody holds, a first app's —, or why nothing
   *  is priced. */
  keep: AppKeepView | null;
  keepWhy: string | null;
  /** The account's record and the chain's clock as the read gave them: what a call is judged over before it is
   *  signed. */
  judge: Judge;
}

/** The days an app's keeping is priced for: a number of them from the day the call lands on — what a publisher
 *  asks —, or `more` than the app the name carries has, what whoever pays for its keeping asks (the chain's client's
 *  two ways to ask, 58-node-interface §10.4: only the second makes the days asked the days bought). */
export type KeepDays = number | { more: number };

/** What publishing asks of the chain: the read its decisions are made on, the calls it sends, a relay's paths. */
export interface AppChain {
  /** The publisher's account, in the network's written form and as its twenty bytes in hex. */
  readonly signer: { address: string; hex: string };
  /** `name` and the signer's account under one header, with the price of `days` of keeping — of the package named,
   *  or with none of the app the name carries. */
  standing(name: string, set: { package: string; size: string } | null, days: KeepDays): Promise<Standing>;
  /** What a call of the signer's account carrying `value` wei costs beside its value at the most, in wei: the gas
   *  the chain's client counts for it at its fee cap. */
  fee(call: Call, value: bigint, standing: Standing): Promise<bigint>;
  /** That call judged by the network's own rule over the account as `standing` read it, then signed, sent and
   *  waited for until a block applied it: whether it was carried out, and the name of what refused or failed it. */
  send(call: Call, value: bigint, standing: Standing): Promise<{ applied: boolean; reason: string | null }>;
  /** A core's blob put through the relay that reads (54-apps §10.5): the answer's status and its `Retry-After`. */
  put(name: string, pack: string, blob: string, bytes: Uint8Array): Promise<{ status: number; retryAfter: number | null }>;
  /** How many of the core's keepers hold it, of those the network gives it; nothing where the relay does not say. */
  kept(name: string, pack: string): Promise<{ keepers: number; of: number } | null>;
  /** Of `held` — documents the publisher carries — and what the keepers of the package the name carries now give,
   *  the highest count of each kind that package's key signed: a proven read of the app by the chain's client,
   *  every kind asked. `core` is that package's manifest and its blobs' hashes where the publisher holds them, so
   *  that no byte of the app is fetched for it. None where the network keeps that package no more: its documents
   *  went with it. */
  documents(name: string, held: readonly Hex[], core?: PackageCore): Promise<Hex[]>;
  /** A signed document brought to the keepers of `pack` within `waitMs`: kept, or held there already at that count
   *  or a later one; false where its time is past, and it says nothing wherever it stands. */
  bring(name: string, pack: string, signed: Hex, waitMs: number): Promise<boolean>;
  /** The app opened as a phone opens it, through a relay other than the one it was brought through where there is
   *  one: its record proven, its bytes held to it. */
  opened(name: string): Promise<OpenedApp>;
  rest(ms: number): Promise<void>;
}

/** Why an app was not published: a name by which a tool says what to do, and the figures it says it with. */
export class NotPublished extends Error {
  constructor(
    readonly why:
      | "name_form" | "name_reserved" | "name_cooling" | "name_taken" | "name_auction" | "no_issuer" | "no_keeping"
      | "funds" | "call_failed" | "put_refused" | "no_room" | "not_brought" | "not_served" | "another_package"
      /** The app's documents are not at its package's keepers yet: none took them within the wait. */
      | "documents"
      /** Of `fundApp`: the name carries no app; its keeping is paid as far ahead as the network takes. */
      | "no_app" | "paid_ahead",
    readonly detail: Record<string, string> = {},
  ) {
    super(`${why}${Object.keys(detail).length === 0 ? "" : ` ${JSON.stringify(detail)}`}`);
    this.name = "NotPublished";
  }
}

/** A package as whoever made it holds it, for a read of its app that fetches nothing of it: its hash, its
 *  manifest's bytes and the hashes of the blobs the manifest names — its icon, its bundle —, each `0x` and its hex,
 *  as the chain's client takes what its host holds. */
export interface PackageCore {
  package: string;
  manifest: Hex;
  blobs: Hex[];
}

/** `made` as its maker holds it (`PackageCore`): a package names its blobs by their bare hex, which is how a relay's
 *  path writes one. */
export const coreOf = (made: Package): PackageCore => ({
  package: made.package,
  manifest: made.manifest,
  blobs: made.blobs.filter((blob) => blob.kind !== "manifest").map((blob): Hex => `0x${blob.hash.replace(/^0x/, "")}`),
});

/** What a tool says as publishing goes: a step's name with its figures, never a key. */
export type PublishStep =
  | { step: "name"; state: "held" | "bought"; price?: string }
  | { step: "keeping"; state: "paid" | "funded" | "unchanged"; value: string; rate: string; days: number; paid: number }
  | { step: "put"; kind: string; bytes: number; state: "taken" | "held" }
  | { step: "kept"; keepers: number; of: number }
  /** The app's documents brought with its package: how many stand at its keepers. */
  | { step: "documents"; carried: number }
  | { step: "opened"; blobs: number };

export interface PublishOptions {
  /** The days of keeping to leave paid: the least a `set_app_paid` buys where none is said. */
  days?: number;
  /** How long the bytes are waited for at their keepers, in milliseconds (4 minutes unless told). */
  bringMs?: number;
  /** Whether a name that is free is bought (its price is the network's, said in `name`'s step). */
  buyName?: boolean;
  /** The app's documents its publisher holds from before, each as its key signed it, and the package they were last
   *  brought to (64 hex with `0x`; null: carried, and at no package yet) — the project's own copy, so that a run cut
   *  short between a record set and its documents brought loses none. `core` is the package the publisher last
   *  published from here, with its manifest and its blobs' hashes: where it is the one the name carries, its
   *  documents are read with no byte of it fetched. */
  documents?: { held: readonly Hex[]; at: string | null; core?: PackageCore };
  /** Told what the publisher is to hold from here on, each time it changes: the documents and the package they
   *  stand at — null while they are carried and not yet at the package the record names. */
  holding?: (held: readonly Hex[], at: string | null) => void;
  tell?: (step: PublishStep) => void;
  now?: () => number;
}

/** What publishing came to. */
export interface Published {
  name: string;
  package: string;
  /** The record's count of the name's app's changes. */
  version: number;
  /** The last day of the chain the app's keeping is paid for, and the chain's day it was read on. */
  paid: number;
  today: number;
  keepers: number;
  of: number;
  /** Whether anything was sent or brought: false where the network already held this package, paid for and kept. */
  changed: boolean;
}

/**
 * `app` — a package made by `madePackage`, with its blobs' bytes — published under `name`. Throws `NotPublished`
 * where the chain as it stands does not let it, with nothing sent that could not be carried out; a run cut short is
 * finished by the next.
 */
export async function publishApp(
  chain: AppChain, name: string, app: { made: Package; bytes: ReadonlyMap<string, Uint8Array> }, options: PublishOptions = {},
): Promise<Published> {
  const tell = options.tell ?? (() => {});
  const { made } = app;
  const set = { package: made.package, size: made.size };
  const days = options.days ?? 0;
  let changed = false;
  let standing = await chain.standing(name, set, days);
  const setCall: Call = { set_app_paid: { name, package: made.package, size: made.size } };
  const unkept = (now: Standing) =>
    new NotPublished(now.keepWhy === "keeping" ? "no_keeping" : "call_failed", { call: "app_keep", reason: now.keepWhy ?? "", version: String(now.version) });

  // 1. The name.
  if (standing.held === null) {
    const sale = standing.sale;
    if (sale === null || sale.issuer === null) throw new NotPublished("no_issuer", { version: String(standing.version) });
    if (!sale.free) {
      throw new NotPublished(sale.why === "reserved" ? "name_reserved" : sale.why === "cooling" ? "name_cooling" : "name_form");
    }
    if (sale.at_once === null) throw new NotPublished("name_auction", { start: sale.start ?? "" });
    // Nothing is bought for an app the network would not keep, or that its account cannot pay for whole.
    if (standing.keep === null) throw unkept(standing);
    const price = BigInt(sale.at_once);
    if (options.buyName === false) throw new NotPublished("name_taken", { price: sale.at_once, free: "true" });
    const buyCall: Call = { buy_name: { name, issuer: sale.issuer } };
    const keeping = BigInt(standing.keep.value);
    await funded(chain, standing, [[buyCall, price], [setCall, keeping]]);
    const bought = await chain.send(buyCall, price, standing);
    if (!bought.applied) throw new NotPublished("call_failed", { call: "buy_name", reason: bought.reason ?? "" });
    changed = true;
    standing = await settled(chain, name, set, days, (now) => now.held !== null);
    tell({ step: "name", state: "bought", price: sale.at_once });
  }
  // The name is the account's own, or nothing more is said or sent: another account's name is its owner's to
  // publish under.
  const held = standing.held;
  if (held === null || held.owner.toLowerCase() !== chain.signer.hex.toLowerCase()) throw new NotPublished("name_taken");
  if (!changed) tell({ step: "name", state: "held" });

  // 2. The record. The chain's day is the one the price was read on.
  if (standing.keep === null) throw unkept(standing);
  const today = standing.keep.today;
  const same = held.kept?.package === made.package;
  // Whoever brings a package brings its documents with it (54-apps §6): a keeper keeps them with the package, and
  // lets them go with it. What stands at the package this one replaces is read before the record lets it go — by
  // the chain's client, of what the publisher holds and what the keepers give —, and the publisher holds it from
  // then on: a read the network did not answer ends the run here, with nothing sent.
  const mine = options.documents ?? { held: [], at: null };
  let carried: Hex[] = [...mine.held];
  if (!same && held.kept !== null) {
    const core = mine.core?.package === held.kept.package ? mine.core : undefined;
    carried = [...new Set([...carried, ...await chain.documents(name, carried, core)])];
    if (carried.length > 0) options.holding?.(carried, null);
  }
  if (same && held.kept !== null && held.kept.paid >= today) {
    tell({ step: "keeping", state: "unchanged", value: "0", rate: standing.keep.rate, days: held.kept.paid - today + 1, paid: held.kept.paid });
  } else {
    // The same package past its last paid day is paid for longer, its version as it was, for the days a `setApp`
    // buys at the least where none were asked; any other package is set.
    const asked = same ? await chain.standing(name, null, Math.max(days, standing.keep.least)) : standing;
    if (asked.keep === null) throw unkept(asked);
    const value = BigInt(asked.keep.value);
    const call: Call = same ? { fund_app: { name } } : setCall;
    await funded(chain, asked, [[call, value]]);
    const sent = await chain.send(call, value, asked);
    if (!sent.applied) throw new NotPublished("call_failed", { call: same ? "fund_app" : "set_app_paid", reason: sent.reason ?? "" });
    changed = true;
    standing = await settled(chain, name, set, days, (now) => now.held?.kept?.package === made.package && now.held.kept.paid >= today);
    const kept = standing.held!.kept!;
    tell({ step: "keeping", state: same ? "funded" : "paid", value: asked.keep.value, rate: asked.keep.rate, days: asked.keep.days, paid: kept.paid });
  }
  const record = standing.held!;

  // 3. The bytes, the manifest first: a relay takes no blob before the manifest that names it.
  const deadline = (options.now ?? Date.now)() + (options.bringMs ?? 240_000);
  const late = () => (options.now ?? Date.now)() > deadline;
  let before = await chain.kept(name, made.package);
  if (before === null || before.of === 0 || before.keepers < before.of) {
    for (const blob of made.blobs) {
      const bytes = app.bytes.get(blob.kind);
      if (bytes === undefined || bytes.length !== blob.size) throw new TypeError(`the ${blob.kind}'s bytes are not the package's`);
      for (;;) {
        const put = await chain.put(name, made.package.slice(2), blob.hash, bytes);
        if (put.status === 201 || put.status === 200) {
          tell({ step: "put", kind: blob.kind, bytes: blob.size, state: put.status === 201 ? "taken" : "held" });
          changed ||= put.status === 201;
          break;
        }
        // The relay's node has not the record's block yet (404), or cannot take it now: asked again within the wait.
        if (![404, 429, 503, 507].includes(put.status)) throw new NotPublished("put_refused", { kind: blob.kind, status: String(put.status) });
        if (late()) throw new NotPublished(put.status === 507 ? "no_room" : "not_brought", { kind: blob.kind, status: String(put.status) });
        await chain.rest(Math.min(Math.max(put.retryAfter ?? 1, 1), 10) * 1000);
      }
    }
    // 4. The keepers fetch it from the relay, which offers it until they hold it.
    for (;;) {
      before = await chain.kept(name, made.package);
      if (before !== null && before.of > 0) {
        tell({ step: "kept", keepers: before.keepers, of: before.of });
        if (before.keepers >= before.of) break;
      }
      if (late()) throw new NotPublished("not_brought", { keepers: String(before?.keepers ?? 0), of: String(before?.of ?? 0) });
      await chain.rest(2_000);
    }
  } else {
    tell({ step: "kept", keepers: before.keepers, of: before.of });
  }

  // 5. Its documents, where it has any and they are not at this package's keepers already. Of what is carried and
  // what the keepers hold, the chain's client leaves the highest count of each kind the package's key signed: a
  // document of a key the package no longer names ended with that key, and is carried no further.
  if (carried.length > 0 && !(same && mine.at === made.package)) {
    try {
      const standing = await chain.documents(name, carried, coreOf(made));
      const stands: Hex[] = [];
      for (const signed of standing) {
        if (await chain.bring(name, made.package, signed, Math.max(deadline - (options.now ?? Date.now)(), 10_000))) stands.push(signed);
      }
      options.holding?.(stands, made.package);
      tell({ step: "documents", carried: stands.length });
    } catch (error) {
      if (error instanceof DocumentRefused) throw new NotPublished("documents", { stage: "bring", reason: error.why });
      throw error;
    }
  }

  // As a phone opens it: the record proven, the manifest held to it, each blob to the manifest.
  const opened = await chain.opened(name);
  if (opened.manifest === null || opened.app === null) throw new NotPublished("not_served");
  if (opened.app.package !== made.package) throw new NotPublished("another_package", { package: opened.app.package });
  tell({ step: "opened", blobs: opened.blobs.length });
  return {
    name, package: made.package, version: record.version, paid: opened.app.paid, today: opened.today,
    keepers: before.keepers, of: before.of, changed,
  };
}

/** The days an app's keeping is paid for from the chain's day `today` on, that day counted: none past its last paid
 *  day. */
export const daysLeft = (kept: { paid: number }, today: number): number => Math.max(kept.paid - today + 1, 0);

/** What paying for an app's keeping came to. */
export interface Funded {
  name: string;
  /** The record's count of the app's packages: paying for one changes nothing of it. */
  version: number;
  /** What the call carried, in wei. */
  value: string;
  /** The days it bought beyond those paid before, the last day paid for now, and the chain's day it was read on. */
  days: number;
  paid: number;
  today: number;
}

/**
 * The keeping of the app `name` carries paid for `days` days more, by the account of `chain` — its owner's or
 * anyone's (54-apps §5.1). What the call carries is the chain's to say, asked for days more than the app has: the
 * least value that buys them, what its record holds counted, and the days owed where its paid days ended. The days
 * are cut to what the network takes ahead (`most`); throws `NotPublished` — `no_app`, `no_keeping`, `paid_ahead`
 * (nothing to pay: paid that far ahead, or by what the record holds), `funds`, `call_failed` — with nothing sent
 * where the call could not be carried out. `days` of the result are those the record shows bought.
 */
export async function fundApp(chain: AppChain, name: string, days: number, tell: (step: PublishStep) => void = () => {}): Promise<Funded> {
  if (!Number.isSafeInteger(days) || days < 1) throw new RangeError("days: 1 or more");
  const asked = await chain.standing(name, null, { more: days });
  const before = asked.held?.kept ?? null;
  // Nothing is priced: by the chain's own reason — a network that keeps no apps yet, a name that carries none.
  if (asked.keep === null || before === null) {
    const why = asked.keepWhy === "keeping" ? "no_keeping" : asked.keepWhy === "no_app" || before === null ? "no_app" : "call_failed";
    throw new NotPublished(why, { call: "app_keep", reason: asked.keepWhy ?? "", version: String(asked.version) });
  }
  const { today } = asked.keep;
  const left = daysLeft(before, today);
  const value = BigInt(asked.keep.value);
  // Nothing to buy: the days priced are those the app has — the network takes payment no further ahead —, or what
  // its record holds pays for them already.
  if (asked.keep.days <= left || value === 0n) throw new NotPublished("paid_ahead", { days: String(left), most: String(asked.keep.most) });
  const call: Call = { fund_app: { name } };
  await funded(chain, asked, [[call, value]]);
  const sent = await chain.send(call, value, asked);
  if (!sent.applied) throw new NotPublished("call_failed", { call: "fund_app", reason: sent.reason ?? "" });
  // The record shows at least what the price said it buys: a day that turned meanwhile takes nothing of it.
  const least = asked.keep.paid;
  const after = await settled(chain, name, null, { more: days }, (then) => (then.held?.kept?.paid ?? -1) >= least);
  const kept = after.held!.kept!;
  // The days it bought, by the record: its last paid day moved from the one it had, or from the day before the
  // chain's where its paid days had ended.
  const bought = kept.paid - Math.max(before.paid, today - 1);
  tell({ step: "keeping", state: "funded", value: asked.keep.value, rate: asked.keep.rate, days: bought, paid: kept.paid });
  return { name, version: after.held!.version, value: asked.keep.value, days: bought, paid: kept.paid, today };
}

/** Refuses where the account cannot carry `calls` — each with its value and its fee at the most —, by what it
 *  needs and what it has: nothing is sent whose rest would fail for want of coins. */
async function funded(chain: AppChain, standing: Standing, calls: ReadonlyArray<readonly [Call, bigint]>): Promise<void> {
  let need = 0n;
  for (const [call, value] of calls) need += value + await chain.fee(call, value, standing);
  const has = standing.account?.spendable ?? 0n;
  if (has < need) throw new NotPublished("funds", { need: need.toString(), has: has.toString() });
}

/** The standing read again until `there` holds: a read proven under a header a block or two behind the node's
 *  newest shows a call's effect a moment after its receipt. Thirty seconds at the most. */
async function settled(
  chain: AppChain, name: string, set: { package: string; size: string } | null, days: KeepDays, there: (now: Standing) => boolean,
): Promise<Standing> {
  for (let tried = 0; ; tried += 1) {
    const now = await chain.standing(name, set, days);
    if (there(now)) return now;
    if (tried >= 30) throw new NotPublished("call_failed", { reason: "the record did not show the call within its wait" });
    await chain.rest(1_000);
  }
}

/** What a project says of its app, as its manifest's fields (54-apps §4.1): the developer's words. */
export interface AppWords {
  name: Record<string, string>;
  description?: Record<string, string>;
  /** The bits of 12-grains §6. */
  permissions?: number;
  min_host?: number;
  /** The Ed25519 key that signs the app's documents, 64 hex digits, where it has any. */
  app_key?: string | null;
  entry: { sealed: { start: string; connect?: string[] } } | { hosted: { url: string; origins?: string[] } } | { chat: unknown };
}

/**
 * The package of an app's words and bytes, made and checked by the chain's client as every keeper checks one: a
 * sealed app's bundle is `parts.bundle`, its icon `parts.icon` where it has one. A package the nodes would refuse
 * throws the client's `Refused` with the name of the first rule it breaks (`name`, `entry`, `bundle`, `image`, …).
 */
export function madePackage(module: Module, words: AppWords, parts: { bundle?: Uint8Array; icon?: Uint8Array }): {
  made: Package; bytes: Map<string, Uint8Array>;
} {
  const hex = (bytes: Uint8Array) => `0x${toHex(bytes)}`;
  let entry: PackageForm["entry"];
  if ("sealed" in words.entry) {
    if (parts.bundle === undefined) throw new TypeError("a sealed app is published with its bundle");
    entry = { sealed: { bundle: hex(parts.bundle), start: words.entry.sealed.start, connect: words.entry.sealed.connect ?? [] } };
  } else if ("hosted" in words.entry) {
    entry = { hosted: { url: words.entry.hosted.url, origins: words.entry.hosted.origins ?? [] } };
  } else {
    entry = "chat";
  }
  const made = packageOf(module, {
    name: words.name,
    description: words.description ?? {},
    entry,
    permissions: words.permissions ?? 0,
    min_host: words.min_host ?? 1,
    ...(parts.icon === undefined ? {} : { icon: hex(parts.icon) }),
    ...(words.app_key ? { app_key: `0x${words.app_key}` } : {}),
  });
  const bytes = new Map<string, Uint8Array>([["manifest", Uint8Array.from(Buffer.from(made.manifest.slice(2), "hex"))]]);
  if (parts.icon !== undefined) bytes.set("icon", parts.icon);
  if (parts.bundle !== undefined && "sealed" in words.entry) bytes.set("bundle", parts.bundle);
  return { made, bytes };
}

/** A transaction's life in slots, and its fee cap in base fees: the Saltix wallet's own (docs/protocol). */
const VALID_FOR_SLOTS = 600;
const FEE_CAP_TIMES = 2n;

/**
 * What publishing asks of the chain, over the chain as it was reached, for the account of `signer` — a key's
 * account with its public key (`keyOf`), whose secret signs each call in the client's module and is given to
 * nothing else. `opening` gives the reach the app is opened through once it is brought — relays other than the one
 * that reads then, where the release knows more than one; the same reach where none is given.
 */
export function appChain(
  reached: Reached, secret: Uint8Array, signer: { address: string; hex: string; key: string },
  opening: () => Promise<Reached> = async () => reached,
): AppChain {
  const records = (chain: Chain, name: string, set: { package: string; size: string } | null, days: KeepDays) =>
    chain.records([
      { name_held: name }, { name_sale: name }, { address: signer.address }, "clock",
      { app_keep: typeof days === "number" ? { name, days, ...(set === null ? {} : { package: set.package, size: set.size }) } : { name, more: days.more } },
    ]);
  /** The transaction of `call` as the account sends it now, and who signs it. */
  const fieldsOf = (chain: Chain, call: Call, value: bigint, standing: Standing): Fields => {
    const made = chain.light.call(call);
    return {
      nonce: standing.account?.nonce ?? "0",
      max_priority_fee_per_gas: "0",
      max_fee_per_gas: (standing.baseFee * FEE_CAP_TIMES).toString(),
      to: made.hex,
      value: value.toString(),
      data: made.data,
      valid_until: standing.slot + VALID_FOR_SLOTS,
    };
  };
  const by: By = { proof: "key", key: signer.key };
  return {
    signer,
    async standing(name, set, days) {
      const read = await reached.run((chain) => records(chain, name, set, days));
      const [held, sale, account, clock, keep] = read.records;
      const shown = account?.record as { account?: { nonce: string; balance: string; locked: string } } | null | undefined;
      const { header } = read;
      return {
        height: read.height,
        version: header.version,
        slot: header.slot,
        baseFee: BigInt(header.base_fee),
        account: shown?.account ? { nonce: shown.account.nonce, spendable: BigInt(shown.account.balance) - BigInt(shown.account.locked) } : null,
        held: (held?.record ?? null) as HeldName | null,
        sale: (sale?.record ?? null) as NameSaleView | null,
        keep: (keep?.record ?? null) as AppKeepView | null,
        keepWhy: keep?.why ?? null,
        judge: {
          account: account?.bytes ?? null,
          clock: clock?.bytes ?? null,
          under: { height: header.height, version: header.version, slot: header.slot, base_fee: header.base_fee },
        },
      };
    },
    async fee(call, value, standing) {
      return reached.run(async (chain) => {
        const fields = fieldsOf(chain, call, value, standing);
        return BigInt(chain.light.message(fields, by).gas_limit) * BigInt(fields.max_fee_per_gas);
      });
    },
    async send(call, value, standing) {
      return reached.run(async (chain) => {
        const fields = fieldsOf(chain, call, value, standing);
        // The network's own word of the transaction, before it is signed: one it would refuse is not sent.
        const judged = chain.light.message(fields, by, standing.judge);
        if (judged.refused !== undefined) return { applied: false, reason: judged.refused };
        const signed = chain.light.sign(fields, `0x${toHex(secret)}`);
        const sent = await chain.send(signed.envelope);
        if ("refused" in sent) return { applied: false, reason: sent.refused.refusal };
        const came = await chain.wait(signed.envelope, { forMs: 90_000 });
        if ("applied" in came) {
          return { applied: came.applied.receipt.status === 1, reason: came.applied.receipt.reason_name };
        }
        return { applied: false, reason: "used" in came ? "nonce_used" : "expired" in came ? "expired" : "pending" };
      });
    },
    async put(name, pack, blob, bytes) {
      const answer = await reached.ask("PUT", `/_app/${name}/${pack}/${blob}`, bytes);
      const retry = answer.headers["retry-after"];
      return { status: answer.status, retryAfter: retry !== undefined && /^\d{1,4}$/.test(retry) ? Number(retry) : null };
    },
    kept: (name, pack) => keptAt(reached, name, pack),
    documents: async (name, held, core) => {
      try {
        const holds = { ...(core === undefined ? {} : { manifest: core.manifest, blobs: core.blobs }), documents: [...held] };
        return (await standingOf(reached, name, holds, DOCUMENT_KINDS)).documents.map((each) => each.signed);
      } catch (error) {
        // The network keeps the package the name carries no more — its keeping ran past its grace, its bytes are at
        // no keeper —: its documents went with it, and nothing stands to carry on.
        const gone = (error instanceof DocumentRefused && error.why === "no_app")
          || (error instanceof Refused && (error.refusal === "unserved" || error.refusal === "missing"));
        if (gone) return [];
        throw error;
      }
    },
    bring: (name, pack, signed, waitMs) => bringDocument(reached, name, pack, signed, { waitMs }).then(() => true, (error: unknown) => {
      if (error instanceof DocumentRefused && error.why === "lapsed") return false;
      throw error;
    }),
    opened: async (name) => (await opening()).run((chain) => chain.app(name, { forMs: 120_000 })),
    rest: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  };
}

/**
 * How many of a package's keepers hold its core, of those the network gives it, as the relay that reads says it
 * (54-apps §10.5, `kept`): the relay's word, which the app's opening then proves or does not. Nothing where the
 * relay does not say — its node has not the record yet, or answers something else.
 */
export async function keptAt(reached: Reached, name: string, pack: string): Promise<{ keepers: number; of: number } | null> {
  const answer = await reached.ask("GET", `/_app/${name}/${pack.replace(/^0x/, "")}/kept`);
  if (answer.status !== 200) return null;
  try {
    const said = JSON.parse(new TextDecoder().decode(answer.body)) as { keepers?: unknown; of?: unknown };
    const whole = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n >= 0;
    return whole(said.keepers) && whole(said.of) ? { keepers: said.keepers, of: said.of } : null;
  } catch {
    return null;
  }
}
