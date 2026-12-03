// The Salarium chain reached for a command of a project (Saltix 58-node-interface): through the release's relays or
// those `--relay` names, by the chain's own client, with what the client held kept between the project's commands
// (`.grain/chain.json`: the chain's public facts, nothing of an account). What every command of the chain stands
// on — publishing, pairing, a project's standing —, and nothing of any of them.
import { join } from "node:path";
import { CHAIN, chainFailure, keepChain, keptChain, reachChain, type Reached } from "@saltix/grain-server";
import { NodeError, Refused } from "@salarium/client";
import type { DevLog } from "./devlog.js";

/** What the client holds between a project's runs. */
export const CHAIN_FILE = join(".grain", "chain.json");

/** The chain reached for a command in `dir`, with the relays `--relay` named; its steps go to the log by their
 *  names, a relay by its place's number alone. */
export async function reachFor(dir: string, relays: readonly string[], log: DevLog): Promise<Reached> {
  const reached = await reachChain({
    relays, saved: keptChain(join(dir, CHAIN_FILE)),
    on: (event) => log.step(`chain_${event.event}`, "refusal" in event ? "refused" : "ok", "refusal" in event ? event.refusal : undefined,
      { ...("reader" in event ? { reader: event.reader } : {}), ...("ms" in event ? { ms: event.ms } : {}) }),
  });
  log.onNetwork(CHAIN.network);
  return reached;
}

/** What the client holds kept for the project's next command: the chain's public facts, nothing of an account. */
export const keepReached = (dir: string, reached: Reached): void => keepChain(join(dir, CHAIN_FILE), reached);

/** The words that reach the same relays again in a command a tool suggests: ` --relay …` for each one given, none
 *  where the release's own are asked. */
export const relayWords = (relays: readonly string[]): string => relays.map((relay) => ` --relay ${relay}`).join("");

/** A failure on the way to the chain in a person's words; anything else as it is. */
export function chainWords(e: unknown): Error {
  return e instanceof Refused || e instanceof NodeError ? new Error(chainFailure(e)) : e instanceof Error ? e : new Error(String(e));
}
