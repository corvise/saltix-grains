// The developer experience's log: every command run in an app's project appends its steps to `.grain/log.jsonl`, one
// JSON line each — the command, the step, its outcome, a stable reason code, the milliseconds since the command started,
// the network's kind — so that what went wrong, and how long each step took, can be read back and improved
// (docs/devex.md, "The steps' log"). It never holds a key, an address, a slug, a path, an argument or anything a user
// typed: steps and reasons are codes, and anything else is refused before it is written. It stays on the computer;
// share it when reporting a problem. `SALTIX_GRAIN_LOG=off` turns it off.
import { appendFileSync, chmodSync, existsSync, mkdirSync, renameSync, statSync } from "node:fs";
import { join } from "node:path";
import { randomBytes } from "node:crypto";

/** Where the command line keeps a project's own state: the log, a key not paired yet, the pairing page. */
export const GRAIN_DIR = ".grain";
export const LOG_FILE = join(GRAIN_DIR, "log.jsonl");
/** Past this size the log moves to `log.1.jsonl` (the one before it is dropped). */
export const MAX_LOG_BYTES = 1 << 20;

/** The exit status of a command that has nothing to do but wait for the network (`grain doctor` while a transaction is
 *  on its way): sysexits' EX_TEMPFAIL, "try again later". Its log's last line is `waiting`, never `failed`. */
export const EXIT_WAITING = 75;

/** What became of a step. */
export type Outcome = "ok" | "waiting" | "refused" | "failed" | "timeout";

/** A step's or a reason's code: lower case, digits and `_`, at most 48 characters. Nothing else is ever written. */
const CODE = /^[a-z][a-z0-9_]{0,47}$/;
const code = (text: string | undefined): string | undefined => (text === undefined ? undefined : CODE.test(text) ? text : "other");
const NETWORKS = new Set(["mainnet", "testnet", "devnet"]);

/** Whether `dir` is an app's project, where a command keeps its log: it has a manifest, a chat spec, a key or `.grain`. */
export const isProject = (dir: string): boolean =>
  ["grain.json", "chat.json", "app.key", GRAIN_DIR].some((name) => existsSync(join(dir, name)));

/** `.grain/` in `dir`, made owner-only when it is not there. */
export function grainDir(dir: string): string {
  const path = join(dir, GRAIN_DIR);
  if (!existsSync(path)) {
    mkdirSync(path, { recursive: true, mode: 0o700 });
    if (process.platform !== "win32") chmodSync(path, 0o700);
  }
  return path;
}

/** One run of a command, logging its steps in `dir` when it is a project. */
export class DevLog {
  private readonly started = Date.now();
  private readonly run = randomBytes(4).toString("hex");
  private network: string | undefined;

  constructor(
    private dir: string | null,
    private readonly command: string,
    private readonly tool: string,
    private readonly enabled = process.env.SALTIX_GRAIN_LOG !== "off",
  ) {}

  /** Log from now on in `dir` (a project a command just made, or one it now knows it is in). */
  at(dir: string): void {
    this.dir = dir;
  }

  /** The network's kind the command reached, for every later line. */
  onNetwork(network: string): void {
    if (NETWORKS.has(network)) this.network = network;
  }

  /** Append a step: `step` and `reason` are codes; anything that is not one is written as `other`. `numbers`: counts and
   *  times under codes (relays tried and answered, say), whole numbers only — never an address or a key. */
  step(step: string, outcome: Outcome, reason?: string, numbers: Record<string, unknown> = {}): void {
    if (!this.enabled || this.dir === null || !isProject(this.dir)) return;
    const line = {
      at: new Date().toISOString(),
      tool: this.tool,
      run: this.run,
      command: code(this.command),
      step: code(step),
      outcome,
      ...(reason !== undefined ? { reason: code(reason) } : {}),
      ...Object.fromEntries(Object.entries(numbers).filter(([k, v]) => CODE.test(k) && !["ms", "at", "run"].includes(k) && Number.isSafeInteger(v))),
      ms: Date.now() - this.started,
      ...(this.network ? { network: this.network } : {}),
    };
    try {
      const path = join(grainDir(this.dir), "log.jsonl");
      if (existsSync(path) && statSync(path).size > MAX_LOG_BYTES) renameSync(path, join(this.dir, GRAIN_DIR, "log.1.jsonl"));
      appendFileSync(path, JSON.stringify(line) + "\n", { mode: 0o600 });
    } catch {
      // The log never stops a command.
    }
  }

  /** The command's last line: its exit status and, for a failure, why (`waiting` for `EXIT_WAITING`). */
  end(exit: number, reason?: string): void {
    this.step("end", exit === 0 ? "ok" : exit === EXIT_WAITING ? "waiting" : "failed", exit === 0 ? undefined : reason ?? `exit_${exit}`);
  }
}

/** The signals that stop a command, each with its number: the exit status is the shell's for it, 128 + the number
 *  (130 Ctrl-C, 143 SIGTERM, 129 SIGHUP: the terminal closed). */
export const STOP_SIGNALS = [["SIGINT", 2], ["SIGTERM", 15], ["SIGHUP", 1]] as const;

/**
 * A command stopped by a signal ends its log with it (`end`, the signal's name as the reason: `ok()` says whether that
 * is the command's own way to end, as for `grain dev` serving, or a run cut short), then exits with the shell's status
 * for it. The line is written synchronously, first thing, and the handler stays for the life of the process: npm
 * (`npx grain …`, `npm run …`) forwards to the command the SIGINT a terminal's Ctrl-C sends to the whole process group,
 * so the command gets it twice, half a millisecond apart. A handler that went after the first (`process.once`) gave the
 * second back to Node's default action, which killed the process before the line was written; a second signal now
 * finds the handler still there and is ignored. Only SIGKILL (`kill -9`) ends a run with no line.
 */
export function endOnSignals(log: DevLog, ok: () => boolean): void {
  let stopping = false;
  for (const [signal, number] of STOP_SIGNALS) {
    process.on(signal, () => {
      if (stopping) return;
      stopping = true;
      log.step("end", ok() ? "ok" : "failed", signal.toLowerCase());
      process.exit(128 + number);
    });
  }
}

/** A stable reason code for an error a command ended with: its `problem` or `code` when it has one, else its kind. */
export function reasonOf(error: unknown): string {
  const e = error as { name?: string; problem?: string; code?: string | number; message?: string; step?: string; reason?: string };
  if (e?.name === "UsageError") return "usage";
  if (e?.name === "AppKeyError" && e.problem) return `app_key_${e.problem}`;
  if (e?.name === "PairingError" && e.problem) return `pairing_${e.problem}`;
  if ((e?.name === "ChatSetupError" || e?.name === "ChatKeyNotRegistered") && typeof e.code === "string") return e.code;
  if (e?.name === "PublishError" && e.step && e.reason) return `${e.step}_${e.reason}`;
  if (e?.name === "IconError" && e.reason) return `icon_${e.reason}`;
  if (e?.name === "SupportError" && e.reason) return `support_${e.reason}`;
  if (e?.name === "SupportKeyError") return "support_key";
  if (e?.name === "GivenRelayRefused" && e.reason) return `relay_given_${e.reason}`;
  if (e?.name === "ChainRelayRefused") return "relay_given_form";
  if (e?.name === "RpcError") return "node_refused";
  // The first look found no relay at all: now the usual way an unreachable network shows (its message lists each try).
  if (e?.name === "NoRelayAnswered") return "network_unreachable";
  if (typeof e?.message === "string" && /no relay answered|no relay took|ECONNREFUSED|ENOTFOUND|fetch failed/.test(e.message)) return "network_unreachable";
  if (typeof e?.code === "string" && /^E[A-Z]+$/.test(e.code)) return `fs_${e.code.toLowerCase()}`;
  return "error";
}
