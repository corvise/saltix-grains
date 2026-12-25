// The app's console as a command reaches it (Saltix 12-grains §10, *From the app's console, on the chain of names*;
// 22-grain-chats §11): with the key this computer was paired with, the command serves the app at a relay for as long
// as it runs — it takes the hellos the team's wallets left for that key, welcomes them, and proposes a version to
// its owner there, as a card. No program need run for it: a page's project has none. It serves the console alone
// (`ChatServer` with no spec): a user's request stays in the mailbox for the app's own program.
import { existsSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  type AppHoldsStore, type AppKey, type ChatSent, ChatServer, type KeyOffered, type Reached, RelayClient, appWritten, fileChatStore, reachedNetwork,
} from "@saltix/grain-server";
import { type DevLog, GRAIN_DIR, grainDir } from "./devlog.js";

/** What the console keeps between commands, under the project: the team's addresses in the app, as their hellos gave
 *  them, and the day's budget spent on each. Nothing of a key. */
export const CONSOLE_FILE = join(GRAIN_DIR, "console.json");
/** The version last proposed in the console from this project: its package, and the cards sent — what a newer
 *  proposal, or the word that it is published, takes the place of. */
export const PROPOSED_FILE = join(GRAIN_DIR, "proposed.json");
/** How long a relay is given to take the paired key for the app's server, before the command goes on without the
 *  console: a relay answers `app_serve` at once from what it remembers, and within its node's read otherwise. */
export const CONSOLE_READY_MS = 8_000;
/** How long the owner's hello is waited for once the key serves: a relay hands a mailbox over within the three
 *  seconds it gives its replicas. */
export const HELLO_WAIT_MS = 4_000;

/** A version proposed in the console, as the project keeps it. */
export interface Proposed {
  name: string;
  /** The package proposed, `0x` and 64 hex. */
  package: string;
  version: number;
  cards: ChatSent[];
}

/** The pairing offer last delivered in the console from this project (`grain pair --deliver`): its key, and the cards
 *  sent — what a newer offer of that key takes the place of. Nothing of a secret: an offer is public. */
export const OFFERED_FILE = join(GRAIN_DIR, "offered.json");

/** The cards `OFFERED_FILE` holds for the server key `key` (hex), or none: another key's, or a file that does not
 *  read. */
export function readOffered(dir: string, key: string): ChatSent[] {
  try {
    const kept = JSON.parse(readFileSync(join(dir, OFFERED_FILE), "utf8")) as { key?: unknown; cards?: unknown };
    if (kept.key !== key || !Array.isArray(kept.cards)) return [];
    return kept.cards.filter((card): card is ChatSent => typeof card === "object" && card !== null && typeof card.user === "string" && typeof card.id === "string")
      .map((card) => ({ user: card.user, id: card.id, answers: null, expiresAt: null }));
  } catch {
    return [];
  }
}

/** Keep the `cards` sent of the offer of `key` for the next delivery of that key's offer. */
export function keepOffered(dir: string, key: string, cards: readonly ChatSent[]): void {
  grainDir(dir);
  writeFileSync(join(dir, OFFERED_FILE), JSON.stringify({ key, cards: cards.map((card) => ({ user: card.user, id: card.id })) }, null, 2) + "\n", { mode: 0o600 });
}

/** What `PROPOSED_FILE` holds for the app `name`, or null: none, another app's, or a file that does not read. */
export function readProposed(dir: string, name: string): Proposed | null {
  try {
    const kept = JSON.parse(readFileSync(join(dir, PROPOSED_FILE), "utf8")) as Partial<Proposed>;
    const cards = Array.isArray(kept.cards) ? kept.cards.filter((card): card is ChatSent =>
      typeof card === "object" && card !== null && typeof card.user === "string" && typeof card.id === "string") : null;
    if (kept.name !== name || typeof kept.package !== "string" || !Number.isSafeInteger(kept.version) || cards === null) return null;
    return { name, package: kept.package, version: kept.version!, cards: cards.map((card) => ({ user: card.user, id: card.id, answers: null, expiresAt: null })) };
  } catch {
    return null;
  }
}

/** Keep `proposed` for the next command; with null, forget what was kept. */
export function keepProposed(dir: string, proposed: Proposed | null): void {
  const path = join(dir, PROPOSED_FILE);
  if (proposed === null) {
    if (existsSync(path)) unlinkSync(path);
    return;
  }
  grainDir(dir);
  writeFileSync(path, JSON.stringify(proposed, null, 2) + "\n", { mode: 0o600 });
}

/** How long `grain pair` waits, once its key is named, for the owner's hello: Saltix says it when the pairing is
 *  confirmed there, and again every few seconds while the key has no record at the relays yet. */
export const PAIRED_HELLO_MS = 20_000;

/** The console a command holds while it runs. */
export interface Desk {
  /** Whether the owner's Saltix has reached this computer's key in the app's chat — now, or within `withinMs`. */
  owner(withinMs: number): Promise<boolean>;
  /**
   * Propose the version by its offer's `text`, in place of the cards of an earlier proposal of it. The owner's hello
   * is waited for first, a moment (`HELLO_WAIT_MS`), where no command of this project has heard it yet. Null where
   * the card could not be sent at all; `owner` says whether the owner's console got it — the one who approves.
   */
  propose(text: string, replaces: readonly ChatSent[]): Promise<{ owner: boolean; version: number; cards: ChatSent[] } | null>;
  /** Say `words` in the place of each of `cards`, with nothing left to approve there: that its version is published,
   *  or that the proposal is no longer the one to approve. */
  settle(cards: readonly ChatSent[], words: string): Promise<void>;
  /**
   * Put another computer's pairing offer (`offer`: its link, or its text) before the owner in the app's chat, in
   * place of the cards of an earlier offer of its key (`ChatServer.offerServerKey`). The owner's hello is waited for
   * first, a moment, as before a proposal. Throws where the offer is one its owner's wallet would refuse.
   */
  offer(offer: string, replaces: readonly ChatSent[]): Promise<KeyOffered>;
  close(): void;
}

/** What the owner of `slug` does where their Saltix has not reached this computer's key in the app's chat (22-grain-chats
 *  §11): where the account signs with a PIN or a signing device, Saltix introduces the phone to the app's server only on
 *  the person's tap — asked in the app's chat, and on the screen where they confirmed the pairing. The words a coding
 *  agent passes on (the owner, 2026-12-04: his agent could only say that the app saw nobody of its team). */
export const ownerIntroduces = (slug: string): string =>
  `its owner opens ${appWritten(slug)}'s chat in Saltix and taps «Introduce this phone» there («Представить телефон»: Saltix asks for it ` +
  "where the owner's account signs with a PIN or a signing device)";

/** How a version reached its owner: by the card in the app's console, by a code to scan, or by neither — an offer no
 *  code is large enough for, with no console to carry it. `cards` are those sent, the owner's among them or not. */
export type Way = { by: "card"; cards: ChatSent[] } | { by: "code"; link: string; cards: ChatSent[] } | { by: "none"; cards: ChatSent[] };

/**
 * One way at a time (12-grains §10, *From the app's console*): the version is proposed in the app's console where
 * its owner's Saltix has reached this computer's key there, and by a code only where it has not. With no `desk` —
 * no relay took the key for the app's server, or a code was asked for — it is the code's alone. `replaces` are the
 * cards of an earlier proposal of this version, updated in place.
 */
export async function proposeBy(desk: Desk | null, offer: { text: string; link: string | null }, replaces: readonly ChatSent[]): Promise<Way> {
  const sent = desk === null ? null : await desk.propose(offer.text, replaces);
  const cards = sent?.cards ?? [];
  if (sent !== null && sent.owner) return { by: "card", cards };
  return offer.link === null ? { by: "none", cards } : { by: "code", link: offer.link, cards };
}

/** The events of the console's connection and server that the steps' log names: its relay serving or not, a
 *  hello taken or not and why, a version proposed and settled, a server key offered, the server stopped. */
const CONSOLE_EVENTS = /^(relay_(serving|not_serving|serve_unanswered|failed|lost)|chat_hello_[a-z]+|chat_update_[a-z]+|chat_key_[a-z]+|chat_stopped)$/;

/** What a card says once another proposal, or a code, is what its owner approves. */
export const SUPERSEDED = "This proposal is no longer the one to approve.";

/**
 * A version proposed to its owner, and what the project keeps of it from then on (12-grains §10: one way at a
 * time, and one card a version). `kept` is what an earlier command, or an earlier offer of this one, left in the
 * app's chat.
 *
 * A proposal of the same version takes the earlier one's place, card by card, **whatever its package**: a card left
 * showing an earlier package beside the new one would let its owner set a package nobody brings. Cards this
 * proposal takes the place of in no way — another version's, or any where a code was asked for (`code`) — are told
 * that nothing is left to approve there, so that one proposal is live at a time; with no console to say it through
 * they stay kept, for the command that reaches one. A member's card the new proposal did not reach — their day's
 * budget spent — stays kept beside the new ones, to be replaced by the next.
 */
export async function proposeNext(
  desk: Desk | null, offer: { text: string; link: string | null }, next: Omit<Proposed, "cards">, kept: Proposed | null, code: boolean,
): Promise<{ way: Way; kept: Proposed | null }> {
  const replaces = !code && kept !== null && kept.version === next.version ? kept.cards : [];
  if (kept !== null && replaces.length === 0 && desk !== null) {
    if (kept.cards.length > 0) await desk.settle(kept.cards, SUPERSEDED);
    kept = null;
  }
  const way = await proposeBy(code ? null : desk, offer, replaces);
  if (way.cards.length === 0) return { way, kept };
  const left = (kept?.cards ?? []).filter((earlier) => !way.cards.some((sent) => sent.user === earlier.user));
  return { way, kept: { ...next, cards: [...way.cards, ...left] } };
}

/**
 * Serve the app `key` is of at a relay of the chain reached, as its console alone, until `close()`: null where no
 * relay takes the key for the app's server within `CONSOLE_READY_MS` — the relays do not carry an app's chat yet, or
 * none answers —, or the app's documents do not name the key. The command then goes on by a code, as before. The
 * log takes the steps' names alone.
 */
export async function openConsole(dir: string, reached: Reached, key: AppKey, holds: AppHoldsStore, log: DevLog): Promise<Desk | null> {
  // A chain reached with no relay to serve at — a played one, a test's — has no console.
  if (!((reached.relays as readonly unknown[] | undefined)?.length)) return null;
  const { name: network } = reachedNetwork(reached);
  // The steps' log takes the name of what the console did and nothing an event carries — no relay, address or
  // count —: enough to say afterwards why a version went by a code (no relay served, a hello that was not taken).
  // The one thing taken of an event is why a hello was dropped: a code of the chat's own fixed set (its slug, its
  // signature, its time, an account off the team), with which the name is one code.
  const said = (level: "info" | "warn" | "error", event: string, meta?: Record<string, unknown>): void => {
    if (!CONSOLE_EVENTS.test(event)) return;
    const dropped = event === "chat_hello_dropped";
    const why = dropped && typeof meta?.reason === "string" ? `_${meta.reason.replace(/[^a-z0-9_]/g, "_")}` : "";
    log.step("console", level === "info" && !dropped ? "ok" : "refused", `${event}${why}`.slice(0, 48));
  };
  // Whether the owner's Saltix has reached this key in the app's chat: what an earlier command kept, or a hello the
  // server takes while this one runs — told by the server as it keeps the address, so that nothing is asked of the
  // chain again while a hello is waited for.
  let reachedOwner = false;
  const waiting = new Set<() => void>();
  let relay: RelayClient | null = null;
  let server: ChatServer;
  try {
    relay = await RelayClient.connect({
      // In the order the reach gives before each round: where a found relay reads the chain, the console is served
      // through the found ones first (`Reached.round`).
      preferred: () => reached.round(), secret: key.secret(), network, app: key.slug, ackKept: "by_handler", timeoutMs: CONSOLE_READY_MS, log: said,
    });
    server = await ChatServer.start({
      reached, appKey: key, relay, store: fileChatStore(join(grainDir(dir), "console.json")), holds, log: said,
      onTeamReachable: (member) => {
        if (!member.owner) return;
        reachedOwner = true;
        for (const told of [...waiting]) told();
      },
    });
  } catch (e) {
    relay?.close();
    log.step("console", "refused", e instanceof Error && /in time/.test(e.message) ? "not_serving" : "not_started");
    return null;
  }
  const connection = relay;
  try {
    reachedOwner ||= (await server.team()).some((member) => member.owner && member.address !== null);
  } catch {
    server.close();
    connection.close();
    log.step("console", "refused", "not_started");
    return null;
  }
  const owner = (withinMs: number): Promise<boolean> => {
    if (reachedOwner || withinMs <= 0) return Promise.resolve(reachedOwner);
    return new Promise((resolve) => {
      const told = (): void => {
        clearTimeout(timer);
        waiting.delete(told);
        resolve(reachedOwner);
      };
      const timer = setTimeout(told, withinMs);
      waiting.add(told);
    });
  };
  let waited = false;
  // The owner's hello, where it waits in the mailbox, is handed over once the key serves: a moment for it, once.
  const heard = async (): Promise<void> => {
    if (!waited) await owner(HELLO_WAIT_MS);
    waited = true;
  };
  return {
    owner,
    async propose(text, replaces) {
      try {
        await heard();
        const proposed = await server.proposeUpdate(text, { replaces });
        return { owner: proposed.owner, version: proposed.version, cards: proposed.cards ?? [] };
      } catch (e) {
        log.step("console", "refused", "not_proposed");
        return null;
      }
    },
    async settle(cards, words) {
      try {
        await server.settleUpdate(cards, words);
      } catch {
        log.step("console", "refused", "not_settled");
      }
    },
    async offer(offer, replaces) {
      await heard();
      return server.offerServerKey(offer, { replaces });
    },
    close() {
      server.close();
      connection.close();
    },
  };
}
