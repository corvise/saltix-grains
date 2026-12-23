// `grain status` and `grain doctor`: where a project's server stands, read from its files and the network, and the
// exact next step. `status` answers one question, whether the server is paired with its app (Saltix 24-app-studio §3a):
// `paired`, `waiting` (an offer shown, the app's documents not naming the key yet), `unpaired`, or what became of a key
// that worked; a page alone has no server, so for it pairing is `not_needed` — unless its versions are set by its
// owner's Saltix, to which this computer proposes them by a paired key (`unpaired` until it is). On the Salarium chain
// it is read of the app's documents by the chain's own client (`chainKeyState`); of a registry of one's own (`--node`), of its record
// (`keyState`), where a key is named by `grain configure` and nothing is paired by a scan. `doctor` checks the rest of the path to an app that runs
// or a page that is published, and stops at the first thing to do: before a page's first publish, what registering it
// takes (the deposit, and on the test network without a phone the faucet and `--key owner.key`); a transaction a key
// file here sent, until it landed; and an outcome its exit status tells: nothing to do (0), something to do (1), or
// nothing but waiting for the network (75). Neither writes anything but the steps' log, and neither prints a secret:
// keys appear by their fingerprint.
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { ed25519 } from "@noble/curves/ed25519";
import { NodeError, Refused } from "@salarium/client";
import {
  AppKey, APP_KEY_FILE, type ChatStopReason, type Manifest, type NodeLike, type Reached, type RegisteredGrain, type RelayReport, NO_ICON, NoRelayAnswered,
  RelayGateways, TICKET_ADVICE, TICKET_PREFIX, UNOWNED,
  blobHeld, chainWords, decodeOffer, encodeManifest, fromHex, grainGet, grainQuote, handleProblem, iconHash, judgeSlug, keyFingerprint, keyPairedHere, minimumFee, nodeCall,
  reachedNetwork, registeredKeyStatus, releaseBehind, targetOwner, toHex, updateAdvice,
} from "@saltix/grain-server";
import { noKeyWords, signingOf } from "./app-publish.js";
import { type Bundle, makeBundle } from "./bundle.js";
import { CONNECT_FILE, TEMPLATE_NEXT, lintConnect, readConnectFile, stillTemplate, templateTexts } from "./connect.js";
import { siteAlone } from "./site.js";
import { EXIT_WAITING, GRAIN_DIR } from "./devlog.js";
import { FEES_MARGIN, GRANTS_MAX, grantsNeeded, grantsWords, saltOf, spanWords } from "./faucet.js";
import { ICON_FILES, checkIcon } from "./icon.js";
import { accountOf, addressOf } from "./owner.js";
import { PAIR_KEY_FILE, gitignoreOk, namedReads, namedServers, pendingKey, readManifestSlug, readPairState } from "./pair.js";
import { KEY_FILE, readKey } from "./project.js";
import {
  type PublishState, type SentRecord, STALE_MS, isPublishCall, landedIn, nextVersion, publicChanged, readPublishState, sameContent, sealedAsSent,
  txStatus, whoOpensNow,
} from "./publish-flow.js";
import { salt } from "./registry.js";
import { STAGES } from "./send.js";
import { protocolOf } from "./sources.js";
import { privateCall } from "./studio.js";
import { LANDS_IN } from "./wait.js";

/** Where a project's server stands with its app: `paired`; `not_needed` for a page alone, which has no server;
 *  `waiting`, a key made by `grain pair` whose offer the app's documents have not answered yet; `unpaired`, no key at
 *  all; what became of `app.key` (`revoked`, `replaced`, `retired`, `unregistered`, `other_network`, `invalid`);
 *  `unknown`, the network did not answer. */
export type PairStatus =
  | "paired" | "not_needed" | "waiting" | "unpaired" | "revoked" | "replaced" | "retired" | "unregistered" | "other_network"
  | "invalid" | "unknown";

/** The states `grain status` exits 0 for: nothing to pair — a server paired, a page that has none. */
export const settled = (status: PairStatus): boolean => status === "paired" || status === "not_needed";

/** What the project in `dir` is: a page alone (its manifest names a page, and there is no `chat.json`), an app with a
 *  chat (`chat.json`, or a chat-only manifest), or no app's project. */
export function projectKind(dir: string): "page" | "chat" | "none" {
  let entry: unknown;
  try {
    const value = JSON.parse(readFileSync(join(dir, "grain.json"), "utf8")) as { entry?: unknown; manifest?: { entry?: unknown } };
    entry = value.manifest?.entry ?? value.entry;
  } catch {
    entry = undefined;
  }
  const object = typeof entry === "object" && entry !== null ? (entry as Record<string, unknown>) : null;
  if (existsSync(join(dir, "chat.json")) || (object !== null && "chat" in object)) return "chat";
  return object !== null ? "page" : "none";
}

export interface KeyState {
  status: PairStatus;
  /** One line on what holds now. */
  detail: string;
  /** The command to run next, or null when there is none. */
  next: string | null;
  /** Something to know that stops nothing: `app.key` holds a developer key made in Saltix, which keeps working while
   *  a server is paired in its place. */
  warning?: string;
  slug?: string;
  /** The owner's address, as the command named it. */
  owner?: string;
  network?: string;
  fingerprint?: string;
  /** The registry's record of the app, when the key names one and the node answered. */
  grain?: RegisteredGrain | null;
}

/** A page alone has no server, so no key to pair: its state where a key file sets its versions — under a registry of
 *  one's own always, told with no network asked; on the Salarium chain where the chain says so (`pageOnChain`). Null
 *  for any other project, and for a page that holds a key (or one being paired), which is checked like a program's. */
function pageAlone(dir: string, flags = ""): KeyState | null {
  if (existsSync(join(dir, APP_KEY_FILE)) || existsSync(join(dir, PAIR_KEY_FILE)) || projectKind(dir) !== "page") return null;
  return { status: "not_needed", detail: "a page alone needs no server key: nothing to pair", next: `grain doctor${flags}` };
}

/**
 * A page alone on the Salarium chain. It runs no server, but who sets its versions is the chain's to say, by the one
 * rule `grain publish` goes by (`signingOf`): a key file of this computer's own, or nobody yet — nothing to pair
 * (`alone`) —; or its owner's Saltix, where the app was made — then this computer proposes each version by a key
 * the owner paired (Saltix 12-grains §10), and the project holds none: told "nothing to pair", an agent would build
 * a page it cannot publish.
 */
async function pageOnChain(dir: string, reached: Reached, alone: KeyState, flags: string): Promise<KeyState> {
  const slug = readManifestSlug(dir);
  if (slug === null || handleProblem({ name: slug }) !== null) return alone;
  const { signing } = await signingOf({ dir, name: slug }, reached, join(dir, KEY_FILE), false, flags);
  // A page alone holds no key (`pageAlone`), so what `signingOf` found of one says why, in the words every command
  // says it by.
  if (signing.by !== "owner" || !("why" in signing.server)) return alone;
  if (signing.named.record?.carries !== true) {
    return {
      status: "unpaired", slug, owner: signing.owner,
      detail: `@${slug} is ${signing.owner}'s and carries no app yet: its owner makes it in Saltix first (My apps → New app), and this computer is paired then`,
      next: `${signing.server.next}, once the app is made`,
    };
  }
  return { status: "unpaired", slug, owner: signing.owner, detail: noKeyWords(slug, signing.owner, signing.server), next: signing.server.next };
}

/** What became of a key the app's documents named, in words. */
const UNNAMED: Record<ChatStopReason, string> = {
  revoked: "the app names no server key now", replaced: "the app names other server keys now, and not this one",
  retired: "the app is retired", unregistered: "its name carries no app now",
};

/**
 * Where the server of the project in `dir` stands on the Salarium chain `reach` reaches: by its files, and by the
 * app's documents as the chain's own client reads them — proven, a relay's word taken for nothing (`flags`: the words
 * that reach the network again in a command suggested). A page alone is paired or not by who sets its versions
 * (`pageOnChain`); a network that does not answer — on the way to it, or at a read — is `unknown`, in words without
 * an address.
 */
export async function chainKeyState(dir: string, reach: () => Promise<Reached>, flags = ""): Promise<KeyState> {
  const alone = pageAlone(dir, flags);
  const appKeyPath = join(dir, APP_KEY_FILE);
  try {
    const reached = await reach();
    if (alone !== null) return await pageOnChain(dir, reached, alone, flags);
    const { name: network, genesis } = reachedNetwork(reached);
    const genesis16 = genesis.slice(0, 16);
    const named = namedReads(dir, reached, genesis);
    if (existsSync(appKeyPath)) {
      let key: AppKey;
      try {
        key = AppKey.parse(readFileSync(appKeyPath, "utf8"));
      } catch (e) {
        return { status: "invalid", detail: `app.key is not a server key (${(e as Error).message})`, next: `grain pair --new${flags}` };
      }
      const base = { slug: key.slug, network: key.network, fingerprint: keyFingerprint(key.publicKey) };
      if (!key.isFor(network, genesis)) {
        return {
          ...base, status: "other_network",
          detail: `app.key is for ${key.network} ${key.genesis}, and this release of the SDK is of ${network} ${genesis16} (a test network begins again under a new genesis)`,
          next: `grain pair --new${flags}`,
        };
      }
      const servers = namedServers(await named(key.slug));
      const why = registeredKeyStatus(servers, key.publicKey);
      if (why !== null) return { ...base, status: why, detail: `app.key: ${UNNAMED[why]}`, next: `grain pair --new${flags}` };
      // A key paired here has app.json beside it naming its public half; any other was made elsewhere and carried
      // here: it keeps working, and a server paired in its place is the way.
      const warning = keyPairedHere(dir, key) ? {} : {
        warning: "app.key holds a key made elsewhere and carried here, not one paired here: it keeps working; pair a server in its place " +
          `(grain pair --new${flags}, then remove the old key on the app's page in Saltix)`,
      };
      const first = servers!.servers[0] === key.publicKey;
      return {
        ...base, status: "paired",
        detail: `paired with @${key.slug} on ${key.network} (key ${base.fingerprint}${first ? ", the first the app names" : ", not the first key the app names"})`,
        next: null, ...warning,
      };
    }
    const secret = existsSync(join(dir, PAIR_KEY_FILE)) ? pendingKey(dir) : null;
    if (secret !== null) {
      const key = toHex(ed25519.getPublicKey(secret));
      const base = { status: "waiting" as const, fingerprint: keyFingerprint(key) };
      const state = readPairState(dir);
      if (!state || state.network !== network || state.genesis !== genesis) {
        return { ...base, detail: `a key made by grain pair (${base.fingerprint}) is not paired yet: no offer shown for this network`, next: `grain pair${flags}` };
      }
      const target = state.target;
      let offer = "its offer expired";
      try {
        const shown = decodeOffer(fromHex(state.offer));
        if (Date.now() < shown.expiresAt) offer = `an offer valid until ${new Date(shown.expiresAt).toISOString()}`;
      } catch {
        offer = "an unreadable offer";
      }
      // The chain's word on the pending key, for the app and the owner it was offered for.
      let owner = "";
      try {
        owner = targetOwner(target);
      } catch {
        // An unreadable owner address in the state: the record is judged as another account's below.
      }
      const verdict = judgeSlug({ key, owner }, (await named(target.slug)).record);
      const offered = { ...base, slug: target.slug, owner: target.owner };
      if (verdict === "paired_already") {
        return { ...offered, detail: `the app's documents name the pending key ${base.fingerprint} for @${target.slug}: grain pair writes app.key`, next: `grain pair${flags}` };
      }
      if (verdict === "another_account") {
        return {
          ...offered, detail: `@${target.slug} belongs to another account, not ${target.owner}: the offer shown pairs nothing`,
          next: `grain pair --app ${target.slug} --owner <the owner's address> --genesis ${target.genesis}${flags} (copy the command from the app's page in Saltix)`,
        };
      }
      if (verdict === "no_app") {
        return {
          ...offered, detail: `@${target.slug} carries no app: the offer shown pairs nothing until it does`,
          next: `create the app — in Saltix (My apps → New app), or grain publish —, then grain pair${flags}`,
        };
      }
      return {
        ...offered, detail: `a key made by grain pair (${base.fingerprint}) is not paired yet: ${offer} for @${target.slug} (owner ${target.owner})`,
        next: `grain pair${flags} (it shows the offer again and waits for the app's documents)`,
      };
    }
    const env = process.env.SALTIX_APP_KEY?.trim() ? " (SALTIX_APP_KEY is set in this shell: the server would use it, this command does not read it)" : "";
    // No key at all: the command's fields come from the chain for an app it holds (grain.json's slug), else from the
    // app's page in Saltix.
    const slug = readManifestSlug(dir);
    const held = slug === null || handleProblem({ name: slug }) !== null ? null : (await named(slug)).record;
    const next = held?.carries
      ? `grain pair${flags} (the app's owner is read from the chain)`
      : `grain pair --app ${slug ?? "<name>"} --owner <the owner's address> --genesis ${genesis16}${flags} (the app is created first — in Saltix, My apps → New app, ` +
        "or by grain publish —, and its page in Saltix shows the command)";
    return { status: "unpaired", detail: `no app.key and no key waiting in ${GRAIN_DIR}/${env}`, next };
  } catch (e) {
    if (!(e instanceof Refused || e instanceof NodeError)) throw e;
    return { status: "unknown", detail: `the network did not answer (${chainWords(e).message})`, next: `grain status${flags} again once the network answers` };
  }
}

/** Where the server of the project in `dir` stands, by its files and the registry `node` answers for (`flags`: the words
 *  that reach it again in a command suggested). */
export async function keyState(dir: string, node: NodeLike, flags = ""): Promise<KeyState> {
  const appKeyPath = join(dir, APP_KEY_FILE);
  const alone = pageAlone(dir, flags);
  if (alone !== null) return alone;
  let status: { network: string; genesis: string };
  try {
    status = await nodeCall(node, "node_status");
  } catch (e) {
    // No relay to ask through is said as doctor says it — what was tried, why not, and the way out —, never as a network
    // that did not answer: a release behind the network is answered, by relays it does not know.
    if (e instanceof NoRelayAnswered) {
      const relays = relaysFinding(e.report, flags, "status");
      return { status: "unknown", detail: `no relay to ask the network through: ${relays.detail}`, next: relays.next ?? null };
    }
    return {
      status: "unknown", detail: `the network did not answer (${(e as Error).message})`,
      next: `grain status${flags} again once the network answers (or pass --relay or --node)`,
    };
  }
  const genesis16 = status.genesis.slice(0, 16);
  if (existsSync(appKeyPath)) {
    let key: AppKey;
    try {
      key = AppKey.parse(readFileSync(appKeyPath, "utf8"));
    } catch (e) {
      return { status: "invalid", detail: `app.key is not a server key (${(e as Error).message})`, next: `grain pair --new${flags}` };
    }
    const base = { slug: key.slug, network: key.network, fingerprint: keyFingerprint(key.publicKey) };
    if (!key.isFor(status.network, status.genesis)) {
      return {
        ...base, status: "other_network",
        detail: `app.key is for ${key.network} ${key.genesis}, but the network answering is ${status.network} ${genesis16} (a reset?)`,
        next: `grain pair --new${flags}`,
      };
    }
    const grain = await grainGet(node, key.slug);
    const why = registeredKeyStatus(grain, key.publicKey);
    if (why === null) {
      const first = grain!.servers![0] === key.publicKey;
      // A key paired here has app.json beside it naming its public half; any other was made elsewhere (a developer key
      // made in Saltix, which makes no new ones) and carried here: it keeps working, and a server paired in its place
      // is the way.
      const warning = keyPairedHere(dir, key) ? {} : {
        warning: "app.key holds a developer key made in Saltix (or written by hand), not one paired here: it keeps working, and " +
          `Saltix makes no new ones; pair a server in its place (grain pair --new${flags}, then remove the old key in the app's page)`,
      };
      return {
        ...base, status: "paired", grain,
        detail: `paired with ${key.slug} on ${key.network} (key ${base.fingerprint}${first ? ", the app's chat goes to it" : ", not the first key: chats go to the first"})`,
        next: null, ...warning,
      };
    }
    const words = {
      revoked: "the owner revoked the app's keys", replaced: "the owner replaced this key", retired: `${key.slug} is retired`,
      unregistered: `the registry holds no app ${key.slug}`,
    } as const;
    return { ...base, status: why, grain, detail: `app.key: ${words[why]}`, next: `grain pair --new${flags}` };
  }
  const env = process.env.SALTIX_APP_KEY?.trim() ? " (SALTIX_APP_KEY is set in this shell: the server would use it, this command does not read it)" : "";
  // A registry of one's own pairs nothing by a scan — that is of the Salarium chain —: its owner names a server key
  // file's key with grain configure.
  const slug = readManifestSlug(dir);
  const next = `grain app-key make --slug ${slug ?? "<slug>"}${flags}, the registry naming its key by grain configure --server (pairing by a scan is of the ` +
    "Salarium chain: grain pair without --node)";
  return { status: "unpaired", detail: `no app.key${env}`, next };
}

/** One of `doctor`'s findings: ok; something to do, which `next` says; or nothing to do but wait for the network. */
export interface Finding {
  ok: boolean;
  what: string;
  detail: string;
  next?: string;
  /** Something to know that stops nothing (`KeyState.warning`). */
  warning?: string;
  /** Not done yet, with nothing to do about it but wait: a transaction on its way to the registry. */
  waiting?: boolean;
}

const SOURCE_LABEL = { given: "given", cache: "cache", entry: "entry points" } as const;

/**
 * Where a command's relays came from and which answered, how fast (Saltix 41-transport §18.5), in doctor's words: the
 * sources (given, the project's cache, the release's entry points), the tickets taken and those refused by reason, and
 * the times; when none answered, each relay tried — by its key's or its certificate's fingerprint, never its address —
 * and why, and the way out: an update, when every entry point of the release showed another certificate than its pin
 * (`releaseBehind`), else a relay ticket and where one comes from; a ticket given and left out (past its life) as a
 * warning. `command` is the one the way out ends with: the command that asked.
 */
export function relaysFinding(r: RelayReport, flags = "", command: "doctor" | "status" = "doctor"): Finding {
  const answered = r.tried.filter((t) => t.ok).map((t) => t.ms!).sort((a, b) => a - b);
  const from = (Object.keys(SOURCE_LABEL) as Array<keyof typeof SOURCE_LABEL>)
    .filter((s) => r.sources[s] > 0).map((s) => `${SOURCE_LABEL[s]} ${r.sources[s]}`).join(", ") || "nothing to start from";
  const refused = Object.entries(r.tickets.refused).map(([reason, n]) => `${n} ${reason}`).join(", ");
  const found = (r.discovery === "tickets" ? `; tickets: ${r.tickets.taken} taken, ${r.sources.discovered} new relays` : "") +
    (refused ? `; tickets refused: ${refused}` : "");
  const kept = r.cache === null ? "" : `; kept ${r.kept} in ${r.cache}${r.kept === 0 ? " (entry points never are)" : ""}`;
  const warning = r.warnings.length > 0 ? { warning: r.warnings.join("; ") } : {};
  if (answered.length === 0) {
    if (releaseBehind(r)) {
      return {
        ok: false, what: "relays",
        detail: `this release of the SDK is most likely behind the ${r.network} network: every entry point it carries showed another certificate ` +
          `than its pin (none of ${r.tried.length} answered; ${from}${found})`,
        next: `${updateAdvice()}; then grain ${command}${flags} again`,
        ...warning,
      };
    }
    const tried = r.tried.slice(0, 4).map((t) => `relay ${t.relay} ${t.error}`).join("; ") + (r.tried.length > 4 ? `; … ${r.tried.length - 4} more` : "");
    return {
      ok: false, what: "relays", detail: `none of ${r.tried.length} answered (${from}${found}): ${tried || "nothing to try"}`,
      next: `${TICKET_ADVICE}: grain ${command}${flags} --relay ${TICKET_PREFIX}… (or --node URL, a node of your own)`,
      ...warning,
    };
  }
  const span = answered.length > 1 ? `, ${answered[0]} to ${answered.at(-1)} ms` : `, ${answered[0]} ms`;
  // Commands work through one relay; a chat server signs only under the genesis two relays agree on.
  const alone = answered.length === 1
    ? ["only one relay answered: enough for these commands, not for a server, which signs only under the genesis two relays agree on — give a second relay (another ticket) or NODE_RPC before npm start"]
    : [];
  const warnings = [...r.warnings, ...alone];
  return { ok: true, what: "relays", detail: `${answered.length} of ${r.tried.length} answered${span} (${from}${found})${kept}`, ...(warnings.length > 0 ? { warning: warnings.join("; ") } : {}) };
}

/** The relays a command reaches the network through, looked for now when no call has yet: their finding and report, or
 *  null for a node of one's own. */
export async function relaysOfReach(node: NodeLike, flags = ""): Promise<{ finding: Finding; report: RelayReport } | null> {
  if (!(node instanceof RelayGateways)) return null;
  try {
    await node.ready();
  } catch (e) {
    if (!(e instanceof NoRelayAnswered)) throw e;
  }
  const report = node.report;
  return report === null ? null : { finding: relaysFinding(report, flags), report };
}

/** Where the project stands as a whole: nothing left to do, only waiting for the network, or something to do. */
export type DoctorOutcome = "done" | "waiting" | "fix";

/**
 * `grain doctor`'s exit statuses: 0, nothing left to do; 1, something to do or fix (`next` says what); 75, nothing to
 * do but wait for the network (a transaction on its way: ask again in a minute). 75 is sysexits' EX_TEMPFAIL, "try again
 * later", as a server that cannot work exits with 78 (EX_CONFIG); never 2, the command line's exit for a misuse.
 */
export const DOCTOR_EXIT: Readonly<Record<DoctorOutcome, number>> = { done: 0, fix: 1, waiting: EXIT_WAITING };

/** The project's outcome from its findings: something to do outweighs waiting, since it can be done meanwhile. */
export function outcomeOf(findings: readonly Finding[]): DoctorOutcome {
  if (findings.some((f) => !f.ok && !f.waiting)) return "fix";
  return findings.some((f) => !f.ok) ? "waiting" : "done";
}

/** Where a page's publish stands (Saltix 32-images §7.3): its bundle not uploaded, held pending on a server key's word,
 *  waiting for the owner's signature (the link shown), its day over, or published (the registry names it and the
 *  network holds its bundle). */
export type PublishStatus = "not_uploaded" | "pending" | "waiting_for_owner" | "pending_expired" | "published";


/** The fees of a first publish signed with a key file, in base units of SALT: `RegisterGrain` with `manifest` as
 *  `grain publish` sends it (`sealedAsSent`: its bundle and the sources the network's protocol asks for), and
 *  `SetGrainAccess` private right behind it; null when it cannot be read as a manifest. */
export function firstPublishFees(manifest: unknown, deposit: bigint): bigint | null {
  try {
    const m = manifest as Manifest;
    return minimumFee({ register: { manifest: m, signature: "00".repeat(64) }, deposit }) + minimumFee(privateCall(m.slug));
  } catch {
    return null;
  }
}

/** `manifest` as `grain publish` would send it to `node`'s network: sealed with the bundle `built` and the sources its
 *  protocol asks for; as it is when that cannot be told (no bundle, the network silent). */
async function asSent(node: NodeLike, manifest: unknown, built: Bundle | null): Promise<unknown> {
  if (built === null) return manifest;
  try {
    const status = await nodeCall<{ protocol?: { version?: unknown } }>(node, "node_status");
    return (await sealedAsSent(node, protocolOf(status), manifest as Manifest, built)).manifest;
  } catch {
    return manifest;
  }
}

/**
 * Before a page's first publish (its slug free): what registering it takes, and the way there. The owner's Saltix
 * registers it from `grain publish`'s QR code and pays the deposit; on a test network without a phone, `owner.key`
 * does with `--key`, once the faucet gave its account the deposit and the fees.
 */
async function firstPublish(dir: string, node: NodeLike, slug: string, flags: string, manifest: unknown): Promise<Finding> {
  const { deposit } = await grainQuote(node, slug);
  const { network, faucet } = await nodeCall<{ network: string; faucet?: { amount?: unknown; every?: unknown } | null }>(node, "node_status");
  const fees = firstPublishFees(manifest, deposit);
  let detail = `${slug} is free: its first grain publish registers it, keeping a deposit of ${salt(deposit)} SALT until it retires` +
    (fees === null ? "" : `, and fees of about ${salt(fees)} SALT (registering, then making it private)`);
  let next = `grain publish${flags}: a QR code, and the owner's Saltix registers the app and pays the deposit`;
  if (network !== "mainnet") {
    // The faucet's way, measured as grain faucet --wait measures it: the grants the deposit and the fees take at the
    // terms node_status tells, so that the next step says what it costs in time before it is taken.
    const terms = typeof faucet?.amount === "string" && /^\d{1,30}$/.test(faucet.amount) && BigInt(faucet.amount) > 0n
      ? { amount: BigInt(faucet.amount), every: typeof faucet.every === "number" && faucet.every >= 0 ? Math.floor(faucet.every) : 3_600 }
      : null;
    let held = 0n;
    if (existsSync(join(dir, KEY_FILE))) {
      try {
        const account = accountOf(readKey(join(dir, KEY_FILE)));
        held = await saltOf(node, addressOf(network, account));
        detail += `; ${KEY_FILE}'s account holds ${salt(held)} SALT`;
      } catch {
        // An unreadable key file is grain publish's to report; the way stays as it is.
      }
    }
    const grants = terms === null ? null : grantsNeeded(deposit + FEES_MARGIN, held, terms.amount);
    const noPhone = held >= deposit + FEES_MARGIN
      ? `grain publish --key ${KEY_FILE}${flags}`
      : grants !== null && grants > GRANTS_MAX
        ? `the faucet's ${grantsWords(grants, terms!)} would take ${spanWords(terms!.every * (grants - 1))}: a slug of 8 characters or more keeps 10 SALT, one of 6–7 keeps 30`
        : `grain faucet --wait${flags}${grants === null ? "" : ` (${grantsWords(grants, terms!)})`}, then grain publish --key ${KEY_FILE}${flags}`;
    next += `; without a phone, on the test network: ${noPhone} (the app is then ${KEY_FILE}'s account's)`;
  }
  return { ok: false, what: "registry", detail, next };
}

/**
 * Whether a blob is in the network, by the `blob_get` of the relay asked (`blobHeld`) and when this computer saw the
 * network take it (`.grain/publish.json`): held by that relay; or seen taken from here, the relay still fetching a copy
 * of its own. `fetching` alone is no proof: a relay knows a bundle's or an icon's hash from the manifest the registry
 * holds, and looks for the bytes whether or not anyone has them (32-images §8).
 */
export const inNetwork = (answer: "held" | "fetching" | "absent", seenAt: string | null | undefined): boolean =>
  answer === "held" || (answer === "fetching" && typeof seenAt === "string" && seenAt !== "");

/** Where a transaction a key file here sent stands: landed (the registry shows what it makes); on its way (in the pool,
 *  in a shard block, or not seen yet by the relay asked while it may still land); or gone, never to land. */
export type Stage = "landed" | "pool" | "block" | "unseen" | "gone";

/** A recorded transaction and where it stands. */
export interface Flight {
  record: SentRecord;
  stage: Stage;
}

/**
 * Where `t` stands, by the registry `g`, the node's word on the transaction and its slot (null when unknown). Gone, as
 * the command that would send it again judges: a registration or an update once its last slot passed and the node knows
 * it not (`grain publish` waits for it until then, since one sent twice would be refused, and then sends it anew); an
 * access or profile call once the node knows it not, or it reached a block 10 minutes ago and the registry still does
 * not show it (refused there), as sending such a call again is harmless.
 */
export async function stageOf(node: NodeLike, t: SentRecord, g: RegisteredGrain | null, slot: number | null, now: number): Promise<Stage> {
  if (landedIn(t, g)) return "landed";
  const at = await txStatus(node, t.id);
  if (at === "pending") return "pool";
  if (isPublishCall(t)) return at === "included" ? "block" : slot !== null && slot > t.valid_until ? "gone" : "unseen";
  return at === "included" && now - Date.parse(t.at) < STALE_MS ? "block" : "gone";
}

/** What each stage of a wait is, in words. */
const STAGE_WORDS: Readonly<Record<"pool" | "block" | "unseen", string>> = {
  pool: STAGES.pool, block: STAGES.block, unseen: "not seen yet by the relay asked, and it may still land",
};

/** A recorded call in words. */
function callWords(t: SentRecord, slug: string): string {
  if (t.call === "register") return `the registration of ${slug} v${t.version}`;
  if (t.call === "update") return `the update of ${slug} to v${t.version}`;
  if (t.call === "access") {
    const a = t.access ?? { public: false, members: [] };
    const n = a.members.length;
    return `the access call (${a.public ? "public" : "private"}, ${n === 0 ? "no members" : `${n} member${n === 1 ? "" : "s"}`})`;
  }
  return t.revision === null || t.revision === undefined ? "the call that clears the Connect profile" : `Connect profile revision ${t.revision}`;
}

/** The transaction and when it was sent, for people. */
const sentAt = (t: SentRecord) => `transaction ${t.id}, sent at ${t.at}`;

/** The command that sends a recorded call again. */
function sendAgain(t: SentRecord, slug: string, flags: string): string {
  if (isPublishCall(t)) return `grain publish${flags} (it sends it anew)`;
  if (t.call === "profile") return `grain profile${t.revision === null ? " --clear" : ""}${flags}`;
  const a = t.access ?? { public: false, members: [] };
  return `grain access --slug ${slug} ${a.public ? "--public" : "--private"}${a.members.map((m) => ` --member ${m.account}:${m.roles}`).join("")}${flags}`;
}

/** A recorded call that has not landed: waiting while it is on its way, something to do once it is gone. */
function flightFinding(f: Flight, what: string, slug: string, flags: string, meanwhile = ""): Finding {
  if (f.stage === "gone") {
    return {
      ok: false, what,
      detail: `${callWords(f.record, slug)} (${sentAt(f.record)}) can no longer land: ` +
        (isPublishCall(f.record) ? "its last slot passed and the network does not know it"
          : "the network does not know it, or it reached a block over 10 minutes ago and the registry does not show it (refused there)") +
        meanwhile,
      next: sendAgain(f.record, slug, flags),
    };
  }
  return {
    ok: false, waiting: true, what,
    detail: `${callWords(f.record, slug)} (${sentAt(f.record)}) has not landed yet: ${STAGE_WORDS[f.stage as "pool" | "block" | "unseen"]}; ` +
      `a registry call takes ${LANDS_IN}${meanwhile}`,
    next: isPublishCall(f.record)
      ? `grain doctor${flags} again in a minute (it exits ${EXIT_WAITING} while it only waits); grain publish${flags} waits for it, never sending it again, then puts the bundle and the icon up`
      : `grain doctor${flags} again in a minute (it exits ${EXIT_WAITING} while it only waits)`,
  };
}

/** Who may open the app, as the registry holds it (`whoOpensNow`, the words `grain publish` ends with); a key file's
 *  registration still public is to fix, and an access call on its way is waited for. */
function accessFinding(g: RegisteredGrain, run: PublishState | null, flight: Flight | undefined, slug: string, dir: string, flags: string): Finding {
  const words = whoOpensNow(slug, g, join(dir, KEY_FILE), flags, dir);
  const onItsWay = flight !== undefined && flight.stage !== "landed" && flight.stage !== "gone";
  if (g.public !== false && run?.private_pending) {
    if (onItsWay) {
      return {
        ok: false, waiting: true, what: "access",
        detail: `public until the call that makes it private lands: ${KEY_FILE} registered it here, and that call (${sentAt(flight.record)}) is ` +
          `${STAGE_WORDS[flight.stage as "pool" | "block" | "unseen"]}`,
        next: `grain doctor${flags} again in a minute (it exits ${EXIT_WAITING} while it only waits)`,
      };
    }
    return {
      ok: false, what: "access",
      detail: `public, but should be private: ${KEY_FILE} registered it here, and the call that makes it private has not landed (anyone may open it meanwhile)`,
      next: `grain access --slug ${slug} --private${flags} (${KEY_FILE} signs it by itself, as the app's owner; or grain publish${flags}, which sends it again)`,
    };
  }
  if (flight !== undefined && flight.stage !== "landed") return flightFinding(flight, "access", slug, flags, `; until then ${words}`);
  return { ok: true, what: "access", detail: `${words}${flight?.stage === "landed" ? ` (${callWords(flight.record, slug)} sent at ${flight.record.at} landed)` : ""}` };
}

/** Before the app is registered: `connect.json` as `grain lint` checks it, and whether it still says what grain init
 *  wrote; the registry takes it once the app is registered (`grain profile`). */
function localProfile(dir: string, manifest: unknown): Finding {
  if (siteAlone(dir)) return { ok: true, what: "connect profile", detail: "none asked: a site, whose pages say what it is" };
  if (!existsSync(join(dir, CONNECT_FILE))) {
    return { ok: false, what: "connect profile", detail: "no connect.json: every app ships a Connect profile", next: "grain lint says what it holds (grain init writes one)" };
  }
  try {
    const { errors } = lintConnect(dir, manifest as Manifest);
    if (errors.length > 0) return { ok: false, what: "connect profile", detail: `connect.json: ${errors.length} error(s)`, next: "grain lint says which" };
    const template = templateTexts(readConnectFile(join(dir, CONNECT_FILE)));
    if (template.length > 0) {
      return { ok: false, what: "connect profile", detail: `connect.json is grain init's template (${template[0]})`, next: TEMPLATE_NEXT };
    }
  } catch (e) {
    return { ok: false, what: "connect profile", detail: `connect.json: ${(e as Error).message}`, next: "grain lint says more" };
  }
  return { ok: true, what: "connect profile", detail: "connect.json checks; the registry takes it once the app is registered (grain profile)" };
}

/** The registry's Connect profile, and a profile call of a key file here on its way; none yet, with `connect.json` still
 *  `grain init`'s words: rewriting it comes first, as `grain profile` refuses them. */
function profileFinding(g: RegisteredGrain, flight: Flight | undefined, slug: string, flags: string, dir: string): Finding {
  const holds = g.profile ? `revision ${g.profile.profile.revision}` : "none";
  if (flight !== undefined && flight.stage !== "landed") return flightFinding(flight, "connect profile", slug, flags, `; the registry holds ${holds}`);
  if (g.profile) {
    return {
      ok: true, what: "connect profile",
      detail: `revision ${g.profile.profile.revision} in the registry${flight ? ` (${callWords(flight.record, slug)} sent at ${flight.record.at} landed)` : ""}`,
    };
  }
  return {
    ok: false, what: "connect profile", detail: "the registry holds no Connect profile: users see only the description",
    next: stillTemplate(dir) ? `${TEMPLATE_NEXT}; then grain profile${flags}` : `grain profile${flags}`,
  };
}

/** Whether grain.json says the same as the registry's manifest, but for what `grain publish` fills in (`sameContent`);
 *  true when grain.json cannot be read as one (`grain lint` says why). */
function sameAsRegistry(registered: Manifest, ours: unknown): boolean {
  try {
    encodeManifest({ ...(ours as Manifest), ...UNOWNED });
  } catch {
    return true;
  }
  return sameContent(registered, ours as Manifest);
}

/** Every check of `grain doctor`, in the order of the path to an app that runs; the next step, or what to say when
 *  there is none; and the outcome its exit status tells (`DOCTOR_EXIT`). */
export async function doctor(dir: string, node: NodeLike, flags = "", now = Date.now()): Promise<{
  state: KeyState; findings: Finding[]; publish: PublishStatus | null; next: string; outcome: DoctorOutcome; relays: RelayReport | null;
}> {
  const findings: Finding[] = [];
  // Every other check reads the network: first, whether its relays answer, from where they came, and how fast.
  const relays = await relaysOfReach(node, flags);
  if (relays !== null) findings.push(relays.finding);
  const manifestPath = join(dir, "grain.json");
  const chatPath = join(dir, "chat.json");
  let manifest: { slug?: string; version?: number; icon?: string; entry?: Record<string, { bundle?: string; origins?: string[] }> } | null = null;
  if (existsSync(manifestPath)) {
    try {
      manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
      findings.push({ ok: true, what: "project", detail: `grain.json: ${manifest!.slug}${manifest!.version === undefined ? "" : `, version ${manifest!.version}`}` });
    } catch (e) {
      findings.push({ ok: false, what: "project", detail: `grain.json does not read (${(e as Error).message})`, next: "fix grain.json (grain lint says what is wrong)" });
    }
  } else if (!existsSync(chatPath)) {
    findings.push({ ok: false, what: "project", detail: "no grain.json or chat.json here: not an app's project", next: "grain init <dir> --chat (or cd into your app's project)" });
  }

  const ignored = gitignoreOk(dir);
  findings.push(ignored
    ? { ok: true, what: "git", detail: ".gitignore keeps app.key, *.key and .grain/ out of git" }
    : { ok: false, what: "git", detail: ".gitignore does not keep app.key, *.key and .grain/ out of git", next: `grain pair${flags} (it adds them), or add them to .gitignore` });

  const state = await keyState(dir, node, flags);
  // A page alone needs no server (a paired key only lets grain publish put the bundle up before the owner signs). A key
  // that stopped working still needs one.
  const kind = projectKind(dir);
  if (state.status === "not_needed") {
    findings.push({ ok: true, what: "key", detail: `not needed: a page alone has no server (grain pair${flags} would let grain publish put its bundle into the network before the owner signs)` });
  } else if (state.status === "unknown" && relays !== null && !relays.finding.ok) {
    // No relay answered: the relays' finding above says it once, with each relay and the way out.
    findings.push({ ok: false, what: "key", detail: "not checked: no relay to ask the network through (relays, above)" });
  } else {
    findings.push({ ok: state.status === "paired", what: "key", detail: state.detail, ...(state.next ? { next: state.next } : {}), ...(state.warning ? { warning: state.warning } : {}) });
  }

  const appKeyPath = join(dir, APP_KEY_FILE);
  if (existsSync(appKeyPath) && process.platform !== "win32" && (statSync(appKeyPath).mode & 0o077) !== 0) {
    findings.push({ ok: false, what: "key file", detail: "app.key is readable by others", next: "chmod 600 app.key" });
  }

  if (state.status === "paired" && manifest?.slug && manifest.slug !== state.slug) {
    findings.push({ ok: false, what: "app", detail: `grain.json names ${manifest.slug}, but the key is ${state.slug}'s`, next: `set grain.json's slug to ${state.slug}, or grain pair --new --app ${manifest.slug}${flags}` });
  }

  const chatOnly = existsSync(chatPath) && (!manifest?.entry || "chat" in manifest.entry);
  if (existsSync(chatPath)) {
    try {
      const version = (JSON.parse(readFileSync(chatPath, "utf8")) as { version?: number }).version ?? 0;
      findings.push(version >= 2
        ? { ok: true, what: "chat spec", detail: `chat.json version ${version}` }
        : { ok: false, what: "chat spec", detail: `chat.json is version ${version}: an app made in Saltix starts at 1, and wallets take only a higher one`, next: 'raise chat.json\'s "version" to 2 or more' });
    } catch (e) {
      findings.push({ ok: false, what: "chat spec", detail: `chat.json does not read (${(e as Error).message})`, next: "fix chat.json (grain chat-spec says what is wrong)" });
    }
    if (existsSync(join(dir, "package.json")) && !existsSync(join(dir, "node_modules"))) {
      findings.push({ ok: false, what: "dependencies", detail: "node_modules is missing", next: "npm install" });
    }
  }

  // The registry's record of the app, whether or not this computer's key is paired.
  let grain = state.grain;
  if (grain === undefined && manifest?.slug && state.status !== "unknown") grain = await grainGet(node, manifest.slug).catch(() => undefined);
  const slug = manifest?.slug ?? grain?.slug ?? "";
  const page = manifest?.entry !== undefined && !chatOnly && !("chat" in manifest.entry);
  const placeholder = (manifest?.entry?.hosted?.origins ?? []).length > 0 && manifest!.entry!.hosted!.origins!.every((o) => /\.example(:\d+)?$/.test(o));
  const sealed = manifest?.entry?.sealed;
  const version = manifest?.version ?? 0;

  // What a key file here sent and no command saw land (`.grain/publish.json`), each where it stands now.
  const run = readPublishState(dir);
  let ours = run && manifest?.slug && run.slug === manifest.slug ? run : null;
  const flights: Flight[] = [];
  if (ours && (ours.sent ?? []).length > 0 && grain !== undefined) {
    const status = await nodeCall<{ genesis?: string; slot?: number }>(node, "node_status").catch(() => null);
    if (status?.genesis && !status.genesis.startsWith(ours.genesis)) {
      ours = null;
    } else {
      for (const record of ours.sent ?? []) flights.push({ record, stage: await stageOf(node, record, grain, typeof status?.slot === "number" ? status.slot : null, now) });
    }
  }
  const publishing = flights.find((f) => isPublishCall(f.record) && f.stage !== "landed");
  const published = flights.find((f) => isPublishCall(f.record) && f.stage === "landed");
  const latest = (call: SentRecord["call"]) => flights.filter((f) => f.record.call === call).at(-1);

  // The bundle public/ makes now.
  let built: Bundle | null = null;
  let bundleFinding: Finding | null = null;
  if (page && (sealed || placeholder)) {
    try {
      built = existsSync(join(dir, "public")) ? makeBundle(join(dir, "public")) : null;
    } catch (e) {
      bundleFinding = { ok: false, what: "bundle", detail: `public/ does not make a bundle (${(e as Error).message})`, next: "fix public/ (names, size), then grain publish" };
    }
    if (bundleFinding === null) {
      if (!sealed) {
        bundleFinding = { ok: true, what: "bundle", detail: "public/ is not sealed yet: grain publish seals it and puts it into the network" };
      } else if (built !== null && built.hash !== sealed.bundle) {
        // A change not published yet is the next thing to do, never "nothing left"; in grain lint's words once the
        // registry holds a version.
        bundleFinding = {
          ok: false, what: "bundle",
          detail: grain ? publicChanged(grain.version, nextVersion(grain.version, version)) : "public/ changed since grain.json's bundle: grain publish seals it again",
          next: `grain publish${flags}`,
        };
      } else {
        bundleFinding = { ok: true, what: "bundle", detail: "grain.json names the bundle public/ makes" };
      }
    }
  }

  // Where the publish stands: published (the registry names this bundle and the network holds it), held pending (waiting
  // for the owner, or not shown yet), its day over, on its way with a transaction, or not uploaded.
  let publish: PublishStatus | null = null;
  let uploadFinding: Finding | null = null;
  if (page && (sealed || placeholder)) {
    const held = grain?.manifest && "sealed" in grain.manifest.manifest.entry ? grain.manifest.manifest.entry.sealed.bundle : null;
    const same = ours && sealed && ours.bundle === sealed.bundle && ours.version === version ? ours : null;
    const until = same?.pending_until ? Date.parse(same.pending_until) : null;
    if (sealed && grain && grain.version === version && held === sealed.bundle) {
      const answer = await blobHeld(node, "grain_bundle", sealed.bundle).catch(() => "absent" as const);
      // Any run here that saw the network take these bytes counts, whatever version named them.
      const seen = ours && ours.bundle === sealed.bundle ? ours.uploaded_at : null;
      if (inNetwork(answer, seen)) {
        publish = "published";
        uploadFinding = {
          ok: true, what: "upload",
          detail: answer === "held" ? "published: the network holds its bundle" : `published: uploaded from here at ${seen}; the relay asked is still fetching a copy of its own`,
        };
      } else {
        publish = "not_uploaded";
        uploadFinding = {
          ok: false, what: "upload",
          detail: answer === "fetching"
            ? "the registry names the bundle, but nobody may hold it yet: the relay asked knows its hash from the manifest and is still looking for the bytes (fetching), and no upload from here is recorded"
            : "the registry names the bundle, but the relay asked neither holds it nor knows where it is",
          next: `grain publish${flags} (it uploads the bundle, then the icon)`,
        };
      }
    } else if (same?.uploaded_at && until !== null && until > now) {
      publish = same.link_shown_at ? "waiting_for_owner" : "pending";
      uploadFinding = {
        ok: false, what: "upload",
        detail: `the network holds the bundle pending until ${same.pending_until}${same.link_shown_at ? ": waiting for the owner to sign the publishing link" : ""}`,
        next: same.link_shown_at ? `the owner scans the QR code in Saltix (grain publish${flags} shows it again, and finishes once they did)` : `grain publish${flags}`,
      };
    } else if (same?.uploaded_at && until !== null) {
      publish = "pending_expired";
      uploadFinding = { ok: false, what: "upload", detail: `the bundle's day in the network ended at ${same.pending_until} before the owner signed`, next: `grain publish${flags} (it puts it up again)` };
    } else if (same?.link_shown_at) {
      publish = "waiting_for_owner";
      uploadFinding = { ok: false, what: "upload", detail: "waiting for the owner to sign the publishing link; the bundle goes up once the registry names it", next: `the owner scans the QR code in Saltix, while grain publish${flags} runs` };
    } else if (publishing && publishing.stage !== "gone" && publishing.record.version === version) {
      publish = "not_uploaded";
      uploadFinding = {
        ok: false, waiting: true, what: "upload",
        detail: "the bundle goes up once the registry names it, after the transaction lands",
        next: `grain publish${flags} once grain doctor says it landed (or now: it waits for it)`,
      };
    } else {
      publish = "not_uploaded";
      uploadFinding = { ok: false, what: "upload", detail: "the bundle is not in the network yet", next: `grain publish${flags}` };
    }
  }

  // The icon: the file grain.json names, to the standard, and in the network once published.
  let iconFinding: Finding | null = null;
  /** The registry names the icon and the network does not hold it: an upload left for grain publish. */
  let iconLeft = false;
  if (manifest && !chatOnly) {
    const icon = manifest.icon ?? NO_ICON;
    const file = ICON_FILES.find((f) => existsSync(join(dir, f)));
    if (icon === NO_ICON) {
      iconFinding = { ok: true, what: "icon", detail: "none: wallets draw the app's monogram (grain icon <picture> --out icon.png makes one)" };
    } else if (!file || iconHash(new Uint8Array(readFileSync(join(dir, file)))) !== icon) {
      iconFinding = { ok: false, what: "icon", detail: `no ${ICON_FILES.join(" or ")} here is the icon grain.json names`, next: "grain icon <picture> --out icon.png (it names the new one)" };
    } else {
      const lint = checkIcon(new Uint8Array(readFileSync(join(dir, file))), icon);
      const named = grain && grain.manifest && grain.manifest.manifest.icon === icon;
      const answer = named ? await blobHeld(node, "grain_icon", icon).catch(() => "absent" as const) : null;
      const seen = ours?.icon === icon ? ours.icon_uploaded_at : null;
      if (lint.errors.length > 0) {
        iconFinding = { ok: false, what: "icon", detail: lint.errors[0]!, next: `grain icon ${file} --out ${file}` };
      } else if (answer !== null && !inNetwork(answer, seen)) {
        iconLeft = true;
        iconFinding = {
          ok: false, what: "icon",
          detail: answer === "fetching"
            ? "the registry names it, but nobody may hold it yet (the relay asked is still looking for it, and no upload from here is recorded): wallets draw the monogram meanwhile"
            : "the registry names it, but the network does not hold it: wallets draw the monogram",
          next: `grain publish${flags} (it uploads the icon)`,
        };
      } else {
        iconFinding = {
          ok: true, what: "icon",
          detail: `${file}${lint.warnings.length > 0 ? `; ${lint.warnings.length} warning(s): grain icon ${file} says them` : ""}` +
            `${answer === "held" ? "; in the network" : answer === "fetching" ? `; uploaded from here at ${seen}` : ""}`,
        };
      }
    }
  }

  // The registry: a registration or an update on its way (or gone), the slug still free, or the version it holds, said
  // to have landed once it has, and whether grain.json still says what it holds.
  if (publishing && grain !== undefined) {
    findings.push(flightFinding(publishing, "registry", slug, flags));
  } else if (page && manifest?.slug && grain === null) {
    // A page whose slug is free: what its first publish takes, before anything else of the publish.
    try {
      findings.push(await firstPublish(dir, node, manifest.slug, flags, await asSent(node, manifest, built)));
    } catch {
      // The network did not answer: the key's finding says so.
    }
  } else if (page && grain && (sealed || placeholder)) {
    const how = published ? `${published.record.call === "register" ? "registered" : "in the registry"} (the transaction sent at ${published.record.at} landed)` : "in the registry";
    if (grain.manifest && grain.version >= version && !sameAsRegistry(grain.manifest.manifest, manifest)) {
      findings.push({
        ok: false, what: "registry",
        detail: `v${grain.version} ${how}, but grain.json says something else (its name, icon, permissions or page): grain publish makes v${grain.version + 1}`,
        next: `grain publish${flags}`,
      });
    } else {
      const done = publish === "published" && iconFinding?.ok !== false;
      const left = grain.version === version && (publish === "not_uploaded" || iconLeft);
      findings.push({ ok: true, what: "registry", detail: `v${grain.version} ${how}${done ? "; published" : left ? `; grain publish${flags} finishes the upload` : ""}` });
    }
  }
  if (bundleFinding) findings.push(bundleFinding);
  if (uploadFinding) findings.push(uploadFinding);

  if (grain && manifest?.version !== undefined && !chatOnly && publish === null) {
    const held = grain.version;
    const registryChat = grain.manifest ? "chat" in grain.manifest.manifest.entry : false;
    if (registryChat || held < manifest.version) {
      findings.push({
        ok: false, what: "published", detail: `the registry holds version ${held}${registryChat ? " (a chat-only app)" : ""}, grain.json is ${manifest.version}`,
        // grain publish raises the version itself when the registry holds this one or above.
        next: `grain publish${flags}`,
      });
    } else findings.push({ ok: true, what: "published", detail: `the registry holds version ${held}${published ? ` (the transaction sent at ${published.record.at} landed)` : ""}` });
  }
  if (iconFinding) findings.push(iconFinding);

  // Who may open it: public or private (the words grain publish ends with), a key file's registration still to be made
  // private, and an access call of a key file here on its way.
  if (grain && grain.retired === null && grain.public !== undefined) {
    findings.push(accessFinding(grain, ours, latest("access"), slug, dir, flags));
  }
  if (grain && state.status !== "unknown") {
    findings.push(profileFinding(grain, latest("profile"), slug, flags, dir));
  } else if (manifest && grain === null) {
    // Before the app is registered the registry has no profile to hold: connect.json is checked here instead, and set
    // once it is (grain profile).
    findings.push(localProfile(dir, manifest));
  }
  const outcome = outcomeOf(findings);
  // Something to do comes first, even while a transaction is on its way: it can be done meanwhile.
  const first = findings.find((f) => !f.ok && !f.waiting) ?? findings.find((f) => !f.ok);
  const done = kind === "page"
    ? publish === "published"
      ? "nothing: the page is published and the project is in order (a change to public/ or grain.json: grain publish makes the next version)"
      : "nothing: the project is in order"
    : "nothing: the server is paired and the project is in order (npm start runs it)";
  return { state, findings, publish, next: first?.next ?? done, outcome, relays: relays?.report ?? null };
}
