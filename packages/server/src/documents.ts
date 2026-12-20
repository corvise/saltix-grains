// An app's documents on the Salarium chain (Saltix 54-apps §6, §6.1): what an app says of itself off the chain — the
// server keys that speak for it, who may use it — in documents the key its manifest names signs, which the nodes that
// keep its package keep with it. The chain's own client makes each one of its signer's words and holds it to its
// kind's rules as every reader does, so that nothing is signed and brought that says nothing; this module signs it —
// with a key that never leaves its caller — and brings it through the relay that reads. It holds no rule of the chain.
import { ed25519 } from "@noble/curves/ed25519";
import { Refused, type AppHolds, type AppSaid, type DocumentForm, type Hex, type OpenedApp } from "@salarium/client";
import { fromBase64, toHex } from "./bytes.js";
import type { Reached } from "./chain.js";
import type { NameRecord } from "./pairing.js";

/** The two kinds every host of an app's program reads (54-apps §6.1). */
export const SERVER_KEYS = 1;
export const ACCESS = 2;

/** Every kind of document an app has (54-apps §6): what whoever carries an app's documents asks for. */
export const DOCUMENT_KINDS: readonly number[] = [1, 2, 3, 4, 5];

/** Why an app's document was not brought: the name carries no app the network keeps (`no_app`); its manifest names
 *  no key, or another than the one that signs (`no_key`, `not_its_key`); the body breaks a rule of its kind, said
 *  before anything is signed (`form`); the count is not above the one the keepers hold (`stale`); its time is past
 *  (`lapsed`); or no keeper took it within the wait (`not_kept`). */
export type DocumentProblem = "no_app" | "no_key" | "not_its_key" | "form" | "stale" | "lapsed" | "not_kept";

export class DocumentRefused extends Error {
  constructor(readonly why: DocumentProblem, readonly detail = "") {
    super(`the app's document was not brought: ${why}${detail === "" ? "" : ` (${detail})`}`);
    this.name = "DocumentRefused";
  }
}

/** A document of an app as a read of it left one: its kind, its count, the slot it says nothing after (0: none),
 *  whether that is past, and its signed bytes. */
export interface AppDocument {
  kind: number;
  count: bigint;
  until: number;
  lapsed: boolean;
  signed: Hex;
}

/** Where an app's documents stand: its package, the key its manifest names for them, the chain's clock as the read
 *  proved it, the documents of the kinds asked, what the two kinds every host reads say by the client's one reading
 *  (null where they were not both asked), and what the read left its reader to hand its next one. */
export interface AppDocuments {
  package: string;
  appKey: string | null;
  slot: number;
  documents: AppDocument[];
  said: AppSaid | null;
  holds: AppHolds;
}

const bare = (hex: string): string => hex.replace(/^0x/, "").toLowerCase();

/**
 * What a reader holds of an app after a read of it, to hand its next one (58-node-interface §5.7): the manifest as
 * the read gave it; of the blobs the manifest names — its icon, its bundle —, those the reader held before or the
 * read brought, so that a next version that keeps a blob finds it held and one it names no more is let go; and the
 * documents as the task left them, so that a relay hands this reader no older one. Where the name carries no app
 * now, what was held stands: the task read no document, which is not a document withdrawn.
 */
export function heldOf(opened: OpenedApp, before: AppHolds): AppHolds {
  if (opened.app === null || opened.manifest === null) return before;
  const { icon, entry } = opened.manifest;
  const named = [icon?.hash, typeof entry === "object" && "sealed" in entry ? entry.sealed.bundle.hash : undefined].filter((hash) => hash !== undefined);
  const here = new Set([...(before.blobs ?? []), ...opened.blobs.map((blob) => blob.hash)].map(bare));
  return {
    manifest: opened.manifest.bytes,
    blobs: named.filter((hash) => here.has(bare(hash))),
    documents: opened.documents.map((left) => left.signed),
  };
}

/**
 * Where the documents of the app `name` names stand, by a proven read of its record: asked before a document is
 * made, since a document's count is one above the count its kind stands at, and its end is counted from the chain's
 * clock. `holds` is what the asker holds of the app: what an earlier read left (`AppDocuments.holds`) — the manifest
 * and the blobs, so that the app's bytes are not fetched for a question of its documents, and the documents, so that
 * a relay hands no older one than was taken —, or what its publisher made (a package's manifest and its blobs'
 * hashes) with any documents it carries: the client leaves, of each kind, the highest count the manifest's key
 * signed among them and the keepers'. `kinds` is the two every host reads unless told (`DOCUMENT_KINDS`: all).
 * Throws `DocumentRefused` `no_app` where the name carries no app the network keeps.
 */
export async function standingOf(
  reached: Reached, name: string, holds: AppHolds = {}, kinds: readonly number[] = [SERVER_KEYS, ACCESS],
): Promise<AppDocuments> {
  const opened = await reached.run((chain) => chain.app(name, { kinds: [...kinds], holds }));
  if (opened.app === null || opened.manifest === null) throw new DocumentRefused("no_app");
  return {
    package: bare(opened.app.package),
    appKey: opened.manifest.app_key === null ? null : bare(opened.manifest.app_key),
    slot: opened.slot,
    documents: opened.documents.map((left) => ({ kind: left.kind, count: BigInt(left.count), until: Number(left.until), lapsed: left.lapsed, signed: left.signed })),
    said: opened.said,
    holds: heldOf(opened, holds),
  };
}

/** A name as whoever pairs a server with its app, or proposes its next package, reads it: its record — who holds
 *  it, whether it carries an app, the server keys the app's document names; null where nobody holds the name —,
 *  the package it carries (64 hex; null where it carries no app), the key that signs the app's documents (null
 *  where the name carries no app, or its package names none), what the app says of itself, and what the read left
 *  its reader to hand its next one. */
export interface NamedApp {
  record: NameRecord | null;
  /** The name's issue (54-apps §10.2), decimal: what a person's keys in the app are kept by; null where nobody holds it,
   *  or where the record the client shows says none. */
  issued: string | null;
  /** Whether the app's document of kind 2 opens it to all (or it has none); null where the name carries no app. */
  open: boolean | null;
  package: string | null;
  appKey: string | null;
  /** What the app says of itself, as the manifest its name carries has it; null where the name carries no app. */
  words: AppOwnWords | null;
  holds: AppHolds;
}

/**
 * What an app says of itself in its manifest (54-apps §4.1): its names and descriptions by language, and the
 * hash of its icon's blob (64 hex; null where it has none). What a project takes for its own words once it is
 * paired with an app its owner made in Saltix, so that a version from the computer changes them only where its
 * developer did.
 */
export interface AppOwnWords {
  name: Record<string, string>;
  description: Record<string, string>;
  icon: string | null;
}

/**
 * What the chain says of `name` to whoever pairs a server with its app (Saltix 24-app-studio §3a, *Version 3*), by
 * one proven read: unlike `standingOf`, a name that carries no app is an answer — nobody's, or its holder's with
 * none under it —, since a server's offer is refused by which of the two it is. The server keys are what the app's
 * document of them says by the client's one reading: none where none speaks.
 */
export async function namedApp(reached: Reached, name: string, holds: AppHolds = {}): Promise<NamedApp> {
  const { opened, before } = await openedHolding(reached, name, holds);
  const held = opened.record as { owner: string; issued?: unknown } | null;
  const carries = opened.app !== null && opened.manifest !== null;
  return {
    record: held === null ? null : { owner: bare(held.owner), carries, servers: carries ? (opened.said?.servers?.keys ?? []).map(bare) : [] },
    issued: held === null ? null : issuedOf(held.issued),
    open: carries ? (opened.said?.access?.public ?? true) : null,
    package: carries ? bare(opened.app!.package) : null,
    appKey: !carries || opened.manifest!.app_key === null ? null : bare(opened.manifest!.app_key),
    words: carries ? ownWords(opened.manifest!) : null,
    holds: heldOf(opened, before),
  };
}

/** A record's issue in decimal, or null where it says none a reader can take. */
const issuedOf = (issued: unknown): string | null =>
  typeof issued === "string" && /^(0|[1-9][0-9]{0,19})$/.test(issued) ? issued : typeof issued === "number" && Number.isSafeInteger(issued) && issued >= 0 ? String(issued) : null;

const ownWords = (manifest: NonNullable<OpenedApp["manifest"]>): AppOwnWords => ({
  name: { ...manifest.name },
  description: { ...manifest.description },
  icon: manifest.icon === null ? null : bare(manifest.icon.hash),
});

/**
 * The bytes of the icon the app `name` carries, by its blob's hash `icon` (`AppOwnWords.icon`): the PNG as the app's
 * keepers hold it, which the chain's own client held to that hash as it read it. For a project that takes its
 * app's icon for its own file. `holds` is what the asker holds of the app, the icon left out of it so that this
 * read brings it. Null where the app names another icon now, or none: its words were read before it changed.
 */
export async function carriedIcon(reached: Reached, name: string, icon: string, holds: AppHolds = {}): Promise<Uint8Array | null> {
  const asked = bare(icon);
  const { opened } = await openedHolding(reached, name, { ...holds, blobs: (holds.blobs ?? []).filter((hash) => bare(hash) !== asked) });
  const blob = opened.blobs.find((each) => each.kind === "icon" && bare(each.hash) === asked);
  return blob === undefined ? null : fromBase64(blob.bytes);
}

/**
 * The app `name` names as the client's task reads it, both kinds every host reads asked, by a reader that kept
 * `holds` of it between its runs: what the client will not take of what was kept — a file changed under its reader
 * — is let go, and the app is read whole. A reader never stands on what it kept; `before` is what the read was
 * handed in the end, for `heldOf`.
 */
export async function openedHolding(reached: Reached, name: string, holds: AppHolds): Promise<{ opened: OpenedApp; before: AppHolds }> {
  const read = (held: AppHolds) => reached.run((chain) => chain.app(name, { kinds: [SERVER_KEYS, ACCESS], holds: held }));
  try {
    return { opened: await read(holds), before: holds };
  } catch (error) {
    if (!(error instanceof Refused && error.refusal === "holds") || Object.keys(holds).length === 0) throw error;
    return { opened: await read({}), before: {} };
  }
}

/** The count a new document of `kind` takes: one above the count its kind stands at, the first where none does. */
export const nextCount = (standing: AppDocuments, kind: number): bigint =>
  (standing.documents.find((each) => each.kind === kind)?.count ?? 0n) + 1n;

/**
 * A server key's word that it serves the app `name` while `appKey` (hex) signs the app's documents (54-apps §6.1):
 * its own signature of what the client says a server key signs. A key is named in an app's document only with this,
 * so no app names a key whose holder did not give it.
 */
export function serverWord(reached: Reached, name: string, appKey: string, serverSecret: Uint8Array): { key: Hex; proof: Hex } {
  const message = reached.light.serverWord(name, `0x${bare(appKey)}`);
  return {
    key: `0x${toHex(ed25519.getPublicKey(serverSecret))}`,
    proof: `0x${toHex(ed25519.sign(Buffer.from(message.slice(2), "hex"), serverSecret))}`,
  };
}

export interface DocumentWait {
  /** How long a keeper is waited for (a relay answers `503` while none has taken it): two minutes unless told. */
  waitMs?: number;
  now?: () => number;
  rest?: (ms: number) => Promise<void>;
}

/**
 * A signed document brought, through the relay that reads, to the keepers of the package `pack` (64 hex) the name
 * carries, until one keeps it: `kept`, or `held` where the keepers hold that count or a later one of its kind
 * already. Whoever brings a package brings its documents with it (54-apps §6): a keeper keeps them with the package,
 * and lets them go with it — what stood is read by the chain's client (`standingOf`, every kind asked), never off a
 * relay's answer here. Throws `DocumentRefused` by what the keepers say: `not_its_key`, `lapsed`, `form`, and
 * `not_kept` where none took it within the wait.
 */
export async function bringDocument(
  reached: Reached, name: string, pack: string, signed: Hex, options: DocumentWait = {},
): Promise<"kept" | "held"> {
  const now = options.now ?? Date.now;
  const rest = options.rest ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const deadline = now() + (options.waitMs ?? 120_000);
  const body = Buffer.from(signed.slice(2), "hex");
  for (;;) {
    const answer = await reached.ask("PUT", `/_app/${name}/${bare(pack)}/document`, body);
    switch (answer.status) {
      case 200: return "kept";
      case 409: return "held";
      case 403: throw new DocumentRefused("not_its_key");
      case 410: throw new DocumentRefused("lapsed");
      case 400: throw new DocumentRefused("form", "the relay read no document of a kind it keeps");
      // No keeper has it yet (503), the relay's node has not the record's block yet (404), or too many were asked
      // (429): brought again within the wait.
      case 404: case 429: case 503: break;
      default: throw new DocumentRefused("not_kept", `status ${answer.status}`);
    }
    if (now() >= deadline) throw new DocumentRefused("not_kept", `status ${answer.status}`);
    await rest(2_000);
  }
}

/**
 * `said` made into the app's next document of its kind, signed by the app's key `appSecret` and brought through the
 * relay that reads, until a keeper keeps it: its kind, the count it was kept at, and its signed bytes — its
 * publisher's to carry to the app's next package. `until` is the slot it says nothing after — a server keys'
 * document is signed for days and signed again, so that a key withdrawn does not outlive its withdrawal at a node
 * that fell behind —, none where it names none.
 *
 * Refused before anything is signed where the app's manifest names no key or another than `appSecret`'s, and where
 * the body breaks a rule of its kind; after, by what the keepers say (`DocumentRefused`): `stale` where they hold
 * that count or a later one.
 */
export async function putDocument(
  reached: Reached, name: string, standing: AppDocuments, appSecret: Uint8Array,
  said: DocumentForm["said"], until?: number, options: DocumentWait = {},
): Promise<{ kind: number; count: bigint; signed: Hex }> {
  const appKey = toHex(ed25519.getPublicKey(appSecret));
  if (standing.appKey === null) throw new DocumentRefused("no_key");
  if (standing.appKey !== appKey) throw new DocumentRefused("not_its_key");
  const kind = "servers" in said ? SERVER_KEYS : "access" in said ? ACCESS : said.body.kind;
  const count = nextCount(standing, kind);
  const form: DocumentForm = { name, count: count.toString(), app_key: `0x${appKey}`, said, ...(until === undefined ? {} : { until }) };
  let signed: Hex;
  try {
    const asked = reached.light.documentMessage(form);
    signed = reached.light.documentSigned(form, `0x${toHex(ed25519.sign(Buffer.from(asked.message.slice(2), "hex"), appSecret))}`).signed;
  } catch (error) {
    // A body that breaks a rule of its kind, a member's account that is no address of the network: said in the
    // client's own words.
    if (error instanceof Refused && (error.refusal === "document" || error.refusal === "address")) throw new DocumentRefused("form", error.message);
    throw error;
  }
  if ((await bringDocument(reached, name, standing.package, signed, options)) === "held") throw new DocumentRefused("stale", `count ${count}`);
  return { kind, count, signed };
}
