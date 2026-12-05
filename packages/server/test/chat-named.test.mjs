// An app's chat server on the Salarium chain (Saltix 22-grain-chats §11; 09-relay §13.4, *An app's chat*): the app is
// a name of the chain, its record and its team are what the chain's client reads of it (`NamedView`), and its server
// connects to the relays the chain was reached through and asks to serve the app — which is what lets its key write
// with no messenger activation of its own, and what hands it the hellos its team left while it was away. The team's
// console needs no chat spec. The chain is played here (the client's own rules are its own tests, and the whole is
// lived against real members by the rehearsal); the relay holds the rule of an app's server as a relay of the chain
// does (`DevRelay.apps`).
import test from "node:test";
import assert from "node:assert/strict";
import { ed25519 } from "@noble/curves/ed25519";
import { Refused } from "@salarium/client";
import {
  ChatKeyNotRegistered, ChatServer, ChatSetupError, AppKey, PairingError, ROLES, accountId, card, chatMessageProblem, consoleSpec, encodeAddress, fromHex,
  keyFingerprint, makeOffer, namedChatSpecProblem, offerCodeText, offerLink, offerText, pairOffersSlug, pairTarget, setupCannotWork, toHex,
} from "../dist/index.js";
import { createDevRelay } from "../../../scripts/dev-relay.mjs";
import { OWNER, SERVER, chain, ownerKey, serverKey, wallet } from "./chat-helpers.mjs";

const accountOf = (secret) => toHex(accountId(ed25519.getPublicKey(secret)));
const DEV = fromHex("63".repeat(32), 32);
const STRANGER = fromHex("66".repeat(32), 32);
const serverAddress = encodeAddress("devnet", accountId(ed25519.getPublicKey(SERVER)));

/** The key that signs the played app's documents, and what the played client says a server key signs for the app
 *  under it (`serverWord`): any thirty-two bytes, since the word's rule is the client's own. */
const APP_KEY = toHex(ed25519.getPublicKey(fromHex("68".repeat(32), 32)));
const WORD = "ab".repeat(32);

/** What the client's task `app` came to: the name's record, and what the app's documents say. */
function opened({ servers = [serverKey], members = [{ account: `0x${accountOf(DEV)}`, roles: ROLES.developer }], open = true } = {}) {
  return {
    height: 77,
    record: { owner: `0x${accountOf(OWNER)}`, version: 3, issued: "42" },
    app: { package: `0x${"cd".repeat(32)}`, size: "1482", paid: 31, class: 0 },
    today: 1,
    grace: 7,
    manifest: { bytes: "0x0102", name: { en: "Access" }, description: {}, icon: null, entry: "chat", app_key: `0x${APP_KEY}` },
    blobs: [],
    documents: [],
    said: { servers: { keys: servers.map((key) => `0x${key}`), category: 0 }, access: { owner: `0x${accountOf(OWNER)}`, public: open, members }, silent: [] },
  };
}

/** The chain reached, played over `relay`: the app's record as `app()` gives it, a member's proof held where its
 *  account is one of `known` — signed by the account's own key, so no signer is judged. */
function reached(relay, { app = () => opened(), known = [OWNER, DEV], judged = [], signerMs = 0 } = {}) {
  const asked = { app: 0, proofs: 0 };
  const accounts = new Set(known.map(accountOf));
  // The accounts whose proof another key of theirs signed: the chain is asked whether that key speaks, which takes
  // `signerMs`.
  const signers = new Set(judged.map(accountOf));
  return {
    asked,
    reached: {
      relays: [relay.endpoint()],
      light: {
        status: { chain: { genesis: `0x${chain.genesis}`, prefix: "dsalt" } },
        // An offer's text as the client reads one: `OFFER:<app>` is that app's, anything else refused by its rule.
        publishOfferedByText: (text) => {
          const [kind, name] = text.split(":");
          if (kind !== "OFFER") throw new Refused(kind.toLowerCase(), "the played client refuses it");
          return { name, manifest: { name: { en: "Access" } }, verdict: null, signs: false };
        },
        // What a server key signs for the app `name` while `appKey` signs its documents.
        serverWord: (name, appKey) => {
          assert.deepEqual([name, appKey], ["access", `0x${APP_KEY}`]);
          return `0x${WORD}`;
        },
        memberProof: (bytes) => {
          asked.proofs++;
          // The account's 20 bytes are in the proof as it is written: slug, account, key, expiry.
          const account = [...accounts].find((each) => bytes.includes(each));
          if (account === undefined) return { refused: "signature" };
          return { judge: signers.has(account) ? { account: `0x${account}`, key: { ed25519: `0x${"77".repeat(32)}` } } : null };
        },
      },
      run: (task) => task({
        app: async () => {
          asked.app++;
          const value = app();
          if (value instanceof Error) throw value;
          return value;
        },
        signer: async () => {
          if (signerMs > 0) await new Promise((r) => setTimeout(r, signerMs));
          return { verdict: "speaks" };
        },
      }),
    },
  };
}

/** A server of the app `access` on the chain played over a development relay that names its key, its log kept. */
async function named(over = {}, world = {}) {
  const relay = await createDevRelay();
  relay.apps.set("access", new Set([serverAddress]));
  const played = reached(relay, world);
  const events = [];
  const log = (level, event, meta) => events.push({ level, event, ...meta });
  const server = await ChatServer.start({ reached: played.reached, slug: "access", secret: SERVER, log, ...over });
  return { relay, server, events, played, close: async () => { server.close(); await relay.close(); } };
}

const unasked = (w) => w.frames.filter((f) => f.message && f.message.message.answers === null).map((f) => f.message);

/** Wait until `seen()` holds, at most `ms`: a wait that fails names what it waited for. */
async function until(seen, what, ms = 8_000) {
  const end = Date.now() + ms;
  while (!seen()) {
    if (Date.now() > end) assert.fail(`waited ${ms} ms for ${what}`);
    await new Promise((r) => setTimeout(r, 10));
  }
}

test("a server of an app of the chain serves at its relay, takes its team's hellos and reaches them with no chat spec", { timeout: 60_000 }, async () => {
  const relay = await createDevRelay();
  relay.apps.set("access", new Set([serverAddress]));
  const played = reached(relay);
  // The server's key registered once — its record is what a wallet seals a frame to it by — and no server runs:
  // its connection is gone before anyone writes.
  (await ChatServer.start({ reached: played.reached, slug: "access", secret: SERVER, log: () => {} })).close();
  relay.kick(serverAddress);
  await new Promise((r) => setTimeout(r, 100));
  // The owner's wallet says hello meanwhile: kept for the server's address.
  const owner = await wallet(relay, 0x81, serverAddress, [serverKey]);
  const hello = owner.hello(OWNER);
  await owner.sendHello(hello);
  await until(() => relay.mailboxes.get(serverAddress)?.size === 1, "the hello kept for the server's address");
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(owner.welcomes().length, 0, "nobody serves: nobody welcomes");

  const events = [];
  const reachedMembers = [];
  const server = await ChatServer.start({
    reached: played.reached, slug: "access", secret: SERVER, log: (level, event, meta) => events.push({ level, event, ...meta }),
    onTeamReachable: (member) => reachedMembers.push(member),
  });
  try {
    assert.equal(server.address, serverAddress);
    assert.equal(server.chain.genesis, chain.genesis);
    assert.deepEqual(relay.sent.filter((f) => f.type === "app_serve").map((f) => f.app), ["access", "access"], "each start asked to serve its app");
    assert.deepEqual(server.spec, consoleSpec("access"), "the console's own spec: no command");
    assert.equal(events.filter((e) => e.event === "chat_stats").length, 0, "an app's numbers have not moved: none are signed");
    assert.equal(relay.sent.filter((f) => f.type === "grain_stats").length, 0);

    // The hello left in its mailbox is handed to it as it begins to serve: welcomed, and the owner is reachable.
    await owner.until(() => owner.welcomes().length === 1);
    assert.equal(owner.welcomes()[0].welcome.hello, hello.hello.id);
    assert.deepEqual(owner.welcomes()[0].server, { registered: serverKey });
    assert.deepEqual(reachedMembers.map((m) => [m.account, m.owner, m.address]), [[accountOf(OWNER), true, owner.address]]);
    assert.deepEqual((await server.team()).map((m) => [m.account, m.owner, m.address]), [
      [accountOf(OWNER), true, owner.address], [accountOf(DEV), false, null],
    ], "the team as the app's documents name it");

    // What the app tells its team reaches the console: a card a wallet takes from a key the app names.
    assert.deepEqual(await server.notifyTeam(card().text("Deployed 1.4.2")), { sent: 1, unreachable: 1, spent: 0, failed: 0 });
    await owner.until(() => unasked(owner).length === 1);
    assert.equal(owner.problem(unasked(owner)[0], consoleSpec("access")), null);

    // A version is proposed by its offer's text: the card the owner's Saltix opens as Review and approve. A wallet
    // of the chain reads the payload as an offer's; a registry's reading of it is none.
    const proposed = await server.proposeUpdate("OFFER:access");
    const { cards, ...told } = proposed;
    assert.deepEqual(told, { sent: 1, unreachable: 1, spent: 0, failed: 0, version: 4, owner: true });
    assert.deepEqual(cards.map((sent) => sent.user), [owner.address], "the card it sent, kept for what takes its place");
    await owner.until(() => unasked(owner).length === 2);
    const proposal = unasked(owner)[1];
    assert.equal(proposal.message.id, cards[0].id);
    assert.deepEqual(proposal.message.actions, [{ label: "Review the update", kind: { publish: { manifest: "OFFER:access" } } }]);
    assert.match(proposal.message.blocks[0].text.text, /Access has a new version \(4\)\. The owner approves it here\./);
    const check = { chain, ownerKey, servers: [serverKey], spec: consoleSpec("access"), from: serverAddress, now: Date.now() };
    assert.equal(chatMessageProblem(proposal, { ...check, proposed: () => "access" }), null);
    assert.equal(chatMessageProblem(proposal, { ...check, proposed: () => "other" }), "slug");
    assert.equal(chatMessageProblem(proposal, check), "bounds:action", "a registry's wallet reads no offer");
    // Nothing is sent that its owner's wallet would refuse, nor another app's offer, nor a manifest with no offer.
    await assert.rejects(server.proposeUpdate("EXPIRED:access"), /not one a wallet takes \(expired\)/);
    await assert.rejects(server.proposeUpdate("OFFER:other"), /@other's, not @access's/);
    await assert.rejects(server.proposeUpdate({ slug: "access", version: 4 }), /proposed by its offer/);
    await assert.rejects(server.proposeUpdate("OFFER:access", { roles: ["developer"] }), /the owner approves/);
    assert.equal(unasked(owner).length, 2);
    // One card a version: a newer proposal of it takes the earlier card's place, and once the version is published
    // the card says so and offers nothing.
    const renewed = await server.proposeUpdate("OFFER:access", { replaces: cards });
    await owner.until(() => unasked(owner).length === 3);
    assert.equal(unasked(owner)[2].message.replaces, cards[0].id);
    assert.equal(unasked(owner)[2].message.actions.length, 1);
    // A developer's wallet says hello too. The next proposal takes each member's own card's place — the owner's the
    // owner's —, and is a new card for the member who had none: never in another member's place.
    const developer = await wallet(relay, 0x82, serverAddress, [serverKey]);
    try {
      await developer.sendHello(developer.hello(DEV));
      await developer.until(() => developer.welcomes().length === 1);
      const both = await server.proposeUpdate("OFFER:access", { replaces: renewed.cards });
      assert.deepEqual(both.cards.map((sent) => sent.user), [owner.address, developer.address]);
      await owner.until(() => unasked(owner).length === 4);
      await developer.until(() => unasked(developer).length === 1);
      assert.equal(unasked(owner)[3].message.replaces, renewed.cards[0].id);
      assert.equal(unasked(developer)[0].message.replaces, null, "a member who had no card gets one of their own");
      const again = await server.proposeUpdate("OFFER:access", { replaces: [...both.cards].reverse() });
      await owner.until(() => unasked(owner).length === 5);
      await developer.until(() => unasked(developer).length === 2);
      assert.deepEqual([unasked(owner)[4].message.replaces, unasked(developer)[1].message.replaces], both.cards.map((sent) => sent.id),
        "each member's card in the place of that member's earlier one, whatever the order they are given in");
      assert.equal(await server.settleUpdate(again.cards, "Access 4 is published."), 2);
      await owner.until(() => unasked(owner).length === 6);
      await developer.until(() => unasked(developer).length === 3);
      const settled = unasked(owner)[5].message;
      assert.deepEqual([settled.replaces, settled.actions, settled.blocks[0].text.text], [again.cards[0].id, [], "Access 4 is published."]);
      assert.equal(unasked(developer)[2].message.replaces, again.cards[1].id);
    } finally {
      developer.client.close();
    }

    // A request is the app's own program's to answer: a server with no spec neither answers nor acknowledges it,
    // and it stays where it is kept — a command's console of a moment takes nothing from the program's mailbox.
    const kept = relay.mailboxes.get(serverAddress)?.size ?? 0;
    const answers = () => owner.frames.filter((f) => f.message && f.message.message.answers !== null).length;
    await owner.send(owner.request("hello"));
    await until(() => events.some((e) => e.event === "chat_request_left"), "the request left where it is kept");
    await new Promise((r) => setTimeout(r, 100));
    assert.equal(relay.mailboxes.get(serverAddress)?.size, kept + 1, "kept still: not acknowledged");
    assert.equal(answers(), 0, "and not answered");

    // A stranger's hello is no member's: nothing is said to it, and nothing kept of it.
    const stranger = await wallet(relay, 0x83, serverAddress, [serverKey]);
    await stranger.sendHello(stranger.hello(STRANGER));
    const dropped = () => events.filter((e) => e.event === "chat_hello_dropped").length;
    await until(() => dropped() === 1, "the stranger's hello dropped");
    assert.equal(stranger.welcomes().length, 0);
    stranger.client.close();
  } finally {
    owner.client.close();
    server.close();
    await relay.close();
  }
});

test("another computer's pairing offer is put before the owner in the app's chat, held first to what a wallet holds it to", { timeout: 60_000 }, async () => {
  // The second computer: its key, and its word for the app — its own signature of what the client says.
  const OTHER = fromHex("67".repeat(32), 32);
  const wordOf = (secret, message = WORD) => ({ key: toHex(ed25519.getPublicKey(secret)), proof: toHex(ed25519.sign(fromHex(message, 32), secret)) });
  const ownerAddress = encodeAddress("devnet", fromHex(accountOf(OWNER), 20));
  const offerOf = ({ secret = OTHER, slug = "access", holder = ownerAddress, genesis = chain.genesis, name = "build-server", at = Date.now() - 60_000, message, nonce = "a1" } = {}) =>
    makeOffer({ network: "devnet", genesis, word: wordOf(secret, message), target: pairTarget("devnet", genesis, slug, holder), nonce: nonce.repeat(16), name, createdAt: at });
  const world = await named();
  const { relay, server, events } = world;
  const owner = await wallet(relay, 0x81, serverAddress, [serverKey]);
  const developer = await wallet(relay, 0x82, serverAddress, [serverKey]);
  try {
    await owner.sendHello(owner.hello(OWNER));
    await developer.sendHello(developer.hello(DEV));
    await owner.until(() => owner.welcomes().length === 1);
    await developer.until(() => developer.welcomes().length === 1);

    const offer = offerOf();
    const { cards, ...told } = await server.offerServerKey(offerLink(offer));
    assert.deepEqual(told, {
      sent: 1, unreachable: 0, spent: 0, failed: 0, owner: true, code: offerCodeText(offer), fingerprint: keyFingerprint(offer.key), expiresAt: offer.expiresAt,
    });
    assert.deepEqual(cards.map((sent) => sent.user), [owner.address], "to the owner alone: naming a key is the owner's");
    await owner.until(() => unasked(owner).length === 1);
    const said = unasked(owner)[0];
    assert.equal(said.message.id, cards[0].id);
    assert.deepEqual(said.message.actions, [{ label: "Review the computer", kind: { pair: { offer: offerText(offer) } } }]);
    assert.equal(said.message.blocks[0].text.text, "«build-server» asks to be connected to access. The owner confirms it here.");
    const check = { chain, ownerKey, servers: [serverKey], spec: consoleSpec("access"), from: serverAddress, now: Date.now() };
    assert.equal(chatMessageProblem(said, { ...check, offered: pairOffersSlug }), null);
    assert.equal(chatMessageProblem(said, check), "bounds:action", "a registry's wallet has no such card");
    const logged = events.find((e) => e.event === "chat_key_offered");
    assert.deepEqual([logged.level, logged.key, logged.owner, logged.sent], ["info", keyFingerprint(offer.key), true, 1]);
    assert.ok(!JSON.stringify(logged).includes(offer.key), "the log names a key by its fingerprint alone");

    // The text alone is taken as the link is; a computer with no name is called a computer.
    const unnamed = offerOf({ name: "", nonce: "a2" });
    const again = await server.offerServerKey(offerText(unnamed), { replaces: cards });
    await owner.until(() => unasked(owner).length === 2);
    assert.equal(unasked(owner)[1].message.replaces, cards[0].id, "a newer offer of the key takes its card's place");
    assert.equal(unasked(owner)[1].message.blocks[0].text.text, "A computer asks to be connected to access. The owner confirms it here.");
    assert.equal(again.code, offerCodeText(unnamed));

    // Nothing is sent that its owner's wallet would refuse.
    const problemOf = async (given) => {
      try {
        await server.offerServerKey(given);
      } catch (e) {
        return e instanceof PairingError ? e.problem : e;
      }
      return null;
    };
    assert.equal(await problemOf(offerLink(offerOf({ at: Date.now() - 31 * 60_000 }))), "expired");
    assert.equal(await problemOf(offerLink(offerOf({ at: Date.now() + 6 * 60_000 }))), "ahead");
    assert.equal(await problemOf(offerLink(offerOf({ genesis: "6d".repeat(32) }))), "other_network");
    assert.equal(await problemOf(offerLink(offerOf({ holder: encodeAddress("devnet", fromHex(accountOf(STRANGER), 20)) }))), "other_owner", "the name is another account's than the offer says");
    assert.equal(await problemOf(offerLink(offerOf({ message: "cd".repeat(32) }))), "proof", "a word for another app's key");
    assert.equal(await problemOf(`${offerLink(offer)}=`), "malformed");
    assert.match(String(await problemOf(offerLink(offerOf({ slug: "other" })))), /@other's, not @access's/);
    assert.match(String(await problemOf(offerLink(offerOf({ secret: SERVER })))), /names the key [0-9a-f]{8} already: nothing to confirm/);
    await new Promise((r) => setTimeout(r, 100));
    assert.equal(unasked(owner).length, 2, "none of them was sent");
    assert.equal(unasked(developer).length, 0, "and a developer was sent none at all");
  } finally {
    owner.client.close();
    developer.client.close();
    await world.close();
  }
});

test("what the app tells its team waits for the hellos being taken: a member is welcomed before they are written to", { timeout: 60_000 }, async () => {
  // A wallet takes an app's unasked message only once the app welcomed its hello (22-grain-chats 4): a card sent
  // while the welcome is on its way is dropped there. The developer's proof is signed by another key of theirs, and
  // the chain takes its time to say that the key speaks.
  const world = await named({}, { judged: [DEV], signerMs: 500 });
  const { relay, server } = world;
  const developer = await wallet(relay, 0x84, serverAddress, [serverKey]);
  try {
    await developer.sendHello(developer.hello(DEV));
    // The hello is being taken — the chain has not answered yet —, and the app writes to its team now.
    await until(() => world.played.asked.proofs > 0, "the hello's proof read");
    assert.deepEqual((await server.team()).map((member) => member.address), [null, null], "nobody is reachable yet");
    assert.deepEqual(await server.notifyTeam(card().text("Deployed 1.4.3")), { sent: 1, unreachable: 1, spent: 0, failed: 0 });
    await developer.until(() => unasked(developer).length === 1);
    // What the wallet was sent, in its order: the welcome, then the card.
    const kinds = developer.frames.map((frame) => (frame.welcome ? "welcome" : frame.message ? "message" : "other"));
    assert.deepEqual(kinds, ["welcome", "message"]);
  } finally {
    developer.client.close();
    await world.close();
  }
});

test("a key its app does not name starts no server, and what is a registry's is refused beside the chain", { timeout: 60_000 }, async () => {
  const relay = await createDevRelay();
  relay.apps.set("access", new Set([serverAddress]));
  try {
    const start = (over, world) => ChatServer.start({ reached: reached(relay, world).reached, slug: "access", secret: SERVER, log: () => {}, ...over });
    // The app's documents name another key, none, or the name carries no app: a setup that cannot work as it stands,
    // said in the words of an app of the chain — no registry is named.
    for (const [app, reason, words] of [
      [() => opened({ servers: ["ee".repeat(32)] }), "replaced", /@access does not name this server key: the app's owner named other server keys/],
      [() => opened({ servers: [] }), "revoked", /name no server key .* run grain pair/],
      [() => ({ ...opened(), record: null, app: null, said: null }), "unregistered", /the name carries no app the network keeps/],
    ]) {
      await assert.rejects(start({}, { app }), (error) => {
        assert.ok(error instanceof ChatKeyNotRegistered && setupCannotWork(error), `${error}`);
        assert.equal(error.reason, reason);
        assert.match(error.message, words);
        assert.doesNotMatch(error.message, /registry/);
        return true;
      });
    }
    assert.equal(relay.sent.filter((f) => f.type === "register").length, 0, "nothing was registered at a relay for a key the app does not name");
    // A key of another network's.
    await assert.rejects(start({ slug: undefined, secret: undefined, appKey: AppKey.of("devnet", "77".repeat(32), "access", SERVER) }), (error) => {
      assert.ok(error instanceof ChatSetupError);
      assert.equal(error.code, "chat_wrong_network");
      return true;
    });
    // A registry's ways beside the chain's.
    for (const over of [{ node: "http://127.0.0.1:1" }, { endpoints: [] }, { relays: [] }, { chain: { genesis: chain.genesis, network: "devnet" } }]) {
      await assert.rejects(start(over), /not with reached/);
    }
    // And without the chain a spec is the server's to give.
    await assert.rejects(ChatServer.start({ slug: "access", secret: SERVER, node: "http://127.0.0.1:1" }), /spec: the chat spec/);
  } finally {
    await relay.close();
  }
});

test("a server whose app names its key no more stops, by its own read of the chain", { timeout: 60_000 }, async () => {
  let servers = [serverKey];
  const stopped = [];
  const { server, events, close } = await named({ onStop: (reason) => stopped.push(reason), checkEveryMs: 3_600_000 }, { app: () => opened({ servers }) });
  try {
    assert.equal(await server.checkRegistry(), null);
    servers = ["ee".repeat(32)];
    assert.equal(await server.checkRegistry(), "replaced");
    assert.deepEqual(stopped, ["replaced"]);
    const said = events.find((e) => e.event === "chat_stopped");
    assert.match(said.hint, /the app's owner named other server keys in this one's place/);
    assert.doesNotMatch(said.hint, /registry/);
    await assert.rejects(server.notifyTeam(card().text("x")), (error) => error instanceof ChatKeyNotRegistered && /@access does not name this server key/.test(error.message));
  } finally {
    await close();
  }
});

/** The spec a server of the app `access` serves on the chain: one command, no key revoked; the server signs it. */
const accessSpec = () => ({
  slug: "access", version: 2, intro: { en: "Ask for a key." }, commands: [{
    name: "key", title: { en: "Key" }, help: { en: "A key for a site." }, params: [], confirm: false, price: 0n,
  }], revoked: [], keeps: 0, ai: false,
});

test("a user of a public app of the chain asks for its spec and is given it once an hour; a private app's goes to its members alone; a server of the console alone gives none", { timeout: 60_000 }, async () => {
  const MEMBER_USER = fromHex("67".repeat(32), 32);
  // A public app: a stranger's wallet asks with no proof, and is given the spec its server signed.
  const open = await named({ spec: accessSpec() });
  try {
    const user = await wallet(open.relay, 0x91, serverAddress, [serverKey]);
    await user.sendAsk(user.ask());
    await user.until(() => user.specs().length === 1, 8_000);
    const [given] = user.specs();
    assert.equal(given.cert, null);
    assert.equal(namedChatSpecProblem(given.spec, "access", [serverKey]), null, "a spec the named key signed, which a wallet takes");
    assert.equal(given.spec.spec.version, 2);
    // Asked again within the hour: nothing more, said once in the log, never who asked.
    await user.sendAsk(user.ask());
    await until(() => open.events.some((e) => e.event === "chat_ask_dropped" && e.reason === "repeated"), "the second ask dropped");
    assert.equal(user.specs().length, 1);
    assert.equal(open.events.filter((e) => e.event === "chat_ask_answered").length, 1);
    assert.ok(open.events.every((e) => !JSON.stringify(e).includes(user.key) && !JSON.stringify(e).includes(user.address)), "the log names nobody");
    // Another app's ask is dropped for its name.
    await user.sendAsk(user.ask(null, { slug: "other_app" }));
    await until(() => open.events.some((e) => e.event === "chat_ask_dropped" && e.reason === "slug"), "another app's ask dropped");
    // The user then asks by the spec's command, as a pseudonym: answered by the app's own handler.
    open.server.command("key", () => card().text("Your key: 1234"));
    const request = user.request("key");
    await user.send(request);
    await user.until(() => user.answers(request.request.id).length === 1, 8_000);
    assert.equal(user.problem(user.answers(request.request.id)[0], given.spec.spec, [serverKey]), null, "the answer a wallet shows");
  } finally {
    await open.close();
  }

  // A private app: a stranger is given nothing; its member, by its proof, is given the spec.
  const members = [{ account: `0x${accountOf(DEV)}`, roles: ROLES.developer }, { account: `0x${accountOf(MEMBER_USER)}`, roles: ROLES.user }];
  const closed = await named({ spec: accessSpec() }, { app: () => opened({ members, open: false }), known: [OWNER, DEV, MEMBER_USER] });
  try {
    const stranger = await wallet(closed.relay, 0x92, serverAddress, [serverKey]);
    await stranger.sendAsk(stranger.ask());
    await until(() => closed.events.some((e) => e.event === "chat_ask_dropped" && e.reason === "member:missing"), "a stranger's ask refused");
    const member = await wallet(closed.relay, 0x93, serverAddress, [serverKey]);
    await member.sendAsk(member.ask(MEMBER_USER));
    await member.until(() => member.specs().length === 1, 8_000);
    assert.equal(stranger.specs().length, 0, "a private app's spec goes to its members alone");
  } finally {
    await closed.close();
  }

  // A server that serves the console alone has no spec: an ask is answered with nothing.
  const consoleOnly = await named();
  try {
    const user = await wallet(consoleOnly.relay, 0x94, serverAddress, [serverKey]);
    await user.sendAsk(user.ask());
    await until(() => consoleOnly.events.some((e) => e.event === "chat_ask_dropped" && e.reason === "console_alone"), "the console's server answers no ask");
    assert.equal(user.specs().length, 0);
  } finally {
    await consoleOnly.close();
  }
});
