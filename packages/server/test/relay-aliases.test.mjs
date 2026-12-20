// A relay client that speaks as users' keys in apps too (Saltix 09-relay §3, §13.4: grain aliases with their apps), on a
// development relay: each registered with its app on the connection and again on the next, a frame for one opened by its
// own keys and taken off its own mailbox, a frame sent as one, one let go, an alias the relay refuses, and a send as an
// address that is no alias of the client refused before anything is written.
import test from "node:test";
import assert from "node:assert/strict";
import { ed25519 } from "@noble/curves/ed25519";
import { RelayClient, accountId, derive, encodeAddress } from "../dist/index.js";
import { createDevRelay } from "../dist/dev.js";

const quiet = { log: () => {} };
const NETWORK = "devnet";

/** Until `found()` gives something, five seconds at the most: a failure names what was waited for. */
async function until(what, found) {
  const deadline = Date.now() + 5_000;
  for (;;) {
    const got = found();
    if (got) return got;
    if (Date.now() > deadline) throw new Error(`waited for ${what}`);
    await new Promise((r) => setTimeout(r, 10));
  }
}

const keyOf = (n) => new Uint8Array(32).fill(n);
const addressOf = (secret) => encodeAddress(NETWORK, accountId(ed25519.getPublicKey(secret)));
/** A user's key in an app, as a wallet derives one: its secret and its messaging secret. */
const userIn = (n, app) => ({ secret: keyOf(n), messagingSecret: derive("Saltix grain messaging key v1", keyOf(n), new TextEncoder().encode(app)), app });

async function clients(t) {
  const relay = await createDevRelay();
  const endpoints = [relay.endpoint()];
  const server = await RelayClient.connect({ endpoints, secret: keyOf(0x51), network: NETWORK, ...quiet });
  const agent = await RelayClient.connect({ endpoints, secret: keyOf(0x61), network: NETWORK, timeoutMs: 3_000, ...quiet });
  t.after(async () => {
    server.close();
    agent.close();
    await relay.close();
  });
  const heard = { server: [], agent: [], standings: [] };
  server.on("frame", (f) => heard.server.push(f));
  agent.on("frame", (f) => heard.agent.push(f));
  agent.on("alias", (s) => heard.standings.push(s));
  return { relay, server, agent, heard };
}

test("an alias is registered with its app, written to and written as, each frame by its own keys", async (t) => {
  const { relay, server, agent, heard } = await clients(t);
  const mill = userIn(0x71, "mill_shop.1");
  const alias = agent.alias(mill);
  assert.equal(alias, addressOf(mill.secret));
  await until("the alias held", () => heard.standings.find((s) => s.address === alias && s.held));
  const registered = relay.sent.find((f) => f.type === "register_alias");
  assert.equal(registered.grain, true);
  assert.equal(registered.app, "mill_shop.1");

  // Written as the alias: the frame's sender is the alias, sealed by its own messaging key.
  await agent.send(server.address, new TextEncoder().encode("a sack of rye"), { as: alias, keep: true });
  const got = await until("the server's frame", () => heard.server.find((f) => f.from === alias));
  assert.equal(new TextDecoder().decode(got.payload), "a sack of rye");
  assert.equal(got.to, server.address);

  // Written to the alias: opened by its keys, and taken off its own mailbox by its own proof.
  await server.send(alias, new TextEncoder().encode("ready at noon"), { keep: true });
  const back = await until("the alias's frame", () => heard.agent.find((f) => f.to === alias));
  assert.equal(new TextDecoder().decode(back.payload), "ready at noon");
  assert.equal(back.from, server.address);
  await until("the alias's mailbox emptied", () => (relay.mailboxes.get(alias)?.size ?? 0) === 0);
  const acked = relay.sent.find((f) => f.type === "message_ack" && f.from === alias);
  assert.ok(acked, "acknowledged as the alias");

  // The client's own address goes on beside it.
  await server.send(agent.address, new TextEncoder().encode("to the agent itself"), { keep: true });
  const own = await until("the agent's own frame", () => heard.agent.find((f) => f.to === agent.address));
  assert.equal(new TextDecoder().decode(own.payload), "to the agent itself");
});

test("an alias is the client's to hold: registered again on the next connection, let go by unalias", async (t) => {
  const { relay, server, agent, heard } = await clients(t);
  const alias = agent.alias(userIn(0x72, "bakery_no5.2"));
  await until("the alias held", () => heard.standings.some((s) => s.address === alias && s.held));
  relay.kick(agent.address);
  await until("the alias held again", () => relay.sent.filter((f) => f.type === "register_alias").length === 2 && heard.standings.filter((s) => s.held).length === 2);
  await server.send(alias, new TextEncoder().encode("after the break"), { keep: true });
  await until("the frame after the break", () => heard.agent.find((f) => f.to === alias));

  agent.unalias(alias);
  await until("let go at the relay", () => relay.sent.some((f) => f.type === "unregister_alias" && f.aliasPubkey === alias));
  const before = heard.agent.length;
  await server.send(alias, new TextEncoder().encode("nobody listens"), { keep: true });
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(heard.agent.length, before, "a frame for an alias let go reaches the client no more");
  assert.equal(relay.mailboxes.get(alias)?.size, 1, "it waits in the alias's mailbox");
  await assert.rejects(agent.send(server.address, new Uint8Array([1]), { as: alias }), /not an alias/);
});

test("a send as an address that is no alias of the client is refused before anything is written, and so is one the relay refused", async (t) => {
  const { relay, server, agent, heard } = await clients(t);
  const sent = relay.sent.length;
  await assert.rejects(agent.send(server.address, new Uint8Array([1]), { as: addressOf(keyOf(0x73)) }), /not an alias/);
  assert.equal(relay.sent.length, sent);

  // A relay that refuses the alias: the send waits for nothing.
  const refused = agent.alias(userIn(0x74, "tides"));
  relay.refuseAliases = true;
  agent.unalias(refused);
  const again = agent.alias({ ...userIn(0x75, "tides") });
  await until("refused", () => heard.standings.find((s) => s.address === again && !s.held));
  assert.equal(heard.standings.find((s) => s.address === again && !s.held).detail, "refused");
  const began = Date.now();
  await assert.rejects(agent.send(server.address, new Uint8Array([1]), { as: again }), /holds no such alias.*refused/);
  assert.ok(Date.now() - began < 1_000, "a refusal is said at once, not past the wait");
});
