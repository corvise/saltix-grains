// A relay's endpoint as a person or a relay's own signed word names it (Saltix 41-transport §18.5, §18.7): its text read
// (`wss://host:port/#<the SHA-256 of its certificate>`), and whether it names a public address — an address the node's
// own rule takes, or a name every address of which it takes, looked up within a deadline and dialed at the first of
// them. What finds relays is the chain's client (`found.ts`, `chain.ts`); this is what both hold an endpoint to.
import { lookup as dnsLookup } from "node:dns/promises";
import { isIP } from "node:net";
import { type RelayEndpoint, usableEndpoint } from "./relay.js";

/** How long a relay's name has to be looked up: one not found in time names no public address. */
export const NAME_LOOKUP_MS = 5_000;

/** An endpoint's host and port, what a connection dials whatever the path: one server; null for a URL that does not
 *  parse, which no connection could dial (a relay's text never throws past here: the review of 2026-11-04, where one
 *  ticket naming `wss://a b/` stopped every look with a bare "Invalid URL"). */
const hostPort = (url: string): string | null => {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.hostname === "") return null;
  return `${u.hostname.toLowerCase()}:${u.port || (u.protocol === "wss:" ? "443" : "80")}`;
};

/** Why a ticket's endpoints cannot be told apart: one that is no URL a connection dials (`endpoint`), or one host and

/** An endpoint from `wss://host:port/#<pin>` (or `wss://…` behind a CA's certificate), or null. */
export function endpointOf(text: string): RelayEndpoint | null {
  const hash = text.lastIndexOf("#");
  const url = hash < 0 ? text.trim() : text.slice(0, hash).trim();
  const pin = hash < 0 ? null : text.slice(hash + 1).trim().toLowerCase();
  if (!/^wss:\/\/[^\s#]+$/.test(url) || (pin !== null && !/^[0-9a-f]{64}$/.test(pin)) || hostPort(url) === null) return null;
  const endpoint = { url, cert_sha256: pin };
  return usableEndpoint(endpoint) ? endpoint : null;
}

/** An endpoint's host, without an IPv6 address's brackets; empty for a URL that does not parse (no public host). */
const hostOf = (url: string): string => {
  try {
    return new URL(url).hostname.replace(/^\[|\]$/g, "");
  } catch {
    return "";
  }
};

/** A name's deadline: not found in time. */
const lateError = () => Object.assign(new Error("no answer in time"), { code: "ETIMEDOUT" });

/** The addresses a name is found at by the system (`dns.lookup`, all of them). */
export const systemLookup = async (name: string): Promise<string[]> => (await dnsLookup(name, { all: true, verbatim: true })).map((a) => a.address);

/**
 * The endpoints of `endpoints` that name a public address: an address `hostAllowed` takes, or a name every address
 * of which it takes — dialed at the first of them, so a name found anew elsewhere never moves the connection. A name
 * is looked up within `withinMs`: one relay's slow name never holds the others (the review of 2026-11-04), and one
 * not found in time counts as no public address.
 */
export async function vettedEndpoints(
  endpoints: readonly RelayEndpoint[],
  rule: { hostAllowed: (host: string) => boolean; lookup: (name: string) => Promise<string[]>; withinMs: number },
): Promise<RelayEndpoint[]> {
  const kept = await Promise.all(endpoints.map(async (e): Promise<RelayEndpoint | null> => {
    const host = hostOf(e.url);
    if (isIP(host) !== 0) return rule.hostAllowed(host) ? e : null;
    if (!rule.hostAllowed(host)) return null;
    let addresses: string[];
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      addresses = await Promise.race([
        rule.lookup(host),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(lateError()), rule.withinMs);
        }),
      ]);
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
    return addresses.length > 0 && addresses.every((a) => rule.hostAllowed(a)) ? { ...e, address: addresses[0]! } : null;
  }));
  return kept.filter((e): e is RelayEndpoint => e !== null);
}

/**
 * Whether a ticket's host is one a relay serves the public from, byte for byte the node's rule (its
 * `salarium_types::public::public_host`; the vectors' `public_hosts` hold both): an IPv4 address that is not
 * unspecified, loopback, private, link-local, shared (CGNAT), the IETF's, documentation, benchmarking, reserved,
 * multicast or broadcast; of IPv6 what the registry gives out to be reached from anywhere — 2000::/3 without the IETF's
 * own (2001::/23) and the documentation's parts of it (2001:db8::/32, 3fff::/20) —, never whatever no list of
 * exceptions names, an IPv6 address carrying an IPv4 one (mapped, compatible, NAT64's well-known prefix, 6to4) judged
 * as that one; a name only with a dot and without a `%` (a zone's mark, or a character a parser decodes), and none of
 * the names for no public host (`localhost`, `.local`, `.internal`, `.home.arpa`, `.test`, `.example`, `.invalid`).
 */
export function publicHost(host: string): boolean {
  const h = host.replace(/^\[|\]$/g, "").toLowerCase().replace(/\.$/, "");
  const family = isIP(h);
  if (family === 4) return publicV4(h.split(".").map(Number));
  if (family === 6) {
    const groups = v6Groups(h);
    return groups !== null && publicV6(groups);
  }
  return h.includes(".") && !h.includes("%") && !/(^|\.)(localhost|local|internal|home\.arpa|test|example|invalid)$/.test(h);
}

function publicV4([a, b, c]: number[]): boolean {
  return !(a === 0 || a === 10 || a === 127 || (a === 100 && (b! & 0xc0) === 64) || (a === 169 && b === 254) ||
    (a === 172 && (b! & 0xf0) === 16) || (a === 192 && b === 0 && (c === 0 || c === 2)) || (a === 192 && b === 168) ||
    (a === 198 && (b! & 0xfe) === 18) || (a === 198 && b === 51 && c === 100) || (a === 203 && b === 0 && c === 113) ||
    a! >= 224);
}

function publicV6(g: number[]): boolean {
  const v4 = (hi: number, lo: number) => [hi >> 8, hi & 0xff, lo >> 8, lo & 0xff];
  const zeros = (n: number) => g.slice(0, n).every((x) => x === 0);
  if (zeros(5) && g[5] === 0xffff) return publicV4(v4(g[6]!, g[7]!));
  // Compatible, `::` and `::1` among them: 0.0.0.0 and 0.0.0.1, not public either.
  if (zeros(6)) return publicV4(v4(g[6]!, g[7]!));
  if (g[0] === 0x64 && g[1] === 0xff9b && g.slice(2, 6).every((x) => x === 0)) return publicV4(v4(g[6]!, g[7]!));
  if (g[0] === 0x2002) return publicV4(v4(g[1]!, g[2]!));
  const a = g[0]!;
  const b = g[1]!;
  const globalUnicast = (a & 0xe000) === 0x2000;
  // 2001::/23: tunnels, benchmarks, identifiers that are no addresses — no host's own, as 192.0.0.0/24 of IPv4.
  const ietf = a === 0x2001 && b < 0x0200;
  const documentation = (a === 0x2001 && b === 0x0db8) || (a === 0x3fff && b < 0x1000);
  return globalUnicast && !ietf && !documentation;
}

/** An IPv6 address's eight groups (one `isIP` takes), its dotted IPv4 tail as two of them. */
function v6Groups(text: string): number[] | null {
  let s = text;
  const dotted = /^(.*:)(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(s);
  if (dotted) {
    const [w, x, y, z] = dotted.slice(2).map(Number) as [number, number, number, number];
    s = `${dotted[1]}${((w << 8) | x).toString(16)}:${((y << 8) | z).toString(16)}`;
  }
  const halves = s.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const groups = halves.length === 2 ? [...head, ...Array<string>(8 - head.length - tail.length).fill("0"), ...tail] : head;
  return groups.length === 8 && groups.every((g) => /^[0-9a-f]{1,4}$/.test(g)) ? groups.map((g) => parseInt(g, 16)) : null;
}
