// vectors/connect-v1.json and connect-profiles-v1.json: the page reproduces the offers, logins, grants and sealed
// payloads byte for byte, refuses every refused offer, grant and payload for its reason, and reads a site's Connect
// profile as a wallet does.
import test from "node:test";
import assert from "node:assert/strict";
import { ed25519, x25519 } from "@noble/curves/ed25519";
import { decodeSignedProfile, encodeAddress, fromHex, policyOf, profileToJson, toHex, verifyByDeviceKey } from "@saltix/grain-server/web";
import {
  ConnectError, LINK_PREFIX, RefusalReason, b64url, checkAccount, checkAnswer, checkConfirm, checkGrant, checkSiteProfileDocument, decodeAnswer, decodeConfirm,
  decodePayload, encodeConfirm, encodeDecline, encodeGrant, encodeLogin, encodeRefusal, encodeReply, encodeSeen, fromB64url, isAndroid, loginMessage, makeRefusal,
  offerAppLink, offerIntentLink, offerLink, offerText, openLinkPayload, parseOffer, readSiteProfile, refusalMoment, refusalReasonOf, sealLinkPayload,
} from "../dist/index.js";
import { goldenVectors } from "../../../scripts/vectors.mjs";

const v = goldenVectors("connect-v1.json");
const p = goldenVectors("connect-profiles-v1.json");

const genesis = fromHex(v.chain.genesis_hash_hex, 32);
const policy = policyOf(v.chain.account_policy);
const now = BigInt(v.now);
const s = v.session;
const boxSecret = fromHex(s.box_secret_hex, 32);
const session = { network: genesis, origin: s.origin, sid: fromHex(s.sid_hex, 32), page: fromHex(s.page_public_hex, 32) };
const logEvents = (name) => (name === "none" ? [] : v.logs[name].map((e) => fromHex(e.event_hex)));
const loginOf = (j) => ({ network: fromHex(j.network_hex), account: fromHex(j.account_hex), origin: j.origin, sid: fromHex(j.sid_hex), page: fromHex(j.page_hex), at: BigInt(j.at) });

const reasonOf = (f) => {
  try {
    f();
  } catch (e) {
    if (e instanceof ConnectError) return e.reason;
    throw e;
  }
  return "taken";
};

test("the offer's text and link from the session's keys", () => {
  const offer = {
    relay: fromHex(s.relay_public_hex),
    sid: fromHex(s.sid_hex),
    boxKey: x25519.getPublicKey(boxSecret),
    page: ed25519.getPublicKey(fromHex(s.page_secret_hex)),
    origin: s.origin,
    name: s.name,
  };
  assert.equal(toHex(offer.boxKey), s.box_public_hex);
  assert.equal(toHex(offer.page), s.page_public_hex);
  assert.equal(offerText(offer), v.offer.text);
  assert.equal(offerLink(offer), LINK_PREFIX + v.offer.text, "Saltix's link: the offer's text after its #");
  assert.deepEqual(parseOffer(LINK_PREFIX + v.offer.text), offer);
  assert.deepEqual(parseOffer(v.offer.text), offer);
});

test("the other offers read, and every broken one is refused for its reason", () => {
  for (const o of v.other_offers) {
    const parsed = parseOffer(o.text);
    assert.equal(typeof parsed, "object", o.name);
    assert.equal(parsed.origin, o.origin);
    assert.equal(parsed.name, o.page_name);
  }
  assert.ok(v.refused_offers.length > 15);
  for (const o of v.refused_offers) assert.equal(parseOffer(o.text), o.reason, o.name);
});

test("every grant: login, message, signature, Borsh and sealed payload byte for byte", () => {
  assert.equal(v.grants.length, 6);
  const plainSecret = fromHex(v.plain_secret_hex, 32);
  const plainKey = toHex(ed25519.getPublicKey(plainSecret));
  for (const g of v.grants) {
    const login = loginOf(g.login);
    assert.equal(toHex(encodeLogin(login)), g.login_borsh_hex, g.name);
    const message = loginMessage(login);
    assert.equal(toHex(message), g.message_hex, g.name);
    const signer = g.signer.ed25519 ? { ed25519: g.signer.ed25519 } : { p256: g.signer.p256 };
    // The plain account's key signs here again (Ed25519 is deterministic); the phone's and the browser's keys are
    // accounts-v1.json's, and their signatures are checked.
    if ("ed25519" in signer && signer.ed25519 === plainKey) assert.equal(toHex(ed25519.sign(message, plainSecret)), g.signature_hex, g.name);
    assert.ok(verifyByDeviceKey(signer, message, g.signature_hex), g.name);
    const bytes = encodeGrant({ version: 1, login, signer, signature: fromHex(g.signature_hex, 64) });
    assert.equal(toHex(bytes), g.grant_borsh_hex, g.name);
    const sealed = sealLinkPayload(x25519.getPublicKey(boxSecret), session.sid, session.page, bytes, fromHex(g.one_time_secret_hex));
    assert.equal(b64url(sealed), g.payload, g.name);
  }
});

test("the page takes every grant of the file and shows its address", () => {
  for (const g of v.grants) {
    const plain = openLinkPayload(boxSecret, session.sid, session.page, fromB64url(g.payload));
    assert.ok(plain, g.name);
    const payload = decodePayload(plain);
    assert.equal(payload.kind, "grant");
    checkGrant(payload.grant, session, now);
    checkAccount(payload.grant, logEvents(g.log), genesis, policy);
    assert.equal(encodeAddress("devnet", payload.grant.login.account), g.address, g.name);
  }
});

test("the wallet's seen notice opens", () => {
  assert.equal(toHex(encodeSeen(BigInt(v.seen.at))), v.seen.borsh_hex);
  const sealed = sealLinkPayload(x25519.getPublicKey(boxSecret), session.sid, session.page, encodeSeen(BigInt(v.seen.at)), fromHex(v.seen.one_time_secret_hex));
  assert.equal(b64url(sealed), v.seen.payload);
  const plain = openLinkPayload(boxSecret, session.sid, session.page, fromB64url(v.seen.payload));
  assert.deepEqual(decodePayload(plain), { kind: "seen", at: BigInt(v.seen.at) });
});

test("the wallet's decline opens as itself, under its own first byte", () => {
  assert.equal(toHex(encodeDecline(BigInt(v.declined.at))), v.declined.borsh_hex);
  assert.equal(v.declined.borsh_hex.slice(0, 2), "07");
  const sealed = sealLinkPayload(x25519.getPublicKey(boxSecret), session.sid, session.page, encodeDecline(BigInt(v.declined.at)), fromHex(v.declined.one_time_secret_hex));
  assert.equal(b64url(sealed), v.declined.payload);
  const plain = openLinkPayload(boxSecret, session.sid, session.page, fromB64url(v.declined.payload));
  assert.deepEqual(decodePayload(plain), { kind: "declined", at: BigInt(v.declined.at) });
  // The same nine bytes under the notice's byte are a notice: the first byte alone tells them apart.
  assert.deepEqual(decodePayload(Uint8Array.of(0, ...plain.subarray(1))), { kind: "seen", at: BigInt(v.declined.at) });
});

test("every refused grant is refused for its reason", () => {
  assert.ok(v.refused_grants.length > 12);
  for (const r of v.refused_grants) {
    const reason = reasonOf(() => {
      const payload = decodePayload(fromHex(r.grant_borsh_hex));
      checkGrant(payload.grant, session, now);
      checkAccount(payload.grant, logEvents(r.log), genesis, policy);
    });
    assert.equal(reason, r.reason, r.name);
  }
});

test("every refused payload is ignored for its reason", () => {
  for (const r of v.refused_payloads) {
    const reason = reasonOf(() => {
      const plain = openLinkPayload(boxSecret, session.sid, session.page, fromB64url(r.payload));
      if (!plain) throw new ConnectError("open");
      decodePayload(plain);
    });
    assert.equal(reason, r.reason, r.name);
  }
});

test("a grant of another version is refused however it came", () => {
  const payload = decodePayload(fromHex(v.grants[0].grant_borsh_hex));
  assert.equal(reasonOf(() => checkGrant({ ...payload.grant, version: 2 }, session, now)), "version");
  const at = payload.grant.login.at;
  assert.equal(reasonOf(() => checkGrant(payload.grant, session, at + 600_000n)), "taken", "10 minutes is within");
  assert.equal(reasonOf(() => checkGrant(payload.grant, session, at + 600_001n)), "time");
  assert.equal(reasonOf(() => checkGrant(payload.grant, session, at - 600_001n)), "time");
});

test("the wallet's reply reaches the page like a grant and names the grant it goes with (§14.2)", () => {
  const r = v.reply;
  const reply = { relay: fromHex(r.relay_public_hex, 32), sid: fromHex(r.sid_hex, 32), key: fromHex(r.key_public_hex, 32), login: fromHex(r.login_hex, 32) };
  assert.equal(toHex(encodeReply(reply)), r.borsh_hex);
  assert.deepEqual(reply.key, x25519.getPublicKey(fromHex(r.key_secret_hex, 32)));
  const sealed = sealLinkPayload(x25519.getPublicKey(boxSecret), session.sid, session.page, encodeReply(reply), fromHex(r.one_time_secret_hex));
  assert.equal(b64url(sealed), r.payload);
  const plain = openLinkPayload(boxSecret, session.sid, session.page, fromB64url(r.payload));
  assert.deepEqual(decodePayload(plain), { kind: "reply", reply });
  const named = v.grants.find((g) => g.name === r.for_grant);
  assert.equal(toHex(reply.login), named.message_hex);
});

test("the page's confirmation opens for the wallet's reply slot alone, and the refused ones fail for their reason", () => {
  const r = v.reply;
  const c = v.confirm;
  const keySecret = fromHex(r.key_secret_hex, 32);
  const reply = { sid: fromHex(r.sid_hex, 32), key: fromHex(r.key_public_hex, 32), login: fromHex(r.login_hex, 32) };
  const confirm = { version: 1, login: fromHex(c.login_hex, 32), at: BigInt(c.at) };
  assert.equal(toHex(encodeConfirm(confirm)), c.borsh_hex);
  const sealed = sealLinkPayload(reply.key, reply.sid, session.page, encodeConfirm(confirm), fromHex(c.one_time_secret_hex));
  assert.equal(b64url(sealed), c.payload);
  const nowC = BigInt(c.now);
  const plain = openLinkPayload(keySecret, reply.sid, session.page, fromB64url(c.payload));
  assert.deepEqual(decodeConfirm(plain), confirm);
  checkConfirm(confirm, reply.login, nowC);
  assert.equal(openLinkPayload(boxSecret, reply.sid, session.page, fromB64url(c.payload)), null, "not Q's");
  assert.equal(openLinkPayload(keySecret, session.sid, session.page, fromB64url(c.payload)), null, "not the page's slot");
  assert.ok(v.refused_confirms.length >= 7);
  for (const x of v.refused_confirms) {
    const reason = reasonOf(() => {
      const plain = openLinkPayload(keySecret, reply.sid, session.page, fromB64url(x.payload));
      if (!plain) throw new ConnectError("open");
      checkConfirm(decodeConfirm(plain), reply.login, nowC);
    });
    assert.equal(reason, x.reason, x.name);
  }
});

test("the page's refusals open for the wallet with their reason and moment, and the refused ones fail for theirs (§14.2)", () => {
  const r = v.reply;
  const f = v.refusals;
  const keySecret = fromHex(r.key_secret_hex, 32);
  const reply = { sid: fromHex(r.sid_hex, 32), key: fromHex(r.key_public_hex, 32), login: fromHex(r.login_hex, 32) };
  assert.equal(f.login_hex, r.login_hex);
  const now = BigInt(f.now);
  assert.ok(f.cases.length >= 9);
  for (const x of f.cases) {
    const plain = openLinkPayload(keySecret, reply.sid, session.page, fromB64url(x.payload));
    assert.ok(plain, x.name);
    assert.equal(toHex(plain), x.borsh_hex, x.name);
    const answer = decodeAnswer(plain);
    assert.equal(answer.kind, "refusal", x.name);
    checkAnswer(answer, reply.login, now);
    assert.equal(refusalReasonOf(answer.refusal), x.reason, x.name);
    assert.equal(refusalMoment(answer.refusal), x.moment === null ? null : BigInt(x.moment), x.name);
    // The SDK writes the same bytes, sealed the same way.
    assert.equal(toHex(encodeRefusal(answer.refusal)), x.borsh_hex, x.name);
    assert.equal(b64url(sealLinkPayload(reply.key, reply.sid, session.page, plain, fromHex(x.one_time_secret_hex))), x.payload, x.name);
  }
  // A refusal made for a reason writes a moment only beside a window's.
  const made = makeRefusal(reply.login, BigInt(f.at), RefusalReason.NOT_LISTED, 123n);
  assert.equal(toHex(encodeRefusal(made)), f.cases.find((x) => x.name === "not-listed").borsh_hex);
  assert.ok(v.refused_refusals.length >= 6);
  for (const x of [...v.refused_refusals, ...v.refused_confirms.map((c) => ({ ...c, at: v.confirm.now }))]) {
    const reason = reasonOf(() => {
      const plain = openLinkPayload(keySecret, reply.sid, session.page, fromB64url(x.payload));
      if (!plain) throw new ConnectError("open");
      checkAnswer(decodeAnswer(plain), reply.login, x.at !== undefined ? BigInt(x.at) : now);
    });
    assert.equal(reason, x.reason, x.name);
  }
});

test("the link that opens Saltix keeps the page: an intent link on Android, the https link elsewhere (§14.1)", () => {
  const offer = parseOffer(v.offer.text);
  const intent = offerIntentLink(offer);
  assert.equal(intent, `intent:${v.offer.text.slice("salarium-connect:".length)}#Intent;scheme=salarium-connect;package=io.saltix.app;S.browser_fallback_url=${encodeURIComponent(LINK_PREFIX + v.offer.text)};end`);
  assert.ok(!intent.includes("#salarium-connect"), "the offer is the intent's own URI, never its fragment");
  assert.equal(decodeURIComponent(intent.split("S.browser_fallback_url=")[1].split(";end")[0]), LINK_PREFIX + v.offer.text, "without Saltix, the https link");
  const android = "Mozilla/5.0 (Linux; Android 15; SM-F966B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36";
  const ios = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
  const mac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";
  assert.equal(offerAppLink(offer, android), intent);
  assert.equal(offerAppLink(offer, ios), LINK_PREFIX + v.offer.text);
  assert.equal(offerAppLink(offer, mac), LINK_PREFIX + v.offer.text);
  assert.equal(offerAppLink(offer, ""), LINK_PREFIX + v.offer.text);
  assert.ok(isAndroid(android) && !isAndroid(ios) && !isAndroid("Androidish"));
});

test("base64url in one spelling only", () => {
  assert.deepEqual(fromB64url("AA"), Uint8Array.of(0));
  for (const t of ["AB", "AA==", "A", "A+"]) assert.equal(fromB64url(t), null, t);
});

// ── A site's profile, as a wallet reads it ─────────────────────────────────

const pGenesis = fromHex(p.chain.genesis_hash_hex, 32);
const pPolicy = policyOf(p.chain.account_policy);
const pLog = (name) => (name === "none" ? [] : p.logs[name].map((e) => fromHex(e.event_hex)));

test("a site's profile document: the accepted ones are taken, the refused ones refused for their reason", () => {
  for (const a of p.accepted.filter((a) => "site" in a.for)) {
    const read = checkSiteProfileDocument(a.json, a.for.site.origin, pLog(a.log), pGenesis, pPolicy);
    assert.equal(read.problem, null, a.name);
    assert.equal(read.profile.profile.subject.site.origin, a.for.site.origin);
  }
  for (const r of p.refused.filter((r) => "site" in r.for)) {
    const document = profileToJson(decodeSignedProfile(fromHex(r.signed_borsh_hex)));
    const read = checkSiteProfileDocument(document, r.for.site.origin, pLog(r.log), pGenesis, pPolicy);
    assert.equal(read.problem, r.reason, r.name);
  }
  assert.equal(checkSiteProfileDocument({ profile: {} }, "https://dex.example", [], pGenesis, pPolicy).problem, "json");
});

test("readSiteProfile fetches the well-known document without cookies or redirects, and checks it", async () => {
  const site = p.accepted.find((a) => a.name === "site-managed-phone");
  const asked = [];
  const fetcher = (body, status = 200) => async (url, init) => {
    asked.push({ url, init });
    return new Response(body, { status });
  };
  const node = { call: async (method, params) => {
    assert.equal(method, "account_log");
    assert.equal(params.address, site.json.profile.owner);
    return { account: params.address, events: p.logs.managed.map((e) => ({ event: e.event_hex })) };
  } };
  const options = (f) => ({ node, genesis: p.chain.genesis_hash_hex, policy: pPolicy, fetch: f });
  const ok = await readSiteProfile("https://dex.example", options(fetcher(JSON.stringify(site.json))));
  assert.equal(ok.problem, null);
  assert.equal(asked[0].url, "https://dex.example/.well-known/salarium-connect");
  assert.equal(asked[0].init.credentials, "omit");
  assert.equal(asked[0].init.redirect, "error");
  assert.equal(asked[0].init.referrerPolicy, "no-referrer");
  assert.equal((await readSiteProfile("https://dex.example.com", options(fetcher(JSON.stringify(site.json))))).problem, "service");
  assert.equal((await readSiteProfile("https://dex.example", options(fetcher("not found", 404)))).problem, "fetch");
  assert.equal((await readSiteProfile("https://dex.example", options(fetcher("{")))).problem, "json");
  assert.equal((await readSiteProfile("https://dex.example", options(fetcher(" ".repeat(64 * 1024 + 1))))).problem, "size");
  const failing = { ...options(async () => { throw new TypeError("redirected"); }) };
  assert.equal((await readSiteProfile("https://dex.example", failing)).problem, "fetch");
  // The owner's log as the node has it now: without the phone among its devices, the key speaks for nobody.
  const stranger = { call: async (_m, params) => ({ account: params.address, events: [] }) };
  assert.equal((await readSiteProfile("https://dex.example", { ...options(fetcher(JSON.stringify(site.json))), node: stranger })).problem, "key");
});
