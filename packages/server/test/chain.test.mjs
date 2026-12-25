// The chain as the SDK reaches it (src/chain.ts): which relays, in which order, what is asked before a task, and a
// failure in a person's words. What a relay's answer is worth is the chain's client's to say, tested with it; how
// the client's turns pass among relays is its `Turns`; and the real calls are lived against the chain's own members
// by Saltix's rehearsal. Here: the release's entry points and a person's own relays, a development network in the
// release's place, beside which of them the relays found are read through and what is kept of them between runs
// (the directory itself: found.test.mjs), who witnesses an old start read through a found relay and by which way
// each is asked (the pipe itself: pipe.test.mjs), a ticket a person was handed, read by the chain's client and its
// relay begun by, and that no word names an address or tells a ticket back.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { Refused } from "@salarium/client";
import { CHAIN, ChainRelayRefused, PipeRefused, chainFailure, chainModule, chainRelays, reachChain, relaysFromEnvironment, updateAdvice } from "../dist/index.js";
import { scratch } from "../../../scripts/scratch.mjs";
import { goldenVectors } from "../../../scripts/vectors.mjs";

const PIN = "ab".repeat(32);
const given = (host, port = 30335) => `wss://${host}:${port}/#${PIN}`;

test("the release is of one network: its genesis, its chain id, its addresses' prefix", () => {
  assert.match(CHAIN.genesis, /^[0-9a-f]{64}$/);
  assert.ok(Number.isSafeInteger(CHAIN.chainId) && CHAIN.chainId > 0);
  assert.ok(["salt", "tsalt", "dsalt"].includes(CHAIN.prefix));
  assert.deepEqual({ salt: "mainnet", tsalt: "testnet", dsalt: "devnet" }[CHAIN.prefix], CHAIN.network);
});

test("the relays a person gave are asked in their order, each with its pin, and one that has none is refused by its place", () => {
  const relays = chainRelays([given("relay-a.example.org"), given("relay-b.example.org", 443)]);
  assert.deepEqual(relays.map((relay) => [relay.url, relay.cert_sha256]),
    [["wss://relay-a.example.org:30335/", PIN], ["wss://relay-b.example.org:443/", PIN]]);
  for (const [bad, at] of [
    [["wss://relay-a.example.org:30335/"], 0],
    [[given("relay-a.example.org"), "relay-b.example.org"], 1],
    [[given("relay-a.example.org"), given("relay-b.example.org"), `https://relay-c.example.org/#${PIN}`], 2],
    [["SALARIUM-RELAY:abc", "a relay"], 1],
  ]) {
    assert.throws(() => chainRelays(bad), (error) => error instanceof ChainRelayRefused && error.position === at && error.reason === "form" &&
      /^relay \d given: not wss:\/\/host:port\/#<the SHA-256 of its certificate, 64 hex>, and no relay's ticket \(SALARIUM-RELAY:…\)$/.test(error.message), JSON.stringify(bad));
  }
  // A ticket names a relay found, none of the relays the chain is reached through: beside it the lines given are
  // those, and with it alone the release's entry points — its reader, a reach's, says what it is worth.
  assert.deepEqual(chainRelays([" salarium-relay:abc", given("relay-a.example.org")]).map((relay) => relay.url), ["wss://relay-a.example.org:30335/"]);
  assert.deepEqual(chainRelays(["SALARIUM-RELAY:abc"]).map((relay) => relay.url).sort(), chainRelays().map((relay) => relay.url).sort());
  // A relay's node key may be pinned with it, after its certificate's: the relay is the same one, told apart and
  // named as without it — the key is only what another relay is asked to carry a connection to it by.
  const KEY = "5e".repeat(32);
  assert.deepEqual(chainRelays([`${given("relay-a.example.org")}=${KEY}`]), chainRelays([given("relay-a.example.org")]));
  for (const bad of [`${given("relay-a.example.org")}=${KEY.slice(2)}`, `${given("relay-a.example.org")}=${KEY.toUpperCase()}`,
    `wss://relay-a.example.org:30335/=${KEY}`, `${given("relay-a.example.org")}=${KEY}=${KEY}`]) {
    assert.throws(() => chainRelays([given("relay-b.example.org"), bad]), (error) => error instanceof ChainRelayRefused && error.position === 1, bad);
  }
});

test("the release's entry points are all tried, each pinned, in an order drawn anew", () => {
  const first = chainRelays();
  assert.ok(first.length >= 2, "a release names more than one relay: one reads, another witnesses");
  for (const relay of first) {
    assert.match(relay.url, /^wss:\/\//);
    assert.match(relay.cert_sha256, /^[0-9a-f]{64}$/);
  }
  const names = (relays) => relays.map((relay) => `${relay.url}#${relay.cert_sha256}`);
  assert.equal(new Set(names(first)).size, first.length, "each once");
  // The same relays whatever the order, and not one order for every run: no relay carries every tool's reads.
  const orders = new Set();
  for (let run = 0; run < 64; run += 1) {
    const drawn = names(chainRelays());
    assert.deepEqual([...drawn].sort(), [...names(first)].sort());
    orders.add(drawn.join(" "));
  }
  assert.ok(orders.size > 1, "the order is drawn at each start");
});

test("a chain is reached with nothing asked until its first task, and a development network only through relays given", async () => {
  let asked = 0;
  const ask = async () => {
    asked += 1;
    throw new Error("asked before a task");
  };
  const reached = await reachChain({ relays: [given("relay-a.example.org"), given("relay-b.example.org")], ask });
  assert.equal(asked, 0);
  assert.deepEqual(reached.relays.map((relay) => relay.url), ["wss://relay-a.example.org:30335/", "wss://relay-b.example.org:30335/"]);
  assert.equal(reached.place(), 0);
  assert.match(reached.reader(), /^cert:[0-9a-f]+/, "a relay is named by its certificate's fingerprint, never by its address");
  assert.equal(reached.module, await chainModule(), "the client's module is instantiated once a process");
  // A network other than the release's has none of the release's entry points: its relays are given, or it is a
  // mistake of the caller's — never the release's relays asked for another network's chain.
  const network = { genesis: new Uint8Array([1, 2, 3]), checkpoint: { height: 11, hash: `0x${"cd".repeat(32)}` } };
  await assert.rejects(reachChain({ network }), TypeError);
  await assert.rejects(reachChain({ network, relays: [] }), TypeError);
  assert.equal(asked, 0);
  // Bytes that are no genesis file are refused by the chain's own client as the network is opened, before any relay
  // is asked.
  await assert.rejects(reachChain({ network, relays: [given("relay-a.example.org")], ask }), (error) => error instanceof Refused);
  assert.equal(asked, 0);
});

/** The network of the chain's client's own vectors of its tasks, in the release's place: its genesis file and a
 *  checkpoint of its chain. */
const vectorNetwork = (vectors) => ({
  genesis: Uint8Array.from(Buffer.from(vectors.genesis.slice(2), "hex")),
  checkpoint: vectors.runs.find((run) => run.name.startsWith("a start at a checkpoint: the passage its block ends asked of the node")).task.checkpoint,
});

/** What a look kept at an earlier run: one found relay at one endpoint, and the found relay last read through. */
const keptFound = (through = null) => ({
  looked_at: 5,
  relays: [{
    ticket: "ticket", through_pin: true, node_key: `0x${"c7".repeat(32)}`,
    endpoints: [{ url: "wss://found.example.org:443/", cert_sha256: PIN, address: "192.0.2.34" }],
  }],
  through,
});
const FOUND = "wss://found.example.org:443/";

test("the relays found are read through beside the release's entry points, and beside the relays a person gave only where the host asks", async () => {
  const ask = async () => {
    throw new Error("asked before a task");
  };
  const saved = JSON.stringify({ found: keptFound() });
  // The release's entry points: what was found is there to read through.
  const released = await reachChain({ ask, saved });
  assert.deepEqual(released.found().map((e) => [e.url, e.cert_sha256, e.key, e.address]), [[FOUND, PIN, "c7".repeat(32), "192.0.2.34"]]);
  assert.deepEqual(JSON.parse(released.save()).found, keptFound());
  // A person's relays: those alone are asked, and what was found before is kept as it was read, for a run without them.
  const own = await reachChain({ relays: [given("relay-a.example.org")], ask, saved });
  assert.deepEqual(own.found(), []);
  assert.deepEqual(JSON.parse(own.save()).found, keptFound());
  // … unless its host asks: a rehearsal gives its network's relays and finds the others.
  const asked = await reachChain({ relays: [given("relay-a.example.org")], ask, saved, found: true });
  assert.deepEqual(asked.found().map((e) => e.url), [FOUND]);
  // And a host may keep to the release's entry points alone.
  const alone = await reachChain({ ask, saved, found: false });
  assert.deepEqual(alone.found(), []);
  assert.deepEqual(JSON.parse(alone.save()).found, keptFound());
});

test("a run begins at the found relay last read through, and at the release's own where none was", async () => {
  const run = async (through) => {
    const asked = [];
    const ask = async (endpoint) => {
      asked.push(endpoint.url);
      throw Object.assign(new Error("connect ECONNREFUSED 10.1.2.3:443"), { code: "ECONNREFUSED" });
    };
    const reached = await reachChain({ ask, saved: JSON.stringify({ found: keptFound(through) }), rest: async () => {} });
    const before = { place: reached.place(), reader: reached.reader() };
    await assert.rejects(reached.run((chain) => chain.sync()), (error) => error instanceof Refused && error.refusal === "no_answer");
    return { asked, before, own: reached.relays.map((relay) => relay.url) };
  };
  // Nothing read through a found relay before: the release's own in their order, each before the found one.
  const open = await run(null);
  assert.equal(open.before.place, 0);
  assert.match(open.before.reader, /^cert:[0-9a-f]{8}$/);
  assert.equal(open.asked[0], open.own[0]);
  const found = open.asked.indexOf(FOUND);
  assert.ok(found > 0, "the found relay is asked where none of the release's own answers");
  assert.deepEqual([...new Set(open.asked.slice(0, found))].sort(), [...open.own].sort(), "after every one of them");
  // A found relay read last time — a network that blocks the release's own —: the run goes straight to it, and it is
  // named by its node key, never by an address.
  const blocked = await run(`${FOUND}#${PIN}`);
  assert.equal(blocked.before.place, null);
  assert.equal(blocked.before.reader, "key:c7c7c7c7");
  assert.equal(blocked.asked[0], FOUND);
  // A relay that is kept no more begins nothing.
  const gone = await run(`wss://gone.example.org:443/#${PIN}`);
  assert.equal(gone.before.place, 0);
  assert.equal(gone.asked[0], gone.own[0]);
});

test("an old start read through a found relay is witnessed by the host's own relays, each asked by that relay's pipe and by itself only where the pipe gave no answer", async () => {
  // Nodes that answer what the chain's client's own vectors' member answered: a start at a checkpoint and a sync from
  // it, by a client a day past the newest header — every leg of its way on is its own only once two witnesses show
  // the leg's end, and a found relay is none.
  const vectors = goldenVectors("client-tasks-v1.json");
  const named = (words) => vectors.runs.find((run) => run.name.startsWith(words));
  const runs = [named("a start at a checkpoint: the passage its block ends asked of the node"), named("a sync from that checkpoint")];
  const asking = (request) => JSON.stringify([request.method, request.params]);
  const written = new Map(runs.flatMap((run) => run.steps.filter((step) => step.step.ask !== undefined).map((step) => [asking(step.step.ask.request), step.reply])));
  const network = vectorNetwork(vectors);
  const late = runs[0].now + 86_400_000;
  const KEYS = ["5e".repeat(32), "6f".repeat(32)];
  const OWN = ["wss://relay-a.example.org:30335/", "wss://relay-b.example.org:30335/"];
  /** A run over the two relays given, the network between this computer and them cut — what goes to one by itself
   *  goes nowhere, unless it is `reached` —, each one's pipe through the found relay answering or `refusing`. */
  const run = async ({ refusing = () => null, reached = () => false } = {}) => {
    const asked = [];
    const told = [];
    const ask = async (endpoint, _method, path, _headers, body) => {
      const way = endpoint.through === undefined ? "itself" : "pipe";
      const request = path === "/rpc" ? JSON.parse(new TextDecoder().decode(body)) : null;
      if (endpoint.url !== FOUND) asked.push([OWN.indexOf(endpoint.url), way, request?.method ?? path].join(" "));
      if (way === "pipe") {
        assert.deepEqual([endpoint.through.url, endpoint.through.key, endpoint.key], [FOUND, "c7".repeat(32), KEYS[OWN.indexOf(endpoint.url)]],
          "the relay asked for is named by its own node's key to the found relay that carries");
        const refusal = refusing(endpoint.url);
        if (refusal !== null) throw refusal;
      } else if (endpoint.url !== FOUND && !reached(endpoint.url)) {
        throw Object.assign(new Error("connect ECONNREFUSED 10.1.2.3:30335"), { code: "ECONNREFUSED" });
      }
      const reply = request === null ? undefined : written.get(asking(request));
      return reply === undefined ? { status: 503, headers: {}, body: new TextEncoder().encode("null") }
        : { status: 200, headers: {}, body: new TextEncoder().encode(JSON.stringify({ ...reply, id: request.id })) };
    };
    const reached_ = await reachChain({
      network, relays: OWN.map((url, at) => `${url}#${PIN}=${KEYS[at]}`), found: true, ask, now: () => late, rest: async () => {},
      // Read through the found relay last time, and looked a moment ago: the run begins there, and no look is due.
      saved: JSON.stringify({ found: { ...keptFound(`${FOUND}#${PIN}`), looked_at: late } }),
      on: (event) => told.push(event),
    });
    const newest = await reached_.run((chain) => chain.sync()).then((header) => header.height, (error) => error);
    return { newest, asked, piped: told.filter((event) => event.event === "pin_piped"), held: told.filter((event) => event.event === "head_held") };
  };
  const height = runs[1].steps.at(-1).step.done.height;
  // Each of the host's own is asked through the found relay's pipe and answers there: itself is not asked, and how
  // its pipe stands is told once for the two questions.
  const open = await run();
  assert.equal(open.newest, height);
  assert.deepEqual(open.asked.sort(), ["0 pipe chain_headers", "0 pipe node_status", "1 pipe chain_headers", "1 pipe node_status"]);
  const reader = "c7".repeat(8);
  assert.deepEqual(open.piped.sort((a, b) => a.pin - b.pin), [{ event: "pin_piped", reader, pin: 0 }, { event: "pin_piped", reader, pin: 1 }]);
  assert.deepEqual(open.held.map((event) => [event.reader, event.by, event.pins]), [[reader, "pins", 2]], "the found relay is named as the turns name it");
  // A pipe the found relay refuses — a node key out of date — costs that way alone: the relay is asked by itself,
  // and where that reaches it, it is the witness it was.
  const stale = await run({ refusing: (url) => (url === OWN[1] ? new PipeRefused("unknown_relay") : null), reached: (url) => url === OWN[1] });
  assert.equal(stale.newest, height);
  assert.deepEqual(stale.asked.filter((line) => line.startsWith("1 ")), ["1 pipe chain_headers", "1 itself chain_headers", "1 pipe node_status", "1 itself node_status"]);
  assert.deepEqual(stale.piped.filter((event) => event.pin === 1), [{ event: "pin_piped", reader, pin: 1, refusal: "unknown_relay" }]);
  // Where neither way reaches it, it shows nothing: one witness is not two, and the leg is not the client's.
  const cut = await run({ refusing: (url) => (url === OWN[1] ? new PipeRefused("unreachable") : null) });
  assert.ok(cut.newest instanceof Refused && cut.newest.refusal === "witnesses", String(cut.newest));
});

test("a ticket a person was handed is read with nothing asked: its relay is kept before the others found and the start begins by it", async () => {
  // The tickets the chain's client's own vector of a look names: relays of that network, which stands in the
  // release's place — a development network's relays stand where its machine does.
  const vectors = goldenVectors("client-tasks-v1.json");
  const network = vectorNetwork(vectors);
  const [first, , third] = vectors.runs.find((run) => run.name.startsWith("relays found")).steps.at(-1).step.done.relays;
  const place = (relay) => [relay.endpoints[0].url, relay.endpoints[0].cert_sha256.slice(2), relay.node_key.slice(2)];
  const OWN = [given("relay-a.example.org"), given("relay-b.example.org")];
  const asked = [];
  const told = [];
  const ask = async (endpoint) => {
    asked.push(endpoint.url);
    throw Object.assign(new Error("connect ECONNREFUSED 10.1.2.3:443"), { code: "ECONNREFUSED" });
  };
  const reach = (relays, more = {}) => reachChain({ network, relays, ask, rest: async () => {}, on: (event) => told.push(event), ...more });
  // A ticket among the lines, typed in the other case: the lines are the relays the chain is reached through, and
  // the ticket's relay is the one found — read through, though relays were given.
  const reached = await reach([OWN[0], ` ${first.ticket.toLowerCase()}\n`, OWN[1]]);
  assert.equal(asked.length, 0, "a ticket is read with nothing asked");
  assert.deepEqual(reached.relays.map((relay) => relay.url), ["wss://relay-a.example.org:30335/", "wss://relay-b.example.org:30335/"]);
  assert.deepEqual(reached.found().map((e) => [e.url, e.cert_sha256, e.key]), [place(first)]);
  assert.deepEqual(told, [{ event: "relays_given", given: 1, fresh: 1, kept: 1, places: 1 }]);
  const name = (relay) => `${relay.endpoints[0].url}#${relay.endpoints[0].cert_sha256.slice(2)}`;
  assert.deepEqual(JSON.parse(reached.save()).found, {
    looked_at: 0, through: name(first),
    relays: [{ ticket: first.ticket, through_pin: true, node_key: first.node_key, endpoints: [{ url: first.endpoints[0].url, cert_sha256: first.endpoints[0].cert_sha256.slice(2) }] }],
  }, "kept as the client wrote it, for the host's next run, which needs the ticket no more");
  // The start begins by it: a computer none of its own relays answers comes to the chain by the one handed over.
  await assert.rejects(reached.run((chain) => chain.sync()), (error) => error instanceof Refused && error.refusal === "no_answer");
  assert.equal(asked[0], first.endpoints[0].url);
  assert.deepEqual([...new Set(asked)].sort(), [first.endpoints[0].url, "wss://relay-a.example.org:30335/", "wss://relay-b.example.org:30335/"].sort());
  // The next run, from what was kept and with no ticket, begins there too — its host asks for the relays found, as
  // a release's own run does by itself.
  asked.length = 0;
  const next = await reach(OWN, { saved: reached.save(), found: true });
  await assert.rejects(next.run((chain) => chain.sync()), (error) => error instanceof Refused);
  assert.equal(asked[0], first.endpoints[0].url);
  // Tickets beside what was kept: first, in the person's order, a relay named twice once; the rest after them.
  const more = await reach([...OWN, third.ticket, first.ticket, third.ticket], { saved: JSON.stringify({ found: keptFound(`${FOUND}#${PIN}`) }) });
  assert.deepEqual(more.found().map((e) => e.url), [third.endpoints[0].url, first.endpoints[0].url, FOUND]);
  assert.equal(JSON.parse(more.save()).found.through, name(third));
  assert.deepEqual(told.at(-1), { event: "relays_given", given: 2, fresh: 2, kept: 3, places: 3 });
});

test("a ticket that is none to use refuses the reach by its place and why, before anything is asked, and is never told back", async () => {
  const vectors = goldenVectors("client-tasks-v1.json");
  const network = vectorNetwork(vectors);
  const [first] = vectors.runs.find((run) => run.name.startsWith("relays found")).steps.at(-1).step.done.relays;
  const OWN = given("relay-a.example.org");
  let asked = 0;
  const ask = async () => {
    asked += 1;
    throw new Error("asked before a task");
  };
  const refused = (position, reason, words) => (error) => {
    assert.ok(error instanceof ChainRelayRefused, String(error));
    assert.deepEqual([error.position, error.reason], [position, reason]);
    assert.match(error.message, words);
    assert.ok(!error.message.toUpperCase().includes(first.ticket.slice(15, 40)), "a ticket names a relay to whoever reads it: no word tells it back");
    return true;
  };
  // Another network's — this release's is not the vectors' —, with the ticket alone and beside a line.
  await assert.rejects(reachChain({ relays: [first.ticket], ask }), refused(0, "network", /^relay 1 given: its ticket is none to use — it is of another network \(network\)$/));
  await assert.rejects(reachChain({ relays: [OWN, first.ticket], ask }), refused(1, "network", /^relay 2 given: /));
  // A text that begins as a ticket does and is none: its reader's reason.
  await assert.rejects(reachChain({ network, relays: [OWN, "SALARIUM-RELAY:abc"], ask }),
    refused(1, "encoding", /^relay 2 given: its ticket is none to use — it does not read \(encoding\)$/));
  await assert.rejects(reachChain({ network, relays: [OWN, `${first.ticket.slice(0, -4)}AAAA`], ask }), refused(1, "signature", /it does not read \(signature\)$/));
  // A ticket of a relay that stands where one of the relays given does adds no way to the network.
  await assert.rejects(reachChain({ network, relays: [`${first.endpoints[0].url}#${PIN}`, first.ticket], ask }),
    refused(1, "pinned", /it names a relay that is asked already, and adds no way to the network \(pinned\)$/));
  // What is neither a line nor a ticket is refused as before, at its place among the two kinds.
  await assert.rejects(reachChain({ network, relays: [OWN, first.ticket, "a relay"], ask }), refused(2, "form", /^relay 3 given: not wss:/));
  // A development network is reached through relays given by their lines: a ticket alone names none of its own.
  await assert.rejects(reachChain({ network, relays: [first.ticket], ask }), TypeError);
  // And a host that reads through no relay found is given no ticket: the two say opposite things.
  await assert.rejects(reachChain({ network, relays: [OWN, first.ticket], found: false, ask }), TypeError);
  assert.equal(asked, 0);
});

test("what was brought to one relay is opened through another: the others of the relays given, and the other found ones where a found relay reads", async () => {
  const asked = [];
  const ask = async (endpoint) => {
    asked.push(endpoint.url);
    throw Object.assign(new Error("connect ECONNREFUSED 10.1.2.3:443"), { code: "ECONNREFUSED" });
  };
  const silent = (reached) => assert.rejects(reached.run((chain) => chain.sync()), (error) => error instanceof Refused && error.refusal === "no_answer");
  // One relay given: there is no other, and the reach is its own.
  const single = await reachChain({ relays: [given("relay-a.example.org")], ask });
  assert.equal(single.others(), single);
  // Two given: the other alone is asked, and of one relay there is no other.
  const two = await reachChain({ relays: [given("relay-a.example.org"), given("relay-b.example.org")], ask, rest: async () => {} });
  const other = two.others();
  assert.notEqual(other, two);
  assert.deepEqual(other.relays.map((relay) => relay.url), ["wss://relay-b.example.org:30335/"]);
  await silent(other);
  assert.deepEqual([...new Set(asked)], ["wss://relay-b.example.org:30335/"]);
  assert.equal(other.others(), other);
  // A found relay reads — the release's own gave no answer —: the other found one is asked first, the one that reads
  // never.
  const second = {
    ticket: "ticket-2", through_pin: false, node_key: `0x${"d8".repeat(32)}`,
    endpoints: [{ url: "wss://found-2.example.org:443/", cert_sha256: PIN, address: "192.0.2.35" }],
  };
  const kept = keptFound(`${FOUND}#${PIN}`);
  const blocked = await reachChain({ ask, saved: JSON.stringify({ found: { ...kept, relays: [...kept.relays, second] } }), rest: async () => {} });
  assert.equal(blocked.place(), null);
  asked.length = 0;
  const beside = blocked.others();
  assert.equal(beside.reader(), "key:d8d8d8d8");
  await silent(beside);
  assert.equal(asked[0], "wss://found-2.example.org:443/");
  assert.ok(!asked.includes(FOUND));
  assert.deepEqual([...new Set(asked.slice(1))].filter((url) => url !== asked[0]).sort(), blocked.relays.map((relay) => relay.url).sort(), "then the release's own");
  // The one found relay reads: there is no other that this computer reaches.
  const lone = await reachChain({ ask, saved: JSON.stringify({ found: kept }) });
  assert.equal(lone.others(), lone);
  // One of the release's own reads: the others of them, and what was found where none of those answers.
  const open = await reachChain({ ask, saved: JSON.stringify({ found: keptFound() }), rest: async () => {} });
  asked.length = 0;
  const rest = open.others();
  assert.deepEqual(rest.relays.map((relay) => relay.url), open.relays.slice(1).map((relay) => relay.url));
  await silent(rest);
  assert.ok(!asked.includes(open.relays[0].url));
  const found = asked.indexOf(FOUND);
  assert.ok(found > 0);
  assert.deepEqual([...new Set(asked.slice(0, found))].sort(), rest.relays.map((relay) => relay.url).sort());
});

test("a connection beside the client tries the release's own relays first and the found ones after them, and the found ones first while a found relay reads", async () => {
  const ask = async () => {
    throw new Error("asked before a task");
  };
  const FOUND_2 = "wss://found-2.example.org:443/";
  const second = { ticket: "ticket-2", through_pin: false, node_key: `0x${"d8".repeat(32)}`, endpoints: [{ url: FOUND_2, cert_sha256: PIN, address: "192.0.2.35" }] };
  const saved = (through) => {
    const kept = keptFound(through);
    return JSON.stringify({ found: { ...kept, relays: [...kept.relays, second] } });
  };
  // One of the release's own reads: every one of them comes first, then the found ones in their order.
  const open = await reachChain({ ask, saved: saved(null) });
  const own = open.relays.map((relay) => relay.url);
  const round = open.round().map((relay) => relay.url);
  assert.deepEqual(round.slice(0, own.length).sort(), [...own].sort());
  assert.deepEqual(round.slice(own.length), [FOUND, FOUND_2]);
  // Their order is drawn anew at each round — no relay is the first of every connection —, and the reach's own
  // order, drawn at its start, stands as it was.
  if (own.length > 1) {
    const firsts = new Set();
    for (let rounds = 0; rounds < 400; rounds += 1) firsts.add(open.round()[0].url);
    assert.equal(firsts.size, own.length, "each of the release's own is the first of some round");
  }
  assert.deepEqual(open.relays.map((relay) => relay.url), own);
  // A found relay reads — the release's own gave the chain no answer —: the found ones first, the one that reads at
  // their head, each as it is dialed: at the address its name was found at, named by its node key.
  const blocked = await reachChain({ ask, saved: saved(`${FOUND_2}#${PIN}`) });
  assert.equal(blocked.place(), null);
  const behind = blocked.round();
  assert.deepEqual(behind.slice(0, 2).map((relay) => [relay.url, relay.key, relay.address]),
    [[FOUND_2, "d8".repeat(32), "192.0.2.35"], [FOUND, "c7".repeat(32), "192.0.2.34"]]);
  assert.deepEqual(behind.slice(2).map((relay) => relay.url).sort(), blocked.relays.map((relay) => relay.url).sort(), "then the release's own, all of them");
  // Relays a person gave: those, and nothing found beside them.
  const mine = await reachChain({ relays: [given("relay-a.example.org"), given("relay-b.example.org")], ask, saved: saved(`${FOUND_2}#${PIN}`) });
  assert.deepEqual(mine.round().map((relay) => relay.url).sort(), ["wss://relay-a.example.org:30335/", "wss://relay-b.example.org:30335/"]);
});

test("what is kept between runs holds the client's own and the relays found, and what an earlier SDK kept is read as it was", async () => {
  const ask = async () => {
    throw new Error("asked before a task");
  };
  const first = await reachChain({ ask });
  const kept = JSON.parse(first.save());
  assert.match(kept.client, /^0x[0-9a-f]+$/);
  assert.deepEqual(kept.found, { looked_at: 0, relays: [], through: null });
  // The whole of it, and the client's alone — as an SDK that found no relays wrote it —: the client takes both.
  const events = [];
  for (const saved of [first.save(), kept.client]) {
    const next = await reachChain({ ask, saved, on: (event) => events.push(event) });
    assert.equal(JSON.parse(next.save()).client, kept.client);
  }
  assert.deepEqual(events, []);
  // What is neither is nothing kept: a run from the release's checkpoint, with no relay found.
  for (const saved of ["{", "{\"client\":7,\"found\":7}", "{\"found\":{\"looked_at\":1,\"relays\":[7],\"through\":null}}"]) {
    const next = await reachChain({ ask, saved, on: (event) => events.push(event) });
    assert.deepEqual(next.found(), [], saved);
    assert.deepEqual(JSON.parse(next.save()).found, { looked_at: 0, relays: [], through: null }, saved);
  }
  assert.deepEqual(events, []);
  // And what is no client's own is refused by the client, which says so and starts from the checkpoint.
  const next = await reachChain({ ask, saved: "0x00", on: (event) => events.push(event) });
  assert.deepEqual(events.map((event) => event.event), ["saved_refused"]);
  assert.match(JSON.parse(next.save()).client, /^0x[0-9a-f]+$/);
});

test("a failure on the way to the chain is said in a person's words, with what to do and never an address", () => {
  const said = (refusal) => chainFailure(new Refused(refusal, `refused: ${refusal} at wss://10.1.2.3:30335/`));
  assert.match(said("no_answer"), /^no relay of the network answered/);
  assert.equal(said("timeout"), said("no_answer"));
  assert.match(said("network"), /another network than this release of the SDK was made for.*update the SDK \(git pull, npm install, npm run build/);
  assert.match(said("outside"), /no record as far back as this release's checkpoint: update the SDK/);
  assert.match(said("witnesses"), /could not be confirmed by a second relay/);
  assert.match(said("behind"), /^the relays that answer are behind the chain this computer has already seen: try again/);
  assert.match(said("disputed"), /two certified histories of the chain: nothing is read until that is settled/);
  assert.equal(said("proof"), "a relay's answer did not pass its check (proof)");
  for (const refusal of ["no_answer", "network", "outside", "witnesses", "behind", "disputed", "proof"]) {
    assert.doesNotMatch(said(refusal), /10\.1\.2\.3|wss:|30335/, refusal);
  }
  // A connection's own failure: no address either.
  const refused = Object.assign(new Error("connect ECONNREFUSED 10.1.2.3:30335"), { code: "ECONNREFUSED" });
  assert.doesNotMatch(chainFailure(refused), /10\.1\.2\.3|30335/);
});

test("SALTIX_RELAYS gives pinned lines or tickets, apart by spaces or commas", () => {
  const line = (n) => `wss://relay${n}.example.net:30335/#${String(n).repeat(64)}`;
  assert.deepEqual(relaysFromEnvironment({ SALTIX_RELAYS: ` ${line(1)},${line(2)}\nSALARIUM-RELAY:ABC ` }), [line(1), line(2), "SALARIUM-RELAY:ABC"]);
  assert.deepEqual(relaysFromEnvironment({ SALTIX_RELAYS: "" }), []);
  assert.deepEqual(relaysFromEnvironment({}), []);
});

test("the update's words name the SDK's checkout where it is one, and the public repository where it is not", () => {
  const dir = scratch("sdk-root-");
  assert.equal(updateAdvice(dir), "update to a newer release of the SDK (github.com/corvise/saltix-grains: git pull && npm install && npm run build in its " +
    "checkout), or of the program that carries it");
  mkdirSync(join(dir, ".git"));
  assert.match(updateAdvice(dir), /^update to a newer release/, "a repository that is not the SDK's (the SDK inside a project's node_modules)");
  mkdirSync(join(dir, "packages", "server"), { recursive: true });
  assert.equal(updateAdvice(dir), `update the SDK: git pull && npm install && npm run build in ${dir}`);
  assert.match(updateAdvice(), /git pull && npm install && npm run build/, "this SDK's own, whichever it is");
});
