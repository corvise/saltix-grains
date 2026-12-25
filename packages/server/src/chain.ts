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
// (the client's `Turns`). Where the release's entry points are what is asked, the relays found beyond them
// (found.ts; 41-transport §18.5) are read through too, where none of the entry points answers — a computer whose
// network blocks them reaches the chain all the same —, and never where a person gave relays by their lines: those
// alone are asked. A ticket a person handed over (41-transport §18.6) names a relay found, not one of these: it is
// kept before the others found and the start begins by it, so that a computer no entry point answers comes to the
// chain by one text. Relays are named in logs and errors by their fingerprints, never by an address, and a ticket
// is never told back.
import { createHash, randomInt } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  ANSWER_MAX, Light, Node, NodeError, Refused, Relay, Turns, load, wasmUrl,
  type Beyond, type Chain, type Fetcher, type FoundPlace, type Hex, type Module, type Place, type RelayFetcher, type TurnEvent,
} from "@salarium/client";
import type { NetworkName } from "./address.js";
import { fromBase64 } from "./bytes.js";
import { CHAIN_ID, CHECKPOINT_HASH, CHECKPOINT_HEIGHT, ENTRY, GENESIS, GENESIS_FILE, GENESIS_SHA256, NETWORK, PREFIX } from "./chain-pins.js";
import { NAME_LOOKUP_MS, endpointOf, publicHost, systemLookup } from "./endpoints.js";
import { revealEntries } from "./entry.js";
import { FoundRelays, type FoundTold, type GivenTold } from "./found.js";
import { PipeRefused } from "./pipe.js";
import { type RelayEndpoint, relayFailure, relayId, relayName } from "./relay.js";
import { TICKET_PREFIX, isTicketText } from "./tickets.js";
import { relayRequest } from "./upload.js";

/** The network this release of the SDK is of: its genesis id (64 hex), its chain id, the prefix its addresses are
 *  written with and its kind, as a relay's hello names it. */
export const CHAIN: { readonly genesis: string; readonly chainId: number; readonly prefix: string; readonly network: NetworkName } =
  { genesis: GENESIS, chainId: CHAIN_ID, prefix: PREFIX, network: NETWORK };

/** A node's answer at the most (58-node-interface C3, `MAX_ANSWER_BYTES`): what is past it is no answer. */
export const NODE_ANSWER_MAX = 8 * 1024 * 1024;
/** How long one request to a relay may take: a connection made, then every silence of the answer. */
export const CHAIN_REQUEST_MS = 20_000;

/** What a ticket's refusal says to a person, by its reason; any other reason is its reader's own. */
const TICKET_WORDS: Readonly<Record<string, string>> = {
  network: "it is of another network",
  endpoint: "it names no endpoint the SDK dials",
  pinned: "it names a relay that is asked already, and adds no way to the network",
  private: "it names no public address",
};

/** A relay the person gave that is none to use, by its place among those given and why: `form` — neither a line
 *  that pins an endpoint nor a relay's ticket —, or, of a ticket (41-transport §18.6), its reader's reason
 *  (`network`, `signature`, … — the chain's client's) or the directory's (`GivenRefusal`). Never the text given: a
 *  ticket names a relay to whoever reads it. */
export class ChainRelayRefused extends Error {
  constructor(readonly position: number, readonly reason: string = "form") {
    super(reason === "form"
      ? `relay ${position + 1} given: not wss://host:port/#<the SHA-256 of its certificate, 64 hex>, and no relay's ticket (${TICKET_PREFIX}…)`
      : `relay ${position + 1} given: its ticket is none to use — ${TICKET_WORDS[reason] ?? "it does not read"} (${reason})`);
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

/** The SDK's directory this package stands in (`<SDK>/packages/server/dist`). */
const SDK_ROOT = resolve(fileURLToPath(new URL("../../../", import.meta.url)));

/** How a release behind its network is brought up to date, in one clause: by the command, where this package stands in
 *  a checkout of the SDK (a project's dependencies point into it, so the project needs nothing more); else in words. */
export function updateAdvice(root: string = SDK_ROOT): string {
  return existsSync(join(root, ".git")) && existsSync(join(root, "packages", "server"))
    ? `update the SDK: git pull && npm install && npm run build in ${root}`
    : "update to a newer release of the SDK (github.com/corvise/saltix-grains: git pull && npm install && npm run build in its checkout), or of the program that carries it";
}

/** The relays given in `SALTIX_RELAYS`, apart by spaces or commas, as `reachChain` takes them: a relay of one's own
 *  choosing by its pinned line (`wss://host:port/#<pin>`), or a relay's ticket (`SALARIUM-RELAY:…`) for a server whose
 *  network blocks the release's entry points. */
export function relaysFromEnvironment(env: NodeJS.ProcessEnv = process.env): string[] {
  return (env.SALTIX_RELAYS ?? "").split(/[\s,]+/).filter((s) => s !== "");
}

/** A relay the chain is reached through, with its node's key where its line pins that too: what another relay is
 *  asked to carry a connection to it by (41-transport §18.5, *a blocked client's witnesses*). The key names the
 *  relay to nobody else — a log names a pin by its place —, and one out of date costs that way alone. */
interface Pin {
  endpoint: RelayEndpoint;
  key?: string;
}

const KEYED = /^(.*#[0-9a-fA-F]{64})=([0-9a-f]{64})$/;

/** The relay a line names — `wss://host:port/#<pin>`, and `=<its node's key, 64 hex>` after the pin where that is
 *  pinned with it —, or none. */
function pinOf(text: string): Pin | null {
  const keyed = KEYED.exec(text.trim());
  const endpoint = endpointOf(keyed?.[1] ?? text);
  return endpoint === null ? null : { endpoint, ...(keyed === null ? {} : { key: keyed[2]! }) };
}

/** What a person gave, apart: the relays the chain is reached through — the lines that name an endpoint, each with
 *  the node's key it pins — and the tickets' texts (41-transport §18.6), which name relays found and are their one
 *  reader's to judge (`reachChain`), each with its place among what was given. A line that pins no certificate, and
 *  what is neither a line nor a ticket by its beginning, is refused at once. */
function givenApart(given: readonly string[]): { pins: Pin[]; tickets: Array<{ text: string; position: number }> } {
  const pins: Pin[] = [];
  const tickets: Array<{ text: string; position: number }> = [];
  given.forEach((text, position) => {
    const pin = pinOf(text);
    if (pin !== null && pin.endpoint.cert_sha256 !== null) pins.push(pin);
    else if (pin === null && isTicketText(text)) tickets.push({ text, position });
    else throw new ChainRelayRefused(position);
  });
  return { pins, tickets };
}

/** The relays the chain is reached through, each with the node's key its line pins: the `given` ones, in the
 *  person's order, else the release's entry points in an order drawn now. */
const chainPins = (given: readonly Pin[]): Pin[] =>
  (given.length > 0 ? [...given] : drawn(revealEntries(NETWORK, ENTRY).flatMap((text) => pinOf(text) ?? [])));

/**
 * The relays a chain is reached through: those `given` by their lines (`wss://host:port/#<pin>`, in the person's
 * order), else the release's entry points in an order drawn now. A given relay that is no pinned endpoint is refused
 * at once; a ticket among them names none of these — a relay found, which a reach reads (`reachChain`) —; a release
 * that names none has none to try.
 */
export function chainRelays(given: readonly string[] = []): RelayEndpoint[] {
  return chainPins(givenApart(given).pins).map((pin) => pin.endpoint);
}

/** `list` itself in an order drawn anew: no relay is the first of every run, or of every round. */
function drawn<T>(list: T[]): T[] {
  for (let at = list.length - 1; at > 0; at -= 1) {
    const other = randomInt(at + 1);
    [list[at], list[other]] = [list[other]!, list[at]!];
  }
  return list;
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

/**
 * `ask`, of a relay this computer may not reach: by the pipe of the relay `through` and, where that gave no answer,
 * of the relay itself (41-transport §18.5, *a blocked client's witnesses*) — one relay whichever way it is asked,
 * since a witness is counted by its place. Only for what may be asked twice: a read. `told` hears how each request
 * went by the pipe: nothing where its answer came that way, or why it did not (`PipeRefused.reason`, `failed` for
 * anything else). A request its asker gave up is asked no other way.
 */
export const pipedAsk = (ask: RelayAsk, through: RelayEndpoint, told: (refusal?: string) => void): RelayAsk =>
  (endpoint, method, path, headers, body, options) => ask({ ...endpoint, through }, method, path, headers, body, options).then((answer) => {
    told();
    return answer;
  }, (e: unknown) => {
    if (options.signal?.aborted) throw e;
    told(e instanceof PipeRefused ? e.reason : "failed");
    return ask(endpoint, method, path, headers, body, options);
  });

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

/** The relay an app's bytes are asked of (54-apps §10.5), the endpoint's `/_app/` paths, and a look's tickets
 *  (41-transport §18.5), its `/_tickets` with the look's key. */
function appRelay(endpoint: RelayEndpoint, ask: RelayAsk): Relay {
  const fetcher: RelayFetcher = async (url, init) => {
    const { pathname, search } = new URL(url);
    const answer = await ask(endpoint, init.method, pathname + search, {}, undefined,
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
 *  number or, a found one, by its node key's first hex digits, never by an address. */
export type ChainEvent = TurnEvent | FoundTold | GivenTold | PipeTold;

/** How the pin at place `pin` answers through the pipe of the found relay `reader` (its node key's first digits, as
 *  the turns name it), told once until it changes: with no `refusal` its answer came by the pipe; with one the pipe
 *  gave none — the relay's word for its refusal, or `silent`, `unanswered`, `untrusted` (pipe.ts), `failed` for
 *  anything else — and the pin was asked by itself. */
export interface PipeTold {
  event: "pin_piped";
  reader: string;
  pin: number;
  refusal?: string;
}

/** A found relay as the turns name it in what they tell (the client's `Reader`): its node key's first digits. */
const KEY_SHOWN = 16;

/** A network other than the release's, by what a release pins of its own: the genesis file's bytes and a checkpoint
 *  its members hold. */
export interface OtherNetwork {
  genesis: Uint8Array;
  checkpoint: { height: number; hash: string };
}

export interface ReachOptions {
  /** What the person gave. Relays by their lines (`wss://host:port/#<pin>`, and `=<its node's key>` after the pin
   *  where a found relay may be asked to carry a connection to it): they alone are asked, in the release's entry
   *  points' place. And tickets a person was handed (`SALARIUM-RELAY:…`, 41-transport §18.6), each read by the
   *  chain's client with nothing asked: its relay is kept before the others found, the start begins by it, and the
   *  relays found are read through — with a ticket alone, beside the release's entry points. */
  relays?: readonly string[];
  /** A development network in the release's place — a rehearsal's, against members of the chain's own program on
   *  one machine —, reached through `relays`, which are then given: a release's entry points are of its own network.
   *  No command takes one: a tool is of the release's network, as a build of Saltix is. */
  network?: OtherNetwork;
  /** What `Reached.save` gave at an earlier run on this network. */
  saved?: string;
  /** Whether the relays found beyond these are read through where none of these answers: as a release's entry
   *  points are and where a ticket was given, and never beside the relays a person gave by their lines alone,
   *  unless told — a rehearsal gives its network's relays and asks for it. */
  found?: boolean;
  on?: (event: ChainEvent) => void;
  /** A test's stand-ins: the request to a relay, the client's module, the clock, and where a name is found. */
  ask?: RelayAsk;
  module?: Module;
  now?: () => number;
  rest?: (ms: number) => Promise<void>;
  lookup?: (name: string) => Promise<string[]>;
}

/** The chain reached: the client's module, its turns among the relays, and the relays themselves in the turns'
 *  order. */
export interface Reached {
  readonly module: Module;
  /** The relays given, or the release's entry points: the ones asked first, whatever else was found. */
  readonly relays: readonly RelayEndpoint[];
  /** The endpoints of the relays found beyond them, as they are kept now, the one last read through first; none
   *  where relays were given. */
  found(): RelayEndpoint[];
  /** The relays a connection beside the chain's client is made through — a messenger's —, in the order to try them
   *  now (41-transport §18.5, *a pin comes first*): `relays` in an order drawn anew, then the found ones. While a
   *  found relay reads, the found ones come first, the one that reads at their head: `relays` gave the chain no
   *  answer a moment ago, and their silence is waited for once, never at each connection. Asked before every round
   *  of connecting, it follows the relays that answer. */
  round(): RelayEndpoint[];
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
  /** The relay that reads now: its place among `relays` — none where a found relay reads —, and its name as logs
   *  give one. */
  place(): number | null;
  reader(): string;
  /** A reach through relays other than the one that reads now, from what this one holds: what was brought to one
   *  relay is opened through another. Where one of `relays` reads, the others of them, and what was found where none
   *  of those answers — this reach itself where `relays` is that one alone; where a found relay reads, `relays`
   *  having given no answer, the other found ones before `relays` are asked again — this reach itself where no other
   *  was found. It looks for no relays and tells no events. */
  others(): Reached;
  /** What the client holds and the relays found, to go on from at the next start: the chain's public facts and
   *  relays' own signed words, nothing of an account. */
  save(): string;
}

/** `RelayAsk` as a reach asks where it was given none: `relayRequest`, over the relay's kept, pinned connection —
 *  or the pipe of the relay that carries this computer to it (`RelayEndpoint.through`). */
export const pinnedAsk: RelayAsk = async (endpoint, method, path, headers, body, options) => {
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
 * relays given or the release's entry points. Nothing is asked until the first task. A given relay that is no pinned
 * endpoint, and a ticket that is none to use, throws `ChainRelayRefused`; a task that no relay answered throws the
 * client's `Refused` (`no_answer`, `network` — a relay of another network —, …).
 */
export async function reachChain(options: ReachOptions = {}): Promise<Reached> {
  const given = givenApart(options.relays ?? []);
  if (options.network !== undefined && given.pins.length === 0) {
    throw new TypeError("a network other than the release's is reached through relays given by their lines: the release's entry points are not of it");
  }
  if (options.found === false && given.tickets.length > 0) {
    throw new TypeError("a ticket names a relay found: none is given where the relays found are not read through");
  }
  const pins = chainPins(given.pins);
  const relays = pins.map((pin) => pin.endpoint);
  if (relays.length === 0) throw new NoChainPins();
  const genesis = options.network?.genesis ?? genesisFile();
  const checkpoint = options.network?.checkpoint ?? { height: CHECKPOINT_HEIGHT, hash: `0x${CHECKPOINT_HASH}` };
  const ask = options.ask ?? pinnedAsk;
  const module = options.module ?? await chainModule();
  const place = (endpoint: RelayEndpoint): At => ({ node: gatewayNode(endpoint, ask), relay: appRelay(endpoint, ask), endpoint });
  /** What stands of each pin's way through each found relay, told as it changes. */
  const standing = new Map<string, string | undefined>();
  /** The pins as the found relay at `through` carries this computer to them (`FoundPlace.pins`): the witnesses of an
   *  old start read through it, each one node — asked by its pipe and, where that gave no answer, by itself. One
   *  whose node's key no line pins is asked by itself alone. */
  const carried = (through: RelayEndpoint): Node[] => pins.map(({ endpoint, key }, pin) => key === undefined ? gatewayNode(endpoint, ask)
    : gatewayNode({ ...endpoint, key }, pipedAsk(ask, through, (refusal) => {
      const way = `${relayId(through)} ${pin}`;
      if (standing.has(way) && standing.get(way) === refusal) return;
      standing.set(way, refusal);
      options.on?.({ event: "pin_piped", reader: (through.key ?? "").slice(0, KEY_SHOWN), pin, ...(refusal === undefined ? {} : { refusal }) });
    })));
  const kept = savedOf(options.saved);
  const found = options.found ?? (given.pins.length === 0 || given.tickets.length > 0)
    ? new FoundRelays({
      kept: kept.found, pins: relays, place: (endpoint) => ({ ...place(endpoint), pins: carried(endpoint) }),
      // A development network's relays stand where its machine does (the client's own rule of a look's endpoints).
      hostAllowed: options.network === undefined ? publicHost : () => true,
      lookup: options.lookup ?? systemLookup, lookupMs: NAME_LOOKUP_MS, now: options.now ?? Date.now,
      ...(options.on === undefined ? {} : { on: options.on }),
    })
    : null;
  if (found !== null && given.tickets.length > 0) {
    // A ticket is read by its one reader, the chain's client, its time judged by no clock: the next look proves it.
    const light = Light.fromGenesis(module, genesis);
    const read = given.tickets.map(({ text, position }) => {
      try {
        return light.relayTicket(text);
      } catch (e) {
        throw e instanceof Refused ? new ChainRelayRefused(position, e.refusal === "prefix" ? "form" : e.refusal) : e;
      }
    });
    const refused = await found.given(read);
    const at = refused.findIndex((refusal) => refusal !== null);
    if (at !== -1) throw new ChainRelayRefused(given.tickets[at]!.position, refused[at]!);
  }
  /** A reach over `own` and the found relays of `beyond`, from what a client `saved`, its turns told to `on`. */
  const over = (own: At[], beyond: Beyond | null, saved: Hex | undefined, on: ReachOptions["on"]): Reached => {
    const turns = new Turns({
      module, genesis, places: own,
      checkpoints: [{ height: checkpoint.height, hash: checkpoint.hash as Hex }],
      ...(saved === undefined ? {} : { saved }),
      ...(beyond === null ? {} : { beyond }),
      ...(on === undefined ? {} : { on }),
      ...(options.now === undefined ? {} : { now: options.now }),
      ...(options.rest === undefined ? {} : { rest: options.rest }),
    });
    // Every place the turns hold was made by `place`, the found ones through the directory, which keeps its endpoint.
    const reading = (): At => turns.reading as At;
    const reached: Reached = {
      module,
      relays: own.map((at) => at.endpoint),
      found: () => found?.endpoints() ?? [],
      round: () => {
        const given = drawn(own.map((at) => at.endpoint));
        const beyond = found?.endpoints() ?? [];
        return typeof turns.reader === "number" ? [...given, ...beyond] : [...beyond, ...given];
      },
      light: Light.fromGenesis(module, genesis),
      run: (task) => turns.run(task),
      ask: (method, path, body, maxBytes = 64 * 1024) =>
        ask(reading().endpoint, method, path, {}, body, { timeoutMs: CHAIN_REQUEST_MS, maxBytes }),
      call: (at, method, params) => own[at]!.node.call(method, params ?? null),
      place: () => (typeof turns.reader === "number" ? turns.reader : null),
      reader: () => relayName(reading().endpoint),
      others: () => {
        const reader = reading();
        const beyondIt = (found?.relays() ?? []).filter((at) => at !== reader);
        if (typeof turns.reader === "number") {
          const others = own.filter((at) => at !== reader);
          return others.length === 0 ? reached : over(others, beyondIt.length === 0 ? null : apart(beyondIt, false), turns.save(), undefined);
        }
        return beyondIt.length === 0 ? reached : over(own, apart(beyondIt, true), turns.save(), undefined);
      },
      // What a run with relays given found nothing of is kept as it was read: the next run without them goes on from it.
      save: () => JSON.stringify({ client: turns.save(), ...(found !== null ? { found: found.kept() } : kept.found === undefined ? {} : { found: kept.found }) }),
    };
    return reached;
  };
  return over(relays.map(place), found, kept.client, options.on);
}

/** Found relays for a reach made beside another, whose directory keeps what is found and looks for more: `relays` as
 *  they are, a start at the first of them where `first`, and no look. */
const apart = (relays: FoundPlace[], first: boolean): Beyond => ({
  relays: () => relays,
  begin: () => (first ? relays[0] : undefined),
  answered: () => undefined,
  due: () => false,
  known: (throughPin) => ({ kept: [], pins: [], through_pin: throughPin }),
  took: () => undefined,
  missed: () => undefined,
});

/** A place of the chain's client with the endpoint it stands at. */
type At = Place & { endpoint: RelayEndpoint };

/** What `Reached.save` gave: the client's own and the relays found — or the client's alone, as an SDK that found no
 *  relays gave it. Anything else is nothing kept. */
function savedOf(saved: string | undefined): { client?: Hex; found?: unknown } {
  if (saved === undefined) return {};
  if (!saved.startsWith("{")) return { client: saved as Hex };
  try {
    const { client, found } = JSON.parse(saved) as { client?: unknown; found?: unknown };
    return { ...(typeof client === "string" ? { client: client as Hex } : {}), ...(found === undefined ? {} : { found }) };
  } catch {
    return {};
  }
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
