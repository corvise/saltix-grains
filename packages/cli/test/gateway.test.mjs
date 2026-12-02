// The command line without a node: the registry's commands go through relays' gateways (Saltix 09-relay §10.7), each
// trusted by the certificate its relay record pins; --node stays for your own node. A relay here is an HTTPS server
// with a self-signed certificate answering POST /rpc, as a relay's client port does (gateway-helpers.mjs). On the
// release's own network — the Salarium chain, which holds no registry — such a command says what has not moved yet.
import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ed25519 } from "@noble/curves/ed25519";
import { accountId, encodeAddress, fromHex, toHex, GivenRelayRefused, RelayGateways, signRelayTicket } from "@saltix/grain-server";
import { reachOf, relayOf } from "../dist/network.js";
import { UsageError } from "../dist/args.js";
import { scratch } from "../../../scripts/scratch.mjs";
import { GENESIS, gateway, tls } from "./gateway-helpers.mjs";

const main = fileURLToPath(new URL("../dist/main.js", import.meta.url));
const secret = fromHex("61".repeat(32), 32);
const ownerId = toHex(accountId(ed25519.getPublicKey(secret)));
const address = encodeAddress("devnet", accountId(ed25519.getPublicKey(secret)));

/** `grain <args>` in `cwd`: its exit code and output. */
const grain = (args, cwd) => new Promise((resolve) => {
  execFile("node", [main, ...args], { cwd, timeout: 20_000 }, (error, stdout, stderr) => resolve({ code: error ? error.code : 0, stdout, stderr }));
});

const project = () => {
  const dir = scratch("grain-net-");
  writeFileSync(join(dir, "owner.key"), toHex(secret) + "\n", { mode: 0o600 });
  return dir;
};

test("a command goes to a relay's gateway trusted by its pin; another certificate is sent nothing", tls, async (t) => {
  const g = await gateway({ grain: { slug: "chess", owner: ownerId, version: 2, retired: null, servers: [] } });
  t.after(() => g.close());
  const dir = project();
  // An owner's call, signed with the key file (the app is its account's) and submitted through the gateway; the owner
  // said first.
  const server = toHex(ed25519.getPublicKey(fromHex("63".repeat(32), 32)));
  const configured = await grain(["configure", "--slug", "chess", "--server", server, "--relay", g.relay], dir);
  assert.equal(configured.code, 0, configured.stderr);
  assert.match(configured.stdout, /^owner: dsalt1\S+, owner\.key's account on this computer, which the registry names as the owner$/m);
  assert.match(configured.stdout, new RegExp(`configure: transaction ${"ab".repeat(32)} \\(fee [0-9.]+ SALT\\)`));
  // The relay named is probed first — alone, it is asked for no tickets, which no other relay could confirm (41-transport
  // §18.5) —, then the registry and the network's protocol version are read again before signing (a call that changes
  // nothing is never sent; its form is the version's); then it waits for the call to land: this gateway's node says
  // nothing of transactions, so it stops there. Never relay_list.
  assert.ok(g.asked.every((a) => a.path === "POST /rpc"));
  assert.deepEqual(g.asked.map((a) => a.method), ["node_status",
    "grain_get", "node_status", "grain_get", "node_status", "grain_get", "node_status", "account_get", "transaction_submit", "transaction_get"]);
  g.asked.length = 0;
  const wrong = await grain(["configure", "--slug", "chess", "--server", server, "--relay", `${g.url}#${"ab".repeat(32)}`], dir);
  assert.equal(wrong.code, 1);
  // Said with what was tried and the way out (41-transport §18.5), never a bare error.
  assert.match(wrong.stderr, /no relay of devnet answered \(1 tried/);
  assert.match(wrong.stderr, /relay cert:abababab \(given\): showed another certificate than its pin/);
  assert.ok(!wrong.stderr.includes("127.0.0.1"), "the relay named by its pin's fingerprint, never its address");
  assert.deepEqual(g.asked, [], "a relay that shows another certificate is sent nothing");
});

test("where a command goes: the relays it finds by default, relays named, or your node; never two", () => {
  const flags = (pairs) => {
    const m = new Map();
    const all = {};
    for (const [k, v] of pairs) {
      m.set(k, v);
      (all[k] ??= []).push(v);
    }
    return [m, (k) => all[k] ?? []];
  };
  const byDefault = reachOf(...flags([]));
  assert.ok(byDefault.node instanceof RelayGateways && byDefault.node.finds, "found when the command runs");
  assert.equal(byDefault.gateways, byDefault.node);
  assert.equal(byDefault.flags, "", "nothing to repeat for the default");
  assert.equal(byDefault.where, "the test network's relays");
  assert.equal(byDefault.release, "devnet", "the relays this release finds: its network's genesis is what a command is held to");
  const node = reachOf(...flags([["node", "http://127.0.0.1:30334"]]));
  assert.deepEqual([node.node, node.flags, node.gateways], ["http://127.0.0.1:30334", " --node http://127.0.0.1:30334", undefined]);
  assert.equal(node.release, undefined, "a node is whatever network its owner runs");
  const pin = "Ab".repeat(32);
  const named = reachOf(...flags([["relay", `wss://10.0.0.1:30335/#${pin}`], ["relay", `wss://10.0.0.2:30335/#${pin}`]]));
  assert.ok(named.node instanceof RelayGateways && named.node.finds);
  assert.equal(named.where, "the relays named (2)", "relays of one's own alone: a private network's");
  assert.equal(named.release, undefined);
  assert.equal(relayOf(`wss://10.0.0.1:30335/#${pin}`), `wss://10.0.0.1:30335/#${"ab".repeat(32)}`, "pins in lower case");
  // A ticket is taken as every reader takes it, in either case, past its life too (the finder leaves it out with a
  // warning when it runs); a refused one says why, and is a configuration to fix (78).
  const ticket = signRelayTicket({ secret: fromHex("71".repeat(32), 32), genesis: GENESIS, endpoints: [{ url: "wss://192.0.2.7:30335/", cert_sha256: "7c".repeat(32) }], issuedAt: Date.now() });
  assert.equal(relayOf(ticket.toLowerCase()), ticket);
  // A person's ticket goes first, with the project's cache and the release's entry points still tried.
  const ticketed = reachOf(...flags([["relay", ticket]]));
  assert.ok(ticketed.node instanceof RelayGateways && ticketed.node.finds);
  assert.equal(ticketed.where, "the test network's relays (and the tickets given, 1)");
  assert.equal(ticketed.release, "devnet", "a ticket goes first, and the release's relays are still tried");
  assert.equal(ticketed.flags, ` --relay ${ticket}`);
  const old = signRelayTicket({ secret: fromHex("71".repeat(32), 32), genesis: GENESIS, endpoints: [{ url: "wss://192.0.2.7:30335/", cert_sha256: "7c".repeat(32) }], issuedAt: Date.now() - 40 * 86_400_000 });
  assert.equal(relayOf(old), old);
  assert.throws(() => relayOf(ticket.slice(0, -8)), (e) => e instanceof GivenRelayRefused && /relay ticket refused/.test(e.message));
  assert.equal(relayOf("wss://relay.example.net/"), "wss://relay.example.net/", "a name behind a CA's certificate");
  const usage = (pairs, pattern) => assert.throws(() => reachOf(...flags(pairs)), (e) => e instanceof UsageError && pattern.test(e.message));
  usage([["node", "http://n"], ["relay", `wss://10.0.0.1:30335/#${pin}`]], /one of them/);
  usage([["node", "http://n"], ["network", "devnet"]], /one of them/);
  usage([["network", "mainnet"]], /no relay is known for mainnet/);
  usage([["network", "moon"]], /--network moon: mainnet, testnet, devnet/);
  usage([["node", true]], /--node URL/);
  for (const bad of ["wss://10.0.0.1:30335/", `ws://10.0.0.1:30335/#${pin}`, "wss://10.0.0.1/#abc", `https://x/#${pin}`]) {
    assert.throws(() => relayOf(bad), (e) => e instanceof GivenRelayRefused && e.reason === "form", bad);
  }
  // A developer key's own network: its relays unless told.
  assert.throws(() => reachOf(...flags([]), "mainnet"), /no relay is known for mainnet/);
});

test("refusals of the command line come before the network: exit 2, and 78 for a relay given that cannot be one", async () => {
  const dir = project();
  writeFileSync(join(dir, "grain.json"), JSON.stringify({ slug: "x", entry: { chat: {} } }));
  for (const [args, pattern] of [
    [["status", "--network", "mainnet"], /no relay is known for mainnet/],
    [["status", "--node", "http://127.0.0.1:1", "--network", "devnet"], /one of them/],
  ]) {
    const r = await grain(args, dir);
    assert.equal(r.code, 2, `${args.join(" ")}: ${r.stderr}`);
    assert.match(r.stderr, pattern);
  }
  const relay = await grain(["status", "--relay", "wss://10.0.0.1:30335/"], dir);
  assert.equal(relay.code, 78, relay.stderr);
  assert.match(relay.stderr, /relay 1 given: neither a relay ticket .*SHA-256 of its certificate/);
  assert.match(readFileSync(join(dir, ".grain", "log.jsonl"), "utf8"), /"reason":"relay_given_form"/);
});

test("a command of the registry on the release's network says at once what has not moved to the chain yet: it asks nobody, and makes or signs nothing", async () => {
  const dir = project();
  writeFileSync(join(dir, "grain.json"), JSON.stringify({ slug: "chess", entry: { chat: {} } }));
  for (const args of [
    ["access", "--slug", "chess", "--private"], ["configure", "--slug", "chess", "--revoke-all"], ["pair", "--app", "chess", "--no-wait"],
    ["profile"], ["bind", "--handle", "@chess", "--slug", "chess"], ["app-key", "make", "--slug", "chess"], ["sponsor"],
    // Said before a key file is asked for, a flag missed or a file read: nobody makes a key for a call that cannot be sent.
    ["retire", "--slug", "chess", "--key", "no-such.key"], ["rate", "--slug", "chess", "--score", "5", "--key", "no-such.key"], ["access"], ["configure"],
  ]) {
    const r = await grain(args, dir);
    assert.equal(r.code, 1, `${args.join(" ")}: ${r.stdout}${r.stderr}`);
    assert.match(r.stderr, new RegExp(`^error: grain ${args[0]} asks the registry .* has not moved to the Salarium chain yet: it is coming`), args.join(" "));
    assert.match(r.stderr, /grain publish \(an app's page, with no server\), grain show, grain faucet, grain doctor/);
    assert.equal(r.stdout, "", `${args.join(" ")} says nothing else: no note of a release behind, no offer shown`);
  }
  // A pairing that cannot be made left no key behind, and nothing of the project changed but its steps' log.
  assert.deepEqual(readdirSync(join(dir, ".grain")), ["log.jsonl"]);
  assert.deepEqual(readdirSync(dir).sort(), [".grain", "grain.json", "owner.key"]);
  // What works on this computer still does: a contact that needs no network, a key made for later.
  writeFileSync(join(dir, "connect.json"), JSON.stringify({ version: 1, subject: { grain: { slug: "chess" } }, texts: {}, website: null, support: null, terms: null }));
  const support = await grain(["support", "mailto:help@chess.app"], dir);
  assert.equal(support.code, 0, support.stderr);
  // A project with a program: its status is that pairing has not moved — nothing to pair, and what to do meanwhile.
  const status = await grain(["status"], dir);
  assert.equal(status.code, 0, status.stderr);
  assert.match(status.stdout, /^status: not_moved$/m);
  assert.match(status.stdout, /has not moved onto the Salarium chain yet: it is coming\. Nothing to pair here until it has/);
  assert.match(status.stdout, /^next: grain doctor \(where the project stands on the network\)$/m);
  assert.doesNotMatch(status.stdout, /did not answer|--relay|--node/);
  writeFileSync(join(dir, "chat.json"), "{}");
  const asked = JSON.parse((await grain(["status", "--json"], dir)).stdout);
  assert.deepEqual([asked.status, asked.next], ["not_moved", "npm test (the chat under test on this computer); grain doctor says where the project stands on the network"]);
  // A key here changes nothing of it: no network is asked what became of it.
  writeFileSync(join(dir, "app.key"), "not read");
  assert.match((await grain(["status"], dir)).stdout, /^status: not_moved$/m);
  rmSync(join(dir, "app.key"));
  rmSync(join(dir, "chat.json"));
  // A page alone asks the registry nothing: its status is this computer's to say, as on any network.
  writeFileSync(join(dir, "grain.json"), JSON.stringify({ slug: "chess", entry: { sealed: { bundle: "00".repeat(32), size: 1, sources: [], start: "index.html", connect: [] } } }));
  const page = await grain(["status"], dir);
  assert.equal(page.code, 0, page.stderr);
  assert.match(page.stdout, /^status: not_needed$/m);
  assert.match(page.stdout, /^next: grain doctor$/m);
});

test("the relays' finding in doctor's words, from a finder's report", async () => {
  const { relaysFinding } = await import("../dist/status.js");
  const report = (tried, more = {}) => ({
    network: "devnet", genesis: GENESIS, cache: ".grain/relays.json", sources: { given: 0, cache: 2, entry: 3, discovered: 5 },
    tried, discovery: "tickets", tickets: { taken: 6, refused: { signature: 1, unconfirmed: 2 } }, warnings: [], took_ms: 812, at: 0, kept: 2,
    answered: [], ...more,
  });
  const ok = relaysFinding(report([{ relay: "key:1a2b3c4d", source: "cache", ok: true, ms: 41, error: null },
    { relay: "key:5e6f7a8b", source: "discovered", ok: true, ms: 230, error: null },
    { relay: "cert:9c0d1e2f", source: "entry", ok: false, ms: null, error: "no answer within 5 s" }]));
  assert.deepEqual(ok, {
    ok: true, what: "relays",
    detail: "2 of 3 answered, 41 to 230 ms (cache 2, entry points 3; tickets: 6 taken, 5 new relays; tickets refused: 1 signature, 2 unconfirmed); kept 2 in .grain/relays.json",
  });
  assert.match(relaysFinding(report([{ relay: "cert:9c0d1e2f", source: "entry", ok: true, ms: 41, error: null }], { kept: 0 })).detail,
    /kept 0 in \.grain\/relays\.json \(entry points never are\)$/, "only entry points answered: nothing to keep");
  const none = relaysFinding(report([{ relay: "cert:9c0d1e2f", source: "entry", ok: false, ms: null, error: "no answer within 5 s" }],
    { discovery: "none", tickets: { taken: 0, refused: {} }, sources: { given: 0, cache: 0, entry: 1, discovered: 0 },
      warnings: ["the ticket given for relay key:77777777 is left out: relay ticket refused: past its life of 30 days: ask whoever gave it for a new one (expired)"] }),
    " --network devnet");
  assert.equal(none.ok, false);
  assert.equal(none.detail, "none of 1 answered (entry points 1): relay cert:9c0d1e2f no answer within 5 s");
  assert.equal(none.next, "a relay ticket from a computer whose SDK reaches the network (grain doctor --json there prints them: relays.answered): " +
    "grain doctor --network devnet --relay SALARIUM-RELAY:… (or --node URL, a node of your own)");
  assert.match(none.warning, /key:77777777 is left out: .*a new one/, "a ticket given and left out, said beside");
});

test("every entry point showing another certificate: doctor and status say the release is behind the network, and to update", async () => {
  const { keyState, relaysFinding } = await import("../dist/status.js");
  const { NoRelayAnswered, updateAdvice } = await import("@saltix/grain-server");
  const other = "showed another certificate than its pin (not this relay, or it was replaced)";
  const entry = (n, more = {}) => ({ relay: `cert:0000000${n}`, source: "entry", ok: false, ms: null, error: other, cause: "pin", ...more });
  const report = (tried, sources = { given: 0, cache: 0, entry: 3, discovered: 0 }) => ({
    network: "devnet", genesis: null, cache: ".grain/relays.json", sources, tried, discovery: "none", tickets: { taken: 0, refused: {} },
    warnings: [], took_ms: 310, at: 0, kept: 0, answered: [],
  });
  const behind = report([entry(1), entry(2), entry(3)]);
  assert.deepEqual(relaysFinding(behind, " --network devnet"), {
    ok: false, what: "relays",
    detail: "this release of the SDK is most likely behind the devnet network: every entry point it carries showed another certificate than its pin " +
      "(none of 3 answered; entry points 3)",
    next: `${updateAdvice()}; then grain doctor --network devnet again`,
  });
  assert.match(updateAdvice(), /git pull && npm install && npm run build/, "the update, as a command");
  // One entry point that failed another way: the network may be out of reach, so each relay is named and a ticket is the way out.
  const mixed = relaysFinding(report([entry(1), entry(2), entry(3, { error: "no answer within 5 s", cause: null })]));
  assert.match(mixed.detail, /^none of 3 answered \(entry points 3\): relay cert:00000001 showed another certificate/);
  assert.match(mixed.next, /^a relay ticket from a computer whose SDK reaches the network/);
  // A relay of the cache with another certificate beside them changes nothing: the entry points decide.
  const cached = relaysFinding(report([{ ...entry(9), source: "cache" }, entry(1), entry(2), entry(3)], { given: 0, cache: 1, entry: 3, discovered: 0 }));
  assert.match(cached.detail, /^this release of the SDK is most likely behind the devnet network: .*\(none of 4 answered; cache 1, entry points 3\)$/);
  // Relays given alone, none of the release's: nothing says the release is behind.
  const given = relaysFinding(report([{ ...entry(1), source: "given" }], { given: 1, cache: 0, entry: 0, discovered: 0 }));
  assert.match(given.detail, /^none of 1 answered \(given 1\)/);

  // grain status: never "the network did not answer" — it answered, with relays this release does not know.
  const dir = scratch("grain-behind-");
  writeFileSync(join(dir, "chat.json"), "{}");
  const node = { call: async () => { throw new NoRelayAnswered(behind); } };
  const state = await keyState(dir, node, " --network devnet");
  assert.equal(state.status, "unknown");
  assert.equal(state.detail, "no relay to ask the network through: this release of the SDK is most likely behind the devnet network: every entry point " +
    "it carries showed another certificate than its pin (none of 3 answered; entry points 3)");
  assert.equal(state.next, `${updateAdvice()}; then grain status --network devnet again`);
  // Out of reach for another reason: the relays tried, and the ticket, for the same command.
  const out = await keyState(dir, { call: async () => { throw new NoRelayAnswered(report([entry(1, { error: "refused the connection", cause: null })], { given: 0, cache: 0, entry: 1, discovered: 0 })); } });
  assert.equal(out.detail, "no relay to ask the network through: none of 1 answered (entry points 1): relay cert:00000001 refused the connection");
  assert.match(out.next, /: grain status --relay SALARIUM-RELAY:… \(or --node URL, a node of your own\)$/);
  // Any other failure of the call stays the network's silence.
  const silent = await keyState(dir, { call: async () => { throw new Error("socket hang up"); } });
  assert.equal(silent.detail, "the network did not answer (socket hang up)");
});
