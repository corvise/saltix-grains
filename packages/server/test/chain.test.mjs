// The chain as the SDK reaches it (src/chain.ts): which relays, in which order, what is asked before a task, and a
// failure in a person's words. What a relay's answer is worth is the chain's client's to say, tested with it; how
// the client's turns pass among relays is its `Turns`; and the real calls are lived against the chain's own members
// by Saltix's rehearsal. Here: the release's entry points and a person's own relays, a development network in the
// release's place, and that no word names an address.
import test from "node:test";
import assert from "node:assert/strict";
import { Refused } from "@salarium/client";
import { CHAIN, ChainRelayRefused, chainFailure, chainModule, chainRelays, reachChain } from "../dist/index.js";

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
    [["SALARIUM-RELAY:abc"], 0],
  ]) {
    assert.throws(() => chainRelays(bad), (error) => error instanceof ChainRelayRefused && error.position === at &&
      /^relay \d given: not wss:\/\/host:port\/#<the SHA-256 of its certificate, 64 hex>$/.test(error.message), JSON.stringify(bad));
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
