// The app's console as a command reaches it (Saltix 12-grains §10, *From the app's console, on the chain of names*):
// the paired key serves the app at a relay for as long as the command runs, takes the hello its owner's Saltix left
// it and proposes a version there, as a card — and the one rule of the way a version reaches its owner: the card
// where the owner's console got it, a code where it did not, neither where no code is large enough. The chain is
// played and the relay holds the rule of an app's server (`DevRelay.apps`); the whole is lived against real members
// by Saltix's rehearsal of the SDK.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ed25519 } from "@noble/curves/ed25519";
import { AppKey, ROLES, accountId, encodeAddress, fromHex, toHex } from "@saltix/grain-server";
import { createDevRelay } from "../../../scripts/dev-relay.mjs";
import { scratch } from "../../../scripts/scratch.mjs";
import { OWNER, SERVER, chain, serverKey, wallet } from "../../server/test/chat-helpers.mjs";
import { CONSOLE_FILE, PROPOSED_FILE, SUPERSEDED, keepProposed, openConsole, proposeBy, proposeNext, readProposed } from "../dist/console.js";
import { DevLog } from "../dist/devlog.js";

const accountOf = (secret) => toHex(accountId(ed25519.getPublicKey(secret)));
const serverAddress = encodeAddress("devnet", accountId(ed25519.getPublicKey(SERVER)));
const key = () => AppKey.of("devnet", chain.genesis, "access", SERVER);
const noHolds = { load: () => undefined, save: () => {} };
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
    light: {
      status: { chain: { genesis: `0x${chain.genesis}`, prefix: "dsalt" } },
      publishOfferedByText: (text) => {
        if (!text.startsWith("OFFER:")) throw new Error("no offer");
        return { name: text.slice(6), manifest: { name: { en: "Access" } }, verdict: null, signs: false };
      },
      memberProof: (bytes) => ([OWNER, DEVELOPER].some((secret) => bytes.includes(accountOf(secret))) ? { judge: null } : { refused: "signature" }),
    },
    run: (task) => task({
      app: () => answered({
        height: 9, record: { owner, version: 3, issued: "42" }, app: { package: `0x${"cd".repeat(32)}`, size: "1", paid: 31, class: 0 }, today: 1, grace: 7,
        manifest: { bytes: "0x01", name: { en: "Access" }, icon: null, entry: "chat" }, blobs: [], documents: [],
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
