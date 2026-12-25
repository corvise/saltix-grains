// What an account is called (09-relay §1.5): the network's own bytes and its rule of names (vectors/relay-v1.json), and
// the client that says it at every registration, before it lapses and past a later one.
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { ed25519 } from "@noble/curves/ed25519";
import {
  ACCOUNT_PROFILE_RENEW_MS, Reader, RelayClient, accountNameOf, accountNameOk, accountProfileIssuedAt, derive, fromBase64Url, fromHex, sameAccountName, shownByOk, shownWritten,
  signAccountProfile, toHex,
} from "../dist/index.js";
import { createDevRelay } from "../../../scripts/dev-relay.mjs";
import { goldenVectors } from "../../../scripts/vectors.mjs";

const vectors = goldenVectors("relay-v1.json").vectors;
const secret = new Uint8Array(32).fill(0x71);

async function until(done, what) {
  for (let i = 0; i < 200 && !done(); i++) await new Promise((r) => setTimeout(r, 25));
  assert.ok(done(), `${what}, in time`);
}

/** A profile as any reader reads it: its names and its time, its signature held to the key it names. */
function read(text) {
  const bytes = fromBase64Url(text);
  const r = new Reader(bytes);
  assert.equal(r.u8(), 1, "version 1");
  r.fixed(20);
  const first = r.string();
  const last = r.string();
  const at = Number(r.u64());
  assert.equal(r.u8(), 0, "signed by the account's own key");
  const key = r.fixed(32);
  assert.equal(r.u8(), 0, "with no device");
  const signature = r.fixed(64);
  r.end();
  assert.ok(ed25519.verify(signature, derive("Salarium profile v1", bytes.subarray(0, -64)), key), "its signature");
  return { first, last, at };
}

test("a key's account signs its name as the network does, and says when any profile was signed", () => {
  const v = vectors.find((v) => v.kind === "profile" && v.signer.key === "account");
  const signed = signAccountProfile(fromHex(v.signer.private_key_hex, 32), { firstName: v.first_name, lastName: v.last_name }, v.issued_at);
  assert.equal(toHex(signed), v.encoded_hex);
  for (const p of vectors.filter((v) => v.kind === "profile" || v.kind === "profile_v3")) {
    assert.equal(accountProfileIssuedAt(fromHex(p.encoded_hex)), p.issued_at, p.name);
  }
  assert.equal(accountProfileIssuedAt(new Uint8Array(5)), null);
});

test("a key's account says the name or the address it is shown by as the network does", () => {
  const cases = vectors.filter((v) => v.kind === "profile_v3" && v.signer.key === "account");
  assert.deepEqual(cases.map((v) => v.shown.written), ["@anna", "@anna.acme"]);
  for (const v of cases) {
    const shown = { name: v.shown.name, ...(v.shown.label === null ? {} : { label: v.shown.label }) };
    assert.equal(shownWritten(shown), v.shown.written);
    const signed = signAccountProfile(fromHex(v.signer.private_key_hex, 32), { firstName: v.first_name, lastName: v.last_name, shown }, v.issued_at);
    assert.equal(toHex(signed), v.encoded_hex, v.name);
  }
  // Only what an account is shown by may stand in a first name's place, and a last name alone is none.
  assert.throws(() => signAccountProfile(secret, { firstName: "" }, 1), /firstName/);
  assert.throws(() => signAccountProfile(secret, { firstName: "", lastName: "Baker", shown: { name: "anna" } }, 1), /firstName/);
});

test("what an account may ask to be shown by is what a relay takes", () => {
  // The chain's thirty-two bytes as text: its characters, then zeros alone; null where they are no such text.
  const text = (hex) => {
    if (hex === null) return undefined;
    const bytes = Buffer.from(hex, "hex");
    const end = bytes.indexOf(0) < 0 ? bytes.length : bytes.indexOf(0);
    return bytes.subarray(end).every((b) => b === 0) ? bytes.subarray(0, end).toString("latin1") : null;
  };
  const forms = vectors.filter((v) => v.kind === "profile_shown_form");
  assert.ok(forms.length >= 14);
  let asked = 0;
  for (const v of forms) {
    const [name, label] = [text(v.name_hex), text(v.label_hex)];
    // Bytes that are the characters of no text are written by nobody here.
    if (name === null || label === null) continue;
    const shown = { name, ...(label === undefined ? {} : { label }) };
    assert.equal(shownByOk(shown), v.well_formed, v.name);
    const sign = () => signAccountProfile(secret, { firstName: "Max", shown }, 1);
    if (v.well_formed) sign();
    else assert.throws(sign, /shown/, v.name);
    asked += 1;
  }
  assert.ok(asked >= 12, "every form that is a text is asked");
  assert.equal(sameAccountName({ firstName: "Max" }, { firstName: "Max", lastName: "" }), true);
  assert.equal(sameAccountName({ firstName: "Max", shown: { name: "anna" } }, { firstName: "Max", shown: { name: "anna", label: "max" } }), false);
});

test("a name is taken or refused as the network takes it", () => {
  const names = vectors.filter((v) => v.kind === "profile_name");
  assert.ok(names.length >= 20);
  for (const v of names) {
    assert.equal(accountNameOk(v.text), v.first_name, `${v.name}, first`);
    assert.equal(accountNameOk(v.text, false), v.last_name, `${v.name}, last`);
    const sign = (name) => () => signAccountProfile(secret, name, 1);
    if (v.first_name) sign({ firstName: v.text })();
    else assert.throws(sign({ firstName: v.text }), /firstName/, v.name);
    if (v.last_name) sign({ firstName: "Max", lastName: v.text })();
    else assert.throws(sign({ firstName: "Max", lastName: v.text }), /lastName/, v.name);
  }
  assert.equal(accountNameOk("a\ud800"), false, "a lone surrogate is no character");
  assert.equal(accountNameOk(5), false);
});

test("the nearest name to any text is one the network takes, and a name it takes is its own nearest", () => {
  const cp = String.fromCodePoint;
  for (const v of vectors.filter((v) => v.kind === "profile_name")) {
    const near = accountNameOf(v.text);
    if (v.first_name) assert.equal(near, v.text, v.name);
    else if (v.text === "") assert.equal(near, null);
    else assert.ok(accountNameOk(near), v.name);
  }
  const [JOINER, OVERRIDE, DIAERESIS] = [0x200d, 0x202e, 0x308].map((c) => cp(c));
  for (const [text, near] of [
    [` @@ Max ${OVERRIDE}`, "Max"], ["Max\n\tBaker", "Max  Baker"], [`e${JOINER}${DIAERESIS}`, cp(0xeb)], [`a${cp(0xe000)}b`, "ab"],
    [`${cp(0x1f469)}${JOINER}${cp(0x1f373)}`, cp(0x1f469, 0x1f373)], [JOINER, null], ["@ ", null], [`${"a".repeat(63)} b`, "a".repeat(63)], [`a${"\ud800"}`, "a"],
  ]) {
    assert.equal(accountNameOf(text), near, JSON.stringify(text));
    assert.ok(near === null || accountNameOk(near), JSON.stringify(text));
  }
});

/** A client of a development relay, with what it logged and every profile the relay was sent. */
async function connected(t) {
  const relay = await createDevRelay();
  const logged = [];
  const client = await RelayClient.connect({ endpoints: [relay.endpoint()], secret, network: "devnet", log: (_level, event, meta) => logged.push({ event, ...meta }) });
  t.after(async () => {
    client.close();
    await relay.close();
  });
  const puts = () => relay.sent.filter((f) => f.type === "profile_put").map((f) => read(f.profile));
  return { relay, client, puts, logged, count: (event) => logged.filter((l) => l.event === event).length };
}

test("a program's name goes to its relay once said, again at each registration, and as it changes", { timeout: 30_000 }, async (t) => {
  const { relay, client, puts, logged, count } = await connected(t);
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(puts().length, 0, "nothing is said of a program that named itself nothing");
  client.present({ firstName: "Макс" });
  await until(() => count("relay_profile_stored") === 1, "the first stored");
  client.present({ firstName: "Макс", lastName: "" });
  relay.kick(client.address);
  await until(() => count("relay_profile_stored") === 2, "said again as it registers");
  const [first, again] = puts();
  assert.deepEqual([first.first, first.last], ["Макс", ""]);
  assert.deepEqual(again, first, "the same one: a relay that keeps it counts it for nothing");
  client.present({ firstName: "Max", lastName: "Baker" });
  await until(() => puts().length === 3, "the change said");
  const third = puts()[2];
  assert.deepEqual([third.first, third.last], ["Max", "Baker"]);
  assert.ok(third.at > first.at, "later than the one before");
  assert.throws(() => client.present({ firstName: "@max" }), /firstName/);
  assert.throws(() => client.present({ firstName: "Max", shown: { name: "Anna" } }), /shown/);
  relay.kick(client.address);
  await until(() => puts().length === 4, "said again");
  assert.equal(puts()[3].first, "Max", "a refused name changes nothing");
  assert.ok(!/Макс|Max|Baker/.test(JSON.stringify(logged)), "no name is logged");
  assert.equal(read(relay.profiles.get(client.address).profile).first, "Max", "the relay holds the last");
});

test("a later profile that a relay keeps is signed past once, and a name lives on with a connection that stays", { timeout: 30_000 }, async (t) => {
  mock.timers.enable({ apis: ["Date", "setInterval"], now: Date.now() });
  t.after(() => mock.timers.reset());
  const { relay, client, puts, count } = await connected(t);
  // Another run of the same program, by a clock ahead of this one, said another name.
  const later = Date.now() + 5 * 60_000;
  const other = await RelayClient.connect({ endpoints: [relay.endpoint()], secret, network: "devnet" });
  t.after(() => other.close());
  mock.timers.setTime(later);
  other.present({ firstName: "Old" });
  await until(() => puts().length === 1, "the other's");
  mock.timers.setTime(later - 5 * 60_000);
  client.present({ firstName: "Max" });
  await until(() => count("relay_profile_stored") === 1, "ours stored");
  assert.equal(count("relay_profile_refused"), 1);
  const ours = puts().at(-1);
  assert.deepEqual([ours.first, ours.at], ["Max", later + 1], "the first moment past the one kept");
  other.close();
  // The connection stays for a week: the profile is signed again long before it lapses, and not a moment sooner.
  const before = puts().length;
  mock.timers.setTime(ours.at + ACCOUNT_PROFILE_RENEW_MS - 60_000);
  mock.timers.tick(30_000);
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(puts().length, before, "not yet due");
  mock.timers.tick(30_000);
  await until(() => puts().length === before + 1, "signed again");
  assert.equal(puts().at(-1).at, ours.at + ACCOUNT_PROFILE_RENEW_MS);
});
