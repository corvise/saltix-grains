// The addresses under a name (src/zones.ts; Saltix 59-zones): what a service gives, and what a reader believes, over two
// relays and a chain the test plays. What a record is and whether an answer holds are the chain's client's own, tested
// with it: here the client reads a record as the words it was made of.
import test from "node:test";
import assert from "node:assert/strict";
import { WebSocketServer } from "ws";
import { ed25519 } from "@noble/curves/ed25519";
import { Refused } from "@salarium/client";
import { AddressNotGiven, giveAddress, readAddress, toBase64Url, toHex, verifyEd25519, zoneKey } from "../dist/index.js";

const SECRET = new Uint8Array(32).fill(7);
const KEY = zoneKey(SECRET);
const ANNA = { account: `0x${"aa".repeat(20)}` };
const OLEG = { account: `0x${"bb".repeat(20)}` };
const hexOf = (text) => `0x${Buffer.from(text).toString("hex")}`;
const signedOver = (record) => hexOf(`zone ${JSON.stringify(record)}`);

/** A relay: the records it holds by label, what it was asked, and how it answers — `says` a test's own answers, a frame
 *  or several, and `hello` what it says of itself first. */
async function relayOf(t, seed, { held = new Map(), network = "devnet", says = {}, hello = {} } = {}) {
  const wss = new WebSocketServer({ port: 0, host: "127.0.0.1" });
  await new Promise((done) => wss.once("listening", done));
  t.after(() => {
    for (const ws of wss.clients) ws.terminate();
    wss.close();
  });
  const relay = { held, asked: [], opened: 0, says, endpoint: { url: `ws://127.0.0.1:${wss.address().port}`, cert_sha256: null } };
  wss.on("connection", (ws) => {
    relay.opened++;
    ws.send(JSON.stringify({ type: "hello", network, nonce: toBase64Url(new Uint8Array(16)), sts: 1, relay: toBase64Url(new Uint8Array(32).fill(seed)), ...hello }));
    ws.on("message", (data) => {
      const f = JSON.parse(data.toString());
      relay.asked.push(f);
      const own = relay.says[f.type]?.(f, relay.asked.filter((one) => one.type === f.type).length);
      if (own !== undefined) return own === null ? undefined : [own].flat().forEach((frame) => ws.send(JSON.stringify(frame)));
      if (f.type === "zone_get") return ws.send(JSON.stringify({ type: "zone", name: f.name, label: f.label, record: held.get(f.label) }));
      const { record } = JSON.parse(f.record);
      const before = held.has(record.label) ? JSON.parse(held.get(record.label)).record.count : 0;
      if (record.count <= before) return ws.send(JSON.stringify({ type: "error", message: "zone_refused", detail: "stale", name: record.name, label: record.label }));
      held.set(record.label, f.record);
      ws.send(JSON.stringify({ type: "zone_kept", name: record.name, label: record.label, count: record.count }));
    });
  });
  return relay;
}

/** A chain that names `zone` as the key of every name, over `relays`. */
function reachOf(relays, zone = { key: KEY, since: 40 }) {
  const world = { zone, namings: 0 };
  const chain = {
    records: async () => ({ height: 9, records: [{ record: world.zone === undefined ? null : { zone: world.zone } }] }),
    async zone(name, label, answer, holds = 0) {
      if (answer.record !== undefined && !answer.record.startsWith("{")) throw new Refused("answer", "no `zone` frame of a relay's");
      const says = { height: 9, zone: world.zone, clock: 100, reserved: label === "support" };
      if (answer.record === undefined) return { ...says, reading: holds > 0 ? "below" : "nothing", count: null };
      const { record, signature } = JSON.parse(answer.record);
      if (!verifyEd25519(Buffer.from(KEY.slice(2), "hex"), Buffer.from(signedOver(record).slice(2), "hex"), Buffer.from(signature.slice(2), "hex"))) return { ...says, reading: "unsigned" };
      if (record.count < holds) return { ...says, reading: "below" };
      return record.leads_to === "nothing" ? { ...says, reading: "nothing", count: record.count } : { ...says, reading: "stands", target: record.leads_to, count: record.count, until: 0 };
    },
  };
  return {
    world,
    round: () => relays.map((relay) => relay.endpoint),
    run: (task) => task(chain),
    light: {
      status: { chain: { prefix: "dsalt", genesis: `0x${"11".repeat(32)}` } },
      zoneRecordMessage: signedOver,
      zoneRecordSigned: (record, signature) => ({ type: "zone_put", record: JSON.stringify({ record, signature }) }),
    },
  };
}

const signed = (record, secret = SECRET) =>
  JSON.stringify({ record, signature: `0x${toHex(ed25519.sign(Buffer.from(signedOver(record).slice(2), "hex"), secret))}` });
const recordOf = (label, leads_to, count) => ({ name: "x", label, zone: { key: KEY, since: 40 }, leads_to, count });
const zone = { name: "x", secret: SECRET };
const puts = (relay) => relay.asked.filter((one) => one.type === "zone_put").length;
const why = (word) => (error) => error instanceof AddressNotGiven && error.why === word;

test("an address given is read where it leads, given again it leads elsewhere, and taken back it leads nowhere", async (t) => {
  const held = new Map();
  const reached = reachOf([await relayOf(t, 1, { held }), await relayOf(t, 2, { held })]);
  assert.deepEqual(await giveAddress(reached, zone, "vanya", ANNA), { count: 1 });
  const read = await readAddress(reached, "x", "vanya");
  assert.deepEqual([read.reading, read.target, read.count], ["stands", ANNA, 1]);
  assert.deepEqual(await giveAddress(reached, zone, "vanya", OLEG), { count: 2 });
  assert.deepEqual((await readAddress(reached, "x", "vanya")).target, OLEG);
  assert.deepEqual(await giveAddress(reached, zone, "vanya", null), { count: 3 });
  assert.deepEqual([(await readAddress(reached, "x", "vanya")).reading, (await readAddress(reached, "x", "vanya")).count], ["nothing", 3]);
});

test("of two relays the one that shows the later record is believed, whichever answered first", async (t) => {
  for (const order of [[0, 1], [1, 0]]) {
    const relays = [
      await relayOf(t, 1, { held: new Map([["vanya", signed(recordOf("vanya", OLEG, 1))]]) }),
      await relayOf(t, 2, { held: new Map([["vanya", signed(recordOf("vanya", ANNA, 5))]]) }),
    ];
    const reached = reachOf(order.map((i) => relays[i]));
    assert.deepEqual((await readAddress(reached, "x", "vanya")).target, ANNA);
    // What is given next stands above both.
    assert.deepEqual(await giveAddress(reached, zone, "vanya", OLEG), { count: 6 });
  }
});

test("one relay under two addresses is one relay, and another is asked beside it", async (t) => {
  const [one, again, two] = [await relayOf(t, 1), await relayOf(t, 1), await relayOf(t, 2, { held: new Map([["vanya", signed(recordOf("vanya", ANNA, 2))]]) })];
  assert.deepEqual((await readAddress(reachOf([one, again, two]), "x", "vanya")).target, ANNA);
  assert.deepEqual([one.asked.length, again.asked.length, two.asked.length], [1, 0, 1]);
});

test("no answer is never an address that leads nowhere", async (t) => {
  const away = { zone_get: (f) => ({ type: "error", message: "zone_unavailable", name: f.name, label: f.label }) };
  assert.equal(await readAddress(reachOf([await relayOf(t, 1, { says: away }), await relayOf(t, 2, { says: away })]), "x", "vanya"), null);
  assert.equal(await readAddress(reachOf([]), "x", "vanya"), null);
  // One silent, one of another network and one that does not say of which it is, each with a later record; one whose
  // answer has no form, one with a record nobody of the zone signed: the honest one is heard.
  const honest = () => relayOf(t, 9, { held: new Map([["vanya", signed(recordOf("vanya", ANNA, 1))]]) });
  const later = () => new Map([["vanya", signed(recordOf("vanya", OLEG, 9))]]);
  for (const other of [
    await relayOf(t, 1, { says: away }),
    await relayOf(t, 2, { network: "mainnet", held: later() }),
    await relayOf(t, 5, { hello: { nonce: undefined }, held: later() }),
    await relayOf(t, 3, { held: new Map([["vanya", "garbage"]]) }),
    await relayOf(t, 4, { held: new Map([["vanya", signed(recordOf("vanya", OLEG, 9), new Uint8Array(32).fill(8))]]) }),
    { endpoint: { url: "ws://127.0.0.1:1", cert_sha256: null } },
  ]) assert.deepEqual((await readAddress(reachOf([other, await honest()]), "x", "vanya")).target, ANNA);
});

test("an answer about another address, or another name, is not the answer to what was asked", async (t) => {
  const beside = (f) => [
    { type: "zone", name: f.name, label: "oleg", record: signed(recordOf("oleg", OLEG, 9)) },
    { type: "zone", name: "y", label: f.label, record: signed(recordOf(f.label, OLEG, 9)) },
    { type: "zone", name: f.name, label: f.label, record: signed(recordOf(f.label, ANNA, 1)) },
  ];
  const read = await readAddress(reachOf([await relayOf(t, 1, { says: { zone_get: beside } })]), "x", "vanya");
  assert.deepEqual([read.target, read.count], [ANNA, 1]);
});

test("a record older than the caller holds is not taken for the latest", async (t) => {
  const held = new Map([["vanya", signed(recordOf("vanya", OLEG, 3))]]);
  const reached = reachOf([await relayOf(t, 1, { held }), await relayOf(t, 2, { held })]);
  assert.equal(await readAddress(reached, "x", "vanya", { above: 7 }), null);
  assert.deepEqual(await giveAddress(reached, zone, "vanya", ANNA, { above: 7 }), { count: 8 });
});

test("nothing is signed for a name that names no key, or another's", async (t) => {
  const relay = await relayOf(t, 1);
  await assert.rejects(giveAddress(reachOf([relay], null), zone, "vanya", ANNA), why("no_zone"));
  await assert.rejects(giveAddress(reachOf([relay], { key: `0x${"cc".repeat(32)}`, since: 40 }), zone, "vanya", ANNA), why("another_key"));
  assert.deepEqual(relay.asked, []);
});

test("a relay past its rate is asked again, and one that is silent leaves the record to the other", async (t) => {
  const held = new Map([["vanya", signed(recordOf("vanya", OLEG, 3))]]);
  const slow = await relayOf(t, 1, { held, says: { zone_get: (f, time) => (time === 1 ? { type: "error", message: "rate_limited", detail: "zone_get" } : undefined) } });
  // What it says the second time is heard: the record given is above it at once, never found stale first.
  assert.deepEqual(await giveAddress(reachOf([slow]), zone, "vanya", ANNA), { count: 4 });
  assert.equal(puts(slow), 1);
  const unavailable = (f) => ({ type: "error", message: "zone_refused", detail: "unavailable", name: "x", label: "oleg" });
  const [one, two] = [await relayOf(t, 2, { says: { zone_put: unavailable } }), await relayOf(t, 3)];
  assert.deepEqual(await giveAddress(reachOf([one, two]), zone, "oleg", OLEG), { count: 1 });
  assert.equal(two.held.size, 1);
});

test("an address no relay took says the count to go on from, and one the relays have no room for says so", async (t) => {
  const refused = (detail) => ({ zone_put: () => ({ type: "error", message: "zone_refused", detail, name: "x", label: "vanya" }) });
  const both = async (detail) => reachOf([await relayOf(t, 1, { says: refused(detail) }), await relayOf(t, 2, { says: refused(detail) })]);
  await assert.rejects(giveAddress(await both("unavailable"), zone, "vanya", ANNA), (error) => why("unanswered")(error) && error.count === 1);
  await assert.rejects(giveAddress(reachOf([]), zone, "vanya", ANNA), why("unanswered"));
  // A record refused is refused by each: it is asked of one relay, once.
  const [one, two] = [await relayOf(t, 1, { says: refused("full") }), await relayOf(t, 2, { says: refused("full") })];
  await assert.rejects(giveAddress(reachOf([one, two]), zone, "vanya", ANNA), (error) => why("full")(error) && error.count === 1);
  assert.deepEqual([puts(one), puts(two)], [1, 0]);
});

test("a relay whose node has not read the naming yet is asked again", async (t) => {
  const behind = (f, time) => (time === 1 ? { type: "error", message: "zone_refused", detail: "no_zone", name: "x", label: "vanya" } : undefined);
  const relay = await relayOf(t, 1, { says: { zone_put: behind } });
  assert.deepEqual(await giveAddress(reachOf([relay]), zone, "vanya", ANNA), { count: 1 });
  assert.equal(puts(relay), 2);
});

test("whoever else holds the key gave a later one: the address is given above it", async (t) => {
  const held = new Map();
  let first = true;
  const relay = await relayOf(t, 1, { held, says: { zone_put: () => {
    if (!first) return undefined;
    first = false;
    held.set("vanya", signed(recordOf("vanya", OLEG, 4)));
    return { type: "error", message: "zone_refused", detail: "stale", name: "x", label: "vanya" };
  } } });
  assert.deepEqual(await giveAddress(reachOf([relay]), zone, "vanya", ANNA), { count: 5 });
});

test("what is logged names no name, no label, nobody and no relay's address", async (t) => {
  const lines = [];
  const log = (level, event, meta) => lines.push(JSON.stringify([level, event, meta]));
  const reached = reachOf([{ endpoint: { url: "ws://127.0.0.1:1", cert_sha256: null } }, await relayOf(t, 1)]);
  await giveAddress(reached, zone, "vanya", ANNA, { log });
  assert.ok(lines.length >= 2);
  assert.doesNotMatch(lines.join(), /vanya|"x"|aaaa|127\.0\.0\.1/);
});
