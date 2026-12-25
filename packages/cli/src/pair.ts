// `grain pair`: the computer that runs an app's program pairs its own server key with the owner's Saltix by a QR code
// (Saltix 24-app-studio §3a, version 3), on the Salarium chain. The key is made here and never leaves this computer:
// it waits in `.grain/pair.key` (owner-only) until the app's document of server keys names it, then becomes `app.key`
// (owner-only, which the server reads) beside `app.json` (the app, its owner, the network and the key's public half:
// nothing secret).
//
// 1. The three fields of the command the app's page shows — the app's name, its owner, the network — from the command
//    line, else from the project (`app.json`, `.grain/pair.json`, `grain.json`'s slug), else the owner from the name's
//    record; the genesis is the network's own.
// 2. The name's record, read first and proven: nobody's, another account's or with no app under it, it refuses before
//    it shows anything and says what to do; its app naming the key already, it finishes.
// 3. A key (the one an earlier offer made, if it was never paired) and an offer of it with the key's word for the app
//    — its own signature of what the chain's client says a server key signs under the key that signs the app's
//    documents —: a QR code in the terminal, the link, `.grain/pair.html` and the offer's code.
// 4. It watches the app's documents (the chain's own client through the network's relays, polled with a short
//    backoff: no relay session, no mailbox, no message from the phone) until the document of server keys names the
//    key, renewing the offer when it expires with nobody having scanned it — and when the app's key changes, since
//    the word is of one app key —, then writes `app.key` and `app.json`.
import { existsSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { hostname } from "node:os";
import { join, resolve } from "node:path";
import { randomBytes } from "node:crypto";
import { ed25519 } from "@noble/curves/ed25519";
import QRCode from "qrcode";
import type { AppHolds } from "@salarium/client";
import {
  APP_JSON_FILE, APP_KEY_FILE, AppKey, ID_BYTES, MAX_PAIR_NAME, type NamedApp, type NetworkName, type PairTarget, type PairingOffer, PairingError,
  APP_HOLDS_FILE, type Reached, appWritten, carriedIcon, chainWords, decodeOffer, encodeAddress, encodeOffer, fileAppHolds, fromHex, handleProblem, judgeSlug, keyFingerprint, makeOffer,
  namedApp, offerCodeText, offerLink, offerWordHolds, pairTarget, pairTextOf, parseOfferText, reachedNetwork, refusedChar, registeredKeyStatus, serverWord,
  targetOwner, toHex, updateAdvice,
} from "@saltix/grain-server";
import { UsageError } from "./args.js";
import { HELLO_WAIT_MS, PAIRED_HELLO_MS, keepOffered, openConsole, ownerIntroduces, readOffered } from "./console.js";
import { type DevLog, GRAIN_DIR, grainDir, reasonOf } from "./devlog.js";
import { ICON_FILE, MANIFEST_FILE, type OwnWord, takeAppWords } from "./project.js";
import { Waiting, elapsed } from "./wait.js";

/** Where a key not paired yet waits, owner-only. */
export const PAIR_KEY_FILE = join(GRAIN_DIR, "pair.key");
/** The offer being shown and the fields it was made for: nothing secret. */
export const PAIR_STATE_FILE = join(GRAIN_DIR, "pair.json");
/** A page with the offer's QR code: nothing secret. */
export const PAIR_PAGE_FILE = join(GRAIN_DIR, "pair.html");
/** What the project's reads of its app left it, kept between its commands (`fileAppHolds`): the app's public bytes
 *  as the chain's client gave them, so that a next read fetches nothing twice and is handed no older document. */
export const HOLDS_FILE = join(GRAIN_DIR, APP_HOLDS_FILE);
export { APP_JSON_FILE };
/** What `.gitignore` keeps out of git, whatever else it holds. */
export const IGNORED = ["app.key", "*.key", ".grain/"];
/** The app's documents are read this often at first while waiting, ms, then less and less often, down to once in
 *  `POLL_MAX_MS`. */
const POLL_MS = 2_000;
const POLL_MAX_MS = 15_000;
/** An offer shown again keeps at least this long to live; a shorter one is made anew. */
const REUSE_MIN_MS = 10 * 60_000;

/** What `.grain/pair.json` holds. */
export interface PairState {
  version: 3;
  network: NetworkName;
  /** The genesis id, hex. */
  genesis: string;
  /** The command's fields the offer was made for. */
  target: PairTarget;
  /** The offer being shown, its Borsh in hex. */
  offer: string;
}

/** What `app.json` holds. */
export interface AppJson {
  slug: string;
  network: NetworkName;
  /** The first 8 bytes of the genesis hash, hex. */
  genesis: string;
  /** The owner's address, as the command named it; absent in an `app.json` from before version 2. */
  owner?: string;
  /** The server key's public half. */
  key: string;
  fingerprint: string;
  paired_at: string;
}


/** A file only its owner may read, or an error that says so. */
function ownerOnly(path: string): void {
  if (process.platform !== "win32" && (statSync(path).mode & 0o077) !== 0) {
    throw new Error(`${path}: readable by others; chmod 600 it (it holds a server key)`);
  }
}

/** The key `grain pair` made and has not paired yet, or null. */
export function pendingKey(dir: string): Uint8Array | null {
  const path = join(dir, PAIR_KEY_FILE);
  if (!existsSync(path)) return null;
  ownerOnly(path);
  return fromHex(readFileSync(path, "utf8").trim(), 32);
}

/** A new key, written owner-only to `.grain/pair.key`: never printed. */
export function makePendingKey(dir: string): Uint8Array {
  grainDir(dir);
  const secret = ed25519.utils.randomPrivateKey();
  writeFileSync(join(dir, PAIR_KEY_FILE), toHex(secret) + "\n", { mode: 0o600, flag: "wx" });
  return secret;
}

/** The state of version 3, or null: an unreadable one, or an earlier version's (a registry's offer), counts for
 *  nothing. */
export function readPairState(dir: string): PairState | null {
  const path = join(dir, PAIR_STATE_FILE);
  if (!existsSync(path)) return null;
  try {
    const state = JSON.parse(readFileSync(path, "utf8")) as Partial<PairState>;
    if (state.version !== 3 || typeof state.offer !== "string" || typeof state.target?.slug !== "string") return null;
    return state as PairState;
  } catch {
    return null;
  }
}

export function writePairState(dir: string, state: PairState): void {
  grainDir(dir);
  writeFileSync(join(dir, PAIR_STATE_FILE), JSON.stringify(state, null, 2) + "\n", { mode: 0o600 });
}

export function readAppJson(dir: string): AppJson | null {
  const path = join(dir, APP_JSON_FILE);
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, "utf8")) as AppJson;
  } catch {
    return null;
  }
}

/** Make `.gitignore` keep the keys and `.grain/` out of git; true when it changed. */
export function ensureGitignore(dir: string): boolean {
  const path = join(dir, ".gitignore");
  const text = existsSync(path) ? readFileSync(path, "utf8") : "";
  const lines = new Set(text.split(/\r?\n/).map((l) => l.trim()));
  const missing = IGNORED.filter((entry) => !lines.has(entry) && !(entry === ".grain/" && lines.has(".grain")));
  if (missing.length === 0) return false;
  const sep = text === "" || text.endsWith("\n") ? "" : "\n";
  writeFileSync(path, `${text}${sep}# Server keys and grain pair's state: never in git.\n${missing.join("\n")}\n`);
  return true;
}

/** Whether `.gitignore` keeps the keys and `.grain/` out of git. */
export function gitignoreOk(dir: string): boolean {
  const path = join(dir, ".gitignore");
  if (!existsSync(path)) return false;
  const lines = new Set(readFileSync(path, "utf8").split(/\r?\n/).map((l) => l.trim()));
  return IGNORED.every((entry) => lines.has(entry) || (entry === ".grain/" && lines.has(".grain")));
}

/** A server's name for an offer: the text without characters an offer refuses, at most 32 characters. */
export function nameForOffer(text: string): string {
  return [...text].filter((c) => !refusedChar(c.codePointAt(0)!)).slice(0, MAX_PAIR_NAME).join("").trim();
}

/**
 * The QR code of `text` for a terminal. On a terminal (`tty`) with the colours set, so it scans on a light or a dark
 * theme; otherwise (an agent's output, a pipe, a log) Unicode half blocks with no escape codes, light modules drawn as
 * blocks: right on a dark background, the usual one. `.grain/pair.html` shows it on any screen.
 */
export async function terminalQr(text: string, tty: boolean): Promise<string> {
  if (tty) return QRCode.toString(text, { type: "terminal", small: true, errorCorrectionLevel: "L" });
  const { modules } = QRCode.create(text, { errorCorrectionLevel: "L" });
  const quiet = 2;
  const light = (row: number, col: number) =>
    row < 0 || col < 0 || row >= modules.size || col >= modules.size || modules.get(row, col) === 0;
  const lines: string[] = [];
  for (let row = -quiet; row < modules.size + quiet; row += 2) {
    let line = "";
    for (let col = -quiet; col < modules.size + quiet; col++) {
      const top = light(row, col);
      const bottom = light(row + 1, col);
      line += top && bottom ? "█" : top ? "▀" : bottom ? "▄" : " ";
    }
    lines.push(line);
  }
  return lines.join("\n") + "\n";
}

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** `.grain/pair.html`: the offer's QR code, its code, the app, the owner and what to do, with no script. Nothing secret. */
export async function pairPage(offer: PairingOffer, target: PairTarget): Promise<string> {
  const link = offerLink(offer);
  const svg = await QRCode.toString(link, { type: "svg", errorCorrectionLevel: "M", margin: 2 });
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>Pair this server with Saltix</title>
<style>
  body { font-family: system-ui, sans-serif; margin: 0; padding: 24px; background: #f4f6fb; color: #0b1020; }
  main { max-width: 420px; margin: 0 auto; text-align: center; }
  .qr { background: #fff; padding: 12px; border-radius: 16px; }
  .qr svg { width: 100%; height: auto; display: block; }
  .code { font-size: 40px; font-weight: 700; letter-spacing: 4px; margin: 16px 0 4px; font-variant-numeric: tabular-nums; }
  p { line-height: 1.45; }
  code { word-break: break-all; font-size: 12px; }
</style>
</head>
<body>
<main>
  <h1>Pair this server with Saltix</h1>
  <p>Scan with the app owner's Saltix (the phone's camera, or the app's page there: Servers → Scan) to pair this computer with the app
  <b>${escapeHtml(appWritten(target.slug))}</b> of <code>${escapeHtml(target.owner)}</code>.</p>
  <div class="qr">${svg}</div>
  <div class="code">${offerCodeText(offer)}</div>
  <p>Saltix shows this code too: pair only if it is the same.</p>
  <p>Server ${offer.name === "" ? "" : `<b>${escapeHtml(offer.name)}</b> · `}key ${keyFingerprint(offer.key)} · valid until ${new Date(offer.expiresAt).toISOString()}</p>
  <p>The key stays on this computer. Nothing on this page is secret.</p>
  <p><code>${escapeHtml(link)}</code></p>
</main>
</body>
</html>
`;
}

/**
 * The key is paired with `target`'s app: `app.key` (owner-only, the form the server reads) and `app.json`, an older
 * `app.key` kept as `.grain/replaced-<fingerprint>-<time>.key`, and the pending key, the offer and its page gone.
 */
export function finishPairing(dir: string, network: NetworkName, genesis: string, target: PairTarget, secret: Uint8Array): AppJson {
  const key = AppKey.of(network, genesis, target.slug, secret);
  const appKey = join(dir, APP_KEY_FILE);
  if (existsSync(appKey)) {
    let old = "unreadable";
    try {
      old = keyFingerprint(AppKey.parse(readFileSync(appKey, "utf8")).publicKey);
    } catch {
      // Kept all the same: it is the owner's file.
    }
    renameSync(appKey, join(grainDir(dir), `replaced-${old}-${Date.now()}.key`));
  }
  writeFileSync(appKey, key.reveal() + "\n", { mode: 0o600, flag: "wx" });
  const app: AppJson = {
    slug: target.slug, network, genesis: key.genesis, owner: target.owner, key: key.publicKey, fingerprint: keyFingerprint(key.publicKey),
    paired_at: new Date().toISOString(),
  };
  writeFileSync(join(dir, APP_JSON_FILE), JSON.stringify(app, null, 2) + "\n");
  rmSync(join(dir, PAIR_KEY_FILE), { force: true });
  rmSync(join(dir, PAIR_STATE_FILE), { force: true });
  rmSync(join(dir, PAIR_PAGE_FILE), { force: true });
  ensureGitignore(dir);
  return app;
}

/** The slug `grain.json` gives, if it is there. */
export function readManifestSlug(dir: string): string | null {
  const path = join(dir, "grain.json");
  if (!existsSync(path)) return null;
  try {
    const m = JSON.parse(readFileSync(path, "utf8")) as { slug?: unknown };
    return typeof m.slug === "string" ? m.slug : null;
  } catch {
    return null;
  }
}

/** The command the app's page shows, as the tool says it when a field is missing. */
export const PAIR_COMMAND_FORM = "grain pair --app <name> --owner <address> --genesis <16 hex>";

/** A name's record as a server key's standing is read off it (`registeredKeyStatus`: the one rule of whether a key
 *  is named, why not where it is not): none where nobody holds the name or it carries no app. */
export const namedServers = (read: NamedApp): { retired: null; servers: string[] } | null =>
  read.record === null || !read.record.carries ? null : { retired: null, servers: read.record.servers };

/**
 * The project's reads of an app's name, each handed what the read before left — in this run, or in an earlier
 * command's (`HOLDS_FILE`) —, so that the app's bytes are fetched once and a relay hands this computer no older
 * document than it took.
 */
export function namedReads(dir: string, reached: Reached, genesis: string): (slug: string) => Promise<NamedApp> {
  const store = fileAppHolds(join(dir, HOLDS_FILE), genesis);
  const held = new Map<string, AppHolds>();
  return async (slug) => {
    const before = held.get(slug) ?? store.load(slug) ?? {};
    const read = await namedApp(reached, slug, before);
    if (JSON.stringify(read.holds) !== JSON.stringify(before)) store.save(slug, read.holds);
    held.set(slug, read.holds);
    return read;
  };
}

export interface PairOptions {
  dir: string;
  /** The chain reached: the release's network through its relays, or the relays `--relay` named. */
  reached: Reached;
  /** The words that reach the same network in a command the tool suggests (` --relay …`). */
  flags: string;
  /** `--app`, `--owner`, `--genesis`: the command's fields from the app's page in Saltix. */
  app?: string;
  owner?: string;
  genesis?: string;
  /** `--name`: what to call this server on the owner's screen; the computer's host name unless told. */
  name?: string;
  /** Pair a new key even though `app.key` (or a key waiting) is still named. */
  fresh: boolean;
  /** Show the offer and return: a later `grain pair` waits for the app's documents. */
  wait: boolean;
  /** Stop waiting after this long, ms; unless told, it waits until the app's documents name the key. */
  timeoutMs?: number;
  tty: boolean;
  log: DevLog;
  out?: (line: string) => void;
  /** A terminal's line rewritten in place while waiting (`rewriteLine`). */
  progress?: (line: string) => void;
  now?: () => number;
  /** Tests: how often the app's documents are read (ms), with no backoff. */
  pollMs?: number;
}

/**
 * What `grain pair` says when the command from the app's page names another network (`--genesis`, 16 hex) than the
 * one that answers (`genesis`, its id): a test network begins again under a new genesis with new relays, so the SDK
 * or the Saltix the command came from is behind it.
 */
export function otherNetworkWords(asked: string, network: NetworkName, genesis: string): string {
  return `this computer is set up for another network: the command names the network ${asked}, and this release of the SDK is of ${network} ` +
    `${genesis.slice(0, 16)}. A test network begins again under a new genesis, with new relays, so one of the two is behind it: ${updateAdvice()}; ` +
    "or, where the command came from a Saltix not updated since, update Saltix";
}

/** The whole of `grain pair`: its exit status. */
export async function pair(o: PairOptions): Promise<number> {
  const out = o.out ?? ((line: string) => console.log(line));
  const now = o.now ?? Date.now;
  const dir = resolve(o.dir);
  const { name: network, genesis } = reachedNetwork(o.reached);
  const genesis16 = genesis.slice(0, 16);
  const where = `${network} ${genesis16}`;

  // --genesis names the network the command is for: the one answering, or the command is for another.
  if (o.genesis !== undefined) {
    if (!/^[0-9a-f]{16}$/.test(o.genesis)) {
      throw new UsageError(`--genesis ${o.genesis}: the first 8 bytes of the network's genesis id, 16 lower-case hex digits, as the app's page shows it`);
    }
    if (o.genesis !== genesis16) {
      o.log.step("fields", "refused", "other_network");
      throw new Error(otherNetworkWords(o.genesis, network, genesis));
    }
  }
  grainDir(dir);
  ensureGitignore(dir);
  const named = namedReads(dir, o.reached, genesis);

  // A key the app's documents still name stays: pairing another one is asked for (--new).
  const appKeyPath = join(dir, APP_KEY_FILE);
  const appJson = readAppJson(dir);
  const pairedHere = appJson && appJson.network === network && appJson.genesis === genesis16 ? appJson : null;
  let rotating: { slug: string; owner: string | null } | null = null;
  if (existsSync(appKeyPath)) {
    ownerOnly(appKeyPath);
    const current = AppKey.parse(readFileSync(appKeyPath, "utf8"));
    const why = current.isFor(network, genesis) ? registeredKeyStatus(namedServers(await named(current.slug)), current.publicKey) : "other_network";
    if (why === null && !o.fresh) {
      if (o.app === undefined || o.app === current.slug) {
        out(`This server is paired with ${appWritten(current.slug)} on ${where} (key ${keyFingerprint(current.publicKey)}): nothing to do.`);
        // A key paired by an SDK from before the app's chat never greeted its network: it does now, and a hello its
        // owner's Saltix left it meanwhile is given a moment to be handed over.
        await greeted(o, dir, current, genesis, out, HELLO_WAIT_MS);
        out(`To pair a new key (to rotate it): grain pair --new${o.flags}`);
        o.log.step("paired_already", "ok");
        return 0;
      }
      // app.key is one app's: another app's server is a project of its own, or a new key in this one.
      out(`This server's key is paired with ${appWritten(current.slug)} (key ${keyFingerprint(current.publicKey)}), and app.key serves one app. ` +
        `To pair this computer with ${appWritten(o.app)}: run the command in a project of its own, or grain pair --new --app ${o.app}${o.flags} here ` +
        `(a new key; app.key moves to ${GRAIN_DIR}/, and it serves ${appWritten(current.slug)} no more).`);
      o.log.step("paired_already", "refused", "another_app");
      return 1;
    }
    if (why !== null) out(`app.key no longer works (${why}): pairing a new key; app.key moves to ${GRAIN_DIR}/ once it is done.`);
    rotating = { slug: current.slug, owner: pairedHere && pairedHere.slug === current.slug ? pairedHere.owner ?? null : null };
    o.log.step("rotate", "ok", why ?? "asked");
  }

  // The app: from the command line, else the project's files, else nothing to pair.
  const state0 = readPairState(dir);
  const kept = state0 && state0.network === network && state0.genesis === genesis ? state0 : null;
  const slug = o.app ?? rotating?.slug ?? pairedHere?.slug ?? kept?.target.slug ?? readManifestSlug(dir);
  if (slug === null) {
    o.log.step("fields", "refused", "no_app");
    throw new Error(`which app? ${PAIR_COMMAND_FORM}${o.flags}: copy the command from the app's page in Saltix (My apps → the app → Servers). ` +
      "A project paired once keeps the fields.");
  }
  if (handleProblem({ name: slug }) !== null) {
    throw new UsageError(`--app ${slug}: no name of the network (1 to 32 of a-z, 0-9 and _, a letter first): copy the command from the app's page in Saltix`);
  }

  // The name's record, read before anything is shown; and the owner: from the command line, else the project's
  // files, else the record's.
  const read = await named(slug);
  const record = read.record;
  if (record === null) {
    out(`@${slug} is nobody's on ${where}: there is no app to pair a server with yet. Create it first — in Saltix 0.4.18 or later (Apps → Create → Mini-app), ` +
      "or grain publish from its project — and then run the command from the app's page.");
    o.log.step("record", "refused", "no_name");
    return 1;
  }
  const holder = encodeAddress(network, fromHex(record.owner, ID_BYTES));
  const ownerGiven: string = o.owner ?? (rotating && rotating.slug === slug ? rotating.owner : null) ?? (pairedHere && pairedHere.slug === slug ? pairedHere.owner ?? null : null)
    ?? (kept && kept.target.slug === slug ? kept.target.owner : null) ?? holder;
  let target: PairTarget;
  try {
    target = pairTarget(network, genesis, slug, ownerGiven);
  } catch (e) {
    o.log.step("fields", "refused", e instanceof PairingError ? `owner_${e.problem}` : "owner");
    if (e instanceof PairingError && e.problem === "other_network") {
      throw new Error(`the owner's address ${ownerGiven} is of another network, and this release of the SDK is of ${where}: copy the command from the app's page in a Saltix of this network`);
    }
    throw new UsageError(`--owner ${ownerGiven}: not an address of this network (its prefix: ${network === "mainnet" ? "salt1" : network === "testnet" ? "tsalt1" : "dsalt1"}…): ` +
      "copy it from the app's page in Saltix");
  }
  const ownerId = targetOwner(target);

  // What the name is to this owner, before a key is made or anything is shown: a refusal makes no key.
  const before = judgeSlug({ key: "", owner: ownerId }, record);
  if (before === "another_account") {
    out(`@${slug} belongs to another account (${holder}), not ${target.owner}: check the command on the app's page in Saltix (--app, --owner).`);
    o.log.step("record", "refused", "another_account");
    return 1;
  }
  if (before === "no_app") {
    out(`@${slug} is ${target.owner}'s and carries no app yet: a server is paired with an app once it exists. Create it first — in Saltix 0.4.18 or later ` +
      "(Apps → Create → Mini-app), or grain publish from its project — and then run this again.");
    o.log.step("record", "refused", "no_app");
    return 1;
  }
  if (read.appKey === null) {
    out(`${appWritten(slug)}'s package names no key for its documents, so nothing can name a server for it: its owner publishes it again — Saltix names its own key, ` +
      "grain publish the key file's — and then this is run again.");
    o.log.step("record", "refused", "no_key");
    return 1;
  }

  // The key: the one an earlier offer made, never paired, or a new one (--new: a new one even then).
  if (o.fresh) rmSync(join(dir, PAIR_KEY_FILE), { force: true });
  let secret = pendingKey(dir);
  if (secret === null) {
    secret = makePendingKey(dir);
    o.log.step("key_made", "ok");
  } else {
    o.log.step("key_reused", "ok");
  }
  const key = toHex(ed25519.getPublicKey(secret));
  // Named already (a wait cut short): nothing to show.
  if (judgeSlug({ key, owner: ownerId }, record) === "paired_already") return finished(o, dir, network, genesis, target, secret, out, read);

  // The offer: shown again while it has time to live, says the same and its word is of the key that signs the app's
  // documents now; else a new one.
  let appKey = read.appKey;
  let keptOffer: PairingOffer | null = null;
  if (kept) {
    try {
      keptOffer = decodeOffer(fromHex(kept.offer));
    } catch {
      keptOffer = null;
    }
  }
  const name = nameForOffer(o.name ?? keptOffer?.name ?? hostname());
  const fresh = (): PairingOffer => makeOffer({
    network, genesis, word: serverWord(o.reached, slug, appKey, secret!), target, nonce: randomBytes(16).toString("hex"), name, createdAt: now(),
  });
  let offer: PairingOffer;
  if (keptOffer && keptOffer.key === key && keptOffer.slug === slug && keptOffer.owner === ownerId && keptOffer.name === name
    && keptOffer.expiresAt - now() >= REUSE_MIN_MS && offerWordHolds(keptOffer, o.reached.light.serverWord(slug, `0x${appKey}`))) {
    offer = keptOffer;
    o.log.step("offer_shown_again", "ok");
  } else {
    offer = fresh();
    o.log.step("offer_made", "ok");
  }
  const keep = async (shown: PairingOffer): Promise<void> => {
    writePairState(dir, { version: 3, network, genesis, target, offer: toHex(encodeOffer(shown)) });
    writeFileSync(join(dir, PAIR_PAGE_FILE), await pairPage(shown, target));
  };
  const SAID = {
    first: "Pair this server with Saltix (0.4.18 or later): the app's owner takes this offer in Saltix, compares the code, confirms.",
    renewed: "The offer expired with nobody having taken it: a new one, the same key. The app's owner takes it in Saltix, compares the code, confirms.",
    rekeyed: "The key that signs the app's documents changed — its owner published it from another device —, and a server's word is of one such key: " +
      "a new offer, the same server key. The app's owner takes it in Saltix, compares the code, confirms.",
  } as const;
  const show = async (shown: PairingOffer, why: keyof typeof SAID): Promise<void> => {
    out(await terminalQr(offerLink(shown), o.tty));
    out(SAID[why]);
    // Three ways an offer reaches its owner's Saltix, the one that needs no second screen first (the owner,
    // 2026-12-05: "I have one device: I cannot scan a code from a picture on it").
    for (const line of offerWays(slug, offerLink(shown), o.flags)) out(line);
    out(`  app          ${appWritten(slug)}`);
    out(`  owner        ${target.owner}`);
    out(`  server       ${shown.name === "" ? "(unnamed)" : shown.name} · key ${keyFingerprint(key)} (its secret stays in ${PAIR_KEY_FILE} on this computer)`);
    out(`  network      ${where}`);
    out(`  code         ${offerCodeText(shown)}   (Saltix shows it too: pair only if it is the same)`);
    out(`  valid until  ${new Date(shown.expiresAt).toISOString()}`);
    out(`  page         ${join(dir, PAIR_PAGE_FILE)} (the QR code for a browser)`);
    out(`  link         ${offerLink(shown)}`);
  };
  await keep(offer);
  await show(offer, "first");
  if (!o.wait) {
    out(`Run grain pair${o.flags} to wait: it watches the app's documents and writes app.key once they name the key.`);
    o.log.step("offer", "waiting", "no_wait");
    return 0;
  }

  // Watch the app's documents until the one of server keys names the key. No relay session, no mailbox: the owner's
  // signed document is the only word, read by the chain's own client.
  out("Waiting for the owner's Saltix to name the key in the app's documents… (Ctrl-C stops; grain pair again shows the same offer while it lives)");
  const waiting = new Waiting({ tty: o.tty, print: out, now, ...(o.progress ? { progress: o.progress } : {}) }, "waiting", o.timeoutMs);
  const started = now();
  const max = o.pollMs ?? POLL_MAX_MS;
  let delay = o.pollMs ?? POLL_MS;
  let silent = 0;
  for (;;) {
    await new Promise((r) => setTimeout(r, delay));
    delay = Math.min(Math.round(delay * 1.5), max);
    let current: NamedApp;
    try {
      current = await named(slug);
      silent = 0;
    } catch (e) {
      // The network not answering is waited out, said once in a while: the documents' word comes when it comes.
      if (++silent % 5 === 1) {
        waiting.done();
        out(`the network did not answer (${chainWords(e).message}): still waiting`);
        o.log.step("documents", "waiting", "network_unreachable");
      }
      continue;
    }
    const now_ = now();
    const verdict_ = judgeSlug({ key, owner: ownerId }, current.record);
    if (verdict_ === "paired_already") {
      waiting.done();
      return finished(o, dir, network, genesis, target, secret, out, current);
    }
    if (verdict_ === "another_account" || verdict_ === "no_app" || current.appKey === null) {
      waiting.done();
      out(verdict_ === "another_account" ? `@${slug} belongs to another account now: nothing is written. Check the command on the app's page in Saltix.`
        : verdict_ === "no_app" ? `@${slug} carries no app now — it was removed, or its name let go —: nothing is written.`
          : `${appWritten(slug)}'s package names no key for its documents now: nothing is written. Its owner publishes it again, and then this is run again.`);
      o.log.step("documents", "refused", verdict_ === "own" ? "no_key" : verdict_);
      return 1;
    }
    if (o.timeoutMs !== undefined && now_ - started >= o.timeoutMs) {
      waiting.done();
      o.log.step("documents", "timeout", "not_named");
      out(`The app's documents do not name the key yet after ${elapsed(now_ - started)}. ` +
        `grain pair${o.flags} again shows the offer (the same key) and waits; grain status says where it stands.`);
      return 1;
    }
    const rekeyed = current.appKey !== appKey;
    if (rekeyed || now_ >= offer.expiresAt) {
      appKey = current.appKey;
      offer = fresh();
      await keep(offer);
      o.log.step(rekeyed ? "offer_rekeyed" : "offer_renewed", "ok");
      waiting.done();
      await show(offer, rekeyed ? "rekeyed" : "renewed");
    }
    waiting.at("the app's documents do not name the key yet (the owner scans the QR code, compares the code and confirms)");
  }
}

/** `named` — the name's read that showed the key named — is what the app says of itself now: the project takes it. */
async function finished(
  o: PairOptions, dir: string, network: NetworkName, genesis: string, target: PairTarget, secret: Uint8Array, out: (line: string) => void, named: NamedApp,
): Promise<number> {
  const app = finishPairing(dir, network, genesis, target, secret);
  o.log.step("paired", "ok");
  out(`Paired: key ${app.fingerprint} is named for ${appWritten(target.slug)} (owner ${target.owner}) on ${network}.`);
  out(`app.key (owner-only) and app.json are written; .gitignore keeps the keys and ${GRAIN_DIR}/ out of git.`);
  await ownWords(o, dir, target.slug, named, out);
  await greeted(o, dir, AppKey.of(network, genesis, target.slug, secret), genesis, out, o.wait ? PAIRED_HELLO_MS : 0);
  out("Next: grain doctor says what is left.");
  return 0;
}

/**
 * The key's first connection as its app's server (Saltix 12-grains §10, *From the app's console*): what a wallet
 * seals a frame to a key by is the key's record, which the network holds once the key registered — so the paired
 * key registers now, and its owner's Saltix, which says hello to a server key it has just paired, is given a moment
 * to (`withinMs`). From then on `grain publish` proposes a version in the app's chat. Where no connection is made —
 * the network does not carry an app's chat yet, or does not answer — nothing is said, and a version is proposed by a
 * code.
 */
async function greeted(o: PairOptions, dir: string, key: AppKey, genesis: string, out: (line: string) => void, withinMs: number): Promise<void> {
  const desk = await openConsole(dir, o.reached, key, fileAppHolds(join(dir, HOLDS_FILE), genesis), o.log);
  if (desk === null) return;
  try {
    const heard = await desk.owner(withinMs);
    o.log.step("console", "ok", heard ? "owner_reached" : "owner_not_yet");
    out(heard
      ? `The app's chat in its owner's Saltix reaches this computer: grain publish proposes each version there, for the owner to approve.`
      : `Its owner's Saltix has not introduced itself to this computer yet: ${ownerIntroduces(key.slug)}. Until then the app sees nobody of its ` +
        "team here, and grain publish shows a code to scan in the chat's place.");
  } finally {
    desk.close();
  }
}

/**
 * How an offer reaches its owner's Saltix, as `grain pair` says it under the code — for whoever passes it on, a
 * coding agent among them:
 * - **the link**, opened on the phone that runs Saltix: where the owner reads this on that very phone there is no
 *   second screen to scan from, and a picture of a code is of no use to them — the link is sent as text, to tap;
 * - **the code**, scanned from another screen (the phone's camera, or the app's page in Saltix: Servers → Scan);
 * - **the app's chat**, where a computer already paired with the app puts the offer as a card (`--deliver`): the
 *   way of every key after an app's first, with nothing for its owner to scan or open.
 */
export function offerWays(slug: string, link: string, flags: string): string[] {
  return [
    "  how          on the phone that runs Saltix: open the link below (send it as text — a picture of the code cannot be scanned by the phone that shows it)",
    "               from another screen: scan the QR code (the phone's camera, or the app's page in Saltix: Servers → Scan)",
    `               from a computer already paired with ${appWritten(slug)}: grain pair --deliver '${link}'${flags} there puts it in the app's chat in Saltix (0.4.25 or later)`,
  ];
}

/** What `grain pair --deliver` takes. */
export interface DeliverOptions {
  dir: string;
  reached: Reached;
  /** The words that reach the same network in a command the tool suggests (` --relay …`). */
  flags: string;
  /** The other computer's offer: its link (`salt:grain-pair?o=…`), or the link's text. */
  offer: string;
  log: DevLog;
  out?: (line: string) => void;
}

/**
 * `grain pair --deliver <link>`: another computer's pairing offer put before the app's owner in the app's chat, by
 * this computer's paired key (22-grain-chats §4, `Pair`; 24-app-studio §3a, *In the app's chat*). The owner's Saltix
 * shows a card — the computer's name, its key, the code — with Review and connect: nothing is scanned, and no link
 * is opened. This computer's key is not touched and names nothing: the owner's confirmation does. Its exit status:
 * 0 once the owner's Saltix has the card, 1 where it could not be put there — and what to do then.
 */
export async function deliver(o: DeliverOptions): Promise<number> {
  const out = o.out ?? ((line: string) => console.log(line));
  const dir = resolve(o.dir);
  const { name: network, genesis } = reachedNetwork(o.reached);
  let offer: PairingOffer;
  try {
    offer = parseOfferText(pairTextOf(o.offer));
  } catch (e) {
    o.log.step("deliver", "refused", e instanceof PairingError ? e.problem : "offer");
    throw new UsageError(`--deliver: ${e instanceof Error ? e.message : String(e)}. It takes the link the other computer's grain pair shows (salt:grain-pair?o=…)`);
  }
  const link = offerLink(offer);
  const byLink = `give ${appWritten(offer.slug)}'s owner the link to open on the phone that runs Saltix: ${link}`;
  const appKeyPath = join(dir, APP_KEY_FILE);
  if (!existsSync(appKeyPath)) {
    out(`This project holds no key of an app (no ${APP_KEY_FILE}): an offer is delivered from a computer already paired with ${appWritten(offer.slug)}, in the app's project. ` +
      `Where there is none — an app's first key —, ${byLink}`);
    o.log.step("deliver", "refused", "not_paired");
    return 1;
  }
  ownerOnly(appKeyPath);
  const current = AppKey.parse(readFileSync(appKeyPath, "utf8"));
  if (!current.isFor(network, genesis) || current.slug !== offer.slug) {
    out(`This computer's key is ${appWritten(current.slug)}'s, and the offer is ${appWritten(offer.slug)}'s: a key puts before an owner the offers of its own app alone. ` +
      `Run this in ${appWritten(offer.slug)}'s project on a computer paired with it, or ${byLink}`);
    o.log.step("deliver", "refused", "another_app");
    return 1;
  }
  if (current.publicKey === offer.key) {
    out(`The offer is of this computer's own key (${keyFingerprint(offer.key)}), which ${appWritten(offer.slug)} names already: nothing to deliver.`);
    o.log.step("deliver", "refused", "own_key");
    return 1;
  }
  const desk = await openConsole(dir, o.reached, current, fileAppHolds(join(dir, HOLDS_FILE), genesis), o.log);
  if (desk === null) {
    out(`No relay took this computer's key for ${appWritten(offer.slug)}'s server just now, so nothing was put in the app's chat: grain status${o.flags} says where the key stands. ` +
      `Meanwhile, ${byLink}`);
    o.log.step("deliver", "refused", "no_console");
    return 1;
  }
  try {
    const sent = await desk.offer(link, readOffered(dir, offer.key));
    if (sent.cards.length > 0) keepOffered(dir, offer.key, sent.cards);
    const called = offer.name === "" ? "a computer" : `«${offer.name}»`;
    if (!sent.owner) {
      out(`${appWritten(offer.slug)}'s owner did not get it in the app's chat: ${sent.spent > 0 ? "the day's messages to the owner are spent" : `${ownerIntroduces(offer.slug)}`}. ` +
        `Until then, ${byLink}`);
      o.log.step("deliver", "refused", sent.spent > 0 ? "budget" : "owner_not_reached");
      return 1;
    }
    out(`${appWritten(offer.slug)}'s owner has the offer in the app's chat in Saltix: ${called}, key ${sent.fingerprint}, code ${sent.code}.`);
    out("They open the chat, tap «Review and connect» («Посмотреть и подключить»), compare the code with the one that computer shows, and confirm.");
    out(`The offer is valid until ${new Date(sent.expiresAt).toISOString()}; the other computer's grain pair sees the key named and finishes by itself. ` +
      "A Saltix older than 0.4.25 shows no such card: there the link is opened.");
    o.log.step("deliver", "ok");
    return 0;
  } catch (e) {
    if (e instanceof PairingError) {
      out(`The offer is not one its owner's Saltix would take: ${e.message}.`);
      o.log.step("deliver", "refused", e.problem);
      return 1;
    }
    if (e instanceof TypeError && /already: nothing to confirm/.test(e.message)) {
      out(`${appWritten(offer.slug)} names the key ${keyFingerprint(offer.key)} already: that computer is paired, and nothing is left to confirm.`);
      o.log.step("deliver", "ok", "paired_already");
      return 0;
    }
    throw e;
  } finally {
    desk.close();
  }
}

/** "its name", "its name and icon", "its name, description and icon". */
const listed = (words: readonly OwnWord[]): string =>
  words.length < 2 ? `its ${words.join("")}` : `its ${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;

/**
 * A project just paired takes its app's own words where it has none (`takeAppWords`): the app is its owner's, made
 * in their Saltix, and a version from this computer says of it what its owner said unless its developer says
 * otherwise. Said in a line; the log holds which words, never what they say. A read that fails takes nothing and
 * ends no pairing: `grain doctor` shows what a version would change.
 */
async function ownWords(o: PairOptions, dir: string, slug: string, named: NamedApp, out: (line: string) => void): Promise<void> {
  if (named.words === null) return;
  try {
    const { taken, kept } = await takeAppWords(join(dir, MANIFEST_FILE), named.words, (icon) => carriedIcon(o.reached, slug, icon, named.holds));
    const them = (words: readonly OwnWord[]): string => words.length === 1 ? "it" : "them";
    if (taken.length > 0) {
      out(`${MANIFEST_FILE} takes ${appWritten(slug)}'s own words, as its owner gave them in Saltix — ${listed(taken)}${taken.includes("icon") ? ` (${ICON_FILE})` : ""}: ` +
        `a version changes ${them(taken)} only where you change ${them(taken)} here.`);
    }
    if (kept.length > 0) {
      out(`${MANIFEST_FILE} says otherwise of the app than its owner did in Saltix — ${listed(kept)}: the next version would change ${them(kept)}, ` +
        "and its owner is told so before confirming it (grain doctor shows both).");
    }
    // Nothing taken and nothing kept apart is no step: the project and the app say the same.
    if (taken.length + kept.length > 0) o.log.step("own_words", "ok", undefined, { taken: taken.length, kept: kept.length, icon: taken.includes("icon") ? 1 : 0 });
  } catch (e) {
    o.log.step("own_words", "failed", reasonOf(e));
    out(`What ${appWritten(slug)} says of itself was not taken into ${MANIFEST_FILE} (${chainWords(e).message}): grain doctor shows what a version would change of it.`);
  }
}
