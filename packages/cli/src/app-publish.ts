// `grain publish`, `grain fund`, `grain show`, `grain doctor` and `grain faucet` on the Salarium network (Saltix
// 54-apps §11): a project put into the network with no server of its developer's — its name's record on the chain,
// its package at the nodes that keep it —, and its keeping paid for by whoever cares to.
// The rules are the chain's own (`@saltix/grain-server`'s apps.ts and chain.ts over the chain's client); this module
// reads the project, says each step in a person's words, logs the steps' codes, and keeps what the project last
// published (`.grain/published.json`). A name's record is set by the account that holds the name: a key file here,
// or its owner's Saltix, to which this computer's paired server key proposes the version — in the app's chat, or by a
// QR code (`publishRun`, console.ts).
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import {
  APP_KEY_FILE, AppKey, CATEGORIES, CHAIN, DocumentRefused, NotPublished, appChain, categoryOf, chainModule, chainWords, daysLeft, freeName, fundApp, retireApp,
  appLink, appWritten, fileAppHolds, handleProblem, coreOf, keptAt, keyFingerprint, madePackage, parseRoles, proposedOffer, publishApp, putDocument,
  reachedNetwork,
  registeredKeyStatus, roleNames, saltHost, serverWord, standingOf,
  type AccountKey, type AppChain, type AppDocuments, type AppOwnWords, type AppWords, type NamePurchase, type NamedApp, type PackageCore, type FreeName, type HeldName, type Manifest,
  type PublishOptions, type PublishStep, type Published, type Reached, type Standing,
} from "@saltix/grain-server";
import { Refused, keyOf, readAddress, type AppHolds, type AppKeepView, type DocumentForm, type Hex, type NameSaleView, type Package } from "@salarium/client";
import { UsageError } from "./args.js";
import { type Bundle, makeBundle } from "./bundle.js";
import { TEMPLATE_NEXT, stillTemplate } from "./connect.js";
import { type Desk, keepProposed, openConsole, ownerIntroduces, proposeNext, readProposed } from "./console.js";
import { type DevLog, EXIT_WAITING, grainDir } from "./devlog.js";
import { HOLDS_FILE, namedReads, namedServers, terminalQr } from "./pair.js";
import { ICON_FILE, type OwnWord, namesNoIcon, readKey, readManifest, sameWords } from "./project.js";
import { PUBLISH_PAGE_FILE, publishPage } from "./publish-flow.js";
import { keepReached, reachFor, relayWords } from "./reach.js";
import { type WaitOut, Waiting } from "./wait.js";

export const PUBLISHED_FILE = join(".grain", "published.json");
/** The app's documents as its publisher carries them between its packages (54-apps §6: whoever brings a package
 *  brings its documents with it): each as its key signed it — public bytes —, and the package they were last
 *  brought to. Written by `grain publish`, so that a run cut short between a record set and its documents brought
 *  loses none. */
export const DOCUMENTS_FILE = join(".grain", "documents.json");
/** The purchases of names begun from here and not ended (55-issuers §5.6), one a network and a name: each written before
 *  its price is sent, removed once the name was taken or its price came back. Without it a name paid for could not be
 *  taken: its owner's alone to read. */
export const PURCHASES_FILE = join(".grain", "purchases.json");

/** What `.grain/published.json` holds: the network, the app's name, and the package the network was last seen to
 *  hold for it from here. */
export interface PublishedState {
  genesis: string;
  name: string;
  package: string;
  version: number;
  /** The last day of the chain the app's keeping was paid for, and when that day ends, in milliseconds since 1970. */
  paid: number;
  paid_until: number;
  at: string;
  /** That package as its maker holds it (`coreOf`: its manifest's bytes, its blobs' hashes — public bytes), so that
   *  the next publish reads the documents that stand at it with nothing of it fetched; absent of a publish made
   *  before it was kept. */
  core?: PackageCore;
}

/** Wei as SALT in digits, exact: `10.5`, `0.000000325`. */
export function saltOfWei(wei: bigint): string {
  const whole = wei / 10n ** 18n;
  const fraction = (wei % 10n ** 18n).toString().padStart(18, "0").replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : `${whole}`;
}

/** A day of the chain's as a date: the day it ends on by UTC, `2027-01-01`. */
const dayEnds = (genesisMs: number, day: number): number => genesisMs + (day + 1) * 86_400_000;
const dateOf = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

/** The app's name on the network: a project's `slug`, a name of the network's form. */
export function appNameOf(manifest: Pick<Manifest, "slug">): string {
  const name = manifest.slug;
  if (typeof name !== "string" || handleProblem({ name }) !== null) {
    throw new Error(`grain.json: the slug "${String(name)}" is no name of the network: 1 to 32 of a-z, 0-9 and _, a letter first, ` +
      "no __ and no _ at the end (people open the app at its address, my-shop.salt for my_shop; a name of 8 characters or more is bought at once, a shorter one by auction)");
  }
  return name;
}

/** A project as it is published: its name, its words, and the bytes its manifest names. */
export interface AppProject {
  dir: string;
  name: string;
  words: AppWords;
  /** A sealed app's page, sealed here: its bytes, and the bundle as `grain.json` names one. */
  bundle?: Uint8Array;
  sealed?: Bundle;
  files?: number;
  icon?: Uint8Array;
}

/** The project `manifestPath` describes, read for publishing: a sealed app's `public/` sealed into its bundle here,
 *  its icon the project's `icon.png` where `grain.json` names one. */
export function readAppProject(manifestPath: string): AppProject {
  const dir = dirname(resolve(manifestPath));
  const { manifest } = readManifest(manifestPath);
  const name = appNameOf(manifest);
  const entry = manifest.entry ?? {};
  const appKey = (manifest as { app_key?: unknown }).app_key;
  if (appKey !== undefined && (typeof appKey !== "string" || !/^[0-9a-f]{64}$/.test(appKey))) {
    throw new Error("grain.json: app_key is the key that signs the app's documents — its server keys, who may use it —, 64 lower-case hex digits: " +
      "grain publish writes it; leave it out and the key file that publishes the app signs them");
  }
  const words: AppWords = {
    ...(appKey === undefined ? {} : { app_key: appKey }),
    name: manifest.name,
    description: manifest.description ?? {},
    permissions: manifest.permissions ?? 0,
    min_host: manifest.min_host ?? 1,
    entry: "sealed" in entry ? { sealed: { start: entry.sealed.start ?? "index.html", connect: entry.sealed.connect ?? [] } }
      : "hosted" in entry ? { hosted: { url: entry.hosted.url, origins: entry.hosted.origins ?? [] } }
        : "chat" in entry ? { chat: {} }
          : (() => { throw new Error("grain.json: entry is sealed (a page in public/), hosted (a page at your own https origin) or chat"); })(),
  };
  const project: AppProject = { dir, name, words };
  if ("sealed" in words.entry) {
    const bundle = makeBundle(join(dir, "public"));
    if (!bundle.files.includes(words.entry.sealed.start)) throw new Error(`grain.json: entry.sealed.start, ${words.entry.sealed.start}, is no file of public/`);
    project.bundle = bundle.zip;
    project.sealed = bundle;
    project.files = bundle.files.length;
  }
  const iconPath = join(dir, ICON_FILE);
  if (!namesNoIcon(manifest.icon)) {
    if (!existsSync(iconPath)) throw new Error(`grain.json names an icon and the project has no ${ICON_FILE}: grain icon <picture> --out ${ICON_FILE} makes one`);
    project.icon = new Uint8Array(readFileSync(iconPath));
  }
  return project;
}

/**
 * A project's words as `grain publish` publishes them: with the key that signs the app's documents (54-apps §6) —
 * the one grain.json names, else the publishing key file's own (`signerKey`, its public key in hex), which
 * `grain publish` then writes into grain.json. One rule for what is published and for what `grain doctor` says would
 * be: a project whose grain.json names no key yet makes, at its next publish, the package that names its key file's.
 */
export const wordsWith = (words: AppWords, signerKey: string): AppWords => ({ ...words, app_key: words.app_key ?? signerKey.replace(/^0x/, "") });

/** `app_key` written into the project's manifest: the public key that signs the app's documents. */
function nameAppKey(manifestPath: string, appKey: string): void {
  const value = JSON.parse(readFileSync(manifestPath, "utf8")) as Record<string, unknown>;
  ((value.manifest ?? value) as Record<string, unknown>).app_key = appKey;
  writeFileSync(manifestPath, JSON.stringify(value, null, 2) + "\n");
}

/** The project's last publish from here on this network, or null. */
export function readPublished(dir: string): PublishedState | null {
  try {
    const state = JSON.parse(readFileSync(join(dir, PUBLISHED_FILE), "utf8")) as PublishedState;
    return state.genesis === CHAIN.genesis && typeof state.name === "string" && typeof state.package === "string" ? state : null;
  } catch {
    return null;
  }
}

const networkWords = (): string => `${CHAIN.network === "mainnet" ? "the main network" : "the test network"} ${CHAIN.genesis.slice(0, 16)}`;

/** Why an app was not published, as what to do about it. `key`: the flag that names the key file, for a hint;
 *  `flags`: the words that reach the same relays again in a command suggested. */
export function refusalWords(e: NotPublished, name: string, signer: string, key: string, flags = ""): string {
  const d = e.detail;
  switch (e.why) {
    case "not_created": return `@${name} carries no app yet: its owner makes it in Saltix first (Apps → Create → Mini-app), then grain publish${flags} proposes this version`;
    case "unpaired": return `the app's documents do not name this computer's key: it is paired with ${appWritten(name)} no longer (its owner removed the server, or paired another in its place) — ` +
      `grain pair --app ${name} --new${flags}, whose QR code the owner scans in Saltix, then grain publish${flags}`;
    case "other_key": return `grain.json names another key for the app's documents (app_key) than ${appWritten(name)} has: a version that names it would end every document of the app — ` +
      `its server keys, who may use it. Remove the app_key line from grain.json: grain publish writes the app's own`;
    case "offer_size": return `the app says more of itself than a QR code carries (its names and descriptions, in every language), and its owner's Saltix has not ` +
      `reached this computer's key in the app's chat yet, where a version of any size is proposed: ${ownerIntroduces(name)}, ` +
      `then grain publish${flags} again — or shorten the descriptions in grain.json, or drop a language, for a code`;
    case "not_confirmed": return `not confirmed in Saltix yet: grain publish${flags} again proposes it anew — its card in the app's chat replaced, or a new code — ` +
      `and brings a version its owner confirmed meanwhile`;
    case "keeping_ended": return `the network holds this very package as ${appWritten(name)}, and its keeping ran out: nothing new is proposed. Its owner pays for more days on the app's page in Saltix — ` +
      `or anyone does, with a key file: grain fund --slug ${name} --key <key file>${flags}`;
    case "name_form": return `"${name}" is no name the network sells (its form, or a word it keeps): choose another slug in grain.json`;
    case "name_reserved": return `"${name}" is a name the network reserves: choose another slug in grain.json`;
    case "name_cooling": return `"${name}" was released lately and is not sold again yet: choose another slug in grain.json, or wait out its thirty days`;
    case "name_taken": return d.returned === "true"
      ? `"${name}" was bought by another account a moment before, and its price is back with ${signer}: choose another slug in grain.json`
      : d.free === "true"
      ? `"${name}" is free and costs ${saltOfWei(BigInt(d.price ?? "0"))} SALT: run grain publish without --no-buy to buy it`
      : `"${name}" is held by another account than ${signer}: its owner publishes it — choose another slug in grain.json, or name the owner's key file with --key`;
    case "name_waits": return `"${name}" is paid for, and the network gives it a minute and a half later: its chain has not gone that far yet — run grain publish again, which pays nothing twice`;
    case "name_paid": return `"${name}" is paid for by ${d.buyer}, and that account alone can take it: name its key file with --key`;
    case "name_auction": return `"${name}" is shorter than 8 characters, and such a name is sold by auction (its first bid ${saltOfWei(BigInt(d.start || "0"))} SALT), in Saltix: a slug of 8 characters or more is bought at once`;
    case "no_issuer": return `${networkWords()} sells no names yet: it runs protocol version ${d.version}, and names are sold from version 4`;
    case "no_keeping": return `${networkWords()} keeps no apps yet: it runs protocol version ${d.version}, and apps are kept, paid for by the day, from version 5 — nothing was bought or sent`;
    case "funds": return `${signer} holds ${saltOfWei(BigInt(d.has ?? "0"))} SALT and this takes ${saltOfWei(BigInt(d.need ?? "0"))} with its fees at the most: nothing was sent` +
      (CHAIN.network === "mainnet" ? "" : ` → grain faucet${key} --wait`);
    case "call_failed": return `the network did not carry out ${d.call ?? "the call"}${d.reason ? ` (${d.reason})` : ""}: run grain publish again — it reads where the chain stands and goes on from there`;
    case "put_refused": return `a relay refused the app's ${d.kind} (HTTP ${d.status}): its bytes are not what the record names — run grain publish again, and report it if it repeats`;
    case "no_room": return `the relay has no room to take the app's ${d.kind} now: run grain publish again in a few minutes (its name and its keeping are paid: nothing is paid twice)`;
    case "not_brought": return d.kind
      ? `the relay did not take the app's ${d.kind} within the wait (HTTP ${d.status}): run grain publish again (its name and its keeping are paid: nothing is paid twice)`
      : `the app's bytes are at ${d.keepers} of its ${d.of} keepers so far: the relay offers them for an hour — grain show says when all hold it, and grain publish again brings them anew`;
    case "not_served": return "the network holds the record and does not serve the app's bytes yet: grain show says where it stands; run grain publish again";
    case "another_package": return `the name's record changed while this ran: another package was set for it — run grain publish${flags} again`;
    case "documents": return "the app's package is in the network, and its documents (its server keys, who may use it) are not at its keepers yet: " +
      "run grain publish again — it brings them, and pays nothing twice";
    case "no_app": return `@${name} carries no app on ${networkWords()}: there is nothing to keep (grain show --slug ${name} says what the chain holds of the name)`;
    case "paid_ahead": return `nothing to pay: ${appWritten(name)}'s keeping is paid for ${d.days} days ahead — as far as this asks, or as the network takes (${d.most} days at the most)`;
  }
}

/** A step of publishing, said. */
export function stepWords(step: PublishStep, name: string, genesisMs: number): string {
  switch (step.step) {
    case "name": return step.state === "paid"
      ? `name     ${step.price === undefined ? "paid for" : `${saltOfWei(BigInt(step.price))} SALT paid`}: @${name} comes in ${step.waits ?? 0} seconds — until then nobody sees which name is bought, so nobody can be first`
      : step.state === "bought" ? `name     @${name} bought${step.price === undefined ? "" : ` for ${saltOfWei(BigInt(step.price))} SALT`}` : `name     @${name} is this account's`;
    case "keeping": {
      const until = dateOf(dayEnds(genesisMs, step.paid));
      // The rate as people count it, by thirty days: what a call carries is the chain's own figure, `value`.
      const rate = `its rate: ${saltOfWei(BigInt(step.rate) * 30n)} SALT for 30 days`;
      return step.state === "unchanged" ? `keeping  paid through ${until} already (${rate})`
        : `keeping  ${saltOfWei(BigInt(step.value))} SALT paid: ${step.state === "funded" ? `${step.days} day${step.days === 1 ? "" : "s"} more` : "the package set"}, kept through ${until} (${rate})`;
    }
    case "put": return `bytes    the ${step.kind}, ${step.bytes} bytes: ${step.state === "taken" ? "taken by the relay" : "held already"}`;
    case "kept": return `keepers  ${step.keepers} of ${step.of} hold it`;
    case "documents": return `documents ${step.carried} of the app's own — its server keys, who may use it — brought with it to its keepers`;
    case "confirmed": return `confirmed in the owner's Saltix: the package set, kept through ${dateOf(dayEnds(genesisMs, step.paid))}`;
    case "opened": return "opened   as a phone opens it: the record proven, every byte held to it";
  }
}

/** What is said of a name whose purchase was begun from here under another slug and has not ended. */
export const unfinishedWords = (name: string): string =>
  `the purchase of "${name}" was begun from here and has not ended: grain publish under that slug finishes it — thirty days after its price was paid the network keeps the price`;

/** Why nothing is to do here but wait: for the keepers, for a relay's room, for the network's move to the version
 *  that sells names and keeps apps, or for the app's owner to confirm in Saltix. */
const WAITED_FOR: ReadonlySet<string> = new Set(["name_waits", "not_brought", "no_room", "not_served", "no_issuer", "no_keeping", "documents", "not_confirmed"]);

/** The purchases kept here, each with the network it is of. A file that cannot be read is said, never taken for none:
 *  what it holds may be paid for. */
function purchasesKept(dir: string): (NamePurchase & { genesis: string })[] {
  const path = join(dir, PURCHASES_FILE);
  if (!existsSync(path)) return [];
  const kept: unknown = JSON.parse(readFileSync(path, "utf8"));
  const whole = (each: Partial<NamePurchase & { genesis: string }> | null) =>
    typeof each?.genesis === "string" && typeof each.name === "string" && typeof each.buyer === "string" &&
    /^0x[0-9a-f]{40}$/i.test(each.issuer ?? "") && /^0x[0-9a-f]{64}$/.test(each.secret ?? "");
  if (!Array.isArray(kept) || !kept.every(whole)) throw new Error(`${path}: not the purchases as grain publish keeps them`);
  return kept as (NamePurchase & { genesis: string })[];
}

/** The purchases begun from here on this network and not ended. */
export const heldPurchases = (dir: string): NamePurchase[] => purchasesKept(dir)
  .filter(({ genesis }) => genesis === CHAIN.genesis).map(({ name, buyer, issuer, secret }) => ({ name, buyer, issuer, secret }));

/** The purchase of `name` on this network kept, or none of it any more; every other stays as it is. It throws where it
 *  cannot be written: nothing is paid then. */
export function holdPurchase(dir: string, name: string, purchase: NamePurchase | null): void {
  const path = join(dir, PURCHASES_FILE);
  const kept = purchasesKept(dir).filter((each) => each.genesis !== CHAIN.genesis || each.name !== name);
  if (purchase !== null) kept.push({ genesis: CHAIN.genesis, ...purchase });
  if (kept.length === 0) return rmSync(path, { force: true });
  mkdirSync(join(dir, ".grain"), { recursive: true });
  const next = `${path}.next`;
  writeFileSync(next, JSON.stringify(kept, null, 2) + "\n", { mode: 0o600 });
  renameSync(next, path);
}

/** The documents the project carries for `name` on this network, and the package they were last brought to. */
function heldDocuments(dir: string, name: string): { held: Hex[]; at: string | null } {
  try {
    const kept = JSON.parse(readFileSync(join(dir, DOCUMENTS_FILE), "utf8")) as { genesis?: unknown; name?: unknown; at?: unknown; held?: unknown };
    if (kept.genesis !== CHAIN.genesis || kept.name !== name || !Array.isArray(kept.held)) return { held: [], at: null };
    const held = kept.held.filter((each): each is Hex => typeof each === "string" && /^0x([0-9a-f]{2})+$/.test(each));
    return { held, at: typeof kept.at === "string" ? kept.at : null };
  } catch {
    return { held: [], at: null };
  }
}

/** The package the project last published from here as `name`, as a read of its app takes one it need not fetch:
 *  none where the file holds none of its form. */
function lastCore(dir: string, name: string): { core?: PackageCore } {
  const core = readPublished(dir)?.core;
  const hex = (value: unknown): value is Hex => typeof value === "string" && /^0x([0-9a-f]{2})+$/.test(value);
  const whole = core !== undefined && typeof core === "object" && core !== null && readPublished(dir)!.name === name
    && hex(core.package) && hex(core.manifest) && Array.isArray(core.blobs) && core.blobs.every(hex);
  return whole ? { core } : {};
}

function holdDocuments(dir: string, name: string, held: readonly Hex[], at: string | null): void {
  try {
    mkdirSync(join(dir, ".grain"), { recursive: true });
    writeFileSync(join(dir, DOCUMENTS_FILE), JSON.stringify({ genesis: CHAIN.genesis, name, at, held }, null, 2) + "\n", { mode: 0o600 });
  } catch {
    // A project that cannot be written to carries what stands at the keepers alone.
  }
}

export interface PublishRun {
  manifestPath: string;
  keyPath: string;
  /** Whether `--key` named the key file: a key file signs only when named, or for a name its account holds. */
  keyNamed: boolean;
  relays: readonly string[];
  days?: number;
  buyName: boolean;
  timeoutMs: number;
  /** Where the owner's Saltix signs: whether its confirmation is waited for (`--no-wait`: the code is shown, and
   *  the command ends), and where the wait is said. */
  wait: boolean;
  /** `--code`: propose the version by a QR code whatever the app's console could carry (12-grains §10: one way at a
   *  time — the card in the owner's console, and the code only where the console did not get it, or where asked). */
  code?: boolean;
  out: WaitOut;
  log: DevLog;
  print: (line: string) => void;
}

/** Who sets the record of a project's name (`signingOf`). */
export type Signing =
  /** A key file here: `--key` named it, or its account holds the name (`owns`). */
  | { by: "key_file"; account: AccountKey; owns: boolean }
  /** Nobody holds the name, and no key file was named to own it: `account` is the key file's that is here, if one
   *  is. */
  | { by: "nobody"; account: AccountKey | null }
  /** The account that holds the name, in its owner's Saltix: `owner`, its address; `server`, this computer's
   *  paired key that proposes to it, or why there is none; `named`, the name as a proven read left it — the key
   *  that signs the app's documents now, the server keys its document names. */
  | { by: "owner"; owner: string; server: AppKey | NoServerKey; named: NamedApp; reads: (slug: string) => Promise<NamedApp> };

/**
 * Who sets the record of `project`'s name, read off the chain before anything is made — one rule for what
 * `grain publish` does, what `grain doctor` says it would, and whether `grain status` says a page's computer is to
 * be paired (`chainKeyState`): the key file at `keyPath` where `--key` named it
 * (`keyNamed`) or its account holds the name; nobody where nobody holds the name and no key file was named; else
 * the account that holds it, in its owner's Saltix — the app was made there, and this computer proposes to it by
 * the server key it was paired with. `before` is the name as that read proved it.
 */
export async function signingOf(
  project: Pick<AppProject, "dir" | "name">, reached: Reached, keyPath: string, keyNamed: boolean, flags: string,
): Promise<{ before: Standing; signing: Signing }> {
  const secret = existsSync(keyPath) ? readKey(keyPath) : null;
  const read = secret === null ? null : keyOf(reached.module, `0x${Buffer.from(secret).toString("hex")}` as Hex, CHAIN.prefix);
  const account: AccountKey | null = read === null ? null : { address: read.address, hex: read.hex, key: read.public, secret: secret! };
  const before = await appChain(reached, null).standing(project.name, null, 0);
  const owns = account !== null && before.held !== null && before.held.owner.toLowerCase() === account.hex.toLowerCase();
  if (account !== null && (keyNamed || owns)) return { before, signing: { by: "key_file", account, owns } };
  if (before.held === null) return { before, signing: { by: "nobody", account } };
  const reads = namedReads(project.dir, reached, reachedNetwork(reached).genesis);
  return {
    before,
    signing: {
      by: "owner", owner: readAddress(reached.module, before.held.owner, CHAIN.prefix).address,
      server: pairedKey(project.dir, project.name, reached, flags), named: await reads(project.name), reads,
    },
  };
}

/**
 * A project's words as the signer `signing` names publishes them — with the key that signs the app's documents
 * (54-apps §6), which a package carries on (§11): a key file's own unless grain.json names another, and of an app
 * its owner's Saltix signs for, the one its documents are signed by now.
 */
export const wordsFor = (words: AppWords, signing: Signing): AppWords => {
  const key = signing.by === "owner" ? signing.named.appKey : signing.account?.key ?? null;
  return key === null ? words : wordsWith(words, key);
};

/** Why this computer has no key to propose an app's version with, and the command that gives it one. */
export interface NoServerKey {
  why: string;
  next: string;
}

/** What a computer with no key of `owner`'s app `name` is told, by every command that meets it — `grain publish`,
 *  `grain doctor`, `grain status` —, in one wording. */
export const noKeyWords = (name: string, owner: string, server: NoServerKey): string => `@${name} is ${owner}'s, and ${server.why}`;

/**
 * The server key this project was paired with (`app.key`), where it is the key of the app `name` on the network
 * reached: what proposes the app's versions to its owner's Saltix. Else why there is none to propose with, and
 * what to do about it. Whether the app names the key is the chain's to say (`proposedOffer`, `registeredKeyStatus`).
 */
function pairedKey(dir: string, name: string, reached: Reached, flags: string): AppKey | NoServerKey {
  const path = join(dir, APP_KEY_FILE);
  const pair = `grain pair --app ${name}${flags}`;
  if (!existsSync(path)) {
    return { why: `this computer holds no key of the app to propose a version with: it is paired once, by a QR code the app's owner scans in Saltix`, next: pair };
  }
  let key: AppKey;
  try {
    key = AppKey.parse(readFileSync(path, "utf8"));
  } catch (e) {
    return { why: `app.key is not a server key (${(e as Error).message})`, next: `${pair} --new` };
  }
  const { name: network, genesis } = reachedNetwork(reached);
  if (key.slug !== name) return { why: `app.key is the server key of ${appWritten(key.slug)}, and this project is ${appWritten(name)} (grain.json's slug): one app, one key`, next: `${pair} --new` };
  if (!key.isFor(network, genesis)) {
    return {
      why: `app.key is for ${key.network} ${key.genesis}, and this release of the SDK is of ${network} ${genesis.slice(0, 16)} (a test network begins again under a new genesis)`,
      next: `${pair} --new`,
    };
  }
  return key;
}

/**
 * `grain publish`: the project put into the network. Exit 0 once the network holds the package — its record set and
 * paid for, its bytes at their keepers, the app opened back through another relay —, 1 where something is to do
 * (said, with nothing sent that could not be carried out), 75 where only the network — or the owner's Saltix — is
 * waited for.
 *
 * **Who sets the name's record** is read off the chain before anything is made: a key file here, where `--key`
 * names it or its account holds the name; else the account that holds it, in its owner's Saltix — the app was made
 * there, and this computer, paired with it (`app.key`), proposes the version in the app's chat, or by a QR code where
 * that chat has not reached it (12-grains §10). Either
 * way the rest is the same run: the bytes, the keepers, the documents, the app opened back.
 */
export async function publishRun(run: PublishRun): Promise<number> {
  const { log, print } = run;
  const project = readAppProject(run.manifestPath);
  log.at(project.dir);
  const key = run.keyNamed ? ` --key ${run.keyPath}` : "";
  const flags = relayWords(run.relays);
  if (run.keyNamed && !existsSync(run.keyPath)) {
    log.step("signer", "refused", "no_key_file");
    throw new Error(`${run.keyPath}: no key file. --key names the key file of the account that owns the app, or will own it (grain init makes owner.key)`);
  }
  const reached = await reachFor(project.dir, run.relays, log);
  let signerWords = "the name's owner";
  // The app's console, where the owner confirms in Saltix: held while the command runs, closed as it ends.
  let desk: Desk | null = null;
  try {
    // The opening goes through the other relays, where there is one (`Reached.others`): chosen when it is asked, by
    // the relay that reads then.
    const opening = async () => reached.others();
    // Whose the name is, read before anything is made or said of who signs.
    const { before, signing } = await signingOf(project, reached, run.keyPath, run.keyNamed, flags);
    const genesisMs = await reached.run(async (client) => client.light.status.chain.time);
    const words = wordsFor(project.words, signing);
    let chain: AppChain;
    let proposing: PublishOptions["propose"];
    let waiting: Waiting | null = null;
    // The version proposed in the app's console, by this run or by one before it: what a newer proposal takes the place of, and
    // what is told that the version is published.
    let proposed = readProposed(project.dir, project.name);
    if (signing.by === "key_file") {
      const { account, owns } = signing;
      signerWords = account.address;
      // Another account's name is its owner's to publish under, whatever key file was named: said before anything
      // is said of who signs.
      if (before.held !== null && !owns) {
        log.step("signer", "refused", "not_owner");
        print(refusalWords(new NotPublished("name_taken"), project.name, account.address, key));
        return 1;
      }
      log.step("signer", "ok", owns ? "key_owner" : "key_named");
      print(`signed by ${run.keyPath}: ${account.address} ${owns ? "owns" : "will own"} @${project.name}`);
      chain = appChain(reached, account, opening);
    } else if (signing.by === "nobody") {
      // An app is made by the account that will own it: in its owner's Saltix, or — a test network with no phone —
      // by a key file that `--key` names.
      log.step("signer", "refused", signing.account === null ? "no_key_file" : "key_not_named");
      print(`@${project.name} is not registered yet. Its owner makes the app in Saltix (Apps → Create → Mini-app) and pairs this computer (grain pair --app ${project.name}${flags}): ` +
        "grain publish then proposes each version to their Saltix. " + (signing.account === null
        ? "On the test network a key file may own an app instead: grain init makes owner.key → grain publish --key owner.key"
        : `Or a key file owns it, which signs a first publish only when --key names it: its account, ${signing.account.address}, will own the app → grain publish --key ${run.keyPath}${flags}`));
      return 1;
    } else {
      // The name is its owner's account's, which no key here signs for: this computer's paired server key proposes
      // the version, and its owner confirms it in Saltix.
      const { owner, server, reads } = signing;
      signerWords = owner;
      if (!(server instanceof AppKey)) {
        log.step("signer", "refused", "no_server_key");
        print(`${noKeyWords(project.name, owner, server)} → ${server.next}, then grain publish${flags}`);
        return 1;
      }
      log.step("signer", "ok", "owner_wallet");
      print(`@${project.name} is ${owner}'s: its owner confirms each version in Saltix, proposed by this computer's paired key ${keyFingerprint(server.publicKey)} — nothing is signed for the account here`);
      chain = appChain(reached, null, opening);
      const version = before.held!.version + 1;
      let shown = 0;
      let carded = false;
      proposing = {
        offer: async (over, keep) => {
          // The name is read anew for each offer: the server keys and the package as they stand now.
          const { text, link, until } = proposedOffer(reached, project.name, made.made, over, await reads(project.name), server.secret(), Date.now());
          waiting?.done();
          // One way at a time (12-grains §10): the card in the app's console, where its owner's Saltix said hello
          // to this computer's key; a code only where the console did not get the card, or where one is asked for —
          // and then the console is reached only to tell the cards an earlier run left that they are approved no more.
          if (!run.code || proposed !== null) {
            desk ??= await openConsole(project.dir, reached, server, fileAppHolds(join(project.dir, HOLDS_FILE), reachedNetwork(reached).genesis), log);
          }
          const { way, kept } = await proposeNext(desk, { text, link }, { name: project.name, package: made.made.package, version }, proposed, run.code === true);
          keepProposed(project.dir, proposed = kept);
          carded = way.by === "card";
          if (carded) {
            print(shown === 0
              ? `Publish ${appWritten(project.name)} v${version}: the update waits in the app's chat in its owner's Saltix (Apps → the chat of ${appWritten(project.name)} → Review and approve): ` +
                `the owner checks what it shows and confirms. ${keepWords(keep, genesisMs)}`
              : `nobody confirmed within the offer's 30 minutes: proposed again in the app's chat, in the same card's place`);
            log.step("offer", "waiting", shown === 0 ? "carded" : "carded_again");
          } else {
            // No code is large enough for an app that says this much of itself: its console is its one way.
            if (way.by !== "code" || link === null) throw new NotPublished("offer_size");
            grainDir(project.dir);
            writeFileSync(join(project.dir, PUBLISH_PAGE_FILE), await publishPage(link, project.name, version));
            print(await terminalQr(link, run.out.tty));
            print(shown === 0
              ? `Publish ${appWritten(project.name)} v${version}: scan the QR code with the app owner's Saltix (0.4.18 or later: the phone's camera, or the scanner in Saltix), check what it shows and confirm. ${keepWords(keep, genesisMs)}`
              : `nobody confirmed within the code's 30 minutes: a new code for ${appWritten(project.name)} v${version}`);
            print(`  page  ${join(project.dir, PUBLISH_PAGE_FILE)} (the QR code for a browser)`);
            print(`  link  ${link}`);
            // Where the console was there to carry it, the one thing that keeps a version from coming to the chat.
            if (shown === 0 && desk !== null) print(`  chat  the app's chat carries a version in the code's place once ${ownerIntroduces(project.name)}`);
            log.step("offer", "waiting", shown === 0 ? "shown" : "renewed");
          }
          shown += 1;
          if (run.wait) {
            print(carded
              ? "Waiting for the owner's Saltix… (Ctrl-C stops; grain publish again brings a version confirmed meanwhile)"
              : "Waiting for the owner's Saltix… (Ctrl-C stops; grain publish again shows a new code, and brings a version confirmed meanwhile)");
            waiting = new Waiting(run.out, "waiting");
          }
          return until;
        },
        looked: () => waiting?.at(carded
          ? "the name's record does not carry the package yet (the owner approves it in the app's chat)"
          : "the name's record does not carry the package yet (the owner scans the QR code and confirms)"),
        ...(run.wait ? {} : { waitMs: 0 }),
      };
    }
    let made: ReturnType<typeof madePackage>;
    try {
      made = madePackage(reached.module, words, { ...(project.bundle ? { bundle: project.bundle } : {}), ...(project.icon ? { icon: project.icon } : {}) });
    } catch (e) {
      if (!(e instanceof Refused)) throw e;
      log.step("package", "refused", e.refusal);
      throw new Error(`the network would not keep this app: ${e.message} (grain lint says what a manifest may hold)`);
    }
    log.step("package", "ok", undefined, { core: made.made.core, blobs: made.made.blobs.length });
    print(`${project.name} on ${networkWords()}: package ${made.made.package.slice(2, 18)}…, ${made.made.core} bytes` +
      (project.files === undefined ? "" : ` (${project.files} files of public/)`));
    // The key that signs the app's documents is public, and written into grain.json before anything is sent or
    // shown, so that the project makes the same package wherever it is built.
    if (project.words.app_key === undefined && words.app_key != null) {
      nameAppKey(run.manifestPath, words.app_key);
      print(signing.by === "key_file"
        ? `its documents — its server keys, who may use it — are signed by ${run.keyPath} too: grain.json names its public key (app_key)`
        : "its documents — its server keys, who may use it — are signed in its owner's Saltix: grain.json names that key's public half (app_key)");
    }
    const purchases = heldPurchases(project.dir);
    for (const { name } of purchases) if (name !== project.name) print(unfinishedWords(name));
    const done = await publishApp(chain, project.name, made, {
      ...(run.days === undefined ? {} : { days: run.days }),
      ...(proposing === undefined ? {} : { propose: proposing }),
      buyName: run.buyName,
      purchase: { held: purchases.find(({ name }) => name === project.name) ?? null, keep: (purchase) => holdPurchase(project.dir, project.name, purchase) },
      bringMs: run.timeoutMs,
      documents: { ...heldDocuments(project.dir, project.name), ...lastCore(project.dir, project.name) },
      holding: (held, at) => holdDocuments(project.dir, project.name, held, at),
      tell: (step) => {
        waiting?.done();
        waiting = null;
        log.step(`publish_${step.step}`, "ok", "state" in step ? step.state : undefined,
          step.step === "kept" ? { keepers: step.keepers, of: step.of } : step.step === "put" ? { bytes: step.bytes } : step.step === "keeping" ? { days: step.days }
            : step.step === "documents" ? { carried: step.carried } : {});
        print(stepWords(step, project.name, genesisMs));
      },
    }).finally(() => waiting?.done());
    keepReached(project.dir, reached);
    const until = dayEnds(genesisMs, done.paid);
    // What was proposed in the app's console is told what became of it: this version is published, and a card of
    // another proposal has nothing left to approve.
    if (proposed !== null && proposed.cards.length > 0 && signing.by === "owner" && signing.server instanceof AppKey) {
      desk ??= await openConsole(project.dir, reached, signing.server, fileAppHolds(join(project.dir, HOLDS_FILE), reachedNetwork(reached).genesis), log);
      await desk?.settle(proposed.cards, proposed.package === done.package
        ? `Version ${done.version} is published.`
        : `Version ${done.version} is published: this proposal is no longer the one to approve.`);
      if (desk !== null) keepProposed(project.dir, null);
    }
    recordPublished(project.dir, done, until, coreOf(made.made));
    recordInManifest(run.manifestPath, done.version, project.sealed);
    log.step("published", "ok", done.changed ? "published" : "unchanged", { version: done.version, keepers: done.keepers });
    print(done.changed
      ? `published: ${appWritten(project.name)} v${done.version} is in the network — ${done.keepers} of ${done.of} keepers hold it, its keeping is paid through ${dateOf(until)}`
      : `nothing to publish: the network holds this package as ${appWritten(project.name)} v${done.version} (${done.keepers} of ${done.of} keepers; kept through ${dateOf(until)})`);
    print(`anyone may pay for its keeping, so nobody can switch it off: grain show --slug ${project.name} says where it stands`);
    print(`people open it in Saltix at ${saltHost(project.name)}, and from anywhere by ${appLink(project.name)}`);
    return 0;
  } catch (e) {
    keepReached(project.dir, reached);
    if (e instanceof NotPublished) {
      const waiting = WAITED_FOR.has(e.why);
      log.step("published", waiting ? "waiting" : "refused", e.why);
      print(refusalWords(e, project.name, signerWords, key, flags));
      return waiting ? EXIT_WAITING : 1;
    }
    throw chainWords(e);
  } finally {
    (desk as Desk | null)?.close();
  }
}

/** What the owner's Saltix will ask for the next package's keeping, as the chain prices it now — said beside the
 *  code, so that nobody meets a sum on the phone that the computer did not name. */
function keepWords(keep: AppKeepView | null, genesisMs: number): string {
  if (keep === null) return "";
  const until = dateOf(dayEnds(genesisMs, keep.paid));
  return BigInt(keep.value) === 0n
    ? `Its keeping is paid through ${until} already: the owner pays the transaction's fee alone.`
    : `Its keeping takes ${saltOfWei(BigInt(keep.value))} SALT from the owner's account, kept through ${until}, and the transaction's fee.`;
}

function recordPublished(dir: string, done: Published, until: number, core: PackageCore): void {
  const state: PublishedState = {
    genesis: CHAIN.genesis, name: done.name, package: done.package, version: done.version, paid: done.paid, paid_until: until,
    at: new Date().toISOString(), core,
  };
  mkdirSync(join(dir, ".grain"), { recursive: true });
  writeFileSync(join(dir, PUBLISHED_FILE), JSON.stringify(state, null, 2) + "\n");
}

/**
 * `grain.json` as the network now holds the app: the version the record counts — the page reads it as
 * `grain_info.version` — and, of a sealed page, the bundle that was published (`entry.sealed`'s hash and size, as
 * `grain bundle` writes them). The file in git then says what each version was, and a CI that rebuilds the bundle
 * finds `grain.json` unchanged. Written only where it differs.
 */
export function recordInManifest(manifestPath: string, version: number, bundle: Bundle | undefined): void {
  const value = JSON.parse(readFileSync(manifestPath, "utf8")) as Record<string, unknown>;
  const manifest = (value.manifest ?? value) as { version?: unknown; entry?: { sealed?: { bundle?: unknown; size?: unknown } } };
  const sealed = bundle === undefined ? undefined : manifest.entry?.sealed;
  if (manifest.version === version && (sealed === undefined || (sealed.bundle === bundle!.hash && sealed.size === bundle!.size))) return;
  manifest.version = version;
  if (sealed !== undefined) {
    sealed.bundle = bundle!.hash;
    sealed.size = bundle!.size;
  }
  writeFileSync(manifestPath, JSON.stringify(value, null, 2) + "\n");
}

/** A project changed since the version the network holds, in the words `grain lint` and `grain doctor` both use. */
const changedSince = (version: number): string => `public/ or grain.json changed since v${version}: grain publish sets v${version + 1}`;

/** The project's package as the chain's own code makes it, its key left out where `keyless` asks; or why the network
 *  would not keep one. Nothing of the network is asked. */
async function packageHere(manifestPath: string, keyless = false):
  Promise<{ error: string } | ({ error: null; project: AppProject } & ReturnType<typeof madePackage>)> {
  try {
    const project = readAppProject(manifestPath);
    const { app_key, ...unsigned } = project.words;
    const words = keyless || app_key === undefined ? unsigned : project.words;
    return { error: null, project, ...madePackage(await chainModule(), words, { ...(project.bundle ? { bundle: project.bundle } : {}), ...(project.icon ? { icon: project.icon } : {}) }) };
  } catch (e) {
    if (e instanceof Refused) return { error: `package: the network would not keep this app: ${e.message}` };
    if (e instanceof Error && !(e instanceof TypeError)) return { error: e.message };
    throw e;
  }
}

/** The files `grain draft` leaves, by the package's parts. */
export const DRAFT_FILES = { manifest: "manifest", icon: "icon.png", bundle: "bundle.zip" } as const;

/**
 * `grain draft`: the app as whoever is shown it before it is published holds it (Saltix 48-agents §17.1) — the very
 * package `grain publish` would bring, with no key of its documents named, since it may have none yet —, its parts as files in
 * `out`, and nothing there of a draft before. Only a sealed app has one: a hosted page is at its own address, and an
 * app that is its chat alone has no page.
 */
export async function draftApp(manifestPath: string, out: string): Promise<{ error: string } | { error: null; name: string; size: number; files: Record<string, string> }> {
  const here = await packageHere(manifestPath, true);
  if (here.error !== null) return here;
  if (!("sealed" in here.project.words.entry)) return { error: "entry: only a sealed app — a page in public/ — can be shown as a draft" };
  mkdirSync(out, { recursive: true });
  let size = 0;
  const files: Record<string, string> = {};
  for (const [part, file] of Object.entries(DRAFT_FILES)) {
    const bytes = here.bytes.get(part);
    rmSync(join(out, file), { force: true });
    if (bytes === undefined) continue;
    writeFileSync(join(out, file), bytes);
    files[part] = file;
    size += bytes.length;
  }
  return { error: null, name: here.project.name, size, files };
}

/**
 * What `grain lint` says of a project by the network's own rules, with nothing of the network asked. `error`: why
 * the network would not keep the app — the chain's own code makes its package and checks it as every node that
 * keeps one does, so nothing passes a lint that a publish would be refused for. Else `line`, lint's last: where the
 * last `grain publish` from here left the project on this network — not published from here, published as it is
 * here, or changed since —, and what is left, in `grain doctor`'s words; never "ready" while something is. What the
 * chain holds now is `grain doctor`'s to ask.
 */
export async function lintApp(manifestPath: string): Promise<{ error: string } | { error: null; line: string }> {
  const here = await packageHere(manifestPath);
  if (here.error !== null) return here;
  const { project, made: { package: pack } } = here;
  const state = readPublished(project.dir);
  const took = state !== null && state.name === project.name ? state : null;
  const left: string[] = [];
  let where: string;
  if (took === null) {
    where = "not published from here yet";
    left.push("grain publish (grain doctor says what a first publish takes)");
  } else if (took.package === pack) {
    where = `published from here as it is, v${took.version} on ${networkWords()}, its keeping paid through ${dateOf(took.paid_until)} (grain doctor asks the chain now)`;
  } else {
    where = `v${took.version} was published from here on ${networkWords()}`;
    left.push(changedSince(took.version));
  }
  if (stillTemplate(project.dir)) left.push(TEMPLATE_NEXT);
  const head = `${appWritten(project.name)}: no errors; ${where}`;
  return { error: null, line: left.length > 0 ? `${head}; left: ${left.join("; ")}` : `${head}. A change to public/ or grain.json is its next version: grain publish` };
}

export interface FundRun {
  dir: string;
  name: string;
  keyPath: string;
  days: number;
  relays: readonly string[];
  log: DevLog;
  print: (line: string) => void;
}

/**
 * `grain fund`: the keeping of the app `name` carries paid for `days` days more, by the key file's account — its
 * owner's or anyone's: the call changes nothing of an app but the day it is kept through, and it is why nobody
 * switches one off. Exit 0 once the record shows the days (or where there is nothing to pay), 1 where something is
 * to do, said with nothing sent, 75 where only the network is waited for.
 */
export async function fundRun(run: FundRun): Promise<number> {
  const { log, print, name } = run;
  if (handleProblem({ name }) !== null) throw new UsageError(`--slug: "${name}" is no name of the network (a-z, 0-9 and _, a letter first)`);
  if (!existsSync(run.keyPath)) {
    log.step("signer", "refused", "no_key_file");
    throw new Error(`${run.keyPath}: no key file. An app's keeping is paid for by the account whose key file signs: name one with --key (grain init makes owner.key)`);
  }
  const reached = await reachFor(run.dir, run.relays, log);
  const secret = readKey(run.keyPath);
  const signer = keyOf(reached.module, `0x${Buffer.from(secret).toString("hex")}` as Hex, CHAIN.prefix);
  // Who pays, said before anything is signed.
  print(`${appWritten(name)} on ${networkWords()}: ${run.days} day${run.days === 1 ? "" : "s"} more of its keeping, paid by ${run.keyPath} (${signer.address})`);
  try {
    const told: PublishStep[] = [];
    const done = await fundApp(appChain(reached, { address: signer.address, hex: signer.hex, key: signer.public, secret }), name, run.days, (step) => told.push(step));
    const genesisMs = await reached.run(async (client) => client.light.status.chain.time);
    keepReached(run.dir, reached);
    for (const step of told) print(stepWords(step, name, genesisMs));
    log.step("funded", "ok", undefined, { days: done.days, version: done.version });
    print(`paid: ${appWritten(name)} v${done.version} is kept through ${dateOf(dayEnds(genesisMs, done.paid))}` +
      (done.days < run.days ? ` — ${done.days} days of the ${run.days} asked: the network takes payment no further ahead` : ""));
    return 0;
  } catch (e) {
    keepReached(run.dir, reached);
    if (e instanceof NotPublished) {
      const nothing = e.why === "paid_ahead";
      const waiting = WAITED_FOR.has(e.why);
      log.step("funded", nothing ? "ok" : waiting ? "waiting" : "refused", e.why);
      print(refusalWords(e, name, signer.address, ` --key ${run.keyPath}`));
      return nothing ? 0 : waiting ? EXIT_WAITING : 1;
    }
    throw chainWords(e);
  }
}

export interface RetireRun {
  dir: string;
  name: string;
  keyPath: string;
  /** Whether the name is given up too. */
  release: boolean;
  relays: readonly string[];
  log: DevLog;
  print: (line: string) => void;
}

/**
 * `grain retire`: the app a key file's account owns taken off the network — its record names no package from then:
 * nobody opens it, and its keepers keep it no more — with the name kept, and what its record holds of the keeping, for
 * its next app; with `release`, the name given up too. An app its owner made in Saltix is taken off there. Exit 0 once
 * the record shows it (or where there is nothing to take off), 1 where something is to do, said with nothing sent.
 */
export async function retireRun(run: RetireRun): Promise<number> {
  const { log, print, name } = run;
  if (handleProblem({ name }) !== null) throw new UsageError(`--slug: "${name}" is no name of the network (a-z, 0-9 and _, a letter first)`);
  if (!existsSync(run.keyPath)) {
    log.step("signer", "refused", "no_key_file");
    throw new Error(`${run.keyPath}: no key file. An app is taken off by the account that owns its name: name its key file with --key ` +
      "— an app its owner made in Saltix is taken off there (the app's page: Danger zone → Delete for good)");
  }
  const reached = await reachFor(run.dir, run.relays, log);
  const secret = readKey(run.keyPath);
  const signer = keyOf(reached.module, `0x${Buffer.from(secret).toString("hex")}` as Hex, CHAIN.prefix);
  // What it does, and whose call it is, said before anything is signed.
  print(`@${name} on ${networkWords()}: ` + (run.release
    ? "its app taken off and its name given up — anyone may buy it once its cooldown is past"
    : "its app taken off — nobody opens it, and the nodes keep it no more —, the name kept with what its record holds of the keeping") +
    `; signed by ${run.keyPath} (${signer.address})`);
  try {
    const done = await retireApp(appChain(reached, { address: signer.address, hex: signer.hex, key: signer.public, secret }), name, run.release);
    keepReached(run.dir, reached);
    log.step("retired", "ok", done.did, { version: done.version });
    print(done.did === "not_held" ? `nothing to take off: nobody holds @${name} on ${networkWords()}`
      : done.did === "no_app" ? `nothing to take off: @${name} carries no app — its name is the account's still (grain retire --release gives it up)`
      : done.did === "released" ? `released: @${name} is nobody's now, and its app (v${done.version}) is opened by nobody and kept no more`
      : `taken off: ${appWritten(name)} v${done.version} is opened by nobody and kept no more; the name is still ${signer.address}'s, and grain publish ` +
        "puts an app under it again, what its record holds of the keeping counted");
    return 0;
  } catch (e) {
    keepReached(run.dir, reached);
    if (e instanceof NotPublished) {
      log.step("retired", "refused", e.why === "call_failed" ? e.detail.reason || e.why : e.why);
      print(e.why === "name_taken" ? `@${name} is held by another account than ${signer.address}: only its owner takes its app off — name the owner's key file with --key`
        : e.why === "call_failed" && e.detail.reason === "keep_owed"
          ? `${appWritten(name)}'s keeping is owed for days past its last paid one, which taking its app off pays first from what its record holds, and it holds too little: ` +
            `grain fund --slug ${name} --days 1 --key ${run.keyPath}, then grain retire again — or give the name up, which owes nothing: grain retire --release`
          : refusalWords(e, name, signer.address, ` --key ${run.keyPath}`));
      return 1;
    }
    throw chainWords(e);
  }
}

/** What the chain holds of a name, for `grain show`. */
export interface Shown {
  name: string;
  network: string;
  genesis: string;
  height: number;
  held: HeldName | null;
  sale: NameSaleView | null;
  /** The name is anyone's to buy, learned with no node told which: nothing was asked by it, `sale` neither. */
  free: FreeName | null;
  /** What thirty days more of the app's keeping cost now, where it carries one: the chain's own price, asked for
   *  days more than the app has — `days` of them from its day `today`, the days it is paid for and thirty beyond,
   *  fewer where the network takes payment no further ahead; what its record holds is counted, and the days owed
   *  where its paid days ended. */
  month: AppKeepView | null;
  keepers: { keepers: number; of: number } | null;
  /** When the app's last paid day ends, in milliseconds since 1970. */
  paid_until: number | null;
}

/** `grain show`: what the chain holds of `name`, each fact proven, and how many of its app's keepers hold it — the
 *  relay's word. */
export async function showRun(dir: string, name: string, relays: readonly string[], log: DevLog, json: boolean, print: (line: string) => void): Promise<number> {
  if (handleProblem({ name }) !== null) throw new UsageError(`--slug: "${name}" is no name of the network (a-z, 0-9 and _, a letter first)`);
  const reached = await reachFor(dir, relays, log);
  try {
    // A name that is anyone's to buy is said to no node, and there is nothing else to show of it.
    const free = await freeName(reached, name);
    if (free !== null) {
      const shown: Shown = { name, network: CHAIN.network, genesis: CHAIN.genesis, height: free.height, held: null, sale: null, free, month: null, keepers: null, paid_until: null };
      log.step("record", "ok", "free");
      print(json ? JSON.stringify(shown, null, 2)
        : `@${name} on ${networkWords()}: free — it is bought at once for ${saltOfWei(BigInt(free.price))} SALT; its first grain publish buys it`);
      keepReached(dir, reached);
      return 0;
    }
    // What thirty days more cost is the chain's to say: asked as days more than the app has.
    const read = await reached.run((chain) => chain.records([{ name_held: name }, { name_sale: name }, { app_keep: { name, more: 30 } }]));
    const genesisMs = await reached.run(async (chain) => chain.light.status.chain.time);
    const held = (read.records[0]?.record ?? null) as HeldName | null;
    const sale = (read.records[1]?.record ?? null) as NameSaleView | null;
    const month = (read.records[2]?.record ?? null) as AppKeepView | null;
    const left = held?.kept && month ? daysLeft(held.kept, month.today) : 0;
    const keepers = held?.kept ? await keptAt(reached, name, held.kept.package).catch(() => null) : null;
    keepReached(dir, reached);
    const shown: Shown = {
      name, network: CHAIN.network, genesis: CHAIN.genesis, height: read.height, held, sale, free: null, month, keepers,
      paid_until: held?.kept ? dayEnds(genesisMs, held.kept.paid) : null,
    };
    log.step("record", "ok", held === null ? "free" : held.kept ? "app" : "name");
    if (json) {
      print(JSON.stringify(shown, null, 2));
      return 0;
    }
    if (held === null) {
      const price = sale?.at_once ? `it is bought at once for ${saltOfWei(BigInt(sale.at_once))} SALT` : sale?.start ? `it is sold by auction, its first bid ${saltOfWei(BigInt(sale.start))} SALT` : "it is not sold";
      print(`@${name} on ${networkWords()}: ${sale?.free ? `free — ${price}; its first grain publish buys it` : `not sold (${sale?.why ?? "the network sells no names yet"})`}`);
      return 0;
    }
    print(`@${name} on ${networkWords()}, proven at block ${read.height}:`);
    print(`  owner    ${readAddress(reached.module, held.owner, CHAIN.prefix).address}`);
    if (held.kept === null) {
      print("  app      none: the name is a person's, or its app is not published yet (grain publish)");
      return 0;
    }
    const more = month === null ? 0 : month.days - left;
    print(`  app      v${held.version}, package ${held.kept.package.slice(2, 18)}…, ${held.kept.size} bytes as the nodes keep them`);
    print(`  keeping  ${left > 0 ? `paid through ${dateOf(shown.paid_until!)} (${left} day${left === 1 ? "" : "s"})` : `its paid days ended on ${dateOf(shown.paid_until!)}: the nodes keep it a week longer`}` +
      (month === null ? "" : more > 0 ? `; ${more} days more cost ${saltOfWei(BigInt(month.value))} SALT, and anyone may pay them (grain fund --slug ${name})`
        : "; paid as far ahead as the network takes"));
    print(`  keepers  ${keepers === null ? "the relay asked does not say" : `${keepers.keepers} of ${keepers.of} hold its bytes`}`);
    return 0;
  } catch (e) {
    throw chainWords(e);
  }
}

/** The answer of a test network's faucet (58-node-interface §5.8). */
type FaucetAnswer = { granted: { envelope: Hex; amount: string } } | { refused: { reason: string; retry_ms?: number } };

/**
 * `grain faucet`: test coins for `address` — or the key file's account — from the network's purse, found by asking
 * each relay whether its node keeps one. With `wait`, until a block took the grant and the account's record shows
 * it. Exit 0 granted, 1 refused (said, with when to ask again), 75 granted and not in a block within the wait.
 */
export async function faucetRun(
  dir: string, given: { address?: string; keyPath: string }, relays: readonly string[], wait: boolean, log: DevLog, print: (line: string) => void,
): Promise<number> {
  if (CHAIN.network === "mainnet") throw new UsageError("the main network has no faucet: SALT there is bought or earned");
  const reached = await reachFor(dir, relays, log);
  try {
    const address = given.address ?? keyOf(reached.module, `0x${Buffer.from(readKey(given.keyPath)).toString("hex")}` as Hex, CHAIN.prefix).address;
    // The network keeps one purse, on one node: each relay is asked whether its node is the one.
    let purse: number | null = null;
    for (let place = 0; place < reached.relays.length && purse === null; place += 1) {
      const status = await reached.call<{ faucet?: unknown }>(place, "node_status").catch(() => null);
      if (status !== null && status.faucet !== undefined && status.faucet !== null) purse = place;
    }
    if (purse === null) {
      log.step("grant", "refused", "no_faucet");
      print(`no relay of ${networkWords()} that answered keeps a faucet now: try again in a minute`);
      return 1;
    }
    const answer = await reached.call<FaucetAnswer>(purse, "faucet_request", { address });
    if ("refused" in answer) {
      const { reason, retry_ms: retry } = answer.refused;
      log.step("grant", "refused", reason);
      const again = retry === undefined ? "" : `: ask again in ${retry >= 120_000 ? `${Math.ceil(retry / 60_000)} minutes` : `${Math.ceil(retry / 1000)} seconds`}`;
      print(reason === "too_soon" ? `the faucet granted this address, or this computer's network, within the hour${again}`
        : reason === "empty" ? "the faucet's purse is empty: its keeper fills it again"
          : `the faucet refused (${reason})${again}`);
      return 1;
    }
    const amount = saltOfWei(BigInt(answer.granted.amount));
    log.step("grant", "ok", "granted");
    if (!wait) {
      print(`${amount} SALT granted to ${address}: in the account within a few seconds (grain faucet --wait waits for it)`);
      return 0;
    }
    const came = await reached.run((chain) => chain.wait(answer.granted.envelope, { forMs: 60_000 }));
    keepReached(dir, reached);
    if (!("applied" in came)) {
      log.step("grant", "waiting", "not_in_a_block");
      print(`${amount} SALT granted to ${address}, and no block took the grant within a minute: ask again`);
      return EXIT_WAITING;
    }
    print(`${amount} SALT granted to ${address}: in its account at block ${came.applied.height}`);
    return 0;
  } catch (e) {
    throw chainWords(e);
  }
}

/** A line of `grain doctor`: what was looked at, how it stands, and what to run where something is to do. */
export interface DoctorFinding {
  ok: boolean;
  /** Nothing to do but wait for the network. */
  waiting?: boolean;
  what: string;
  detail: string;
  next?: string;
}

/** The days of keeping below which `grain doctor` says an app's are running out: the week an owner has to pay
 *  before its last paid day, as the week of grace is the one after it. */
export const KEEPING_SOON_DAYS = 7;

/**
 * What `grain doctor` says of an app the chain holds as the project makes it: its keeping — ended, the nodes keeping
 * it a week longer; or within `KEEPING_SOON_DAYS` of its end, which is something to do while there is time —, then
 * its bytes at their keepers. An app is "published" only where it is paid for and every keeper holds it.
 */
export function publishedFindings(app: {
  name: string; version: number;
  /** The days it is paid for from the chain's day on, and the date its last paid day ends. */
  left: number; until: string;
  keepers: { keepers: number; of: number } | null;
}): DoctorFinding[] {
  const { name, version, left, until, keepers } = app;
  if (left <= 0) {
    return [{ ok: false, what: "keeping", detail: `${appWritten(name)} v${version}: its paid days ended on ${until} — the nodes keep it a week longer, and then let it go`, next: "grain fund (30 days more; anyone may pay)" }];
  }
  const whole = keepers !== null && keepers.of > 0 && keepers.keepers >= keepers.of;
  const held: DoctorFinding = whole
    ? { ok: true, what: "publish", detail: `published: ${appWritten(name)} v${version}, ${keepers.keepers} of ${keepers.of} keepers hold it, kept through ${until}` }
    : {
      ok: false, waiting: keepers !== null, what: "publish",
      detail: `${appWritten(name)} v${version} is set and paid through ${until}; ${keepers === null ? "the relay asked does not say who holds its bytes" : `${keepers.keepers} of its ${keepers.of} keepers hold its bytes so far`}`,
      next: "grain publish (it brings the bytes anew and waits for the keepers)",
    };
  if (left > KEEPING_SOON_DAYS) return [held];
  return [held, { ok: false, what: "keeping", detail: `${appWritten(name)}'s keeping is paid through ${until}: ${left} day${left === 1 ? "" : "s"} more`, next: "grain fund (30 days more; anyone may pay)" }];
}

/** What `grain doctor` came to: its findings, the next step in words, and its outcome — `done`, something to `fix`,
 *  or only `waiting` for the network. */
export interface Doctored {
  findings: DoctorFinding[];
  next: string;
  outcome: "done" | "fix" | "waiting";
}

/**
 * What the project's next version would change of what its app says of itself — its names, its descriptions, its
 * icon —, against the manifest the name carries (`own`: its owner's words, given in Saltix where the app was made
 * there); null where it changes none. The owner is told the same before confirming a version; this tells the
 * developer before the code is shown. A name still the template's — the slug, as `grain init` writes it where no
 * name is given — is a thing to fix: nobody means to rename an owner's app to its slug. Any other difference is the
 * developer's to mean, and is said as what the version does. `made` is the package the project makes: an icon is
 * told from another by its blob's hash there.
 */
export function ownWordsChanged(project: Pick<AppProject, "name" | "words">, made: Pick<Package, "blobs">, own: AppOwnWords | null): DoctorFinding | null {
  if (own === null) return null;
  const bare = (hex: string): string => hex.replace(/^0x/, "").toLowerCase();
  const icon = made.blobs.find((blob) => blob.kind === "icon")?.hash;
  const changed: OwnWord[] = [
    ...(sameWords(project.words.name, own.name) ? [] : ["name" as const]),
    ...(sameWords(project.words.description, own.description) ? [] : ["description" as const]),
    ...((icon === undefined ? null : bare(icon)) === own.icon ? [] : ["icon" as const]),
  ];
  if (changed.length === 0) return null;
  const was = own.name.en ?? Object.values(own.name)[0] ?? "";
  if (changed.includes("name") && sameWords(project.words.name, { en: project.name })) {
    return {
      ok: false, what: "words",
      detail: `grain.json still names the app by its slug, and its owner named it "${was}" in Saltix: the next version would rename it` +
        (changed.length > 1 ? ` (and change its ${changed.filter((word) => word !== "name").join(" and ")})` : ""),
      next: `set "name" in grain.json to the app's own, ${JSON.stringify(own.name)}, or to the name you mean; then grain doctor`,
    };
  }
  const now = project.words.name.en ?? Object.values(project.words.name)[0] ?? "";
  const each = changed.map((word) => word === "name" ? `its name ("${was}" becomes "${now}")`
    : word === "icon" ? (icon === undefined ? "its icon (this project has none: the app would lose its own)" : "its icon")
      : "its description");
  return {
    ok: true, what: "words",
    detail: `the next version changes what the app says of itself — ${each.join(", ")} —, and its owner is told so before confirming it`,
  };
}

/**
 * `grain doctor`: where the project in `dir` stands on the Salarium network, and the exact next step — the project
 * and what it makes on this computer first, then what the chain holds of its name, each fact proven. `gitOk` says
 * whether the project keeps its keys out of git; `program`, whether it has a chat or a server: what starts it
 * and what of it waits for its part of the network is said.
 */
export async function doctorRun(
  dir: string, keyPath: string, relays: readonly string[], log: DevLog, checks: { gitOk: boolean; program: boolean },
): Promise<Doctored> {
  const findings: DoctorFinding[] = [];
  const manifestPath = join(dir, "grain.json");
  let project: AppProject | null = null;
  try {
    project = readAppProject(manifestPath);
    findings.push({ ok: true, what: "project", detail: `grain.json: ${appWritten(project.name)}${project.files === undefined ? "" : `, ${project.files} files of public/`}${project.icon ? ", icon.png" : ", no icon (grain icon makes one)"}` });
  } catch (e) {
    findings.push({ ok: false, what: "project", detail: (e as Error).message, next: existsSync(manifestPath) ? "fix grain.json and public/ (grain lint says what is wrong)" : "grain init <dir> (or cd into your app's project)" });
  }
  findings.push(checks.gitOk
    ? { ok: true, what: "git", detail: ".gitignore keeps *.key and .grain/ out of git" }
    : { ok: false, what: "git", detail: ".gitignore does not keep *.key and .grain/ out of git", next: "add app.key, *.key and .grain/ to .gitignore" });
  if (checks.program) {
    const page = project !== null && !("chat" in project.words.entry);
    findings.push({
      ok: true, what: "program",
      detail: "the app's chat is answered while its program runs (npm start, with the key a scan in the owner's Saltix paired: grain status says how it stands). " +
        (page ? "Payments, and what the page asks of its program, are not on this network yet: they are coming" : "Its payments are not on this network yet: they are coming"),
    });
  }
  if (project !== null) {
    const reached = await reachFor(dir, relays, log);
    try {
      const flags = relayWords(relays);
      // Who would set the name's record, by the rule grain publish goes by: the package it would make names the
      // key that signs the app's documents accordingly.
      const { before, signing } = await signingOf(project, reached, keyPath, false, flags);
      const genesisMs = await reached.run(async (client) => client.light.status.chain.time);
      keepReached(dir, reached);
      let made: ReturnType<typeof madePackage> | null = null;
      try {
        made = madePackage(reached.module, wordsFor(project.words, signing),
          { ...(project.bundle ? { bundle: project.bundle } : {}), ...(project.icon ? { icon: project.icon } : {}) });
        findings.push({ ok: true, what: "package", detail: `${made.made.package.slice(2, 18)}…, ${made.made.core} bytes: the network's own check takes it` });
      } catch (e) {
        if (!(e instanceof Refused)) throw e;
        findings.push({ ok: false, what: "package", detail: `the network would not keep it: ${e.message}`, next: "fix what it names in grain.json or public/, then grain doctor" });
      }
      const faucet = CHAIN.network === "mainnet" ? "" : "grain faucet --wait, then ";
      const held = before.held;
      if (signing.by === "owner") {
        // The app is its owner's account's, made in their Saltix: this computer proposes, and its owner confirms.
        const { owner, server, named } = signing;
        const unnamed = server instanceof AppKey ? registeredKeyStatus(namedServers(named), server.publicKey) : null;
        if (!(server instanceof AppKey)) {
          findings.push({ ok: false, what: "key", detail: noKeyWords(project.name, owner, server), next: `${server.next} (not your app? choose another slug in grain.json)` });
        } else if (unnamed !== null) {
          findings.push({
            ok: false, what: "key",
            detail: `@${project.name} is ${owner}'s, and its documents do not name this computer's key ${keyFingerprint(server.publicKey)}: it is paired with the app no longer`,
            next: `grain pair --app ${project.name} --new${flags}`,
          });
        } else {
          findings.push({ ok: true, what: "key", detail: `@${project.name} is ${owner}'s: its owner confirms each version in Saltix, proposed by this computer's paired key ${keyFingerprint(server.publicKey)}` });
        }
        if (project.words.app_key !== undefined && named.appKey !== null && project.words.app_key !== named.appKey) {
          findings.push({ ok: false, what: "package", detail: refusalWords(new NotPublished("other_key"), project.name, owner, ""), next: "remove the app_key line from grain.json, then grain doctor" });
        }
        const says = made === null ? null : ownWordsChanged(project, made.made, named.words);
        if (says !== null) findings.push(says);
        if (made !== null) {
          if (held!.kept === null) {
            findings.push({ ok: false, what: "publish", detail: refusalWords(new NotPublished("not_created"), project.name, owner, "", flags), next: "grain doctor again once the app is made" });
          } else if (held!.kept.package !== made.made.package) {
            findings.push({ ok: false, what: "publish", detail: changedSince(held!.version), next: `grain publish${flags} (the app's owner confirms the version in Saltix: in the app's chat there, or by a QR code the command shows)` });
          } else {
            const keepers = await keptAt(reached, project.name, held!.kept.package).catch(() => null);
            findings.push(...publishedFindings({
              name: project.name, version: held!.version, left: daysLeft(held!.kept, before.keep?.today ?? 0),
              until: dateOf(dayEnds(genesisMs, held!.kept.paid)), keepers,
            }));
          }
        }
      } else if (signing.account === null) {
        findings.push({
          ok: false, what: "key", detail: `${keyPath}: no key file, and @${project.name} is not registered yet`,
          next: `its owner makes the app in Saltix (Apps → Create → Mini-app), then grain pair --app ${project.name}${flags} here — or, on the test network, a key file owns it: grain init makes owner.key`,
        });
      } else {
        const { account } = signing;
        findings.push({ ok: true, what: "key", detail: `${keyPath}: the account ${account.address} signs what this project publishes` });
        if (made !== null) {
          // The price of this very package, and what the account holds, under one header.
          const standing = await appChain(reached, account).standing(project.name, { package: made.made.package, size: made.made.size }, 0);
          const has = standing.account?.spendable ?? 0n;
          if (held === null) {
            const { sale, free } = standing;
            const price = free?.price ?? (sale?.free ? sale.at_once : null);
            if ((free === null && (sale === null || sale.issuer === null)) || standing.keep === null) {
              findings.push({ ok: false, waiting: true, what: "network", detail: `${networkWords()} runs protocol version ${standing.version}: names are sold from version 4 and apps kept from version 5`, next: "grain doctor again once it has moved" });
            } else if (price === null) {
              findings.push({ ok: false, what: "name", detail: `@${project.name} is not sold at once (${sale?.why ?? "a name under 8 characters is sold by auction, in Saltix"})`, next: "choose another slug in grain.json: 8 characters or more are bought at once" });
            } else {
              const need = BigInt(price) + BigInt(standing.keep.value);
              const enough = has >= need + need / 100n;
              findings.push({
                ok: false, what: "publish",
                detail: `not published: @${project.name} is free — its name ${saltOfWei(BigInt(price))} SALT, its keeping ${saltOfWei(BigInt(standing.keep.value))} SALT for ${standing.keep.days} days, and the fees; the account holds ${saltOfWei(has)} SALT`,
                next: `${enough ? "" : faucet}grain publish --key ${keyPath}`,
              });
            }
          } else if (held.kept === null || held.kept.package !== made.made.package) {
            findings.push({
              ok: false, what: "publish",
              detail: held.kept === null ? `@${project.name} is this account's and carries no app yet` : changedSince(held.version),
              next: `${standing.keep !== null && has < BigInt(standing.keep.value) ? faucet : ""}grain publish`,
            });
          } else {
            const keepers = await keptAt(reached, project.name, held.kept.package).catch(() => null);
            findings.push(...publishedFindings({
              name: project.name, version: held.version, left: daysLeft(held.kept, standing.keep?.today ?? 0),
              until: dateOf(dayEnds(genesisMs, held.kept.paid)), keepers,
            }));
          }
        }
      }
    } catch (e) {
      const words = chainWords(e).message;
      findings.push({ ok: false, waiting: true, what: "network", detail: words, next: "grain doctor again once the network answers" });
    }
  }
  const first = findings.find((f) => !f.ok && !f.waiting) ?? findings.find((f) => !f.ok);
  const outcome = first === undefined ? "done" : first.waiting ? "waiting" : "fix";
  return { findings, outcome, next: first?.next ?? "nothing: the app is in the network (a change to public/ or grain.json is its next version: grain publish)" };
}

// ── An app's documents (54-apps §6.1): its server keys, who may use it ──

export interface SaidRun {
  /** Where the chain's facts are kept between runs, and the app's project, where the command runs in one. */
  dir: string;
  manifestPath: string;
  /** The app's name on the network. */
  name: string;
  /** The key file that signs: the key the app's package names for its documents. */
  keyPath: string;
  relays: readonly string[];
  log: DevLog;
  print: (line: string) => void;
}

/** Why a document was not brought, as what to do about it. */
function saidWords(e: DocumentRefused, name: string, keyPath: string): string {
  switch (e.why) {
    case "no_app": return `@${name} carries no app on ${networkWords()}: grain publish puts one there first (grain show --slug ${name} says what the chain holds of the name)`;
    case "no_key": return `${appWritten(name)}'s package names no key for its documents: run grain publish in its project — it names the publishing key file's (grain.json's app_key) — and then this again`;
    case "not_its_key": return `${appWritten(name)}'s documents are signed by another key than ${keyPath}'s: name the key file its package names with --key (grain.json's app_key is its public key)`;
    case "form": return `the network would not take this${e.detail === "" ? "" : `: ${e.detail}`} — nothing was signed`;
    case "stale": return `${appWritten(name)} was given a later word of this kind while this ran: run it again — it reads what stands now`;
    case "lapsed": return "the document's time was past before a keeper took it: run it again";
    case "not_kept": return `no keeper of ${appWritten(name)} took the document within the wait${e.detail === "" ? "" : ` (${e.detail})`}: run it again — nothing is paid, and what stood stands until it is taken`;
  }
}

/** What the asker holds of the app, so that its bytes are not fetched for a question of its documents: the project's
 *  own package where the command runs in the app's project, nothing elsewhere. */
function projectHolds(reached: Reached, run: SaidRun): AppHolds {
  if (!existsSync(run.manifestPath)) return {};
  try {
    const project = readAppProject(run.manifestPath);
    if (project.name !== run.name) return {};
    const { made } = madePackage(reached.module, project.words, { ...(project.bundle ? { bundle: project.bundle } : {}), ...(project.icon ? { icon: project.icon } : {}) });
    const { manifest, blobs } = coreOf(made);
    return { manifest, blobs };
  } catch {
    // A project that does not read is no reason to refuse a question of the chain: the app's bytes are fetched.
    return {};
  }
}

/**
 * One document of the app's said and brought: `say` is given where the app's documents stand, and gives what the
 * next one of its kind says, whether that is what stands already, and a line of it for a person. Nothing is signed
 * where nothing changes; what is signed is held to its kind's rules by the chain's own client first.
 */
async function saidRun(
  run: SaidRun, step: "servers" | "access",
  say: (reached: Reached, standing: AppDocuments) => Said,
): Promise<number> {
  const { log, print, name } = run;
  if (handleProblem({ name }) !== null) throw new UsageError(`--slug: "${name}" is no name of the network (a-z, 0-9 and _, a letter first)`);
  if (!existsSync(run.keyPath)) {
    log.step("signer", "refused", "no_key_file");
    throw new Error(`${run.keyPath}: no key file. An app's documents are signed by the key its package names — the key file that published it, ` +
      "unless grain.json's app_key names another: name it with --key");
  }
  const reached = await reachFor(run.dir, run.relays, log);
  const secret = readKey(run.keyPath);
  try {
    const standing = await standingOf(reached, name, projectHolds(reached, run));
    if (standing.appKey === null) throw new DocumentRefused("no_key");
    const { said, same, line } = say(reached, standing);
    if (same) {
      keepReached(run.dir, reached);
      log.step(step, "ok", "unchanged");
      print(`nothing to change: ${line} already`);
      return 0;
    }
    const put = await putDocument(reached, name, standing, secret, said);
    keepReached(run.dir, reached);
    log.step(step, "ok", "kept", { count: Number(put.count) });
    print(`${line} — signed by ${run.keyPath}, kept by the network (its word number ${put.count} of this kind)`);
    return 0;
  } catch (e) {
    keepReached(run.dir, reached);
    if (e instanceof DocumentRefused) {
      const waiting = e.why === "not_kept" || e.why === "stale" || e.why === "lapsed";
      log.step(step, waiting ? "waiting" : "refused", e.why);
      print(saidWords(e, name, run.keyPath));
      return waiting ? EXIT_WAITING : 1;
    }
    throw chainWords(e);
  }
}

const short = (key: string): string => `${key.replace(/^0x/, "").slice(0, 16)}…`;

/** What a document of a kind is to say next, whether that is what stands already, and a line of it for a person. */
export interface Said {
  said: DocumentForm["said"];
  same: boolean;
  line: string;
}

/**
 * The app's server keys and its category, said whole — what is named replaces what stood (54-apps §6.1, kind 1). A
 * server key is named with its own word that it serves this app: `servers` are key files of this computer, whose
 * word is signed here, or words a server elsewhere gave (`<key>:<proof>`, 64 and 128 hex digits); none names none,
 * and no key speaks for the app. Without a category the one that stands stays.
 */
export function serversSaid(
  reached: Pick<Reached, "light">, name: string, standing: Pick<AppDocuments, "appKey" | "said">, servers: readonly string[], category: string | undefined,
): Said {
  if (standing.appKey === null) throw new DocumentRefused("no_key");
  const keys = servers.map((text) => {
    const given = /^([0-9a-f]{64}):([0-9a-f]{128})$/i.exec(text);
    if (given !== null) return { key: `0x${given[1]!.toLowerCase()}` as Hex, proof: `0x${given[2]!.toLowerCase()}` as Hex };
    if (!existsSync(text)) {
      throw new UsageError(`--server ${text.length > 40 ? `${text.slice(0, 16)}…` : text}: a server's key file on this computer (server.key), or the word a server ` +
        "elsewhere gave for this app — <its key>:<its proof>, 64 and 128 hex digits");
    }
    return serverWord(reached as Reached, name, standing.appKey!, readKey(text));
  });
  const stood = standing.said?.servers ?? null;
  const asked = category === undefined ? stood?.category ?? 0 : categoryOf(category);
  if (asked === null) throw new UsageError(`--category ${category}: 0 to 9, or ${CATEGORIES.join(", ")}`);
  const now = keys.map((each) => each.key).sort();
  const same = stood !== null && stood.category === asked && JSON.stringify([...stood.keys].map((key) => key.toLowerCase()).sort()) === JSON.stringify(now);
  const line = `${appWritten(name)}'s server keys: ${keys.length === 0 ? "none — nothing speaks for it but its package" : keys.map((each) => short(each.key)).join(", ")}; category ${CATEGORIES[asked]}`;
  return { said: { servers: { keys, category: asked } }, same, line };
}

/**
 * Who may use the app, said whole — anyone, or its owner and members —, and its members with their roles (54-apps
 * §6.1, kind 2; 24-app-studio §2a). `members` are `<address>:<roles>`, an address read by the chain's own code; the
 * owner is the name's, and no document names it. An app that said nothing of its access is open to all with no
 * member, and that is said already only where a document says it.
 */
export function accessSaid(
  module: Reached["module"], name: string, standing: Pick<AppDocuments, "documents" | "said">, open: boolean, members: readonly string[],
): Said {
  const named = members.map((text) => {
    const at = text.lastIndexOf(":");
    const roles = at < 0 ? null : parseRoles(text.slice(at + 1));
    if (roles === null) throw new UsageError(`--member ${text}: <address>:<roles> — roles user, developer, viewer joined by +, or 1 to 7`);
    try {
      const who = readAddress(module, text.slice(0, at).trim(), CHAIN.prefix);
      return { address: who.address, hex: who.hex.toLowerCase(), roles };
    } catch (e) {
      if (!(e instanceof Refused)) throw e;
      throw new UsageError(`--member ${text}: no address of ${networkWords()} (${CHAIN.prefix}1…)`);
    }
  });
  const stood = standing.said?.access ?? null;
  const written = (list: ReadonlyArray<{ hex: string; roles: number }>) => JSON.stringify([...list].sort((a, b) => a.hex.localeCompare(b.hex)).map((each) => [each.hex, each.roles]));
  const speaks = stood !== null && standing.documents.some((each) => each.kind === 2 && !each.lapsed) && !standing.said!.silent.includes(2);
  const same = speaks && stood.public === open && written(stood.members.map((each) => ({ hex: each.account.toLowerCase(), roles: each.roles }))) === written(named);
  const line = `${appWritten(name)} is ${open ? "open to anyone" : "its owner's and its members' alone"}; ` +
    (named.length === 0 ? "no members" : `members: ${named.map((each) => `${each.address} (${roleNames(each.roles).join("+")})`).join(", ")}`);
  return { said: { access: { public: open, members: named.map((each) => ({ account: each.address, roles: each.roles })) } }, same, line };
}

/** `grain configure` on the Salarium chain (`serversSaid`). */
export const configureRun = (run: SaidRun, servers: readonly string[], category: string | undefined): Promise<number> =>
  saidRun(run, "servers", (reached, standing) => serversSaid(reached, run.name, standing, servers, category));

/** `grain access` on the Salarium chain (`accessSaid`). */
export const accessRun = (run: SaidRun, open: boolean, members: readonly string[]): Promise<number> =>
  saidRun(run, "access", (reached, standing) => accessSaid(reached.module, run.name, standing, open, members));
