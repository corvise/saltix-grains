// A site's visitor signs on other EVM networks (Saltix 70-evm-for-apps §10): `connectEvm` over relays the test drives and a
// wallet the test plays — it reads the code, is handed the request, and answers —, with the dialog the visitor sees.
import test from "node:test";
import assert from "node:assert/strict";
import { ed25519, x25519 } from "@noble/curves/ed25519";
import { Reader, Writer, derive, toHex } from "@saltix/grain-server/web";
import {
  EVM_STORAGE_KEY, ErrorCode, Gathered, GrainError, LATE_MS, LINK_PREFIX, REQUEST_LIFE_MS, WORDS, b64url, connectEvm, cut, fromB64url, makePair, openLinkPayload,
  pageKey, sealLinkPayload,
} from "../dist/index.js";
import { Clock, FakeDocument, FakeLink, MemoryStorage, RELAY_KEY, flush, opened } from "./helpers.mjs";

const ORIGIN = "https://dex.example";
const ADDRESS = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";
const RAW = "0x02f86c";
const HASH = "0x" + "ab".repeat(32);
const GIVEN = { accounts: [{ address: ADDRESS, signer: "phone" }], chains: [42161, 8453] };
const TX = { chainId: 42161, to: ADDRESS, value: 5n, nonce: 1, gas: 21000n, maxFeePerGas: 7n, maxPriorityFeePerGas: 0n };

/** The key a browser keeps, in memory. */
function memoryKeys() {
  let mine = null;
  return {
    take: async () => (mine ??= pageKey(await makePair(false))),
    forget: async () => {
      mine = null;
    },
  };
}

/** A site with its relay; `links` are the connections its slots were held on, the newest last. */
function site({ storage = new MemoryStorage(), keys = memoryKeys(), answer = opened, network = "devnet", show, visible, ...o } = {}) {
  const clock = new Clock();
  const links = [];
  const events = [];
  const asks = [];
  const doc = new FakeDocument(o.phone ?? false);
  const evm = connectEvm({
    network: "devnet", relays: ["/r/1/"], chains: o.chains ?? [42161, 8453], origin: ORIGIN, storage, keys, userAgent: o.userAgent ?? "", signal: o.signal,
    telemetry: (event, meta) => events.push([event, meta]),
    dial: async () => {
      if (o.down?.()) throw new Error("down");
      const link = new FakeLink(RELAY_KEY, network, answer);
      links.push(link);
      return link;
    },
    show: show ?? { document: doc, lang: "en", clock: { now: () => clock.now, setInterval: () => 1, clearInterval: () => {} } },
    host: { now: () => clock.now, setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout, random: () => 0, visible: visible ?? (() => true) },
  });
  const qr = () => [...doc.body.all()].find((el) => el.getAttribute("class") === "saltix-connect-dialog__qr");
  const el = (name) => doc.body.find(`saltix-connect-dialog__${name}`);
  return { evm, clock, links, events, asks, doc, storage, keys, qr, el, names: () => events.map(([e]) => e) };
}

/** What a code says, by its text or the link that carries it. */
function codeOf(text) {
  const plain = text.startsWith(LINK_PREFIX) ? text.slice(LINK_PREFIX.length) : text;
  assert.ok(plain.startsWith("salarium-connect:ask:1:"), plain.slice(0, 40));
  const [relay, sid, boxKey, origin, request] = plain.slice("salarium-connect:ask:1:".length).split(":").map(fromB64url);
  return { relay, sid, boxKey, origin: new TextDecoder().decode(origin), request };
}

/** A signed request read as the wallet reads it, its page's signature checked. */
function requestOf(bytes) {
  const body = bytes.slice(0, -64);
  const r = new Reader(body);
  const out = { version: r.u8(), sid: r.fixed(32), origin: r.string(), key: r.fixed(32), at: Number(r.u64()), until: Number(r.u64()) };
  const kind = r.u8();
  out.ask = kind === 0 ? { is: "account", chains: r.vec((x) => Number(x.u64())) } : { is: ["", "transaction", "typed_data", "message"][kind], request: JSON.parse(r.string()) };
  r.end();
  assert.ok(ed25519.verify(bytes.slice(-64), derive("Salarium page request v1", body), out.key), "the page's key signed it");
  return out;
}

/** A wallet that scans the code `text` of the page's newest slot. */
function wallet(s, text) {
  const code = codeOf(text);
  const secret = crypto.getRandomValues(new Uint8Array(32));
  const read = { relay: new Uint8Array(32).fill(0x44), sid: crypto.getRandomValues(new Uint8Array(32)), key: x25519.getPublicKey(secret) };
  const link = () => s.links.at(-1);
  const deliver = (plain) => link().deliver(sealLinkPayload(code.boxKey, code.sid, code.boxKey, plain), b64url(code.sid));
  return {
    code, secret, slot: read.sid,
    /** Says it read the code. */
    read: () => deliver(new Writer().u8(8).u64(s.clock.now).fixed(read.relay, 32).fixed(read.sid, 32).fixed(read.key, 32).done()),
    /** The request as the page handed it over, or null. */
    handed() {
      const gathered = new Gathered();
      let whole = null;
      for (const f of link().sent.filter((x) => x.type === "link_deliver" && x.sid === b64url(read.sid))) {
        assert.equal(f.relay, b64url(read.relay));
        const plain = openLinkPayload(secret, read.sid, code.boxKey, fromB64url(f.payload));
        whole = gathered.take({ index: plain[1], count: plain[2], bytes: plain.slice(7) }) ?? whole;
      }
      return whole && requestOf(whole);
    },
    say(word) {
      for (const part of cut(new TextEncoder().encode(typeof word === "string" ? word : JSON.stringify(word)))) deliver(part);
    },
  };
}

/** The relay takes every delivery. */
const relay = (f) => (f.type === "link_deliver" ? { type: "link_delivered", sid: f.sid, delivered: true } : opened(f));

/** The code on the screen, read of the dialog's link. */
const shown = (s) => s.el("open").getAttribute("href");

/** A site whose visitor connected. */
async function connected(o = {}) {
  const s = site({ answer: relay, ...o });
  const asked = s.evm.account({ ask: true });
  await flush();
  const w = wallet(s, shown(s));
  w.say({ answered: o.given ?? GIVEN });
  await asked;
  return s;
}

test("connecting is the first request: the code, the wallet's reading, the request handed over, the address", async () => {
  const s = site({ answer: relay });
  assert.deepEqual(await s.evm.account(), { accounts: [], chains: [], why: "no_consent" });
  assert.equal(s.links.length, 0, "nothing is asked of a relay before the visitor's tap");
  const told = [];
  s.evm.watch((a) => told.push(a.accounts.length));
  const asked = s.evm.account({ ask: true });
  await flush();
  assert.equal(s.el("scan").textContent, WORDS.en.askAccount);
  assert.equal(s.el("open").hidden, true, "a computer has no Saltix to open");
  assert.match(s.el("countdown").textContent, /10:00/);
  const w = wallet(s, shown(s));
  assert.equal(w.code.origin, ORIGIN);
  assert.deepEqual(w.code.relay, RELAY_KEY);
  w.read();
  await flush();
  assert.equal(s.el("status").textContent, WORDS.en.askRead);
  assert.equal(s.el("countdown").hidden, true);
  const r = w.handed();
  assert.deepEqual(r.ask, { is: "account", chains: [42161, 8453] });
  assert.deepEqual([r.version, r.origin, r.until - r.at], [1, ORIGIN, REQUEST_LIFE_MS]);
  assert.deepEqual(r.sid, w.code.sid);
  assert.deepEqual(r.key, (await s.keys.take()).public);
  w.say({ answered: GIVEN });
  assert.deepEqual(await asked, GIVEN);
  assert.equal(s.doc.body.children.length, 0, "the dialog goes");
  assert.deepEqual(told, [1]);
  assert.equal(s.links[0].closed, true);
  assert.equal(s.links[0].sent.at(-1).type, "link_close");
  assert.equal(s.clock.timers.size, 0, "nothing is left running");
  assert.deepEqual(await s.evm.account(), GIVEN);
  // Agreed already: nothing is asked again.
  assert.deepEqual(await s.evm.account({ ask: true }), GIVEN);
  assert.equal(s.links.length, 1);
  assert.deepEqual(s.names(), ["evm_asked", "evm_read", "evm_handed", "evm_answered"]);
});

test("a signature: the request as a mini-app's bridge carries it, and what each call resolves with", async () => {
  const s = await connected();
  const ask = async (call, answered) => {
    const asked = call();
    await flush();
    const words = s.el("scan").textContent;
    const w = wallet(s, shown(s));
    w.read();
    await flush();
    const r = w.handed();
    w.say({ answered });
    return [await asked, r.ask, words];
  };
  assert.deepEqual(await ask(() => s.evm.signTransaction(TX), { raw: RAW, hash: HASH }), [
    { raw: RAW, hash: HASH },
    { is: "transaction", request: { chainId: 42161, to: ADDRESS, value: "5", nonce: 1, gas: "21000", maxFeePerGas: "7", maxPriorityFeePerGas: "0" } },
    WORDS.en.askTransaction,
  ]);
  const typedData = { domain: { chainId: 42161 }, message: { n: 7n } };
  assert.deepEqual(await ask(() => s.evm.signTypedData({ chainId: 42161, typedData }), { signature: "0x11" }), [
    "0x11", { is: "typed_data", request: { chainId: 42161, typedData: '{"domain":{"chainId":42161},"message":{"n":"7"}}' } }, WORDS.en.askSign,
  ]);
  assert.deepEqual(await ask(() => s.evm.signMessage({ message: "Привет", from: ADDRESS }), { signature: "0x22" }), [
    "0x22", { is: "message", request: { message: "Привет", from: ADDRESS } }, WORDS.en.askSign,
  ]);
  // Each request has a code, a slot and a key of its own.
  const codes = s.links.map((l) => l.sent[0].sid);
  assert.equal(new Set(codes).size, 4);
});

test("nothing is asked for a page nobody connected, for a second request, or for one too long", async () => {
  const none = site();
  await assert.rejects(none.evm.signMessage({ message: "hi" }), (e) => e instanceof GrainError && e.code === ErrorCode.NotPermitted && e.data.why === "no_consent");
  assert.equal(none.links.length, 0);
  const s = await connected();
  const first = s.evm.signMessage({ message: "one" });
  await flush();
  await assert.rejects(s.evm.signMessage({ message: "two" }), (e) => e.code === ErrorCode.RateLimited && e.data.why === "busy");
  wallet(s, shown(s)).say({ answered: { signature: "0x01" } });
  assert.equal(await first, "0x01");
  await assert.rejects(s.evm.signMessage({ message: "a".repeat(256 * 1024) }), (e) => e.code === ErrorCode.InvalidParams && e.data.why === "too_long");
});

test("the person's no, and the wallet's refusal with its reason; a browser taken off in Saltix has no address", async () => {
  const s = await connected();
  const ask = async (refused) => {
    const asked = s.evm.signTransaction(TX);
    await flush();
    wallet(s, shown(s)).say({ refused });
    return asked.then(() => assert.fail("signed"), (e) => e);
  };
  assert.equal((await ask({ code: 4001, message: "declined" })).code, ErrorCode.UserRejected);
  const refused = await ask({ code: 4100, message: "a delegation", why: "delegation" });
  assert.deepEqual([refused.code, refused.message, refused.data], [4100, "a delegation", { why: "delegation" }]);
  assert.equal((await s.evm.account()).accounts.length, 1);
  const told = [];
  s.evm.watch((a) => told.push(a.why));
  assert.equal((await ask({ code: 4100, message: "not agreed", why: "no_consent" })).data.why, "no_consent");
  assert.deepEqual(told, ["no_consent"]);
  assert.deepEqual(await s.evm.account(), { accounts: [], chains: [], why: "no_consent" });
  assert.equal(s.storage.getItem(EVM_STORAGE_KEY), null);
});

test("an account with no address on these networks is no connection, and the page is told why", async () => {
  const s = await connected();
  // The site names one more network; the account the phone is on now has no key there.
  const more = site({ answer: relay, storage: s.storage, keys: s.keys, chains: [42161, 8453, 10] });
  const none = { accounts: [], chains: [], why: "no_key" };
  const told = [];
  more.evm.watch((a) => told.push(a.why));
  const asked = more.evm.account({ ask: true });
  await flush();
  wallet(more, shown(more)).say({ answered: none });
  assert.deepEqual(await asked, none);
  assert.deepEqual([told, s.storage.getItem(EVM_STORAGE_KEY)], [["no_consent"], null], "what stood is over");
  // A library's request hears the same reason, and whoever watches is told of nothing new.
  const again = more.evm.provider({ rpc: { 10: "https://node.example" } }).request({ method: "eth_requestAccounts" });
  await flush();
  wallet(more, shown(more)).say({ answered: none });
  await assert.rejects(again, (e) => e.code === ErrorCode.NotPermitted && e.data.why === "no_key");
  assert.deepEqual(told, ["no_consent"]);
});

test("on a phone a request too long for a link is for another screen: no Open Saltix, and why", async () => {
  const long = { message: "a".repeat(30 * 1024) };
  const wide = { ...long, message: long.message + "b".repeat(16 * 1024) };
  for (const [phone, message, open, says] of [
    [true, long, false, false], [true, wide, true, true], [false, wide, true, false],
  ]) {
    const s = await connected({ phone });
    const asked = s.evm.signMessage(message);
    await flush();
    assert.equal(s.el("open").hidden, open, `${phone} ${message.message.length}`);
    assert.equal(s.el("status").textContent === WORDS.en.askLong, says);
    assert.ok(s.qr(), "the code is there for a phone that scans it");
    // Read off this screen, the request is handed over whole all the same.
    const w = wallet(s, shown(s));
    w.read();
    await flush();
    assert.equal(w.handed().ask.request.message.length, message.message.length);
    assert.equal(s.el("status").textContent, WORDS.en.askRead);
    w.say({ answered: { signature: "0x01" } });
    assert.equal(await asked, "0x01");
  }
});

test("closing the dialog is the person's no, and the wallet hears that nobody waits", async () => {
  const s = await connected();
  const asked = s.evm.signTransaction(TX);
  await flush();
  s.el("close").click();
  await assert.rejects(asked, (e) => e.code === ErrorCode.UserRejected);
  assert.equal(s.links.at(-1).sent.at(-1).type, "link_close");
  assert.equal(s.clock.timers.size, 0);
  // Closed while a relay is still being asked: the late slot goes with it.
  let answer = null;
  const slow = site({ answer: (f) => (f.type === "link_open" ? ((answer = f), null) : null) });
  const late = slow.evm.account({ ask: true });
  await flush();
  slow.el("close").click();
  await assert.rejects(late, (e) => e.code === ErrorCode.UserRejected);
  slow.links[0].onFrame(opened(answer));
  await flush();
  assert.equal(slow.links[0].closed, true);
});

test("a wallet its page ends closes the code under way and asks nothing more", async () => {
  const page = new AbortController();
  const s = site({ answer: relay, signal: page.signal });
  const told = [];
  s.evm.watch((a) => told.push(a.accounts.length));
  const asked = s.evm.account({ ask: true });
  await flush();
  page.abort();
  await assert.rejects(asked, (e) => e.code === ErrorCode.UserRejected);
  assert.equal(s.links.at(-1).sent.at(-1).type, "link_close");
  assert.equal(s.doc.body.children.length, 0, "the dialog goes");
  assert.equal(s.clock.timers.size, 0);
  await assert.rejects(s.evm.account({ ask: true }), (e) => e.code === ErrorCode.UserRejected);
  assert.equal(s.links.length, 1, "no relay is asked again");
  assert.deepEqual(told, []);
});

test("the request is handed to the first phone that read the code and to no other; the page says so", async () => {
  const s = await connected();
  const asked = s.evm.signTransaction(TX);
  await flush();
  const code = shown(s);
  const [first, other] = [wallet(s, code), wallet(s, code)];
  first.read();
  await flush();
  other.read();
  await flush();
  assert.ok(first.handed());
  assert.equal(other.handed(), null);
  assert.equal(s.el("status").textContent, WORDS.en.askReadByAnother);
  assert.equal(s.el("action").textContent, WORDS.en.askNew);
  // The first one's answer still counts.
  first.say({ answered: { raw: RAW, hash: HASH } });
  assert.equal((await asked).raw, RAW);
  // Or the person takes a new code: another slot, the same request.
  const again = s.evm.signTransaction(TX);
  await flush();
  const old = shown(s);
  wallet(s, old).read();
  wallet(s, old).read();
  await flush();
  s.el("action").click();
  await flush();
  assert.notEqual(shown(s), old);
  const mine = wallet(s, shown(s));
  mine.read();
  await flush();
  assert.equal(mine.handed().ask.is, "transaction");
  mine.say({ answered: { raw: RAW, hash: HASH } });
  assert.equal((await again).hash, HASH);
});

test("what a stranger who saw the code sends is no answer", async () => {
  const s = await connected();
  const asked = s.evm.signTransaction(TX);
  await flush();
  const w = wallet(s, shown(s));
  for (const junk of ["not json", { answered: { raw: "02", hash: HASH } }, { answered: { signature: "0x11" } }, { refused: { message: "no code" } }, "null", { answered: null }]) w.say(junk);
  s.links.at(-1).deliver(crypto.getRandomValues(new Uint8Array(80)), b64url(w.code.sid));
  await flush();
  assert.equal(s.names().filter((e) => e === "evm_ignored").length, 6);
  w.say({ answered: { raw: RAW, hash: HASH } });
  assert.equal((await asked).raw, RAW);
});

test("a hand-over the relay did not take is made anew when the wallet asks again", async () => {
  let taken = false;
  const s = await connected();
  const asked = s.evm.signTransaction(TX);
  await flush();
  const link = s.links.at(-1);
  link.answer = (f) => (f.type === "link_deliver" ? { type: "link_delivered", sid: f.sid, delivered: taken } : opened(f));
  const w = wallet(s, shown(s));
  const parts = () => link.sent.filter((f) => f.type === "link_deliver").length;
  w.read();
  await flush();
  assert.equal(parts(), 1);
  taken = true;
  w.read();
  await flush();
  assert.equal(parts(), 2);
  // Handed over whole a moment ago: asked again at once, the wallet has it on its way.
  w.read();
  await flush();
  assert.equal(parts(), 2);
  await s.clock.advance(5_000);
  w.read();
  await flush();
  assert.equal(parts(), 3);
  w.say({ answered: { raw: RAW, hash: HASH } });
  await asked;
});

test("of a long request only the parts the relay did not take are handed over again", async () => {
  const s = await connected();
  const asked = s.evm.signTransaction({ ...TX, data: `0x${"5a".repeat(20_000)}` });
  await flush();
  const link = s.links.at(-1);
  let lost = 2;
  const went = [];
  link.answer = (f) => {
    if (f.type !== "link_deliver") return opened(f);
    went.push(f.payload);
    return { type: "link_delivered", sid: f.sid, delivered: went.length !== lost };
  };
  const w = wallet(s, shown(s));
  w.read();
  await flush();
  const all = went.length;
  assert.equal(all, 7);
  assert.equal(w.handed().ask.request.data.length, 40_002, "the wallet of this test hears what a relay loses too");
  w.read();
  await flush();
  assert.equal(went.length, all + 1);
  const code = w.code, part = (payload) => openLinkPayload(w.secret, w.slot, code.boxKey, fromB64url(payload))[1];
  assert.equal(part(went.at(-1)), 1, "the second part, and it alone");
  // Whole now, and asked for again a while later: all of it, since the wallet may have lost what the relay took.
  await s.clock.advance(5_000);
  w.read();
  await flush();
  assert.equal(went.length, 2 * all + 1);
  w.say({ answered: { raw: RAW, hash: HASH } });
  await asked;
});

test("on a phone the link carries the request, and the answer waits at the slot for the page back in front", async () => {
  let front = true;
  const storage = new MemoryStorage();
  const keys = memoryKeys();
  await connected({ storage, keys });
  const listeners = [];
  globalThis.document = { addEventListener: (type, f) => listeners.push([type, f]) };
  try {
    const s = site({ answer: relay, phone: true, storage, keys, visible: () => front, userAgent: "Mozilla/5.0 (Linux; Android 16)" });
    const asked = s.evm.signTransaction(TX);
    await flush();
    const open = s.el("open");
    assert.equal(open.hidden, false);
    assert.match(open.getAttribute("href"), /^intent:ask:1:/);
    const text = decodeURIComponent(/S\.browser_fallback_url=([^;]*)/.exec(open.getAttribute("href"))[1]);
    const w = wallet(s, text);
    assert.equal(requestOf(w.code.request).ask.request.chainId, 42161);
    open.click();
    // The browser freezes the page and drops its connection; the wallet answers to the parked slot.
    front = false;
    s.links[0].drop();
    await flush();
    assert.equal(s.links.length, 1, "a hidden page dials nothing");
    front = true;
    for (const [type, f] of listeners) if (type === "visibilitychange") f();
    await flush();
    assert.equal(s.links.length, 2);
    assert.equal(s.links[1].sent[0].after, 0);
    w.say({ answered: { raw: RAW, hash: HASH } });
    assert.equal((await asked).hash, HASH);
    assert.deepEqual(s.events.find(([e]) => e === "evm_answered")[1], { is: "transaction", away: true });
  } finally {
    delete globalThis.document;
  }
});

test("a code nobody read is replaced as its time ends; one that was read fails a moment later", async () => {
  const s = await connected();
  const asked = s.evm.signTransaction(TX);
  await flush();
  const old = shown(s);
  await s.clock.advance(REQUEST_LIFE_MS);
  assert.notEqual(shown(s), old);
  wallet(s, shown(s)).read();
  await flush();
  await s.clock.advance(REQUEST_LIFE_MS + LATE_MS - 1);
  assert.equal(s.el("status").textContent, WORDS.en.askRead);
  await s.clock.advance(1);
  assert.equal(s.el("status").textContent, WORDS.en.askLate);
  assert.equal(s.el("action").textContent, WORDS.en.retry);
  s.el("action").click();
  await flush();
  assert.equal(s.el("status").hidden, true);
  wallet(s, shown(s)).say({ answered: { raw: RAW, hash: HASH } });
  await asked;
});

test("no relay answers, or one is of another network: the dialog says so and tries again", async () => {
  let down = true;
  const s = site({ answer: relay, down: () => down });
  const asked = s.evm.account({ ask: true });
  await flush();
  assert.equal(s.el("status").textContent, WORDS.en.failed);
  down = false;
  s.el("action").click();
  await flush();
  wallet(s, shown(s)).say({ answered: GIVEN });
  assert.deepEqual(await asked, GIVEN);
  const other = site({ network: "mainnet" });
  const never = other.evm.account({ ask: true });
  await flush();
  assert.deepEqual(other.events.at(-1), ["evm_failed", { is: "account", reason: "network" }]);
  other.el("close").click();
  await assert.rejects(never);
});

test("the address is this browser's: another key, or the networks the site no longer names, are not agreed to", async () => {
  const s = await connected();
  const same = (o) => connectEvm({ network: "devnet", relays: [], chains: [42161, 8453], origin: ORIGIN, storage: s.storage, keys: s.keys, ...o });
  assert.deepEqual(await same().account(), GIVEN);
  assert.deepEqual((await same({ chains: [8453, 56] }).account()).chains, [8453]);
  assert.equal((await same({ chains: [56] }).account()).why, "no_consent");
  assert.equal((await same({ keys: memoryKeys() }).account()).why, "no_consent");
  assert.equal(s.storage.getItem(EVM_STORAGE_KEY), null, "what another key was given is dropped");
  // Forgotten: the key goes with the address, and what the person agreed to for it is worth nothing.
  const t = await connected();
  const key = toHex((await t.keys.take()).public);
  await t.evm.disconnect();
  assert.equal((await t.evm.account()).why, "no_consent");
  assert.notEqual(toHex((await t.keys.take()).public), key);
});

test("the provider of a mini-app over a site's wallet: a payment priced and sent by the site's node", async () => {
  const s = await connected();
  const calls = [];
  const node = async (_url, init) => {
    const { method, params } = JSON.parse(init.body);
    calls.push(method);
    const result = { eth_getTransactionCount: "0x8", eth_estimateGas: "0x5208", eth_getBlockByNumber: { baseFeePerGas: "0x64" }, eth_gasPrice: "0x64", eth_maxPriorityFeePerGas: "0x0", eth_sendRawTransaction: params[0] }[method];
    return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result }));
  };
  const provider = s.evm.provider({ rpc: { 42161: "https://rpc.example" }, fetch: node });
  assert.deepEqual(await provider.request({ method: "eth_requestAccounts" }), [ADDRESS]);
  const sent = provider.request({ method: "eth_sendTransaction", params: [{ to: ADDRESS, value: "0x5" }] });
  await flush();
  const w = wallet(s, shown(s));
  w.read();
  await flush();
  assert.deepEqual(w.handed().ask.request, { to: ADDRESS, value: "0x5", chainId: 42161, from: ADDRESS, nonce: "8", gas: "21000", maxFeePerGas: "200", maxPriorityFeePerGas: "0" });
  w.say({ answered: { raw: RAW, hash: HASH } });
  assert.equal(await sent, HASH);
  assert.equal(calls.at(-1), "eth_sendRawTransaction");
});

test("telemetry says no address, amount, contract, text, key or slot", async () => {
  const s = await connected();
  const asked = s.evm.signTransaction(TX);
  await flush();
  const w = wallet(s, shown(s));
  w.read();
  await flush();
  w.say({ refused: { code: 4100, message: `no for ${ADDRESS}`, why: "network" } });
  await assert.rejects(asked);
  const text = JSON.stringify(s.events);
  for (const said of [ADDRESS, "0xf39", b64url(w.code.sid), b64url(w.code.boxKey), ORIGIN, "42161"]) assert.ok(!text.includes(said), said);
  assert.ok(s.events.every(([e]) => e.startsWith("evm_")));
});

test("what connectEvm is given: an origin, and one to sixteen networks", () => {
  const make = (o) => () => connectEvm({ network: "devnet", relays: [], chains: [1], origin: ORIGIN, storage: null, ...o });
  make({})();
  for (const bad of [{ origin: "dex.example" }, { chains: [] }, { chains: [0] }, { chains: [1.5] }, { chains: Array.from({ length: 17 }, (_, i) => i + 1) }]) {
    assert.throws(make(bad), TypeError);
  }
  make({ chains: [1, 1, 1] })();
});
