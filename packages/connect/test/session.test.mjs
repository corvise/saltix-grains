// A Connect session against a relay the test drives (a port of the explorer's connect-session tests): slot, keep-alive,
// the wallet's notice, a grant taken or refused, expiry, hand-off, a dropped connection, failover, another network, stop.
import test from "node:test";
import assert from "node:assert/strict";
import { ed25519 } from "@noble/curves/ed25519";
import {
  CONFIRM_DELIVERED_MS, ConnectError, ConnectSession, KEEP_MS, KEPT_SLOT_KEY, QR_LIFE_MAX_MS, QR_LIFE_MIN_MS, QR_LIFE_MS, RETIRED_MAX, RefusalReason, SEEN_WAIT_MS,
  SERVER_QR_LIFE_MAX_MS, SLOT_LIFE_MS, b64url, checkAnswer, checkConfirm, decodeAnswer, decodeConfirm, encodeGrant, encodeReply, encodeSeen, fromB64url,
  loginMessage, offerText, openLinkPayload, parseOffer, qrLifeOf, refusalReasonOf, sealLinkPayload,
} from "../dist/index.js";
import { x25519 } from "@noble/curves/ed25519";
import { toHex } from "@saltix/grain-server/web";
import { Clock, FakeLink, MemoryStorage, RELAY_KEY, keys, opened } from "./helpers.mjs";

const GENESIS = new Uint8Array(32).fill(0x5a);
const ORIGIN = "https://dex.example";
const ACCOUNT_SECRET = new Uint8Array(32).fill(0x44);

function grantFor(offer, at) {
  const login = { network: GENESIS, account: new Uint8Array(20), origin: offer.origin, sid: offer.sid, page: offer.page, at: BigInt(at) };
  const signer = { ed25519: toHex(ed25519.getPublicKey(ACCOUNT_SECRET)) };
  return { version: 1, login, signer, signature: ed25519.sign(loginMessage(login), ACCOUNT_SECRET) };
}

function harness(opts = {}) {
  const clock = opts.clock ?? new Clock();
  const h = { clock, phases: [], links: [], dials: [], refused: [], events: [], connected: [], reconnecting: [], verified: [], visible: { value: true }, keyCount: 0 };
  h.session = new ConnectSession({
    userAgent: opts.userAgent ?? "",
    keep: opts.keep ?? null,
    relays: opts.relays ?? ["/saltix/r/1/"],
    network: GENESIS,
    networkKind: "devnet",
    origin: ORIGIN,
    name: "Example DEX",
    dial: async (base) => {
      h.dials.push(base);
      if (opts.failDial?.(base)) throw new Error("unreachable");
      const link = new FakeLink(RELAY_KEY, opts.network ?? "devnet", (f) => (opts.answer ? opts.answer(base, f) : opened(f)));
      h.links.push(link);
      return link;
    },
    keys: async () => {
      h.keyCount++;
      return keys();
    },
    verify: async (g, _bytes, s) => {
      h.verified.push(s);
      if (opts.verify) return opts.verify(g, s);
      return `account ${"ed25519" in g.signer ? "ed25519" : "p256"}`;
    },
    connected: (v) => h.connected.push(v),
    events: {
      phase: (p) => h.phases.push(p),
      refused: (r) => h.refused.push(r.reason),
      reconnecting: (on) => h.reconnecting.push(on),
      telemetry: (event, meta) => h.events.push({ event, meta }),
    },
    now: () => clock.now,
    setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout,
    // The relays in their order.
    random: () => 0.999,
    visible: () => h.visible.value,
    qrLifeMs: opts.qrLifeMs,
  });
  return h;
}

const last = (h) => h.phases[h.phases.length - 1];
const kinds = (h) => h.phases.map((p) => p.kind);
const named = (h, event) => h.events.some((e) => e.event === event);

function offerOf(h) {
  const p = last(h);
  assert.ok(p.kind === "offer" || p.kind === "seen", `no offer: ${p.kind}`);
  const offer = parseOffer(p.text);
  assert.equal(typeof offer, "object");
  return { offer, sid: b64url(offer.sid) };
}

async function started(h) {
  const run = h.session.start();
  await h.clock.advance(0);
  await run;
}

test("a slot is opened and offered with the relay's key, the page's origin and name", async () => {
  const h = harness();
  await started(h);
  assert.deepEqual(kinds(h), ["opening", "offer"]);
  const { offer, sid } = offerOf(h);
  assert.deepEqual(h.links[0].sent[0], { type: "link_open", sid });
  assert.deepEqual(offer.relay, RELAY_KEY);
  assert.equal(offer.origin, ORIGIN);
  assert.equal(offer.name, "Example DEX");
  assert.ok(last(h).link.startsWith("https://saltix.io/connect#salarium-connect:1:"));
  assert.ok(named(h, "connect_open"));
  // Telemetry names no key, slot or account.
  for (const { meta } of h.events) for (const value of Object.values(meta ?? {})) assert.ok(String(value).length < 20);
  h.session.stop();
});

test("the slot is kept open every minute, for 30 minutes at most", async () => {
  const h = harness();
  await started(h);
  const link = h.links[0];
  // Taken to Saltix on this phone: the code is neither replaced at its life nor waited out, only the slot ends.
  h.session.handOff();
  await h.clock.advance(KEEP_MS * 3 + 10);
  assert.equal(link.sent.filter((f) => f.type === "link_open").length, 4);
  await h.clock.advance(SLOT_LIFE_MS - KEEP_MS * 3);
  // At 30 minutes a new slot replaces it.
  assert.equal(h.keyCount, 2);
  assert.deepEqual(h.links[1].sent, [{ type: "link_open", sid: offerOf(h).sid }]);
  h.session.stop();
});

test("the phone's notice shows once, what does not open is ignored, and a good grant is taken", async () => {
  const h = harness();
  await started(h);
  const { offer, sid } = offerOf(h);
  const link = h.links[0];
  link.deliver(new Uint8Array(80), sid);
  link.deliver(sealLinkPayload(offer.boxKey, new Uint8Array(32), offer.page, encodeSeen(1n)), sid);
  link.deliver(sealLinkPayload(offer.boxKey, offer.sid, offer.page, encodeSeen(1n)), "another-slot");
  assert.equal(last(h).kind, "offer");
  link.deliver(sealLinkPayload(offer.boxKey, offer.sid, offer.page, encodeSeen(1n)), sid);
  link.deliver(sealLinkPayload(offer.boxKey, offer.sid, offer.page, encodeSeen(2n)), sid);
  assert.deepEqual(kinds(h), ["opening", "offer", "seen"]);
  link.deliver(sealLinkPayload(offer.boxKey, offer.sid, offer.page, encodeGrant(grantFor(offer, h.clock.now))), sid);
  await h.clock.advance(0);
  assert.deepEqual(kinds(h), ["opening", "offer", "seen", "checking", "connected"]);
  assert.equal(h.verified.length, 1);
  assert.deepEqual(h.verified[0].sid, offer.sid);
  assert.deepEqual(h.verified[0].page, offer.page);
  assert.equal(h.verified[0].origin, ORIGIN);
  assert.deepEqual(h.connected, ["account ed25519"]);
  assert.equal(link.closed, true);
  await h.clock.advance(SLOT_LIFE_MS * 2);
  assert.equal(h.keyCount, 1, "nothing runs after: no new slot");
  assert.equal(h.clock.timers.size, 0);
});

test("a refused grant says why and ends its code: the wallet told on its slot, the slot closed and forgotten, a fresh code at once", async () => {
  const store = new MemoryStorage();
  const delivering = (_base, f) => (f.type === "link_deliver" ? { type: "link_delivered", sid: f.sid, delivered: true } : opened(f));
  const h = harness({ keep: store, verify: async () => { throw new ConnectError("not_a_device"); }, answer: delivering });
  await started(h);
  const { offer, sid } = offerOf(h);
  assert.ok(store.getItem(KEPT_SLOT_KEY), "the slot is kept for a reload while it lives");
  const grant = grantFor(offer, h.clock.now);
  // The wallet names its reply slot, then delivers its grant.
  h.links[0].deliver(replyFor(offer, grant), sid);
  h.links[0].deliver(sealLinkPayload(offer.boxKey, offer.sid, offer.page, encodeGrant(grant)), sid);
  await h.clock.advance(0);
  assert.deepEqual(h.refused, ["not_a_device"]);
  assert.deepEqual(kinds(h), ["opening", "offer", "checking", "opening", "offer"], "a fresh code at once, never the wallet's notice of the refused one");
  assert.deepEqual(h.connected, []);
  assert.equal(h.keyCount, 2, "a new slot and new keys");
  assert.notEqual(offerOf(h).sid, sid);
  // The refusal went to the wallet's reply slot on the refused code's own connection, which then closed.
  const told = h.links[0].sent.filter((f) => f.type === "link_deliver");
  assert.equal(told.length, 1);
  assert.deepEqual([told[0].relay, told[0].sid], [b64url(REPLY_RELAY), b64url(REPLY_SID)]);
  const answer = decodeAnswer(openLinkPayload(REPLY_SECRET, REPLY_SID, offer.page, fromB64url(told[0].payload)));
  assert.equal(answer.kind, "refusal");
  checkAnswer(answer, loginMessage(grant.login), h.clock.now);
  assert.equal(refusalReasonOf(answer.refusal), RefusalReason.OTHER, "a reason of the protocol's is told as a plain refusal");
  assert.equal(h.links[0].closed, true);
  assert.ok(h.events.some((e) => e.event === "connect_refusal" && e.meta.outcome === "delivered"));
  // What a reload would open is the fresh code's slot, never the refused one's.
  assert.equal(JSON.parse(store.getItem(KEPT_SLOT_KEY)).sid, offerOf(h).sid);
  assert.ok(named(h, "connect_refused"));
  h.session.stop();
  // A node that could not check: the code ends the same way, the wallet told to try again in a minute.
  const busy = harness({ verify: async () => { throw new Error("busy"); }, answer: delivering });
  await started(busy);
  const o = offerOf(busy);
  const g = grantFor(o.offer, busy.clock.now);
  busy.links[0].deliver(replyFor(o.offer, g), o.sid);
  busy.links[0].deliver(sealLinkPayload(o.offer.boxKey, o.offer.sid, o.offer.page, encodeGrant(g)), o.sid);
  await busy.clock.advance(0);
  assert.deepEqual(busy.refused, ["unchecked"]);
  assert.equal(busy.keyCount, 2);
  const again = busy.links[0].sent.filter((f) => f.type === "link_deliver");
  assert.equal(refusalReasonOf(decodeAnswer(openLinkPayload(REPLY_SECRET, REPLY_SID, o.offer.page, fromB64url(again[0].payload))).refusal), RefusalReason.AGAIN);
  busy.session.stop();
  // Without the wallet's reply nothing is told: the slot just closes.
  const quiet = harness({ verify: async () => { throw new ConnectError("time"); } });
  await started(quiet);
  const q = offerOf(quiet);
  quiet.links[0].deliver(sealLinkPayload(q.offer.boxKey, q.offer.sid, q.offer.page, encodeGrant(grantFor(q.offer, quiet.clock.now))), q.sid);
  await quiet.clock.advance(0);
  assert.equal(quiet.links[0].sent.filter((f) => f.type === "link_deliver").length, 0);
  assert.equal(quiet.links[0].closed, true);
  quiet.session.stop();
});

test("an unseen offer is replaced after two minutes, only while the page is in front", async () => {
  const h = harness();
  await started(h);
  const first = offerOf(h).sid;
  h.visible.value = false;
  await h.clock.advance(QR_LIFE_MS + 10);
  assert.equal(offerOf(h).sid, first);
  h.visible.value = true;
  await h.clock.advance(KEEP_MS + 10);
  assert.notEqual(offerOf(h).sid, first);
  assert.equal(h.links[0].closed, false, "the code it replaced goes on listening");
  assert.ok(named(h, "connect_offer_expired"));
  h.session.stop();
  assert.equal(h.links[0].closed, true, "until the page stops");
  assert.equal(h.clock.timers.size, 0);
});

test("a code of the page's own life is replaced at it, never once the wallet read it, and waits while the page is hidden", async () => {
  const h = harness({ qrLifeMs: 60_000 });
  await started(h);
  const first = offerOf(h).sid;
  assert.equal(last(h).expiresAt, h.clock.now + 60_000, "the page is told when the code changes");
  await h.clock.advance(60_000 - 1);
  assert.equal(offerOf(h).sid, first, "not before its minute");
  await h.clock.advance(1);
  const second = offerOf(h).sid;
  assert.notEqual(second, first, "a new slot and new keys at its minute, with nothing asked");
  assert.equal(h.keyCount, 2);
  assert.equal(h.links[0].closed, false, "the old slot listens on: the wallet may have read its code as it changed");
  assert.equal(last(h).expiresAt, h.clock.now + 60_000);
  // Hidden, the code waits past its life (it may be on its way to Saltix on this phone)...
  h.visible.value = false;
  await h.clock.advance(60_000 * 3 + 10);
  assert.equal(offerOf(h).sid, second);
  assert.equal(h.keyCount, 2);
  // ...and in front again it is replaced at once, not at the next look a minute later.
  h.visible.value = true;
  h.session.wake();
  await h.clock.advance(0);
  const third = offerOf(h);
  assert.notEqual(third.sid, second);
  assert.equal(h.keyCount, 3);
  // A wake within the code's life changes nothing.
  h.session.wake();
  await h.clock.advance(60_000 - 1);
  assert.equal(offerOf(h).sid, third.sid);
  // Once the wallet read it, the code stays while the person signs (its login waited for, below), and a wake does not
  // take it.
  h.links[2].deliver(sealLinkPayload(third.offer.boxKey, third.offer.sid, third.offer.page, encodeSeen(1n)), third.sid);
  await h.clock.advance(0);
  assert.equal(last(h).kind, "seen");
  await h.clock.advance(SEEN_WAIT_MS - 1);
  h.session.wake();
  await h.clock.advance(0);
  assert.equal(offerOf(h).sid, third.sid);
  assert.equal(h.keyCount, 3);
  // Taken to Saltix on this phone, a code stays too: back in front past its life, its dropped slot is opened again —
  // the same one, where the wallet delivers — and nothing is replaced.
  const held = harness({ qrLifeMs: 60_000 });
  await started(held);
  const heldSid = offerOf(held).sid;
  held.session.handOff();
  held.visible.value = false;
  held.links[0].drop();
  await held.clock.advance(60_000 * 3);
  assert.equal(held.links.length, 1, "nothing dialed while hidden");
  held.visible.value = true;
  held.session.wake();
  await held.clock.advance(0);
  assert.equal(offerOf(held).sid, heldSid, "the same code");
  assert.equal(held.keyCount, 1, "no new keys");
  assert.equal(held.links.length, 2, "its slot opened again at once, on a new connection");
  assert.deepEqual(held.links[1].sent[0], { type: "link_open", sid: heldSid }, "the same slot");
  assert.deepEqual(held.reconnecting, [true, false]);
  held.session.stop();
  h.session.stop();
  assert.equal(h.clock.timers.size, 0);
});

const sealedFor = (o, bytes) => sealLinkPayload(o.offer.boxKey, o.offer.sid, o.offer.page, bytes);

// The owner's sign-in of 2026-12-24: the code changed every minute under a person signing on a Keystone — the wallet's
// notice had not reached the page —, the page closed and forgot the code he had read, the relay kept its slot parked
// and answered the wallet "delivered", and the wallet waited for a page that would never answer.
test("a code replaced unseen listens on: the wallet's notice on it brings the page back to it, and its grant connects", async () => {
  const h = harness({ qrLifeMs: 60_000 });
  await started(h);
  const first = offerOf(h);
  await h.clock.advance(60_000);
  const second = offerOf(h);
  assert.notEqual(second.sid, first.sid);
  assert.equal(h.links[0].closed, false, "the replaced code's slot stays connected");
  // What does not open is anyone's who saw the code: the page stays on the code it shows.
  h.links[0].deliver(new Uint8Array(80), first.sid);
  h.links[0].deliver(sealedFor(second, encodeSeen(1n)), first.sid);
  assert.equal(last(h).kind, "offer");
  assert.equal(offerOf(h).sid, second.sid);
  // The wallet read the first code as it changed: its notice comes to that code's slot.
  h.links[0].deliver(sealedFor(first, encodeSeen(1n)), first.sid);
  await h.clock.advance(0);
  assert.equal(last(h).kind, "seen");
  assert.equal(offerOf(h).sid, first.sid, "the page's code is the one the wallet holds");
  assert.equal(h.links[1].closed, true, "the code shown in its place goes");
  const seen = h.events.findLast((e) => e.event === "connect_seen").meta;
  assert.deepEqual({ replaced: seen.replaced, behind: seen.behind }, { replaced: true, behind: 1 });
  // No code changes under the person signing…
  await h.clock.advance(SEEN_WAIT_MS - 1);
  assert.equal(offerOf(h).sid, first.sid);
  assert.equal(h.keyCount, 2);
  // …and the grant is taken on the slot the wallet delivers to.
  h.links[0].deliver(sealedFor(first, encodeGrant(grantFor(first.offer, h.clock.now))), first.sid);
  await h.clock.advance(0);
  assert.equal(last(h).kind, "connected");
  assert.deepEqual(h.verified[0].sid, first.offer.sid);
  assert.equal(h.links[0].closed, true);
  assert.equal(h.clock.timers.size, 0);
});

test("a grant alone on a code replaced twice is taken: the notice lost, the person signing while the code changed", async () => {
  const h = harness({ qrLifeMs: 60_000 });
  await started(h);
  const first = offerOf(h);
  await h.clock.advance(2 * 60_000 + 30_000);
  assert.equal(h.keyCount, 3, "two codes later");
  h.links[0].deliver(sealedFor(first, encodeGrant(grantFor(first.offer, h.clock.now))), first.sid);
  await h.clock.advance(0);
  assert.deepEqual(kinds(h).slice(-3), ["seen", "checking", "connected"]);
  assert.deepEqual(h.verified[0].sid, first.offer.sid);
  assert.equal(h.events.findLast((e) => e.event === "connect_seen").meta.behind, 2);
  assert.deepEqual(h.links.map((l) => l.closed), [true, true, true], "the codes shown after it are gone, and its own slot once it connected");
  assert.equal(h.keyCount, 3, "no fresh code");
  assert.equal(h.clock.timers.size, 0);
});

test("a replaced code listens three minutes, while its connection holds, and never once the page follows a wallet", async () => {
  const h = harness({ qrLifeMs: 60_000 });
  await started(h);
  const first = offerOf(h);
  await h.clock.advance(60_000);
  const second = offerOf(h);
  await h.clock.advance(SEEN_WAIT_MS - 1);
  assert.equal(h.links[0].closed, false, "within its three minutes");
  await h.clock.advance(1);
  assert.equal(h.links[0].closed, true, "its three minutes over");
  const shown = offerOf(h);
  h.links[0].deliver(sealedFor(first, encodeSeen(1n)), first.sid);
  await h.clock.advance(0);
  assert.equal(offerOf(h).sid, shown.sid, "a code that stopped listening brings nothing back");
  assert.equal(last(h).kind, "offer");
  // A replaced code whose connection dropped is over: it is not opened again.
  const dials = h.dials.length;
  h.links[1].drop();
  await h.clock.advance(0);
  h.links[1].deliver(sealedFor(second, encodeSeen(1n)), second.sid);
  await h.clock.advance(0);
  assert.equal(offerOf(h).sid, shown.sid);
  assert.equal(h.dials.length, dials, "nothing dialed for it");
  // The page follows the wallet that read the code it shows: a replaced code's wallet comes too late.
  const third = { offer: parseOffer(h.phases.findLast((x) => x.kind === "offer" && b64url(parseOffer(x.text).sid) !== shown.sid && b64url(parseOffer(x.text).sid) !== second.sid && b64url(parseOffer(x.text).sid) !== first.sid).text) };
  const thirdLink = h.links[2];
  assert.equal(thirdLink.closed, false, "the code before the shown one still listens");
  h.links[h.links.length - 1].deliver(sealedFor(shown, encodeSeen(1n)), shown.sid);
  await h.clock.advance(0);
  assert.equal(last(h).kind, "seen");
  assert.equal(thirdLink.closed, true, "one wallet at a time: a code read ends the replaced ones");
  thirdLink.deliver(sealedFor(third, encodeSeen(1n)), b64url(third.offer.sid));
  await h.clock.advance(0);
  assert.equal(offerOf(h).sid, shown.sid, "the first wallet's code stays");
  h.session.stop();
  assert.ok(h.links.every((l) => l.closed), "stop closes every one of them");
  assert.equal(h.clock.timers.size, 0);
});

test("a replaced code's three minutes are its own: it ends at them, not when a fourth code pushes it out", async () => {
  // A code of two minutes: one more is replaced behind it before its three minutes end, never three.
  const h = harness();
  await started(h);
  await h.clock.advance(QR_LIFE_MS);
  assert.equal(h.keyCount, 2);
  await h.clock.advance(SEEN_WAIT_MS - 1);
  assert.equal(h.keyCount, 3);
  assert.equal(h.links[0].closed, false);
  await h.clock.advance(1);
  assert.equal(h.links[0].closed, true, "three minutes after it left the screen");
  assert.equal(h.links[1].closed, false, "the one replaced after it has its own");
  h.session.stop();
  assert.equal(h.clock.timers.size, 0);
});

test("no more than three replaced codes listen at once, and the one a wallet read ends the others", async () => {
  const h = harness({ qrLifeMs: QR_LIFE_MIN_MS });
  await started(h);
  const codes = [offerOf(h)];
  for (let n = 1; n <= RETIRED_MAX; n++) {
    await h.clock.advance(QR_LIFE_MIN_MS);
    codes.push(offerOf(h));
    assert.deepEqual(h.links.slice(0, n).map((l) => l.closed), Array(n).fill(false), `${n} replaced, all listening`);
  }
  await h.clock.advance(QR_LIFE_MIN_MS);
  assert.deepEqual(h.links.map((l) => l.closed), [true, false, false, false, false], "the oldest goes for the fourth");
  // The newest replaced code left the screen one code ago, however many listen behind it.
  h.links[3].deliver(sealedFor(codes[3], encodeSeen(1n)), codes[3].sid);
  await h.clock.advance(0);
  assert.equal(offerOf(h).sid, codes[3].sid);
  assert.equal(h.events.findLast((e) => e.event === "connect_seen").meta.behind, 1);
  assert.deepEqual(h.links.map((l) => l.closed), [true, true, true, false, true], "the page follows one wallet: every other code is over");
  h.session.stop();
  assert.equal(h.clock.timers.size, 0);
});

test("while a login is checked, a replaced code's wallet changes nothing: the page follows the first", async () => {
  const pending = [];
  const h = harness({ qrLifeMs: 60_000, verify: () => new Promise((done) => pending.push(done)) });
  await started(h);
  const first = offerOf(h);
  await h.clock.advance(60_000);
  const second = offerOf(h);
  // An older wallet sends no notice: its grant alone, on the code the page shows, and the check takes its time.
  h.links[1].deliver(sealedFor(second, encodeGrant(grantFor(second.offer, h.clock.now))), second.sid);
  await h.clock.advance(0);
  assert.equal(last(h).kind, "checking");
  assert.equal(h.links[0].closed, false, "the replaced code listens until the check says");
  h.links[0].deliver(sealedFor(first, encodeSeen(1n)), first.sid);
  await h.clock.advance(0);
  assert.equal(last(h).kind, "checking", "the check goes on");
  assert.deepEqual(last(h).offer.sid, second.offer.sid);
  assert.equal(h.links[1].closed, false);
  pending.shift()({ address: "first" });
  await h.clock.advance(0);
  assert.equal(last(h).kind, "connected");
  assert.deepEqual(h.verified.length, 1);
  assert.equal(h.links[0].closed, true, "connected: no code listens");
  h.session.stop();
  assert.equal(h.clock.timers.size, 0);
});

test("a code lives 30 seconds to 10 minutes, to 3 in the server-held mode; anything else is refused", async () => {
  assert.equal(QR_LIFE_MS, 2 * 60_000);
  assert.equal(QR_LIFE_MIN_MS, 30_000);
  assert.equal(QR_LIFE_MAX_MS, 10 * 60_000);
  assert.equal(SERVER_QR_LIFE_MAX_MS, 3 * 60_000);
  assert.equal(qrLifeOf(undefined, false), QR_LIFE_MS);
  assert.equal(qrLifeOf(undefined, true), QR_LIFE_MS, "the default fits in a server's offer");
  for (const ms of [30_000, 60_000, 600_000]) assert.equal(qrLifeOf(ms, false), ms);
  for (const ms of [30_000, 60_000, 180_000]) assert.equal(qrLifeOf(ms, true), ms);
  for (const ms of [29_999, 600_001, 60_000.5, Number.NaN, Number.POSITIVE_INFINITY, -60_000, 0, "60000", null]) {
    assert.throws(() => qrLifeOf(ms, false), TypeError, `${ms} refused`);
  }
  assert.throws(() => qrLifeOf(180_001, true), /server-held mode, whose server keeps an offer 5 minutes/);
  assert.throws(() => qrLifeOf(29_999, true), TypeError);
  // The session refuses one before it opens anything.
  assert.throws(() => harness({ qrLifeMs: 600_001 }), /qrLifeMs/);
  // At both bounds the code is replaced exactly at its life.
  for (const life of [30_000, 600_000]) {
    const h = harness({ qrLifeMs: life });
    await started(h);
    const first = offerOf(h).sid;
    await h.clock.advance(life - 1);
    assert.equal(offerOf(h).sid, first, `${life}: not before`);
    await h.clock.advance(1);
    assert.notEqual(offerOf(h).sid, first, `${life}: at its life`);
    h.session.stop();
  }
});

test("a refused grant's code is replaced at once, whatever was left of its two minutes, and the fresh one has its own", async () => {
  // The grant comes just before the mark and its check ends after it; or well within the two minutes: the same.
  const pending = [];
  const refuse = () => pending.shift()(new ConnectError("not_a_device"));
  const h = harness({ verify: () => new Promise((_, fail) => pending.push(fail)) });
  await started(h);
  const { offer, sid } = offerOf(h);
  await h.clock.advance(QR_LIFE_MS - 1_000);
  h.links[0].deliver(sealLinkPayload(offer.boxKey, offer.sid, offer.page, encodeGrant(grantFor(offer, h.clock.now))), sid);
  await h.clock.advance(2_000);
  assert.equal(last(h).kind, "checking");
  refuse();
  await h.clock.advance(0);
  assert.deepEqual(h.refused, ["not_a_device"]);
  assert.notEqual(offerOf(h).sid, sid, "a new slot and new keys");
  assert.equal(h.keyCount, 2);
  assert.equal(h.links[0].closed, true);
  const second = offerOf(h);
  h.links[1].deliver(sealLinkPayload(second.offer.boxKey, second.offer.sid, second.offer.page, encodeGrant(grantFor(second.offer, h.clock.now))), second.sid);
  await h.clock.advance(1_000);
  refuse();
  await h.clock.advance(0);
  const third = offerOf(h);
  assert.notEqual(third.sid, second.sid, "well within its two minutes, replaced all the same");
  assert.equal(h.keyCount, 3);
  await h.clock.advance(QR_LIFE_MS - 1);
  assert.equal(offerOf(h).sid, third.sid, "the fresh code lives its own two minutes");
  await h.clock.advance(1);
  assert.notEqual(offerOf(h).sid, third.sid);
  assert.equal(h.keyCount, 4);
  h.session.stop();
  assert.equal(h.clock.timers.size, 0);
});

test("a code the wallet read waits three minutes for its login, then a new one comes by itself — never under a check", async () => {
  assert.equal(SEEN_WAIT_MS, 3 * 60_000);
  const pending = [];
  const h = harness({ verify: () => new Promise((_, fail) => pending.push(fail)) });
  await started(h);
  const first = offerOf(h);
  const deliver = (bytes) => h.links[0].deliver(sealLinkPayload(first.offer.boxKey, first.offer.sid, first.offer.page, bytes), first.sid);
  deliver(encodeSeen(1n));
  await h.clock.advance(0);
  assert.equal(last(h).kind, "seen");
  await h.clock.advance(SEEN_WAIT_MS - 1_000);
  assert.equal(offerOf(h).sid, first.sid, "not before its three minutes");
  // A grant comes and its check runs across the mark: nothing is replaced under it.
  deliver(encodeGrant(grantFor(first.offer, h.clock.now)));
  await h.clock.advance(0);
  assert.equal(last(h).kind, "checking");
  await h.clock.advance(KEEP_MS * 2);
  assert.equal(last(h).kind, "checking");
  assert.equal(h.keyCount, 1);
  // Refused: the read code ends, and a fresh one comes at once — the wallet that was refused sends nothing more.
  pending.shift()(new ConnectError("not_a_device"));
  await h.clock.advance(0);
  assert.equal(last(h).kind, "offer");
  const second = offerOf(h);
  assert.notEqual(second.sid, first.sid);
  assert.equal(h.keyCount, 2);
  assert.equal(h.links[0].closed, true);
  // The fresh code read, and no login for three minutes: a new code by itself, with nothing to press.
  h.links[1].deliver(sealLinkPayload(second.offer.boxKey, second.offer.sid, second.offer.page, encodeSeen(2n)), second.sid);
  await h.clock.advance(0);
  assert.equal(last(h).kind, "seen");
  await h.clock.advance(SEEN_WAIT_MS - 1);
  assert.equal(offerOf(h).sid, second.sid, "not before its three minutes");
  await h.clock.advance(1);
  assert.equal(last(h).kind, "offer");
  assert.notEqual(offerOf(h).sid, second.sid, "a new code by itself, with nothing to press");
  assert.equal(h.keyCount, 3);
  assert.equal(h.links[1].closed, true);
  assert.ok(named(h, "connect_seen_expired"));
  h.session.stop();
  assert.equal(h.clock.timers.size, 0);
});

test("a read code waits while the page is hidden or its slot reconnects, so a login the relay parked is taken first", async () => {
  let up = true;
  const h = harness({ failDial: () => !up });
  await started(h);
  const o = offerOf(h);
  h.session.handOff();
  h.links[0].deliver(sealLinkPayload(o.offer.boxKey, o.offer.sid, o.offer.page, encodeSeen(1n)), o.sid);
  await h.clock.advance(0);
  // The phone's browser behind Saltix: hidden, its connection gone, well past the wait.
  h.visible.value = false;
  up = false;
  h.links[0].drop();
  await h.clock.advance(SEEN_WAIT_MS * 2);
  assert.equal(h.keyCount, 1, "nothing replaced while hidden");
  // In front again, the same slot opens first and the login it held is taken: no new code came before it.
  up = true;
  h.visible.value = true;
  h.session.wake();
  await h.clock.advance(0);
  const again = h.links.at(-1);
  assert.deepEqual(again.sent[0], { type: "link_open", sid: o.sid });
  again.deliver(sealLinkPayload(o.offer.boxKey, o.offer.sid, o.offer.page, encodeGrant(grantFor(o.offer, h.clock.now))), o.sid);
  await h.clock.advance(0);
  assert.equal(h.connected.length, 1);
  assert.equal(h.keyCount, 1);
  assert.ok(!named(h, "connect_seen_expired"));
  // In front but its slot reconnecting (the relay away a while): no new code until the slot is back, its login first.
  let reachable = true;
  const flaky = harness({ failDial: () => !reachable });
  await started(flaky);
  const f = offerOf(flaky);
  flaky.links[0].deliver(sealLinkPayload(f.offer.boxKey, f.offer.sid, f.offer.page, encodeSeen(1n)), f.sid);
  await flaky.clock.advance(0);
  reachable = false;
  flaky.links[0].drop();
  await flaky.clock.advance(SEEN_WAIT_MS + KEEP_MS * 2);
  assert.equal(flaky.keyCount, 1, "nothing replaced while the slot is away");
  assert.ok(!named(flaky, "connect_seen_expired"));
  reachable = true;
  await flaky.clock.advance(30_000);
  const back = flaky.links.at(-1);
  assert.deepEqual(back.sent[0], { type: "link_open", sid: f.sid }, "the same slot");
  back.deliver(sealLinkPayload(f.offer.boxKey, f.offer.sid, f.offer.page, encodeGrant(grantFor(f.offer, flaky.clock.now))), f.sid);
  await flaky.clock.advance(0);
  assert.equal(flaky.connected.length, 1);
  assert.equal(flaky.keyCount, 1);
  // Cancelled in Saltix instead: back in front, the read code gives way to a new one within a minute.
  const cancelled = harness({ failDial: () => !up });
  await started(cancelled);
  const c = offerOf(cancelled);
  cancelled.session.handOff();
  cancelled.links[0].deliver(sealLinkPayload(c.offer.boxKey, c.offer.sid, c.offer.page, encodeSeen(1n)), c.sid);
  await cancelled.clock.advance(0);
  cancelled.visible.value = false;
  await cancelled.clock.advance(SEEN_WAIT_MS * 2);
  assert.equal(cancelled.keyCount, 1);
  cancelled.visible.value = true;
  await cancelled.clock.advance(KEEP_MS);
  assert.equal(last(cancelled).kind, "offer");
  assert.equal(cancelled.keyCount, 2);
  cancelled.session.stop();
  // A read code kept across a reload waits for its login from its reading, not from the reload: a page loaded again a
  // minute after the wallet read its code shows a new one two minutes later.
  const keep = new MemoryStorage();
  const before = harness({ keep });
  await started(before);
  const k = offerOf(before);
  before.links[0].deliver(sealLinkPayload(k.offer.boxKey, k.offer.sid, k.offer.page, encodeSeen(1n)), k.sid);
  await before.clock.advance(60_000);
  before.session.stop();
  const resumed = harness({ keep, clock: before.clock });
  await resumed.session.start();
  await resumed.clock.advance(0);
  assert.equal(last(resumed).kind, "seen");
  assert.equal(resumed.keyCount, 0, "the same slot");
  await resumed.clock.advance(SEEN_WAIT_MS - 60_000 - 1);
  assert.equal(last(resumed).kind, "seen");
  await resumed.clock.advance(1);
  assert.equal(last(resumed).kind, "offer");
  assert.equal(resumed.keyCount, 1);
  assert.equal(resumed.events.find((e) => e.event === "connect_seen_expired").meta.ms, SEEN_WAIT_MS);
  resumed.session.stop();
  // Loaded again past the wait, with nothing held at the relay: the new code at once, however often it is loaded.
  const longAgo = harness({ keep: new MemoryStorage() });
  await started(longAgo);
  const la = offerOf(longAgo);
  longAgo.links[0].deliver(sealLinkPayload(la.offer.boxKey, la.offer.sid, la.offer.page, encodeSeen(1n)), la.sid);
  await longAgo.clock.advance(0);
  longAgo.session.stop();
  await longAgo.clock.advance(SEEN_WAIT_MS + 5_000);
  const reloaded = harness({ keep: longAgo.session["keep"], clock: longAgo.clock });
  await reloaded.session.start();
  await reloaded.clock.advance(0);
  assert.deepEqual(kinds(reloaded), ["opening", "seen", "opening", "offer"]);
  assert.notEqual(offerOf(reloaded).sid, la.sid);
  reloaded.session.stop();
});

test("the wallet's reply begins the wait for its login anew, once a code", async () => {
  const h = harness();
  await started(h);
  const { offer, sid } = offerOf(h);
  const grant = grantFor(offer, h.clock.now);
  h.links[0].deliver(sealedFor({ offer }, encodeSeen(1n)), sid);
  // The wallet approved a second before the wait's end: its grant is right behind, and the code stays for it.
  await h.clock.advance(SEEN_WAIT_MS - 1_000);
  h.links[0].deliver(replyFor(offer, grant), sid);
  await h.clock.advance(2_000);
  assert.equal(last(h).kind, "seen");
  assert.equal(h.keyCount, 1);
  // A second reply — whoever saw the code can send one — renews nothing: the wait ends three minutes after the first.
  await h.clock.advance(SEEN_WAIT_MS - 3_000);
  h.links[0].deliver(replyFor(offer, grant), sid);
  await h.clock.advance(999);
  assert.equal(last(h).kind, "seen");
  await h.clock.advance(1);
  assert.equal(last(h).kind, "offer");
  assert.equal(h.keyCount, 2);
  h.session.stop();
});

test("an offer the visitor took to Saltix on this phone stays", async () => {
  const h = harness();
  await started(h);
  const first = offerOf(h).sid;
  h.session.handOff();
  await h.clock.advance(QR_LIFE_MS * 3);
  assert.equal(offerOf(h).sid, first);
  assert.ok(named(h, "connect_link_opened"));
  h.session.stop();
});

test("a dropped connection opens the same slot again at the same relay, and a grant is taken there", async () => {
  let up = true;
  const h = harness({ failDial: () => !up });
  await started(h);
  const { offer, sid } = offerOf(h);
  up = false;
  h.links[0].drop();
  assert.deepEqual(h.reconnecting, [true]);
  await h.clock.advance(3_100);
  assert.ok(h.dials.length > 2);
  up = true;
  h.session.wake();
  await h.clock.advance(0);
  assert.deepEqual(h.reconnecting, [true, false]);
  const again = h.links[h.links.length - 1];
  assert.deepEqual(again.sent[0], { type: "link_open", sid });
  assert.equal(offerOf(h).sid, sid);
  again.deliver(sealLinkPayload(offer.boxKey, offer.sid, offer.page, encodeGrant(grantFor(offer, h.clock.now))), sid);
  await h.clock.advance(0);
  assert.equal(h.connected.length, 1);
});

test("another relay answering at the path starts over", async () => {
  let relay = RELAY_KEY;
  const h = harness({ answer: (_b, f) => opened(f, relay) });
  await started(h);
  const first = offerOf(h).sid;
  relay = new Uint8Array(32).fill(0x36);
  h.links[0].drop();
  await h.clock.advance(0);
  assert.notEqual(offerOf(h).sid, first);
  assert.deepEqual(offerOf(h).offer.relay, relay);
  h.session.stop();
});

test("the next relay is tried when one refuses or names no key; none answering fails", async () => {
  const h = harness({
    relays: ["/r/a/", "/r/b/", "/r/c/"],
    answer: (base, f) => (base === "/r/a/" ? { type: "error", message: "busy", detail: "link_open" } : base === "/r/b/" ? opened(f, new Uint8Array(16)) : opened(f)),
  });
  await started(h);
  assert.deepEqual(h.dials, ["/r/a/", "/r/b/", "/r/c/"]);
  assert.equal(h.links[0].closed && h.links[1].closed, true);
  assert.equal(last(h).kind, "offer");
  h.session.stop();
  const none = harness({ relays: ["/r/a/", "/r/b/"], failDial: () => true });
  await started(none);
  assert.deepEqual(last(none), { kind: "failed", reason: "no_relay" });
  const silent = harness({ answer: () => null });
  const run = silent.session.start();
  await silent.clock.advance(10_100);
  await run;
  assert.deepEqual(last(silent), { kind: "failed", reason: "no_relay" });
  const empty = harness({ relays: [] });
  await started(empty);
  assert.deepEqual(last(empty), { kind: "failed", reason: "no_relay" });
});

test("a relay of another network is refused", async () => {
  const h = harness({ network: "mainnet" });
  await started(h);
  assert.deepEqual(last(h), { kind: "failed", reason: "network" });
  assert.equal(h.links[0].closed, true);
});

test("nothing runs after stop", async () => {
  const h = harness();
  await started(h);
  h.session.stop();
  const count = h.phases.length;
  await h.clock.advance(SLOT_LIFE_MS * 2);
  assert.equal(h.phases.length, count);
  assert.equal(h.links[0].closed, true);
  assert.equal(h.clock.timers.size, 0);
  const p = h.phases[1];
  assert.deepEqual(parseOffer(p.link), parseOffer(p.text));
  assert.equal(fromB64url(p.text.split(":")[5]).length, 32);
});

// ── The page's confirmation (19-connect §14.2) ───────────────────────────────

const REPLY_RELAY = new Uint8Array(32).fill(0x36);
const REPLY_SID = new Uint8Array(32).fill(0x55);
const REPLY_SECRET = new Uint8Array(32).fill(0x56);

/** A relay that answers `link_open` and, when `delivers`, the page's `link_deliver`. */
const answering = (delivers) => (_base, f) => {
  if (f.type === "link_deliver") return delivers === null ? null : { type: "link_delivered", sid: f.sid, delivered: delivers };
  return opened(f);
};

/** The wallet's reply for `grant`, sealed to the page's slot. */
function replyFor(offer, grant, login = loginMessage(grant.login)) {
  const reply = { relay: REPLY_RELAY, sid: REPLY_SID, key: x25519.getPublicKey(REPLY_SECRET), login };
  return sealLinkPayload(offer.boxKey, offer.sid, offer.page, encodeReply(reply));
}

const confirms = (h) => h.events.filter((e) => e.event === "connect_confirm").map((e) => e.meta.outcome);

test("a grant whose reply came is confirmed at the wallet's reply slot before the slot closes; the page shows it first", async () => {
  const h = harness({ answer: answering(true) });
  await started(h);
  const { offer, sid } = offerOf(h);
  const link = h.links[0];
  const grant = grantFor(offer, h.clock.now);
  link.deliver(replyFor(offer, grant), sid);
  assert.deepEqual(h.events.filter((e) => e.event === "connect_reply").length, 1);
  link.deliver(sealLinkPayload(offer.boxKey, offer.sid, offer.page, encodeGrant(grant)), sid);
  await h.clock.advance(0);
  assert.deepEqual(kinds(h), ["opening", "offer", "checking", "connected"]);
  assert.deepEqual(h.connected, ["account ed25519"]);
  // What went to the relay after the slot's opening: one link_deliver, to the reply's relay and slot.
  const sent = link.sent.filter((f) => f.type === "link_deliver");
  assert.equal(sent.length, 1);
  assert.equal(sent[0].relay, b64url(REPLY_RELAY));
  assert.equal(sent[0].sid, b64url(REPLY_SID));
  // The confirmation opens for the reply's key, its slot and the page's session key, and names the login taken.
  const plain = openLinkPayload(REPLY_SECRET, REPLY_SID, offer.page, fromB64url(sent[0].payload));
  assert.ok(plain, "sealed to the reply's key");
  const confirm = decodeConfirm(plain);
  assert.equal(confirm.version, 1);
  assert.deepEqual(confirm.login, loginMessage(grant.login));
  assert.equal(confirm.at, BigInt(h.clock.now));
  checkConfirm(confirm, loginMessage(grant.login), h.clock.now + 5_000);
  assert.throws(() => checkConfirm(confirm, new Uint8Array(32), h.clock.now), (e) => e instanceof ConnectError && e.reason === "login");
  // Not for another slot, nor another page key.
  assert.equal(openLinkPayload(REPLY_SECRET, new Uint8Array(32), offer.page, fromB64url(sent[0].payload)), null);
  assert.equal(openLinkPayload(REPLY_SECRET, REPLY_SID, new Uint8Array(32), fromB64url(sent[0].payload)), null);
  // The relay said delivered: the slot closed then, and nothing runs after.
  assert.deepEqual(confirms(h), ["delivered"]);
  assert.equal(link.closed, true);
  assert.equal(h.clock.timers.size, 0);
});

test("without a reply, or with one for another login, the slot closes and no confirmation goes out", async () => {
  for (const other of [false, true]) {
    const h = harness({ answer: answering(true) });
    await started(h);
    const { offer, sid } = offerOf(h);
    const link = h.links[0];
    const grant = grantFor(offer, h.clock.now);
    if (other) link.deliver(replyFor(offer, grant, new Uint8Array(32).fill(9)), sid);
    link.deliver(sealLinkPayload(offer.boxKey, offer.sid, offer.page, encodeGrant(grant)), sid);
    await h.clock.advance(0);
    assert.deepEqual(h.connected, ["account ed25519"]);
    assert.equal(link.sent.filter((f) => f.type === "link_deliver").length, 0);
    assert.deepEqual(confirms(h), [other ? "other_login" : "no_reply"]);
    assert.equal(link.closed, true);
    assert.equal(h.clock.timers.size, 0);
  }
});

test("a confirmation the relay does not answer closes the slot after five seconds; one it refuses, at once", async () => {
  const h = harness({ answer: answering(null) });
  await started(h);
  const { offer, sid } = offerOf(h);
  const link = h.links[0];
  const grant = grantFor(offer, h.clock.now);
  link.deliver(replyFor(offer, grant), sid);
  link.deliver(sealLinkPayload(offer.boxKey, offer.sid, offer.page, encodeGrant(grant)), sid);
  await h.clock.advance(0);
  assert.deepEqual(h.connected, ["account ed25519"]);
  assert.equal(link.closed, false, "the slot waits for the relay's word");
  await h.clock.advance(CONFIRM_DELIVERED_MS - 1);
  assert.equal(link.closed, false);
  await h.clock.advance(1);
  assert.equal(link.closed, true);
  assert.deepEqual(confirms(h), ["no_answer"]);
  assert.equal(h.clock.timers.size, 0);

  const refused = harness({ answer: (_base, f) => (f.type === "link_deliver" ? { type: "error", message: "not_registered", detail: "link_deliver" } : opened(f)) });
  await started(refused);
  const r = offerOf(refused);
  const g = grantFor(r.offer, refused.clock.now);
  refused.links[0].deliver(replyFor(r.offer, g), r.sid);
  refused.links[0].deliver(sealLinkPayload(r.offer.boxKey, r.offer.sid, r.offer.page, encodeGrant(g)), r.sid);
  await refused.clock.advance(0);
  assert.deepEqual(confirms(refused), ["not_delivered"]);
  assert.equal(refused.links[0].closed, true);
  assert.equal(refused.clock.timers.size, 0);
});

test("stop while a confirmation is on its way closes the slot's connection", async () => {
  const h = harness({ answer: answering(null) });
  await started(h);
  const { offer, sid } = offerOf(h);
  const link = h.links[0];
  const grant = grantFor(offer, h.clock.now);
  link.deliver(replyFor(offer, grant), sid);
  link.deliver(sealLinkPayload(offer.boxKey, offer.sid, offer.page, encodeGrant(grant)), sid);
  await h.clock.advance(0);
  assert.equal(link.closed, false);
  h.session.stop();
  assert.equal(link.closed, true);
  await h.clock.advance(CONFIRM_DELIVERED_MS);
  assert.equal(h.clock.timers.size, 0);
});

// ── The slot across a reload, and the link that keeps the page (19-connect §14.1) ─────

const ANDROID = "Mozilla/5.0 (Linux; Android 15; SM-F966B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36";

test("the offer carries the link that opens Saltix without unloading the page: an intent link on Android", async () => {
  const h = harness({ userAgent: ANDROID });
  await started(h);
  const p = last(h);
  assert.equal(p.kind, "offer");
  assert.ok(p.app.startsWith("intent:1:") && p.app.includes("#Intent;scheme=salarium-connect;package=io.saltix.app;S.browser_fallback_url="));
  assert.equal(decodeURIComponent(p.app.split("S.browser_fallback_url=")[1].split(";end")[0]), p.link);
  const mac = harness();
  await started(mac);
  assert.equal(last(mac).app, last(mac).link);
  h.session.stop();
  mac.session.stop();
});

test("a page unloaded on the way to Saltix opens the same slot again on its return, and the wallet's delivery lands", async () => {
  const keep = new MemoryStorage();
  const first = harness({ keep });
  await started(first);
  const { offer, sid } = offerOf(first);
  first.session.handOff();
  // The browser unloads the page: nothing of the session survives but what it kept.
  first.links[0].drop();
  const kept = JSON.parse(keep.getItem("saltix-connect-slot"));
  assert.equal(kept.sid, sid);
  assert.equal(kept.held, true);
  assert.ok(!("pageKey" in kept), "no private key of the page is kept");
  // The page loads again 3 seconds later, with the same store (sessionStorage: the same tab) and a relay that holds
  // nothing for it any more: the same slot is opened again at the same relay, the same offer shown, held.
  const clock = first.clock;
  await clock.advance(3_000);
  const again = harness({ keep, clock });
  await again.session.start();
  await clock.advance(0);
  assert.deepEqual(again.links[0].sent[0], { type: "link_open", sid });
  assert.equal(again.keyCount, 0, "no new keys");
  assert.equal(last(again).kind, "offer");
  assert.equal(last(again).text, offerOf(first).offer && offerText(offer));
  assert.equal(again.events.find((e) => e.event === "connect_resumed")?.meta.held, true);
  // The wallet's grant, sealed to the first page's keys, opens here and connects.
  again.links[0].deliver(sealLinkPayload(offer.boxKey, offer.sid, offer.page, encodeGrant(grantFor(offer, clock.now))), sid);
  await clock.advance(0);
  assert.deepEqual(again.connected, ["account ed25519"]);
  assert.equal(keep.getItem("saltix-connect-slot"), null, "forgotten once connected");
  // Held, the resumed offer is not replaced after the QR's two minutes.
  const held = harness({ keep: new MemoryStorage() });
  await started(held);
  held.session.handOff();
  await held.clock.advance(QR_LIFE_MS + 1);
  assert.equal(held.keyCount, 1);
  held.session.stop();
});

test("a kept slot gives way to a fresh one when asked, when its relay changed, or past its life", async () => {
  const keep = new MemoryStorage();
  const h = harness({ keep });
  await started(h);
  const { sid } = offerOf(h);
  // New code: fresh keys, the kept slot forgotten.
  await h.session.start({ fresh: true });
  assert.notEqual(offerOf(h).sid, sid);
  assert.equal(h.keyCount, 2);
  assert.equal(JSON.parse(keep.getItem("saltix-connect-slot")).sid, offerOf(h).sid, "the fresh slot is the one kept now");
  const current = offerOf(h).sid;
  h.session.stop();
  // Another relay answers at the path now: the kept offer names the old one, so a fresh slot.
  const other = harness({ keep, clock: h.clock, answer: (_b, f) => opened(f, new Uint8Array(32).fill(0x77)) });
  await other.session.start();
  await other.clock.advance(0);
  assert.notEqual(offerOf(other).sid, current);
  assert.equal(other.events.find((e) => e.event === "connect_resume_failed")?.meta.kind, "other_relay");
  other.session.stop();
  // Past the slot's 30 minutes nothing is resumed.
  const old = harness({ keep: new MemoryStorage() });
  await started(old);
  const oldSid = offerOf(old).sid;
  old.session.stop();
  await old.clock.advance(SLOT_LIFE_MS);
  const late = harness({ keep: old.session["keep"], clock: old.clock });
  await late.session.start();
  assert.notEqual(offerOf(late).sid, oldSid);
  late.session.stop();
  // Junk in the store is no slot.
  const junk = new MemoryStorage();
  junk.setItem("saltix-connect-slot", "{not json");
  const j = harness({ keep: junk });
  await started(j);
  assert.equal(j.keyCount, 1);
  j.session.stop();
});

// ── A parked slot (09-relay §10.3 step 6a): what the relay held comes right after link_opened; nothing is dialed hidden ─

test("a payload the relay held for the slot, sent right after link_opened on resume, is taken", async () => {
  const keep = new MemoryStorage();
  const first = harness({ keep });
  await started(first);
  const { offer, sid } = offerOf(first);
  first.session.handOff();
  first.links[0].drop();
  const grant = grantFor(offer, first.clock.now);
  const held = sealLinkPayload(offer.boxKey, offer.sid, offer.page, encodeGrant(grant));
  // The relay answers link_open with link_opened and, at once, the payload it held while the slot was parked.
  const again = harness({
    keep, clock: first.clock,
    answer: (_base, f) => (f.type === "link_open" ? { type: "link_opened", sid: f.sid, relay: b64url(RELAY_KEY), then: [{ type: "link_payload", sid, payload: b64url(held) }] } : null),
  });
  await again.session.start();
  await again.clock.advance(0);
  assert.deepEqual(again.connected, ["account ed25519"]);
  assert.deepEqual(again.phases.map((p) => p.kind), ["opening", "offer", "checking", "connected"]);
});

test("a kept slot the wallet holds stays the page's while its relay does not answer on the page's load", async () => {
  // The wallet read the code, the page was unloaded, and on its load the relay cannot be reached — a phone back from
  // the wallet with no network yet: the same code, shown as read, its connection opened as a dropped one is.
  let up = true;
  const keep = new MemoryStorage();
  const first = harness({ keep, failDial: () => !up });
  await started(first);
  const { offer, sid } = offerOf(first);
  first.links[0].deliver(sealedFor({ offer }, encodeSeen(1n)), sid);
  await first.clock.advance(0);
  first.session.stop();
  up = false;
  const grant = grantFor(offer, first.clock.now);
  const held = [replyFor(offer, grant), sealedFor({ offer }, encodeGrant(grant))].map((payload) => ({ type: "link_payload", sid, payload: b64url(payload) }));
  const again = harness({
    keep, clock: first.clock, failDial: () => !up,
    answer: (_base, f) => (f.type === "link_open" ? { type: "link_opened", sid: f.sid, relay: b64url(RELAY_KEY), then: held } : answering(true)(_base, f)),
  });
  await again.session.start();
  await again.clock.advance(0);
  assert.deepEqual(kinds(again), ["opening", "seen"]);
  assert.equal(offerOf(again).sid, sid, "the code the wallet holds");
  assert.equal(again.keyCount, 0);
  assert.deepEqual(again.reconnecting, [true]);
  const resumed = again.events.find((e) => e.event === "connect_resumed").meta;
  assert.deepEqual([resumed.seen, resumed.link], [true, false]);
  assert.ok(!named(again, "connect_resume_failed"));
  // The relay answers: the slot is opened again, and what it held — the reply, then the grant — is taken in order.
  up = true;
  await again.clock.advance(1_000);
  assert.deepEqual(again.reconnecting, [true, false]);
  assert.deepEqual(again.connected, ["account ed25519"]);
  assert.deepEqual(kinds(again), ["opening", "seen", "checking", "connected"]);
  await again.clock.advance(CONFIRM_DELIVERED_MS);
  assert.deepEqual(confirms(again), ["delivered"]);
  // A code taken to Saltix on this phone, not yet read, is held the same way.
  const keepHeld = new MemoryStorage();
  const one = harness({ keep: keepHeld, failDial: () => !up });
  await started(one);
  const heldSid = offerOf(one).sid;
  one.session.handOff();
  one.session.stop();
  up = false;
  const two = harness({ keep: keepHeld, clock: one.clock, failDial: () => !up });
  await two.session.start();
  await two.clock.advance(0);
  assert.equal(last(two).kind, "offer");
  assert.equal(offerOf(two).sid, heldSid);
  two.session.stop();
  // A code nobody holds gives way to a fresh one at once, as before: here no relay answers, so the session fails.
  const keepIdle = new MemoryStorage();
  up = true;
  const idle = harness({ keep: keepIdle, failDial: () => !up });
  await started(idle);
  idle.session.stop();
  up = false;
  const gone = harness({ keep: keepIdle, clock: idle.clock, failDial: () => !up });
  await gone.session.start();
  await gone.clock.advance(0);
  assert.equal(gone.events.find((e) => e.event === "connect_resume_failed")?.meta.kind, "unreachable");
  assert.deepEqual(last(gone), { kind: "failed", reason: "no_relay" });
  assert.equal(keepIdle.getItem(KEPT_SLOT_KEY), null);
});

test("a hidden page dials nothing while its connection is down, and opens the slot the moment it is in front", async () => {
  const h = harness();
  await started(h);
  const { sid } = offerOf(h);
  h.visible.value = false;
  h.links[0].drop();
  assert.deepEqual(h.reconnecting, [true]);
  await h.clock.advance(60_000);
  assert.equal(h.dials.length, 1, "nothing dialed in the background");
  assert.ok(!h.events.some((e) => e.event === "connect_slot_failed"), "no attempt counted");
  h.visible.value = true;
  h.session.wake();
  await h.clock.advance(0);
  assert.equal(h.dials.length, 2);
  assert.deepEqual(h.links[1].sent[0], { type: "link_open", sid });
  assert.deepEqual(h.reconnecting, [true, false]);
  h.session.stop();
});
