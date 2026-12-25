// Writing to users through the relays: records of vectors/relay-v1.json byte for byte, notifications of
// vectors/grains-v1.json, sealed frames, and the client against a relay that checks what it gets.
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer } from "node:https";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { WebSocket, WebSocketServer } from "ws";
import { ed25519 } from "@noble/curves/ed25519";
import { x25519 } from "@noble/curves/ed25519";
import {
  fromHex, toHex, accountId, encodeAddress, derive, signKeyBinding, encodeKeyBinding, signAddressRecord, encodeAddressRecord, decodeAddressRecord, recordProblem, messagingKeyOf, signMailboxAck, toBase64Url, fromBase64Url, messagingPublic, sealFrame, openFrame, serverMessagingSecret, encodeNotification, notificationMessage, signNotification, decodeNotification, notificationProblem, RelayClient, usableEndpoint, relaysOfNode, signRelayTicket, readTicket, TICKETS, Writer, concat, policyOf, signManagedBinding, signManagedRecord, encodeManagedRecord, managedSignerOf, signersOf, accountProfileIssuedAt, signAccountProfile,
} from "../dist/index.js";
import { scratch } from "../../../scripts/scratch.mjs";
import { goldenVectors } from "../../../scripts/vectors.mjs";

const relayVectors = goldenVectors("relay-v1.json").vectors;
const grains = goldenVectors("grains-v1.json");
const of = (kind) => relayVectors.filter((v) => v.kind === kind);

test("key bindings, address records and mailbox acks are the node's", () => {
  for (const v of of("key_binding")) {
    const b = signKeyBinding(fromHex(v.account_private_key_hex, 32), fromHex(v.messaging_key_hex, 32), v.issued_at, v.key_epoch, v.devices_after);
    assert.equal(toHex(b.accountKey), v.account_key_hex);
    assert.equal(toHex(b.signature), v.signature_hex, v.name);
    assert.equal(toHex(encodeKeyBinding(b)), v.encoded_hex, v.name);
    assert.equal(encodeAddress("devnet", accountId(b.accountKey)), v.address);
  }
  for (const v of of("address_record")) {
    const record = decodeAddressRecord(fromBase64Url(v.record_b64));
    assert.equal(toHex(encodeAddressRecord(record)), v.encoded_hex, v.name);
    assert.equal(toHex(record.signature), v.signature_hex);
    assert.equal(recordProblem(record, v.issued_at), null, v.name);
    assert.equal(recordProblem({ ...record, issuedAt: record.issuedAt + 1 }, v.issued_at), "signature", "a changed record");
    assert.equal(recordProblem(record, v.issued_at - 11 * 60_000), "future");
    if (v.device_hex === null) {
      // Signed by the account key itself — how a server registers: Ed25519 signs the same bytes again.
      const again = signAddressRecord(fromHex(v.signer_private_key_hex, 32), record.key, record.relay, record.nonce, record.issuedAt);
      assert.equal(toBase64Url(encodeAddressRecord(again)), v.record_b64.replace(/=+$/, ""));
    } else {
      assert.equal(recordProblem({ ...record, device: { ...record.device, expiresAt: record.device.expiresAt + 1 } }, v.issued_at), "device");
      assert.equal(recordProblem(record, record.device.expiresAt), "device", "an expired certificate");
      // A device cannot bind another messaging key: only the account key signs bindings.
      const forged = { ...record, key: { ...record.key, messagingKey: new Uint8Array(32).fill(0x66) } };
      const body = encodeAddressRecord(forged).subarray(0, -64);
      const bySigner = ed25519.sign(derive("Salarium address record v1", body), fromHex(v.signer_private_key_hex, 32));
      assert.equal(recordProblem({ ...forged, signature: bySigner }, v.issued_at), "binding");
    }
  }
  for (const v of of("mailbox_ack").filter((v) => v.device_hex === null)) {
    const proof = signMailboxAck(fromHex(v.signer_private_key_hex, 32), v.msg_id, v.at);
    assert.equal(toBase64Url(proof), v.proof_b64.replace(/=+$/, ""), v.name);
  }
});

test("a messaging key is taken only from a record that checks and names the address", () => {
  const v = of("address_record").find((v) => v.device_hex === null);
  const binding = of("key_binding")[0];
  const at = v.issued_at;
  assert.equal(toHex(messagingKeyOf(binding.address, v.record_b64, at, "devnet")), binding.messaging_key_hex);
  assert.equal(messagingKeyOf(binding.address, v.record_b64, at, "testnet"), null, "another network's address");
  const other = encodeAddress("devnet", accountId(ed25519.getPublicKey(new Uint8Array(32).fill(7))));
  assert.equal(messagingKeyOf(other, v.record_b64, at), null, "another address's record");
  const bytes = fromBase64Url(v.record_b64);
  bytes[40] ^= 1;
  assert.equal(messagingKeyOf(binding.address, toBase64Url(bytes), at), null, "a forged messaging key");
  assert.equal(messagingKeyOf(binding.address, null, at), null);
  assert.equal(messagingKeyOf(binding.address, "not base64!", at), null);
});

test("notifications are the node's, by the owner, a certified server key and a registered one", () => {
  const n = grains.notifications;
  const inv = grains.invoices;
  assert.deepEqual(n.cases.map((c) => c.name), ["by-owner", "by-server-key", "by-registered-key"]);
  for (const c of n.cases) {
    const { notification, cert, signature } = decodeNotification(fromHex(c.signed_borsh));
    assert.equal(toHex(encodeNotification(notification)), c.borsh, c.name);
    assert.equal(toHex(notificationMessage(notification, n.genesis_hash)), c.message);
    // The registered key signs with no certificate, as the owner key does (24-app-studio §2).
    const secret = cert || c.name === "by-registered-key" ? fromHex(inv.server_secret, 32) : fromHex(grains.owner_secret, 32);
    assert.equal(toHex(signNotification(notification, secret, n.genesis_hash, cert ?? undefined)), c.signed_borsh, c.name);
    const bytes = fromHex(c.signed_borsh);
    assert.equal(notificationProblem(bytes, "chess", { ed25519: inv.owner_key }, n.genesis_hash, n.now, n.registered_servers), null, c.name);
    if (c.name === "by-registered-key") {
      assert.equal(notificationProblem(bytes, "chess", { ed25519: inv.owner_key }, n.genesis_hash, n.now), "signature", "a key the registry does not name");
      assert.equal(notificationProblem(bytes, "chess", { ed25519: inv.owner_key }, n.genesis_hash, n.now, ["77".repeat(32)]), "signature", "removed");
      continue;
    }
    assert.equal(notificationProblem(bytes, "go-game", { ed25519: inv.owner_key }, n.genesis_hash, n.now), "grain");
    assert.equal(notificationProblem(bytes, "chess", { ed25519: inv.owner_key }, "00".repeat(32), n.now), "signature");
    assert.equal(notificationProblem(bytes, "chess", { ed25519: inv.owner_key }, n.genesis_hash, notification.at + 7 * 86_400_000 + 1), "time");
    assert.equal(notificationProblem(bytes, "chess", { ed25519: inv.owner_key }, n.genesis_hash, notification.at - 5 * 60_000 - 1), "time");
    if (cert) assert.equal(notificationProblem(bytes, "chess", { ed25519: inv.owner_key }, n.genesis_hash, cert.expires_at), "cert");
    assert.equal(signature.length, 128);
  }
  assert.equal(notificationProblem(Uint8Array.of(1, 2), "chess", { ed25519: inv.owner_key }, n.genesis_hash, n.now), "malformed");
  const base = { slug: "chess", title: "Hi", body: "", at: 1 };
  assert.throws(() => encodeNotification({ ...base, title: "" }), /title/);
  assert.throws(() => encodeNotification({ ...base, title: "x".repeat(65) }), /title/);
  assert.doesNotThrow(() => encodeNotification({ ...base, title: "\u{1F600}".repeat(64) }), "64 characters, not bytes");
  assert.throws(() => encodeNotification({ ...base, body: "a\nb" }), /body/);
  assert.throws(() => encodeNotification({ ...base, start: "a b" }), /start/);
});

test("frames open only for their recipient, from their sender", () => {
  const a = serverMessagingSecret(new Uint8Array(32).fill(1));
  const b = new Uint8Array(32).fill(2);
  assert.equal(toHex(messagingPublic(b)), toHex(x25519.getPublicKey(b)), "X25519 as noble has it");
  const sealed = sealFrame(new TextEncoder().encode("e2e4"), messagingPublic(b), a);
  assert.equal(sealed.length, 24 + 16 + 4);
  assert.equal(new TextDecoder().decode(openFrame(sealed, messagingPublic(a), b)), "e2e4");
  assert.equal(openFrame(sealed, messagingPublic(b), b), null, "another sender");
  assert.equal(openFrame(sealed, messagingPublic(a), a), null, "another recipient");
  assert.equal(openFrame(sealed.subarray(0, 39), messagingPublic(a), b), null);
  assert.notEqual(toHex(sealFrame(Uint8Array.of(1), messagingPublic(b), a)), toHex(sealFrame(Uint8Array.of(1), messagingPublic(b), a)), "fresh nonces");
  assert.equal(toHex(serverMessagingSecret(new Uint8Array(32).fill(1))), toHex(derive("Salarium grain server messaging key v1", new Uint8Array(32).fill(1))));
});

/** A relay that checks registrations like the node does and records what clients send; `answers` are a test's own
 *  answers to a type of frame, each handed the connection and the frame — a registration's true where it answered —;
 *  `clock` is how far its clock is from this computer's, `hello` what it says of itself in its true words' place. */
async function fakeRelay({ network = "devnet", https, answers = {}, clock = 0, hello = {} } = {}) {
  const relayKey = new Uint8Array(32).fill(9);
  const records = new Map();
  /** Managed addresses' records and logs, base64url, by address. */
  const managed = new Map();
  const sent = [];
  const awaited = [];
  const clients = new Set();
  const wss = https ? new WebSocketServer({ server: https }) : new WebSocketServer({ port: 0, host: "127.0.0.1" });
  if (!https) await new Promise((r) => wss.once("listening", r));
  wss.on("connection", (ws) => {
    const nonce = new Uint8Array(16).fill(Math.floor(Math.random() * 255));
    const sts = Date.now() + clock;
    ws.send(JSON.stringify({ type: "hello", nonce: toBase64Url(nonce), sts, relay: toBase64Url(relayKey), network, prices: { frame: "1", file_mib: "1", turn_kib: "1" }, ...hello }));
    ws.on("message", (data) => {
      const f = JSON.parse(data.toString());
      sent.push(f);
      for (const w of awaited.filter((w) => w.type === f.type)) {
        awaited.splice(awaited.indexOf(w), 1);
        w.resolve(f);
      }
      if (f.type === "register") {
        if (answers.register?.(ws, f)) return;
        const r = decodeAddressRecord(fromBase64Url(f.record));
        const ok = recordProblem(r, Date.now() + clock) === null && toHex(r.relay) === toHex(relayKey) && toHex(r.nonce) === toHex(nonce) &&
          Math.abs(r.issuedAt - sts) <= 600_000 && r.device === null;
        if (!ok) return ws.send(JSON.stringify({ type: "error", message: "auth_failed", detail: "invalid" }));
        const address = encodeAddress(network, accountId(r.key.accountKey));
        records.set(address, f.record);
        ws.address = address;
        clients.add(ws);
        ws.send(JSON.stringify({ type: "registered", pubkey: address, keyEpoch: 0, turn: null }));
      } else if (f.type === "get_key") {
        // A managed address's record and log, as the node's relay hands them out (09-relay §1.4); a plain record otherwise.
        const m = managed.get(f.pubkey);
        if (m) ws.send(JSON.stringify({ type: "key_response", pubkey: f.pubkey, record: null, encryptKey: null, managed: m.record, log: m.log }));
        else ws.send(JSON.stringify({ type: "key_response", pubkey: f.pubkey, record: records.get(f.pubkey) ?? null, encryptKey: null }));
      } else answers[f.type]?.(ws, f);
    });
  });
  const port = () => (https ? https.address().port : wss.address().port);
  return {
    url: () => `${https ? "wss" : "ws"}://127.0.0.1:${port()}`,
    sent, records, managed, relayKey,
    /** The next frame of `type` a client sends. */
    next: (type) => new Promise((resolve) => awaited.push({ type, resolve })),
    /** A user's wallet: its record known to the relay, its frames delivered. */
    user(seed) {
      const secret = new Uint8Array(32).fill(seed);
      const messaging = new Uint8Array(32).fill(seed + 1);
      const binding = signKeyBinding(secret, messagingPublic(messaging), Date.now());
      const record = signAddressRecord(secret, binding, relayKey, new Uint8Array(16), Date.now());
      const address = encodeAddress(network, accountId(binding.accountKey));
      records.set(address, toBase64Url(encodeAddressRecord(record)));
      return { address, secret, messaging };
    },
    deliver(frame) {
      for (const ws of clients) if (ws.address === frame.to) ws.send(JSON.stringify(frame));
    },
    /** `text` to every client as it is, whether it is a frame or not. */
    say(text) {
      for (const ws of clients) ws.send(text);
    },
    /** End every connection of `address`, as a relay that restarts does. */
    kick(address) {
      for (const ws of clients) if (ws.address === address) ws.terminate();
    },
    close: () => new Promise((r) => { for (const ws of clients) ws.terminate(); wss.close(() => r()); https?.close(); }),
  };
}

const quiet = { log: () => {} };

/** A connection that must not happen: the error it failed with (a client that connected anyway is closed). */
async function refused(options) {
  let client;
  try {
    client = await RelayClient.connect({ ...options, ...quiet });
  } catch (e) {
    return e;
  }
  client.close();
  assert.fail("connected");
}

test("a server registers, seals frames to users and hears theirs", async () => {
  const relay = await fakeRelay();
  const secret = new Uint8Array(32).fill(0x63);
  const client = await RelayClient.connect({ endpoints: [{ url: relay.url(), cert_sha256: null }], secret, network: "devnet", ...quiet });
  try {
    assert.equal(client.address, encodeAddress("devnet", accountId(ed25519.getPublicKey(secret))));
    assert.ok(relay.records.has(client.address), "registered with a record it signed itself");
    const user = relay.user(0x41);

    let arrived = relay.next("message");
    await client.send(user.address, new TextEncoder().encode("your move"));
    const live = await arrived;
    assert.equal(live.to, user.address);
    assert.equal(live.ephemeral, true);
    const serverKey = messagingPublic(serverMessagingSecret(secret));
    assert.equal(new TextDecoder().decode(openFrame(fromBase64Url(live.payload), serverKey, user.messaging)), "your move");

    const note = signNotification({ slug: "chess", title: "Your move", body: "", start: "g-1", at: Date.now() }, secret, "5a".repeat(32));
    arrived = relay.next("message");
    await client.notify(user.address, note);
    const kept = await arrived;
    assert.equal(kept.ephemeral, undefined, "kept for the mailbox");
    assert.equal(toHex(openFrame(fromBase64Url(kept.payload), serverKey, user.messaging)), toHex(note));

    await assert.rejects(client.send(encodeAddress("devnet", new Uint8Array(20).fill(5)), Uint8Array.of(1)), /no messaging key/);
    await assert.rejects(client.send(user.address, new Uint8Array(49_113)), /too large/);
    await client.send(user.address, new Uint8Array(48_000));

    // A user's kept frame: opened, handed over, and taken off the server's mailbox with a signed proof.
    const acked = relay.next("message_ack");
    const heard = new Promise((r) => client.once("frame", r));
    const sealed = sealFrame(new TextEncoder().encode("e7e5"), serverKey, user.messaging);
    relay.deliver({ type: "message", to: client.address, from: user.address, payload: toBase64Url(sealed), msgId: "m-9", sts: Date.now() });
    const frame = await heard;
    assert.equal(frame.from, user.address);
    assert.equal(new TextDecoder().decode(frame.payload), "e7e5");
    assert.equal(frame.kept, true);
    const ack = await acked;
    assert.equal(ack.to, user.address);
    assert.equal(ack.msgId, "m-9");
    const proof = fromBase64Url(ack.proof);
    const body = proof.subarray(0, proof.length - 64);
    assert.ok(ed25519.verify(proof.subarray(proof.length - 64), derive("Salarium mailbox ack v1", body), ed25519.getPublicKey(secret)));
  } finally {
    client.close();
    await relay.close();
  }
});

/** Wait until `seen()` holds, at most `ms`: a wait that fails names what it waited for. */
async function until(seen, what, ms = 8_000) {
  const end = Date.now() + ms;
  while (!seen()) {
    if (Date.now() > end) assert.fail(`waited ${ms} ms for ${what}`);
    await new Promise((r) => setTimeout(r, 10));
  }
}

/** `promise`, or a failure that names it where it does not settle within `ms`. */
function within(promise, what, ms = 8_000) {
  let timer;
  const late = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`waited ${ms} ms for ${what}`)), ms); });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

/** What a client logged, by event. */
function journal() {
  const events = [];
  return { events, log: (_level, event, meta) => events.push({ event, ...meta }), of: (event) => events.filter((e) => e.event === event) };
}

test("an app's server asks its relay to serve and is ready once the relay says it does; a refused frame comes again by its id", { timeout: 60_000 }, async () => {
  // The relay as 09-relay 13.4 has it: it answers app_serve by its own read of the app's keys — here after a
  // moment, as a read takes one — and refuses a frame while it reads them, naming it.
  const refuse = { next: 0 };
  const asked = [];
  const relay = await fakeRelay({
    answers: {
      app_serve: (ws, f) => {
        asked.push(f.app);
        setTimeout(() => ws.send(JSON.stringify({ type: "app_serving", app: f.app })), 150);
      },
      message: (ws, f) => {
        if (refuse.next-- > 0) ws.send(JSON.stringify({ type: "error", message: "app_pending", detail: "message", msgId: f.msgId }));
      },
    },
  });
  const secret = new Uint8Array(32).fill(0x63);
  const said = journal();
  const connecting = RelayClient.connect({ endpoints: [{ url: relay.url(), cert_sha256: null }], secret, network: "devnet", app: "tides", log: said.log });
  let client = null;
  void connecting.then((c) => (client = c));
  await within(relay.next("app_serve"), "the client's app_serve");
  assert.equal(client, null, "registered, and not ready: the relay has not said it serves");
  client = await within(connecting, "the relay's app_serving");
  try {
    assert.deepEqual(asked, ["tides"]);
    assert.deepEqual(relay.sent.map((f) => f.type).slice(0, 2), ["register", "app_serve"]);
    assert.equal(said.of("relay_serving").length, 1);
    const user = relay.user(0x41);

    // A frame the relay refuses while it reads the keys is sent again, the same frame, a second on — once for each
    // refusal that names it.
    refuse.next = 1;
    const messages = () => relay.sent.filter((f) => f.type === "message");
    await client.send(user.address, new TextEncoder().encode("one"), { keep: true });
    await until(() => messages().length === 1, "the frame sent");
    const before = Date.now();
    await until(() => messages().length === 2, "the refused frame sent again");
    assert.deepEqual(messages()[1], messages()[0], "the frame the refusal named, as it was");
    assert.ok(Date.now() - before >= 800, "a second on, not at once");
    // A refusal that names a frame this connection did not send, or none, sends nothing again and is said.
    const lost = new Promise((r) => client.once("relayError", r));
    relay.deliver({ type: "error", message: "app_pending", detail: "message", msgId: "not-mine", to: client.address });
    assert.deepEqual(await within(lost, "the lost refusal's event"), { message: "app_pending", detail: "lost" });
    assert.equal(messages().length, 2);

    // The mailbox handed over twice — as the connection registered, and as it began to serve — hands a frame on once.
    const serverKey = messagingPublic(serverMessagingSecret(secret));
    const kept = (id, text) => ({ type: "message", to: client.address, from: user.address, payload: toBase64Url(sealFrame(new TextEncoder().encode(text), serverKey, user.messaging)), msgId: id, sts: Date.now() });
    const heard = [];
    client.on("frame", (frame) => heard.push(new TextDecoder().decode(frame.payload)));
    const acks = () => relay.sent.filter((f) => f.type === "message_ack").map((f) => f.msgId);
    relay.deliver(kept("m-1", "hello"));
    relay.deliver(kept("m-1", "hello"));
    relay.deliver(kept("m-2", "again"));
    await until(() => acks().length === 2, "both frames acknowledged");
    assert.deepEqual(heard, ["hello", "again"]);
    assert.deepEqual(acks(), ["m-1", "m-2"]);

    // Its connection lost, it registers anew and asks to serve again; a frame not acknowledged there comes again.
    relay.kick(client.address);
    await until(() => asked.length === 2, "the client's app_serve on its new connection");
    await within(client.ready(), "the client serving again");
    assert.deepEqual(asked, ["tides", "tides"]);
    relay.deliver(kept("m-1", "hello"));
    await until(() => acks().length === 3, "the frame handed on again");
    assert.deepEqual(heard, ["hello", "again", "hello"]);
  } finally {
    client.close();
    await relay.close();
  }
});

test("a key its relay does not take for the app's server is not ready, and a connection that serves no more is made anew", { timeout: 60_000 }, async () => {
  // Not named: the connection is given up, counted with the relays that failed, and nothing is sent as a person.
  const refusing = await fakeRelay({ answers: { app_serve: (ws, f) => ws.send(JSON.stringify({ type: "app_refused", app: f.app, detail: "not_named" })) } });
  const said = journal();
  await assert.rejects(
    RelayClient.connect({ endpoints: [{ url: refusing.url(), cert_sha256: null }], secret: new Uint8Array(32).fill(0x63), network: "devnet", app: "tides", timeoutMs: 900, log: said.log }),
    /said this key serves the app in time/,
  );
  assert.equal(said.of("relay_not_serving")[0].detail, "not_named");
  assert.ok(said.of("relay_failed").some((e) => /does not take this key for the app's server: not_named/.test(e.reason)));
  assert.equal(refusing.sent.filter((f) => f.type === "message").length, 0);
  await refusing.close();

  // Could not read: asked again of the same relay, on the same connection; then it serves. Told later that the app
  // names its key no more, it leaves the connection and registers anew — which is what gathers its mailbox.
  let asks = 0;
  const relay = await fakeRelay({
    answers: {
      app_serve: (ws, f) => ws.send(JSON.stringify(++asks === 1 ? { type: "app_refused", app: f.app, detail: "unavailable" } : { type: "app_serving", app: f.app })),
    },
  });
  const secret = new Uint8Array(32).fill(0x64);
  const journalled = journal();
  const client = await RelayClient.connect({ endpoints: [{ url: relay.url(), cert_sha256: null }], secret, network: "devnet", app: "tides", timeoutMs: 8_000, log: journalled.log });
  try {
    assert.equal(asks, 2);
    assert.equal(relay.sent.filter((f) => f.type === "register").length, 1, "asked again on the connection it had");
    const lost = new Promise((r) => client.once("serving", r));
    relay.deliver({ type: "app_refused", app: "tides", detail: "not_named", to: client.address });
    assert.equal(await within(lost, "the client told it serves no more"), false);
    await until(() => asks === 3, "its registration anew and its asking again", 40_000);
    await within(client.ready(), "the client serving again");
    assert.equal(relay.sent.filter((f) => f.type === "register").length, 2);
    // Typing is a frame the gate holds: said only while the connection serves.
    client.typing(relay.user(0x41).address, true);
    await until(() => relay.sent.some((f) => f.type === "typing" && f.typing === true), "the typing frame");
  } finally {
    client.close();
    await relay.close();
  }
});

test("frames that come before anybody listens are held, in their order, for the first who does", { timeout: 60_000 }, async () => {
  // A relay hands a mailbox over the moment a connection registers, and whoever made the connection may still be
  // reading what it needs before it listens (a chat server, its app of the chain): nothing is handed to nobody.
  const relay = await fakeRelay();
  const secret = new Uint8Array(32).fill(0x69);
  const client = await RelayClient.connect({ endpoints: [{ url: relay.url(), cert_sha256: null }], secret, network: "devnet", ackKept: "by_handler", ...quiet });
  try {
    const user = relay.user(0x41);
    const serverKey = messagingPublic(serverMessagingSecret(secret));
    const frame = (id, text) => ({
      type: "message", to: client.address, from: user.address, payload: toBase64Url(sealFrame(new TextEncoder().encode(text), serverKey, user.messaging)),
      ...(id === null ? { ephemeral: true } : { msgId: id }), sts: Date.now(),
    });
    const acks = () => relay.sent.filter((f) => f.type === "message_ack").map((f) => f.msgId);
    relay.deliver(frame("m-1", "one"));
    relay.deliver(frame(null, "live"));
    relay.deliver(frame("m-2", "two"));
    relay.deliver(frame("m-1", "one"));
    // Opened, and handed to nobody yet: nothing is acknowledged for a handler that has not seen it.
    await until(() => relay.sent.filter((f) => f.type === "get_key").length === 1, "the sender's key asked for");
    await new Promise((r) => setTimeout(r, 200));
    assert.deepEqual(acks(), []);

    // A listener that takes one frame and leaves gets the first; the rest wait for the next, in their order, once.
    const first = await within(new Promise((r) => client.once("frame", r)), "the first frame held");
    assert.equal(new TextDecoder().decode(first.payload), "one");
    await new Promise((r) => setTimeout(r, 50));
    const heard = [];
    client.on("frame", (f) => { heard.push(new TextDecoder().decode(f.payload)); f.ack(); });
    await until(() => heard.length === 2, "the frames held handed on");
    assert.deepEqual(heard, ["live", "two"]);
    first.ack();
    await until(() => acks().length === 2, "the kept frames acknowledged by their handler");
    assert.deepEqual(acks().sort(), ["m-1", "m-2"]);
    // From then on a frame is handed on as it comes.
    relay.deliver(frame("m-3", "three"));
    await until(() => heard.length === 3, "a frame that comes while somebody listens");
    assert.equal(heard[2], "three");

    // A connection made anew is handed its mailbox again: what the old one held of it is held no more, so that a
    // kept frame nobody had listened for is handed on once.
    client.removeAllListeners("frame");
    relay.deliver(frame("m-4", "four"));
    await new Promise((r) => setTimeout(r, 200));
    relay.kick(client.address);
    await until(() => relay.sent.filter((f) => f.type === "register").length === 2, "the registration anew");
    await within(client.ready(), "the client registered again");
    relay.deliver(frame("m-4", "four"));
    await new Promise((r) => setTimeout(r, 200));
    const again = [];
    client.on("frame", (f) => again.push(new TextDecoder().decode(f.payload)));
    await until(() => again.length >= 1, "the frame of the new connection");
    await new Promise((r) => setTimeout(r, 100));
    assert.deepEqual(again, ["four"]);
  } finally {
    client.close();
    await relay.close();
  }
});

test("an app's server speaks the protocol's own frames: app_serve, each of its answers, and the refusal that names a frame", { timeout: 60_000 }, async () => {
  // vectors/app-chat-gate-v1.json (09-relay 13.4): what a server asks, what a relay answers, and what a relay says
  // of a frame while it reads the app's keys. The relay here answers with the vectors' frames as they are.
  const gate = goldenVectors("app-chat-gate-v1.json");
  const endpointOf = (relay) => [{ url: relay.url(), cert_sha256: null }];
  const secret = new Uint8Array(32).fill(0x66);

  // Asked as the vectors ask, and ready on the vectors' answer.
  const pending = { next: null };
  const relay = await fakeRelay({
    answers: {
      app_serve: (ws) => ws.send(JSON.stringify(gate.serve.serving)),
      message: (ws, f) => {
        if (pending.next === null) return;
        const refusal = pending.next(f);
        pending.next = null;
        ws.send(JSON.stringify(refusal));
      },
    },
  });
  const client = await within(RelayClient.connect({ endpoints: endpointOf(relay), secret, network: "devnet", app: gate.app, ...quiet }), "the vectors' app_serving");
  try {
    assert.deepEqual(relay.sent.find((f) => f.type === "app_serve"), gate.serve.asks);
    // The refusal of a server's frame, as the vectors write it, names the frame by its id: that frame comes again.
    const user = relay.user(0x41);
    const messages = () => relay.sent.filter((f) => f.type === "message");
    assert.deepEqual(Object.keys(gate.pending.a_servers).sort(), ["detail", "message", "msgId", "type"]);
    pending.next = (f) => ({ ...gate.pending.a_servers, msgId: f.msgId });
    await client.send(user.address, new TextEncoder().encode("one"), { keep: true });
    await until(() => messages().length === 2, "the frame the refusal named, sent again");
    assert.deepEqual(messages()[1], messages()[0]);
    // The refusal of a frame that carries no id names none: nothing is sent again, and it is said.
    const lost = new Promise((r) => client.once("relayError", r));
    relay.deliver({ ...gate.pending.of_a_frame_with_no_id, to: client.address });
    assert.deepEqual(await within(lost, "the refusal that names no frame"), { message: gate.pending.message, detail: "lost" });
    assert.equal(messages().length, 2);
  } finally {
    client.close();
    await relay.close();
  }

  // Each refusal the vectors hold: the app names no such key, or the frame was no name — the connection is given
  // up —; the relay's read answered nothing — the same connection asks again.
  assert.deepEqual(gate.serve.refused.map((frame) => frame.detail), ["not_named", "unavailable", "bad_frame"]);
  for (const refused of gate.serve.refused) {
    let asks = 0;
    const refusing = await fakeRelay({ answers: { app_serve: (ws) => ws.send(JSON.stringify(++asks === 1 ? refused : gate.serve.serving)) } });
    const said = journal();
    const connecting = RelayClient.connect({ endpoints: endpointOf(refusing), secret, network: "devnet", app: gate.app, timeoutMs: 12_000, log: said.log });
    try {
      if (refused.detail === "unavailable") {
        const again = await within(connecting, "the relay asked again", 15_000);
        again.close();
        assert.equal(refusing.sent.filter((f) => f.type === "register").length, 1, "on the connection it had");
      } else {
        await until(() => said.of("relay_failed").length > 0, `the connection given up on ${refused.detail}`);
        assert.match(said.of("relay_failed")[0].reason, new RegExp(`does not take this key for the app's server: ${refused.detail}`));
        (await within(connecting, "the next connection, which the relay takes", 15_000)).close();
        assert.equal(refusing.sent.filter((f) => f.type === "register").length, 2, "registered anew");
      }
      assert.equal(asks, 2);
      assert.deepEqual(said.of("relay_not_serving").map((e) => e.detail), [refused.detail]);
    } finally {
      await refusing.close();
    }
  }
});

test("the development relay answers app_serve in the protocol's own frames", { timeout: 60_000 }, async () => {
  const gate = goldenVectors("app-chat-gate-v1.json");
  const { createDevRelay } = await import("../../../scripts/dev-relay.mjs");
  const relay = await createDevRelay();
  const named = new Uint8Array(32).fill(0x67);
  relay.apps.set(gate.app, new Set([encodeAddress("devnet", accountId(ed25519.getPublicKey(named)))]));
  /** What the relay answers `asks`, sent on one connection registered as `secret`'s address, frame for frame. */
  const answersOf = async (secret, asks) => {
    const ws = new WebSocket(relay.endpoint().url);
    const answers = [];
    const registered = new Promise((resolve, reject) => {
      ws.on("error", reject);
      ws.on("message", (data) => {
        const f = JSON.parse(data.toString());
        if (f.type === "hello") {
          const binding = signKeyBinding(secret, messagingPublic(serverMessagingSecret(secret)), f.sts);
          const record = signAddressRecord(secret, binding, fromBase64Url(f.relay), fromBase64Url(f.nonce), f.sts);
          ws.send(JSON.stringify({ type: "register", record: toBase64Url(encodeAddressRecord(record)) }));
        } else if (f.type === "registered") resolve();
        else if (typeof f.type === "string" && f.type.startsWith("app_")) answers.push(f);
      });
    });
    try {
      await within(registered, "the registration");
      for (const frame of asks) ws.send(JSON.stringify(frame));
      await until(() => answers.length === asks.length, "the relay's answers");
      return answers;
    } finally {
      ws.terminate();
    }
  };
  try {
    assert.deepEqual(await answersOf(named, [gate.serve.asks]), [gate.serve.serving]);
    const [notNamed, , badFrame] = gate.serve.refused;
    assert.deepEqual(await answersOf(new Uint8Array(32).fill(0x68), [gate.serve.asks, { type: "app_serve", app: 5 }]), [notNamed, badFrame]);
  } finally {
    await relay.close();
  }
});

test("an answer that names another app admits nobody", { timeout: 60_000 }, async () => {
  // A relay that says it serves an app the connection did not ask for has said nothing of the one it did.
  const relay = await fakeRelay({ answers: { app_serve: (ws) => ws.send(JSON.stringify({ type: "app_serving", app: "other" })) } });
  const said = journal();
  await assert.rejects(
    RelayClient.connect({ endpoints: [{ url: relay.url(), cert_sha256: null }], secret: new Uint8Array(32).fill(0x6a), network: "devnet", app: "tides", timeoutMs: 900, log: said.log }),
    /said this key serves the app in time/,
  );
  assert.equal(said.of("relay_serving").length, 0);
  await relay.close();
});

test("a relay of a release that knows no app's server is left at once for the next", { timeout: 60_000 }, async () => {
  // What a relay answers a frame its release does not know (09-relay: `unsupported`, the frame's type its detail).
  const earlier = await fakeRelay({ answers: { app_serve: (ws) => ws.send(JSON.stringify({ type: "error", message: "unsupported", detail: "app_serve" })) } });
  const serving = await fakeRelay({ answers: { app_serve: (ws, f) => ws.send(JSON.stringify({ type: "app_serving", app: f.app })) } });
  const said = journal();
  const started = Date.now();
  const client = await within(
    RelayClient.connect({
      preferred: [{ url: earlier.url(), cert_sha256: null }], endpoints: [{ url: serving.url(), cert_sha256: null }],
      secret: new Uint8Array(32).fill(0x65), network: "devnet", app: "tides", timeoutMs: 8_000, log: said.log,
    }),
    "the second relay's app_serving",
  );
  try {
    assert.ok(Date.now() - started < 5_000, "not after the wait a silent relay is given");
    assert.equal(earlier.sent.filter((f) => f.type === "app_serve").length, 1, "asked once, and not again");
    assert.deepEqual(said.of("relay_not_serving").map((e) => e.detail), ["unsupported"]);
    assert.ok(said.of("relay_failed").some((e) => /takes no app's server/.test(e.reason)));
    assert.equal(said.of("relay_serving").length, 1);
  } finally {
    client.close();
    await earlier.close();
    await serving.close();
  }
});

test("a relay of another network, or one that is not the pinned one, is not used", async () => {
  const other = await fakeRelay({ network: "testnet" });
  assert.match((await refused({ endpoints: [{ url: other.url(), cert_sha256: null }], secret: new Uint8Array(32).fill(1), network: "devnet", timeoutMs: 800 })).message, /in time/);
  await other.close();
  // ws:// only on loopback: a remote plain endpoint is never dialed.
  assert.match((await refused({ endpoints: [{ url: "ws://192.0.2.1:30335", cert_sha256: null }], secret: new Uint8Array(32).fill(1), network: "devnet", timeoutMs: 300 })).message, /in time/);
});

test("a server's own node names its relays by relay_tickets, each ticket read here: never relay_list", async () => {
  const { createServer: httpServer } = await import("node:http");
  const genesis = "5a".repeat(32);
  const now = 1_800_000_000_000;
  const ticket = (n, options = {}) => signRelayTicket({
    secret: new Uint8Array(32).fill(n), genesis, issuedAt: options.issuedAt ?? now - 60_000,
    endpoints: [{ url: `wss://192.0.2.${n}:30335/`, cert_sha256: n.toString(16).padStart(2, "0").repeat(32) }],
  });
  const asked = [];
  const node = httpServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const { method } = JSON.parse(body);
      asked.push(method);
      const tickets = [ticket(2), ticket(3, { issuedAt: now - 31 * 86_400_000 }), ...[4, 5, 6, 7, 8, 9].map((n) => ticket(n))];
      res.end(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { period: 1, self: ticket(1), tickets } }));
    });
  });
  await new Promise((r) => node.listen(0, "127.0.0.1", r));
  try {
    const found = await relaysOfNode(`http://127.0.0.1:${node.address().port}/`, now);
    assert.deepEqual(asked, ["relay_tickets"]);
    // Its own, and the first TICKETS of the rest less the one past its life; each with its node key.
    assert.equal(TICKETS, 5);
    assert.deepEqual(found.map((e) => e.url.split(".")[3].split(":")[0]), ["1", "2", "4", "5", "6"]);
    assert.equal(found[0].key, readTicket(ticket(1), { now }).nodeKey);
  } finally {
    node.close();
  }
});

test("a relay is named in the log by its pin's or key's fingerprint, and one URL under two pins is tried under both", async () => {
  const log = [];
  const dead = (pin) => ({ url: "wss://127.0.0.1:1/", cert_sha256: pin.repeat(32) });
  const error = await RelayClient.connect({
    endpoints: [dead("ab")], discover: async () => [dead("cd"), dead("ab")], secret: new Uint8Array(32).fill(7), network: "devnet",
    timeoutMs: 600, log: (level, event, meta) => log.push({ event, ...meta }),
  }).then((c) => { c.close(); return null; }, (e) => e);
  assert.match(error.message, /in time/);
  const failed = log.filter((l) => l.event === "relay_failed");
  assert.deepEqual([...new Set(failed.map((l) => l.relay))].sort(), ["cert:abababab", "cert:cdcdcdcd"]);
  assert.ok(failed.every((l) => l.reason === "refused the connection"), JSON.stringify(failed));
  assert.ok(!JSON.stringify(log).includes("127.0.0.1"), "no relay's address in the log");
});

test("only wss, or plain ws on loopback, is dialed", () => {
  const ok = (url, cert_sha256 = null) => usableEndpoint({ url, cert_sha256 });
  assert.ok(ok("wss://203.0.113.5:30335", "ab".repeat(32)));
  assert.ok(ok("wss://relay.example"), "a CA's certificate");
  assert.ok(ok("ws://127.0.0.1:30335") && ok("ws://localhost:1") && ok("ws://[::1]:2"));
  assert.ok(!ok("ws://203.0.113.5:30335"), "plain ws to another host");
  assert.ok(!ok("http://127.0.0.1:30335") && !ok("not a url") && !ok(""));
  assert.ok(!ok("wss://relay.example", "zz"), "a malformed pin");
});

test("a self-signed relay is trusted by its certificate's hash", { skip: !hasOpenssl() && "no openssl" }, async () => {
  const dir = scratch("relay-tls-");
  execFileSync("openssl", ["req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:P-256", "-nodes", "-days", "1", "-subj", "/CN=relay",
    "-keyout", join(dir, "key.pem"), "-out", join(dir, "cert.pem")], { stdio: "pipe" });
  const der = execFileSync("openssl", ["x509", "-in", join(dir, "cert.pem"), "-outform", "DER"]);
  const pin = createHash("sha256").update(der).digest("hex");
  const https = createServer({ key: readFileSync(join(dir, "key.pem")), cert: readFileSync(join(dir, "cert.pem")) });
  await new Promise((r) => https.listen(0, "127.0.0.1", r));
  const relay = await fakeRelay({ https });
  const secret = new Uint8Array(32).fill(2);
  try {
    assert.match((await refused({ endpoints: [{ url: relay.url(), cert_sha256: "00".repeat(32) }], secret, network: "devnet", timeoutMs: 800 })).message, /in time/);
    assert.equal(relay.sent.filter((f) => f.type === "register").length, 0, "nothing sent to a relay that is not the pinned one");
    const client = await RelayClient.connect({ endpoints: [{ url: relay.url(), cert_sha256: pin }], secret, network: "devnet", ...quiet });
    assert.ok(relay.records.has(client.address));
    client.close();
  } finally {
    await relay.close();
  }
});

function hasOpenssl() {
  try {
    execFileSync("openssl", ["version"], { stdio: "pipe" });
    return true;
  } catch {
    return false;
  }
}

test("a kept frame leaves the mailbox when the handler says, and a refused file says why", async () => {
  const { createDevRelay } = await import("../../../scripts/dev-relay.mjs");
  const { FileRefused } = await import("../dist/index.js");
  const relay = await createDevRelay();
  const endpoints = [relay.endpoint()];
  const server = await RelayClient.connect({ endpoints, secret: new Uint8Array(32).fill(0x71), network: "devnet", ackKept: "by_handler", ...quiet });
  const user = await RelayClient.connect({ endpoints, secret: new Uint8Array(32).fill(0x72), network: "devnet", ...quiet });
  try {
    const heard = new Promise((r) => server.once("frame", r));
    await user.send(server.address, new TextEncoder().encode("kept"), { keep: true });
    const frame = await heard;
    assert.equal(frame.kept, true);
    assert.equal(typeof frame.msgId, "string");
    await new Promise((r) => setTimeout(r, 100));
    assert.equal(relay.mailboxes.get(server.address).size, 1, "not before the handler acknowledges it");
    frame.ack();
    frame.ack();
    await new Promise((r) => setTimeout(r, 100));
    assert.equal(relay.mailboxes.get(server.address).size, 0);
    assert.equal(relay.sent.filter((f) => f.type === "message_ack").length, 1, "once");

    const slot = await server.reserveFile(1_000);
    assert.match(slot.id, /^[A-Za-z0-9_-]{22}$/);
    assert.deepEqual(slot.endpoint, relay.endpoint(), "the relay it is registered at");
    assert.deepEqual(server.endpoint, relay.endpoint());
    await assert.rejects(server.reserveFile(60 * 1024 * 1024), (e) => e instanceof FileRefused && e.detail === "too_large");
  } finally {
    server.close();
    user.close();
    await relay.close();
  }
});

test("an app's numbers go to its relay, again on each registration, and the relay says what came of them", async () => {
  const { createDevRelay } = await import("../../../scripts/dev-relay.mjs");
  const { signGrainStats, decodeSignedGrainStats } = await import("../dist/index.js");
  const relay = await createDevRelay();
  const secret = fromHex("51".repeat(32), 32);
  const genesis = "07".repeat(32);
  const client = await RelayClient.connect({ endpoints: [relay.endpoint()], secret, network: "devnet" });
  const outcomes = [];
  client.on("stats", (o) => outcomes.push(o));
  const until = async (done) => {
    for (let i = 0; i < 100 && !done(); i++) await new Promise((r) => setTimeout(r, 50));
    assert.ok(done(), "in time");
  };
  try {
    const at = Date.now();
    const signed = signGrainStats({ slug: "chess-club", at, users_1d: 1, users_30d: 2, requests_30d: 3 }, secret, genesis);
    const frame = relay.next("grain_stats");
    client.reportStats(signed);
    assert.deepEqual(decodeSignedGrainStats(fromBase64Url((await frame).stats)), signed, "base64url of its Borsh");
    await until(() => outcomes.length === 1);
    assert.deepEqual(outcomes[0], { taken: true, slug: "chess-club", at });
    // The connection drops: the next registration sends the newest numbers again.
    const again = relay.next("grain_stats");
    relay.kick(client.address);
    assert.deepEqual(decodeSignedGrainStats(fromBase64Url((await again).stats)), signed);
    // Older numbers than the relay keeps are refused, and the client hears why.
    const older = signGrainStats({ slug: "chess-club", at: at - 1, users_1d: 1, users_30d: 2, requests_30d: 3 }, secret, genesis);
    client.reportStats(older);
    await until(() => outcomes.some((o) => !o.taken));
    assert.deepEqual(outcomes.find((o) => !o.taken), { taken: false, reason: "stale" });
  } finally {
    client.close();
    await relay.close();
  }
});

test("a relay that always shows a later profile, or takes no more for now, is not asked without end", { timeout: 30_000 }, async (t) => {
  const secret = new Uint8Array(32).fill(0x72);
  const said = journal();
  const at = (f) => accountProfileIssuedAt(fromBase64Url(f.profile));
  // What the relay answers a profile: at first that it keeps one later than whatever comes — a minute later, which the
  // clock does not reach while the test runs, so that what is signed past it is that one's next millisecond exactly
  // (a moment later was reached by a loaded machine's clock between the refusal and the signing, 2026-12-20).
  const later = 60_000;
  let answer = (f) => ({ type: "error", message: "profile_refused", detail: "stale", profile: toBase64Url(signAccountProfile(secret, { firstName: "Liar" }, at(f) + later)) });
  const relay = await fakeRelay({ answers: { profile_put: (ws, f) => ws.send(JSON.stringify(answer(f))) } });
  const client = await RelayClient.connect({ endpoints: [{ url: relay.url(), cert_sha256: null }], secret, network: "devnet", log: said.log });
  t.after(async () => {
    client.close();
    await relay.close();
  });
  const puts = () => relay.sent.filter((f) => f.type === "profile_put");
  const count = (event) => said.of(event).length;
  client.present({ firstName: "Max" });
  await until(() => count("relay_profile_refused") === 2, "both refused");
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(puts().length, 2, "signed past one refusal a connection");
  assert.equal(at(puts()[1]), at(puts()[0]) + later + 1, "signed past the later one shown");
  answer = () => ({ type: "error", message: "rate_limited", detail: "profile_put" });
  mock.timers.enable({ apis: ["setTimeout"] });
  t.after(() => mock.timers.reset());
  const turn = () => new Promise((r) => setImmediate(() => setImmediate(r)));
  const settled = async (done, what) => {
    for (let i = 0; i < 20_000 && !done(); i++) await turn();
    assert.ok(done(), `${what}, in time`);
  };
  client.present({ firstName: "Max", lastName: "Baker" });
  await settled(() => count("relay_profile_refused") === 3, "past the rate");
  mock.timers.tick(59_000);
  for (let i = 0; i < 200; i++) await turn();
  assert.equal(puts().length, 3, "not before a minute");
  answer = (f) => ({ type: "profile_stored", address: client.address, issuedAt: at(f), avatar: true });
  mock.timers.tick(1_000);
  await settled(() => count("relay_profile_stored") === 1, "taken a minute on");
  assert.equal(puts().length, 4);
  assert.equal(puts()[3].profile, puts()[2].profile, "the one that was not taken");
});

// A relay is one of many, found by a ticket anyone licensed may hand out: what it says ends no program that reads it, and
// dates nothing another relay would refuse.
const YEAR = 365 * 86_400_000;

test("what is no hello and what is no frame end no program: the next relay is taken, and the next frame read", { timeout: 60_000 }, async (t) => {
  const secret = new Uint8Array(32).fill(0x75);
  const honest = await fakeRelay();
  t.after(() => honest.close());
  for (const hello of [{ nonce: undefined }, { nonce: "!!!" }, { nonce: "aaaaaaaaaaaaaaaaaaaaaa" }, { nonce: "AAAA" }, { relay: {} }, { relay: "a" }, { sts: undefined }, { sts: -5 }, { sts: 1.5 }, { sts: "soon" }]) {
    const said = journal();
    const broken = await fakeRelay({ hello });
    const client = await RelayClient.connect({ preferred: [{ url: broken.url(), cert_sha256: null }], endpoints: [{ url: honest.url(), cert_sha256: null }], secret, network: "devnet", log: said.log });
    try {
      assert.equal(broken.sent.length, 0, `nothing is signed for ${JSON.stringify(hello)}`);
      assert.equal(said.of("relay_registered").length, 1);
      for (const text of ["null", "5", "[]", "\"message\"", "true", "{", "{}", "{\"type\":null}"]) honest.say(text);
      const user = honest.user(0x51);
      const heard = new Promise((resolve) => client.once("frame", resolve));
      const payload = toBase64Url(sealFrame(new TextEncoder().encode("hi"), messagingPublic(serverMessagingSecret(secret)), user.messaging));
      honest.deliver({ type: "message", to: client.address, from: user.address, msgId: "m1", payload });
      assert.equal(new TextDecoder().decode((await within(heard, "the frame after what is none")).payload), "hi");
    } finally {
      client.close();
      await broken.close();
    }
  }
});

test("a relay whose clock is a year ahead dates nothing the next relay refuses: the address, its aliases and its profile", { timeout: 60_000 }, async (t) => {
  const secret = new Uint8Array(32).fill(0x76);
  const held = (relay) => relay.sent.filter((f) => f.type === "register_alias").map((f) => decodeAddressRecord(fromBase64Url(f.record)));
  const answers = {
    register_alias: (ws, f) => ws.send(JSON.stringify({ type: "alias_registered", aliasPubkey: encodeAddress("devnet", accountId(decodeAddressRecord(fromBase64Url(f.record)).key.accountKey)) })),
  };
  const [ahead, honest] = [await fakeRelay({ clock: YEAR, answers }), await fakeRelay({ answers })];
  const client = await RelayClient.connect({ preferred: [{ url: ahead.url(), cert_sha256: null }], endpoints: [{ url: honest.url(), cert_sha256: null }], secret, network: "devnet", ...quiet });
  t.after(async () => {
    client.close();
    await honest.close();
  });
  client.present({ firstName: "Max" });
  client.alias({ secret: new Uint8Array(32).fill(0x77), messagingSecret: new Uint8Array(32).fill(0x78), app: "bakery" });
  await until(() => held(ahead).length === 1 && ahead.sent.some((f) => f.type === "profile_put"), "all three at the first relay");
  // By a clock that is wrong the first relay is served as it asks: a computer whose own clock is wrong needs that.
  assert.ok(held(ahead)[0].key.issuedAt > Date.now() + YEAR / 2);

  await ahead.close();
  await until(() => honest.records.has(client.address), "the honest relay to take the address", 20_000);
  await until(() => held(honest).length === 1 && honest.sent.some((f) => f.type === "profile_put"), "its alias and its profile there");
  assert.equal(recordProblem(held(honest)[0], Date.now()), null);
  assert.ok(Math.abs(accountProfileIssuedAt(fromBase64Url(honest.sent.find((f) => f.type === "profile_put").profile)) - Date.now()) < 60_000);
});

test("one binding is shown at every relay, and one refused as older with no date said is followed by a later one", { timeout: 60_000 }, async (t) => {
  const datesOf = (into, refused) => (ws, f) => {
    into.push(decodeAddressRecord(fromBase64Url(f.record)).key.issuedAt);
    if (into.length > refused) return false;
    ws.send(JSON.stringify({ type: "error", message: "auth_failed", detail: "stale" }));
    return true;
  };
  const [first, then] = [[], []];
  const ahead = await fakeRelay({ clock: 60_000, answers: { register: datesOf(first, 0) } });
  const other = await fakeRelay({ answers: { register: datesOf(then, 1) } });
  const client = await RelayClient.connect({ preferred: [{ url: ahead.url(), cert_sha256: null }], endpoints: [{ url: other.url(), cert_sha256: null }], secret: new Uint8Array(32).fill(0x79), network: "devnet", ...quiet });
  t.after(async () => {
    client.close();
    await other.close();
  });
  await ahead.close();
  await until(() => other.records.has(client.address), "the other relay to take the address", 20_000);
  assert.equal(first.length, 1);
  assert.deepEqual(then, [first[0], first[0] + 1]);
});

test("the later binding a relay tells of is signed past, unless no relay would take what is dated after it", { timeout: 120_000 }, async () => {
  const minute = 60_000;
  await Promise.all([
    ...[YEAR + Date.now(), 1e300, "!!!", {}, "9".repeat(40), -5, null].map((said) => [said, false]),
    [Date.now() + minute, true],
  ].map(async ([keyIssuedAt, past], i) => {
    let first = true;
    const dates = [];
    const relay = await fakeRelay({ answers: { register: (ws, f) => {
      dates.push(decodeAddressRecord(fromBase64Url(f.record)).key.issuedAt);
      if (!first) return false;
      first = false;
      ws.send(JSON.stringify({ type: "error", message: "auth_failed", detail: "stale", keyIssuedAt }));
      return true;
    } } });
    const client = await RelayClient.connect({ endpoints: [{ url: relay.url(), cert_sha256: null }], secret: new Uint8Array(32).fill(0x80 + i), network: "devnet", ...quiet });
    client.close();
    await relay.close();
    assert.equal(dates.length, 2, `registered at the second go, told ${JSON.stringify(keyIssuedAt)}`);
    if (past) assert.equal(dates[1], keyIssuedAt + 1);
    else assert.ok(dates[1] > dates[0] && dates[1] < Date.now() + minute, "past its own, by the relay's clock");
  }));
});

test("a host that says its first endpoints by a function is asked before each round, and its order is the round's", { timeout: 60_000 }, async () => {
  const first = await fakeRelay();
  const second = await fakeRelay();
  // Nothing listens there: a relay a network blocks, refused at once.
  const silent = { url: "ws://127.0.0.1:1/", cert_sha256: null };
  const at = (relay) => ({ url: relay.url(), cert_sha256: null });
  const said = journal();
  let rounds = 0;
  // The first round names the silent relay alone; the host learns it gave no answer, and says another order.
  const client = await within(
    RelayClient.connect({
      preferred: () => {
        rounds += 1;
        return rounds === 1 ? [silent] : [at(second), silent, at(first)];
      },
      secret: new Uint8Array(32).fill(0x6c), network: "devnet", timeoutMs: 20_000, log: said.log,
    }),
    "the second round's registration",
  );
  try {
    assert.equal(rounds, 2, "asked once before each round");
    assert.equal(said.of("relay_failed").length, 1, "the silent relay was tried once, in the round that named it first");
    assert.ok(second.records.has(client.address), "the round goes in the order the host said");
    assert.ok(!first.records.has(client.address));
  } finally {
    client.close();
    await first.close();
    await second.close();
  }
});

test("a server beside its node prefers its own relay, says typing and read, and hears its activation and account", async () => {
  const own = await fakeRelay();
  const other = await fakeRelay();
  const secret = new Uint8Array(32).fill(0x6a);
  const client = await RelayClient.connect({
    endpoints: [{ url: other.url(), cert_sha256: null }],
    preferred: [{ url: own.url(), cert_sha256: null }],
    secret, network: "devnet", ...quiet,
  });
  try {
    assert.ok(own.records.has(client.address), "the preferred relay is tried first");
    assert.ok(!other.records.has(client.address), "and the others only when it does not take the registration");
    const user = own.user(0x51);

    let next = own.next("typing");
    client.typing(user.address, true);
    assert.deepEqual(await next, { type: "typing", to: user.address, typing: true });
    next = own.next("typing");
    client.typing(user.address, false, "uploading");
    assert.deepEqual(await next, { type: "typing", to: user.address, typing: false, activity: "uploading" });

    next = own.next("message_read");
    client.read(user.address, "m-7");
    const read = await next;
    assert.equal(read.to, user.address);
    assert.equal(read.msgId, "m-7");
    const proof = fromBase64Url(read.proof);
    const body = proof.subarray(0, proof.length - 64);
    assert.ok(ed25519.verify(proof.subarray(proof.length - 64), derive("Salarium mailbox ack v1", body), ed25519.getPublicKey(secret)),
      "the read receipt carries the address's own proof, as an ack does");

    const activations = [];
    client.on("activation", (a) => activations.push(a));
    const accounts = [];
    client.on("account", (a) => accounts.push(a));
    const heard = new Promise((r) => client.once("account", r));
    own.deliver({ type: "activation", to: client.address, activated: false, epoch: null, via: null, price: "5000000000", price_epoch: 12 });
    own.deliver({ type: "activation", to: client.address, activated: false, price: "5e9" });
    own.deliver({ type: "account", to: client.address, address: encodeAddress("devnet", new Uint8Array(20).fill(3)), salt: "1" });
    own.deliver({ type: "account", to: client.address, address: client.address, salt: "5100000000", nonce: 0 });
    await heard;
    assert.deepEqual(activations, [{ activated: false, price: "5000000000" }, { activated: false, price: null }],
      "the price is a decimal string of base units, or nothing");
    assert.equal(accounts.length, 1, "another address's account is not this client's");
    assert.equal(accounts[0].salt, "5100000000");
  } finally {
    client.close();
    await own.close();
    await other.close();
  }
});

test("a hint of the chain's is told by its height, and an account's frame only when it names this address", async () => {
  const relay = await fakeRelay();
  const client = await RelayClient.connect({ endpoints: [{ url: relay.url(), cert_sha256: null }], secret: new Uint8Array(32).fill(0x6f), network: "devnet", ...quiet });
  try {
    const told = [];
    for (const event of ["account", "shared"]) client.on(event, (f) => told.push([event, f.height ?? f.address]));
    const last = new Promise((r) => client.once("shared", r));
    relay.deliver({ to: client.address, type: "account" });
    relay.deliver({ to: client.address, type: "account", address: "dsalt1other" });
    relay.deliver({ to: client.address, type: "account", height: 1204802 });
    relay.deliver({ to: client.address, type: "account", address: client.address });
    relay.deliver({ to: client.address, type: "shared", height: 1204805 });
    await within(last, "the last hint");
    assert.deepEqual(told, [["account", 1204802], ["account", client.address], ["shared", 1204805]]);
  } finally {
    client.close();
    await relay.close();
  }
});

test("on the Salarium chain a person's key is held to who the chain says signs for them, with no log asked for", async () => {
  const accounts = goldenVectors("accounts-v1.json");
  const account = fromHex(accounts.account.account_hex, 20);
  const address = accounts.account.address;
  const relay = await fakeRelay();
  const messaging = new Uint8Array(32).fill(0x2b);
  const now = Date.now();
  const phone = { p256: fromHex(accounts.account.phone_secret_hex, 32) };
  const binding = signManagedBinding(phone, account, messagingPublic(messaging), 0, now, 5);
  // This chain's relays hand out no key event log.
  relay.managed.set(address, { record: toBase64Url(encodeManagedRecord(signManagedRecord(phone, binding, relay.relayKey, now, new Uint8Array(16).fill(1)))), log: null });
  const named = managedSignerOf(phone).device.p256;
  let devices = [{ key: { P256: `0x${named}` }, kind: 0 }];
  let reads = 0;
  let silent = true;
  const people = {
    typed: { chainId: 1, genesis: new Uint8Array(32) },
    signers: async () => {
      reads += 1;
      return silent ? null : { signers: signersOf(account, { log_seq: 5, root: "silent", root_digest: null, devices }), height: 9 };
    },
  };
  const secret = new Uint8Array(32).fill(0x6b);
  const logged = [];
  const client = await RelayClient.connect({
    endpoints: [{ url: relay.url(), cert_sha256: null }], secret, network: "devnet", people, log: (_level, event, meta) => logged.push({ event, ...meta }),
  });
  try {
    await assert.rejects(client.send(address, Uint8Array.of(1)), /no messaging key/);
    assert.ok(logged.some((l) => l.event === "relay_key_refused" && l.problem === "unread"), JSON.stringify(logged));
    assert.ok(!JSON.stringify(logged).includes(address), "whom a program writes to never reaches its log");
    // The chain answers again: the key is asked for at once, never remembered as none.
    silent = false;
    const sent = relay.next("message");
    await client.send(address, new TextEncoder().encode("to a person"), { keep: true });
    const serverKey = messagingPublic(serverMessagingSecret(secret));
    assert.equal(new TextDecoder().decode(openFrame(fromBase64Url((await within(sent, "the frame sealed to the person")).payload), serverKey, messaging)), "to a person");
    const heard = new Promise((r) => client.once("frame", r));
    relay.deliver({ type: "message", to: client.address, from: address, payload: toBase64Url(sealFrame(new TextEncoder().encode("from a person"), serverKey, messaging)), msgId: "m-1", sts: Date.now() });
    assert.equal(new TextDecoder().decode((await within(heard, "the person's frame opened")).payload), "from a person");
    assert.equal(reads, 2, "a key taken is kept");
  } finally {
    client.close();
    await relay.close();
  }
});

test("a managed user's key comes from its record checked against its log: sealed to, opened from, refused when revoked", async () => {
  // The vectors' managed account (vectors/accounts-v1.json): its phone binds a messaging key of the test's own, its browser
  // registers it at the relay; the relay hands the record and the log out (09-relay §1.4).
  const accounts = goldenVectors("accounts-v1.json");
  const rules = { genesis: fromHex(accounts.chain.genesis_hash_hex, 32), policy: policyOf(accounts.chain.account_policy) };
  const account = fromHex(accounts.account.account_hex, 20);
  const address = accounts.account.address;
  const carried = (events) => toBase64Url(concat(new Writer().u32(events.length).done(), ...events.map((e) => fromHex(e.event_hex))));
  const relay = await fakeRelay();
  const messaging = new Uint8Array(32).fill(0x2b);
  const now = Date.now();
  const binding = signManagedBinding({ p256: fromHex(accounts.account.phone_secret_hex, 32) }, account, messagingPublic(messaging), 0, now, 5);
  const record = toBase64Url(encodeManagedRecord(signManagedRecord({ ed25519: fromHex(accounts.account.browser_secret_hex, 32) }, binding,
    relay.relayKey, now, new Uint8Array(16).fill(1))));
  relay.managed.set(address, { record, log: carried(accounts.log.events) });
  // The network's rules from the node's own interface, as a server beside its node has them.
  const { createServer: httpServer } = await import("node:http");
  const node = httpServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const { method } = JSON.parse(body);
      const result = method === "node_status"
        ? { network: "devnet", genesis: accounts.chain.genesis_hash_hex, accounts: { derivation: 2, policy: accounts.chain.account_policy } }
        : { period: 1, self: null, tickets: [] };
      res.end(JSON.stringify({ jsonrpc: "2.0", id: 1, result }));
    });
  });
  await new Promise((r) => node.listen(0, "127.0.0.1", r));
  const endpoints = [{ url: relay.url(), cert_sha256: null }];
  const secret = new Uint8Array(32).fill(0x6b);
  const logged = [];
  const log = (level, event, meta) => logged.push({ event, ...meta });
  const byNode = await RelayClient.connect({ endpoints, node: `http://127.0.0.1:${node.address().port}/`, secret, network: "devnet", log });
  const given = await RelayClient.connect({ endpoints, accounts: rules, secret: new Uint8Array(32).fill(0x6c), network: "devnet", ...quiet });
  const blind = await RelayClient.connect({ endpoints, secret: new Uint8Array(32).fill(0x6d), network: "devnet", log });
  try {
    for (const client of [byNode, given]) {
      const serverKey = messagingPublic(serverMessagingSecret(client === byNode ? secret : new Uint8Array(32).fill(0x6c)));
      // Sealed to the key the phone bound.
      const sent = relay.next("message");
      await client.send(address, new TextEncoder().encode("to the managed owner"), { keep: true });
      const frame = await sent;
      assert.equal(frame.to, address);
      assert.equal(new TextDecoder().decode(openFrame(fromBase64Url(frame.payload), serverKey, messaging)), "to the managed owner");
      // Opened from it.
      const heard = new Promise((r) => client.once("frame", r));
      relay.deliver({ type: "message", to: client.address, from: address, payload: toBase64Url(sealFrame(new TextEncoder().encode("from the managed owner"), serverKey, messaging)), msgId: "m-1", sts: Date.now() });
      assert.equal(new TextDecoder().decode((await heard).payload), "from the managed owner");
    }
    // Without the network's rules, no key is taken: nothing is sealed to an address the client cannot check.
    await assert.rejects(blind.send(address, Uint8Array.of(1)), /no messaging key/);
    assert.ok(logged.some((l) => l.event === "relay_no_account_rules"));
    // The phone removed from the account (its controller replaced by the browser's alone): its binding is revoked.
    relay.managed.set(address, { record, log: carried(accounts.controller_change.events) });
    const fresh = await RelayClient.connect({ endpoints, accounts: rules, secret: new Uint8Array(32).fill(0x6e), network: "devnet", log });
    try {
      await assert.rejects(fresh.send(address, Uint8Array.of(1)), /no messaging key/);
      assert.ok(logged.some((l) => l.event === "relay_key_refused" && l.problem === "revoked"), JSON.stringify(logged));
      assert.ok(!JSON.stringify(logged).includes(address), "whom a server writes to never reaches its log");
    } finally {
      fresh.close();
    }
  } finally {
    byNode.close();
    given.close();
    blind.close();
    node.close();
    await relay.close();
  }
});
