// Pairing a server by QR code on the Salarium chain (Saltix 24-app-studio §3a, version 3) as the reference makes it,
// byte for byte: the command from the app's page, the server key's word over the message the chain's client gives,
// the offers with their links and codes, an offer for what is no name of the network, how the name is judged from the
// chain's record, and every refusal of vectors/server-pairing-v3.json; an offer's text and the cards of an app's chat
// that carry one (22-grain-chats §4, `Pair`), taken and refused as the reference says; and where a server finds its
// key, refusing to start without one and warning of a developer key made elsewhere.
import test from "node:test";
import assert from "node:assert/strict";
import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ed25519 } from "@noble/curves/ed25519";
import {
  AppKey, AppKeyError, Card, ChatSetupError, DEVELOPER_KEY_WARNING, EXIT_CONFIG, MAX_PAIR_NAME, PAIR_LINK_PREFIX, PAIR_OFFER_LIFE_MS, PAIR_OFFER_VERSION,
  PAIR_SKEW_MS, PairingError, SLUG_VERDICTS, accountId, appKeyFromEnvironment, chatMessageBoundsProblem, decodeChatFrame, decodeOffer, encodeAddress,
  encodeChatFrame, encodeOffer, fromHex, judgeSlug, keyFingerprint, keyPairedHere, makeOffer, offerAddress, offerCode, offerCodeText, offerLink, offerProblem,
  offerServerKey, offerText, offerWordHolds, offeredKey, pairCommand, pairOffersSlug, pairTarget, pairTextOf, parseOfferLink, parseOfferText, parsePairCommand,
  proposedManifest, setupCannotWork, signChatMessage, slugOk, targetIsFor, targetNetwork, targetOwner, teamOnly, toHex, verdictPairs, versionMessage,
} from "../dist/index.js";
import { scratch } from "../../../scripts/scratch.mjs";
import { goldenVectors } from "../../../scripts/vectors.mjs";

const v = goldenVectors("server-pairing-v3.json");
const chain = { network: v.chain.network, genesis: v.chain.genesis_hex };
const now = Number(v.now_ms);
const secret = fromHex(v.keys.server.secret_hex, 32);
const owner = v.keys.owner.account_hex;
const target = { slug: v.command.slug, owner: v.command.owner_address, genesis: v.command.genesis_hex };
// The server key's word as the computer makes it: its own signature of the message the chain's client gives.
const word = { key: v.keys.server.public_hex, proof: toHex(ed25519.sign(fromHex(v.word.message_hex, 32), secret)) };
const problemOf = (fn) => {
  try {
    fn();
  } catch (e) {
    assert.ok(e instanceof PairingError, String(e));
    return e.problem;
  }
  return null;
};

test("the constants are the reference's", () => {
  assert.equal(v.version, 3);
  assert.equal(v.offer_version, PAIR_OFFER_VERSION);
  assert.equal(Number(v.offer_life_ms), PAIR_OFFER_LIFE_MS);
  assert.equal(Number(v.skew_ms), PAIR_SKEW_MS);
  assert.equal(v.max_name, MAX_PAIR_NAME);
  assert.equal(v.chain.hrp, "dsalt");
  assert.deepEqual([...SLUG_VERDICTS], ["no_app", "own", "paired_already", "another_account"]);
  assert.equal(toHex(ed25519.getPublicKey(secret)), v.keys.server.public_hex);
  assert.equal(toHex(accountId(ed25519.getPublicKey(fromHex(v.keys.owner.secret_hex, 32)))), owner);
  assert.equal(encodeAddress("devnet", fromHex(owner, 20)), v.keys.owner.address);
  assert.equal(keyFingerprint(v.keys.server.public_hex), v.keys.server.fingerprint);
});

test("the command from the app's page: its text, its parse in any order, and the target it names", () => {
  assert.equal(pairCommand(target), v.command.text);
  assert.deepEqual(parsePairCommand(v.command.text), target);
  assert.deepEqual(parsePairCommand(`  ${v.command.text}\n`), target, "white space around");
  assert.deepEqual(parsePairCommand(`grain pair --genesis ${target.genesis} --owner ${target.owner} --app ${target.slug}`), target, "any order");
  assert.deepEqual(parsePairCommand(v.command.text.replace(target.owner, target.owner.toUpperCase())), target, "an address in upper case, canonical again");
  assert.deepEqual(pairTarget(chain.network, chain.genesis, target.slug, target.owner), target);
  assert.equal(targetOwner(target), v.command.owner_hex);
  assert.equal(targetNetwork(target), "devnet");
  assert.ok(targetIsFor(target, "devnet", chain.genesis) && targetIsFor(target, "devnet", target.genesis));
  assert.ok(!targetIsFor(target, "testnet", chain.genesis));
  assert.ok(!targetIsFor(target, "devnet", "5b" + chain.genesis.slice(2)));
  // A target is of one network: an address of another network, a name that cannot be written.
  const testnet = encodeAddress("testnet", fromHex(owner, 20));
  assert.equal(problemOf(() => pairTarget("devnet", chain.genesis, "access", testnet)), "other_network");
  for (const unwritten of ["", "a".repeat(33), "ab\0cd", "я".repeat(17)]) {
    assert.equal(problemOf(() => pairTarget("devnet", chain.genesis, unwritten, target.owner)), "slug", JSON.stringify(unwritten));
  }
  assert.equal(problemOf(() => pairTarget("devnet", chain.genesis, "access", "not an address")), "malformed");
  assert.equal(problemOf(() => pairTarget("devnet", chain.genesis, "access", "xsalt1" + target.owner.slice(6))), "unknown_network");
  // Whether what is written is a name of the network is the chain's to say: the form holds no copy of its rule.
  for (const written of ["Access", "access_", "9lives", "a".repeat(32), "я".repeat(16)]) {
    assert.equal(pairTarget("devnet", chain.genesis, written, target.owner).slug, written);
  }
  // An account that is no key's own is named by its address as any other: the address says nothing of the kind.
  const person = encodeAddress("devnet", fromHex("55".repeat(20), 20));
  assert.equal(targetOwner({ ...target, owner: person }), "55".repeat(20));
  assert.deepEqual(parsePairCommand(pairCommand({ ...target, owner: person })), { ...target, owner: person });
});

test("the server key's word is its signature of the message the chain's client gives, and an offer carries it as it is", () => {
  assert.equal(v.word.key_hex, v.keys.server.public_hex);
  assert.equal(v.word.app_key_hex, v.keys.app.public_hex);
  assert.equal(word.proof, v.word.proof_hex, "Ed25519 is deterministic: the computer's word is the reference's");
  // The name as the chain writes it: its characters from the left, the rest zero.
  assert.equal(v.word.name_hex, toHex(new TextEncoder().encode(v.command.slug)).padEnd(64, "0"));
  const offer = parseOfferLink(v.offers[0].link);
  assert.deepEqual(offerServerKey(offer), word);
  assert.ok(offerWordHolds(offer, v.word.message_hex));
  assert.ok(offerWordHolds(offer, `0x${v.word.message_hex}`), "as the chain's client writes it");
  assert.ok(!offerWordHolds({ ...offer, key: v.keys.other_server.public_hex }, v.word.message_hex), "another key");
  assert.ok(!offerWordHolds(offer, "00" + v.word.message_hex.slice(2)), "another message");
  assert.ok(!offerWordHolds(offer, v.word.message_hex.slice(2)), "no message");
});

test("the offers read from their links with the reference's Borsh, code, address and fingerprint, and are made again from the key's word", () => {
  assert.deepEqual(v.offers.map((o) => o.case), ["english", "russian", "unnamed"]);
  for (const f of v.offers) {
    const offer = parseOfferLink(f.link);
    assert.deepEqual(offer, {
      version: f.version, hrp: f.hrp, genesis: f.genesis_hex, key: f.key_hex, nonce: f.nonce_hex, slug: f.slug, owner: f.owner_hex, proof: f.proof_hex,
      name: f.name, createdAt: Number(f.created_at_ms), expiresAt: Number(f.expires_at_ms),
    }, f.case);
    assert.equal(toHex(encodeOffer(offer)), f.borsh_hex, f.case);
    assert.deepEqual(decodeOffer(fromHex(f.borsh_hex)), offer);
    // Read the same from a Node Buffer, which for bytes this few is a view into a pool shared with every other:
    // what a file or a hex string gives a program that reads an offer.
    const pooled = Buffer.from(f.borsh_hex, "hex");
    assert.notEqual(pooled.byteOffset + pooled.buffer.byteLength, pooled.byteLength, "a view into a larger buffer");
    assert.deepEqual(decodeOffer(pooled), offer, `${f.case}: from a Buffer`);
    assert.equal(offerLink(offer), f.link);
    assert.equal(parseOfferLink(`  ${f.link}\n`).nonce, offer.nonce, "white space around a link");
    assert.equal(offerCode(offer), f.code, f.case);
    assert.equal(offerCodeText(offer), f.code_text);
    assert.equal(offerAddress(offer), f.server_address);
    assert.equal(keyFingerprint(offer.key), f.fingerprint);
    assert.equal(offerProblem(offer, chain.network, chain.genesis, owner, now), null, f.case);
    assert.equal(offerProblem(offer, chain.network, chain.genesis, v.keys.stranger.account_hex, now), "other_owner", f.case);
    assert.ok(offerWordHolds(offer, v.word.message_hex), f.case);
    // The computer makes the same bytes from the key's word and the command's fields.
    const made = makeOffer({ network: chain.network, genesis: chain.genesis, word, target, nonce: f.nonce_hex, name: f.name, createdAt: Number(f.created_at_ms) });
    assert.equal(offerLink(made), f.link, f.case);
    assert.equal(made.expiresAt, made.createdAt + PAIR_OFFER_LIFE_MS);
  }
  assert.equal(fromHex(v.offers[0].borsh_hex).length, 192, "about 200 bytes (§3a)");
  // The code changes with everything in the offer, the word and the owner included.
  const [english] = v.offers;
  const offer = parseOfferLink(english.link);
  for (const change of [{ nonce: "a2".repeat(16) }, { name: "Other" }, { proof: "00" + offer.proof.slice(2) }, { owner: v.keys.stranger.account_hex }]) {
    assert.notEqual(offerCode({ ...offer, ...change }), english.code, JSON.stringify(change));
  }
  // makeOffer refuses a target of another network, an offer out of form, and a word that is no key and signature;
  // the word as the chain's client writes it, with 0x, is taken.
  const make = (over) => makeOffer({ network: chain.network, genesis: chain.genesis, word, target, nonce: "a1".repeat(16), name: "", createdAt: now, ...over });
  assert.equal(problemOf(() => make({ network: "testnet" })), "other_network");
  assert.equal(problemOf(() => make({ genesis: "5b" + chain.genesis.slice(2) })), "other_network");
  assert.equal(problemOf(() => make({ target: { ...target, owner: encodeAddress("testnet", fromHex(owner, 20)) } })), "other_network");
  assert.equal(problemOf(() => make({ name: "x".repeat(MAX_PAIR_NAME + 1) })), "name");
  assert.equal(problemOf(() => make({ name: "Keys\n" })), "name");
  assert.equal(make({ name: "я".repeat(MAX_PAIR_NAME) }).name.length, MAX_PAIR_NAME);
  assert.deepEqual(make({ word: { key: `0x${word.key}`, proof: `0x${word.proof}` } }), make({}));
  assert.throws(() => make({ word: { key: word.key, proof: word.proof.slice(2) } }), TypeError);
  assert.throws(() => make({ word: { key: word.key.slice(2), proof: word.proof } }), TypeError);
  assert.throws(() => make({ nonce: "a1" }), TypeError);
});

test("what is written and is no name of the network reads as an offer, and the chain holds no app under it", () => {
  const f = v.unissued.offer;
  const offer = parseOfferLink(f.link);
  assert.equal(toHex(encodeOffer(offer)), f.borsh_hex);
  assert.equal(offer.slug, f.slug);
  assert.match(offer.slug, /[A-Z]/, "no name of the network's");
  assert.equal(offerProblem(offer, chain.network, chain.genesis, owner, now), null);
  assert.equal(judgeSlug(offer, null), v.unissued.verdict);
  assert.equal(v.unissued.verdict, "no_app");
});

test("the name is judged from the chain's record in the reference's order", () => {
  const offer = { key: v.keys.server.public_hex, owner };
  for (const verdict of SLUG_VERDICTS) assert.ok(v.slugs.some((s) => s.verdict === verdict), verdict);
  for (const s of v.slugs) {
    const record = s.record ? { owner: s.record.owner_hex, carries: s.record.carries, servers: s.record.servers_hex } : null;
    assert.equal(judgeSlug(offer, record), s.verdict, s.why);
    assert.equal(verdictPairs(s.verdict), s.pairs, s.why);
  }
  // The word names no owner: an offer rewritten for a stranger is refused by the chain's record of the name.
  const rewritten = { key: offer.key, owner: v.keys.stranger.account_hex };
  assert.equal(judgeSlug(rewritten, { owner, carries: true, servers: [] }), "another_account");
});

test("every refusal of the reference is refused for the same reason, and an offer of another version says who updates", () => {
  for (const what of ["link", "offer", "check", "word", "command"]) assert.ok(v.refused.some((r) => r.what === what), what);
  assert.equal(v.refused.length, 45);
  for (const r of v.refused) {
    const got = {
      link: () => problemOf(() => parseOfferLink(r.text)),
      offer: () => problemOf(() => decodeOffer(fromHex(r.borsh_hex))),
      check: () => offerProblem(decodeOffer(fromHex(r.offer_borsh_hex)), r.chain.network, r.chain.genesis_hex, r.account_hex, Number(r.now_ms)),
      // A word's refusal: an offer its wallet's first check took, whose word does not hold against the message the
      // chain's client gives for the reader's network and the app's key.
      word: () => {
        const offer = decodeOffer(fromHex(r.offer_borsh_hex));
        assert.equal(offerProblem(offer, r.chain.network, r.chain.genesis_hex, offer.owner, now), null, r.why);
        return offerWordHolds(offer, r.message_hex) ? null : "proof";
      },
      command: () => problemOf(() => parsePairCommand(r.text)),
    }[r.what]();
    assert.equal(got, r.error, `${r.what}: ${r.why}`);
  }
  // Versions 1 and 2 (a registry's) are read for their version only: update the SDK; above 3: update Saltix.
  for (const version of [1, 2]) {
    const older = v.refused.find((r) => r.what === "offer" && r.error === "version" && fromHex(r.borsh_hex)[0] === version);
    assert.throws(() => decodeOffer(fromHex(older.borsh_hex)), (e) => e instanceof PairingError && e.problem === "version" && e.version === version && /older SDK.*grain pair/.test(e.message));
  }
  const newer = v.refused.find((r) => r.what === "offer" && /newer SDK/.test(r.why));
  assert.throws(() => decodeOffer(fromHex(newer.borsh_hex)), (e) => e instanceof PairingError && e.problem === "version" && e.version === 4 && /update Saltix/.test(e.message));
  assert.match(versionMessage(2), /older SDK/);
  assert.match(versionMessage(4), /update Saltix/);
  // The checks come in the order §3a names: the network before the clock, the clock before the owner.
  const offer = parseOfferLink(v.offers[0].link);
  const ahead = { ...offer, createdAt: now + PAIR_SKEW_MS + 1, expiresAt: now + PAIR_SKEW_MS + 1 + PAIR_OFFER_LIFE_MS };
  assert.equal(offerProblem(ahead, "testnet", chain.genesis, v.keys.stranger.account_hex, now), "other_network");
  assert.equal(offerProblem(ahead, chain.network, chain.genesis, v.keys.stranger.account_hex, now), "ahead");
  // Just within the skew: taken; the word covers no time, so the offer's times may be rewritten without touching it.
  assert.equal(offerProblem({ ...offer, createdAt: now + PAIR_SKEW_MS, expiresAt: now + PAIR_SKEW_MS + PAIR_OFFER_LIFE_MS }, chain.network, chain.genesis, owner, now), null);
  assert.equal(offerProblem(offer, chain.network, chain.genesis, owner, offer.expiresAt - 1), null);
  assert.equal(offerProblem(offer, chain.network, chain.genesis, owner, offer.expiresAt), "expired");
});

/** A message of the chat of `chat` whose `pair` action carries `text`, as the reference's `card` makes one. */
const pairCard = (chat, text) => ({
  slug: chat, id: "09".repeat(16), at: now, answers: null, replaces: null,
  blocks: [{ text: { text: "A computer asks to be connected. The owner confirms it here." } }],
  actions: [{ label: "Review the computer", kind: { pair: { offer: text } } }],
});

test("an offer's text is what its link carries after its prefix, read with nothing around it", () => {
  for (const o of v.offers) {
    const offer = parseOfferLink(o.link);
    assert.equal(offerText(offer), o.text, o.case);
    assert.equal(o.link, PAIR_LINK_PREFIX + o.text, o.case);
    assert.deepEqual(parseOfferText(o.text), offer, o.case);
    assert.equal(pairTextOf(o.link), o.text, "a card takes the link");
    assert.equal(pairTextOf(`  ${o.link}\n`), o.text, "with white space around it");
    assert.equal(pairTextOf(o.text), o.text, "or the text itself");
    // A link allows white space around it; a text allows nothing.
    for (const around of [` ${o.text}`, `${o.text} `, `${o.text}=`, PAIR_LINK_PREFIX + o.text]) {
      assert.equal(problemOf(() => parseOfferText(around)), "malformed", o.case);
    }
  }
  assert.equal(problemOf(() => parseOfferText("")), "malformed");
});

test("a card of the app's chat carries an offer's text: every card of the reference is taken or refused as it says", () => {
  assert.deepEqual([...new Set(v.cards.map((c) => c.error))].sort((a, b) => String(a).localeCompare(String(b))), ["bounds", null, "slug"].sort((a, b) => String(a).localeCompare(String(b))));
  let replayed = 0;
  for (const c of v.cards) {
    const message = pairCard(c.chat, c.text);
    const problem = chatMessageBoundsProblem(message, undefined, pairOffersSlug);
    // The SDK writes under a name of the network alone (`slugOk`); a reader holds a chat's name to its form only,
    // and what is written as a name and is none — the reference's `Access` — it takes where the SDK sends nothing.
    if (!slugOk(c.chat)) {
      assert.equal(problem, "slug", c.why);
      assert.ok(c.error === "slug" || /no name of the network/.test(c.why), c.why);
      continue;
    }
    assert.equal(problem, c.error === null ? null : c.error === "slug" ? "slug" : "bounds:action", c.why);
    replayed++;
    assert.equal(offeredKey(message), c.text, c.why);
    assert.equal(proposedManifest(message), null, c.why);
    assert.ok(teamOnly(message), "only the team's wallets show it");
    // A registry's chat has no such card, whatever it carries.
    assert.equal(chatMessageBoundsProblem(message), "bounds:action", c.why);
    if (c.error !== null) {
      assert.throws(() => signChatMessage(message, secret, chain.genesis, null, undefined, pairOffersSlug), /chat message/, c.why);
      continue;
    }
    assert.equal(parseOfferText(c.text).slug, c.chat, c.why);
    // Signed, sealed in a frame and read back, it is the same message: the action's tag is the fifth.
    const signed = signChatMessage(message, secret, chain.genesis, null, undefined, pairOffersSlug);
    assert.deepEqual(decodeChatFrame(encodeChatFrame({ message: signed })).message.message, message, c.why);
  }
  assert.ok(replayed >= 12, `${replayed} cards replayed`);
  const taken = v.cards.find((c) => c.error === null && slugOk(c.chat));
  // One thing a card asks its owner to sign: no second key, and no version beside a key.
  const again = pairCard(taken.chat, taken.text);
  again.actions.push(again.actions[0]);
  assert.equal(chatMessageBoundsProblem(again, undefined, pairOffersSlug), "bounds:action");
  const both = pairCard(taken.chat, taken.text);
  both.actions.push({ label: "Approve", kind: { publish: { manifest: "x" } } });
  assert.equal(chatMessageBoundsProblem(both, () => taken.chat, pairOffersSlug), "bounds:action");
  // Any other action stands beside it.
  const answered = pairCard(taken.chat, taken.text);
  answered.actions.push({ label: "Thanks", kind: { reply: { text: "Thanks" } } });
  assert.equal(chatMessageBoundsProblem(answered, undefined, pairOffersSlug), null);
  // The builder takes the offer's link or its text, and writes the text.
  for (const given of [PAIR_LINK_PREFIX + taken.text, taken.text]) {
    const built = new Card().text("A computer asks to be connected.").pair("Review the computer", given);
    assert.deepEqual(built.actions(() => undefined), [{ label: "Review the computer", kind: { pair: { offer: taken.text } } }]);
    assert.deepEqual(built.shape().actions, [{ label: "Review the computer", kind: { pair: { offer: taken.text } } }]);
  }
});

test("a server finds its key, or refuses to start and says to run grain pair; a key not paired here is taken with a warning", () => {
  const dir = scratch("grain-key-");
  const unpaired = (e) => e instanceof ChatSetupError && e.code === "chat_unpaired" && e.exitCode === EXIT_CONFIG && setupCannotWork(e);
  // None at all: unpaired, exit 78, and the message says what to do, with the command's fields.
  assert.throws(() => appKeyFromEnvironment({ dir, env: {} }), (e) => unpaired(e) && /Run grain pair here.*--app, --owner, --genesis/.test(e.message));
  // A key grain pair made, not paired yet.
  mkdirSync(join(dir, ".grain"));
  writeFileSync(join(dir, ".grain", "pair.key"), "61".repeat(32) + "\n", { mode: 0o600 });
  assert.throws(() => appKeyFromEnvironment({ dir, env: {} }), (e) => unpaired(e) && /not paired with an app yet/.test(e.message));
  // app.key alone, owner-only: a key made elsewhere (a developer key made in Saltix): taken, with the warning.
  const key = AppKey.of("devnet", "5a".repeat(32), "access", secret);
  writeFileSync(join(dir, "app.key"), key.reveal() + "\n", { mode: 0o600 });
  const warned = [];
  const warn = (message) => warned.push(message);
  assert.equal(appKeyFromEnvironment({ dir, env: {}, warn }).publicKey, key.publicKey);
  assert.deepEqual(warned, [DEVELOPER_KEY_WARNING]);
  assert.match(DEVELOPER_KEY_WARNING, /developer key made in Saltix.*grain pair --new/);
  assert.ok(!DEVELOPER_KEY_WARNING.includes("salarium-app:1"), "the warning never shows a key's form");
  assert.ok(!keyPairedHere(dir, key));
  // Beside app.json naming it: paired here, no warning.
  writeFileSync(join(dir, "app.json"), JSON.stringify({ slug: "access", network: "devnet", genesis: "5a".repeat(8), key: key.publicKey, fingerprint: keyFingerprint(key.publicKey), paired_at: "" }));
  warned.length = 0;
  assert.equal(appKeyFromEnvironment({ dir, env: {}, warn }).slug, "access");
  assert.deepEqual(warned, []);
  assert.ok(keyPairedHere(dir, key));
  assert.ok(!keyPairedHere(dir, AppKey.of("devnet", "5a".repeat(32), "access", fromHex("62".repeat(32), 32))), "another key");
  assert.ok(!keyPairedHere(dir, AppKey.of("devnet", "5a".repeat(32), "chess", secret)), "another app");
  chmodSync(join(dir, "app.key"), 0o644);
  if (process.platform !== "win32") {
    assert.throws(() => appKeyFromEnvironment({ dir, env: {} }), (e) => e instanceof ChatSetupError && e.code === "chat_key_exposed" && !e.message.includes(v.keys.server.secret_hex));
  }
  chmodSync(join(dir, "app.key"), 0o600);
  // The environment first: the key itself, then the file it names; each warned unless app.json names the key (a
  // systemd credential of the paired file).
  const other = AppKey.of("devnet", "5a".repeat(32), "chess", fromHex("62".repeat(32), 32));
  warned.length = 0;
  assert.equal(appKeyFromEnvironment({ dir, env: { SALTIX_APP_KEY: other.reveal() }, warn }).slug, "chess");
  assert.equal(warned.length, 1);
  writeFileSync(join(dir, "other.key"), other.reveal(), { mode: 0o600 });
  assert.equal(appKeyFromEnvironment({ dir, env: { SALTIX_APP_KEY_FILE: join(dir, "other.key") }, warn }).slug, "chess");
  assert.equal(warned.length, 2);
  warned.length = 0;
  assert.equal(appKeyFromEnvironment({ dir, env: { SALTIX_APP_KEY: key.reveal() }, warn }).slug, "access");
  assert.deepEqual(warned, [], "the paired key through the environment: no warning");
  assert.throws(() => appKeyFromEnvironment({ dir, env: { SALTIX_APP_KEY_FILE: join(dir, "missing.key") } }), unpaired);
  assert.throws(() => appKeyFromEnvironment({ dir, env: { SALTIX_APP_KEY: "saltix-app:2:x" } }), AppKeyError);
});
