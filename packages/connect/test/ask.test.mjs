// vectors/connect-ask-v1.json (Saltix 70-evm-for-apps §10): a page's request for its visitor's key on other EVM
// networks — the code, what the page signs, the wallet's word that it read the code, the request handed to it in parts
// and its answer —, byte for byte as Salarium's `connect::ask` makes and reads them.
import test from "node:test";
import assert from "node:assert/strict";
import { ed25519 } from "@noble/curves/ed25519";
import { fromHex, toHex } from "@saltix/grain-server/web";
import {
  Gathered, LINK_PREFIX, LINK_REQUEST_MOST, PARTS_MOST, PART_BYTES, askLinks, fitsLink, askText, b64url, cut, openAsk, openLinkPayload, sealBack, signRequest,
} from "../dist/index.js";
import { goldenVectors } from "../../../scripts/vectors.mjs";

const v = goldenVectors("connect-ask-v1.json");
const slot = { relay: fromHex(v.code.relay_hex), sid: fromHex(v.code.sid_hex), boxKey: fromHex(v.code.box_public_hex), origin: v.code.origin };
const secret = fromHex(v.box_secret_hex);
const page = fromHex(v.page_secret_hex);
const read = { at: Number(v.read.at), relay: fromHex(v.read.relay_hex), sid: fromHex(v.read.sid_hex), key: fromHex(v.read.key_hex) };
const signed = (ask, of = slot) =>
  signRequest({ sid: of.sid, origin: of.origin, key: fromHex(v.page_public_hex), at: Number(v.now), until: Number(v.now) + 10 * 60_000, ask }, async (m) => ed25519.sign(m, page));

test("the code's text, and each request signed and carried by a link", async () => {
  assert.equal(askText(slot), v.code.text);
  for (const r of v.requests) {
    const bytes = await signed(r.ask);
    assert.equal(toHex(bytes), r.signed_borsh_hex, r.name);
    assert.equal(askText(slot, bytes), r.link_text, r.name);
    assert.equal(askLinks(slot, bytes, "iPhone").link, LINK_PREFIX + r.link_text);
    assert.equal(askLinks(slot, bytes, "iPhone").app, LINK_PREFIX + r.link_text);
    assert.match(askLinks(slot, bytes, "Mozilla/5.0 (Linux; Android 16)").app, /^intent:ask:1:.*#Intent;scheme=salarium-connect;package=io\.saltix\.app;/);
  }
});

test("a mini-app's code in a linked browser is a site's, of the origin that names the app and its name's issue", async () => {
  const app = { ...slot, origin: v.app.origin };
  assert.equal(app.origin, `https://${v.app.name.replaceAll("_", "-")}.${v.app.issued}.grain.invalid`);
  assert.equal(askText(app), v.app.text);
  const bytes = await signed(v.requests[0].ask, app);
  assert.equal(toHex(bytes), v.app.signed_borsh_hex);
  assert.equal(askText(app, bytes), v.app.link_text);
});

test("a request longer than a link carries is left to the page to hand over", async () => {
  const long = await signed({ is: "message", request: JSON.stringify({ message: "a".repeat(LINK_REQUEST_MOST) }) });
  assert.equal(askLinks(slot, long, "iPhone").app, LINK_PREFIX + v.code.text);
  assert.deepEqual([fitsLink(long), fitsLink(long.slice(0, LINK_REQUEST_MOST))], [false, true]);
});

test("the wallet's word that it read the code opens with the page's key, for this slot alone", () => {
  const payload = fromHex(v.read.payload_hex);
  assert.deepEqual(openAsk(secret, slot, payload), { read });
  assert.equal(openAsk(secret, { ...slot, sid: new Uint8Array(32) }, payload), null);
  assert.equal(openAsk(page, slot, payload), null);
});

test("the request handed over in parts, each sealed to the wallet that read the code", () => {
  const parts = cut(fromHex(v.handed.signed_borsh_hex));
  assert.equal(parts.length, v.handed.parts.length);
  parts.forEach((part, i) => {
    const { one_time_secret_hex: oneTime, payload_hex: payload } = v.handed.parts[i];
    assert.equal(toHex(sealBack(slot, read, part, fromHex(oneTime))), payload);
    assert.ok(openLinkPayload(fromHex(v.read.reply_secret_hex), read.sid, slot.boxKey, fromHex(payload)));
  });
  // A relay counts a payload as it is written (09-relay §10.3).
  const [whole] = cut(new Uint8Array(PART_BYTES * 2));
  const written = b64url(sealBack(slot, read, whole)).length;
  assert.ok(written <= 8 * 1024, `${written} characters`);
});

test("the answer comes together of its parts", () => {
  const gathered = new Gathered();
  let whole = null;
  for (const { payload_hex: payload } of v.answered.parts) whole = gathered.take(openAsk(secret, slot, fromHex(payload)).part);
  assert.equal(new TextDecoder().decode(whole), v.answered.text);
});

test("parts in any order and twice; a part of another message begins that one; none past the most", () => {
  const message = crypto.getRandomValues(new Uint8Array(PART_BYTES * 2 + 5));
  const of = (m) => cut(m).map((bytes) => ({ index: bytes[1], count: bytes[2], bytes: bytes.slice(7) }));
  const [a, b, c] = of(message);
  const gathered = new Gathered();
  assert.equal(gathered.take(c), null);
  assert.equal(gathered.take(a), null);
  assert.equal(gathered.take(a), null);
  assert.deepEqual(gathered.take(b), message);
  // Whoever saw the code sends a part of its own between: the wallet's answer, which goes again, is still taken.
  const [x] = of(crypto.getRandomValues(new Uint8Array(PART_BYTES * 2 + 5)));
  const again = new Gathered();
  again.take(a);
  again.take(x);
  assert.equal(again.take(b), null);
  assert.notDeepEqual(again.take(c), message);
  assert.equal(again.take(a), null);
  assert.equal(again.take(b), null);
  assert.deepEqual(again.take(c), message);
  // What is no part of a message is nothing.
  for (const bad of [{ ...a, count: 0 }, { ...a, index: 3 }, { ...a, count: PARTS_MOST + 1 }, { ...a, bytes: a.bytes.slice(1) }, { ...c, bytes: new Uint8Array(0) }]) {
    assert.equal(new Gathered().take(bad), null);
  }
  assert.equal(cut(new Uint8Array(PART_BYTES * PARTS_MOST + 1)), null);
  assert.equal(cut(new Uint8Array(0)), null);
  assert.equal(cut(new Uint8Array(PART_BYTES * PARTS_MOST)).length, PARTS_MOST);
  assert.ok(cut(new Uint8Array(PART_BYTES)).every((p) => b64url(p).length < 11_000));
});
