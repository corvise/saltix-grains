// The Salarium chain as the SDK reaches it (Saltix 58-node-interface §5.7; 09-relay §13.4): the chain's own client —
// its code in WebAssembly, the package `@salarium/client` the SDK carries (vendor/salarium-client) — hosted here over
// the network's relays. Every answer a node gives is checked by that client before anything acts on it: a header by
// its certificate against the committee's lists followed from the release's checkpoint, a record by its proof, a
// transaction's result by its receipt. What is asked, and in which order, is the client's own; this module carries
// each request to a relay under its pinned certificate, and holds no rule of the chain.
//
// A release of the SDK is of one network (chain-pins.ts). The relays are those the person gave, else the release's
// entry points, in an order drawn anew at each start so that no relay carries every tool's reads: the first reads
// and the others witness an old start, and a relay that gives no answer that checks is passed over for the next
// (the client's `Turns`). Relays are named in logs and errors by their fingerprints, never by an address.
import { createHash, randomInt } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname } from "node:path";
import {
  ANSWER_MAX, Light, Node, NodeError, Refused, Relay, Turns, load, wasmUrl,
  type Chain, type Fetcher, type Hex, type Module, type RelayFetcher, type TurnEvent,
} from "@salarium/client";
import type { NetworkName } from "./address.js";
import { fromBase64 } from "./bytes.js";
import { CHAIN_ID, CHECKPOINT_HASH, CHECKPOINT_HEIGHT, ENTRY, GENESIS, GENESIS_FILE, GENESIS_SHA256, NETWORK, PREFIX } from "./chain-pins.js";
import { endpointOf } from "./discovery.js";
import { revealEntries } from "./entry.js";
import { type RelayEndpoint, relayFailure, relayName } from "./relay.js";
import { relayRequest } from "./upload.js";

/** The network this release of the SDK is of: its genesis id (64 hex), its chain id, the prefix its addresses are
 *  written with and its kind, as a relay's hello names it. */
export const CHAIN: { readonly genesis: string; readonly chainId: number; readonly prefix: string; readonly network: NetworkName } =
  { genesis: GENESIS, chainId: CHAIN_ID, prefix: PREFIX, network: NETWORK };

/** A node's answer at the most (58-node-interface C3, `MAX_ANSWER_BYTES`): what is past it is no answer. */
export const NODE_ANSWER_MAX = 8 * 1024 * 1024;
/** How long one request to a relay may take: a connection made, then every silence of the answer. */
export const CHAIN_REQUEST_MS = 20_000;

/** A relay the person gave that is none the chain is reached through. */
export class ChainRelayRefused extends Error {
  constructor(readonly position: number) {
    super(`relay ${position + 1} given: not wss://host:port/#<the SHA-256 of its certificate, 64 hex>`);
    this.name = "ChainRelayRefused";
  }
}

/** The release names no network: a build made before its pins were written. */
export class NoChainPins extends Error {
  constructor() {
    super("this build of the SDK names no network: it was made before its pins were written (pull the SDK's checkout and build it again)");
    this.name = "NoChainPins";
  }
}

/**
 * The relays a chain is reached through: those `given` (`wss://host:port/#<pin>`, in the person's order), else the
 * release's entry points in an order drawn now. A given relay that is no pinned endpoint is refused at once; a
 * release that names none has none to try.
 */
export function chainRelays(given: readonly string[] = []): RelayEndpoint[] {
  if (given.length > 0) {
    return given.map((text, position) => {
      const endpoint = endpointOf(text);
      if (endpoint === null || endpoint.cert_sha256 === null) throw new ChainRelayRefused(position);
      return endpoint;
    });
  }
  const entries = revealEntries(NETWORK, ENTRY).flatMap((text) => endpointOf(text) ?? []);
  for (let at = entries.length - 1; at > 0; at -= 1) {
    const other = randomInt(at + 1);
    [entries[at], entries[other]] = [entries[other]!, entries[at]!];
  }
  return entries;
}

/** What a project's commands and its program keep of the chain's client, each in its own directory of state (`.grain/`,
 *  a unit's `STATE_DIRECTORY`). */
export const CHAIN_STATE_FILE = "chain.json";

/**
 * What a client held when its host last ran, kept in `file` between runs (`Reached.save`: the chain's public facts,
 * nothing of an account), for `ReachOptions.saved`: nothing where the file holds none, or another network's than
 * `genesis` (64 hex) — the release's unless told.
 */
export function keptChain(file: string, genesis: string = GENESIS): string | undefined {
  try {
    const kept = JSON.parse(readFileSync(file, "utf8")) as { genesis?: unknown; saved?: unknown };
    return kept.genesis === genesis && typeof kept.saved === "string" ? kept.saved : undefined;
  } catch {
    return undefined;
  }
}

/** Keep what `reached`'s client holds in `file`, whole or not at all, for its host's next run. A file that cannot be
 *  written costs the next run a start from the release's checkpoint, and nothing else. */
export function keepChain(file: string, reached: Reached, genesis: string = GENESIS): void {
  try {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(`${file}.tmp`, JSON.stringify({ genesis, saved: reached.save() }) + "\n", { mode: 0o600 });
    renameSync(`${file}.tmp`, file);
  } catch {
    // Nothing is lost that the next start does not read again.
  }
}

/** How often a program that runs on writes what its chain's client holds (`keepingChain`). */
export const CHAIN_KEEP_MS = 10 * 60_000;

/** Keep what `reached`'s client holds in `file` for as long as a program runs: now, every `CHAIN_KEEP_MS`, and once
 *  more when the program ends it by calling what this returns. */
export function keepingChain(file: string, reached: Reached, genesis: string = GENESIS): () => void {
  const keep = (): void => keepChain(file, reached, genesis);
  keep();
  const timer = setInterval(keep, CHAIN_KEEP_MS);
  timer.unref();
  return () => {
    clearInterval(timer);
    keep();
  };
}

/** A relay's answer to one request: its status, its headers by their names in lower case, its body. */
export interface RelayAnswer {
  status: number;
  headers: Record<string, string>;
  body: Uint8Array;
}

/** One request to a relay's endpoint under its pinned certificate, given up at `timeoutMs` or when `signal` fires. */
export type RelayAsk = (
  endpoint: RelayEndpoint, method: string, path: string, headers: Record<string, string>, body: Uint8Array | undefined,
  options: { timeoutMs: number; signal?: AbortSignal; maxBytes: number },
) => Promise<RelayAnswer>;

/** A node behind a relay's gateway (09-relay §13.4): the node's own interface at `POST /rpc` of the endpoint. */
function gatewayNode(endpoint: RelayEndpoint, ask: RelayAsk): Node {
  const fetcher: Fetcher = async (_url, init) => {
    const answer = await ask(endpoint, init.method, "/rpc", init.headers, new TextEncoder().encode(init.body),
      { timeoutMs: CHAIN_REQUEST_MS, signal: init.signal, maxBytes: NODE_ANSWER_MAX });
    return {
      ok: answer.status === 200,
      status: answer.status,
      json: async () => JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(answer.body)) as unknown,
    };
  };
  return new Node(endpoint.url, fetcher);
}

/** The relay an app's bytes are asked of (54-apps §10.5): the endpoint's `/_app/` paths. */
function appRelay(endpoint: RelayEndpoint, ask: RelayAsk): Relay {
  const fetcher: RelayFetcher = async (url, init) => {
    const { pathname } = new URL(url);
    const answer = await ask(endpoint, init.method, pathname, {}, undefined,
      { timeoutMs: CHAIN_REQUEST_MS, signal: init.signal, maxBytes: ANSWER_MAX });
    return {
      status: answer.status,
      headers: { get: (name) => answer.headers[name.toLowerCase()] ?? null },
      body: new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(answer.body);
          controller.close();
        },
      }),
    };
  };
  return new Relay(endpoint.url.replace(/^wss:/, "https:"), fetcher);
}

/** What a tool may log of its chain: an event's name with numbers and a check's name — a relay by its place's
 *  number, never by an address. */
export type ChainEvent = TurnEvent;

/** A network other than the release's, by what a release pins of its own: the genesis file's bytes and a checkpoint
 *  its members hold. */
export interface OtherNetwork {
  genesis: Uint8Array;
  checkpoint: { height: number; hash: string };
}

export interface ReachOptions {
  /** Relays the person gave (`wss://host:port/#<pin>`): they alone are asked. */
  relays?: readonly string[];
  /** A development network in the release's place — a rehearsal's, against members of the chain's own program on
   *  one machine —, reached through `relays`, which are then given: a release's entry points are of its own network.
   *  No command takes one: a tool is of the release's network, as a build of Saltix is. */
  network?: OtherNetwork;
  /** What `Reached.save` gave at an earlier run on this network. */
  saved?: string;
  on?: (event: ChainEvent) => void;
  /** A test's stand-ins: the request to a relay, the client's module and the clock. */
  ask?: RelayAsk;
  module?: Module;
  now?: () => number;
  rest?: (ms: number) => Promise<void>;
}

/** The chain reached: the client's module, its turns among the relays, and the relays themselves in the turns'
 *  order. */
export interface Reached {
  readonly module: Module;
  readonly relays: readonly RelayEndpoint[];
  /** A client of the network's genesis that follows nothing and asks nobody: what the chain's own rules say with no
   *  node's answer — a server key's word, a document made of its signer's words, a member's proof held before any
   *  read. A task's client is `run`'s. */
  readonly light: Light;
  /** What `task` comes to on the client over the relay whose turn it is (`Turns.run`). */
  run<T>(task: (chain: Chain) => Promise<T>): Promise<T>;
  /** One request to the relay that reads now, outside the client's tasks: a core's blob put, how far a core has
   *  come. The answer is the relay's word, to be held to nothing but what the task that follows proves. */
  ask(method: string, path: string, body?: Uint8Array, maxBytes?: number): Promise<RelayAnswer>;
  /** A tool's own question of the node behind the relay at `place` — its status, a test network's faucet —: the
   *  node's word, checked by no one, or its `NodeError`. */
  call<T>(place: number, method: string, params?: unknown): Promise<T>;
  /** The relay that reads now: its place among `relays`, and its name as logs give one. */
  place(): number;
  reader(): string;
  /** What the client holds, to go on from at the next start: the chain's public facts, nothing of an account. */
  save(): string;
}

const pinnedAsk: RelayAsk = async (endpoint, method, path, headers, body, options) => {
  const answer = await relayRequest(endpoint, method, path, headers, body, options);
  return { status: answer.status, headers: answer.headers, body: new Uint8Array(answer.body) };
};

let loaded: Promise<Module> | null = null;
/** The chain's client's module, instantiated once a process: the chain's own rules on this computer, for what asks
 *  nothing of the network — an app's package made and checked as every node that keeps it checks one. */
export const chainModule = (): Promise<Module> => (loaded ??= readFile(wasmUrl).then((bytes) => load(bytes)));

/** The genesis file's bytes, held to the release's pin. */
function genesisFile(): Uint8Array {
  if (GENESIS_FILE === "" || ENTRY === "") throw new NoChainPins();
  const bytes = fromBase64(GENESIS_FILE);
  if (createHash("sha256").update(bytes).digest("hex") !== GENESIS_SHA256) {
    throw new Error("the SDK's genesis file is not the one its release pins: the checkout was changed by hand");
  }
  return bytes;
}

/**
 * The chain of this release's network — or of `options.network`, a development network's —, reached through the
 * relays given or the release's entry points. Nothing is asked until the first task. A given relay that is no pinned endpoint throws `ChainRelayRefused`; a task that no
 * relay answered throws the client's `Refused` (`no_answer`, `network` — a relay of another network —, …).
 */
export async function reachChain(options: ReachOptions = {}): Promise<Reached> {
  if (options.network !== undefined && (options.relays ?? []).length === 0) {
    throw new TypeError("a network other than the release's is reached through relays given: the release's entry points are not of it");
  }
  const relays = chainRelays(options.relays);
  if (relays.length === 0) throw new NoChainPins();
  const genesis = options.network?.genesis ?? genesisFile();
  const checkpoint = options.network?.checkpoint ?? { height: CHECKPOINT_HEIGHT, hash: `0x${CHECKPOINT_HASH}` };
  const ask = options.ask ?? pinnedAsk;
  const module = options.module ?? await chainModule();
  const places = relays.map((endpoint) => ({ node: gatewayNode(endpoint, ask), relay: appRelay(endpoint, ask) }));
  const turns = new Turns({
    module, genesis, places,
    checkpoints: [{ height: checkpoint.height, hash: checkpoint.hash as Hex }],
    ...(options.saved === undefined ? {} : { saved: options.saved as Hex }),
    ...(options.on === undefined ? {} : { on: options.on }),
    ...(options.now === undefined ? {} : { now: options.now }),
    ...(options.rest === undefined ? {} : { rest: options.rest }),
  });
  return {
    module,
    relays,
    light: Light.fromGenesis(module, genesis),
    run: (task) => turns.run(task),
    ask: (method, path, body, maxBytes = 64 * 1024) =>
      ask(relays[turns.reader]!, method, path, {}, body, { timeoutMs: CHAIN_REQUEST_MS, maxBytes }),
    call: (place, method, params) => places[place]!.node.call(method, params ?? null),
    place: () => turns.reader,
    reader: () => relayName(relays[turns.reader]!),
    save: () => turns.save(),
  };
}

/**
 * Why a task on the chain came to nothing, in a person's words and never with a relay's address: the client's
 * refusal by its name — what the relays answered —, or a failure of the connection itself.
 */
export function chainFailure(error: unknown): string {
  if (error instanceof Refused) {
    switch (error.refusal) {
      case "no_answer": case "timeout":
        return "no relay of the network answered (the network may be down, or this computer cannot reach it)";
      case "network":
        return "the relays answer for another network than this release of the SDK was made for: the test network began again — update the SDK (git pull, npm install, npm run build in its checkout)";
      case "outside":
        return "the relays keep no record as far back as this release's checkpoint: update the SDK (git pull, npm install, npm run build in its checkout)";
      case "behind":
        return "the relays that answer are behind the chain this computer has already seen: try again in a minute";
      case "witnesses":
        return "the chain's history could not be confirmed by a second relay: too few relays answer";
      case "disputed":
        return "two relays show two certified histories of the chain: nothing is read until that is settled (report it)";
      default:
        return `a relay's answer did not pass its check (${error.refusal})`;
    }
  }
  return relayFailure(error, CHAIN_REQUEST_MS);
}

/** A failure on the way to the chain in a person's words (`chainFailure`); anything else as it is. */
export function chainWords(e: unknown): Error {
  return e instanceof Refused || e instanceof NodeError ? new Error(chainFailure(e)) : e instanceof Error ? e : new Error(String(e));
}
