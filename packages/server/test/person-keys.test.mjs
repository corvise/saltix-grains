// Whose key seals a person's frames on the Salarium chain (Saltix 09-relay §13.3; salarium/specs/04-kind6-relays.md):
// a person's record held to who the chain says signs for the account — every refusal for its reason —, an account's on a
// signing device by its enrollment, a key's account's by its own key, all on the node's own bytes (relay-v1.json), and
// the relay's client taking keys by them.
import test from "node:test";
import assert from "node:assert/strict";
import {
  accountId, decodeManagedRecord, encodeAddress, encodeManagedRecord, enrolls, enrollmentDigest, enrollmentProblem, fromBase64Url, fromHex,
  managedSignerOf, messagingKeyFor, readEnrollment, Reader, rootDigest, signManagedBinding, signManagedRecord, signerSpeaks, signersOf,
  toBase64Url, toHex,
} from "../dist/index.js";
import { goldenVectors } from "../../../scripts/vectors.mjs";

const relay = goldenVectors("relay-v1.json").vectors;
const accounts = goldenVectors("accounts-v1.json");
const vector = (name) => relay.find((v) => v.name === name);
const account = fromHex(accounts.account.account_hex, 20);
const address = encodeAddress("testnet", account);
const record = vector("managed record of the phone");
const now = record.issued_at;
const typedVector = vector("the kind 6 account and its network");
const typed = { chainId: Number(typedVector.chain_id), genesis: fromHex(typedVector.genesis_hash_hex, 32) };

const shown = (key) => ("p256" in key ? { P256: `0x${key.p256}` } : { Ed25519: `0x${key.ed25519}` });
const phoneKey = decodeManagedRecord(fromBase64Url(record.record_b64)).signer.device;
const view = (over = {}) => ({ log_seq: 9, root: "silent", root_digest: null, devices: [{ key: shown(phoneKey), kind: 0 }], ...over });
/** A chain that shows `views` of `whose` account one after another, the last for good; the headers asked from, kept. */
const peopleOf = (whose, ...views) => {
  const asked = [];
  let at = 0;
  return {
    typed, asked,
    signers: async (_address, from) => {
      asked.push(from ?? null);
      const shownNow = views[Math.min(at++, views.length - 1)];
      return shownNow === null ? null : { signers: signersOf(whose, shownNow), height: 100 + at };
    },
  };
};
const people = (...views) => peopleOf(account, ...views);
const taken = (who, given = { managed: record.record_b64 }, at = now, to = address) => messagingKeyFor(to, given, who, at, "testnet");

test("a person's key is taken while the chain names its signer, and refused for its reason", async () => {
  const b = vector("managed binding by the phone");
  assert.equal(toHex((await taken(people(view()))).key), b.messaging_key_hex);
  assert.deepEqual(await taken(people(view({ devices: [] }))), { refused: "revoked" });
  // A device of a kind that signs nothing at relays — a way back's signer, a guardian — is left out.
  assert.deepEqual(await taken(people(view({ devices: [{ key: shown(phoneKey), kind: 4 }] }))), { refused: "revoked" });
  assert.deepEqual(await taken(people(null)), { refused: "unread" });
  assert.deepEqual(await taken(people(view({ root: "someone" }))), { refused: "unread" }, "half a reading is none");
  assert.deepEqual(await taken(people(view()), undefined, now - 11 * 60_000), { refused: "future" });
  const other = encodeAddress("testnet", accountId(fromHex("07".repeat(32), 32)));
  const asked = people(view());
  assert.deepEqual(await taken(asked, undefined, now, other), { refused: "other_account" });
  const flipped = fromBase64Url(record.record_b64).slice();
  flipped[25] ^= 1;
  assert.deepEqual(await taken(asked, { managed: toBase64Url(flipped) }), { refused: "invalid" });
  assert.deepEqual(asked.asked, [], "the chain is read only for a record whose signatures hold");
  assert.deepEqual(await taken(asked, {}), { refused: "missing" });
});

test("a binding its named signer did not sign is refused, though a device of the account's signed the record around it", async () => {
  const phone = { p256: fromHex(accounts.account.phone_secret_hex, 32) };
  const browser = { ed25519: fromHex(accounts.account.browser_secret_hex, 32) };
  const honest = signManagedBinding(phone, account, fromHex("31".repeat(32), 32), 1, now, 5);
  const forged = { ...honest, messagingKey: fromHex("32".repeat(32), 32) };
  const around = (binding) => ({
    managed: toBase64Url(encodeManagedRecord(signManagedRecord(browser, binding, fromHex("41".repeat(32), 32), now, fromHex("51".repeat(16), 16)))),
  });
  const both = people(view({ devices: [phone, browser].map((key, kind) => ({ key: shown(managedSignerOf(key).device), kind })) }));
  assert.equal(toHex((await taken(both, around(honest))).key), "31".repeat(32));
  assert.deepEqual(await taken(both, around(forged)), { refused: "invalid" });
});

test("a record made at a later key event than the header read holds is judged once more under the next", async () => {
  const behind = view({ log_seq: 0 });
  const caught = people(behind, view());
  assert.ok("key" in (await taken(caught)));
  assert.deepEqual(caught.asked, [null, 102], "the next header asked for by the height after the one read");
  const still = people(behind);
  assert.deepEqual(await taken(still), { refused: "log_behind" });
  assert.equal(still.asked.length, 2, "once more, and no further");
  const gone = people(view({ devices: [] }), view());
  assert.deepEqual(await taken(gone), { refused: "revoked" });
  assert.equal(gone.asked.length, 1, "only what a header one block behind may explain is asked again");
});

test("a root speaks as the chain names it: the first that makes the address, the current one, or none", async () => {
  const secret = fromHex("21".repeat(32), 32);
  const root = { root: secret };
  const signer = managedSignerOf(root);
  const digest = rootDigest(signer.root);
  const own = accountId(digest, 5);
  const signed = (seq) => {
    const binding = signManagedBinding(root, own, fromHex("31".repeat(32), 32), 1, now, seq);
    return { managed: toBase64Url(encodeManagedRecord(signManagedRecord(root, binding, fromHex("41".repeat(32), 32), now, fromHex("51".repeat(16), 16)))) };
  };
  const to = encodeAddress("testnet", own);
  const says = (v) => ({ typed, signers: async () => ({ signers: signersOf(own, { log_seq: 1, root_digest: null, devices: [], ...v }), height: 5 }) });
  assert.ok("key" in (await taken(says({ root: "first" }), signed(0), now, to)));
  assert.ok("key" in (await taken(says({ root: "current", root_digest: `0x${toHex(digest)}` }), signed(1), now, to)));
  assert.deepEqual(await taken(says({ root: "current", root_digest: `0x${"00".repeat(32)}` }), signed(1), now, to), { refused: "revoked" });
  assert.deepEqual(await taken(says({ root: "silent" }), signed(1), now, to), { refused: "revoked" });
  assert.equal(signerSpeaks(signer, signersOf(account, { log_seq: 0, root: "first", root_digest: null, devices: [] })), false, "another address's first root");
});

/** Who speaks for an Ethereum key's account by the client's own code (client-views-v1.json): with its protection on, and off. */
const { keyed } = goldenVectors("client-views-v1.json");
const keyedSigners = (name) => keyed.find((v) => v.name === name).signers.version_12;
const guarded = keyedSigners("protected"), open = keyedSigners("its protection off");

test("an account on a signing device is read by its enrollment, and refused where the node refuses it", async () => {
  const phone = vector("the phone's enrollment by the signing device");
  const e = readEnrollment(new Reader(fromHex(phone.encoded_hex)));
  assert.equal(toHex(enrollmentDigest(typed, e)), phone.digest_hex.replace(/^0x/, ""));
  assert.equal(enrollmentProblem(e, typed, phone.issued_at), null);
  const held = relay.find((v) => v.kind === "ethereum_record" || v.kind === "ethereum_revoked");
  const bytes = held.record_b64 ? fromBase64Url(held.record_b64) : fromHex(held.record_hex);
  const within = readEnrollment(new Reader(bytes));
  const to = encodeAddress("testnet", within.account);
  const at = Number(within.issuedAt) + 1_000;
  const ofIt = (...views) => peopleOf(within.account, ...views);
  const found = await messagingKeyFor(to, { ethereum: toBase64Url(bytes) }, ofIt(open), at, "testnet");
  assert.equal(toHex(found.key), toHex(within.messagingKey));
  const unasked = ofIt(open);
  assert.deepEqual(await messagingKeyFor(address, { ethereum: toBase64Url(bytes) }, unasked, at, "testnet"), { refused: "other_account" });
  assert.deepEqual(await messagingKeyFor(to, { ethereum: toBase64Url(bytes) }, { ...unasked, typed: { ...typed, chainId: typed.chainId + 1 } }, at, "testnet"),
    { refused: "invalid" }, "another network's");
  const last = bytes.slice();
  last[last.length - 1] ^= 1;
  assert.deepEqual(await messagingKeyFor(to, { ethereum: toBase64Url(last) }, unasked, at, "testnet"), { refused: "invalid" }, "the device's signature");
  assert.deepEqual(unasked.asked, [], "the chain is read only for a record whose signatures hold");
  for (const v of relay.filter((x) => x.kind === "ethereum_refused")) {
    const encoded = fromHex(v.encoded_hex);
    const r = new Reader(encoded);
    const refused = readEnrollment(r);
    if (r.position === encoded.length) assert.notEqual(enrollmentProblem(refused, typed, phone.issued_at), null, v.name);
    else {
      // A whole record, refused for what its device signed and not for its enrollment.
      assert.deepEqual(await messagingKeyFor(encodeAddress("testnet", refused.account), { ethereum: toBase64Url(encoded) }, people(null), at, "testnet"),
        { refused: "invalid" }, v.name);
    }
  }
});

test("a signing device's enrollment is the account's word only while the account is not protected", async () => {
  const held = relay.find((v) => v.kind === "ethereum_record" || v.kind === "ethereum_revoked");
  const bytes = held.record_b64 ? fromBase64Url(held.record_b64) : fromHex(held.record_hex);
  const within = readEnrollment(new Reader(bytes));
  const to = encodeAddress("testnet", within.account);
  const written = (who) => messagingKeyFor(to, { ethereum: toBase64Url(bytes) }, who, Number(within.issuedAt) + 1_000, "testnet");
  assert.equal(enrolls(signersOf(within.account, guarded)), false);
  assert.equal(enrolls(signersOf(within.account, open)), true);
  const still = peopleOf(within.account, guarded);
  assert.deepEqual(await written(still), { refused: "protected" }, "whoever holds the signing device could have made it");
  assert.deepEqual(still.asked, [null, 102], "asked of the next header once more, and no further");
  assert.ok("key" in (await written(peopleOf(within.account, guarded, open))), "a protection that went off a block ago");
  assert.deepEqual(await written(peopleOf(within.account, null)), { refused: "unread" }, "a chain that was not read vouches for nothing");
  assert.deepEqual(await written(peopleOf(within.account, guarded, null)), { refused: "unread" });
  assert.deepEqual(await written(people(open)), { refused: "other_account" }, "a reading of another account's");
});

test("a key's account is read by its own key, as before", async () => {
  const plain = relay.find((v) => v.kind === "address_record" || /address record/.test(v.name));
  const bytes = plain.record_b64 ?? toBase64Url(fromHex(plain.encoded_hex));
  const key = fromHex(plain.account_key_hex ?? vector("key binding")?.account_key_hex ?? relay.find((v) => v.account_key_hex).account_key_hex, 32);
  const to = encodeAddress("testnet", accountId(key));
  const found = await messagingKeyFor(to, { record: bytes }, people(null), plain.issued_at, "testnet");
  assert.ok("key" in found, JSON.stringify(found));
  assert.deepEqual(await messagingKeyFor(address, { record: bytes }, people(null), plain.issued_at, "testnet"), { refused: "invalid" });
});
