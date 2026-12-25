// What a command's log takes of its chain's reach (src/reach.ts, `chainStep`): each event a step by its name, a refusal
// the step's reason, and the counts an event tells — what a look for relays kept is all counts. The log takes whole
// numbers under codes and nothing else (devlog.ts), so a relay is its place's number, and a found relay, which an
// event names by digits of its key, is not named at all. And a ticket a person was handed (`--relay SALARIUM-RELAY:…`):
// its relay kept in the project at once, and no word a tool suggests carrying the ticket.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { reachChain } from "@saltix/grain-server";
import { DevLog } from "../dist/devlog.js";
import { CHAIN_FILE, chainStep, reachFor, relayWords } from "../dist/reach.js";
import { scratch } from "../../../scripts/scratch.mjs";
import { goldenVectors } from "../../../scripts/vectors.mjs";

test("a command's log takes each event of its chain's reach as a step, with the counts it tells and no relay's key", () => {
  const dir = scratch("reach-log-");
  writeFileSync(join(dir, "grain.json"), "{}\n");
  const step = chainStep(new DevLog(dir, "publish", "test"));
  step({ event: "done", reader: 1, ms: 12 });
  step({ event: "refused", reader: 0, ms: 3, refusal: "no_answer" });
  step({ event: "looked", reader: 0, kept: 3, left: 1, refused: 2 });
  step({ event: "relays_kept", through: "pin", kept: 3, fresh: 2, places: 4, private: 1, unread: 0 });
  step({ event: "refused", reader: "0123456789abcdef", ms: 7, refusal: "no_answer" });
  step({ event: "look_missed", refusal: "no_answer" });
  step({ event: "pin_piped", reader: "0123456789abcdef", pin: 1 });
  step({ event: "pin_piped", reader: "0123456789abcdef", pin: 0, refusal: "unknown_relay" });
  step({ event: "relays_given", given: 1, fresh: 1, kept: 4, places: 5 });
  const written = readFileSync(join(dir, ".grain", "log.jsonl"), "utf8");
  // A line's own fields aside — its time, its run, its command, how long the command has run.
  const told = written.trim().split("\n").map((line) => JSON.parse(line)).map(({ at, tool, run, command, ms, ...rest }) => rest);
  assert.deepEqual(told, [
    { step: "chain_done", outcome: "ok", reader: 1 },
    { step: "chain_refused", outcome: "refused", reason: "no_answer", reader: 0 },
    { step: "chain_looked", outcome: "ok", reader: 0, kept: 3, left: 1, refused: 2 },
    { step: "chain_relays_kept", outcome: "ok", kept: 3, fresh: 2, places: 4, private: 1, unread: 0 },
    { step: "chain_refused", outcome: "refused", reason: "no_answer" },
    { step: "chain_look_missed", outcome: "refused", reason: "no_answer" },
    { step: "chain_pin_piped", outcome: "ok", pin: 1 },
    { step: "chain_pin_piped", outcome: "refused", reason: "unknown_relay", pin: 0 },
    { step: "chain_relays_given", outcome: "ok", given: 1, fresh: 1, kept: 4, places: 5 },
  ]);
  assert.doesNotMatch(written, /0123456789abcdef/);
});

test("a relay taken by its ticket is kept in the project at once, and the words a tool suggests carry the lines given and never a ticket", async () => {
  // The chain's client's own vector of a look names relays of its network by their tickets; that network stands in
  // the release's place, reached through a line given — a development network's relays are.
  const vectors = goldenVectors("client-tasks-v1.json");
  const network = {
    genesis: Uint8Array.from(Buffer.from(vectors.genesis.slice(2), "hex")),
    checkpoint: vectors.runs.find((run) => run.name.startsWith("a start at a checkpoint: the passage its block ends asked of the node")).task.checkpoint,
  };
  const [relay] = vectors.runs.find((run) => run.name.startsWith("relays found")).steps.at(-1).step.done.relays;
  const line = `wss://relay-a.example.org:30335/#${"ab".repeat(32)}`;
  const ask = async () => {
    throw new Error("asked before a task");
  };
  const reach = (options) => reachChain({ ...options, network, ask });
  const kept = (dir) => join(dir, CHAIN_FILE);
  // Lines alone: nothing is written before the command keeps what its client holds.
  const plain = scratch("reach-lines-");
  await reachFor(plain, [line], new DevLog(plain, "publish", "test"), reach);
  assert.equal(existsSync(kept(plain)), false);
  // A ticket among them: its relay is in the project's file before the command asks anything.
  const dir = scratch("reach-ticket-");
  writeFileSync(join(dir, "grain.json"), "{}\n");
  await reachFor(dir, [line, relay.ticket], new DevLog(dir, "publish", "test"), reach);
  const found = JSON.parse(JSON.parse(readFileSync(kept(dir), "utf8")).saved).found;
  assert.deepEqual(found.relays.map((each) => [each.ticket, each.through_pin, each.node_key]), [[relay.ticket, true, relay.node_key]]);
  const log = readFileSync(join(dir, ".grain", "log.jsonl"), "utf8");
  assert.match(log, /"step":"chain_relays_given","outcome":"ok"/);
  assert.ok(!log.includes(relay.ticket.slice(15, 40)), "the log tells counts, never a ticket");
  // The words that reach the same relays again: each line as given, and no ticket, in whatever case it was typed.
  assert.equal(relayWords([line, relay.ticket, ` ${relay.ticket.toLowerCase()}`]), ` --relay ${line}`);
  assert.equal(relayWords([relay.ticket]), "");
  assert.equal(relayWords([]), "");
});
