// The relays found beyond a release's own, as the SDK keeps them (src/found.ts; 41-transport §18.5): what a look's
// answer leaves kept and where a found relay may stand, when the next look is due, which relay a start begins at,
// and what a kept file that is not what was written reads as. Which relays a look keeps is the chain's client's to
// say, and through whom a read goes is its `Turns`', each tested with it; a read through a found relay is lived on
// a network by Saltix's rehearsal.
import test from "node:test";
import assert from "node:assert/strict";
import { FoundRelays } from "../dist/found.js";
import { publicHost } from "../dist/index.js";
import { goldenVectors } from "../../../scripts/vectors.mjs";

const PIN = "ab".repeat(32);
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const key = (n) => `0x${n.toString(16).padStart(2, "0").repeat(32)}`;
/** An endpoint as the SDK dials and keeps one: its pin bare. */
const at = (host, port = 443) => ({ url: `wss://${host}:${port}/`, cert_sha256: PIN });
/** An endpoint as the chain's client names one in a look's answer: its pin `0x` first, as it writes every hash (the
 *  client's own vector of its tasks, *relays found*, which a test below reads). */
const named = ({ url, cert_sha256 }) => ({ url, cert_sha256: cert_sha256 === null ? null : `0x${cert_sha256}` });
/** A relay as a look's answer names it (the client's `RelaysFound`), at `endpoints` given as the SDK dials them. */
const relay = (n, endpoints, throughPin = true) => ({
  license: String(n), node_key: key(n), issued_at: "1766534400000", endpoints: endpoints.map(named), ticket: `ticket-${n}`, through_pin: throughPin,
});
/** A relay as the chain's client reads the ticket a person handed over (its `relayTicket`): what a look names,
 *  without how it came. */
const handed = (n, endpoints) => {
  const { through_pin: _, ...read } = relay(n, endpoints);
  return read;
};

/** What stands for the public addresses here: the documentation's own, beside whatever the SDK's rule takes. */
const documentation = (host) => publicHost(host) || host.startsWith("192.0.2.");
/** Where the names of these tests are found: one at public addresses, one inside somebody's network, one at both,
 *  one nowhere, and one whose answer never comes. */
const names = async (name) => {
  const found = {
    "relay-a.example.org": ["192.0.2.34", "192.0.2.134"],
    "inside.example.org": ["10.1.2.3"],
    "both.example.org": ["192.0.2.35", "192.168.1.9"],
    "nowhere.example.org": [],
  }[name];
  if (name === "slow.example.org") return new Promise(() => {});
  if (found === undefined) throw Object.assign(new Error("not found"), { code: "ENOTFOUND" });
  return found;
};

/** A directory over `kept` with a clock the test sets, and what it told. */
function directory(kept = undefined, options = {}) {
  const clock = { now: 1_000 * DAY };
  const told = [];
  const pins = [at("pin-1.example.org", 30335), at("pin-2.example.org", 30335)];
  const found = new FoundRelays({
    kept, pins, place: (endpoint) => ({ node: { at: endpoint.url } }), hostAllowed: documentation, lookup: names, lookupMs: 50,
    now: () => clock.now, on: (event) => told.push(event), ...options,
  });
  return { found, clock, told, pins };
}

/** What `found` keeps, as its host's file gives it back at the next run. */
const written = (found) => JSON.parse(JSON.stringify(found.kept()));

test("the answer the chain's client's own vector gives a look is kept whole: every relay it names is one to dial", async () => {
  // The client's word, not a stand-in's: the form of a look's answer is the client's to say, and a field the SDK
  // reads another way keeps nothing — a pin read bare where the client writes `0x` first kept no relay on a
  // network, with every test of stand-ins passing (2026-12-24).
  const run = goldenVectors("client-tasks-v1.json").runs.find((one) => one.name.startsWith("relays found"));
  const answer = run.steps.at(-1).step.done;
  assert.ok(answer.relays.length >= 2 && answer.relays.every((one) => one.endpoints.length > 0), "the vector's look kept relays, each at an endpoint");
  const { found, told } = directory(undefined, { hostAllowed: () => true });
  await found.took(answer, true);
  assert.deepEqual(told, [{ event: "relays_kept", through: "pin", kept: answer.relays.length, fresh: answer.relays.length, places: answer.relays.length, private: 0, unread: answer.unread }]);
  assert.deepEqual(
    found.relays().map((place) => place.endpoint),
    answer.relays.map((one) => ({ url: one.endpoints[0].url, cert_sha256: one.endpoints[0].cert_sha256.slice(2), key: one.node_key.slice(2) })),
    "each at the endpoint its ticket names, the pin and the key as the SDK dials them",
  );
  assert.deepEqual(found.known(true).kept, answer.relays.map(({ ticket, through_pin }) => ({ ticket, through_pin })), "and given back to the next look as the client gave them");
  const again = new FoundRelays({ kept: written(found), pins: [], place: (endpoint) => ({ node: { at: endpoint.url } }), hostAllowed: () => true, lookup: names, lookupMs: 50, now: () => 0 });
  assert.equal(again.relays().length, answer.relays.length, "and read back from the host's file at the next run");
});

test("with nothing kept there is no relay beyond the release's own, no start at one, and a look is due at once", () => {
  const { found } = directory();
  assert.deepEqual(found.relays(), []);
  assert.deepEqual(found.endpoints(), []);
  assert.equal(found.begin(), undefined);
  assert.equal(found.due(), true);
  assert.deepEqual(found.kept(), { looked_at: 0, relays: [], through: null });
});

test("a look's answer is kept, each relay at its endpoints that name a public address and at the address its name was found at", async () => {
  const { found, told, clock } = directory();
  await found.took({
    relays: [
      relay(1, [at("relay-a.example.org"), at("10.0.0.5"), at("192.0.2.40", 8443)]),
      relay(2, [at("inside.example.org"), at("both.example.org"), at("nowhere.example.org"), at("unknown.example.org"), at("slow.example.org")]),
      relay(3, [at("localhost"), { url: "https://relay-a.example.org/", cert_sha256: PIN }, { url: "wss://relay-a.example.org:443/", cert_sha256: "ab" }], false),
    ],
    unread: 2,
  }, true);
  const kept = found.kept();
  assert.equal(kept.looked_at, clock.now);
  // Kept: the ticket, how it came, the node key and the endpoints — nothing else of what a look's answer says of a relay.
  assert.deepEqual(kept.relays, [
    // A name is dialed at the first address it was found at; an address stands as it is.
    {
      ticket: "ticket-1", through_pin: true, node_key: key(1),
      endpoints: [{ url: "wss://relay-a.example.org:443/", cert_sha256: PIN, address: "192.0.2.34" }, { url: "wss://192.0.2.40:8443/", cert_sha256: PIN }],
    },
    // A name found inside somebody's network, at an address of one beside a public one, nowhere, not at all, or not in
    // time is no place to read at: the relay is kept by its ticket — the next look says it is known — and read nowhere.
    { ticket: "ticket-2", through_pin: true, node_key: key(2), endpoints: [] },
    { ticket: "ticket-3", through_pin: false, node_key: key(3), endpoints: [] },
  ]);
  // Told in counts, never an address: three relays kept, all new, read at two endpoints; of the nine endpoints that
  // could be one — an address that is no relay's (`https:`, a pin that is none) is not counted — seven named no public
  // address.
  assert.deepEqual(told, [{ event: "relays_kept", through: "pin", kept: 3, fresh: 3, places: 2, private: 7, unread: 2 }]);
  assert.doesNotMatch(JSON.stringify(told), /example|192\.0\.2\.|wss:/);
  const places = found.relays();
  assert.deepEqual(places.map((place) => [place.name, place.key]), [
    [`wss://relay-a.example.org:443/#${PIN}`, key(1)], [`wss://192.0.2.40:8443/#${PIN}`, key(1)],
  ]);
  assert.deepEqual(places[0].node, { at: "wss://relay-a.example.org:443/" }, "a found relay's place is its host's own making");
  assert.deepEqual(found.endpoints().map((e) => [e.url, e.cert_sha256, e.key, e.address ?? null]), [
    ["wss://relay-a.example.org:443/", PIN, key(1).slice(2), "192.0.2.34"], ["wss://192.0.2.40:8443/", PIN, key(1).slice(2), null],
  ]);
  // The next look, through a found relay this time: the same relay is not new, the one gone is kept no more.
  await found.took({ relays: [relay(1, [at("relay-a.example.org")]), relay(4, [at("192.0.2.41")], false)], unread: 0 }, false);
  assert.deepEqual(told[1], { event: "relays_kept", through: "found", kept: 2, fresh: 1, places: 2, private: 0, unread: 0 });
  assert.deepEqual(found.kept().relays.map((each) => each.ticket), ["ticket-1", "ticket-4"]);
});

test("a place is made once for an endpoint while its relay is kept there", async () => {
  const { found } = directory();
  await found.took({ relays: [relay(1, [at("relay-a.example.org"), at("192.0.2.40")])], unread: 0 }, true);
  const [first, second] = found.relays();
  assert.notEqual(first, second);
  assert.equal(found.relays()[0], first);
  await found.took({ relays: [relay(2, [at("192.0.2.41")]), relay(1, [at("192.0.2.40"), at("relay-a.example.org")])], unread: 0 }, true);
  const again = found.relays();
  assert.equal(again.find((place) => place.name === first.name), first, "the same endpoint of the same relay after another look");
  assert.equal(again.find((place) => place.name === second.name), second);
  // Another relay at the same endpoint is another place: a place is its relay's.
  await found.took({ relays: [relay(5, [at("relay-a.example.org")])], unread: 0 }, true);
  const [other] = found.relays();
  assert.equal(other.name, first.name);
  assert.notEqual(other, first);
  assert.equal(other.key, key(5));
});

test("an endpoint two relays name is one place, the first's: the turns are handed no two places of a name", async () => {
  const { found, told } = directory();
  // The second relay's ticket names the first's endpoint beside its own — a relay says where it stands, and nothing
  // holds one from naming another's place.
  await found.took({ relays: [relay(1, [at("relay-a.example.org")]), relay(5, [at("relay-a.example.org"), at("192.0.2.41")])], unread: 0 }, true);
  const places = found.relays();
  assert.deepEqual(places.map((place) => [place.name, place.key]), [
    [`wss://relay-a.example.org:443/#${PIN}`, key(1)], [`wss://192.0.2.41:443/#${PIN}`, key(5)],
  ]);
  assert.equal(new Set(places.map((place) => place.name)).size, places.length);
  assert.deepEqual(found.endpoints().map((e) => e.key), [key(1).slice(2), key(5).slice(2)]);
  // Told as it is read: two places, and no endpoint of the three counted as one that named no public address.
  assert.deepEqual(told, [{ event: "relays_kept", through: "pin", kept: 2, fresh: 2, places: 2, private: 0, unread: 0 }]);
  // Each relay is kept as the look gave it — the next look says both are known —, and the same holds at the next run.
  assert.deepEqual(found.kept().relays.map((each) => [each.ticket, each.endpoints.length]), [["ticket-1", 1], ["ticket-5", 2]]);
  assert.deepEqual(directory(written(found)).found.relays().map((place) => [place.name, place.key]), places.map((place) => [place.name, place.key]));
  // Read through, it is the one place first and begins the next run once.
  found.answered(places[0]);
  assert.deepEqual(found.relays(), places);
  found.answered(places[1]);
  assert.deepEqual(found.relays(), [places[1], places[0]]);
  // In the other order the endpoint is the other relay's place: still one.
  await found.took({ relays: [relay(5, [at("relay-a.example.org"), at("192.0.2.41")]), relay(1, [at("relay-a.example.org")])], unread: 0 }, true);
  assert.deepEqual(found.relays().map((place) => [place.name, place.key]), [
    [`wss://192.0.2.41:443/#${PIN}`, key(5)], [`wss://relay-a.example.org:443/#${PIN}`, key(5)],
  ]);
});

test("a name a later look found at another address is dialed there, and a relay kept no more leaves no place behind", async () => {
  const where = { "moving.example.org": ["192.0.2.50"] };
  const made = [];
  const { found } = directory(undefined, {
    lookup: async (name) => where[name] ?? [],
    place: (endpoint) => { made.push(endpoint.address ?? endpoint.url); return { node: { at: endpoint.url } }; },
  });
  const look = () => found.took({ relays: [relay(1, [at("moving.example.org"), at("192.0.2.40")]), relay(2, [at("192.0.2.41")])], unread: 0 }, true);
  await look();
  const [moving, still, second] = found.relays();
  assert.equal(moving.endpoint.address, "192.0.2.50");
  assert.deepEqual(made, ["192.0.2.50", "wss://192.0.2.40:443/", "wss://192.0.2.41:443/"]);
  // The name is found elsewhere at the next look: the place of that name is made anew, for the address it is dialed
  // at now, and the places nothing changed for are the ones they were.
  where["moving.example.org"] = ["192.0.2.51"];
  await look();
  const [moved, stillThere, secondThere] = found.relays();
  assert.equal(moved.name, moving.name);
  assert.notEqual(moved, moving);
  assert.equal(moved.endpoint.address, "192.0.2.51");
  assert.equal(stillThere, still);
  assert.equal(secondThere, second);
  assert.deepEqual(made.slice(3), ["192.0.2.51"]);
  // A relay the look keeps no more, then keeps again: its place is made anew — nothing of it was held meanwhile.
  await found.took({ relays: [relay(1, [at("192.0.2.40")])], unread: 0 }, true);
  assert.deepEqual(found.relays(), [still]);
  await look();
  assert.equal(found.relays()[1], still);
  assert.notEqual(found.relays()[2], second);
  assert.deepEqual(made.slice(4), ["192.0.2.51", "wss://192.0.2.41:443/"]);
});

test("a look is due a day after the last while the release's relays read, an hour after it while a found one does, and an hour after one that came to nothing", async () => {
  const { found, clock } = directory();
  await found.took({ relays: [relay(1, [at("192.0.2.40")])], unread: 0 }, true);
  assert.equal(found.due(), false);
  clock.now += DAY - 1;
  assert.equal(found.due(), false, "a day less a millisecond");
  clock.now += 1;
  assert.equal(found.due(), true, "a day");
  // A look that came to nothing is not made again at once, and is an hour on.
  found.missed();
  assert.equal(found.due(), false);
  clock.now += HOUR - 1;
  assert.equal(found.due(), false);
  clock.now += 1;
  assert.equal(found.due(), true);
  // One that came to its answer is waited for a day again.
  await found.took({ relays: [relay(1, [at("192.0.2.40")])], unread: 0 }, true);
  assert.equal(found.due(), false);
  // Read through a found relay, the release's own are looked through again an hour after the last look.
  const [place] = found.relays();
  found.answered(place);
  clock.now += HOUR - 1;
  assert.equal(found.due(), false);
  clock.now += 1;
  assert.equal(found.due(), true);
  // One of the release's relays reads again: a day once more.
  found.answered(undefined);
  assert.equal(found.due(), false);
  clock.now += DAY;
  assert.equal(found.due(), true);
  // A clock set back since the last look counts as the time passed: no look waits for a clock to come round.
  await found.took({ relays: [], unread: 0 }, true);
  assert.equal(found.due(), false);
  clock.now -= 3 * DAY;
  assert.equal(found.due(), true);
});

test("the found relay last read through is kept, begins the next run and stands first among the found", async () => {
  const { found } = directory();
  await found.took({ relays: [relay(1, [at("192.0.2.40")]), relay(2, [at("relay-a.example.org"), at("192.0.2.41")])], unread: 0 }, true);
  assert.equal(found.begin(), undefined, "nothing was read through a found relay yet");
  const [first, second, through] = found.relays();
  found.answered(through);
  assert.equal(found.kept().through, through.name);
  assert.deepEqual(found.relays(), [through, first, second], "the one last read through first, the others in their order");
  // The next run of the host, from what its file kept.
  const next = directory(written(found)).found;
  assert.equal(next.begin()?.name, through.name);
  assert.equal(next.begin()?.key, key(2));
  assert.deepEqual(next.relays().map((place) => place.name), [through.name, first.name, second.name]);
  assert.equal(next.begin(), next.relays()[0], "the place a run begins at is the one the turns are handed among the found");
  // One of the release's relays answered: the next run begins with them.
  next.answered(undefined);
  assert.equal(next.kept().through, null);
  assert.equal(directory(written(next)).found.begin(), undefined);
  // The relay last read through is among the found no more: a run begins with the release's own.
  found.answered(through);
  await found.took({ relays: [relay(1, [at("192.0.2.40")])], unread: 0 }, false);
  assert.equal(directory(written(found)).found.begin(), undefined);
});

test("a relay whose ticket a person handed over is kept before the others by a pin's word and begins the next run, and the next look keeps it or lets it go", async () => {
  const { found, told, clock } = directory();
  await found.took({ relays: [relay(1, [at("192.0.2.40")], false), relay(2, [at("192.0.2.41")])], unread: 0 }, true);
  const looked = found.kept().looked_at;
  told.length = 0;
  clock.now += HOUR;
  // Two tickets, the second of a relay kept already by a found relay's word: both before the rest, in the person's
  // order, each read where a look's relay is — at a public address.
  assert.deepEqual(await found.given([handed(3, [at("relay-a.example.org"), at("inside.example.org")]), handed(1, [at("192.0.2.40")])]), [null, null]);
  assert.deepEqual(found.kept().relays.map((kept) => [kept.node_key, kept.through_pin]), [[key(3), true], [key(1), true], [key(2), true]]);
  assert.deepEqual(found.kept().relays[0].endpoints, [{ ...at("relay-a.example.org"), address: "192.0.2.34" }]);
  assert.equal(found.kept().through, `wss://relay-a.example.org:443/#${PIN}`, "the first of them is the next to be read through");
  assert.equal(found.kept().looked_at, looked, "a ticket taken is no look: when the next is due stands");
  assert.equal(found.begin()?.key, key(3));
  assert.deepEqual(found.relays().map((place) => place.key), [key(3), key(1), key(2)]);
  assert.deepEqual(told, [{ event: "relays_given", given: 2, fresh: 1, kept: 3, places: 3 }], "counts, and no address");
  // One relay named by two tickets is kept once, by the first.
  assert.deepEqual(await found.given([handed(4, [at("192.0.2.44")]), handed(4, [at("192.0.2.45")])]), [null, null]);
  assert.deepEqual(found.kept().relays.map((kept) => kept.node_key), [key(4), key(3), key(1), key(2)]);
  assert.deepEqual(found.kept().relays[0].endpoints, [at("192.0.2.44")]);
  assert.deepEqual(told.at(-1), { event: "relays_given", given: 1, fresh: 1, kept: 4, places: 4 });
  // The host's file gives it back at the next run, and the next look is given its ticket as a pin's word.
  const next = directory(written(found)).found;
  assert.equal(next.begin()?.key, key(4));
  assert.deepEqual(next.known(false).kept[0], { ticket: "ticket-4", through_pin: true });
  // A look keeps what it proves: a handed relay it names no more is kept no more, and no run begins by it.
  await next.took({ relays: [relay(1, [at("192.0.2.40")])], unread: 0 }, false);
  assert.deepEqual(next.kept().relays.map((kept) => kept.node_key), [key(1)]);
  assert.equal(next.begin(), undefined);
  // No more than a look keeps: the handed ones first, the oldest of the rest let go.
  const full = directory().found;
  await full.took({ relays: Array.from({ length: 16 }, (_, n) => relay(n + 10, [at(`192.0.2.${n + 60}`)])), unread: 0 }, true);
  assert.deepEqual(await full.given([handed(1, [at("192.0.2.40")])]), [null]);
  assert.deepEqual([full.kept().relays.length, full.kept().relays[0].node_key, full.kept().relays.at(-1).node_key], [16, key(1), key(24)]);
});

test("a handed ticket's relay that is none to dial is refused by why — no endpoint the SDK dials, only places of the host's own, no public address —, all the tickets given or none", async () => {
  const { found, told } = directory();
  await found.took({ relays: [relay(1, [at("192.0.2.40")])], unread: 0 }, true);
  const before = written(found);
  told.length = 0;
  assert.deepEqual(await found.given([
    handed(2, [at("192.0.2.41")]),
    handed(3, [{ url: "https://192.0.2.42/", cert_sha256: PIN }, { url: "wss://192.0.2.43:443/", cert_sha256: "zz" }]),
    handed(4, [at("inside.example.org"), at("10.0.0.7"), at("slow.example.org"), at("pin-1.example.org", 30335)]),
    // Where a place of the host's own stands, whatever certificate the ticket names there and however the name is written.
    handed(5, [at("pin-1.example.org", 30335), { url: "wss://PIN-2.example.org.:30335/", cert_sha256: "cd".repeat(32) }]),
    handed(6, []),
  ]), [null, "endpoint", "private", "pinned", "endpoint"]);
  assert.deepEqual(written(found), before, "one ticket refused, and none of them is kept");
  assert.deepEqual(told, []);
  // A relay that stands where a place of the host's own does and elsewhere is read at the other place alone.
  assert.deepEqual(await found.given([handed(5, [at("pin-1.example.org", 30335), at("192.0.2.44")])]), [null]);
  assert.deepEqual(found.kept().relays[0].endpoints, [at("192.0.2.44")]);
  // No ticket given: nothing changes, and nothing is told.
  const kept = written(found);
  told.length = 0;
  assert.deepEqual(await found.given([]), []);
  assert.deepEqual([written(found), told], [kept, []]);
});

test("a look is told the tickets kept with how each came, and the release's relays to leave out", async () => {
  const { found, pins } = directory();
  assert.deepEqual(found.known(true), { kept: [], pins: pins.map((pin) => pin.url), through_pin: true });
  await found.took({ relays: [relay(1, [at("192.0.2.40")]), relay(2, [at("inside.example.org")], false)], unread: 0 }, true);
  assert.deepEqual(found.known(false), {
    kept: [{ ticket: "ticket-1", through_pin: true }, { ticket: "ticket-2", through_pin: false }],
    pins: ["wss://pin-1.example.org:30335/", "wss://pin-2.example.org:30335/"],
    through_pin: false,
  });
});

test("a look's answer is read in the chain's client's own form, a pin `0x` first, and kept in the SDK's", async () => {
  const { found, told } = directory();
  const answered = relay(1, []);
  // As the client names them: a pinned endpoint, and one a CA vouches for. Then pins written any other way — bare,
  // as the SDK's own endpoints carry one; in capitals; short —, each no pin, its endpoint none to dial.
  answered.endpoints = [
    { url: "wss://192.0.2.40:8443/", cert_sha256: `0x${PIN}` },
    { url: "wss://relay-a.example.org:443/", cert_sha256: null },
    { url: "wss://192.0.2.41:8443/", cert_sha256: PIN },
    { url: "wss://192.0.2.42:8443/", cert_sha256: `0X${PIN}` },
    { url: "wss://192.0.2.43:8443/", cert_sha256: "0xabcd" },
  ];
  await found.took({ relays: [answered], unread: 0 }, true);
  assert.deepEqual(found.endpoints().map((e) => [e.url, e.cert_sha256, e.address ?? null]),
    [["wss://192.0.2.40:8443/", PIN, null], ["wss://relay-a.example.org:443/", null, "192.0.2.34"]]);
  assert.deepEqual(written(found).relays[0].endpoints,
    [{ url: "wss://192.0.2.40:8443/", cert_sha256: PIN }, { url: "wss://relay-a.example.org:443/", cert_sha256: null, address: "192.0.2.34" }]);
  assert.deepEqual({ kept: told[0].kept, places: told[0].places, private: told[0].private }, { kept: 1, places: 2, private: 0 },
    "an endpoint whose pin is none is no endpoint: it is not counted among those at no public address");
});

test("a development network's found relays stand wherever its host says", async () => {
  const { found, told } = directory(undefined, { hostAllowed: () => true });
  await found.took({ relays: [relay(1, [at("127.0.0.1", 44001), at("inside.example.org")])], unread: 0 }, true);
  assert.deepEqual(found.endpoints().map((e) => [e.url, e.address ?? null]), [["wss://127.0.0.1:44001/", null], ["wss://inside.example.org:443/", "10.1.2.3"]]);
  assert.equal(told[0].private, 0);
});

test("a kept file that is not what was written reads as nothing kept, whole", async () => {
  const { found } = directory();
  await found.took({ relays: [relay(1, [at("relay-a.example.org")]), relay(2, [at("192.0.2.41")])], unread: 0 }, true);
  found.answered(found.relays()[0]);
  const good = written(found);
  assert.deepEqual(directory(good).found.kept(), good, "what was written reads as it was");
  const changed = (change) => {
    const kept = structuredClone(good);
    change(kept);
    return kept;
  };
  const nothing = { looked_at: 0, relays: [], through: null };
  for (const [what, kept] of [
    ["no file", undefined],
    ["no object", "found"],
    ["null", null],
    ["a list", [good]],
    ["no time", changed((kept) => delete kept.looked_at)],
    ["a time before the clock's first", changed((kept) => { kept.looked_at = -1; })],
    ["a time that is no whole number", changed((kept) => { kept.looked_at = 1.5; })],
    ["relays that are no list", changed((kept) => { kept.relays = {}; })],
    ["more relays than a look keeps", changed((kept) => { kept.relays = Array.from({ length: 17 }, () => kept.relays[0]); })],
    ["a relay that is none", changed((kept) => { kept.relays[1] = null; })],
    ["a relay with no ticket", changed((kept) => { kept.relays[0].ticket = ""; })],
    ["a relay with no word of how it came", changed((kept) => { delete kept.relays[0].through_pin; })],
    ["a node key that is none", changed((kept) => { kept.relays[1].node_key = "0x12"; })],
    ["a node key in capitals", changed((kept) => { kept.relays[1].node_key = `0x${"AB".repeat(32)}`; })],
    ["endpoints that are no list", changed((kept) => { kept.relays[0].endpoints = "wss://relay-a.example.org:443/"; })],
    ["more endpoints than a record names", changed((kept) => { kept.relays[0].endpoints = Array.from({ length: 9 }, () => kept.relays[0].endpoints[0]); })],
    ["an endpoint that is no relay's", changed((kept) => { kept.relays[0].endpoints[0].url = "https://relay-a.example.org/"; })],
    ["an endpoint whose pin is none", changed((kept) => { kept.relays[0].endpoints[0].cert_sha256 = "abcd"; })],
    ["an endpoint whose address is no text", changed((kept) => { kept.relays[0].endpoints[0].address = 7; })],
    ["a relay last read through that is no name", changed((kept) => { kept.through = 7; })],
  ]) {
    const read = directory(kept).found;
    assert.deepEqual(read.kept(), nothing, what);
    assert.deepEqual(read.relays(), [], what);
    assert.equal(read.due(), true, what);
  }
});
