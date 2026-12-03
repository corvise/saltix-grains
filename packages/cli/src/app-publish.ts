// `grain publish`, `grain fund`, `grain show`, `grain doctor` and `grain faucet` on the Salarium network (Saltix
// 54-apps §11): a project put into the network with no server of its developer's — its name's record on the chain,
// its package at the nodes that keep it —, and its keeping paid for by whoever cares to.
// The rules are the chain's own (`@saltix/grain-server`'s apps.ts and chain.ts over the chain's client); this module
// reads the project, says each step in a person's words, logs the steps' codes, and keeps what the client holds
// between runs (`.grain/chain.json`: the chain's public facts) and what the project last published
// (`.grain/published.json`).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import {
  CATEGORIES, CHAIN, DocumentRefused, NotPublished, appChain, categoryOf, chainFailure, chainModule, daysLeft, endpointText, fundApp, handleProblem,
  coreOf, keepChain, keptAt, keptChain, madePackage, parseRoles, publishApp, putDocument, reachChain, roleNames, serverWord, standingOf,
  type AppDocuments, type AppWords, type PackageCore, type HeldName, type Manifest, type PublishStep, type Published, type Reached,
} from "@saltix/grain-server";
import { NodeError, Refused, keyOf, readAddress, type AppHolds, type AppKeepView, type DocumentForm, type Hex, type NameSaleView } from "@salarium/client";
import { UsageError } from "./args.js";
import { type Bundle, makeBundle } from "./bundle.js";
import { TEMPLATE_NEXT, stillTemplate } from "./connect.js";
import { type DevLog, EXIT_WAITING } from "./devlog.js";
import { readKey, readManifest } from "./project.js";

/** What the client holds between a project's runs, and what the project last published. */
const CHAIN_FILE = join(".grain", "chain.json");
export const PUBLISHED_FILE = join(".grain", "published.json");
/** The app's documents as its publisher carries them between its packages (54-apps §6: whoever brings a package
 *  brings its documents with it): each as its key signed it — public bytes —, and the package they were last
 *  brought to. Written by `grain publish`, so that a run cut short between a record set and its documents brought
 *  loses none. */
export const DOCUMENTS_FILE = join(".grain", "documents.json");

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
      "no __ and no _ at the end (people open the app as @<slug>; a name of 8 characters or more is bought at once, a shorter one by auction)");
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
  const iconPath = join(dir, "icon.png");
  if (typeof manifest.icon === "string" && !/^0*$/.test(manifest.icon)) {
    if (!existsSync(iconPath)) throw new Error("grain.json names an icon and the project has no icon.png: grain icon <picture> --out icon.png makes one");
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

/** The chain reached for a command in `dir`, with the relays `--relay` named; its steps go to the log by their
 *  names, a relay by its place's number alone. */
export async function reachFor(dir: string, relays: readonly string[], log: DevLog): Promise<Reached> {
  const reached = await reachChain({
    relays, saved: keptChain(join(dir, CHAIN_FILE)),
    on: (event) => log.step(`chain_${event.event}`, "refusal" in event ? "refused" : "ok", "refusal" in event ? event.refusal : undefined,
      { ...("reader" in event ? { reader: event.reader } : {}), ...("ms" in event ? { ms: event.ms } : {}) }),
  });
  log.onNetwork(CHAIN.network);
  return reached;
}

/** What the client holds kept for the project's next command: the chain's public facts, nothing of an account. */
export const keepReached = (dir: string, reached: Reached): void => keepChain(join(dir, CHAIN_FILE), reached);

/** The words that reach the same relays again in a command a tool suggests: ` --relay …` for each one given, none
 *  where the release's own are asked. */
export const relayWords = (relays: readonly string[]): string => relays.map((relay) => ` --relay ${relay}`).join("");

/** A failure on the way to the chain in a person's words; anything else as it is. */
export function chainWords(e: unknown): Error {
  return e instanceof Refused || e instanceof NodeError ? new Error(chainFailure(e)) : e instanceof Error ? e : new Error(String(e));
}

const networkWords = (): string => `${CHAIN.network === "mainnet" ? "the main network" : "the test network"} ${CHAIN.genesis.slice(0, 16)}`;

/** Why an app was not published, as what to do about it. `key`: the flag that names the key file, for a hint. */
function refusalWords(e: NotPublished, name: string, signer: string, key: string): string {
  const d = e.detail;
  switch (e.why) {
    case "name_form": return `"${name}" is no name the network sells (its form, or a word it keeps): choose another slug in grain.json`;
    case "name_reserved": return `"${name}" is a name the network reserves: choose another slug in grain.json`;
    case "name_cooling": return `"${name}" was released lately and is not sold again yet: choose another slug in grain.json, or wait out its thirty days`;
    case "name_taken": return d.free === "true"
      ? `"${name}" is free and costs ${saltOfWei(BigInt(d.price ?? "0"))} SALT: run grain publish without --no-buy to buy it`
      : `"${name}" is held by another account than ${signer}: its owner publishes it — choose another slug in grain.json, or name the owner's key file with --key`;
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
    case "another_package": return "the name's record changed while this ran: another package was set for it — run grain publish again";
    case "documents": return "the app's package is in the network, and its documents (its server keys, who may use it) are not at its keepers yet: " +
      "run grain publish again — it brings them, and pays nothing twice";
    case "no_app": return `@${name} carries no app on ${networkWords()}: there is nothing to keep (grain show --slug ${name} says what the chain holds of the name)`;
    case "paid_ahead": return `nothing to pay: @${name}'s keeping is paid for ${d.days} days ahead — as far as this asks, or as the network takes (${d.most} days at the most)`;
  }
}

/** A step of publishing, said. */
function stepWords(step: PublishStep, name: string, genesisMs: number): string {
  switch (step.step) {
    case "name": return step.state === "bought" ? `name     @${name} bought for ${saltOfWei(BigInt(step.price ?? "0"))} SALT` : `name     @${name} is this account's`;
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
    case "opened": return "opened   as a phone opens it: the record proven, every byte held to it";
  }
}

/** Why nothing is to do here but wait: for the keepers, for a relay's room, or for the network's move to the version
 *  that sells names and keeps apps. */
const WAITED_FOR: ReadonlySet<string> = new Set(["not_brought", "no_room", "not_served", "no_issuer", "no_keeping", "documents"]);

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
  log: DevLog;
  print: (line: string) => void;
}

/**
 * `grain publish`: the project put into the network. Exit 0 once the network holds the package — its record set and
 * paid for, its bytes at their keepers, the app opened back through another relay —, 1 where something is to do
 * (said, with nothing sent that could not be carried out), 75 where only the network is waited for.
 */
export async function publishRun(run: PublishRun): Promise<number> {
  const { log, print } = run;
  const project = readAppProject(run.manifestPath);
  log.at(project.dir);
  const key = run.keyNamed ? ` --key ${run.keyPath}` : "";
  if (!existsSync(run.keyPath)) {
    log.step("signer", "refused", "no_key_file");
    throw new Error(`${run.keyPath}: no key file. Publishing is signed by the key of the account that will own the app: on the test network a key file ` +
      "(grain init makes owner.key; grain publish --key owner.key). Signing in the owner's Saltix comes with the app's next release");
  }
  const reached = await reachFor(project.dir, run.relays, log);
  const secret = readKey(run.keyPath);
  const signer = keyOf(reached.module, `0x${Buffer.from(secret).toString("hex")}` as Hex, CHAIN.prefix);
  // The key that signs the app's documents (54-apps §6) is the one its package names: the key file's own, unless
  // grain.json names another — a phone's, a server's. It is public, and written into grain.json before anything is
  // sent, so that the project makes the same package wherever it is built.
  const words = wordsWith(project.words, signer.public);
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
  try {
    // The opening goes through the other relays, where the release knows more than one: chosen when it is asked,
    // by the relay that reads then.
    const opening = () => reached.relays.length < 2 ? Promise.resolve(reached)
      : reachChain({ relays: reached.relays.filter((_, place) => place !== reached.place()).map(endpointText), saved: reached.save() });
    const chain = appChain(reached, secret, { address: signer.address, hex: signer.hex, key: signer.public }, opening);
    // The key file's account owns what this makes: said before anything is signed.
    const before = await chain.standing(project.name, null, 0);
    const genesisMs = await reached.run(async (client) => client.light.status.chain.time);
    const owns = before.held !== null && before.held.owner.toLowerCase() === signer.hex.toLowerCase();
    // Another account's name is its owner's to publish under, whatever key file was named: said before anything
    // is said of who signs.
    if (before.held !== null && !owns) {
      log.step("signer", "refused", "not_owner");
      print(refusalWords(new NotPublished("name_taken"), project.name, signer.address, key));
      return 1;
    }
    if (!run.keyNamed && !owns) {
      log.step("signer", "refused", "key_not_named");
      print(`@${project.name} is not registered yet, and a key file signs a first publish only when --key names it: its account, ${signer.address}, will own the app → grain publish --key ${run.keyPath}`);
      return 1;
    }
    log.step("signer", "ok", owns ? "key_owner" : "key_named");
    print(`signed by ${run.keyPath}: ${signer.address} ${owns ? "owns" : "will own"} @${project.name}`);
    if (project.words.app_key === undefined) {
      nameAppKey(run.manifestPath, words.app_key!);
      print(`its documents — its server keys, who may use it — are signed by ${run.keyPath} too: grain.json names its public key (app_key)`);
    }
    const done = await publishApp(chain, project.name, made, {
      ...(run.days === undefined ? {} : { days: run.days }),
      buyName: run.buyName,
      bringMs: run.timeoutMs,
      documents: { ...heldDocuments(project.dir, project.name), ...lastCore(project.dir, project.name) },
      holding: (held, at) => holdDocuments(project.dir, project.name, held, at),
      tell: (step) => {
        log.step(`publish_${step.step}`, "ok", "state" in step ? step.state : undefined,
          step.step === "kept" ? { keepers: step.keepers, of: step.of } : step.step === "put" ? { bytes: step.bytes } : step.step === "keeping" ? { days: step.days }
            : step.step === "documents" ? { carried: step.carried } : {});
        print(stepWords(step, project.name, genesisMs));
      },
    });
    keepChain(join(project.dir, CHAIN_FILE), reached);
    const until = dayEnds(genesisMs, done.paid);
    recordPublished(project.dir, done, until, coreOf(made.made));
    recordInManifest(run.manifestPath, done.version, project.sealed);
    log.step("published", "ok", done.changed ? "published" : "unchanged", { version: done.version, keepers: done.keepers });
    print(done.changed
      ? `published: @${project.name} v${done.version} is in the network — ${done.keepers} of ${done.of} keepers hold it, its keeping is paid through ${dateOf(until)}`
      : `nothing to publish: the network holds this package as @${project.name} v${done.version} (${done.keepers} of ${done.of} keepers; kept through ${dateOf(until)})`);
    print(`anyone may pay for its keeping, so nobody can switch it off: grain show --slug ${project.name} says where it stands`);
    return 0;
  } catch (e) {
    keepChain(join(project.dir, CHAIN_FILE), reached);
    if (e instanceof NotPublished) {
      const waiting = WAITED_FOR.has(e.why);
      log.step("published", waiting ? "waiting" : "refused", e.why);
      print(refusalWords(e, project.name, signer.address, key));
      return waiting ? EXIT_WAITING : 1;
    }
    throw chainWords(e);
  }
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

/**
 * What `grain lint` says of a project by the network's own rules, with nothing of the network asked. `error`: why
 * the network would not keep the app — the chain's own code makes its package and checks it as every node that
 * keeps one does, so nothing passes a lint that a publish would be refused for. Else `line`, lint's last: where the
 * last `grain publish` from here left the project on this network — not published from here, published as it is
 * here, or changed since —, and what is left, in `grain doctor`'s words; never "ready" while something is. What the
 * chain holds now is `grain doctor`'s to ask.
 */
export async function lintApp(manifestPath: string): Promise<{ error: string } | { error: null; line: string }> {
  let project: AppProject;
  let pack: string;
  try {
    project = readAppProject(manifestPath);
    pack = madePackage(await chainModule(), project.words, { ...(project.bundle ? { bundle: project.bundle } : {}), ...(project.icon ? { icon: project.icon } : {}) }).made.package;
  } catch (e) {
    if (e instanceof Refused) return { error: `package: the network would not keep this app: ${e.message}` };
    if (e instanceof Error && !(e instanceof TypeError)) return { error: e.message };
    throw e;
  }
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
  const head = `@${project.name}: no errors; ${where}`;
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
  print(`@${name} on ${networkWords()}: ${run.days} day${run.days === 1 ? "" : "s"} more of its keeping, paid by ${run.keyPath} (${signer.address})`);
  try {
    const told: PublishStep[] = [];
    const done = await fundApp(appChain(reached, secret, { address: signer.address, hex: signer.hex, key: signer.public }), name, run.days, (step) => told.push(step));
    const genesisMs = await reached.run(async (client) => client.light.status.chain.time);
    keepChain(join(run.dir, CHAIN_FILE), reached);
    for (const step of told) print(stepWords(step, name, genesisMs));
    log.step("funded", "ok", undefined, { days: done.days, version: done.version });
    print(`paid: @${name} v${done.version} is kept through ${dateOf(dayEnds(genesisMs, done.paid))}` +
      (done.days < run.days ? ` — ${done.days} days of the ${run.days} asked: the network takes payment no further ahead` : ""));
    return 0;
  } catch (e) {
    keepChain(join(run.dir, CHAIN_FILE), reached);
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

/** What the chain holds of a name, for `grain show`. */
export interface Shown {
  name: string;
  network: string;
  genesis: string;
  height: number;
  held: HeldName | null;
  sale: NameSaleView | null;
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
    // What thirty days more cost is the chain's to say: asked as days more than the app has.
    const read = await reached.run((chain) => chain.records([{ name_held: name }, { name_sale: name }, { app_keep: { name, more: 30 } }]));
    const genesisMs = await reached.run(async (chain) => chain.light.status.chain.time);
    const held = (read.records[0]?.record ?? null) as HeldName | null;
    const sale = (read.records[1]?.record ?? null) as NameSaleView | null;
    const month = (read.records[2]?.record ?? null) as AppKeepView | null;
    const left = held?.kept && month ? daysLeft(held.kept, month.today) : 0;
    const keepers = held?.kept ? await keptAt(reached, name, held.kept.package).catch(() => null) : null;
    keepChain(join(dir, CHAIN_FILE), reached);
    const shown: Shown = {
      name, network: CHAIN.network, genesis: CHAIN.genesis, height: read.height, held, sale, month, keepers,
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
    keepChain(join(dir, CHAIN_FILE), reached);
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
    return [{ ok: false, what: "keeping", detail: `@${name} v${version}: its paid days ended on ${until} — the nodes keep it a week longer, and then let it go`, next: "grain fund (30 days more; anyone may pay)" }];
  }
  const whole = keepers !== null && keepers.of > 0 && keepers.keepers >= keepers.of;
  const held: DoctorFinding = whole
    ? { ok: true, what: "publish", detail: `published: @${name} v${version}, ${keepers.keepers} of ${keepers.of} keepers hold it, kept through ${until}` }
    : {
      ok: false, waiting: keepers !== null, what: "publish",
      detail: `@${name} v${version} is set and paid through ${until}; ${keepers === null ? "the relay asked does not say who holds its bytes" : `${keepers.keepers} of its ${keepers.of} keepers hold its bytes so far`}`,
      next: "grain publish (it brings the bytes anew and waits for the keepers)",
    };
  if (left > KEEPING_SOON_DAYS) return [held];
  return [held, { ok: false, what: "keeping", detail: `@${name}'s keeping is paid through ${until}: ${left} day${left === 1 ? "" : "s"} more`, next: "grain fund (30 days more; anyone may pay)" }];
}

/** What `grain doctor` came to: its findings, the next step in words, and its outcome — `done`, something to `fix`,
 *  or only `waiting` for the network. */
export interface Doctored {
  findings: DoctorFinding[];
  next: string;
  outcome: "done" | "fix" | "waiting";
}

/**
 * `grain doctor`: where the project in `dir` stands on the Salarium network, and the exact next step — the project
 * and what it makes on this computer first, then what the chain holds of its name, each fact proven. `gitOk` says
 * whether the project keeps its keys out of git; `program`, whether it has a chat or a server, whose chat's part of
 * the network has not moved yet.
 */
export async function doctorRun(
  dir: string, keyPath: string, relays: readonly string[], log: DevLog, checks: { gitOk: boolean; program: boolean },
): Promise<Doctored> {
  const findings: DoctorFinding[] = [];
  const manifestPath = join(dir, "grain.json");
  let project: AppProject | null = null;
  try {
    project = readAppProject(manifestPath);
    findings.push({ ok: true, what: "project", detail: `grain.json: @${project.name}${project.files === undefined ? "" : `, ${project.files} files of public/`}${project.icon ? ", icon.png" : ", no icon (grain icon makes one)"}` });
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
      detail: "the app's chat, its payments and its notifications are not on this network yet: they are coming. Its server is paired by a scan " +
        "in the owner's Saltix now (grain status says how it stands), and " +
        (page ? "its page is published now" : "its name and its record are published now — its chat answers once that part is there"),
    });
  }
  if (project !== null) {
    const reached = await reachFor(dir, relays, log);
    try {
      const signer = existsSync(keyPath)
        ? keyOf(reached.module, `0x${Buffer.from(readKey(keyPath)).toString("hex")}` as Hex, CHAIN.prefix) : null;
      let made: ReturnType<typeof madePackage> | null = null;
      try {
        // The package grain publish would make: with the key that signs the app's documents.
        made = madePackage(reached.module, signer === null ? project.words : wordsWith(project.words, signer.public),
          { ...(project.bundle ? { bundle: project.bundle } : {}), ...(project.icon ? { icon: project.icon } : {}) });
        findings.push({ ok: true, what: "package", detail: `${made.made.package.slice(2, 18)}…, ${made.made.core} bytes: the network's own check takes it` });
      } catch (e) {
        if (!(e instanceof Refused)) throw e;
        findings.push({ ok: false, what: "package", detail: `the network would not keep it: ${e.message}`, next: "fix what it names in grain.json or public/, then grain doctor" });
      }
      findings.push(signer
        ? { ok: true, what: "key", detail: `${keyPath}: the account ${signer.address} signs what this project publishes` }
        : { ok: false, what: "key", detail: `${keyPath}: no key file`, next: "grain init makes owner.key (signing in the owner's Saltix comes with the app's next release)" });
      if (made !== null && signer !== null) {
        const chain = appChain(reached, new Uint8Array(32), { address: signer.address, hex: signer.hex, key: signer.public });
        const standing = await chain.standing(project.name, { package: made.made.package, size: made.made.size }, 0);
        const genesisMs = await reached.run(async (client) => client.light.status.chain.time);
        keepChain(join(dir, CHAIN_FILE), reached);
        const has = standing.account?.spendable ?? 0n;
        const held = standing.held;
        const faucet = CHAIN.network === "mainnet" ? "" : "grain faucet --wait, then ";
        if (held === null) {
          const sale = standing.sale;
          if (sale === null || sale.issuer === null || standing.keep === null) {
            findings.push({ ok: false, waiting: true, what: "network", detail: `${networkWords()} runs protocol version ${standing.version}: names are sold from version 4 and apps kept from version 5`, next: "grain doctor again once it has moved" });
          } else if (!sale.free || sale.at_once === null) {
            findings.push({ ok: false, what: "name", detail: `@${project.name} is not sold at once (${sale.why ?? "a name under 8 characters is sold by auction, in Saltix"})`, next: "choose another slug in grain.json: 8 characters or more are bought at once" });
          } else {
            const need = BigInt(sale.at_once) + BigInt(standing.keep.value);
            const enough = has >= need + need / 100n;
            findings.push({
              ok: false, what: "publish",
              detail: `not published: @${project.name} is free — its name ${saltOfWei(BigInt(sale.at_once))} SALT, its keeping ${saltOfWei(BigInt(standing.keep.value))} SALT for ${standing.keep.days} days, and the fees; the account holds ${saltOfWei(has)} SALT`,
              next: `${enough ? "" : faucet}grain publish --key ${keyPath}`,
            });
          }
        } else if (held.owner.toLowerCase() !== signer.hex.toLowerCase()) {
          findings.push({ ok: false, what: "name", detail: `@${project.name} is held by another account than ${keyPath}'s`, next: "choose another slug in grain.json, or name its owner's key file: grain publish --key <file>" });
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
    case "no_key": return `@${name}'s package names no key for its documents: run grain publish in its project — it names the publishing key file's (grain.json's app_key) — and then this again`;
    case "not_its_key": return `@${name}'s documents are signed by another key than ${keyPath}'s: name the key file its package names with --key (grain.json's app_key is its public key)`;
    case "form": return `the network would not take this${e.detail === "" ? "" : `: ${e.detail}`} — nothing was signed`;
    case "stale": return `@${name} was given a later word of this kind while this ran: run it again — it reads what stands now`;
    case "lapsed": return "the document's time was past before a keeper took it: run it again";
    case "not_kept": return `no keeper of @${name} took the document within the wait${e.detail === "" ? "" : ` (${e.detail})`}: run it again — nothing is paid, and what stood stands until it is taken`;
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
      keepChain(join(run.dir, CHAIN_FILE), reached);
      log.step(step, "ok", "unchanged");
      print(`nothing to change: ${line} already`);
      return 0;
    }
    const put = await putDocument(reached, name, standing, secret, said);
    keepChain(join(run.dir, CHAIN_FILE), reached);
    log.step(step, "ok", "kept", { count: Number(put.count) });
    print(`${line} — signed by ${run.keyPath}, kept by the network (its word number ${put.count} of this kind)`);
    return 0;
  } catch (e) {
    keepChain(join(run.dir, CHAIN_FILE), reached);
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
  const line = `@${name}'s server keys: ${keys.length === 0 ? "none — nothing speaks for it but its package" : keys.map((each) => short(each.key)).join(", ")}; category ${CATEGORIES[asked]}`;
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
  const line = `@${name} is ${open ? "open to anyone" : "its owner's and its members' alone"}; ` +
    (named.length === 0 ? "no members" : `members: ${named.map((each) => `${each.address} (${roleNames(each.roles).join("+")})`).join(", ")}`);
  return { said: { access: { public: open, members: named.map((each) => ({ account: each.address, roles: each.roles })) } }, same, line };
}

/** `grain configure` on the Salarium chain (`serversSaid`). */
export const configureRun = (run: SaidRun, servers: readonly string[], category: string | undefined): Promise<number> =>
  saidRun(run, "servers", (reached, standing) => serversSaid(reached, run.name, standing, servers, category));

/** `grain access` on the Salarium chain (`accessSaid`). */
export const accessRun = (run: SaidRun, open: boolean, members: readonly string[]): Promise<number> =>
  saidRun(run, "access", (reached, standing) => accessSaid(reached.module, run.name, standing, open, members));
