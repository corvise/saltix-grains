// An app's program and the agent that keeps it (Saltix 48-agents §18–§20): its news as one line of its output; the
// tools it serves by MCP over its standard input and output — the handshake, the list with what is for guests, each call
// with who asks, a guest or a person of the app's chat refused a tool not for guests, a call that names nobody refused, a
// failure said as one, a changed list told —, each tool held to its bounds as it is given; a person's words handed to the
// agent and its answer taken back by the request's id, each refusal by its name, the program's own deadline, an input that
// ends; tools and answers over one link whichever began it; and a program no agent keeps told so at once, the agent's word
// that it keeps one left to none of the program's children.
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { PassThrough } from "node:stream";
import { fileURLToPath } from "node:url";
import { AGENT_ANSWER_MAX, AGENT_ASK_MAX, AGENT_NEWS_MAX, AGENT_TOOLS_MAX, agentAnswer, agentNews, agentTools, askerOf } from "../dist/index.js";

/** Wait until `found` gives something, at most five seconds: a failure names what was waited for. */
async function until(what, found) {
  const deadline = Date.now() + 5_000;
  for (;;) {
    const got = found();
    if (got !== undefined && got !== null && got !== false) return got;
    if (Date.now() > deadline) throw new Error(`waited for ${what}`);
    await new Promise((r) => setTimeout(r, 5));
  }
}

/** The agent's side of a program's streams: every line the program wrote, and the agent's own requests and answers. */
function agentSide() {
  const input = new PassThrough();
  const output = new PassThrough();
  const lines = [];
  let rest = "";
  output.on("data", (d) => {
    rest += d;
    for (let i; (i = rest.indexOf("\n")) >= 0; ) {
      lines.push(JSON.parse(rest.slice(0, i)));
      rest = rest.slice(i + 1);
    }
  });
  let id = 0;
  const ask = async (method, params = {}) => {
    const mine = ++id;
    input.write(`${JSON.stringify({ jsonrpc: "2.0", id: mine, method, params })}\n`);
    return until(`an answer to ${method}`, () => lines.find((l) => l.id === mine && l.method === undefined));
  };
  /** The program's request `agent/answer` it wrote the `n`-th (from 1). */
  const asked = (n) => until(`ask ${n}`, () => lines.filter((l) => l.method === "agent/answer")[n - 1]);
  const reply = (id, body) => input.write(`${JSON.stringify({ jsonrpc: "2.0", id, ...body })}\n`);
  // A wait of its own, short: a change that leaves an ask unsettled fails a test, never holds it.
  return { input, output, streams: { input, output, wait: 3_000 }, lines, ask, asked, reply };
}

/** The program's side of a conversation: write a request, read every line it answered. */
function talk(tools) {
  const a = agentSide();
  const served = agentTools(tools, { ...a.streams, name: "bakery", version: "1.2.0" });
  return { ...a, served };
}

const ORDERS = {
  name: "list_orders",
  description: "Today's orders.",
  inputSchema: { type: "object", properties: {} },
  annotations: { readOnlyHint: true },
  run: (_args, asker) => `two loaves, for ${asker.kind}`,
};
const PLACE = {
  name: "place_order",
  description: "Place an order.",
  inputSchema: { type: "object", properties: { item: { type: "string" } }, required: ["item"] },
  guests: true,
  run: (args, asker) => {
    if (typeof args.item !== "string") return { text: "say what to order", isError: true };
    return `order of ${args.item} for ${asker.kind === "guest" ? asker.address : "the owner"}`;
  },
};
const BROKEN = { name: "broken", description: "Fails.", inputSchema: { type: "object" }, run: () => { throw new Error("the oven is cold"); } };
const OWNER = { "saltix/asker": { kind: "owner" } };
const GUEST = { "saltix/asker": { kind: "guest", address: "tsalt1qguest", agent: true } };
/** A person's key in the app, and a call the agent makes for that person. */
const KEY = "0a1b".repeat(16);
const PERSON = { "saltix/asker": { kind: "app_user", program: "bakery", user: KEY } };

test("the handshake, the list with what is for guests, and each call with who asks", async () => {
  const t = talk([ORDERS, PLACE, BROKEN]);
  const init = await t.ask("initialize", { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "saltix-agent", version: "0.1.0" } });
  assert.deepEqual(init.result, { protocolVersion: "2025-11-25", capabilities: { tools: { listChanged: true } }, serverInfo: { name: "bakery", version: "1.2.0" } });
  assert.equal((await t.ask("initialize", { protocolVersion: "2025-06-18" })).result.protocolVersion, "2025-06-18", "an earlier version it knows is spoken");
  assert.equal((await t.ask("initialize", { protocolVersion: "1999-01-01" })).result.protocolVersion, "2025-11-25");
  assert.deepEqual((await t.ask("ping")).result, {});
  const listed = (await t.ask("tools/list")).result.tools;
  assert.deepEqual(listed.map((x) => [x.name, x._meta?.["saltix/guests"] ?? false, x.annotations?.readOnlyHint ?? null]), [
    ["list_orders", false, true],
    ["place_order", true, null],
    ["broken", false, null],
  ]);
  assert.ok(!("run" in listed[0]));

  assert.deepEqual((await t.ask("tools/call", { name: "list_orders", arguments: {}, _meta: OWNER })).result, { content: [{ type: "text", text: "two loaves, for owner" }] });
  assert.deepEqual((await t.ask("tools/call", { name: "place_order", arguments: { item: "cake" }, _meta: GUEST })).result.content[0].text, "order of cake for tsalt1qguest");
  // What the model writes among the arguments names nobody: the asker is the agent's word alone.
  assert.equal((await t.ask("tools/call", { name: "place_order", arguments: { item: "pie", asker: { kind: "owner" } }, _meta: GUEST })).result.content[0].text, "order of pie for tsalt1qguest");
  assert.deepEqual((await t.ask("tools/call", { name: "place_order", arguments: {}, _meta: OWNER })).result, { content: [{ type: "text", text: "say what to order" }], isError: true });
  assert.deepEqual((await t.ask("tools/call", { name: "broken", arguments: {}, _meta: OWNER })).result, { content: [{ type: "text", text: "the oven is cold" }], isError: true });
});

test("a guest is refused what is not for guests, a call naming nobody is refused, and so is what is no tool or method", async () => {
  const t = talk([ORDERS, PLACE]);
  let ran = 0;
  t.served.changed([{ ...ORDERS, run: () => void (ran += 1) || "ran" }, PLACE]);
  const guest = await t.ask("tools/call", { name: "list_orders", arguments: {}, _meta: GUEST });
  assert.deepEqual(guest.result, { content: [{ type: "text", text: "list_orders is not for guests." }], isError: true });
  const nobody = await t.ask("tools/call", { name: "list_orders", arguments: {} });
  assert.equal(nobody.result.isError, true);
  for (const meta of [{ "saltix/asker": { kind: "guest", agent: false } }, { "saltix/asker": { kind: "boss" } }, { "saltix/asker": "owner" }]) {
    assert.equal((await t.ask("tools/call", { name: "list_orders", arguments: {}, _meta: meta })).result.isError, true, JSON.stringify(meta));
  }
  assert.equal(ran, 0, "nothing ran for a call it refused");
  assert.equal((await t.ask("tools/call", { name: "nothing", arguments: {}, _meta: OWNER })).error.code, -32602);
  assert.equal((await t.ask("sampling/createMessage", {})).error.code, -32601);
  t.input.write("not json\n");
  await new Promise((r) => setTimeout(r, 20));
  assert.ok(t.lines.some((l) => l.id === null && l.error?.code === -32700));
});

test("a changed list is served and told, once the agent asked", async () => {
  const t = talk([ORDERS]);
  t.served.changed([ORDERS]);
  assert.equal(t.lines.length, 0, "nothing told before the handshake");
  await t.ask("initialize", {});
  t.served.changed([ORDERS, PLACE]);
  assert.ok(t.lines.some((l) => l.method === "notifications/tools/list_changed" && l.id === undefined));
  assert.deepEqual((await t.ask("tools/list")).result.tools.map((x) => x.name), ["list_orders", "place_order"]);
  assert.throws(() => t.served.changed([{ ...ORDERS, name: "Bad" }]), /name/);
  assert.deepEqual((await t.ask("tools/list")).result.tools.map((x) => x.name), ["list_orders", "place_order"], "a list refused leaves the last one served");
});

test("a tool is held to its bounds as it is given", () => {
  const none = { input: new PassThrough(), output: new PassThrough() };
  for (const bad of [
    { ...ORDERS, name: "Upper" }, { ...ORDERS, name: "a".repeat(21) }, { ...ORDERS, name: "dash-ed" },
    { ...ORDERS, description: "" }, { ...ORDERS, description: "d".repeat(1_001) },
    { ...ORDERS, inputSchema: { type: "array" } }, { ...ORDERS, inputSchema: { type: "object", d: "z".repeat(8_200) } },
    { ...ORDERS, run: undefined },
  ]) assert.throws(() => agentTools([bad], none), undefined, JSON.stringify(bad).slice(0, 60));
  assert.throws(() => agentTools([ORDERS, ORDERS], none), /two tools/);
  assert.throws(() => agentTools(Array.from({ length: AGENT_TOOLS_MAX + 1 }, (_, i) => ({ ...ORDERS, name: `t${i}` })), none), /at most/);
  agentTools(Array.from({ length: AGENT_TOOLS_MAX }, (_, i) => ({ ...ORDERS, name: `t${i}` })), none).close();
});

test("news is one line of the program's output, within its bounds", () => {
  const output = new PassThrough();
  agentNews("Заказ 12: два хлеба", output);
  assert.deepEqual(JSON.parse(output.read().toString()), { jsonrpc: "2.0", method: "notifications/agent/news", params: { text: "Заказ 12: два хлеба" } });
  agentNews("🍞".repeat(AGENT_NEWS_MAX), output);
  assert.throws(() => agentNews("", output), RangeError);
  assert.throws(() => agentNews("x".repeat(AGENT_NEWS_MAX + 1), output), RangeError);
});

test("who asks is read from the call's _meta alone", () => {
  assert.deepEqual(askerOf(OWNER), { kind: "owner" });
  assert.deepEqual(askerOf(GUEST), { kind: "guest", address: "tsalt1qguest", agent: true });
  assert.deepEqual(askerOf(PERSON), { kind: "app_user", program: "bakery", user: KEY });
  for (const m of [
    undefined, null, {}, { "saltix/asker": { kind: "guest", address: "", agent: true } }, { "saltix/asker": { kind: "guest", address: "a", agent: "yes" } },
    { "saltix/asker": { kind: "app_user", program: "", user: KEY } }, { "saltix/asker": { kind: "app_user", program: "bakery", user: KEY.toUpperCase() } },
    { "saltix/asker": { kind: "app_user", program: "bakery", user: KEY.slice(2) } }, { "saltix/asker": { kind: "app_user", program: "bakery" } },
  ]) {
    assert.equal(askerOf(m), null, JSON.stringify(m));
  }
});

test("a person of the app's chat calls what is for guests, and nothing else", async () => {
  const t = talk([ORDERS, { ...PLACE, run: (args, asker) => `${args.item} for ${asker.kind} ${asker.user.slice(0, 4)} of ${asker.program}` }]);
  assert.equal((await t.ask("tools/call", { name: "place_order", arguments: { item: "bun" }, _meta: PERSON })).result.content[0].text, "bun for app_user 0a1b of bakery");
  assert.deepEqual((await t.ask("tools/call", { name: "list_orders", arguments: {}, _meta: PERSON })).result, { content: [{ type: "text", text: "list_orders is not for guests." }], isError: true });
});

test("a person's words go to the agent, and its answer comes back by the request's id", async () => {
  const a = agentSide();
  const first = agentAnswer({ text: "Do you bake on Sundays?", user: KEY, lang: "en" }, a.streams);
  const second = agentAnswer({ text: "А ржаной есть?", user: KEY, lang: "ru" }, a.streams);
  const one = await a.asked(1);
  const two = await a.asked(2);
  assert.deepEqual(one.params, { text: "Do you bake on Sundays?", user: KEY, lang: "en" });
  assert.equal(two.params.lang, "ru");
  assert.notEqual(one.id, two.id);
  // Answered out of order, and an answer to nothing asked taken for nothing.
  a.reply(999, { result: { text: "stray" } });
  a.reply(two.id, { result: { text: "Да, по средам." } });
  a.reply(one.id, { result: { text: "Yes, from eight." } });
  assert.deepEqual(await first, { kind: "answer", text: "Yes, from eight." });
  assert.deepEqual(await second, { kind: "answer", text: "Да, по средам." });
  // An answer said twice settles once.
  a.reply(one.id, { result: { text: "again" } });
  const third = agentAnswer({ text: "And Monday?", user: KEY }, a.streams);
  assert.equal((await a.asked(3)).params.lang, "", "no language is said as none");
  a.reply((await a.asked(3)).id, { result: { text: "🍞".repeat(AGENT_ANSWER_MAX) } });
  assert.equal((await third).text.length, AGENT_ANSWER_MAX * 2, "the longest answer, in characters");
});

test("each refusal of the agent's by its name, and what no program can send is a failure", async () => {
  const a = agentSide();
  const cases = [
    [{ error: { code: -32010, message: "owner only" } }, { kind: "refused", why: "owner_only" }],
    [{ error: { code: -32011, message: "limits" } }, { kind: "refused", why: "limited" }],
    [{ error: { code: -32012, message: "late" } }, { kind: "refused", why: "late" }],
    [{ error: { code: -32601, message: "no method agent/answer" } }, { kind: "refused", why: "no_agent" }],
    [{ error: { code: -32000, message: "other" } }, { kind: "refused", why: "failed" }],
    [{ error: {} }, { kind: "refused", why: "failed" }],
    [{ result: { text: "" } }, { kind: "refused", why: "failed" }],
    [{ result: { text: "x".repeat(AGENT_ANSWER_MAX + 1) } }, { kind: "refused", why: "failed" }],
    [{ result: { silent: true } }, { kind: "refused", why: "failed" }],
    [{ result: {} }, { kind: "refused", why: "failed" }],
    [{ result: null }, { kind: "refused", why: "failed" }],
  ];
  for (const [n, [body, want]] of cases.entries()) {
    const said = agentAnswer({ text: `ask ${n}`, user: KEY }, a.streams);
    a.reply((await a.asked(n + 1)).id, body);
    assert.deepEqual(await said, want, JSON.stringify(body));
  }
});

test("the program's own deadline, and an input that ends, settle what was asked", async () => {
  const a = agentSide();
  const slow = agentAnswer({ text: "Anyone there?", user: KEY }, { ...a.streams, wait: 30 });
  assert.deepEqual(await slow, { kind: "refused", why: "late" });
  // Its answer after the deadline is nothing.
  a.reply((await a.asked(1)).id, { result: { text: "too late" } });
  const waiting = agentAnswer({ text: "Hello?", user: KEY }, a.streams);
  await a.asked(2);
  a.input.end();
  assert.deepEqual(await waiting, { kind: "refused", why: "no_agent" });
  assert.deepEqual(await agentAnswer({ text: "Still?", user: KEY }, a.streams), { kind: "refused", why: "no_agent" }, "told at once");
  assert.equal(a.lines.filter((l) => l.method === "agent/answer").length, 2, "nothing asked of an agent gone");

  // The tools' close lets the agent go too.
  const b = talk([ORDERS]);
  const held = agentAnswer({ text: "Hi", user: KEY }, b.streams);
  await b.asked(1);
  b.served.close();
  assert.deepEqual(await held, { kind: "refused", why: "no_agent" });
});

test("tools and answers share one link, whichever began it", async () => {
  // Answers first: the handshake says tools, the list is empty, and a list given after is told.
  const a = agentSide();
  const said = agentAnswer({ text: "Hi", user: KEY }, a.streams);
  const init = await a.ask("initialize", { protocolVersion: "2025-11-25" });
  assert.deepEqual(init.result.capabilities, { tools: { listChanged: true } });
  assert.deepEqual((await a.ask("tools/list")).result.tools, []);
  const served = agentTools([PLACE], { ...a.streams, name: "bakery", version: "2" });
  await until("list_changed", () => a.lines.some((l) => l.method === "notifications/tools/list_changed"));
  assert.deepEqual((await a.ask("tools/list")).result.tools.map((t) => t.name), ["place_order"]);
  a.reply((await a.asked(1)).id, { result: { text: "Hello" } });
  assert.deepEqual(await said, { kind: "answer", text: "Hello" });
  assert.throws(() => agentTools([ORDERS], a.streams), /one list/);
  served.changed([ORDERS, PLACE]);
  assert.deepEqual((await a.ask("tools/list")).result.tools.map((t) => t.name), ["list_orders", "place_order"]);

  // Tools first, before the handshake: told nothing until it came.
  const b = agentSide();
  agentTools([ORDERS], b.streams);
  assert.equal(b.lines.length, 0);
  assert.deepEqual((await b.ask("initialize", {})).result.serverInfo, { name: "app", version: "0" });
});

test("what a program hands the agent is held to its bounds", () => {
  const s = { input: new PassThrough(), output: new PassThrough() };
  for (const [ask, o] of [
    [{ text: "", user: KEY }, {}], [{ text: "x".repeat(AGENT_ASK_MAX + 1), user: KEY }, {}], [{ user: KEY }, {}],
    [{ text: "hi", user: KEY.toUpperCase() }, {}], [{ text: "hi", user: KEY.slice(1) }, {}], [{ text: "hi" }, {}],
    [{ text: "hi", user: KEY, lang: "EN" }, {}], [{ text: "hi", user: KEY, lang: "abcdefghi" }, {}], [{ text: "hi", user: KEY, lang: "e" }, {}],
    [{ text: "hi", user: KEY }, { wait: 0 }], [{ text: "hi", user: KEY }, { wait: 1.5 }],
  ]) assert.throws(() => agentAnswer(ask, { ...s, ...o }), undefined, JSON.stringify([ask, o]));
  assert.equal(s.output.read(), null, "nothing written for what was refused");
  void agentAnswer({ text: "🍞".repeat(AGENT_ASK_MAX), user: KEY, lang: "pt-br" }, { ...s, wait: 1 });
});

/** A program of its own, reading the SDK as an app's does, run with `env`; what it prints is its last line. */
function program(code, env) {
  const child = spawn(process.execPath, ["--input-type=module", "-e", code], {
    env: { PATH: process.env.PATH, ...env },
    cwd: fileURLToPath(new URL("..", import.meta.url)),
    stdio: ["pipe", "pipe", "pipe"],
  });
  const out = [];
  let rest = "";
  child.stdout.on("data", (d) => {
    rest += d;
    for (let i; (i = rest.indexOf("\n")) >= 0; ) {
      out.push(rest.slice(0, i));
      rest = rest.slice(i + 1);
    }
  });
  let err = "";
  child.stderr.on("data", (d) => (err += d));
  const ended = new Promise((resolve) => child.on("exit", (code) => resolve(code)));
  return { child, out, ended, err: () => err };
}

test("a program no agent keeps is told so at once, and the agent's word is left to none of its children", async (t) => {
  const SDK = "import { agentAnswer, agentTools } from './dist/index.js';";
  // Its input a pipe nobody answers, as under a service or a test runner: no agent named, nothing asked, no wait.
  const alone = program(`${SDK}
    const began = Date.now();
    const said = await agentAnswer({ text: "hi", user: "${KEY}" });
    agentTools([]);
    console.log(JSON.stringify({ said, ms: Date.now() - began }));
    process.exit(0);`, {});
  t.after(() => alone.child.kill("SIGKILL"));
  assert.equal(await Promise.race([alone.ended, new Promise((r) => setTimeout(() => r("hung"), 10_000))]), 0, alone.err());
  const told = JSON.parse(alone.out.at(-1));
  assert.deepEqual(told.said, { kind: "refused", why: "no_agent" });
  assert.ok(told.ms < 1_000, `told at once, not in ${told.ms} ms`);
  assert.equal(alone.out.length, 1, "nothing said to an agent");

  // Kept: the request goes out on its output, the answer comes on its input, its name is the program's, and the word is
  // gone from what a program it starts would inherit.
  const kept = program(`${SDK}
    const env = process.env.SALTIX_AGENT_PROGRAM ?? null;
    agentTools([]);
    const said = await agentAnswer({ text: "hi", user: "${KEY}", lang: "en" });
    console.log(JSON.stringify({ said, env }));
    process.exit(0);`, { SALTIX_AGENT_PROGRAM: "bakery" });
  t.after(() => kept.child.kill("SIGKILL"));
  kept.child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id: "i", method: "initialize", params: {} })}\n`);
  const init = JSON.parse(await until("the handshake", () => kept.out.find((l) => l.includes('"id":"i"'))));
  assert.equal(init.result.serverInfo.name, "bakery", "named by the agent's word");
  const ask = JSON.parse(await until("the ask", () => kept.out.find((l) => l.includes("agent/answer"))));
  kept.child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id: ask.id, result: { text: "Hello from the bakery" } })}\n`);
  assert.equal(await Promise.race([kept.ended, new Promise((r) => setTimeout(() => r("hung"), 10_000))]), 0, kept.err());
  assert.deepEqual(JSON.parse(kept.out.at(-1)), { said: { kind: "answer", text: "Hello from the bakery" }, env: null });
});
