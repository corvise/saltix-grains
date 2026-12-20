// An app's program and the agent that keeps it running on its owner's computer (Saltix 48-agents §18–§20): what the
// program tells its agent — news, which the owner reads as a card —, the tools it serves it — what the app can do, for
// the owner's own session and, where the program says so, for the owner's guests and the app's people —, and the words of
// a person in the app's chat it hands the agent to answer as the app. All of it is JSON-RPC 2.0 lines on the program's
// standard output, the Model Context Protocol's own transport, and what the agent says back is read from its standard
// input. Nothing to install and no port: whose output a line is says who speaks.
import { createInterface, type Interface } from "node:readline";
import type { Readable, Writable } from "node:stream";

/** The longest news, in characters (48-agents §18.2). */
export const AGENT_NEWS_MAX = 2_000;
/** A tool's name: short enough that the agent's `mcp__app_<program>__<tool>` stays within a model's 64 characters. */
export const AGENT_TOOL_NAME = /^[a-z][a-z0-9_]{0,19}$/;
/** The bounds of a program's tools (48-agents §19.2): a description's characters, a schema's bytes, the tools. */
export const AGENT_TOOL_TEXT_MAX = 1_000;
export const AGENT_TOOL_SCHEMA_MAX = 8 * 1024;
export const AGENT_TOOLS_MAX = 32;
/** The longest words of a person a program hands the agent, in characters (48-agents §20.1, `GUEST_TEXT_MAX`); an app's
 *  chat takes 2 000. */
export const AGENT_ASK_MAX = 4_000;
/** The longest answer the agent gives, in characters (48-agents §20.1): what a card's text block holds. */
export const AGENT_ANSWER_MAX = 4_000;
/** How long a program waits for an answer: the agent's own `ANSWER_WAIT` (90 s), and the time its word takes to come. */
export const AGENT_ANSWER_WAIT_MS = 100_000;
/** The versions of MCP this program speaks, the newest first. */
const MCP_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
/** What the agent answers `agent/answer` with when it does not (48-agents §20.1); any other error is `failed`. */
const ANSWER_REFUSALS: Record<number, "owner_only" | "limited" | "late" | "no_agent"> = { [-32010]: "owner_only", [-32011]: "limited", [-32012]: "late", [-32601]: "no_agent" };

/** The program's name as the agent that keeps it names it (48-agents §18.1, `SALTIX_AGENT_PROGRAM`), taken as this module
 *  is read and taken out of the environment: the word is the program's own, and a program it starts — which would read
 *  the same standard input, or none — is kept by no agent. */
const KEPT_AS: string | null = (() => {
  const name = process.env.SALTIX_AGENT_PROGRAM;
  delete process.env.SALTIX_AGENT_PROGRAM;
  return name ? name : null;
})();

/** Who asks for a call, as the agent says it (48-agents §19.3, §19.4, §20.3): its owner's own session, a guest whose
 *  address a relay proved, or a person of this app's chat by their key in the app — never what the model wrote among the
 *  arguments. */
export type AgentAsker =
  | { kind: "owner" }
  | { kind: "guest"; address: string; agent: boolean }
  | { kind: "app_user"; program: string; user: string };

export interface AgentTool {
  name: string;
  /** What it does, for the model that calls it. */
  description: string;
  /** Its arguments, a JSON Schema object. What comes is the model's: check it as anything a stranger sent. */
  inputSchema: { type: "object"; [key: string]: unknown };
  /** Whether others than the owner may call it too: the owner's guests, and the people of the app's chat the agent
   *  answers for the app. Default: the owner's alone. */
  guests?: boolean;
  /** Hints for the model (`readOnlyHint`, `destructiveHint`…), never a permission. */
  annotations?: Record<string, unknown>;
  /** The call: what the model reads back, or a failure it reads as one. A throw is a failure with its message. */
  run: (args: Record<string, unknown>, asker: AgentAsker) => Promise<string | { text: string; isError?: boolean }> | string | { text: string; isError?: boolean };
}

/** The streams a program speaks to its agent by, for a test: the process's own by default — and then only where an agent
 *  keeps the program, which it says by `SALTIX_AGENT_PROGRAM`. */
export interface AgentLinkOptions {
  input?: Readable;
  output?: Writable;
}

export interface AgentToolsOptions extends AgentLinkOptions {
  /** The program's name and version, as the agent's log shows them: by default the name the agent keeps it by. */
  name?: string;
  version?: string;
}

/** What the agent made of a person's words (48-agents §20.1): an answer to send as the app's, or why there is none —
 *  the owner lets the agent answer nobody but them (`owner_only`), the day's share is spent (`limited`), it did not
 *  answer in time (`late`), no agent keeps this program or the one that does answers no app's chat (`no_agent`), or its
 *  run failed or what it said is nothing a program can send (`failed`). Either way the request is the program's to
 *  answer: a person's request waits for its answer. */
export type AgentAnswer =
  | { kind: "answer"; text: string }
  | { kind: "refused"; why: "owner_only" | "limited" | "late" | "no_agent" | "failed" };

export interface AgentAsk {
  /** The person's words, 1 to [AGENT_ASK_MAX] characters. */
  text: string;
  /** The person's key in the app, 64 hex (`ask.key`): a name of this app's alone. */
  user: string;
  /** The language the person's Saltix shows (`ask.lang`), or "". */
  lang?: string;
}

export interface AgentAnswerOptions extends AgentLinkOptions {
  /** How long to wait, in milliseconds: [AGENT_ANSWER_WAIT_MS] by default. */
  wait?: number;
}

/** Tell the agent that keeps this program something its owner should read (48-agents §18.2): a line of the program's
 *  output, 1 to [AGENT_NEWS_MAX] characters. The owner gets it as a card, quoted — no model runs for it. */
export function agentNews(text: string, output: Writable = process.stdout): void {
  const length = [...text].length;
  if (length < 1 || length > AGENT_NEWS_MAX) throw new RangeError(`news is 1 to ${AGENT_NEWS_MAX} characters, not ${length}`);
  output.write(`${JSON.stringify({ jsonrpc: "2.0", method: "notifications/agent/news", params: { text } })}\n`);
}

/** A tool's own bounds (48-agents §19.2), checked as they are given, so a program never serves one its agent leaves out. */
function checked(tools: readonly AgentTool[]): AgentTool[] {
  if (tools.length > AGENT_TOOLS_MAX) throw new RangeError(`at most ${AGENT_TOOLS_MAX} tools, not ${tools.length}`);
  const names = new Set<string>();
  for (const t of tools) {
    if (!AGENT_TOOL_NAME.test(t.name)) throw new TypeError(`a tool's name is [a-z][a-z0-9_]{0,19}: ${JSON.stringify(t.name)}`);
    if (names.has(t.name)) throw new TypeError(`two tools named ${t.name}`);
    names.add(t.name);
    const words = [...(t.description ?? "")].length;
    if (words < 1 || words > AGENT_TOOL_TEXT_MAX) throw new TypeError(`${t.name}: its description is 1 to ${AGENT_TOOL_TEXT_MAX} characters`);
    if (t.inputSchema?.type !== "object") throw new TypeError(`${t.name}: its inputSchema is a JSON Schema object`);
    if (Buffer.byteLength(JSON.stringify(t.inputSchema)) > AGENT_TOOL_SCHEMA_MAX) throw new TypeError(`${t.name}: its inputSchema is past ${AGENT_TOOL_SCHEMA_MAX} bytes`);
    if (typeof t.run !== "function") throw new TypeError(`${t.name}: it has no run`);
  }
  return [...tools];
}

/** The asker of a call as the agent says it in `_meta`, or null: a call that names none is no agent's. */
export function askerOf(meta: unknown): AgentAsker | null {
  const a = (meta as Record<string, unknown> | undefined)?.["saltix/asker"] as Record<string, unknown> | undefined;
  if (a?.kind === "owner") return { kind: "owner" };
  if (a?.kind === "guest" && typeof a.address === "string" && a.address.length > 0 && typeof a.agent === "boolean") {
    return { kind: "guest", address: a.address, agent: a.agent };
  }
  if (a?.kind === "app_user" && typeof a.program === "string" && a.program.length > 0 && typeof a.user === "string" && USER.test(a.user)) {
    return { kind: "app_user", program: a.program, user: a.user };
  }
  return null;
}

/** A person's key in an app, as a request's `key` gives it. */
const USER = /^[0-9a-f]{64}$/;
/** A language as a chat names it: "" or 2–8 of `[a-z-]`. */
const LANG = /^([a-z-]{2,8})?$/;

/**
 * The one link of a program's standard input and output with the agent that keeps it: what the agent asks — MCP's
 * handshake, the tools and their calls — answered, and what the program asked — a person's words — taken back by its
 * request's id. Tools and answers share it, since one input is read by one reader.
 */
class AgentLink {
  private served: AgentTool[] = [];
  private named = false;
  private info = { name: KEPT_AS ?? "app", version: "0" };
  private initialized = false;
  private readonly lines: Interface;
  private readonly asked = new Map<number, (answer: AgentAnswer) => void>();
  private nextId = 1;
  ended = false;

  constructor(input: Readable, private readonly output: Writable) {
    this.lines = createInterface({ input, crlfDelay: Infinity });
    this.lines.on("line", (line) => this.heard(line));
    // Its input ended or was let go: no agent hears the program any more, and no answer comes.
    this.lines.on("close", () => this.end());
  }

  /** The tools served from now on: the first list, or a list changed — told the agent once it asked. */
  serve(tools: AgentTool[], first: boolean, info?: { name?: string; version?: string }): void {
    if (first && this.named) throw new Error("agentTools serves one list: its changed() serves another");
    this.served = tools;
    if (first) {
      this.named = true;
      this.info = { name: info?.name ?? KEPT_AS ?? "app", version: info?.version ?? "0" };
    }
    if (this.initialized && !this.ended) this.send({ method: "notifications/tools/list_changed" });
  }

  /** Ask the agent to answer a person's words, by a request of the program's own. */
  ask(ask: { text: string; user: string; lang: string }, wait: number): Promise<AgentAnswer> {
    if (this.ended) return Promise.resolve({ kind: "refused", why: "no_agent" });
    const id = this.nextId++;
    return new Promise((resolve) => {
      // Held, not let go: a program that awaits an answer is kept until it has one or is late.
      const timer = setTimeout(() => settle({ kind: "refused", why: "late" }), wait);
      const settle = (answer: AgentAnswer) => {
        clearTimeout(timer);
        this.asked.delete(id);
        resolve(answer);
      };
      this.asked.set(id, settle);
      this.send({ id, method: "agent/answer", params: ask });
    });
  }

  end(): void {
    if (this.ended) return;
    this.ended = true;
    this.lines.close();
    for (const settle of [...this.asked.values()]) settle({ kind: "refused", why: "no_agent" });
  }

  private send(message: object): void {
    this.output.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`);
  }

  private heard(line: string): void {
    let m: Record<string, unknown>;
    try {
      m = JSON.parse(line) as Record<string, unknown>;
    } catch {
      return this.send({ id: null, error: { code: -32700, message: "not JSON" } });
    }
    if (typeof m !== "object" || m === null) return;
    const { id, method } = m;
    if (typeof method !== "string") return this.answered(id, m);
    // A notification: nothing to say.
    if (id === undefined) return;
    const params = (typeof m.params === "object" && m.params !== null ? m.params : {}) as Record<string, unknown>;
    switch (method) {
      case "initialize": {
        const version = typeof params.protocolVersion === "string" ? params.protocolVersion : "";
        this.initialized = true;
        // Tools always: a list given after the handshake is told by list_changed, whatever began the link first.
        return this.send({
          id,
          result: {
            protocolVersion: MCP_VERSIONS.includes(version) ? version : MCP_VERSIONS[0],
            capabilities: { tools: { listChanged: true } },
            serverInfo: this.info,
          },
        });
      }
      case "ping":
        return this.send({ id, result: {} });
      case "tools/list":
        return this.send({
          id,
          result: {
            tools: this.served.map((t) => ({
              name: t.name,
              description: t.description,
              inputSchema: t.inputSchema,
              ...(t.annotations ? { annotations: t.annotations } : {}),
              ...(t.guests ? { _meta: { "saltix/guests": true } } : {}),
            })),
          },
        });
      case "tools/call":
        return void this.call(id, params);
      default:
        return this.send({ id, error: { code: -32601, message: `no method ${method}` } });
    }
  }

  /** The agent's answer to a request of the program's, by its id; an answer to nothing asked is nothing. */
  private answered(id: unknown, m: Record<string, unknown>): void {
    const settle = typeof id === "number" ? this.asked.get(id) : undefined;
    if (!settle) return;
    const error = m.error as { code?: unknown } | undefined;
    if (error !== undefined) return settle({ kind: "refused", why: (typeof error?.code === "number" && ANSWER_REFUSALS[error.code]) || "failed" });
    const r = m.result as Record<string, unknown> | undefined;
    if (typeof r?.text === "string") {
      const length = [...r.text].length;
      if (length >= 1 && length <= AGENT_ANSWER_MAX) return settle({ kind: "answer", text: r.text });
    }
    settle({ kind: "refused", why: "failed" });
  }

  private async call(id: unknown, params: Record<string, unknown>): Promise<void> {
    const tool = this.served.find((t) => t.name === params.name);
    const asker = askerOf(params._meta);
    const answer = (result: object) => this.send({ id, result });
    const failed = (text: string) => answer({ content: [{ type: "text", text }], isError: true });
    if (!tool) return this.send({ id, error: { code: -32602, message: `no tool ${JSON.stringify(params.name)}` } });
    if (!asker) return failed("This tool is called by the agent that keeps this program, which says who asks.");
    // The agent refuses this first; a program holds to it too.
    if (asker.kind !== "owner" && !tool.guests) return failed(`${tool.name} is not for guests.`);
    try {
      const args = typeof params.arguments === "object" && params.arguments !== null && !Array.isArray(params.arguments) ? (params.arguments as Record<string, unknown>) : {};
      const done = await tool.run(args, asker);
      const result = typeof done === "string" ? { text: done } : done;
      answer({ content: [{ type: "text", text: result.text }], ...(result.isError ? { isError: true } : {}) });
    } catch (e) {
      failed(e instanceof Error ? e.message : String(e));
    }
  }
}

const links = new WeakMap<Readable, AgentLink>();

/** The link over the given streams, or the process's own where an agent keeps it; none where nothing will answer. */
function linkOf(o: AgentLinkOptions): AgentLink | null {
  if (!o.input && (KEPT_AS === null || process.stdin.isTTY)) return null;
  const input = o.input ?? process.stdin;
  let link = links.get(input);
  if (!link) {
    link = new AgentLink(input, o.output ?? process.stdout);
    links.set(input, link);
  }
  return link;
}

/**
 * Serve `tools` to the agent that keeps this program (48-agents §19): it asks for them by MCP over the program's standard
 * input as the program begins, and calls them with who asks. One list a program: `changed` serves another and tells the
 * agent so; `close` lets the agent go — no tool is called and no answer comes after. A program that no agent keeps — run
 * in a terminal, or by a service — reads nothing and serves nothing.
 */
export function agentTools(tools: readonly AgentTool[], o: AgentToolsOptions = {}): { changed: (tools: readonly AgentTool[]) => void; close: () => void } {
  const first = checked(tools);
  const link = linkOf(o);
  if (!link) return { changed: (next) => void checked(next), close: () => undefined };
  link.serve(first, true, o);
  return { changed: (next) => link.serve(checked(next), false), close: () => link.end() };
}

/**
 * Hand a person's words in the app's chat to the agent that keeps this program, to answer as the app (48-agents §20):
 * resolves with what to send, or why there is nothing to — never throws for the agent's sake. Under the owner's word that the
 * agent answers anyone; within the guests' limits of the day; in [AGENT_ANSWER_WAIT_MS]. A program that no agent keeps is
 * told `no_agent` at once. Mount it on the chat's free words: `chat.text(async (ask) => …agentAnswer({ text: ask.text,
 * user: ask.key, lang: ask.lang })…)`.
 */
export function agentAnswer(ask: AgentAsk, o: AgentAnswerOptions = {}): Promise<AgentAnswer> {
  const length = [...(ask.text ?? "")].length;
  if (length < 1 || length > AGENT_ASK_MAX) throw new RangeError(`a person's words are 1 to ${AGENT_ASK_MAX} characters, not ${length}`);
  if (typeof ask.user !== "string" || !USER.test(ask.user)) throw new TypeError("user is the person's key in the app, 64 hex (ask.key)");
  const lang = ask.lang ?? "";
  if (typeof lang !== "string" || !LANG.test(lang)) throw new TypeError(`lang is "" or 2 to 8 of [a-z-]: ${JSON.stringify(lang)}`);
  const wait = o.wait ?? AGENT_ANSWER_WAIT_MS;
  if (!Number.isSafeInteger(wait) || wait < 1) throw new RangeError("wait is a whole number of milliseconds");
  const link = linkOf(o);
  if (!link) return Promise.resolve({ kind: "refused", why: "no_agent" });
  return link.ask({ text: ask.text, user: ask.user, lang }, wait);
}
