// How a release's entry points are written (Saltix 41-transport §18.6): the relays the SDK starts from, obfuscated,
// never listed — XOR with a SHAKE-256 stream of "Salarium relay entry v1", a zero byte and the network's name. That
// stops a search of the package for addresses and nothing more: whoever runs `revealEntries` reads them. The entry
// points themselves stand with the release's other pins (`chain-pins.ts`, written by Saltix's
// `scripts/set-chain-pins.py` and held by its `--check` in CI), and `chain.ts` reads them back.
import { createHash } from "node:crypto";
import { concat, fromBase64, toBase64 } from "./bytes.js";

/** The stream's domain. */
export const ENTRY_DOMAIN = "Salarium relay entry v1";

/** `length` bytes of the stream of `network`. */
function stream(network: string, length: number): Uint8Array {
  const seed = concat(new TextEncoder().encode(ENTRY_DOMAIN), Uint8Array.of(0), new TextEncoder().encode(network));
  return new Uint8Array(createHash("shake256", { outputLength: length }).update(seed).digest());
}

const xor = (bytes: Uint8Array, network: string) => {
  const key = stream(network, bytes.length);
  return bytes.map((b, i) => b ^ key[i]!);
};

/** `lines` as a release's `ENTRY` holds them for `network` (what set-chain-pins.py writes; for tests). */
export function obfuscateEntries(network: string, lines: readonly string[]): string {
  return lines.length === 0 ? "" : toBase64(xor(new TextEncoder().encode(lines.join("\n")), network));
}

/** The lines `blob` holds for `network`. */
export function revealEntries(network: string, blob: string): string[] {
  if (blob === "") return [];
  return new TextDecoder().decode(xor(fromBase64(blob), network)).split("\n").filter((l) => l !== "");
}
