// The app's console as a command reaches it (Saltix 12-grains §10, *From the app's console, on the chain of names*):
// the paired key serves the app at a relay for as long as the command runs, takes the hello its owner's Saltix left
// it and proposes a version there, as a card — and the one rule of the way a version reaches its owner: the card
// where the owner's console got it, a code where it did not, neither where no code is large enough. The chain is
// played and the relay holds the rule of an app's server (`DevRelay.apps`); the whole is lived against real members
// by Saltix's rehearsal of the SDK. And another computer's pairing offer, delivered there by a paired computer's key
// (`grain pair --deliver`; 22-grain-chats §4, `Pair`).
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ed25519 } from "@noble/curves/ed25519";
import {
  AppKey, ROLES, accountId, encodeAddress, fromHex, keyFingerprint, makeOffer, offerCodeText, offerLink, offerText, pairTarget, toHex,
} from "@saltix/grain-server";
import { createDevRelay } from "../../../scripts/dev-relay.mjs";
import { scratch } from "../../../scripts/scratch.mjs";
import { OWNER, SERVER, chain, serverKey, wallet } from "../../server/test/chat-helpers.mjs";
import { CONSOLE_FILE, OFFERED_FILE, PROPOSED_FILE, SUPERSEDED, keepProposed, openConsole, proposeBy, proposeNext, readOffered, readProposed } from "../dist/console.js";
import { DevLog } from "../dist/devlog.js";
import { deliver, offerWays } from "../dist/pair.js";

const accountOf = (secret) => toHex(accountId(ed25519.getPublicKey(secret)));
const serverAddress = encodeAddress("devnet", accountId(ed25519.getPublicKey(SERVER)));
const key = () => AppKey.of("devnet", chain.genesis, "access", SERVER);
const noHolds = { load: () => undefined, save: () => {} };
/** The key that signs the played app's documents, and what the played client says a server key signs for the app
 *  under it: any thirty-two bytes, the word's rule being the client's own. */
const APP_KEY = toHex(ed25519.getPublicKey(fromHex("68".repeat(32), 32)));
const WORD = "ab".repeat(32);
/** A developer on the app's team: a member, and not the one who approves a version. */
const DEVELOPER = fromHex("64".repeat(32), 32);

/** The chain reached, played over `relay`: the app `access`, its owner's account and the server keys it names. */
function reached(relay, servers = [serverKey], slowMs = 0) {
  const owner = `0x${accountOf(OWNER)}`;
  const answered = async (answer) => {
    if (slowMs > 0) await new Promise((r) => setTimeout(r, slowMs));
    return answer;
  };
  return {
    relays: relay === null ? [] : [relay.endpoint()],
    round: () => (relay === null ? [] : [relay.endpoint()]),
    light: {
      status: { chain: { genesis: `0x${chain.genesis}`, prefix: "dsalt" } },
      publishOfferedByText: (text) => {
        if (!text.startsWith("OFFER:")) throw new Error("no offer");
        return { name: text.slice(6), manifest: { name: { en: "Access" } }, verdict: null, signs: false };
      },
      serverWord: () => `0x${WORD}`,
      memberProof: (bytes) => ([OWNER, DEVELOPER].some((secret) => bytes.includes(accountOf(secret))) ? { judge: { account: "dsalt1member", key: "ethereum" } } : { refused: "signature" }),
    },
    run: (task) => task({
      app: () => answered({
        height: 9, record: { owner, version: 3, issued: "42" }, app: { package: `0x${"cd".repeat(32)}`, size: "1", paid: 31, class: 0 }, today: 1, grace: 7,
        manifest: { bytes: "0x01", name: { en: "Access" }, description: {}, icon: null, entry: "chat", app_key: `0x${APP_KEY}` }, blobs: [], documents: [],
        said: { servers: { keys: servers.map((each) => `0x${each}`), category: 0 }, access: { owner, public: true, members: [{ account: `0x${accountOf(DEVELOPER)}`, roles: ROLES.developer }] }, silent: [] },
      }),
      signer: () => answered({ verdict: "speaks" }),
    }),
  };
}

async function until(seen, what, ms = 8_000) {
  const end = Date.now() + ms;
  while (!seen()) {
    if (Date.now() > end) assert.fail(`waited ${ms} ms for ${what}`);
    await new Promise((r) => setTimeout(r, 10));
  }
}

test("a version reaches its owner one way: the card where the owner's console got it, a code where it did not, neither where no code is large enough", async () => {
  const card = { user: "dsalt1qowner", id: "aa", answers: null, expiresAt: null };
  const desk = (answer) => ({ propose: async (text, replaces) => { desk.asked = { text, replaces }; return answer; }, settle: async () => {}, owner: async () => false, close: () => {} });
  const offer = { text: "TEXT", link: "salt:grain-publish?o=TEXT" };
  // The owner's console got the card: no code.
  assert.deepEqual(await proposeBy(desk({ owner: true, version: 4, cards: [card] }), offer, []), { by: "card", cards: [card] });
  assert.deepEqual(desk.asked, { text: "TEXT", replaces: [] }, "the offer's text is what the card carries");
  // The team got it and the owner did not — a developer's console, say —: the code, with the cards sent kept.
  assert.deepEqual(await proposeBy(desk({ owner: false, version: 4, cards: [card] }), offer, [card]), { by: "code", link: offer.link, cards: [card] });
  assert.deepEqual(desk.asked.replaces, [card], "an earlier proposal's cards are replaced in place");
  // The card could not be sent at all, or no console is held: the code.
  assert.deepEqual(await proposeBy(desk(null), offer, []), { by: "code", link: offer.link, cards: [] });
  assert.deepEqual(await proposeBy(null, offer, []), { by: "code", link: offer.link, cards: [] });
  // An offer no code is large enough for: by the card where the owner's console got it, and by nothing otherwise.
  const wide = { text: "TEXT", link: null };
  assert.deepEqual(await proposeBy(desk({ owner: true, version: 4, cards: [card] }), wide, []), { by: "card", cards: [card] });
  assert.deepEqual(await proposeBy(desk({ owner: false, version: 4, cards: [] }), wide, []), { by: "none", cards: [] });
  assert.deepEqual(await proposeBy(null, wide, []), { by: "none", cards: [] });
});

test("one card a version: a newer proposal takes the earlier one's place whatever its package, and a card it does not replace is told that nothing is left to approve", async () => {
  const card = (user, id) => ({ user, id, answers: null, expiresAt: null });
  /** A console that records what it was asked, and answers a proposal with `answer`. */
  const deskOf = (answer) => {
    const asked = [];
    return {
      asked,
      propose: async (text, replaces) => { asked.push({ propose: text, replaces: [...replaces] }); return answer; },
      settle: async (cards, words) => { asked.push({ settle: [...cards], words }); },
      owner: async () => false, close: () => {},
    };
  };
  const offer = { text: "TEXT", link: "salt:grain-publish?o=TEXT" };
  const next = { name: "access", package: `0x${"bb".repeat(32)}`, version: 4 };
  const earlier = { name: "access", package: `0x${"aa".repeat(32)}`, version: 4, cards: [card("dsalt1qowner", "a1"), card("dsalt1qdev", "a2")] };
  const sent = [card("dsalt1qowner", "b1"), card("dsalt1qdev", "b2")];

  // Nothing kept: the card, and what the project keeps of it.
  let desk = deskOf({ owner: true, version: 4, cards: sent });
  assert.deepEqual(await proposeNext(desk, offer, next, null, false), { way: { by: "card", cards: sent }, kept: { ...next, cards: sent } });
  assert.deepEqual(desk.asked, [{ propose: "TEXT", replaces: [] }]);

  // The same version proposed again — the same package after its 30 minutes, or another the developer made since:
  // each member's card is replaced in place, and none is left showing the earlier package.
  desk = deskOf({ owner: true, version: 4, cards: sent });
  assert.deepEqual((await proposeNext(desk, offer, next, earlier, false)).kept, { ...next, cards: sent });
  assert.deepEqual(desk.asked, [{ propose: "TEXT", replaces: earlier.cards }], "replaced, never settled first");

  // Another version's cards: the name's record moved on. They are told so before the new version is proposed anew.
  const older = { ...earlier, version: 3 };
  desk = deskOf({ owner: true, version: 4, cards: sent });
  assert.deepEqual((await proposeNext(desk, offer, next, older, false)).kept, { ...next, cards: sent });
  assert.deepEqual(desk.asked, [{ settle: older.cards, words: SUPERSEDED }, { propose: "TEXT", replaces: [] }]);

  // A code asked for: no card is sent, and the cards an earlier run left are approved no more — one way at a time.
  desk = deskOf({ owner: true, version: 4, cards: sent });
  assert.deepEqual(await proposeNext(desk, offer, next, earlier, true), { way: { by: "code", link: offer.link, cards: [] }, kept: null });
  assert.deepEqual(desk.asked, [{ settle: earlier.cards, words: SUPERSEDED }]);
  // With no console to say it through they stay kept, for the command that reaches one.
  assert.deepEqual(await proposeNext(null, offer, next, earlier, true), { way: { by: "code", link: offer.link, cards: [] }, kept: earlier });
  assert.deepEqual(await proposeNext(null, offer, next, older, false), { way: { by: "code", link: offer.link, cards: [] }, kept: older });

  // The card could not be sent at all: what was kept is kept still.
  desk = deskOf(null);
  assert.deepEqual(await proposeNext(desk, offer, next, earlier, false), { way: { by: "code", link: offer.link, cards: [] }, kept: earlier });

  // The owner's card was not reached this time — the day's budget spent —: a code is shown, and the owner's earlier
  // card stays kept beside the developer's new one, for the next proposal to replace.
  desk = deskOf({ owner: false, version: 4, cards: [sent[1]] });
  assert.deepEqual(await proposeNext(desk, offer, next, earlier, false), {
    way: { by: "code", link: offer.link, cards: [sent[1]] }, kept: { ...next, cards: [sent[1], earlier.cards[0]] },
  });
});

test("what was proposed is kept for the next command, of its own app, and forgotten when told", () => {
  const dir = scratch("grain-console-");
  const proposed = { name: "access", package: `0x${"ab".repeat(32)}`, version: 4, cards: [{ user: "dsalt1qowner", id: "aa", answers: null, expiresAt: null }] };
  assert.equal(readProposed(dir, "access"), null);
  keepProposed(dir, proposed);
  assert.deepEqual(readProposed(dir, "access"), proposed);
  assert.equal(readProposed(dir, "other"), null, "another app's proposal is none of this project's");
  if (process.platform !== "win32") assert.equal(readFileSync(join(dir, PROPOSED_FILE)).length > 0, true);
  // A file that does not read as one is nothing kept.
  writeFileSync(join(dir, PROPOSED_FILE), "{");
  assert.equal(readProposed(dir, "access"), null);
  writeFileSync(join(dir, PROPOSED_FILE), JSON.stringify({ ...proposed, cards: "no" }));
  assert.equal(readProposed(dir, "access"), null);
  keepProposed(dir, proposed);
  keepProposed(dir, null);
  assert.ok(!existsSync(join(dir, PROPOSED_FILE)));
  keepProposed(dir, null);
});

test("a command's console dials in the order its chain's reach gives, not at the relays the reach began with", { timeout: 60_000 }, async () => {
  const relay = await createDevRelay();
  relay.apps.set("access", new Set([serverAddress]));
  const dir = scratch("grain-console-round-");
  // The relays the reach began with give no answer, and its round names first the relay that does.
  const silent = { url: "ws://127.0.0.1:1/", cert_sha256: null };
  let rounds = 0;
  const played = {
    ...reached(relay),
    relays: [silent],
    round: () => {
      rounds += 1;
      return [relay.endpoint(), silent];
    },
  };
  try {
    const desk = await openConsole(dir, played, key(), noHolds, new DevLog(dir, "publish", "test"));
    assert.ok(desk !== null, "the console serves through the relay the round named");
    desk.close();
    assert.ok(rounds >= 1);
    assert.ok(relay.records.has(serverAddress), "the key registered there");
  } finally {
    await relay.close();
  }
});

test("a command's console serves the app for as long as it runs: the owner's hello taken, a version proposed there, the card settled", { timeout: 60_000 }, async () => {
  const relay = await createDevRelay();
  relay.apps.set("access", new Set([serverAddress]));
  const dir = scratch("grain-console-");
  const log = new DevLog(dir, "publish", "test");
  const played = reached(relay);
  // The key registered once, at its pairing: its owner's wallet finds its record and says hello while nothing runs.
  const first = await openConsole(dir, played, key(), noHolds, log);
  assert.ok(first !== null);
  assert.equal(await first.owner(0), false, "nobody said hello yet");
  // A developer's hello is a member's, welcomed — and not the owner's: the one who approves has not reached it.
  const developer = await wallet(relay, 0x85, serverAddress, [serverKey]);
  const developerAddress = developer.address;
  try {
    await developer.sendHello(developer.hello(DEVELOPER));
    await developer.until(() => developer.welcomes().length === 1);
    const started = Date.now();
    assert.equal(await first.owner(300), false, "a developer's hello is not the owner's");
    assert.ok(Date.now() - started >= 250, "waited for, its time out");
  } finally {
    developer.client.close();
  }
  first.close();
  relay.kick(serverAddress);
  await new Promise((r) => setTimeout(r, 100));
  const owner = await wallet(relay, 0x81, serverAddress, [serverKey]);
  try {
    await owner.sendHello(owner.hello(OWNER));
    await until(() => relay.mailboxes.get(serverAddress)?.size === 1, "the hello kept");

    const desk = await openConsole(dir, played, key(), noHolds, log);
    assert.ok(desk !== null);
    try {
      const way = await proposeBy(desk, { text: "OFFER:access", link: "salt:grain-publish?o=OFFER:access" }, []);
      assert.equal(way.by, "card", "the hello in the mailbox was taken before the version was proposed");
      // To the team the console reached: its owner, who approves, and the developer, who sees what is proposed.
      assert.deepEqual(way.cards.map((sent) => sent.user), [owner.address, developerAddress]);
      await owner.until(() => owner.welcomes().length === 1 && owner.frames.some((f) => f.message));
      const proposal = owner.frames.find((f) => f.message).message;
      assert.deepEqual(proposal.message.actions.map((action) => action.kind), [{ publish: { manifest: "OFFER:access" } }]);
      await desk.settle(way.cards, "Version 4 is published.");
      await owner.until(() => owner.frames.filter((f) => f.message).length === 2);
      const settled = owner.frames.filter((f) => f.message)[1].message.message;
      assert.deepEqual([settled.replaces, settled.actions.length], [way.cards[0].id, 0]);
    } finally {
      desk.close();
    }
    // The team's addresses are the project's from then on: the next command proposes at once, with no hello to wait for.
    assert.ok(existsSync(join(dir, CONSOLE_FILE)));
    relay.kick(serverAddress);
    const again = await openConsole(dir, played, key(), noHolds, log);
    try {
      assert.equal(await again.owner(0), true);
    } finally {
      again.close();
    }
    // The steps' log holds names alone: no address, no key, nothing of what was said.
    const logged = readFileSync(join(dir, ".grain", "log.jsonl"), "utf8");
    assert.match(logged, /"console"/);
    for (const secret of [owner.address, serverAddress, serverKey, toHex(SERVER), "OFFER:access"]) assert.ok(!logged.includes(secret), `the log names ${secret.slice(0, 10)}…`);
  } finally {
    owner.client.close();
    await relay.close();
  }
});

test("a hello handed over while the console still reads its chain is taken all the same", { timeout: 60_000 }, async () => {
  // A relay hands a server's mailbox over the moment it begins to serve; the console's server reads the app of the
  // chain before it listens, and a network's read takes its time — found by the rehearsal against real members
  // (2026-12-03): the owner's hello came between the two, was handed to nobody, and the version went by a code.
  const relay = await createDevRelay();
  relay.apps.set("access", new Set([serverAddress]));
  const dir = scratch("grain-console-");
  const log = new DevLog(dir, "publish", "test");
  const first = await openConsole(dir, reached(relay), key(), noHolds, log);
  first.close();
  relay.kick(serverAddress);
  await new Promise((r) => setTimeout(r, 100));
  const owner = await wallet(relay, 0x82, serverAddress, [serverKey]);
  try {
    await owner.sendHello(owner.hello(OWNER));
    await until(() => relay.mailboxes.get(serverAddress)?.size === 1, "the hello kept");
    const desk = await openConsole(dir, reached(relay, [serverKey], 400), key(), noHolds, log);
    assert.ok(desk !== null);
    try {
      const way = await proposeBy(desk, { text: "OFFER:access", link: "salt:grain-publish?o=OFFER:access" }, []);
      assert.equal(way.by, "card", "the hello was taken though it came before the server listened");
      await owner.until(() => owner.welcomes().length === 1);
    } finally {
      desk.close();
    }
  } finally {
    owner.client.close();
    await relay.close();
  }
});

test("no console is held where no relay would take the key for the app's server, and the command goes on by a code", { timeout: 60_000 }, async () => {
  const dir = scratch("grain-console-");
  const log = new DevLog(dir, "publish", "test");
  // A chain reached with no relay to serve at: at once.
  const started = Date.now();
  assert.equal(await openConsole(dir, reached(null), key(), noHolds, log), null);
  assert.ok(Date.now() - started < 500);
  // The app names another key: its own read of the chain says so before anything is registered as the app's server.
  const relay = await createDevRelay();
  relay.apps.set("access", new Set([serverAddress]));
  try {
    assert.equal(await openConsole(dir, reached(relay, ["ee".repeat(32)]), key(), noHolds, log), null);
    assert.equal(await proposeBy(null, { text: "T", link: "L" }, []).then((way) => way.by), "code");
  } finally {
    await relay.close();
  }
});

test("another computer's pairing offer is delivered in the app's chat by a paired computer's key, and where it cannot be the link is said", { timeout: 60_000 }, async () => {
  // The second computer: its key, its word for the app, and the offer its grain pair shows.
  const OTHER = fromHex("67".repeat(32), 32);
  const ownerAddress = encodeAddress("devnet", fromHex(accountOf(OWNER), 20));
  const offerOf = ({ secret = OTHER, slug = "access", name = "build-server", at = Date.now() - 60_000, nonce = "a1" } = {}) => makeOffer({
    network: "devnet", genesis: chain.genesis, target: pairTarget("devnet", chain.genesis, slug, ownerAddress), nonce: nonce.repeat(16), name, createdAt: at,
    word: { key: toHex(ed25519.getPublicKey(secret)), proof: toHex(ed25519.sign(fromHex(WORD, 32), secret)) },
  });
  const offer = offerOf();
  const relay = await createDevRelay();
  relay.apps.set("access", new Set([serverAddress]));
  const played = reached(relay);
  const run = async (dir, given, world = played) => {
    const lines = [];
    const status = await deliver({ dir, reached: world, flags: "", offer: given, log: new DevLog(dir, "pair", "test"), out: (line) => lines.push(line) });
    return { status, said: lines.join("\n") };
  };
  // A project that holds no key of an app delivers nothing: the link is for its owner to open.
  const unpaired = scratch("grain-deliver-none-");
  const none = await run(unpaired, offerLink(offer));
  assert.equal(none.status, 1);
  assert.match(none.said, /holds no key of an app/);
  assert.ok(none.said.includes(offerLink(offer)), "the link, for the phone that runs Saltix");
  // What is no offer is said at once, with what the flag takes.
  await assert.rejects(run(unpaired, "salt:grain-publish?o=AAAA"), /--deliver: .* It takes the link the other computer's grain pair shows/);

  const dir = scratch("grain-deliver-");
  writeFileSync(join(dir, "app.key"), key().reveal() + "\n", { mode: 0o600 });
  // Another app's offer, and this computer's own, are not this key's to deliver.
  const foreign = await run(dir, offerLink(offerOf({ slug: "chess" })));
  assert.equal(foreign.status, 1);
  assert.match(foreign.said, /key is access\.salt's, and the offer is chess\.salt's/);
  const own = await run(dir, offerLink(offerOf({ secret: SERVER })));
  assert.equal(own.status, 1);
  assert.match(own.said, /of this computer's own key/);

  // Its owner's Saltix has not reached this computer's key yet: nothing is in the chat, and the link is said.
  const unheard = await run(dir, offerLink(offer));
  assert.equal(unheard.status, 1);
  assert.match(unheard.said, /did not get it in the app's chat: its owner opens access\.salt's chat in Saltix and taps «Introduce this phone»/);
  assert.ok(unheard.said.includes(offerLink(offer)));

  relay.kick(serverAddress);
  await new Promise((r) => setTimeout(r, 100));
  const owner = await wallet(relay, 0x81, serverAddress, [serverKey]);
  try {
    await owner.sendHello(owner.hello(OWNER));
    await until(() => relay.mailboxes.get(serverAddress)?.size === 1, "the hello kept");
    const cards = () => owner.frames.filter((f) => f.message).map((f) => f.message.message);

    const sent = await run(dir, offerLink(offer));
    assert.equal(sent.status, 0, sent.said);
    assert.match(sent.said, new RegExp(`owner has the offer in the app's chat in Saltix: «build-server», key ${keyFingerprint(offer.key)}, code ${offerCodeText(offer)}\\.`));
    assert.match(sent.said, /tap «Review and connect» \(«Посмотреть и подключить»\), compare the code/);
    await owner.until(() => cards().length === 1);
    assert.deepEqual(cards()[0].actions, [{ label: "Review the computer", kind: { pair: { offer: offerText(offer) } } }]);
    // What was sent is the project's, for the next offer of that key: a renewed offer takes the card's place.
    assert.ok(existsSync(join(dir, OFFERED_FILE)));
    assert.deepEqual(readOffered(dir, offer.key).map((card) => card.id), [cards()[0].id]);
    assert.deepEqual(readOffered(dir, "00".repeat(32)), [], "another key's cards are not this one's to replace");
    relay.kick(serverAddress);
    const renewed = offerOf({ nonce: "a2", at: Date.now() - 1_000 });
    const second = await run(dir, offerText(renewed));
    assert.equal(second.status, 0, second.said);
    await owner.until(() => cards().length === 2);
    assert.equal(cards()[1].replaces, cards()[0].id);
    assert.deepEqual(cards()[1].actions.map((action) => action.kind), [{ pair: { offer: offerText(renewed) } }]);

    // An offer its owner's Saltix would refuse is not sent; a key the app names already has nothing to confirm.
    relay.kick(serverAddress);
    const stale = await run(dir, offerLink(offerOf({ at: Date.now() - 31 * 60_000 })));
    assert.equal(stale.status, 1);
    assert.match(stale.said, /not one its owner's Saltix would take: the offer has expired/);
    relay.kick(serverAddress);
    const named = await run(dir, offerLink(offer), reached(relay, [serverKey, offer.key]));
    assert.equal(named.status, 0);
    assert.match(named.said, new RegExp(`access\\.salt names the key ${keyFingerprint(offer.key)} already: that computer is paired`));
    await new Promise((r) => setTimeout(r, 100));
    assert.equal(cards().length, 2, "neither was sent");

    // The steps' log holds names alone: no address, no key, nothing of an offer.
    const logged = readFileSync(join(dir, ".grain", "log.jsonl"), "utf8");
    assert.match(logged, /"deliver"/);
    for (const secret of [owner.address, serverAddress, offer.key, offerText(offer), toHex(SERVER)]) assert.ok(!logged.includes(secret), `the log names ${secret.slice(0, 10)}…`);
  } finally {
    owner.client.close();
    await relay.close();
  }
});

test("an offer is said to reach its owner three ways, the one with no second screen first", () => {
  const ways = offerWays("access", "salt:grain-pair?o=AAAA", " --relay wss://relay.example");
  assert.equal(ways.length, 3);
  assert.match(ways[0], /on the phone that runs Saltix: open the link below \(send it as text — a picture of the code cannot be scanned by the phone that shows it\)/);
  assert.match(ways[1], /from another screen: scan the QR code/);
  assert.match(ways[2], /from a computer already paired with access\.salt: grain pair --deliver 'salt:grain-pair\?o=AAAA' --relay wss:\/\/relay\.example there puts it in the app's chat/);
});
