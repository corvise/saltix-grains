// The relays this computer found beyond the ones its release names (Saltix 41-transport §18.5, *On the new chain*;
// 58-node-interface §5.7, *relays found*): what the chain's client answered its last look with, kept between runs
// beside what that client holds, and when the next look is due. Which relays are kept is the client's to say, in
// its look's answer; who reads and through whom a look is made is its `Turns`'. Nothing here chooses among them.
//
// - **A look a day** while one of the release's relays carries what is read — a relay's choice for a client holds a
//   week —, and an hour after the last while a found one does: a release's relay that answers again reads again. A
//   look that came to nothing is made again an hour on.
// - **A relay is read at an endpoint that names a public address.** A ticket names where its relay says it stands;
//   a name is looked up as a look's answer is taken, every address it is found at must be public, and the connection
//   goes to the first of them from then on, so that a name found anew elsewhere never moves it — a program that
//   runs inside somebody's network is led to no host of that network. A development network's relays stand where
//   its machine does: its host says so, and any address is taken.
// - **The relay last read through** is kept with them, so that a start on a network that blocks the release's
//   relays goes straight to it.
// - **A relay whose ticket a person handed over** (41-transport §18.6) is kept before the others, by a word no less
//   than a pin's, and is the next to be read through: a computer no relay of its release answers begins by it. It
//   is held to what a look's relays are — a public address, and no place of the host's own —, and the next look
//   proves its license or lets it go, as any other's.
// - **A place is an endpoint.** What is dialed is an endpoint, whoever's ticket names it: one that two relays name
//   is one place, the first's, so that the turns — which tell places apart by their names — are handed no two of a
//   name, and a relay that names another's endpoint takes no turn of its own there.
//
// Nothing of it is secret: a ticket is a relay's own signed word. What is told of it is counts, never an address.
import type { Beyond, FoundPlace, FoundRelay, KnownRelays, RelaysFound } from "@salarium/client";
import { vettedEndpoints } from "./endpoints.js";
import { type RelayEndpoint, relayId, usableEndpoint } from "./relay.js";

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

/** As many relays as the client keeps of a look (58-node-interface §5.7): what is read of a file at the most. */
const KEPT_MAX = 16;
/** As many endpoints as one relay's record names at the most (09-relay §2): what is read of a file's relay. */
const ENDPOINTS_MAX = 8;

/** Where a found relay is reached, as it is kept: an endpoint its ticket names, with the address its name was found
 *  at and checked. */
type FoundEndpoint = Pick<RelayEndpoint, "url" | "cert_sha256" | "address">;

/** A relay found, as it is kept: its ticket, whether a look through one of the release's relays brought it, its
 *  node key, and where it is reached. */
interface Found {
  ticket: string;
  through_pin: boolean;
  node_key: string;
  endpoints: FoundEndpoint[];
}

/** What a place is kept under while its relay is: the relay, its endpoint, and the address the endpoint's name was
 *  found at — a name a later look found elsewhere is another place to dial. */
const placeKey = (relay: Found, at: FoundEndpoint): string => `${relay.node_key} ${relayId(at)} ${at.address ?? ""}`;

/** An endpoint a look's answer names, as the SDK dials one. The chain's client writes a certificate's pin as it
 *  writes every hash, `0x` first (its `Hex`); the SDK's endpoints carry it bare. A pin written any other way is no
 *  pin, and its endpoint none to dial (`usableEndpoint`). */
const dialed = ({ url, cert_sha256 }: RelaysFound["relays"][number]["endpoints"][number]): RelayEndpoint =>
  ({ url, cert_sha256: cert_sha256 === null ? null : cert_sha256.startsWith("0x") ? cert_sha256.slice(2) : "" });

/** Where an endpoint stands, as the chain's client tells two places apart (its look leaves out what stands where a
 *  pin does): the host — a name without its last dot — and the port. Nothing for a URL that does not read. */
const standsAt = (url: string): string | null => {
  try {
    const { hostname, port } = new URL(url);
    return `${hostname.replace(/\.$/, "")} ${port === "" ? "443" : port}`;
  } catch {
    return null;
  }
};

/** An endpoint as it is kept: nothing of what else its object carried. */
const keptEndpoint = ({ url, cert_sha256, address }: RelayEndpoint): FoundEndpoint => ({ url, cert_sha256, ...(typeof address === "string" ? { address } : {}) });

/** What is kept between runs: when the last look came to its answer, what it gave, and the found relay last read
 *  through, by its endpoint's name — none where one of the release's relays was. */
export interface FoundKept {
  looked_at: number;
  relays: Found[];
  through: string | null;
}

/** What a look came to, as the directory tells it: how many relays are kept, how many of them were not kept before,
 *  at how many endpoints they are read — one that two of them name counted once —, and how many endpoints named no
 *  public address. */
export interface FoundTold {
  event: "relays_kept";
  through: "pin" | "found";
  kept: number;
  fresh: number;
  places: number;
  private: number;
  unread: number;
}

/** Why a relay whose ticket a person handed over is none to keep, the ticket itself read: it names no endpoint the
 *  SDK dials (`endpoint`), every one it names stands where a place of the host's own does (`pinned`), or none of
 *  them names a public address (`private`). */
export type GivenRefusal = "endpoint" | "pinned" | "private";

/** What the tickets a person handed over came to, as the directory tells it: how many relays they name, how many of
 *  those were not kept before, and how many relays are kept now, at how many endpoints. */
export interface GivenTold {
  event: "relays_given";
  given: number;
  fresh: number;
  kept: number;
  places: number;
}

export interface FoundOptions {
  /** What `kept` gave at an earlier run on this network; anything else is nothing kept. */
  kept: unknown;
  /** The release's relays, or those the host was given: what a look is told to leave out. */
  pins: readonly RelayEndpoint[];
  /** A place of the chain's client at `endpoint`: its node, the relay its tickets are asked of and, where the host
   *  has such a way, its own places as that relay carries it to them (`FoundPlace.pins`). */
  place: (endpoint: RelayEndpoint) => Omit<FoundPlace, "name" | "key">;
  /** Which hosts a found relay may stand at (`publicHost`; a development network's host takes any), and the
   *  addresses a name is found at, within so long. */
  hostAllowed: (host: string) => boolean;
  lookup: (name: string) => Promise<string[]>;
  lookupMs: number;
  /** The computer's clock, which only spaces the looks. */
  now: () => number;
  on?: (event: FoundTold | GivenTold) => void;
}

const isText = (value: unknown, most: number): value is string => typeof value === "string" && value.length > 0 && value.length <= most;

/** A relay as a file kept it, or nothing where it is no such thing: a file is read as anything a person can edit. */
function foundOf(value: unknown): Found | null {
  if (typeof value !== "object" || value === null) return null;
  const { ticket, through_pin, node_key, endpoints } = value as Record<string, unknown>;
  if (!isText(ticket, 8192) || typeof through_pin !== "boolean" || typeof node_key !== "string" || !/^0x[0-9a-f]{64}$/.test(node_key)) return null;
  if (!Array.isArray(endpoints) || endpoints.length > ENDPOINTS_MAX) return null;
  const read: FoundEndpoint[] = [];
  for (const each of endpoints as unknown[]) {
    if (typeof each !== "object" || each === null) return null;
    const { url, cert_sha256, address } = each as Record<string, unknown>;
    if (!isText(url, 512) || (cert_sha256 !== null && typeof cert_sha256 !== "string") || (address !== undefined && typeof address !== "string")) return null;
    const endpoint = keptEndpoint({ url, cert_sha256, address });
    if (!usableEndpoint(endpoint)) return null;
    read.push(endpoint);
  }
  return { ticket, through_pin, node_key, endpoints: read };
}

/** What a file kept, whole or not at all: one relay that does not read is a file changed by hand. */
function keptOf(value: unknown): FoundKept {
  const none: FoundKept = { looked_at: 0, relays: [], through: null };
  if (typeof value !== "object" || value === null) return none;
  const { looked_at, relays, through } = value as Record<string, unknown>;
  if (typeof looked_at !== "number" || !Number.isSafeInteger(looked_at) || looked_at < 0 || !Array.isArray(relays) || relays.length > KEPT_MAX) return none;
  if (through !== null && !isText(through, 1024)) return none;
  const read = (relays as unknown[]).map(foundOf);
  return read.every((relay): relay is Found => relay !== null) ? { looked_at, relays: read, through } : none;
}

/** The relays found, for the chain's turns (`Beyond`) and for whatever else of the program dials relays. */
export class FoundRelays implements Beyond {
  #kept: FoundKept;
  /** When a look last came to nothing: the next is an hour on. */
  #missedAt: number | null = null;
  /** The places made, each once while its relay is kept at that endpoint and address (`placeKey`): what a place's
   *  host made for it — a node, a relay — is made once. */
  readonly #places = new Map<string, FoundPlace & { endpoint: RelayEndpoint }>();

  constructor(private readonly options: FoundOptions) {
    this.#kept = keptOf(options.kept);
  }

  /** What is kept now, for the host's next run (`FoundOptions.kept`). */
  kept(): FoundKept {
    return this.#kept;
  }

  /** The endpoints found relays are read at now, the one last read through first: for whatever dials relays beside
   *  the chain's client. */
  endpoints(): RelayEndpoint[] {
    return this.relays().map((place) => place.endpoint);
  }

  relays(): Array<FoundPlace & { endpoint: RelayEndpoint }> {
    const { relays, through } = this.#kept;
    const places = new Map<string, FoundPlace & { endpoint: RelayEndpoint }>();
    for (const relay of relays) {
      for (const endpoint of relay.endpoints) {
        const name = relayId(endpoint);
        if (!places.has(name)) places.set(name, this.#place(relay, endpoint));
      }
    }
    const first = through === null ? undefined : places.get(through);
    const rest = [...places.values()];
    return first === undefined ? rest : [first, ...rest.filter((place) => place !== first)];
  }

  begin(): FoundPlace | undefined {
    const { through } = this.#kept;
    return through === null ? undefined : this.relays().find((place) => place.name === through);
  }

  answered(relay: FoundPlace | undefined): void {
    const through = relay?.name ?? null;
    if (through !== this.#kept.through) this.#kept = { ...this.#kept, through };
  }

  due(): boolean {
    const { looked_at, through } = this.#kept;
    return this.#passed(looked_at, through === null ? DAY_MS : HOUR_MS) && (this.#missedAt === null || this.#passed(this.#missedAt, HOUR_MS));
  }

  known(throughPin: boolean): KnownRelays {
    return {
      kept: this.#kept.relays.map(({ ticket, through_pin }) => ({ ticket, through_pin })),
      pins: this.options.pins.map((pin) => pin.url),
      through_pin: throughPin,
    };
  }

  async took(found: RelaysFound, throughPin: boolean): Promise<void> {
    const before = new Set(this.#kept.relays.map((relay) => relay.node_key));
    const read = await Promise.all(found.relays.slice(0, KEPT_MAX).map((relay) => this.#read(relay, relay.through_pin)));
    const relays = read.map(({ relay }) => relay);
    this.#keep({ looked_at: this.options.now(), relays, through: this.#kept.through });
    this.#missedAt = null;
    const vetted = relays.reduce((sum, relay) => sum + relay.endpoints.length, 0);
    this.options.on?.({
      event: "relays_kept", through: throughPin ? "pin" : "found", kept: relays.length,
      fresh: relays.filter((relay) => !before.has(relay.node_key)).length,
      places: this.relays().length, private: read.reduce((sum, { named }) => sum + named, 0) - vetted, unread: found.unread,
    });
  }

  /**
   * The relays a person was handed the tickets of (41-transport §18.6), as the chain's client read them
   * (`Light.relayTicket`), in the person's order: kept before the others by a word no less than a pin's, and the
   * first of them the next to be read through where no place of the host's own answers. The next look proves each
   * one's license or lets it go, as any other's. All of them or none: of each, nothing where it is kept, else why it
   * is none to dial (`GivenRefusal`) — and then what was kept stays as it was.
   */
  async given(relays: readonly FoundRelay[]): Promise<Array<GivenRefusal | null>> {
    const pins = new Set(this.options.pins.map((pin) => standsAt(pin.url)));
    const read = await Promise.all(relays.map(async (relay) => {
      const beyond = relay.endpoints.filter((endpoint) => !pins.has(standsAt(endpoint.url)));
      const { relay: found, named } = await this.#read({ ...relay, endpoints: beyond }, true);
      const refusal: GivenRefusal | null = found.endpoints.length > 0 ? null
        : named > 0 ? "private" : beyond.length < relay.endpoints.length ? "pinned" : "endpoint";
      return { found, refusal };
    }));
    const refused = read.map(({ refusal }) => refusal);
    if (read.length === 0 || refused.some((refusal) => refusal !== null)) return refused;
    // One relay named by two tickets is kept once, by the first.
    const given = read.map(({ found }) => found).filter((relay, at, all) => all.findIndex((other) => other.node_key === relay.node_key) === at);
    const named = new Set(given.map((relay) => relay.node_key));
    const before = new Set(this.#kept.relays.map((relay) => relay.node_key));
    this.#keep({
      looked_at: this.#kept.looked_at,
      relays: [...given, ...this.#kept.relays.filter((relay) => !named.has(relay.node_key))].slice(0, KEPT_MAX),
      through: relayId(given[0]!.endpoints[0]!),
    });
    this.options.on?.({
      event: "relays_given", given: given.length, fresh: given.filter((relay) => !before.has(relay.node_key)).length,
      kept: this.#kept.relays.length, places: this.relays().length,
    });
    return refused;
  }

  missed(): void {
    this.#missedAt = this.options.now();
  }

  /** `relay` as it is kept — read at the endpoints of it that name a public address — and how many of its endpoints
   *  the SDK dials at all (`named`). */
  async #read(relay: FoundRelay, throughPin: boolean): Promise<{ relay: Found; named: number }> {
    const { hostAllowed, lookup, lookupMs } = this.options;
    const usable = relay.endpoints.slice(0, ENDPOINTS_MAX).map(dialed).filter(usableEndpoint);
    const endpoints = (await vettedEndpoints(usable, { hostAllowed, lookup, withinMs: lookupMs })).map(keptEndpoint);
    return { relay: { ticket: relay.ticket, through_pin: throughPin, node_key: relay.node_key, endpoints }, named: usable.length };
  }

  /** `kept` from now on: a relay kept no more, and one kept at another address, leave no place behind them. */
  #keep(kept: FoundKept): void {
    this.#kept = kept;
    const keys = new Set(kept.relays.flatMap((relay) => relay.endpoints.map((endpoint) => placeKey(relay, endpoint))));
    for (const key of [...this.#places.keys()]) if (!keys.has(key)) this.#places.delete(key);
  }

  /** Whether `ms` passed since `at`; a clock set back since then counts as passed. */
  #passed(at: number, ms: number): boolean {
    const since = this.options.now() - at;
    return since < 0 || since >= ms;
  }

  /** The place of `relay` at `at`, made once: the endpoint as it is dialed names its relay by the node key. */
  #place(relay: Found, at: FoundEndpoint): FoundPlace & { endpoint: RelayEndpoint } {
    const key = placeKey(relay, at);
    let place = this.#places.get(key);
    if (place === undefined) {
      const endpoint: RelayEndpoint = { ...at, key: relay.node_key.slice(2) };
      place = { ...this.options.place(endpoint), name: relayId(at), key: relay.node_key, endpoint };
      this.#places.set(key, place);
    }
    return place;
  }
}
