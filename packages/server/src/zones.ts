// The addresses under a name — `vanya.x`, for whoever holds `x` — as a service gives and reads them (Saltix 59-zones).
//
// What stands at a label under a name is a record the key of the name's zone signed, and the name's record on the chain
// names that key. So a service gives its people addresses with no transaction and no fee: the name's owner names the
// service's key once (`setZone`), and the service signs a record for each. The network's relays keep the records, each
// label's at a few of them, and no relay is asked for a list: which addresses it gave is the service's own to keep.
//
// A relay can invent nothing here — the record is held to the key the chain names —, but it can say that nothing stands,
// or show an older record. So two relays are asked, and the record of the higher count is the later one.
import { ed25519 } from "@noble/curves/ed25519";
import { type Hex, Refused, type ZoneAnswer, type ZoneReading, type ZoneRecordForm } from "@salarium/client";
import { fromHex, toHex } from "./bytes.js";
import type { Reached } from "./chain.js";
import { reachedNetwork } from "./network.js";
import { type RelayEndpoint, helloOf, relayFailure, relayName, relaySocket } from "./relay.js";

/** Where an address leads: an account, in the network's written form or its hex; an app's or a service's key; another
 *  name, which is then asked in its turn. */
export type LeadsTo = Exclude<ZoneRecordForm["leads_to"], "nothing">;

/** A name's zone and the key it is signed by. **The secret is as the service's others are**: whoever holds it gives any
 *  address under the name, until the name's owner names another key — it moves no coin and no name. */
export interface ZoneSigner {
  /** The name, without `@`. */
  name: string;
  /** An Ed25519 secret, 32 bytes: the paired server key's of the app the name carries (`AppKey.secret`), or one made for
   *  this name alone. */
  secret: Uint8Array;
}

/** Why an address was not given:
 *  - `no_zone`: the name is nobody's, or its record names no key;
 *  - `another_key`: it names another key than this one — the owner's to change;
 *  - `full`: the relays keep no more addresses under this name (Saltix 59-zones §8.1);
 *  - `unanswered`: no relay took it, or none said so. It may stand all the same: give it again, above `count`;
 *  - any other word is a relay's, of a record it refused. */
export class AddressNotGiven extends Error {
  constructor(readonly why: string, readonly count: number | null = null) {
    super(`the address was not given: ${why}`);
    this.name = "AddressNotGiven";
  }
}

export interface ZoneOptions {
  /** The highest count the caller holds of the address: no record below it is taken for the latest, and the next one is
   *  given above it. A service that keeps the count of each address it gave names it here. */
  above?: number;
  /** The relays to ask, in their order; by default those the chain is reached through. */
  relays?: () => RelayEndpoint[];
  log?: (level: "info" | "warn", event: string, meta?: Record<string, unknown>) => void;
}

/** How many relays a label is asked of. */
const RELAYS = 2;
/** How many are tried until that many answered. */
const TRIED = 6;
/** How long a relay is waited for, its connection made: it waits three seconds for a label's keepers itself. */
const ANSWER_MS = 8_000;
/** A connection's zone requests past the relay's rate come again at one a second, a naming a relay's node has not
 *  reached yet a block or two on. */
const AGAIN_MS = 1_500;
const TRIES = 4;

/** The public key of a zone's secret, as the name's record names it (`setZone`). */
export const zoneKey = (secret: Uint8Array): Hex => `0x${toHex(ed25519.getPublicKey(secret))}`;

type Frame = Record<string, unknown>;
const pause = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

/** A connection that names no account: a zone's frames are taken on any. */
class ZoneRelay {
  private waiting: ((frame: Frame) => void) | null = null;

  private constructor(private readonly socket: ReturnType<typeof relaySocket>, readonly key: string, readonly name: string) {}

  static open(endpoint: RelayEndpoint, network: string): Promise<ZoneRelay> {
    return new Promise((resolve, reject) => {
      let relay: ZoneRelay | null = null;
      const fail = (error: Error) => {
        clearTimeout(timer);
        socket.terminate();
        reject(error);
      };
      const timer = setTimeout(() => fail(new Error("the relay did not answer in time")), ANSWER_MS);
      const socket = relaySocket(endpoint, { wrong: fail, frame: (frame) => {
        if (relay !== null) return relay.waiting?.(frame);
        if (frame.type !== "hello") return;
        const hello = helloOf(frame);
        if (hello === null || hello.network !== network) return fail(new Error("the relay is of another network, or gave no hello"));
        clearTimeout(timer);
        relay = new ZoneRelay(socket, toHex(hello.relay), relayName(endpoint));
        resolve(relay);
      } });
      socket.on("error", fail);
      socket.on("close", () => {
        fail(new Error("the relay closed the connection"));
        relay?.waiting?.({ type: "closed" });
      });
    });
  }

  close(): void {
    this.socket.close();
  }

  /** The relay's answer to `asked`, a frame of `label` under `name`: null where none came in time. One past the relay's
   *  rate is asked again. */
  private async said(asked: Frame, name: string, label: string): Promise<Frame | null> {
    const until = Date.now() + ANSWER_MS;
    for (let left = ANSWER_MS; left > 0; left = until - Date.now()) {
      const came = await new Promise<Frame | null>((resolve) => {
        const timer = setTimeout(() => done(null), left);
        const done = (frame: Frame | null) => {
          clearTimeout(timer);
          this.waiting = null;
          resolve(frame);
        };
        this.waiting = (frame) => {
          const its = frame.name === name && frame.label === label;
          if (frame.type === "closed") done(null);
          else if ((frame.type === "zone" || frame.type === "zone_kept") && its) done(frame);
          // A refusal names the address, or — of a frame past the rate, or of a relay older than zones — what was asked.
          else if (frame.type === "error" && (its || frame.detail === asked.type || frame.message === "zone_refused")) done(frame);
        };
        this.socket.send(JSON.stringify(asked), (error) => {
          if (error) done(null);
        });
      });
      if (came?.message !== "rate_limited") return came;
      await pause(AGAIN_MS);
    }
    return null;
  }

  async read(name: string, label: string): Promise<ZoneAnswer | null> {
    const came = await this.said({ type: "zone_get", name, label }, name, label);
    return came?.type === "zone" ? came as unknown as ZoneAnswer : null;
  }

  /** What became of `record`: `kept`, the relay's word of a refusal, or null where nothing was said. */
  async put(record: string, name: string, label: string): Promise<string | null> {
    const came = await this.said({ type: "zone_put", record }, name, label);
    if (came === null) return null;
    if (came.type === "zone_kept") return "kept";
    return String(came.message === "zone_refused" ? came.detail : came.message);
  }
}

/** Two relays of the network, told apart by the keys they state — one where no other answers —, for as long as `use` runs. */
async function withRelays<T>(reached: Reached, options: ZoneOptions, use: (relays: ZoneRelay[]) => Promise<T>): Promise<T> {
  const network = reachedNetwork(reached).name;
  const relays: ZoneRelay[] = [];
  try {
    for (const endpoint of (options.relays?.() ?? reached.round()).slice(0, TRIED)) {
      if (relays.length === RELAYS) break;
      try {
        const relay = await ZoneRelay.open(endpoint, network);
        if (relays.some((other) => other.key === relay.key)) relay.close();
        else relays.push(relay);
      } catch (error) {
        options.log?.("warn", "zone_relay_failed", { relay: relayName(endpoint), reason: relayFailure(error, ANSWER_MS) });
      }
    }
    return await use(relays);
  } finally {
    for (const relay of relays) relay.close();
  }
}

/** The naming of a name's key: the key, and the slot it was named at. */
type Naming = { key: Hex; since: number };

/** The naming `name`'s record holds now, proven: null where the name is nobody's or names no key. */
async function namingOf(reached: Reached, name: string): Promise<Naming | null> {
  const read = await reached.run((chain) => chain.records([{ name_held: name }]));
  return (read.records[0]?.record as { zone?: Naming | null } | null)?.zone ?? null;
}

/** What each of `relays` shows of the label, held to the name's record by the chain's client, the later record first. A
 *  relay's word that says nothing — no answer, a record nobody signed, an older one, one of another naming — is none. */
async function shown(reached: Reached, relays: ZoneRelay[], name: string, label: string, above?: number): Promise<ZoneReading[]> {
  const read = await Promise.all(relays.map(async (relay) => {
    const answer = await relay.read(name, label);
    if (answer === null) return null;
    return reached.run((chain) => chain.zone(name, label, answer, above)).catch((error: unknown) => {
      // What is no answer's form is one relay's fault, and never the end of what the other says.
      if (error instanceof Refused && error.refusal === "answer") return null;
      throw error;
    });
  }));
  return read.filter((one) => one?.reading === "stands" || one?.reading === "nothing").map((one) => one!).sort((a, b) => countOf(b) - countOf(a));
}

const countOf = (reading: ZoneReading): number => ("count" in reading ? reading.count : null) ?? 0;

/**
 * What stands at `label.name`, by what two relays show: `stands` with where it leads, or `nothing`. Null where no relay
 * gave an answer that holds — which is never "nothing stands": ask again, and pay nobody meanwhile. An address that
 * leads to a name is asked again of that name, and `reserved` marks a label the network lets nobody take as a name.
 */
export async function readAddress(reached: Reached, name: string, label: string, options: ZoneOptions = {}): Promise<ZoneReading | null> {
  return withRelays(reached, options, async (relays) => (await shown(reached, relays, name, label, options.above))[0] ?? null);
}

/**
 * `label.name` leads to `to` from now on; to `null`, it is taken back. Signed here by the zone's key and kept by the
 * network's relays, with no transaction and no fee; the count it was given with, to be kept beside the address and named
 * as `above` the next time. Throws {@link AddressNotGiven} where it does not stand by a relay's word.
 */
export async function giveAddress(reached: Reached, zone: ZoneSigner, label: string, to: LeadsTo | null, options: ZoneOptions = {}): Promise<{ count: number }> {
  const key = zoneKey(zone.secret);
  return withRelays(reached, options, async (relays) => {
    let above = options.above ?? 0;
    let why = "unanswered";
    for (let turn = 0; turn < TRIES; turn++) {
      if (turn > 0) await pause(AGAIN_MS);
      const naming = await namingOf(reached, zone.name);
      if (naming === null) throw new AddressNotGiven("no_zone");
      if (naming.key !== key) throw new AddressNotGiven("another_key");
      // Above every count the label has had under this naming, as far as the relays and the caller know.
      above = Math.max(above, ...(await shown(reached, relays, zone.name, label)).map(countOf));
      const record: ZoneRecordForm = { name: zone.name, label, zone: naming, leads_to: to ?? "nothing", count: above + 1 };
      const signature: Hex = `0x${toHex(ed25519.sign(fromHex(reached.light.zoneRecordMessage(record).slice(2)), zone.secret))}`;
      const { record: signed } = reached.light.zoneRecordSigned(record, signature);
      let said: string | null = null;
      for (const relay of relays) {
        said = await relay.put(signed, zone.name, label);
        if (said === "kept") {
          options.log?.("info", "address_given", { relay: relay.name, leads: to === null ? "nothing" : Object.keys(to)[0], turns: turn + 1 });
          return { count: above + 1 };
        }
        // One relay's silence is not the other's; a record refused is refused by each.
        if (said !== null && said !== "unavailable" && said !== "rate_limited") break;
      }
      options.log?.("warn", "address_refused", { why: said ?? "unanswered" });
      if (said === null || said === "unavailable" || said === "rate_limited") throw new AddressNotGiven("unanswered", above + 1);
      why = said;
      // Given a higher count by whoever else holds the key; or the relay's node is a block behind the naming.
      if (said === "stale") above += 1;
      else if (said !== "no_zone") break;
    }
    throw new AddressNotGiven(why, above + 1);
  });
}
