// A user's side of an app's chat on the Salarium chain (Saltix 22-grain-chats §11, *A user's chat*), for a program with a
// key of its own in the app — an agent using another business's app as a person does (48-agents §21). What a wallet
// does, by the same rules: the user's key in the app derived of its grain secret and the app's name and issue (12-grains
// §5.1, §5.4; 54-apps §10.2), registered at its relay as a grain alias with its app (09-relay §3, §13.4), the spec asked
// of every server key the app's document names and taken by the wallet's rules, each request held to the spec before it
// is signed and sent to the key that signed the spec, and every message held to the document's keys before anything of
// it is believed. The app's documents are the caller's to read and hand over — this module asks no chain.
import { ed25519 } from "@noble/curves/ed25519";
import { type NetworkName, accountId, encodeAddress } from "./address.js";
import { derive, fromHex, toHex } from "./bytes.js";
import {
  type ChatArgs, type ChatFrame, type ChatMessage, type ChatRequest, type GrainChatSpec, STATUS, decodeChatFrame, encodeChatFrame, namedChatMessageProblem,
  namedChatSpecProblem, newChatId, requestFitProblem, signChatRequest, signChatSpecAsk,
} from "./chat.js";
import type { RelayClient, RelayFrame } from "./relay.js";

/** How long an answer is waited for by default, ms (48-agents §21, `CHAT_WAIT`). */
export const APP_CHAT_WAIT_MS = 60_000;
/** The messages of an app kept, the newest (48-agents §21, `CHAT_CARDS`). */
export const APP_CHAT_KEPT = 20;

export interface AppChatUserOptions {
  /** The connection the user's key rides on as a grain alias: the caller's own. */
  relay: RelayClient;
  network: NetworkName;
  /** The network's genesis hash, hex: what requests and asks are signed under. */
  genesis: string;
  /** The app by its name, and the name's issue (54-apps §10.2): a name issued again meets another key. */
  name: string;
  issued: string;
  /** The app's server keys, hex, in the order its document of kind 1 names them — what the caller proved. */
  servers: readonly string[];
  /** The user's grain secret (32 bytes): its keys in every app derive from it. */
  grainSecret: Uint8Array;
  /** The language its requests say (22-grain-chats §3): "" or 2–8 of `[a-z-]`. */
  lang?: string;
  /** How long `open`, `ask`, `say` and `tap` wait for the app, ms. */
  wait?: number;
  now?: () => number;
}

/** What came of a request: the app's card, or none in time — with the `working` card it showed, where it showed one. */
export type AppChatAnswer = { kind: "card"; card: ChatMessage } | { kind: "late"; working: ChatMessage | null };

/** Why a request was not sent: the spec does not take it, or no message the user may tap carries that action. */
export class AppChatRefused extends Error {
  constructor(readonly why: string) {
    super(`the app's chat does not take this: ${why}`);
    this.name = "AppChatRefused";
  }
}

export class AppChatUser {
  /** The user's address in the app: its key's personal address. */
  readonly address: string;
  /** The spec held, and the server key that signed it (hex); null until one came. */
  spec: GrainChatSpec | null = null;
  specBy: string | null = null;
  /** The app's messages, the newest last, each as its latest form (a message replaced is gone, its replacer stands). */
  readonly cards: ChatMessage[] = [];
  private readonly keySecret: Uint8Array;
  private readonly now: () => number;
  private readonly wait: number;
  private readonly waiters: Array<() => void> = [];
  private readonly listener: (frame: RelayFrame) => void;
  private closed = false;

  private constructor(private readonly o: AppChatUserOptions) {
    const text = new TextEncoder().encode(`${o.name}.${o.issued}`);
    this.keySecret = derive("Saltix grain key v1", o.grainSecret, text);
    const messagingSecret = derive("Saltix grain messaging key v1", o.grainSecret, text);
    this.now = o.now ?? Date.now;
    this.wait = o.wait ?? APP_CHAT_WAIT_MS;
    this.address = o.relay.alias({ secret: this.keySecret, messagingSecret, app: o.name });
    this.listener = (frame) => this.heard(frame);
    o.relay.on("frame", this.listener);
  }

  /** The app's chat opened: the user's key registered with its app, the spec asked of every server key, and taken. */
  static async open(o: AppChatUserOptions): Promise<AppChatUser> {
    if (o.servers.length === 0) throw new AppChatRefused("the app names no server key: it answers nobody here");
    const user = new AppChatUser(o);
    try {
      await user.askSpec();
      return user;
    } catch (e) {
      user.close();
      throw e;
    }
  }

  /** A command with its arguments, held to the spec before it is signed. */
  ask(command: string, args: ChatArgs = []): Promise<AppChatAnswer> {
    return this.request({ command, args, text: "", via: null });
  }

  /** Words alone, a request of no command (22-grain-chats §3). */
  say(text: string): Promise<AppChatAnswer> {
    return this.request({ command: "", args: [], text, via: null });
  }

  /** The `index`-th action of the app's message `card`: a `run` sends its command, a `reply` its words. */
  tap(card: string, index: number): Promise<AppChatAnswer> {
    const message = this.cards.find((m) => m.id === card);
    if (!message) throw new AppChatRefused("no such card of the app's");
    const action = message.actions[index];
    if (!action) throw new AppChatRefused("no such button on the card");
    if ("run" in action.kind) return this.request({ command: action.kind.run.command, args: action.kind.run.args, text: "", via: card });
    if ("reply" in action.kind) return this.request({ command: "", args: [], text: action.kind.reply.text, via: card });
    throw new AppChatRefused("the button is not a request: it opens the app, or is its team's");
  }

  /** The alias let go and nothing more heard. */
  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.o.relay.off("frame", this.listener);
    this.o.relay.unalias(this.address);
    for (const wake of this.waiters.splice(0)) wake();
  }

  // ---------------------------------------------------------------------------------------------------------------

  private async askSpec(): Promise<void> {
    const at = this.now();
    for (const server of this.o.servers) {
      const signed = signChatSpecAsk({ slug: this.o.name, id: newChatId(), at, member: null, lang: this.o.lang ?? "" }, this.keySecret, this.o.genesis);
      await this.o.relay.send(this.serverAddress(server), encodeChatFrame({ ask: signed }), { keep: true, as: this.address });
    }
    if (!(await this.until(() => this.spec !== null))) throw new AppChatRefused("no server key answered with a spec in time");
  }

  private async request(r: Pick<ChatRequest, "command" | "args" | "text" | "via">): Promise<AppChatAnswer> {
    if (this.closed) throw new AppChatRefused("the chat is closed");
    const spec = this.spec;
    if (spec === null || this.specBy === null) throw new AppChatRefused("no spec held");
    const at = this.now();
    const q: ChatRequest = {
      slug: this.o.name, id: newChatId(), at, expires_at: at + this.wait, via: r.via, command: r.command,
      args: [...r.args].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)), text: r.text, member: null, lang: this.o.lang ?? "",
    };
    const problem = requestFitProblem(q, spec);
    if (problem) throw new AppChatRefused(problem);
    const signed = signChatRequest(q, this.keySecret, this.o.genesis);
    await this.o.relay.send(this.serverAddress(this.specBy), encodeChatFrame({ request: signed }), { keep: true, as: this.address });
    const answer = () => {
      const latest = this.cards.filter((m) => m.answers === q.id).at(-1);
      return latest !== undefined && !working(latest) ? latest : null;
    };
    await this.until(() => answer() !== null);
    const card = answer();
    if (card) return { kind: "card", card };
    return { kind: "late", working: this.cards.filter((m) => m.answers === q.id).at(-1) ?? null };
  }

  /** A frame for the user's key: the app's spec or message, held to its document's keys; anything else is nothing. */
  private heard(frame: RelayFrame): void {
    if (frame.to !== this.address || this.closed) return;
    const server = this.o.servers.find((key) => this.serverAddress(key) === frame.from);
    if (server === undefined) return;
    let decoded;
    try {
      decoded = decodeChatFrame(frame.payload);
    } catch {
      return;
    }
    if ("spec" in decoded) this.takeSpec(decoded.spec);
    else if ("message" in decoded && this.spec !== null) {
      const chain = { genesis: this.o.genesis, network: this.o.network };
      if (namedChatMessageProblem(decoded.message, { chain, servers: this.o.servers, spec: this.spec, from: frame.from, now: this.now() }) !== null) return;
      this.keep(decoded.message.message);
    } else return;
    frame.ack();
    for (const wake of this.waiters.splice(0)) wake();
  }

  /** A spec taken by the wallet's rules (22-grain-chats §11): a higher version, any version where the document names
   *  the held one's signer no more, or the same spec signed by a key the document names before the held one's. */
  private takeSpec(given: Extract<ChatFrame, { spec: unknown }>["spec"]): void {
    const s = given.spec;
    // On the chain a key speaks for an app by its document alone: a certificate is no part of a spec there.
    if (given.cert !== null || namedChatSpecProblem(s, this.o.name, this.o.servers) !== null || s.server === null) return;
    const held = this.spec;
    const heldBy = this.specBy === null ? -1 : this.o.servers.indexOf(this.specBy);
    const by = this.o.servers.indexOf(s.server);
    const take = held === null || heldBy < 0 || s.spec.version > held.version || (s.spec.version === held.version && by < heldBy);
    if (!take) return;
    this.spec = s.spec;
    this.specBy = s.server;
  }

  /** A message kept as its latest form: one that replaces an earlier takes its place. */
  private keep(m: ChatMessage): void {
    const i = m.replaces === null ? -1 : this.cards.findIndex((c) => c.id === m.replaces);
    if (i >= 0) this.cards.splice(i, 1);
    if (this.cards.some((c) => c.id === m.id)) return;
    this.cards.push(m);
    if (this.cards.length > APP_CHAT_KEPT) this.cards.splice(0, this.cards.length - APP_CHAT_KEPT);
  }

  private serverAddress(key: string): string {
    return encodeAddress(this.o.network, accountId(fromHex(key, 32)));
  }

  /** Until `holds()`, at most the wait: whether it came. */
  private until(holds: () => boolean): Promise<boolean> {
    if (holds()) return Promise.resolve(true);
    return new Promise((resolve) => {
      const deadline = setTimeout(() => done(), this.wait);
      const look = () => {
        if (this.closed || holds()) return done();
        this.waiters.push(look);
      };
      const done = () => {
        clearTimeout(deadline);
        const i = this.waiters.indexOf(look);
        if (i >= 0) this.waiters.splice(i, 1);
        resolve(holds());
      };
      this.waiters.push(look);
    });
  }
}

/** Whether a message is a `working` status the app will replace. */
const working = (m: ChatMessage): boolean => m.blocks.some((b) => "status" in b && b.status.state === STATUS.working);

/** The user's key in an app, hex: what the app knows it by. */
export function appChatKey(grainSecret: Uint8Array, name: string, issued: string): string {
  return toHex(ed25519.getPublicKey(derive("Saltix grain key v1", grainSecret, new TextEncoder().encode(`${name}.${issued}`))));
}
