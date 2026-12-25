// Where a command of the registry goes (Saltix 12-grains §3): to a node of your own named by --node — a development
// registry's —, and nowhere else. The release's network is the Salarium chain, which holds no registry: there such a
// command says what has not moved yet, whatever relays are named, and asks nobody. Relays (--relay) are the chain's:
// its commands refuse one that cannot be a relay before the network is asked (78).
import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { fromHex, toHex } from "@saltix/grain-server";
import { reachOf } from "../dist/registry.js";
import { UsageError } from "../dist/args.js";
import { HANG_MS } from "../../../scripts/hang.mjs";
import { scratch } from "../../../scripts/scratch.mjs";

const main = fileURLToPath(new URL("../dist/main.js", import.meta.url));
const secret = fromHex("61".repeat(32), 32);

/** `grain <args>` in `cwd`: its exit code and output. */
const grain = (args, cwd) => new Promise((resolve) => {
  execFile("node", [main, ...args], { cwd, timeout: HANG_MS }, (error, stdout, stderr) => resolve({ code: error ? error.code : 0, stdout, stderr }));
});

const project = () => {
  const dir = scratch("grain-net-");
  writeFileSync(join(dir, "owner.key"), toHex(secret) + "\n", { mode: 0o600 });
  return dir;
};

test("where a command of the registry goes: a node of your own, or nowhere; never with relays", () => {
  const pinned = `wss://10.0.0.1:30335/#${"ab".repeat(32)}`;
  assert.equal(reachOf(new Map(), []), null, "none named: the release's network holds no registry");
  assert.equal(reachOf(new Map(), [pinned, "SALARIUM-RELAY:ABC"]), null, "relays are the chain's: they name no registry");
  assert.deepEqual(reachOf(new Map([["node", "http://127.0.0.1:30334"]]), []), { node: "http://127.0.0.1:30334", flags: " --node http://127.0.0.1:30334" });
  const usage = (flags, relays, pattern) => assert.throws(() => reachOf(new Map(flags), relays), (e) => e instanceof UsageError && pattern.test(e.message));
  usage([["node", "http://n"]], [pinned], /--node, or --relay: a command goes to one of them/);
  usage([["node", true]], [], /--node URL/);
});

test("refusals of the command line come before the network: exit 2, and 78 for a relay given to the chain that cannot be one", async () => {
  const dir = project();
  writeFileSync(join(dir, "grain.json"), JSON.stringify({ slug: "x", entry: { chat: {} } }));
  for (const [args, pattern] of [
    [["profile", "--node", "http://127.0.0.1:1", "--relay", `wss://10.0.0.1:30335/#${"ab".repeat(32)}`], /one of them/],
    // No command names a network: the SDK is of its release's, and a registry is a node's.
    [["profile", "--network", "mainnet"], /--network/],
    [["status", "--network", "mainnet"], /--network/],
    // A server's pairing is of the Salarium chain: nothing is paired by a scan with a registry of one's own.
    [["pair", "--node", "http://127.0.0.1:1"], /--node/],
  ]) {
    const r = await grain(args, dir);
    assert.equal(r.code, 2, `${args.join(" ")}: ${r.stderr}`);
    assert.match(r.stderr, pattern);
  }
  // The chain's commands take a relay pinned by its certificate or a relay's ticket, and refuse any other: before
  // the network is asked, and before a key is made.
  for (const command of [["status"], ["pair", "--app", "chess"]]) {
    const pinned = await grain([...command, "--relay", "wss://10.0.0.1:30335/"], dir);
    assert.equal(pinned.code, 78, `${command[0]}: ${pinned.stderr}`);
    assert.match(pinned.stderr, /relay 1 given: not wss:\/\/host:port\/#<the SHA-256 of its certificate, 64 hex>, and no relay's ticket/);
  }
  assert.match(readFileSync(join(dir, ".grain", "log.jsonl"), "utf8"), /"reason":"relay_given_form"/);
  assert.ok(!existsSync(join(dir, ".grain", "pair.key")), "no key made");
});

test("a command of the registry on the release's network says at once what has not moved to the chain yet: it asks nobody, and makes or signs nothing", async () => {
  const dir = project();
  writeFileSync(join(dir, "grain.json"), JSON.stringify({ slug: "chess", entry: { chat: {} } }));
  for (const args of [
    ["profile"], ["bind", "--handle", "@chess", "--slug", "chess"], ["app-key", "make", "--slug", "chess"], ["sponsor"],
    // Relays named change nothing — one that could be a relay, or none: they are the chain's, and name no registry.
    ["profile", "--relay", `wss://10.0.0.1:30335/#${"ab".repeat(32)}`], ["profile", "--relay", "wss://10.0.0.1:30335/"],
    // Said before a key file is asked for, a flag missed or a file read: nobody makes a key for a call that cannot be sent.
    ["rate", "--slug", "chess", "--score", "5", "--key", "no-such.key"],
  ]) {
    const r = await grain(args, dir);
    assert.equal(r.code, 1, `${args.join(" ")}: ${r.stdout}${r.stderr}`);
    assert.match(r.stderr, new RegExp(`^error: grain ${args[0]} asks the registry .* has not moved to the Salarium chain yet: it is coming`), args.join(" "));
    assert.match(r.stderr, /grain publish \(an app's page\), grain pair and grain status \(its server, paired by a scan in the owner's Saltix\), grain configure and grain access \(its server keys, who may use it\), grain fund, grain retire, grain show, grain faucet, grain doctor/);
    assert.equal(r.stdout, "", `${args.join(" ")} says nothing else: no note of a release behind`);
  }
  // Taking an app off is the chain's: with no key file to sign it, said so before any relay is asked.
  const unsigned = await grain(["retire", "--slug", "chess", "--key", "no-such.key"], dir);
  assert.equal(unsigned.code, 1, unsigned.stdout + unsigned.stderr);
  assert.match(unsigned.stderr, /no-such\.key: no key file\. An app is taken off by the account that owns its name: name its key file with --key — an app its owner made in Saltix is taken off there/);
  // A call that cannot be sent made no key, and nothing of the project changed but its steps' log.
  assert.deepEqual(readdirSync(join(dir, ".grain")), ["log.jsonl"]);
  assert.deepEqual(readdirSync(dir).sort(), [".grain", "grain.json", "owner.key"]);
  // What works on this computer still does: a contact that needs no network, a key made for later.
  writeFileSync(join(dir, "connect.json"), JSON.stringify({ version: 1, subject: { grain: { slug: "chess" } }, texts: {}, website: null, support: null, terms: null }));
  const support = await grain(["support", "mailto:help@chess.app"], dir);
  assert.equal(support.code, 0, support.stderr);
});
