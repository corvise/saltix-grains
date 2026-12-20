// A grain's chat server (Saltix 22-grain-chats §8, 24-app-studio): it talks with users through the relays under the
// server key, takes their requests as the spec says (§3) — a private grain's from its owner and members only —, routes
// each to a handler by command, and answers with cards it signs (§4). Requests are answered once each; the app writes
// unasked within the daily budget; a newer spec reaches users; the numbers it reports are signed hourly. The grain's
// team (24-app-studio §4) is known from the registry and reached in its console, where errors are reported; its wallets
// introduce themselves with a hello (22-grain-chats §3a), which the server welcomes, so nobody has to write first.
//
// Its key speaks for the grain in either of two ways: registered (the grain's registry record names it; a developer
// key carries it, and is the server's whole configuration), or certified by the owner key for at most 31 days.
import { existsSync, unwatchFile, watchFile } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { join } from "node:path";
import { ed25519 } from "@noble/curves/ed25519";
import { sha256 } from "@noble/hashes/sha256";
import { ID_BYTES, accountId, decodeAddress, encodeAddress } from "./address.js";
import { AppKey, AppKeyError } from "./app-key.js";
import { fromHex, toBase64, toHex } from "./bytes.js";
import {
  ASK_EVERY_MS, CHAT_CERT_LIFE_MS, CHAT_FRAME_MAGIC, CHAT_UNASKED_PER_DAY, CHAT_UNASKED_TEAM_PER_DAY, MAX_FRAME_BYTES, WELCOME_EVERY_MS,
  type ChainParams, type ChatDocument, type ChatMessage, type ChatRequest, type GrainChatSpec, type SignedChatHello,
  type SignedChatRequest, type SignedChatSpecAsk, type SignedGrainChatSpec, chatCertHolds, chatDocumentOf, chatHelloProblem,
  chatMessageBoundsProblem, chatRequestProblem, chatSpecAskProblem, chatSpecProblem, commandOf, decodeChatFrame, decodeSignedChatSpec, encodeChatFrame, encodeChatSpec, newChatId,
  pairOffersSlug, signChatMessage, signChatSpecAsServer, signChatWelcome, signedChatSpecProblem,
} from "./chat.js";
import { type Args, Card, argOf } from "./chat-card.js";
import { lintCard } from "./card-lint.js";
import { type ChatStore, type ChatUsage, type ServedSpec, UsageWindow, memoryChatStore } from "./chat-store.js";
import type { FileRef } from "./file.js";
import type { InvoiceKeyCert } from "./invoice.js";
import type { DeviceKey } from "./keys.js";
import type { Manifest } from "./manifest.js";
import { putBundle } from "./blobs.js";
import { signBundleUpload } from "./bundle-upload.js";
import { namedHash } from "./named.js";
import {
  type GrainAccess, type MemberProblem, type SignedMemberProof, TEAM_ROLES, mayUse, memberProofTimely, onTeam, rolesOf,
} from "./member.js";
import { ChatMemberUnchecked, type JudgedMember, type SignInMember, type TeamMember, accessOf, judgeMember, teamOf } from "./members.js";
import { GivenRelayRefused, REFRESH_MS, type RelayCache, RelayFinder, checkGivenRelay, fileRelayCache, projectRelayCache } from "./discovery.js";
import { Refused } from "@salarium/client";
import { CHAIN, CHAIN_STATE_FILE, ChainRelayRefused, type Reached, chainWords, keepingChain, keptChain, reachChain } from "./chain.js";
import {
  APP_HOLDS_FILE, type AppHoldsStore, type AppView, ChainView, NamedView, type ProofAsked, RelayGateways, type WalletInterface, fileAppHolds, nodeInterface,
  reachedNetwork,
} from "./network.js";
import { type GrainNotification, signNotification } from "./notification.js";
import { namedApp } from "./documents.js";
import {
  PairingError, judgeSlug, keyFingerprint, offerCodeText, offerProblem, offerText, offerWordHolds, pairTextOf, parseOfferText,
} from "./pairing.js";
import { readPublishText, publishTextOf } from "./publish.js";
import { PROPOSAL_RETRY_MS, type Proposal, proposalHash, proposalStands, readProposal, writeProposal } from "./proposals.js";
import { publishText } from "./publish-link.js";
import { ROLES, type RegisteredGrain, sameContent } from "./registry.js";
import { RelayClient, type RelayEndpoint, type RelayFrame } from "./relay.js";
import { type ErrorFacts, REPORT_FOLD_MS, type ReportContext, errorFacts, errorFingerprint, reportCard, scrubSecrets } from "./report.js";
import { STATS_EVERY_MS, type SignedGrainStats, signGrainStats } from "./stats.js";
import { uploadFile } from "./upload.js";
import { type Asset, type Invoice, signInvoice, unitsOf } from "./invoice.js";
import { type Payment, findPayment, paysAsset } from "./node.js";

/** Where a grain serves its chat spec, the server key's certificate and the numbers it reports (§2). */
export const CHAT_DOCUMENT_PATH = "/.well-known/salarium-grain-chat";

export type ChatLog = (level: "info" | "warn" | "error", event: string, meta?: Record<string, unknown>) => void;

/** How often the server asks the registry whether it still names its key, by default: 5 minutes. */
export const REGISTRY_CHECK_MS = 5 * 60_000;
/**
 * How many hellos a minute the server checks against the registry and the node, by default (22-grain-chats §3a): those
 * that pass every check needing neither, so a flood of hellos never makes the server hammer its node. A team is a few
 * dozen accounts whose wallets say hello once per launch at most, and only until welcomed; past the cap a hello is
 * dropped and its wallet tries again within `HELLO_RETRY_MS`.
 */
export const HELLO_CHECKS_PER_MINUTE = 30;
const MINUTE_MS = 60_000;
/** Keys welcomed within the hour that the server remembers at most: they are its team's devices. */
const MAX_WELCOMED = 4_096;
const SWEEP_MS = 10 * 60_000;
const UNASKED = { answers: null, expiresAt: null, replaces: null } as const;
const DAY_MS = 86_400_000;
const SEND_TRIES = 3;

export interface ChatServerOptions {
  /**
   * The server's key as `grain pair` wrote it to `app.key` once the registry named it (`appKeyFromEnvironment`;
   * 24-app-studio §3a) — or a developer key made in Saltix before pairing (§3, retired), in the same form
   * (`salarium-app:1:…`): its whole configuration. The server reads the app, the network and the server key from it.
   * **A key of this release's network needs nothing else**: the server reaches the Salarium chain by itself, through
   * the release's entry points or the `relays` given, reads the app's record of the chain's own client and serves the
   * app there, as with `reached`. For a registry of your own (`node`, `wallet`, `endpoints`) it checks that the
   * registry names the key. Keep it out of code and logs: an owner-only file, or an environment variable.
   */
  appKey?: string | AppKey;
  /** The chat spec: signed by the owner key (`grain chat-spec`; the object, or the hex of its Borsh), or unsigned, which
   *  a registered server key signs at start while every command is free. Its slug is the grain's. On the Salarium chain
   *  it may be left out: the team's console needs none (22-grain-chats §11), and a server with none
   *  serves the console alone — hellos, what the app tells its team, a version proposed. */
  spec?: SignedGrainChatSpec | GrainChatSpec | string;
  /**
   * The Salarium chain, reached already (`reachChain`), for a program that asks it more than its chat does: without it
   * a key of the release's network reaches the chain by itself. The app is a name of it. The server reads the app's record — its
   * owner, its server keys, its team — of the chain's own client (`NamedView`), connects to the relays the chain was
   * reached through and asks to serve the app there (Saltix 09-relay §13.4, *An app's chat*), which is what lets a
   * server key write with no messenger activation of its own. With it: the server key (`appKey`, or `slug` and
   * `secret`), and nothing of a registry's — no `node`, `wallet`, `endpoints`, `relays` or `cert`.
   */
  reached?: Reached;
  /** With `reached`: where what the server's reads of its app left it is kept between runs (`fileAppHolds`), so that a
   *  keeper that fell behind hands a server that started again no older document than it held. Memory by default. */
  holds?: AppHoldsStore;
  /**
   * The directory where a server that reaches the chain by itself keeps what it goes on from at its next start: the
   * chain's public facts (`chain.json`) and the app's record as it read it (`holds.json`, unless `holds` says where),
   * nothing of a key or a user. By default `.grain/` when the working directory holds one (the app's project: its
   * commands keep the same there), else nothing is kept; null keeps nothing. A supervised program gives its own
   * (`STATE_DIRECTORY`).
   */
  state?: string | null;
  /** How the server reaches the chain by itself (tests play one). */
  reach?: typeof reachChain;
  /** Without a developer key: the grain's slug. */
  slug?: string;
  /** Without a developer key: the server key's Ed25519 secret. It signs every message and never leaves the process. */
  secret?: Uint8Array;
  /** The owner key's certificate for the server key (`grain cert`): at most 31 days long for chat. Without one, the key
   *  must be one the grain's registry record names. */
  cert?: InvoiceKeyCert;
  /** The network: its genesis hash (hex) and kind. Read from the node when there is one (and checked against this). */
  chain?: ChainParams;
  /** The manifest's `owner_key`: the spec's signature and a certificate are checked with it as a wallet checks them.
   *  Read from the registry when there is one. */
  ownerKey?: DeviceKey;
  /** Your node's wallet interface (plain HTTP): the registry comes from it, and the relays its `relay_tickets` names. */
  node?: string;
  /** The relays' endpoints to use, yours alone: with a developer key, instead of the relays it finds by itself. */
  endpoints?: RelayEndpoint[];
  /**
   * On the Salarium chain: the relays to reach it through in place of the release's entry points, each
   * `wss://host:port/#<the SHA-256 of its certificate>`; one that is no such endpoint refuses the start
   * (`chat_relay_refused`, 78). For a registry's network: relay tickets (`SALARIUM-RELAY:…`) or endpoints to try first, before the cache and the
   * release's entry points, when the server finds its relays by itself (41-transport §18.5): a ticket from a
   * computer whose SDK reaches the network (`TICKET_ADVICE`), where the entry points are blocked. One that cannot be a relay refuses the start
   * (`chat_relay_refused`, 78); a ticket past its life is left out with a warning, and the rest still serve.
   */
  relays?: string[];
  /** Where the relays that answered are kept between runs — a file's path, or a cache of your own: by default
   *  `.grain/relays.json` when the working directory holds `.grain/` (the app's project), else memory; null keeps none. */
  relayCache?: RelayCache | string | null;
  /** Or a connection made with `ackKept: "by_handler"` under the same key (`ChatServer` takes its frames). */
  relay?: RelayClient;
  /** Or the node's wallet interface however it is reached (tests, a gateway of your own). */
  wallet?: WalletInterface;
  /** What survives a restart: the requests answered, the unasked budget, the spec versions sent, the numbers reported,
   *  the team's addresses, and the spec served (a spec changed under its version is refused at start). In memory by
   *  default. */
  store?: ChatStore;
  /** Events worth logging: names and numbers, never keys, secrets or what users wrote. */
  log?: ChatLog;
  /** The clock, Unix ms (tests). */
  now?: () => number;
  /** How often to ask the registry whether it still names the server key (default 5 minutes). */
  checkEveryMs?: number;
  /** Called once if the server stops because the registry no longer names its key. */
  onStop?: (reason: ChatStopReason) => void;
  /**
   * Called when the server learns where a team member's chat is — an address it did not keep: the member's first, a new
   * key's, or one its store lost —, from the member's hello or a request or a sign-in with its proof. What waited for
   * the team can go now (an update the owner's console did not get, a report). The member as `team()` names it, once
   * for two copies of one hello at once; a callback that throws costs only a line in the log.
   */
  onTeamReachable?: (member: TeamMember) => void;
  /** Your app's version (`1.4.2`, a commit): the error reports the team gets name it. */
  version?: string;
  /**
   * Report every error a handler throws, other than a `ChatRefusal`, to the grain's team (`report`): on by default. The
   * user still gets a `failed` status; the owner and developers get a card for an AI agent in the app's console. It
   * needs the registry (a developer key, or `node`).
   */
  reportErrors?: boolean;
  /** What error reports and logs must never carry besides developer keys and long hex: your own tokens, as text (8
   *  characters or more) or patterns. */
  redact?: ReadonlyArray<string | RegExp>;
  /** How many hellos a minute are checked against the registry and the node (default `HELLO_CHECKS_PER_MINUTE`). */
  helloChecksPerMinute?: number;
  /**
   * The project's proposal file (`PROPOSAL_FILE`, `.grain/proposal.json` under the project: what `grain publish` leaves
   * for this server). Given, the server proposes what it finds there to the team in the app's console when it starts
   * and whenever the file changes — a `Publish` card the owner approves in Saltix under **Awaiting you**, no QR code —,
   * raises the proposal's version to the registry's + 1 where the registry moved on, tries again every minute while the
   * owner's console has not got it, and writes back what became of it. Of a registry's flow alone (`node`, or a key of
   * its network): on the Salarium chain `grain publish` proposes each version itself, and this is left unread.
   */
  proposals?: string;
}

/** Why a server with a registered key stopped: the registry dropped the key from the grain's record (`revoked`: no key
 *  left; `replaced`: other keys), retired the grain, or has no such grain. */
export type ChatStopReason = "revoked" | "replaced" | "retired" | "unregistered";

/** What speaks of a registry, or of a network of one's own, among the options, by the name of the first given: none of
 *  it goes with the Salarium chain, where the app's record is its name's and the relays are the chain's own. */
function registryOption(o: ChatServerOptions): string | null {
  const { cert, wallet, endpoints, chain, ownerKey } = o;
  // An environment's variable set to nothing (`NODE_RPC=`) names no node.
  return Object.entries({ cert, node: o.node || undefined, wallet, endpoints, chain, ownerKey }).find(([, given]) => given !== undefined)?.[0] ?? null;
}

/** Whether the app's record `grain` names `key` (hex) as a live app's server key: null, or why not. The one rule of
 *  it, whoever holds the record: a registry, or the Salarium chain's documents as a reader has them. */
export function registeredKeyStatus(grain: Pick<RegisteredGrain, "retired" | "servers"> | null, key: string): ChatStopReason | null {
  if (grain === null) return "unregistered";
  if (grain.retired !== null) return "retired";
  const servers = grain.servers ?? [];
  if (servers.includes(key)) return null;
  return servers.length === 0 ? "revoked" : "replaced";
}

/** The same on the Salarium chain, where an app's server keys are its document of them and a key is paired. */
const STOPPED_NAMED: Record<ChatStopReason, string> = {
  revoked: "the app's documents name no server key (none was paired, or its owner removed them)",
  replaced: "the app's owner named other server keys in this one's place",
  retired: "the app is retired",
  unregistered: "the name carries no app the network keeps",
};
const REMEDY_NAMED: Record<ChatStopReason, (slug: string) => string> = {
  revoked: (slug) => `Pair this computer with the app: run grain pair in its project and scan the QR code with @${slug}'s owner's Saltix.`,
  replaced: (slug) => `Pair this computer again (grain pair --new, then the QR code in @${slug}'s owner's Saltix), or run the server that holds a key the app names.`,
  retired: () => "A retired name carries no app: make the app anew in Saltix (My apps → New app) and pair this computer with it.",
  unregistered: (slug) => `Make the app in Saltix (My apps → New app) or publish it from its project (grain publish), then pair this computer ` +
    `with @${slug} (grain pair).`,
};

const STOPPED: Record<ChatStopReason, string> = {
  revoked: "the registry names no server key for the grain (none was configured, or the owner revoked them)",
  replaced: "the owner replaced this server key",
  retired: "the grain is retired",
  unregistered: "the registry has no such grain",
};

/** What the developer does about each reason: a new key for a live grain, a new grain for a retired one, and for one
 *  the registry does not hold, waiting for its registration or making it. */
const REMEDY: Record<ChatStopReason, (slug: string) => string> = {
  revoked: (slug) => `Pair a new key: run grain pair --new where this server runs and scan its QR code with ${slug}'s owner's ` +
    `Saltix (or, where no command runs, make a developer key in Saltix: My apps → ${slug} → Servers).`,
  replaced: (slug) => `Pair a new key: run grain pair --new where this server runs and scan its QR code with ${slug}'s owner's ` +
    `Saltix; or run the server that holds the key the owner put in its place.`,
  retired: () => "A retired slug is never used again: run grain pair --new and make a new app from its QR code in Saltix " +
    "(or Apps → My apps → New app).",
  unregistered: (slug) => `If ${slug} was just made, wait until its registration is in a block (Saltix shows the app live in My apps) ` +
    `and start again; otherwise run grain pair --new and make the app from its QR code in Saltix, or register it (grain publish).`,
};

/** The exit code of a server whose setup cannot work as it stands (EX_CONFIG): restarting it would not help, so a
 *  supervisor should not (systemd: `RestartPreventExitStatus=78`). */
export const EXIT_CONFIG = 78;

/** Why a server's setup cannot work as it stands: it has no key, or only one `grain pair` has not paired yet
 *  (`chat_unpaired`), its key file is readable by others (`chat_key_exposed`), the key is another network's
 *  (`chat_wrong_network`: the network was reset, or another answers), the registry does not name it
 *  (`chat_key_not_registered`), the spec changed under the version served or went below it, a developer key's spec is of
 *  the starting spec's version (`chat_spec_version_starter`), no relay is known for the key's network
 *  (`chat_no_relays`), or a relay given (`relays`, `SALTIX_RELAYS`) cannot be one (`chat_relay_refused`). */
export type ChatSetupCode =
  | "chat_unpaired" | "chat_key_exposed" | "chat_wrong_network" | "chat_key_not_registered" | "chat_spec_changed_under_version"
  | "chat_spec_version_lowered" | "chat_spec_version_starter" | "chat_no_relays" | "chat_relay_refused";

/** The version of the spec Saltix signs when it makes an app (24-app-studio §5): a developer key's server serves a
 *  higher one, since a wallet replaces the spec it holds only with a higher version (22-grain-chats §2). */
export const STARTER_SPEC_VERSION = 1;

/**
 * A setup the server refuses to run as it stands (the configuration refusals of `ChatServer.start`): restarting it
 * does not help, its message says what does. Exit with `exitCode` (`EXIT_CONFIG`, 78), which a supervisor should not
 * restart on. `ChatKeyNotRegistered` and `ChatSpecVersionError` are kinds of it.
 */
export class ChatSetupError extends Error {
  readonly exitCode = EXIT_CONFIG;
  constructor(readonly code: ChatSetupCode, message: string) {
    super(message);
    this.name = "ChatSetupError";
  }
}

/** The server key is not one the registry names for the grain (at start), or stopped being one; `named`: on the
 *  Salarium chain, where the app's own documents name its server keys. */
export class ChatKeyNotRegistered extends ChatSetupError {
  constructor(public readonly reason: ChatStopReason, slug: string, named = false) {
    super("chat_key_not_registered", named
      ? `the app @${slug} does not name this server key: ${STOPPED_NAMED[reason]}. ${REMEDY_NAMED[reason](slug)}`
      : `the registry does not name this server key for ${slug}: ${STOPPED[reason]}. ${REMEDY[reason](slug)}`);
    this.name = "ChatKeyNotRegistered";
  }
}

/** How long `ChatServer.invoice` keeps an invoice payable unless told: 30 minutes. */
export const INVOICE_LIFE_MS = 30 * 60_000;

/** What `ChatServer.invoice` asks for. */
export interface InvoiceRequest {
  /** Base units (a bigint), or a decimal string in whole units: `"2.5"` SALT. */
  amount: bigint | string;
  /** SALT by default. */
  asset?: Asset;
  /** What the payment sheet shows, and the transfer's public memo after the reference: at most 200 bytes. */
  memo?: string;
  /** 16 bytes in hex that you find the payment by; random by default. */
  reference?: string;
  /** How long the invoice can be paid (default `INVOICE_LIFE_MS`). */
  expiresInMs?: number;
  /** Who is paid, an account id in hex: the grain's owner by default, and the only payee of a registered key's invoice. */
  to?: string;
}

/** An invoice `ChatServer.invoice` signed: `hex` goes in a card (`card().invoice(hex)`), `payee` is the address paid. */
export interface SignedAppInvoice {
  invoice: Invoice;
  hex: string;
  payee: string;
}

/**
 * The spec is not one a wallet would take over what this server already served (22-grain-chats §2): `changed`, a spec
 * changed under the version it served, which reaches no wallet that holds that version; `lowered`, a version below the
 * one it served, which wallets that hold the higher one refuse. Raise `version` above `served`.
 */
export class ChatSpecVersionError extends ChatSetupError {
  declare readonly code: "chat_spec_changed_under_version" | "chat_spec_version_lowered";
  constructor(readonly version: number, readonly served: number) {
    super(version === served ? "chat_spec_changed_under_version" : "chat_spec_version_lowered", version === served
      ? `chat.json changed but keeps version ${version}: raise "version" above ${served}. A wallet replaces the spec it ` +
        `holds only with a higher version, so this one would reach nobody who has version ${served}, and nothing would say so`
      : `chat.json is version ${version}, below version ${served} this server already served: raise "version" above ` +
        `${served}. A wallet that holds version ${served} refuses a lower one`);
    this.name = "ChatSpecVersionError";
  }
}

/** The hash that tells two specs of one version apart: SHA-256 of the spec's Borsh, hex. */
export const chatSpecHash = (spec: GrainChatSpec): string => toHex(sha256(encodeChatSpec(spec)));

/** The spec of a server that serves the team's console alone (22-grain-chats §11): no command, nothing kept, no
 *  model — a user's request finds no command to answer. */
export function consoleSpec(slug: string): GrainChatSpec {
  return { slug, version: 1, intro: { en: "This app answers no requests here yet." }, commands: [], revoked: [], keeps: 0, ai: false };
}

/** Why a wallet would not take `spec` over `served` (the highest spec served before), or null: the same spec, a higher
 *  version, or nothing served yet. */
export function servedSpecProblem(spec: GrainChatSpec, served: ServedSpec | null): ChatSpecVersionError | null {
  if (served === null || spec.version > served.version) return null;
  if (spec.version === served.version && chatSpecHash(spec) === served.hash) return null;
  return new ChatSpecVersionError(spec.version, served.version);
}

/** Whether `error`, thrown by `ChatServer.start` or `AppKey.parse`, means the setup cannot work as it stands: not a
 *  developer key (`AppKeyError`), or any `ChatSetupError` — another network's key, one the registry does not name, a spec
 *  changed under a version served. Exit with `EXIT_CONFIG` then; anything else (a network down) may pass on a restart. */
export function setupCannotWork(error: unknown): boolean {
  return error instanceof AppKeyError || error instanceof ChatSetupError;
}

/** A message the server sent: what `replace` updates. */
export interface ChatSent {
  /** The user's address in the grain. */
  user: string;
  id: string;
  /** The request it answers, or null for an unasked one. */
  answers: string | null;
  /** When that request expires: until then an update answers it too, after that it is unasked. */
  expiresAt: number | null;
}

/** Thrown by a handler: the user gets a `refused` status with this text (at most 200 characters). */
export class ChatRefusal extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ChatRefusal";
  }
}

/** `notify`, `notification` or a late `replace` past `CHAT_UNASKED_PER_DAY` unasked messages to one user in 24 hours
 *  (`CHAT_UNASKED_TEAM_PER_DAY` to a member of the grain's team). */
export class ChatBudgetSpent extends Error {
  constructor(readonly limit: number = CHAT_UNASKED_PER_DAY) {
    super(`the unasked budget for this user is spent: at most ${limit} a day, notifications included`);
    this.name = "ChatBudgetSpent";
  }
}

/** A role on the grain's team (24-app-studio §2a, §4): its owner, or a member who develops or views it. */
export type TeamRole = "owner" | "developer" | "viewer";

/** Whom `notifyTeam` and `report` write to unless told: the owner and the developers. */
export const DEFAULT_TEAM_ROLES: readonly TeamRole[] = ["owner", "developer"];

/** What `notifyTeam` did: messages sent, members it cannot reach yet (their wallet has not said hello nor written to the
 *  app), members whose day's budget is spent, and sends that failed. */
export interface TeamDelivery {
  sent: number;
  unreachable: number;
  spent: number;
  failed: number;
}

/** What `report` did: folded into an earlier report of the same error (sent nothing), or sent as `notifyTeam` says. */
export interface ReportOutcome extends TeamDelivery {
  folded: boolean;
}

/** What `offerServerKey` did: as `notifyTeam` says, whether the owner's console got the card — the only one who can
 *  confirm it —, the cards sent (what a newer offer of the key takes the place of, `replaces`), and what the owner
 *  is shown of the offer: its code, its key's fingerprint, when it runs out (Unix ms). */
export interface KeyOffered extends TeamDelivery {
  owner: boolean;
  cards: ChatSent[];
  code: string;
  fingerprint: string;
  expiresAt: number;
}

/** What `proposeUpdate` did: as `notifyTeam` says, the version proposed, and whether the owner's console got it — the
 *  only one who can approve it. */
export interface UpdateProposal extends TeamDelivery {
  version: number;
  owner: boolean;
  /** The bundle put into the network first (`bundle`), and whether it is held pending on the server key's word. */
  bundle?: { hash: string; pending: boolean };
  /** On the Salarium chain: the cards sent, a member's each — what a newer proposal of the version, or the word that
   *  it is published, takes the place of (`replaces`, `settleUpdate`). */
  cards?: ChatSent[];
}

/** Whether `m` plays one of `roles`. The owner plays "owner" only, whatever bits its roles have. */
function plays(m: TeamMember, roles: readonly TeamRole[]): boolean {
  if (m.owner) return roles.includes("owner");
  return (roles.includes("developer") && (m.roles & ROLES.developer) !== 0) || (roles.includes("viewer") && (m.roles & ROLES.viewer) !== 0);
}


/** An error being folded: the facts of the last report, when it went, and how many came since. */
interface Folding {
  facts: ErrorFacts;
  sentAt: number;
  folded: number;
  context: ReportContext | undefined;
  roles: readonly TeamRole[] | undefined;
}

/** Distinct errors a server folds at once; past it, the oldest is forgotten. */
const MAX_FOLDING = 256;
const NO_DELIVERY: TeamDelivery = { sent: 0, unreachable: 0, spent: 0, failed: 0 };

/** What a handler answers with: a card, or nothing when it answered itself (`ask.answer`). */
export type ChatHandler<A extends Args = Args> = (ask: ChatAsk<A>) => Card | void | Promise<Card | void>;

/** A private grain's member who asked: the account its proof names, and its roles (24-app-studio §2a). */
export interface ChatMember {
  /** The account id, hex. */
  account: string;
  /** A bit set of `ROLES` (the owner has every role). */
  roles: number;
}

/** A request the server took: who asked, what, and how to answer. */
export class ChatAsk<A extends Args = Args> {
  /** The user's address in the grain (kind 0 of their grain key). */
  readonly user: string;
  /** The user's grain key, hex: the same as `grain.login` gives the page. */
  readonly key: string;
  readonly request: ChatRequest;
  /** The command, or "" for text alone. */
  readonly command: string;
  /** The arguments, checked against the spec: see `ArgValue` for their types. */
  readonly args: A;
  readonly text: string;
  /**
   * The language the user's Saltix shows ("en", "ru", "pt-br": 2–8 of `[a-z-]`), or "" when the app does not say.
   * Answer in it when you can, and in English otherwise; it says nothing else about the user.
   */
  readonly lang: string;
  /** The message whose action this request runs, or null. */
  readonly via: string | null;
  /**
   * Who asked, when the request carried a member proof that checks: in a private grain, a member's account and roles;
   * in a public one, only a member of the grain's team, whose wallet proves itself to its own app (24-app-studio §4).
   * Null for everyone else: a public grain never knows its users.
   */
  readonly member: ChatMember | null;
  /** Whether the request came from the grain's team (its owner, a developer or a viewer): gate admin commands on it. */
  readonly fromTeam: boolean;
  private progress: ChatSent | null = null;
  /** Whether the request was answered. */
  answered = false;

  constructor(private readonly server: ChatServer, user: string, signed: SignedChatRequest, member: ChatMember | null = null) {
    this.user = user;
    this.key = signed.key;
    this.request = signed.request;
    this.command = signed.request.command;
    this.text = signed.request.text;
    this.lang = signed.request.lang;
    this.via = signed.request.via;
    this.member = member;
    this.fromTeam = member !== null && (member.roles & TEAM_ROLES) !== 0;
    this.args = Object.fromEntries(signed.request.args.map(([name, value]) => [name, argOf(value)])) as A;
  }

  /** A `working` status at once; the answer replaces it in place. */
  async working(text = ""): Promise<ChatSent> {
    this.progress = await this.server.send(this.user, new Card().status("working", text), this.answering(this.progress));
    return this.progress;
  }

  /** The answer: it replaces the `working` status, if one went out. Once. */
  async answer(card: Card): Promise<ChatSent> {
    if (this.answered) throw new Error("a request is answered once");
    this.answered = true;
    return this.server.send(this.user, card, this.answering(this.progress));
  }

  /**
   * The answer, in place of the card whose button or poll the user tapped (`via`): a poll with its new votes and the
   * user's `chosen`, a card whose buttons changed. Without `via` (a command from the chat's list), a new card. Once.
   */
  async update(card: Card): Promise<ChatSent> {
    if (this.answered) throw new Error("a request is answered once");
    if (this.via === null) return this.answer(card);
    this.answered = true;
    return this.server.send(this.user, card, { answers: this.request.id, expiresAt: this.request.expires_at, replaces: this.via });
  }

  /** A `refused` status with `text`, as the answer. */
  refuse(text: string): Promise<ChatSent> {
    return this.answer(new Card().status("refused", text));
  }

  /** A `failed` status with `text`, as the answer. */
  fail(text: string): Promise<ChatSent> {
    return this.answer(new Card().status("failed", text));
  }

  private answering(replaces: ChatSent | null) {
    return { answers: this.request.id, expiresAt: this.request.expires_at, replaces: replaces?.id ?? null };
  }
}

/** What a start read of its options: the key and whose it is, the clock at the start, the log. */
interface StartOf {
  appKey: AppKey | null;
  secret: Uint8Array;
  slug: string;
  key: string;
  now: number;
  log: ChatLog;
}

/** What the server is: its slug, key and how the key speaks for the grain, the network, and where it reads the chain. */
interface Setup {
  slug: string;
  secret: Uint8Array;
  key: string;
  cert: InvoiceKeyCert | null;
  chain: ChainParams;
  ownerKey: DeviceKey | null;
  view: AppView | null;
  /** The node's wallet interface where the app's network is a registry's: what reads a payment and takes a bundle
   *  there. None on the Salarium chain, whose view asks the chain's client alone. */
  wallet: WalletInterface | null;
  grain: RegisteredGrain | null;
  /** The chain reached, where the app is a name of the Salarium chain: its client reads what a card proposes. */
  reached: Reached | null;
}

const MEMBER_REFUSALS: Record<MemberProblem, string> = {
  missing: "This app is private: only its owner and members can use it.",
  not_member: "This app is private: only its owner and members can use it.",
  mismatch: "Your membership proof is for another app or another key. Open the app again.",
  expired: "Your membership proof has expired. Open the app again.",
  signer: "Your membership proof is signed by a key that no longer speaks for your account.",
  signature: "Your membership proof does not check.",
  // A request never meets this one (a hello does, and gets no answer): it is here for the type.
  not_team: "This app is private: only its owner and members can use it.",
};

/**
 * A grain's chat (Saltix 22-grain-chats) on the relays, under the server key. From a developer key:
 *
 * ```ts
 * const chat = await ChatServer.start({ appKey: process.env.SALTIX_APP_KEY!, spec, store: fileChatStore("chat.json") });
 * chat.command("key", async (ask) => card().secret("Key", await mint(ask.args.site)).status("done", "Opens the site once"));
 * chat.text((ask) => card().text("Pick a command below."));
 * ```
 *
 * - Every request is checked (§3): it came from its key's address, the signature holds on this chain, it lives, and
 *   it fits the spec. One that fails the first three is dropped (nothing in it can be trusted, or nobody waits for
 *   it); one that does not fit gets a `refused` status, as does a command with no handler.
 * - A private grain (24-app-studio §2a) takes a request only with a member proof its owner or a user or developer
 *   signed with a key that speaks for the account now; anyone else gets a refusal and nothing more. Membership is read
 *   from the registry and the accounts' keys, cached per tip.
 * - Each request is answered at most once: its `(key, id)` is remembered until it expires, and a kept frame leaves
 *   the mailbox only once it is answered, so a request that came while the server was down or busy comes again.
 * - Messages are kept in the user's mailbox. An answer may replace a `working` status in place (`ask.working()`).
 * - Unasked messages (`notify`, `notification`, a `replace` after the request expired) are at most
 *   `CHAT_UNASKED_PER_DAY` per user in any 24 hours; past that they throw `ChatBudgetSpent`.
 * - A user who was not yet sent this spec's version gets it (`ChatFrame::Spec`) before the answer, and the numbers the
 *   app reports (`ChatFrame::Stats`) once a day.
 * - The numbers go to the relay, whose node gossips them to every node for the marketplace and the explorer, only
 *   while the registry says the grain is public: a private grain's are not published (`stats_not_reported` in the
 *   log), and they go again once it is public.
 * - With a registered key, the server asks the registry every few minutes, and at every new beacon block a request
 *   comes in, whether it still names the key; once it does not, the server stops answering and says so in its log.
 * - The grain's team (its owner, developers and viewers, 24-app-studio §4) is read from the registry (`team`). A member's
 *   wallet introduces itself to its own app with a hello (22-grain-chats §3a) and proves itself with every request, so
 *   the server learns where their chat (the app's console) is without anyone writing first. `notifyTeam` writes to
 *   them, within 100 unasked messages a day each, and `report` sends an error as a card for an AI agent; handlers'
 *   errors are reported by default (`reportErrors`).
 * - A hello is taken only from the team, with a proof that checks as a request's; the server keeps the address and
 *   answers with a welcome, at most once an hour per key, and nothing at all to anything else. It runs no handler, and
 *   counts in no number, budget or request memory. At most `helloChecksPerMinute` hellos a minute reach the node.
 */
export class ChatServer {
  /** The server's address at the relays: users' wallets write to it. */
  readonly address: string;
  readonly relay: RelayClient;
  /** The grain's slug. */
  readonly slug: string;
  /** The server key, hex. */
  readonly key: string;
  /** The network. */
  readonly chain: ChainParams;
  private signed: SignedGrainChatSpec;
  private certificate: InvoiceKeyCert | null;
  private readonly secret: Uint8Array;
  private readonly ownerKey: DeviceKey | null;
  private readonly view: AppView | null;
  private readonly wallet: WalletInterface | null;
  /** The chain reached, where the app is a name of the Salarium chain; null on a registry. */
  private readonly reached: Reached | null;
  /** Whether the server serves the team's console alone (22-grain-chats §11): started with no spec, on the chain. */
  private readonly consoleAlone: boolean;
  private record: RegisteredGrain | null;
  private readonly handlers = new Map<string, ChatHandler<Args>>();
  private textHandler: ChatHandler<Args> | null = null;
  /** Requests being answered, by `key:id`: the acknowledgements of every frame that brought them. */
  private readonly inflight = new Map<string, Array<() => void>>();
  private readonly store: ChatStore;
  private readonly window = new UsageWindow();
  private readonly log: ChatLog;
  /** The card standard's rules a card broke, logged once each. */
  private readonly linted = new Set<string>();
  private readonly now: () => number;
  private stats: SignedGrainStats | null = null;
  /** Whether the numbers are kept from the relay and the document: the registry says the grain is private. */
  private statsWithheld = false;
  /** When each user was last sent the numbers, for a day at most. */
  private readonly statsSent = new Map<string, number>();
  private readonly timers: NodeJS.Timeout[] = [];
  private stopReason: ChatStopReason | null = null;
  private readonly onFrameListener: (frame: RelayFrame) => void;
  /** The team's addresses by account, when the store keeps none. */
  private readonly teamMemory = new Map<string, string>();
  /** The addresses being kept, one at a time: two copies of one hello at once keep, log and tell one. */
  private remembering: Promise<void> = Promise.resolve();
  /** Errors reported in the last hour, by fingerprint. */
  private readonly folding = new Map<string, Folding>();
  /** What reports and logs never carry: the options' `redact`, and the server secret's base64 forms (hex goes anyway). */
  private readonly redactions: ReadonlyArray<string | RegExp>;
  /** When each team key was last welcomed, for an hour (`WELCOME_EVERY_MS`). */
  private readonly welcomed = new Map<string, number>();
  /** When each grain key's ask for the spec was last answered, for an hour (`ASK_EVERY_MS`, 22-grain-chats §11). */
  private readonly specAsked = new Map<string, number>();
  /** The hellos checked against the node in the current minute, and how many were dropped past the cap. */
  private readonly helloWindow = { start: 0, checks: 0, dropped: 0 };
  /**
   * The hellos being taken now, each until it is welcomed, dropped or failed. What the app tells its team waits for
   * them (`toTeam`): a wallet takes an app's unasked message only once the app welcomed its hello (22-grain-chats
   * §4), so a card sent while a member's welcome is still on its way would be dropped by that wallet — and a member
   * whose hello is a moment from being taken would be passed over as not reachable.
   */
  private readonly hellos = new Set<Promise<void>>();
  private readonly helloCap: number;
  /** The highest spec served, as the store keeps it: what `setSpec` is held to. */
  private served: ServedSpec | null;

  private constructor(
    private readonly options: ChatServerOptions, setup: Setup, relay: RelayClient, signed: SignedGrainChatSpec, store: ChatStore,
    served: ServedSpec | null,
  ) {
    this.relay = relay;
    this.signed = signed;
    this.slug = setup.slug;
    this.key = setup.key;
    this.chain = setup.chain;
    this.secret = setup.secret;
    this.certificate = setup.cert;
    this.ownerKey = setup.ownerKey;
    this.view = setup.view;
    this.wallet = setup.wallet;
    this.reached = setup.reached;
    this.consoleAlone = setup.reached !== null && options.spec === undefined;
    this.record = setup.grain;
    this.store = store;
    this.served = served;
    this.log = options.log ?? (() => {});
    this.now = options.now ?? Date.now;
    this.redactions = [...(options.redact ?? []), toBase64(setup.secret), toBase64(setup.secret, true)];
    this.helloCap = options.helloChecksPerMinute ?? HELLO_CHECKS_PER_MINUTE;
    this.address = encodeAddress(setup.chain.network, accountId(fromHex(setup.key, 32)));
    this.onFrameListener = (frame: RelayFrame) => {
      this.onFrame(frame).catch((e: Error) => this.log("error", "chat_frame_failed", { reason: e.message }));
    };
    relay.on("frame", this.onFrameListener);
  }

  /**
   * Read the configuration, check the spec and the key as a wallet will (the registry names the key, or the owner key
   * certified it), connect to the relays and take requests. Throws `ChatKeyNotRegistered` when the registry does not
   * name a developer key, and an `AppKeyError` for a text that is not one.
   */
  static async start(options: ChatServerOptions): Promise<ChatServer> {
    const now = (options.now ?? Date.now)();
    const log = options.log ?? (() => {});
    const appKey = options.appKey === undefined ? null : typeof options.appKey === "string" ? AppKey.parse(options.appKey) : options.appKey;
    if (appKey && options.secret) throw new Error("pass the developer key or a secret, not both");
    if (appKey && options.cert) throw new Error("a developer key is a registered server key: it takes no certificate");
    if (appKey && options.slug !== undefined && options.slug !== appKey.slug) throw new Error(`the developer key is ${appKey.slug}'s, not ${options.slug}'s`);
    const cap = options.helloChecksPerMinute;
    if (cap !== undefined && (!Number.isSafeInteger(cap) || cap < 1)) throw new Error("helloChecksPerMinute: a whole number, 1 or more");
    const secret = appKey ? appKey.secret() : options.secret;
    const slug = appKey ? appKey.slug : options.slug;
    if (!secret || secret.length !== 32) throw new Error("the server key: a developer key (appKey), or a 32-byte secret");
    if (!slug) throw new Error("slug: the grain's (or a developer key, which names it)");
    const key = toHex(ed25519.getPublicKey(secret));
    const own = { appKey, secret, slug, key, now, log };
    if (options.reached) return ChatServer.startNamed(options, options.reached, own);
    const reach = options.reach ?? (appKey?.isFor(CHAIN.network, CHAIN.genesis) ? reachChain : null);
    if (registryOption(options) === null) {
      if (reach !== null) return ChatServer.startReaching(options, reach, own);
      if (appKey?.network === CHAIN.network && !options.relays?.length) {
        throw new ChatSetupError("chat_wrong_network", `the server key is for ${appKey.network} ${appKey.genesis}…, but this release of the SDK is of ` +
          `${CHAIN.network} ${CHAIN.genesis.slice(0, 16)}…: was the network founded anew? Update the SDK and pair this computer again (grain pair --new)`);
      }
    }
    if (options.spec === undefined) throw new Error("spec: the chat spec (chat.json) — only a server on the Salarium chain serves with none");
    const cert = options.cert ?? null;
    // The relays given are checked first, whatever reaches the network: one that cannot be a relay is the setup's to
    // fix (78), never a supervisor's restart loop.
    (options.relays ?? []).forEach((text, i) => {
      try {
        checkGivenRelay(text, appKey?.genesis ?? null, i);
      } catch (e) {
        if (!(e instanceof GivenRelayRefused)) throw e;
        log("error", "chat_relay_refused", { reason: e.reason, position: e.position + 1 });
        throw new ChatSetupError("chat_relay_refused", `relays (SALTIX_RELAYS): ${e.message}`);
      }
    });

    // The node's wallet interface: given, your node, or the network's relays (a developer key's network, or the
    // pinned wss:// endpoints given). A certified key with only a development relay reads no registry.
    let wallet: WalletInterface | null = options.wallet ?? (options.node ? nodeInterface(options.node) : null);
    let gateways: RelayGateways | null = null;
    if (!wallet) {
      if (options.endpoints !== undefined || !appKey) {
        gateways = new RelayGateways(options.endpoints ?? []);
      } else {
        // No list carried: the relays given (checked above), the cache, then the release's entry points, probed at
        // once, then the tickets the fastest hand out, each confirmed by a second relay (41-transport §18.5). None
        // answering is the network's state, not the setup's: the error names every relay tried, and a supervisor may
        // start the server again.
        const finder = new RelayFinder({
          network: appKey.network, genesis: appKey.genesis, given: options.relays ?? [],
          cache: options.relayCache === undefined ? projectRelayCache(process.cwd(), appKey.network)
            : typeof options.relayCache === "string" ? fileRelayCache(options.relayCache, appKey.network) : options.relayCache,
          log: (level, event, meta) => log(level, event, meta),
        });
        if (!finder.hasCandidates) {
          throw new ChatSetupError("chat_no_relays", `no relay is known for ${appKey.network}: pass relays (a relay ticket) or node (your node's wallet interface)`);
        }
        gateways = new RelayGateways([], undefined, { finder });
        await gateways.ready();
      }
      if (gateways.endpoints.length > 0) wallet = gateways;
      else if (appKey) throw new ChatSetupError("chat_no_relays", "endpoints: empty; pass your relays, or leave endpoints out so the server finds them");
    }
    // What feeds the chat connection's rounds: the relays a wallet of relays' gateways knows now (its finder's latest
    // look), else the endpoints given, else your node's tickets.
    const relaysOfWallet = !gateways && wallet instanceof RelayGateways ? wallet : null;
    if (!cert && !wallet) throw new Error("a server key without a certificate must be one the registry names: pass a developer key, or node");
    const view = wallet ? new ChainView(wallet, options.now) : null;

    let chain = options.chain ?? null;
    let grain: RegisteredGrain | null = null;
    if (view) {
      const status = await view.nodeStatus(true);
      // Relays found by the finder: the genesis two of them agreed on, one of them an anchor — never the word of the one
      // that answered first, whose genesis may only begin as the key's does. Your own node's is its own.
      const finder = gateways?.finds ? gateways : relaysOfWallet?.finds ? relaysOfWallet : null;
      const genesis = finder ? finder.genesis ?? chain?.genesis ?? null : status.genesis;
      if (genesis === null) {
        // A server signs only under the genesis two relays say, one of them given or an entry point: one relay alone —
        // a single ticket where nothing else answers — never starts it (the review of 2026-11-04).
        const answered = (finder as { report?: { tried: Array<{ ok: boolean }> } | null } | null)?.report?.tried.filter((t) => t.ok).length ?? 0;
        throw new Error(`the relays that answered (${answered}) did not agree on ${status.network}'s genesis: a server signs only under the genesis two relays say, one of them given or an entry point; ` +
          (answered < 2
            ? "give a second relay — two tickets of two different relays in SALTIX_RELAYS — or NODE_RPC, your own node"
            : "grain doctor says which answered; start again once more of them agree, or give NODE_RPC"));
      }
      if (genesis !== status.genesis) {
        throw new Error(`the relay answering is on another ${status.network} (genesis ${status.genesis.slice(0, 16)}…, not ${genesis.slice(0, 16)}…)`);
      }
      if (appKey && !appKey.isFor(status.network, genesis)) {
        throw new ChatSetupError("chat_wrong_network", `the developer key is for ${appKey.network} ${appKey.genesis}…, but the network answering is ${status.network} ` +
          `${genesis.slice(0, 16)}…: was the network reset? Pair a new key (grain pair --new), or pass node for your own network`);
      }
      if (chain && (chain.genesis !== genesis || chain.network !== status.network)) {
        throw new ChatSetupError("chat_wrong_network", `chain: the node is on ${status.network} ${genesis}, not ${chain.network} ${chain.genesis}`);
      }
      chain = { genesis, network: status.network as ChainParams["network"] };
      grain = await view.grain(slug, true);
      if (!cert) {
        const refused = registeredKeyStatus(grain, key);
        if (refused) throw new ChatKeyNotRegistered(refused, slug);
        if (grain!.servers![0] !== key) {
          log("warn", "chat_not_first_key", {
            hint: "wallets write to the first server key the registry names: this key signs, but requests go to the first key's server",
          });
        }
      }
    } else {
      log("warn", "chat_registry_unread", { hint: "without a node a private grain's members are not checked: pass node" });
    }
    if (!chain) throw new Error("chain: the network's genesis hash and kind, or a node to read them from");
    const ownerKey = options.ownerKey ?? grain?.manifest?.manifest.owner_key ?? null;
    const setup: Setup = { slug, secret, key, cert, chain, ownerKey, view, wallet, grain, reached: null };

    const signed = ChatServer.signedSpec(options.spec, setup);
    if (appKey && signed.spec.version <= STARTER_SPEC_VERSION) {
      // The app's wallets hold the starting spec Saltix signed at version 1: a spec of that version never replaces it,
      // so its commands would never appear, and nothing would say why.
      const hint = `raise "version" to ${STARTER_SPEC_VERSION + 1} or more`;
      log("error", "chat_spec_version_starter", { version: signed.spec.version, hint });
      throw new ChatSetupError("chat_spec_version_starter", `chat spec: version ${signed.spec.version} is the starting spec's, which ` +
        `Saltix signed when it made the app; wallets keep theirs until a higher version comes, so this one would reach nobody: ${hint}`);
    }
    const problem = ChatServer.problem(setup, signed, cert, now);
    if (problem) throw new Error(problem);
    if (options.relay && options.relay.address !== encodeAddress(chain.network, accountId(fromHex(key, 32)))) {
      throw new Error("relay: a connection under another key");
    }
    if (!options.relay && !gateways && !relaysOfWallet && !options.node && (options.endpoints ?? []).length === 0) {
      throw new ChatSetupError("chat_no_relays", "no relay to register at: with wallet, pass endpoints (relays of your own) or relay (a connection), or a wallet of relays' gateways");
    }
    const store = options.store ?? memoryChatStore();
    const served = await ChatServer.serve(store, signed.spec, log);
    const finding = options.endpoints !== undefined ? null : gateways?.finds ? gateways : relaysOfWallet;
    const relay = options.relay ?? await RelayClient.connect({
      // Before each round of relays, what the finder knows now (found again when every relay stopped answering, at most
      // once a minute, and every hour): never the relays of the first look kept for good, so a relay a later look
      // dropped is dialed no more. Endpoints given are used alone; your node names relays by its relay_tickets.
      endpoints: options.endpoints,
      node: options.node,
      discover: finding ? () => finding.refreshed() : undefined,
      secret, network: chain.network, ackKept: "by_handler",
      log: (level, event, meta) => log(level, event, meta),
    });
    const server = new ChatServer(options, setup, relay, signed, store, served);
    server.started(now);
    return server;
  }

  /**
   * The start of a server whose key is of the release's network: the chain is reached from here, by its own client
   * through the release's entry points or the relays given, what that client holds kept for the next start (`state`),
   * and the app served as a name of it (`startNamed`). A failure says what to do in words that name no relay by its
   * address; one that a restart does not mend — a relay given that is none, relays of another network than the SDK's
   * release — is the setup's (78).
   */
  private static async startReaching(options: ChatServerOptions, reach: typeof reachChain, own: StartOf): Promise<ChatServer> {
    const { log } = own;
    const state = options.state === undefined ? (existsSync(".grain") ? ".grain" : null) : options.state;
    const file = state === null ? null : join(state, CHAIN_STATE_FILE);
    try {
      const reached = await reach({
        relays: options.relays, saved: file === null ? undefined : keptChain(file),
        // A relay by its place's number, never its address; a task that went well is nothing to tell.
        on: (event) => {
          if (event.event === "done") return;
          log("refusal" in event ? "warn" : "info", `chat_chain_${event.event}`, {
            ...("reader" in event ? { relay: event.reader } : {}), ...("refusal" in event ? { refusal: event.refusal } : {}),
          });
        },
      });
      const { genesis } = reachedNetwork(reached);
      const holds = options.holds ?? (state === null ? undefined : fileAppHolds(join(state, APP_HOLDS_FILE), genesis));
      const server = await ChatServer.startNamed({ ...options, relays: undefined, holds }, reached, own);
      if (file !== null) server.keeping = keepingChain(file, reached, genesis);
      return server;
    } catch (e) {
      if (e instanceof ChainRelayRefused) {
        log("error", "chat_relay_refused", { reason: "form", position: e.position + 1 });
        throw new ChatSetupError("chat_relay_refused", `relays (SALTIX_RELAYS): ${e.message}`);
      }
      if (e instanceof Refused && e.refusal === "network") throw new ChatSetupError("chat_wrong_network", chainWords(e).message);
      throw chainWords(e);
    }
  }

  /**
   * The same start for an app of the Salarium chain (`ChatServerOptions.reached`; 22-grain-chats §11): the network is
   * the chain's own, the app's record its name's — proven by the chain's client —, its server keys what its document
   * names, and the relays those the chain was reached through, asked to serve the app (09-relay §13.4). No registry,
   * certificate or wallet interface is read; with no spec the server serves the team's console alone.
   */
  private static async startNamed(options: ChatServerOptions, reached: Reached, own: StartOf): Promise<ChatServer> {
    const { appKey, secret, slug, key, now, log } = own;
    const given = registryOption(options) ?? (options.relays === undefined ? null : "relays");
    if (given !== null) throw new Error(`${given}: not with reached — on the Salarium chain the server reads its app and finds its relays through the chain's own client`);
    const { name: network, genesis } = reachedNetwork(reached);
    if (appKey && !appKey.isFor(network, genesis)) {
      throw new ChatSetupError("chat_wrong_network", `the server key is for ${appKey.network} ${appKey.genesis}…, but the chain reached is ${network} ` +
        `${genesis.slice(0, 16)}…: was the network founded anew? Update the SDK and pair this computer again (grain pair --new)`);
    }
    const chain: ChainParams = { genesis, network };
    const view = new NamedView(reached, options.now, options.holds ?? null);
    const grain = await view.grain(slug, true);
    const refused = registeredKeyStatus(grain, key);
    if (refused) throw new ChatKeyNotRegistered(refused, slug, true);
    // The console alone answers no user, so whose key is first is nothing to it.
    if (options.spec !== undefined && grain?.servers?.[0] !== key) {
      log("warn", "chat_not_first_key", {
        keys: grain?.servers?.length ?? 0,
        hint: "Saltix 0.4.66 and earlier writes to the first server key the app names: a user of such a Saltix reaches that key's server, not this one, until it is the only one named",
      });
    }
    const setup: Setup = { slug, secret, key, cert: null, chain, ownerKey: null, view, wallet: null, grain, reached };
    const signed = ChatServer.signedSpec(options.spec ?? consoleSpec(slug), setup);
    const problem = ChatServer.problem(setup, signed, null, now);
    if (problem) throw new Error(problem);
    const store = options.store ?? memoryChatStore();
    const served = await ChatServer.serve(store, signed.spec, log);
    const relay = options.relay ?? await RelayClient.connect({
      // The relays the chain was reached through, the app named: the connection is ready once one of them says this
      // key serves the app, by its own read of the app's documents.
      endpoints: [...reached.relays], secret, network, app: slug, ackKept: "by_handler",
      log: (level, event, meta) => log(level, event, meta),
    });
    if (relay.address !== encodeAddress(network, accountId(fromHex(key, 32)))) throw new Error("relay: a connection under another key");
    const server = new ChatServer(options, setup, relay, signed, store, served);
    server.started(now);
    return server;
  }

  /**
   * Hold `spec` to the highest spec served (22-grain-chats §2: a wallet replaces its spec only with a higher version):
   * throw a `ChatSpecVersionError` for one changed under that version or below it, and keep it as served otherwise. A
   * store that keeps no served spec checks nothing.
   */
  private static async serve(store: ChatStore, spec: GrainChatSpec, log: ChatLog): Promise<ServedSpec | null> {
    if (!store.served || !store.setServed) return null;
    const served = await store.served();
    const refused = servedSpecProblem(spec, served);
    if (refused) {
      log("error", refused.code, { version: spec.version, served: refused.served, hint: `raise "version" above ${refused.served}` });
      throw refused;
    }
    const now = { version: spec.version, hash: chatSpecHash(spec) };
    if (served?.version !== now.version || served.hash !== now.hash) await store.setServed(now);
    return now;
  }

  /** The spec as the server serves it: signed, or signed now by the registered key. */
  private static signedSpec(spec: NonNullable<ChatServerOptions["spec"]>, s: Setup): SignedGrainChatSpec {
    if (typeof spec === "string") return decodeSignedChatSpec(spec);
    if ("signature" in spec) return spec;
    if (s.cert) throw new Error("chat spec: unsigned; a certified key does not sign specs (grain chat-spec signs it with the owner key)");
    return signChatSpecAsServer(spec, s.secret);
  }

  /** Why a wallet would not take this spec and key from this server at `now`, or null. */
  private static problem(s: Setup, signed: SignedGrainChatSpec, cert: InvoiceKeyCert | null, now: number): string | null {
    const bounds = chatSpecProblem(signed.spec);
    if (bounds) return `chat spec: ${bounds}`;
    if (signed.spec.slug !== s.slug) return `chat spec: for ${signed.spec.slug}, not ${s.slug}`;
    if (signed.server !== null && signed.server !== s.key && !s.grain) return "chat spec: signed by another server key";
    if (s.ownerKey || signed.server !== null) {
      const p = signedChatSpecProblem(signed, s.slug, s.ownerKey ?? { ed25519: "00".repeat(32) }, s.grain?.servers ?? (cert ? [] : [s.key]));
      if (p) return `chat spec: ${p} (${signed.server === null ? "is it signed by the manifest's owner key?" : "is it signed by a server key the registry names?"})`;
    }
    if (!cert) return signed.spec.revoked.includes(s.key) ? "chat spec: the spec revokes this server key" : null;
    if (cert.slug !== s.slug) return `certificate: for ${cert.slug}, not ${s.slug}`;
    if (cert.key !== s.key) return "certificate: not for this server key";
    if (cert.expires_at <= now) return "certificate: expired (grain cert issues a new one)";
    if (cert.expires_at > now + CHAT_CERT_LIFE_MS) return "certificate: ends more than 31 days ahead, which wallets refuse in chats";
    if (signed.spec.revoked.includes(cert.key)) return "certificate: the spec revokes this server key";
    if (s.ownerKey && !chatCertHolds(cert, s.slug, s.ownerKey, signed.spec, now)) return "certificate: not signed by the manifest's owner key";
    return null;
  }

  private started(now: number): void {
    const meta: Record<string, unknown> = {
      slug: this.slug, version: this.signed.spec.version, key: this.key.slice(0, 16), network: this.chain.network,
      access: this.record ? (this.record.public ?? true) ? "public" : "private" : "unknown",
    };
    if (this.certificate) {
      const daysLeft = (this.certificate.expires_at - now) / DAY_MS;
      meta.cert_days_left = Math.floor(daysLeft);
      this.log(daysLeft < 3 ? "warn" : "info", "chat_started", meta);
    } else {
      meta.registered = true;
      this.log("info", "chat_started", meta);
    }
    if (this.view) {
      const every = this.options.checkEveryMs ?? REGISTRY_CHECK_MS;
      this.timers.push(setInterval(() => void this.checkRegistry(), every));
      // The relays found again every hour while it runs (41-transport §18.5), not only when every one stops answering.
      const node = this.wallet;
      if (node instanceof RelayGateways && node.finds) this.timers.push(setInterval(() => void node.refreshed(), REFRESH_MS));
    }
    this.judgeAccess();
    if (!this.certificate) void this.publishStats().catch((e: Error) => this.log("warn", "chat_stats_failed", { reason: e.message }));
    this.timers.push(setInterval(() => void this.sweep(), SWEEP_MS));
    if (this.options.proposals && this.view && this.reached === null) {
      // What grain publish left for this server: proposed now, when the file changes, and again every minute while the
      // owner's console has not got it (the owner's wallet says hello when the app is opened).
      const path = this.options.proposals;
      this.watching = path;
      watchFile(path, { interval: 2_000, persistent: false }, () => void this.proposeFromFile());
      this.timers.push(setInterval(() => void this.proposeFromFile(), PROPOSAL_RETRY_MS));
      void this.proposeFromFile();
    }
    for (const t of this.timers) t.unref?.();
  }

  /**
   * How a `Publish` action's payload is read where the app is a name of the Salarium chain (22-grain-chats §11): an
   * offer's text, by the chain's client alone — held to its form, the network, the clock and its key's signature, so
   * that no card is sent that its owner's wallet would refuse. Undefined on a registry, whose payload is a manifest's
   * text.
   */
  private get proposed(): ((payload: string) => string) | undefined {
    const reached = this.reached;
    return reached === null ? undefined : (payload) => reached.light.publishOfferedByText(payload, this.now()).name;
  }

  /** How a `Pair` action's payload is read where the app is a name of the Salarium chain: a pairing offer's text, by
   *  its form. Undefined on a registry, whose chat has no such card. */
  private get offered(): ((payload: string) => string) | undefined {
    return this.reached === null ? undefined : pairOffersSlug;
  }

  /** Ends the keeping of what the chain's client holds, for a server that reached the chain by itself (`state`). */
  private keeping: (() => void) | null = null;
  /** The proposal file watched, to unwatch at close. */
  private watching: string | null = null;
  /** One look at the proposal file at a time: a change during a proposal is read after it. */
  private proposing: Promise<void> | null = null;

  /**
   * The proposal file's order, carried out (`ChatServerOptions.proposals`): landed where the registry holds its content
   * (whatever version the wallet gave it), else proposed in the console — its version raised to the registry's + 1 where
   * the registry moved on — unless the same content and version were proposed already and the owner got it, or within
   * the last minute. What became of it is written back for `grain publish` to read; a failure is written as words and
   * tried again at the next look.
   */
  private proposeFromFile(): Promise<void> {
    if (this.proposing) return this.proposing;
    this.proposing = this.proposeFromFileNow().catch((e: Error) => {
      this.log("warn", "chat_proposal_failed", { reason: scrubSecrets(e.message, this.options.redact ?? []) });
    }).finally(() => { this.proposing = null; });
    return this.proposing;
  }

  private async proposeFromFileNow(): Promise<void> {
    const path = this.options.proposals;
    if (!path || !this.view || this.stopReason) return;
    const p = readProposal(path);
    const now = this.now();
    if (!p || p.slug !== this.slug || !proposalStands(p, now)) return;
    const g = await this.view.grain(this.slug, true);
    if (!g || g.retired !== null) return;
    const at = new Date(now).toISOString();
    if (g.manifest && sameContent(g.manifest.manifest, p.manifest)) {
      writeProposal(path, { ...p, landed_at: at, landed_version: g.version, error: null });
      this.log("info", "chat_proposal_landed", { version: g.version, proposed: p.proposed_version ?? null });
      return;
    }
    // The developer's number is a proposal: the registry may have moved on (the owner's own change of the icon or the
    // details makes a version too). The content is what is proposed.
    const manifest: Manifest = p.manifest.version > g.version ? p.manifest : { ...p.manifest, version: g.version + 1 };
    const hash = proposalHash(manifest);
    const proposedAt = p.proposed_at ? Date.parse(p.proposed_at) : NaN;
    const sameAsLast = p.proposed_hash === hash && p.proposed_version === manifest.version;
    if (sameAsLast && (p.owner === true || (Number.isFinite(proposedAt) && now - proposedAt < PROPOSAL_RETRY_MS))) return;
    let next: Proposal;
    try {
      const r = await this.proposeUpdate(manifest);
      next = {
        ...p, version: manifest.version, proposed_at: at, proposed_version: manifest.version, proposed_hash: hash,
        owner: r.owner, sent: r.sent, unreachable: r.unreachable, error: null,
      };
    } catch (e) {
      next = { ...p, version: manifest.version, proposed_at: at, proposed_version: manifest.version, proposed_hash: hash, owner: false, error: scrubSecrets((e as Error).message, this.options.redact ?? []) };
      this.log("warn", "chat_proposal_failed", { version: manifest.version, reason: next.error });
    }
    writeProposal(path, next);
  }

  /** The spec users are served now. */
  get spec(): GrainChatSpec {
    return this.signed.spec;
  }

  /** The grain's registry record as last read, or null without a node. */
  get grain(): RegisteredGrain | null {
    return this.record;
  }

  /** Why the server stopped (the registry no longer names its key), or null while it runs. */
  get stopped(): ChatStopReason | null {
    return this.stopReason;
  }

  /** What `/.well-known/salarium-grain-chat` serves now: `{spec, cert?, stats?}` in hex, without the numbers while the
   *  grain is private. A chat-only grain has no origin: its users get the same in the chat. */
  document(): ChatDocument {
    return chatDocumentOf(this.signed, this.certificate, this.statsWithheld ? null : this.stats);
  }

  /** Serve the document at `CHAT_DOCUMENT_PATH` in a Node `http` server: true when it answered the request. */
  serveDocument(req: IncomingMessage, res: ServerResponse): boolean {
    return serveChatDocument(req, res, () => this.document());
  }

  /** A newer spec (a higher version, or the same spec again): signed by the owner key, or unsigned for a registered key
   *  to sign. Users get it on their next request. Throws a `ChatSpecVersionError` for a spec changed under the version
   *  served, or below it: a wallet would never take it. */
  setSpec(spec: SignedGrainChatSpec | GrainChatSpec | string): void {
    const setup = this.setup();
    const signed = ChatServer.signedSpec(spec, setup);
    const problem = ChatServer.problem(setup, signed, this.certificate, this.now());
    if (problem) throw new Error(problem);
    const served = this.served ?? { version: this.signed.spec.version, hash: chatSpecHash(this.signed.spec) };
    const refused = servedSpecProblem(signed.spec, served);
    if (refused) throw refused;
    this.signed = signed;
    const next = { version: signed.spec.version, hash: chatSpecHash(signed.spec) };
    if (this.served && (this.served.version !== next.version || this.served.hash !== next.hash) && this.store.setServed) {
      this.served = next;
      void Promise.resolve(this.store.setServed(next)).catch((e: Error) => this.log("warn", "chat_store_failed", { reason: e.message }));
    }
    this.log("info", "chat_spec_set", { version: signed.spec.version });
  }

  /** A new certificate for a certified server key (before the old one ends). */
  setCert(cert: InvoiceKeyCert): void {
    if (!this.certificate) throw new Error("the server key is registered: it takes no certificate");
    const problem = ChatServer.problem(this.setup(), this.signed, cert, this.now());
    if (problem) throw new Error(problem);
    this.certificate = cert;
    this.log("info", "chat_cert_set", { days_left: Math.floor((cert.expires_at - this.now()) / DAY_MS) });
  }

  private setup(): Setup {
    return {
      slug: this.slug, secret: this.secret, key: this.key, cert: this.certificate, chain: this.chain, ownerKey: this.ownerKey,
      view: this.view, wallet: this.wallet, grain: this.record, reached: this.reached,
    };
  }

  /** Handle `name`, a command of the spec. Its arguments are checked before the handler runs. */
  command<A extends Args = Args>(name: string, handler: ChatHandler<A>): this {
    if (!commandOf(this.signed.spec, name)) throw new Error(`the chat spec has no command ${name}`);
    this.handlers.set(name, handler as unknown as ChatHandler<Args>);
    return this;
  }

  /** Handle requests of text alone (1–2 000 characters). Without it they are refused. */
  text(handler: ChatHandler<{}>): this {
    this.textHandler = handler as ChatHandler<Args>;
    return this;
  }

  /** Upload `bytes` as a file next to the server's relay, for a card's `file` block. */
  upload(bytes: Uint8Array, options: { name: string; mime: string }): Promise<FileRef> {
    return uploadFile(this.relay, bytes, { ...options, log: (level, event, meta) => this.log(level, event, meta) });
  }

  /** Write to `user` (an address in the grain, or a grain key in hex) unasked: within the daily budget. */
  async notify(user: string, card: Card): Promise<ChatSent> {
    const address = this.userAddress(user);
    await this.spend(address);
    return this.send(address, card, { answers: null, expiresAt: null, replaces: null });
  }

  /** Update `sent` in place: it answers its request while that lives, and counts as unasked after. */
  async replace(sent: ChatSent, card: Card): Promise<ChatSent> {
    const live = sent.answers !== null && sent.expiresAt !== null && this.now() < sent.expiresAt;
    if (!live) await this.spend(sent.user);
    return this.send(sent.user, card, live ? { answers: sent.answers, expiresAt: sent.expiresAt, replaces: sent.id } : { answers: null, expiresAt: null, replaces: sent.id });
  }

  /** A grain notification (12-grains §5.5) signed by the server key, shown with the grain closed: within the same
   *  daily budget as unasked messages. */
  async notification(user: string, n: Omit<GrainNotification, "slug" | "at">): Promise<void> {
    this.running();
    const address = this.userAddress(user);
    await this.spend(address);
    const signed = signNotification({ ...n, slug: this.slug, at: this.now() }, this.secret, this.chain.genesis, this.certificate ?? undefined);
    await this.deliver(address, signed);
  }

  /**
   * An invoice for this grain (12-grains §5.2), signed by the server key: put `hex` in a card (`card().invoice(hex)`),
   * and the user's wallet opens its own payment sheet from it; `paymentOf` finds the payment. A registered key (a
   * developer key's) invoices the grain's owner only, so `to` is the owner the registry names: wallets check it, and a
   * leaked key cannot redirect a payment. A certified key may name another `to`. Saltix 0.1.53 and older refuse a
   * registered key's invoice.
   */
  invoice(request: InvoiceRequest): SignedAppInvoice {
    this.running();
    const owner = this.record?.owner ?? null;
    if (!this.certificate) {
      if (!this.record || owner === null) throw new Error("invoice: the grain's registry record is unknown (pass node, or start from a developer key)");
      if (this.record.retired !== null) throw new Error("invoice: the grain is retired, it takes no payment");
      if (request.to !== undefined && request.to !== owner) {
        throw new Error("invoice: a registered server key's invoice pays the grain's owner only (12-grains §5.2)");
      }
    }
    const to = request.to ?? owner;
    if (to === null) throw new Error("invoice: to, the account id that is paid");
    const asset = request.asset ?? "SALT";
    const amount = unitsOf(request.amount, asset);
    if (amount <= 0n) throw new Error("invoice: a positive amount");
    const invoice: Invoice = {
      slug: this.slug, to, asset, amount, memo: request.memo ?? "", reference: request.reference ?? newChatId(),
      expires_at: this.now() + (request.expiresInMs ?? INVOICE_LIFE_MS),
    };
    const hex = signInvoice(invoice, this.secret, this.chain.genesis, this.certificate ?? undefined);
    this.log("info", "invoice_signed", { asset, registered: !this.certificate });
    return { invoice, hex, payee: encodeAddress(this.chain.network, fromHex(to, ID_BYTES)) };
  }

  /**
   * The payment of `invoice` on the canonical chain, found by its reference among the payee's latest `limit` transfers
   * (`findPayment`) through the server's node or relays; null until it is there. Only a payment of at least its amount
   * in the invoice's asset counts — for a WORK invoice SALT of the same integer too, how it is paid on chain from
   * protocol version 4 (`paysAsset`). Wait for the `confirmations` you need before you deliver.
   */
  async paymentOf(invoice: Invoice | SignedAppInvoice, limit = 200): Promise<Payment | null> {
    const inv = "invoice" in invoice ? invoice.invoice : invoice;
    if (!this.wallet) throw new Error("paymentOf: no node to read the chain from (pass node, or start from a developer key)");
    const payee = encodeAddress(this.chain.network, fromHex(inv.to, ID_BYTES));
    const payment = await findPayment(this.wallet, payee, inv.reference, limit);
    if (!payment || !paysAsset(inv.asset, payment.asset) || BigInt(payment.amount) < inv.amount) return null;
    return payment;
  }

  /** Send `user` the current spec, with the certificate when the key has one (`ChatFrame::Spec`). */
  async pushSpec(user: string): Promise<void> {
    this.running();
    const address = this.userAddress(user);
    await this.deliver(address, encodeChatFrame({ spec: { spec: this.signed, cert: this.certificate } }));
    await this.store.setSpecSent(address, this.signed.spec.version);
    this.log("info", "chat_spec_pushed", { version: this.signed.spec.version });
  }

  /**
   * The numbers the app reports (24-app-studio §6a), signed by the registered key at most once an hour: distinct users
   * who sent a request in the last day and 30 days, and the requests of 30 days. Null for a certified key, whose
   * numbers no wallet shows. They go to the relay only while the grain is public: a private grain's are not published
   * (22-grain-chats §4), though its members still get them in the chat.
   */
  async publishStats(): Promise<SignedGrainStats | null> {
    // On the Salarium chain an app's numbers have not moved yet: its relays take none (09-relay §13.5).
    if (this.certificate || this.reached) return null;
    const now = this.now();
    if (this.stats && now - this.stats.stats.at < STATS_EVERY_MS && now >= this.stats.stats.at) return this.stats;
    const usage: ChatUsage = await (this.store.usage ? this.store.usage(now) : this.window.usage(now));
    this.stats = signGrainStats({ slug: this.slug, at: now, ...usage }, this.secret, this.chain.genesis);
    this.log("info", "chat_stats", { ...usage });
    // The relay's node gossips them to every node, for the marketplace and the explorer (22-grain-chats §4).
    if (!this.statsWithheld) this.relay.reportStats(this.stats);
    return this.stats;
  }

  /** The numbers last published, or null. */
  get reported(): SignedGrainStats | null {
    return this.stats;
  }

  /**
   * Ask the registry now whether it still names the server key (it is asked every few minutes anyway, and at each new
   * beacon block a request comes in), and read the grain's access. Once the key is not named, the server stops.
   */
  async checkRegistry(): Promise<ChatStopReason | null> {
    if (!this.view || this.stopReason) return this.stopReason;
    try {
      this.record = await this.view.grain(this.slug, true);
    } catch (e) {
      this.log("warn", "chat_registry_unreachable", { reason: chainWords(e).message });
      return null;
    }
    const stopped = this.judgeKey();
    if (!stopped) this.judgeAccess();
    return stopped;
  }

  /**
   * Keep the numbers from the relay while the registry says the grain is private, and hand the newest over again once
   * it is public (22-grain-chats §4: only a public grain's numbers are published). Logged once per change.
   */
  private judgeAccess(): void {
    if (this.certificate || this.reached) return;
    const withheld = this.record !== null && this.record.public === false;
    if (withheld === this.statsWithheld) return;
    this.statsWithheld = withheld;
    if (withheld) {
      this.relay.clearStats();
      this.log("info", "stats_not_reported", { reason: "private" });
      return;
    }
    this.log("info", "stats_resumed", { reason: "public" });
    if (this.stats) this.relay.reportStats(this.stats);
  }

  private judgeKey(): ChatStopReason | null {
    if (this.certificate || this.stopReason) return this.stopReason;
    const reason = registeredKeyStatus(this.record, this.key);
    if (reason) this.stop(reason);
    return reason;
  }

  /** Stop answering: the registry no longer names the key, so wallets refuse what it signs. */
  private stop(reason: ChatStopReason): void {
    this.stopReason = reason;
    this.end();
    this.log("error", "chat_stopped", {
      reason, slug: this.slug, key: this.key.slice(0, 16),
      hint: this.reached
        ? `${STOPPED_NAMED[reason]}: this server stopped answering. ${REMEDY_NAMED[reason](this.slug)}`
        : `${STOPPED[reason]}: this server stopped answering. ${REMEDY[reason](this.slug)}`,
    });
    this.options.onStop?.(reason);
  }

  private running(): void {
    if (this.stopReason) throw new ChatKeyNotRegistered(this.stopReason, this.slug, this.reached !== null);
  }

  close(): void {
    this.end();
  }

  /** What runs of the server, ended: its timers, what it watches and keeps, its connection unless it was given one. */
  private end(): void {
    for (const t of this.timers) clearInterval(t);
    this.timers.length = 0;
    this.keeping?.();
    this.keeping = null;
    if (this.watching) unwatchFile(this.watching);
    this.watching = null;
    this.relay.off("frame", this.onFrameListener);
    if (!this.options.relay) this.relay.close();
  }

  /** Sign and send `card` to `address`. */
  async send(address: string, card: Card, how: { answers: string | null; expiresAt: number | null; replaces: string | null }): Promise<ChatSent> {
    this.running();
    const now = this.now();
    const cert = this.certificate;
    if (cert && cert.expires_at <= now) throw new Error("the server key's certificate has expired: issue a new one (grain cert) and pass it to setCert");
    const message = this.message(card, how);
    const frame = encodeChatFrame({ message: signChatMessage(message, this.secret, this.chain.genesis, cert, this.proposed, this.offered) });
    if (frame.length > MAX_FRAME_BYTES) throw new RangeError(`the message is ${frame.length} bytes, a frame carries ${MAX_FRAME_BYTES}: send a larger report as a file (upload)`);
    await this.deliver(address, frame);
    return { user: address, id: message.id, answers: how.answers, expiresAt: how.expiresAt };
  }

  /** `card` as a message of this chat, dated now. What it does against the card standard is logged, each rule once. */
  private message(card: Card, how: { answers: string | null; replaces: string | null }): ChatMessage {
    for (const w of lintCard(card, this.signed.spec)) {
      if (w.level !== "warning" || this.linted.has(w.rule)) continue;
      this.linted.add(w.rule);
      this.log("warn", "card_standard", { rule: w.rule, detail: w.message });
    }
    const commands = (name: string) => commandOf(this.signed.spec, name);
    return {
      slug: this.slug, id: newChatId(), at: this.now(), answers: how.answers, replaces: how.replaces, blocks: card.typedBlocks(commands),
      actions: card.actions(commands, publishText),
    };
  }

  private async deliver(address: string, plaintext: Uint8Array): Promise<void> {
    for (let attempt = 1; ; attempt++) {
      try {
        await this.relay.send(address, plaintext, { keep: true });
        return;
      } catch (e) {
        if (attempt >= SEND_TRIES) {
          this.log("error", "chat_send_failed", { reason: (e as Error).message });
          throw e;
        }
        await new Promise((r) => setTimeout(r, 1000 * attempt));
      }
    }
  }

  private async spend(address: string): Promise<void> {
    const limit = await this.unaskedLimit(address);
    if (!(await this.store.spend(address, this.now(), limit))) {
      this.log("warn", "chat_budget_spent", { limit });
      throw new ChatBudgetSpent(limit);
    }
  }

  /** The unasked budget of `address` a wallet holds the app to: the team's when it is a member's on the team now. */
  private async unaskedLimit(address: string): Promise<number> {
    if (!this.view) return CHAT_UNASKED_PER_DAY;
    const known = await this.knownTeam();
    const account = Object.keys(known).find((a) => known[a] === address);
    if (account === undefined) return CHAT_UNASKED_PER_DAY;
    try {
      const g = await this.view.grain(this.slug);
      return g && onTeam(accessOf(g), account) ? CHAT_UNASKED_TEAM_PER_DAY : CHAT_UNASKED_PER_DAY;
    } catch {
      return CHAT_UNASKED_PER_DAY;
    }
  }

  /**
   * The grain's team as the registry names it now (cached per beacon tip): its owner, then the members with the
   * developer or viewer role, each with their address in the grain once their wallet's proof showed it. A member the
   * registry no longer names is forgotten here. Throws without a registry to read (a certified key with no node).
   */
  async team(): Promise<TeamMember[]> {
    if (!this.view) throw new Error("the team is read from the registry: start the server from a developer key, or pass node");
    const g = await this.view.grain(this.slug);
    if (!g) return [];
    const access = accessOf(g);
    const known = await this.knownTeam();
    for (const account of Object.keys(known)) {
      if (onTeam(access, account)) continue;
      await this.setTeamAddress(account, null);
      delete known[account];
    }
    return teamOf(g, known);
  }

  /**
   * Who the member proof a sign-in carried (`grain.login`'s `member`, 12-grains §5.1a) shows is behind the grain key
   * `key` (hex), checked as a request's proof (22-grain-chats §3): for this grain and `key`, unexpired and at most 30
   * days ahead, signed by a key that speaks for its account now (the node is asked only for an account the grain
   * counts), and the account's roles in the registry at the beacon tip. A public grain counts its team alone (its
   * owner, developers and viewers), a private one every member. A team member's proof also says where their chat is,
   * as a request's does. Anyone else, and no proof, get `none`; `SignIns` calls it for each sign-in. Throws
   * `ChatMemberUnchecked` when the node did not answer, and `ChatKeyNotRegistered` once the registry stopped naming the
   * server's key. The log names reasons only, never an account or a key.
   */
  async member(proof: SignedMemberProof | null, key: string): Promise<SignInMember> {
    if (!this.view) throw new Error("members are read from the registry: start the server from a developer key, or pass node");
    if (!/^[0-9a-f]{64}$/.test(key)) throw new TypeError("key: a grain key, 64 lowercase hex digits");
    // A network that does not answer leaves the proof unchecked (the page tries again), never a failure of the
    // server. A registry that stopped naming the server's key is the server's own end, and stays it.
    let judged: JudgedMember;
    try {
      judged = await judgeMember(this.view, this.asked(key, this.now()), proof, () => this.readRecord());
    } catch (e) {
      if (e instanceof ChatKeyNotRegistered) throw e;
      const reason = e instanceof Error ? e.message : String(e);
      this.log("warn", "chat_signin_member_unchecked", { reason });
      throw new ChatMemberUnchecked(reason, e);
    }
    const { member, access } = judged;
    if (member.problem) this.log("info", "chat_signin_member_refused", { reason: member.problem });
    if (member.account === null || access === null) return member;
    if (onTeam(access, member.account)) await this.remember(access, member.account, key);
    this.log("info", "chat_signin_member", { rights: member.rights });
    return member;
  }

  /**
   * Write `card` unasked to each member of the team who plays one of `roles` (by default the owner and the
   * developers): in the app's console, within `CHAT_UNASKED_TEAM_PER_DAY` messages a day each. A member whose wallet has
   * not said hello nor written to the app yet cannot be reached and is skipped, as is one whose day's budget is spent; a
   * send that fails is counted and the others still go. The log says how many, never to whom. Throws for a card out of
   * bounds.
   */
  async notifyTeam(card: Card, options: { roles?: readonly TeamRole[] } = {}): Promise<TeamDelivery> {
    return (await this.toTeam(card, options.roles ?? DEFAULT_TEAM_ROLES)).delivery;
  }

  /** What the registry holds for the grain at the beacon chain's tip (`fresh`: the tip asked now; otherwise cached for a
   *  few seconds): its manifest, version, keys and team; null for an unregistered grain. Throws without a registry to
   *  read (a certified key with no node). */
  async registered(fresh = false): Promise<RegisteredGrain | null> {
    if (!this.view) throw new Error("the registry is read through a node: start the server from a developer key, or pass node");
    return this.view.grain(this.slug, fresh);
  }

  /**
   * Propose the grain's next manifest to the team in the app's console (22-grain-chats §4): a card with `text` and a
   * `Publish` action, which the owner's Saltix shows as **Review and approve** — the publishing sheet, what changes and
   * the PIN —, while the developers (and viewers, with `roles`) see what is proposed. Only a key that speaks for the
   * owner signs a manifest; this is how a developer's change reaches the owner's phone.
   *
   * `update` is the manifest (this grain's, a version above the registry's: owner and owner key are the wallet's to
   * fill in), or its publishing link. It goes as `notifyTeam` sends, within the team's unasked budget; `owner` says
   * whether the owner's console got it. Until it has (the owner's wallet has not said hello nor written to the app yet,
   * or their day's budget is spent), propose again later. Throws for another grain's manifest, one the registry already holds or passed, a
   * card out of bounds, or roles without the owner. Saltix 0.1.51 and older drop such a card.
   *
   * `bundle`: a sealed manifest's bundle, put into the network first (32-images §7.3) on this server key's statement, so
   * the owner approves a version whose bundle the network already holds for a day; a refusal is a `BlobRefused` and
   * nothing is proposed.
   */
  async proposeUpdate(
    update: Manifest | string,
    options: { text?: string; label?: string; roles?: readonly TeamRole[]; bundle?: Uint8Array; replaces?: readonly ChatSent[] } = {},
  ): Promise<UpdateProposal> {
    this.running();
    if (!this.view) throw new Error("an update is proposed against the registry: start the server from a developer key, or pass node");
    if (this.reached) return this.proposeVersion(this.reached, update, options);
    const manifest = typeof update === "string" ? readPublishText(publishTextOf(update)) : update;
    if (manifest.slug !== this.slug) throw new TypeError(`the manifest is ${manifest.slug}'s, not ${this.slug}'s: a chat proposes its own grain's only`);
    const roles = options.roles ?? DEFAULT_TEAM_ROLES;
    if (!roles.includes("owner")) throw new TypeError("roles: the owner approves an update, so the owner is among them");
    const g = await this.view.grain(this.slug, true);
    if (!g || g.retired !== null) throw new Error(`${this.slug} is not a live grain in the registry: nothing to update`);
    if (manifest.version <= g.version) {
      throw new Error(`the registry holds ${this.slug} v${g.version}: propose a version above it (this one is ${manifest.version})`);
    }
    let bundle: UpdateProposal["bundle"];
    if (options.bundle) {
      const hash = namedHash("grain_bundle", options.bundle);
      if (!("sealed" in manifest.entry) || manifest.entry.sealed.bundle !== hash || manifest.entry.sealed.size !== options.bundle.length) {
        throw new TypeError("bundle: not the bundle the manifest names (its hash and size)");
      }
      const statement = signBundleUpload(this.secret, this.chain.genesis, { slug: this.slug, bundle: hash, size: options.bundle.length, at: this.now() });
      if (!this.wallet) throw new Error("a bundle is put through a node's wallet interface: on the Salarium chain an app's bytes are published (grain publish)");
      const put = await putBundle(this.wallet, options.bundle, { upload: statement, log: (level, event, meta) => this.log(level, event, meta) });
      bundle = { hash, pending: put.pending };
    }
    const name = manifest.name.en ?? this.slug;
    const text = options.text ?? `${name} has a new version (${manifest.version}). The owner approves it here.`;
    const card = new Card().text(text).publish(options.label ?? "Review the update", typeof update === "string" ? publishTextOf(update) : manifest);
    const { delivery, owner } = await this.toTeam(card, roles);
    this.log(owner ? "info" : "warn", "chat_update_proposed", {
      version: manifest.version, ...delivery, owner,
      ...(owner ? {} : { hint: "the owner's console did not get it (the owner's wallet has not reached the app yet, or the day's budget is spent): propose it again later" }),
    });
    return { ...delivery, version: manifest.version, owner, ...(bundle ? { bundle } : {}) };
  }

  /**
   * The same for an app of the Salarium chain (22-grain-chats §11; 12-grains §10, *From the app's console, on the
   * chain of names*): `update` is the paired server key's offer of the next package, as its text (`proposedOffer`'s) —
   * what the card carries, and the owner's **Review and approve** opens. The chain's client reads it: it is this
   * app's, of this network, alive and signed by its key, or nothing is sent. The version said is the count above the
   * name's record's; the bytes are `grain publish`'s to bring once the owner confirmed.
   */
  private async proposeVersion(
    reached: Reached, update: Manifest | string,
    options: { text?: string; label?: string; roles?: readonly TeamRole[]; bundle?: Uint8Array; replaces?: readonly ChatSent[] },
  ): Promise<UpdateProposal> {
    if (typeof update !== "string") {
      throw new TypeError("on the Salarium chain a version is proposed by its offer — the text the paired key signed (proposedOffer) —: a manifest alone proposes nothing");
    }
    if (options.bundle) throw new TypeError("bundle: on the Salarium chain an app's bytes are brought by grain publish once its owner confirmed the version");
    const roles = options.roles ?? DEFAULT_TEAM_ROLES;
    if (!roles.includes("owner")) throw new TypeError("roles: the owner approves an update, so the owner is among them");
    let offered;
    try {
      offered = reached.light.publishOfferedByText(update, this.now());
    } catch (e) {
      if (!(e instanceof Refused)) throw e;
      throw new TypeError(`the offer is not one a wallet takes (${e.refusal}): make it anew (grain publish does) and propose that`);
    }
    if (offered.name !== this.slug) throw new TypeError(`the offer is @${offered.name}'s, not @${this.slug}'s: a chat proposes its own app's only`);
    const g = await this.view!.grain(this.slug, true);
    if (!g) throw new Error(`@${this.slug} carries no app the network keeps: nothing to update`);
    const version = g.version + 1;
    const name = offered.manifest.name.en ?? this.slug;
    const card = new Card().text(options.text ?? `${name} has a new version (${version}). The owner approves it here.`).publish(options.label ?? "Review the update", update);
    const { delivery, owner, cards } = await this.toTeam(card, roles, options.replaces);
    this.log(owner ? "info" : "warn", "chat_update_proposed", {
      version, ...delivery, owner,
      ...(owner ? {} : { hint: "the owner's console did not get it (the owner's wallet has not said hello to this server key yet, or the day's budget is spent): propose it again later" }),
    });
    return { ...delivery, version, owner, cards };
  }

  /**
   * Put another computer's pairing offer before the app's owner, in the app's console (22-grain-chats §4, `Pair`;
   * 24-app-studio §3a, *In the app's chat*): a card the owner's Saltix draws in its own words — the server's name,
   * its key, the code to compare — with **Review and connect**, which opens the pairing sheet a scanned code
   * opens. Nothing is scanned: this is how a second computer is paired by an owner who reads on the phone that runs
   * Saltix. `offer` is the offer's link (`salt:grain-pair?o=…`) or its text, as the other computer's `grain pair`
   * shows it; this server's key speaks for the app already, and the offer's does not until the owner names it.
   *
   * The offer is held first to what the owner's wallet holds it to, so that no card is sent that it would refuse:
   * its form, this network and the clock (a `PairingError`), the app — this chat's —, the name's holder, the word
   * under the key that signs the app's documents (`proof`); an app that names the key already has nothing to
   * confirm. It goes to the owner alone, within the team's unasked budget; `owner` says whether the owner's console
   * got it. `replaces`: the cards of an earlier offer of this key, updated in place. Saltix 0.4.24 and older drop
   * such a card: there the link is opened or scanned.
   */
  async offerServerKey(offer: string, options: { text?: string; label?: string; replaces?: readonly ChatSent[] } = {}): Promise<KeyOffered> {
    this.running();
    const reached = this.reached;
    if (reached === null) throw new Error("a server key is offered in the chat of an app of the Salarium chain: a registry's chat has no such card");
    const read = parseOfferText(pairTextOf(offer));
    if (read.slug !== this.slug) throw new TypeError(`the offer is @${read.slug}'s, not @${this.slug}'s: a chat offers its own app's keys only`);
    const { name: network, genesis } = reachedNetwork(reached);
    // Its form, the network and the clock; whose the name is follows, of the chain's record.
    const problem = offerProblem(read, network, genesis, read.owner, this.now());
    if (problem) throw new PairingError(problem);
    const app = await namedApp(reached, this.slug);
    const fingerprint = keyFingerprint(read.key);
    switch (judgeSlug(read, app.record)) {
      case "another_account": throw new PairingError("other_owner");
      case "no_app": throw new Error(`@${this.slug} carries no app the network keeps: nothing to pair with`);
      case "paired_already": throw new TypeError(`@${this.slug} names the key ${fingerprint} already: nothing to confirm`);
      case "own": break;
    }
    if (app.appKey === null || !offerWordHolds(read, reached.light.serverWord(this.slug, `0x${app.appKey}`))) throw new PairingError("proof");
    const called = read.name === "" ? "A computer" : `«${read.name}»`;
    const card = new Card()
      .text(options.text ?? `${called} asks to be connected to ${this.slug}. The owner confirms it here.`)
      .pair(options.label ?? "Review the computer", offerText(read));
    const { delivery, owner, cards } = await this.toTeam(card, ["owner"], options.replaces);
    this.log(owner ? "info" : "warn", "chat_key_offered", {
      key: fingerprint, ...delivery, owner,
      ...(owner ? {} : { hint: "the owner's console did not get it (the owner's wallet has not said hello to this server key yet, or the day's budget is spent): give the owner the offer's link instead" }),
    });
    return { ...delivery, owner, cards, code: offerCodeText(read), fingerprint, expiresAt: read.expiresAt };
  }

  /**
   * What became of a version proposed (12-grains §10, *From the app's console*): each of its `cards` updated in place
   * to `text` with nothing to approve — once the name's record carries the package, that the version is published.
   * A card that cannot be updated — its member's day's budget is spent, its relay is away — is left as it is: its
   * offer ends by itself, and the owner's sheet says of a version already set that there is nothing to do.
   */
  async settleUpdate(cards: readonly ChatSent[], text: string): Promise<number> {
    this.running();
    let settled = 0;
    for (const sent of cards) {
      try {
        await this.replace(sent, new Card().text(text));
        settled++;
      } catch (e) {
        if (e instanceof ChatKeyNotRegistered) throw e;
      }
    }
    this.log("info", "chat_update_settled", { cards: cards.length, settled });
    return settled;
  }

  /** Write `card` unasked to each member who plays one of `roles`: what was sent — a member's card of `replaces`
   *  updated in place, where there is one —, the cards themselves, and whether the owner got it. */
  private async toTeam(
    card: Card, roles: readonly TeamRole[], replaces: readonly ChatSent[] = [],
  ): Promise<{ delivery: TeamDelivery; owner: boolean; cards: ChatSent[] }> {
    this.running();
    if (roles.length === 0 || roles.some((r) => r !== "owner" && r !== "developer" && r !== "viewer")) {
      throw new TypeError(`roles: some of ${["owner", "developer", "viewer"].join(", ")}`);
    }
    const problem = chatMessageBoundsProblem(this.message(card, UNASKED), this.proposed, this.offered);
    if (problem) throw new TypeError(`chat message: ${problem}`);
    // The hellos being taken as this was asked for: their members are reachable, and welcomed, before they are written to.
    await Promise.all([...this.hellos]);
    const result = { ...NO_DELIVERY };
    let owner = false;
    const cards: ChatSent[] = [];
    for (const m of await this.team()) {
      if (!plays(m, roles)) continue;
      if (m.address === null) {
        result.unreachable++;
        continue;
      }
      if (!(await this.store.spend(m.address, this.now(), CHAT_UNASKED_TEAM_PER_DAY))) {
        result.spent++;
        continue;
      }
      try {
        const earlier = replaces.find((sent) => sent.user === m.address);
        cards.push(await this.send(m.address, card, earlier ? { ...UNASKED, replaces: earlier.id } : UNASKED));
        result.sent++;
        if (m.owner) owner = true;
      } catch (e) {
        if (e instanceof ChatKeyNotRegistered) throw e;
        result.failed++;
      }
    }
    this.log(result.failed > 0 || (result.sent === 0 && result.unreachable > 0) ? "warn" : "info", "chat_team_notified", {
      ...result, ...(result.sent === 0 && result.unreachable > 0
        ? { hint: "no one on the team has reached the app yet: it reaches each member once their wallet says hello or they write to it" }
        : {}),
    });
    return { delivery: result, owner, cards };
  }

  /**
   * Report `error` to the team (`notifyTeam`, by default the owner and the developers) as a card made for an AI agent
   * to read: a `failed` status with the error, fields for where it happened (the command, the request, your app's
   * version, the time in UTC, the context's further keys), and the stack. Developer keys, hex of 64 characters or
   * more, the server secret and the options' `redact` are scrubbed out first. The same error (name, message and top
   * frame) is reported once an hour: the ones in between are counted, and the count goes in the next card, or within
   * 10 minutes after the hour (`flushReports`). It never throws: what it could not do goes to the log.
   */
  async report(error: unknown, options: { context?: ReportContext; roles?: readonly TeamRole[] } = {}): Promise<ReportOutcome> {
    try {
      const now = this.now();
      const facts = errorFacts(error, this.redactions);
      const key = errorFingerprint(facts);
      const known = this.folding.get(key);
      if (known && now >= known.sentAt && now - known.sentAt < REPORT_FOLD_MS) {
        known.folded++;
        known.context = options.context;
        known.roles = options.roles;
        this.log("info", "chat_error_folded", { times: known.folded });
        return { folded: true, ...NO_DELIVERY };
      }
      const folded = known && known.folded > 0 ? { times: known.folded + 1, since: known.sentAt } : null;
      this.folding.delete(key);
      if (this.folding.size >= MAX_FOLDING) this.folding.delete(this.folding.keys().next().value!);
      this.folding.set(key, { facts, sentAt: now, folded: 0, context: options.context, roles: options.roles });
      const delivery = await this.notifyTeam(this.errorCard(facts, options.context, folded, now), { roles: options.roles });
      this.log("info", "chat_error_reported", { ...delivery });
      return { folded: false, ...delivery };
    } catch (e) {
      this.log("warn", "chat_report_failed", { reason: scrubSecrets((e as Error).message, this.redactions) });
      return { folded: false, ...NO_DELIVERY };
    }
  }

  /** Send the counts of errors folded within an hour that has passed, one card each: how many reports it sent. The
   *  server does it every 10 minutes; call it before stopping to lose none. */
  async flushReports(): Promise<number> {
    const now = this.now();
    let cards = 0;
    for (const [key, r] of [...this.folding]) {
      if (now >= r.sentAt && now - r.sentAt < REPORT_FOLD_MS) continue;
      if (r.folded === 0) {
        this.folding.delete(key);
        continue;
      }
      const card = this.errorCard(r.facts, r.context, { times: r.folded, since: r.sentAt }, now);
      this.folding.set(key, { ...r, sentAt: now, folded: 0 });
      try {
        await this.notifyTeam(card, { roles: r.roles });
        cards++;
      } catch (e) {
        this.log("warn", "chat_report_failed", { reason: scrubSecrets((e as Error).message, this.redactions) });
      }
    }
    return cards;
  }

  private errorCard(facts: ErrorFacts, context: ReportContext | undefined, folded: { times: number; since: number } | null, at: number): Card {
    const version = context?.version ?? this.options.version;
    return reportCard(facts, {
      slug: this.slug, at, specVersion: this.signed.spec.version, folded, extra: this.redactions,
      context: { ...context, ...(version !== undefined ? { version } : {}) },
    });
  }

  /** A handler's error to the team, unless the options turn it off or there is no registry to find the team in. */
  private reportHandlerError(e: unknown, ask: ChatAsk): void {
    if (this.options.reportErrors === false || !this.view) return;
    void this.report(e, { context: { command: ask.command ? `/${ask.command}` : "(text)", request: ask.request.id } });
  }

  private async knownTeam(): Promise<Record<string, string>> {
    return this.store.team ? { ...(await this.store.team()) } : Object.fromEntries(this.teamMemory);
  }

  private async setTeamAddress(account: string, address: string | null): Promise<void> {
    if (this.store.setTeam) await this.store.setTeam(account, address);
    else if (address === null) this.teamMemory.delete(account);
    else this.teamMemory.set(account, address);
  }

  /** Keep where `account`'s chat is, on the team of `access`: the address of the grain key its proof showed. One it did
   *  not keep is told to `onTeamReachable`. */
  private remember(access: GrainAccess, account: string, key: string): Promise<void> {
    const kept = this.remembering.then(() => this.keepAddress(access, account, key));
    this.remembering = kept.catch(() => {});
    return kept;
  }

  private async keepAddress(access: GrainAccess, account: string, key: string): Promise<void> {
    const address = this.userAddress(key);
    if ((await this.knownTeam())[account] === address) return;
    await this.setTeamAddress(account, address);
    this.log("info", "chat_team_reachable", {});
    try {
      this.options.onTeamReachable?.({ account, owner: account === access.owner, roles: rolesOf(access, account), address });
    } catch (e) {
      this.log("warn", "chat_team_reachable_failed", { reason: (e as Error).message });
    }
  }

  /**
   * The team member whose proof `check` carries, remembered with their address; null when it carries none that checks
   * for an account on the team. A proof from anyone else costs the node nothing; a node that does not answer leaves the
   * proof unread, and refuses nothing.
   */
  private async learnTeam(access: GrainAccess, check: { key: string; proof: SignedMemberProof | null; now: number }): Promise<string | null> {
    const proof = check.proof;
    if (!proof) return null;
    const account = proof.proof.account;
    const asked = this.asked(check.key, check.now);
    if (!onTeam(access, account) || !(await this.view!.holds(proof, asked))) {
      this.log("info", "chat_team_proof_ignored", { reason: onTeam(access, account) ? "proof" : "not_team" });
      return null;
    }
    let speaks;
    try {
      speaks = await this.view!.speaks(proof, asked);
    } catch (e) {
      this.log("warn", "chat_team_unchecked", { reason: chainWords(e).message });
      return null;
    }
    if (!speaks) {
      this.log("info", "chat_team_proof_ignored", { reason: "signer" });
      return null;
    }
    await this.remember(access, account, check.key);
    return account;
  }

  /** What a member's proof is asked of the view for the key `key` at `now`. */
  private asked(key: string, now: number): ProofAsked {
    return { genesis: this.chain.genesis, slug: this.slug, key, now };
  }

  /** An address of a user in the grain, from it or from the grain key (hex). */
  private userAddress(user: string): string {
    if (/^[0-9a-f]{64}$/.test(user)) return encodeAddress(this.chain.network, accountId(fromHex(user, 32)));
    const decoded = decodeAddress(user);
    if (!decoded || decoded.kind !== 0 || decoded.network !== this.chain.network) throw new TypeError("a user is a personal address of this network, or a grain key in hex");
    return user;
  }

  /** Forget what the numbers no longer cover, publish them when an hour has passed, forget who was sent them a day ago. */
  private async sweep(): Promise<void> {
    const now = this.now();
    for (const [user, at] of this.statsSent) if (now - at >= DAY_MS || at > now) this.statsSent.delete(user);
    for (const [key, at] of this.welcomed) if (now - at >= WELCOME_EVERY_MS || at > now) this.welcomed.delete(key);
    for (const [key, at] of this.specAsked) if (now - at >= ASK_EVERY_MS || at > now) this.specAsked.delete(key);
    try {
      await this.publishStats();
    } catch (e) {
      this.log("warn", "chat_stats_failed", { reason: (e as Error).message });
    }
    if (!this.stopReason) await this.flushReports();
  }

  /**
   * Whether the request's sender may use the grain (24-app-studio §2a): anyone in a public grain; in a private one a
   * member whose proof `admits` takes. A grain the registry does not hold, or a server without a node, is public. Either
   * way, a proof from the grain's team says where that member's chat is (§4): a public grain knows its team, and only
   * its team.
   */
  /** Whether the grain key `key` (hex) may use the app, by the member's proof it sent (`proof`): anyone in a public app
   *  — a team member's proof teaching the server where that member is —, a member by its proof in a private one. What
   *  a request is judged by, and an ask for the spec (22-grain-chats §11). */
  private async admit(key: string, proof: SignedMemberProof | null, now: number): Promise<{ member: ChatMember | null } | { refused: MemberProblem }> {
    if (!this.view) return { member: null };
    const g = await this.readRecord();
    if (!g) return { member: null };
    const access = accessOf(g);
    const check = { key, proof, now };
    if (access.public) {
      const account = await this.learnTeam(access, check);
      return { member: account === null ? null : { account, roles: rolesOf(access, account) } };
    }
    // A private app: the proof for this app and the request's key, alive, signed — each with nothing read —, from an
    // account that may use the app; only then is the network asked whether its key speaks for the account.
    const asked = this.asked(key, now);
    const problem: MemberProblem | null = !proof ? "missing"
      : proof.proof.slug !== this.slug || proof.proof.grain_key !== key ? "mismatch"
      : !memberProofTimely(proof.proof.expires_at, now) ? "expired"
      : !(await this.view.holds(proof, asked)) ? "signature"
      : !mayUse(access, proof.proof.account) ? "not_member"
      : (await this.view.speaks(proof, asked)) ? null : "signer";
    if (problem) {
      // A viewer is on the team, though it does not use a private grain: its console still gets reports.
      if (problem === "not_member") await this.learnTeam(access, check);
      return { refused: problem };
    }
    const account = proof!.proof.account;
    if (onTeam(access, account)) await this.remember(access, account, key);
    return { member: { account, roles: rolesOf(access, account) } };
  }

  /** The grain's registry record at the beacon tip (cached per tip), judged: once it no longer names the key the server
   *  stops (and this throws `ChatKeyNotRegistered`), and whether the numbers are published follows the grain's access. */
  private async readRecord(): Promise<RegisteredGrain | null> {
    this.record = await this.view!.grain(this.slug);
    if (this.judgeKey()) throw new ChatKeyNotRegistered(this.stopReason!, this.slug, this.reached !== null);
    this.judgeAccess();
    return this.record;
  }

  /** Whether one more hello may be checked against the registry and the node this minute (`helloChecksPerMinute`). The
   *  first one past the cap in a minute is logged, not each. */
  private helloCheck(now: number): boolean {
    const w = this.helloWindow;
    if (now - w.start >= MINUTE_MS || now < w.start) {
      w.start = now;
      w.checks = 0;
      w.dropped = 0;
    }
    if (w.checks < this.helloCap) {
      w.checks++;
      return true;
    }
    if (w.dropped++ === 0) {
      this.log("warn", "chat_hello_busy", {
        limit: this.helloCap, hint: "more hellos this minute than the server checks against its node: the rest are dropped, and their wallets try again later",
      });
    }
    return false;
  }

  /**
   * A hello (22-grain-chats §3a): an account on the grain's team introduces itself to its own app. It is taken only if it
   * is for this grain, came from its key's address, is signed, timely (5 minutes ahead, 7 days behind) and carries a
   * proof for this grain and its key, signed by a key that speaks for the account now, from the owner, a developer or a
   * viewer, by the registry at the beacon tip. Then the member's address is kept, as a request's proof keeps it, and a
   * welcome names the hello, at most once an hour per key (a hello within the hour is taken and not answered). Anything
   * else gets no answer at all, and its frame is acked. A hello runs no handler and is not a request: it counts in no
   * number, budget or request memory. The log names reasons only, never an account, a key or an address.
   */
  private async onHello(signed: SignedChatHello, f: RelayFrame): Promise<void> {
    const now = this.now();
    const drop = (reason: string): void => {
      this.log("info", "chat_hello_dropped", { reason });
      f.ack();
    };
    const problem = chatHelloProblem(signed, { chain: this.chain, slug: this.slug, from: f.from, now });
    if (problem) return drop(problem);
    if (!this.view) return drop("no_registry");
    const proof = signed.hello.member;
    // A proof that does not hold for this grain and the hello's key, or whose signature fails, is refused whatever the
    // registry says: it costs the node nothing, and neither does anything past the minute's cap.
    const asked = this.asked(signed.key, now);
    if (!(await this.view.holds(proof, asked))) return drop("proof");
    if (!this.helloCheck(now)) return f.ack();
    const account = proof.proof.account;
    let access: GrainAccess;
    let speaks;
    try {
      const g = await this.readRecord();
      if (!g) return drop("unregistered");
      access = accessOf(g);
      if (!onTeam(access, account)) return drop("not_team");
      speaks = await this.view.speaks(proof, asked);
    } catch (e) {
      // Stopped: the frame stays in the mailbox, unanswered by this key.
      if (e instanceof ChatKeyNotRegistered) return;
      this.log("warn", "chat_hello_unchecked", { reason: chainWords(e).message });
      f.ack();
      return;
    }
    if (!speaks) return drop("member:signer");
    await this.remember(access, account, signed.key);
    // A welcome under an expired certificate is one no wallet takes: the address is kept, and nothing is sent.
    if (this.certificate && this.certificate.expires_at <= now) {
      this.log("warn", "chat_hello_unwelcomed", { reason: "cert_expired", hint: "issue a new certificate (grain cert) and pass it to setCert" });
      f.ack();
      return;
    }
    const last = this.welcomed.get(signed.key);
    if (last !== undefined && now >= last && now - last < WELCOME_EVERY_MS) {
      this.log("info", "chat_hello_repeated", {});
      f.ack();
      return;
    }
    // Reserved before it goes, so that a copy of the hello meanwhile is within the hour.
    if (this.welcomed.size >= MAX_WELCOMED) this.welcomed.delete(this.welcomed.keys().next().value!);
    this.welcomed.set(signed.key, now);
    try {
      const welcome = signChatWelcome({ slug: this.slug, hello: signed.hello.id, at: now }, this.secret, this.chain.genesis, this.certificate);
      await this.deliver(f.from, encodeChatFrame({ welcome }));
    } catch (e) {
      // Not welcomed: the frame stays in the mailbox and comes again.
      if (this.welcomed.get(signed.key) === now) this.welcomed.delete(signed.key);
      throw e;
    }
    this.log("info", "chat_hello_welcomed", {});
    f.ack();
  }

  /**
   * A user's ask for the spec (22-grain-chats §11, *A user's chat*): checked as a hello is — for this app, from its
   * key's address, signed, timely —, the asker admitted as a request's sender is — anyone in a public app, a member
   * by its proof in a private one —, and answered with the spec this server serves (`pushSpec`), once an hour a grain
   * key at the most. An app of a registry has no ask, and a server that serves the console alone no spec to give:
   * neither answers. The log says why, never who.
   */
  private async onSpecAsk(signed: SignedChatSpecAsk, f: RelayFrame): Promise<void> {
    const now = this.now();
    const drop = (reason: string): void => {
      this.log("info", "chat_ask_dropped", { reason });
      f.ack();
    };
    const problem = chatSpecAskProblem(signed, { chain: this.chain, slug: this.slug, from: f.from, now });
    if (problem) return drop(problem);
    if (this.reached === null) return drop("registry");
    if (this.consoleAlone) return drop("console_alone");
    const last = this.specAsked.get(signed.key);
    if (last !== undefined && now >= last && now - last < ASK_EVERY_MS) return drop("repeated");
    let admitted;
    try {
      admitted = await this.admit(signed.key, signed.ask.member, now);
    } catch (e) {
      // Stopped: the frame stays in the mailbox, unanswered by this key.
      if (e instanceof ChatKeyNotRegistered) return;
      this.log("warn", "chat_ask_unchecked", { reason: chainWords(e).message });
      f.ack();
      return;
    }
    if ("refused" in admitted) return drop(`member:${admitted.refused}`);
    // Reserved before it goes, so that a copy of the ask meanwhile is within the hour.
    if (this.specAsked.size >= MAX_WELCOMED) this.specAsked.delete(this.specAsked.keys().next().value!);
    this.specAsked.set(signed.key, now);
    try {
      await this.pushSpec(f.from);
    } catch (e) {
      // Not answered: the frame stays in the mailbox and comes again.
      if (this.specAsked.get(signed.key) === now) this.specAsked.delete(signed.key);
      throw e;
    }
    this.log("info", "chat_ask_answered", {});
    f.ack();
  }

  private async onFrame(f: RelayFrame): Promise<void> {
    if (this.stopReason) return;
    let frame;
    try {
      frame = decodeChatFrame(f.payload);
    } catch {
      const chat = CHAT_FRAME_MAGIC.every((b, i) => f.payload[i] === b);
      this.log("warn", chat ? "chat_frame_malformed" : "chat_frame_other", { bytes: f.payload.length });
      f.ack();
      return;
    }
    // A hello is no request: it is taken (or not) on its own, and never reaches a handler, the numbers or a budget.
    if ("hello" in frame) {
      const taken = this.onHello(frame.hello, f);
      const over: Promise<void> = taken.then(() => {}, () => {}).then(() => { this.hellos.delete(over); });
      this.hellos.add(over);
      return taken;
    }
    if ("ask" in frame) return this.onSpecAsk(frame.ask, f);
    if (!("request" in frame)) {
      this.log("warn", "chat_frame_dropped", { kind: Object.keys(frame)[0] });
      f.ack();
      return;
    }
    // A server with no spec serves the console alone: a request is the app's own program's to answer, so it is left
    // where it is kept — neither answered nor acknowledged by this connection, which may be a command's of a moment.
    if (this.consoleAlone) {
      this.log("info", "chat_request_left", {});
      return;
    }
    const signed = frame.request;
    const now = this.now();
    const problem = chatRequestProblem(signed, { chain: this.chain, spec: this.signed.spec, from: f.from, now });
    // Not from its key, not signed, not alive, or another grain's: nobody to answer, or nobody waiting.
    if (problem === "sender" || problem === "signature" || problem === "time" || problem === "slug") {
      this.log("warn", "chat_request_dropped", { reason: problem });
      f.ack();
      return;
    }
    const k = `${signed.key}:${signed.request.id}`;
    const pending = this.inflight.get(k);
    if (pending) {
      pending.push(f.ack); // the same request again while it is answered: it leaves the mailbox with the answer
      return;
    }
    const acks = [f.ack];
    this.inflight.set(k, acks);
    let taken = false;
    let ask: ChatAsk | null = null;
    try {
      if (!(await this.store.take(f.from, signed.request.id, signed.request.expires_at, now))) {
        this.log("info", "chat_request_repeated", {});
        acks.forEach((ack) => ack());
        return;
      }
      taken = true;
      let admitted;
      try {
        admitted = await this.admit(signed.key, signed.request.member, now);
      } catch (e) {
        if (e instanceof ChatKeyNotRegistered) {
          // Stopped: the frame stays in the mailbox, unanswered by this key.
          await this.store.forget(f.from, signed.request.id);
          taken = false;
          return;
        }
        this.log("warn", "chat_member_unchecked", { reason: chainWords(e).message });
        ask = new ChatAsk(this, f.from, signed);
        await ask.fail("This app could not check its members just now. Try again in a minute.");
        acks.forEach((ack) => ack());
        return;
      }
      if ("refused" in admitted) {
        // A refusal and nothing more: no command runs, no spec or file is sent.
        this.log("info", "chat_request_refused", { command: signed.request.command || "(text)", reason: `member:${admitted.refused}` });
        ask = new ChatAsk(this, f.from, signed);
        await ask.refuse(MEMBER_REFUSALS[admitted.refused]);
        acks.forEach((ack) => ack());
        return;
      }
      await (this.store.seen ? this.store.seen(f.from, now) : this.window.seen(f.from, now));
      const sent = await this.store.specSent(f.from);
      if (sent === null || sent < this.signed.spec.version) await this.pushSpec(f.from);
      await this.pushStats(f.from, now);
      ask = new ChatAsk(this, f.from, signed, admitted.member);
      await this.answer(ask, problem);
      acks.forEach((ack) => ack());
    } catch (e) {
      // Not answered: the frame stays in the mailbox and comes again, to be taken again. Answered (a later step
      // failed): it is done.
      if (ask?.answered) acks.forEach((ack) => ack());
      else if (taken) await this.store.forget(f.from, signed.request.id);
      throw e;
    } finally {
      this.inflight.delete(k);
    }
  }

  /** The numbers to `user`, at most once a day (`ChatFrame::Stats`): a chat-only grain's users have no other way. */
  private async pushStats(user: string, now: number): Promise<void> {
    if (!this.stats) return;
    const last = this.statsSent.get(user);
    if (last !== undefined && now - last < DAY_MS && now >= last) return;
    await this.deliver(user, encodeChatFrame({ stats: this.stats }));
    this.statsSent.set(user, now);
  }

  private async answer(ask: ChatAsk, problem: string | null): Promise<void> {
    const started = this.now();
    const command = ask.command || "(text)";
    if (problem) {
      this.log("info", "chat_request_refused", { command, reason: problem });
      await ask.refuse(refusalText(problem));
      return;
    }
    const handler = ask.command === "" ? this.textHandler : this.handlers.get(ask.command);
    if (!handler) {
      this.log("warn", "chat_request_refused", { command, reason: "no_handler" });
      await ask.refuse(ask.command === "" ? "This chat takes its commands, not text." : "This command is not served yet.");
      return;
    }
    try {
      const result = await handler(ask);
      if (result instanceof Card && !ask.answered) await ask.answer(result);
      else if (!ask.answered) this.log("warn", "chat_unanswered", { command });
    } catch (e) {
      if (e instanceof ChatRefusal && !ask.answered) {
        await ask.refuse(e.message.slice(0, 200));
        this.log("info", "chat_request_refused", { command, reason: "handler" });
        return;
      }
      const reason = scrubSecrets(e instanceof Error ? e.message : String(e), this.redactions);
      this.log("error", "chat_handler_failed", { command, reason, ...(ask.answered ? { after: "answer" } : {}) });
      this.reportHandlerError(e, ask);
      if (!ask.answered) await ask.answer(new Card().status("failed", "Something went wrong. Try again later."));
      return;
    }
    this.log("info", "chat_request", { command, ms: this.now() - started });
  }
}

function refusalText(problem: string): string {
  if (problem === "unknown_command") return "This chat has no such command. Its list may have changed: pick one again.";
  if (problem.startsWith("argument:")) return `"${problem.slice(9).slice(0, 24)}" is missing or not a value this command takes.`;
  return "This request does not fit the chat's commands.";
}

/** The response that serves `doc` at `/.well-known/salarium-grain-chat` in any HTTP framework: status, headers, body. */
export function chatDocumentResponse(doc: ChatDocument): { status: number; headers: Record<string, string>; body: string } {
  return {
    status: 200,
    headers: { "content-type": "application/json", "cache-control": "max-age=300", "access-control-allow-origin": "*" },
    body: JSON.stringify(doc),
  };
}

/** Answer a `GET` of `CHAT_DOCUMENT_PATH` in a Node `http` server with `doc`: true when it was that request. */
export function serveChatDocument(req: IncomingMessage, res: ServerResponse, doc: ChatDocument | (() => ChatDocument)): boolean {
  const path = (req.url ?? "").split("?")[0];
  if (path !== CHAT_DOCUMENT_PATH || (req.method !== "GET" && req.method !== "HEAD")) return false;
  const r = chatDocumentResponse(typeof doc === "function" ? doc() : doc);
  res.writeHead(r.status, r.headers).end(req.method === "HEAD" ? undefined : r.body);
  return true;
}
