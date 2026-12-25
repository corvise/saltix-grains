// The Salarium chain reached for a command of a project (Saltix 58-node-interface): through the release's relays or
// those `--relay` names, by the chain's own client, with what the client held kept between the project's commands
// (`.grain/chain.json`: the chain's public facts, nothing of an account). What every command of the chain stands
// on — publishing, pairing, a project's standing —, and nothing of any of them. A ticket a person was handed
// (`--relay SALARIUM-RELAY:…`, 41-transport §18.6) is given once: its relay is kept with the rest at once, the
// project's next commands begin by it without the ticket, and no command line a tool suggests carries one.
import { join } from "node:path";
import { CHAIN, CHAIN_STATE_FILE, isTicketText, keepChain, keptChain, reachChain, type ChainEvent, type Reached } from "@saltix/grain-server";
import { GRAIN_DIR, type DevLog } from "./devlog.js";

/** What the client holds between a project's runs. */
export const CHAIN_FILE = join(GRAIN_DIR, CHAIN_STATE_FILE);

/** What the chain's reach tells, as steps of `log`: each event by its name, its refusal the step's reason, and the
 *  counts it tells (a look for relays: how many are kept, at how many endpoints). The log takes whole numbers alone:
 *  a relay is its place's number, and a found one, which an event names by digits of its key, is not named. */
export const chainStep = (log: DevLog) => ({ event, ...told }: ChainEvent): void => {
  const { refusal, ...numbers } = { refusal: undefined, ...told };
  log.step(`chain_${event}`, refusal === undefined ? "ok" : "refused", refusal, numbers);
};

/** The chain reached for a command in `dir`, with the relays `--relay` named; what it tells goes to the log
 *  (`chainStep`). A relay taken by its ticket is kept at once, whatever the command comes to: a ticket is handed
 *  over once. `reach` is a test's stand-in. */
export async function reachFor(dir: string, relays: readonly string[], log: DevLog, reach = reachChain): Promise<Reached> {
  const step = chainStep(log);
  let given = false;
  const reached = await reach({
    relays, saved: keptChain(join(dir, CHAIN_FILE)),
    on: (event) => {
      given ||= event.event === "relays_given";
      step(event);
    },
  });
  if (given) keepReached(dir, reached);
  log.onNetwork(CHAIN.network);
  return reached;
}

/** What the client holds kept for the project's next command: the chain's public facts, nothing of an account. */
export const keepReached = (dir: string, reached: Reached): void => keepChain(join(dir, CHAIN_FILE), reached);

/** The words that reach the same relays again in a command a tool suggests: ` --relay …` for each one given by its
 *  line, none where the release's own are asked — and none for a ticket: its relay is kept (`reachFor`), and what a
 *  tool prints, which goes to logs and to other people, names no relay by its ticket. */
export const relayWords = (relays: readonly string[]): string =>
  relays.filter((relay) => !isTicketText(relay)).map((relay) => ` --relay ${relay}`).join("");
