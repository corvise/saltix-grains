// An app that works on other EVM networks (Saltix 70-evm-for-apps §8, §9): what `grain lint` says of the networks it
// declares. The file's form and the networks Saltix knows are the chain's client's, as they are Saltix's own; what of the
// app's sources it reads is a heuristic, and so a warning.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Module } from "@salarium/client";
import type { Manifest } from "@saltix/grain-server";
import { EVM_DECLARED_IN, type EvmNetwork } from "@saltix/grain/rules";
import { type Lint, ownSources } from "./connect.js";

/** What of the page library asks for a signature on another network. */
const ASKS = /grain_evm_|\bevm\s*\.\s*(?:account|provider|signTransaction|signTypedData|signMessage)\s*\(|\b(?:evmProvider|announceEvm)\s*\(/;
/** The one signing method Saltix has for nobody: over bytes that say nothing of what is signed. */
const BLIND = /["'`]eth_sign["'`]/;

/** The nodes the sources name for the network `id`, as a page gives them to the provider: `42161: "https://…"`. */
function nodesOf(id: number, sources: readonly string[]): URL[] {
  const named = new RegExp(`(?<![\\w.])["']?(?:${id}|0x0*${id.toString(16)})["']?\\s*:\\s*["'\`](https?://[^"'\`\\s]+)`, "gi");
  const urls = new Set(sources.flatMap((s) => [...s.matchAll(named)].map((m) => m[1]!)));
  return [...urls].filter((url) => URL.canParse(url)).map((url) => new URL(url));
}

/** What `grain lint` says of the networks the app of `m` declares, its project in `projectDir`. */
export function lintEvm(reader: Module, m: Manifest, projectDir: string): Lint {
  const path = join(projectDir, "public", EVM_DECLARED_IN);
  const file = `public/${EVM_DECLARED_IN}`;
  const sources = ownSources(projectDir);
  const asks = sources.some((s) => ASKS.test(s));
  const declares = existsSync(path);
  const warnings: string[] = [];
  if (!("sealed" in m.entry)) {
    // Its page can change under a person's hand, so Saltix reads no declaration of it and signs nothing for it.
    if (declares || asks) {
      warnings.push(`${file}: only a sealed app works on other EVM networks inside Saltix, and this one's page is not sealed: ` +
        "grain publish seals public/ into the network, and grain bundle seals it now");
    }
    return { errors: [], warnings };
  }
  if (!declares) {
    if (asks) {
      warnings.push(`${file}: the app asks for signatures on other EVM networks (grain.evm) and declares none, so Saltix refuses each ` +
        `with 4100 "undeclared": write {"v": 1, "chains": [42161]}, the chain ids it works on`);
    }
    return { errors: [], warnings };
  }
  const { chains, known } = reader.call({ op: "evm", ask: { is: "declared", file: "0x" + readFileSync(path).toString("hex") } }) as {
    chains: number[] | null; known: EvmNetwork[];
  };
  if (chains === null) {
    return {
      errors: [`${file}: not a declaration of networks: {"v": 1, "chains": [42161, 8453]}, 1 to 16 chain ids, none twice, at most 4096 ` +
        "bytes. Saltix takes the app as declaring none"],
      warnings,
    };
  }
  for (const id of chains.filter((id) => !known.some((n) => n.id === id))) {
    warnings.push(`${file}: ${id} is no network this release of Saltix knows: the person is not asked for it, and a request on it is refused with 4902`);
  }
  const { connect } = m.entry.sealed;
  for (const { id, name } of known) {
    const nodes = nodesOf(id, sources);
    const outside = [...new Set(nodes.map((url) => url.origin))].filter((origin) => !connect.includes(origin));
    if (outside.length > 0) {
      // The origin alone: a node's URL often carries its owner's key.
      warnings.push(`${file}: ${name} (${id}) is read and sent to through ${outside.join(", ")}, which grain.json's entry.sealed.connect ` +
        "does not name: the page's own policy stops every request there. Add the origin");
    } else if (nodes.length === 0 && connect.length === 0) {
      warnings.push(`${file}: ${name} (${id}) has no node: Saltix only signs, and reads and sends nothing there. Name your node's https ` +
        `origin in grain.json's entry.sealed.connect, and its URL in grain.evm.provider({ rpc: { ${id}: "https://…" } })`);
    }
  }
  if (sources.some((s) => BLIND.test(s))) {
    warnings.push(`${file}: the app names eth_sign, which Saltix always refuses (4200): it signs bytes that say nothing of what they are. ` +
      "personal_sign signs a text and eth_signTypedData_v4 typed data, both shown to the person");
  }
  return { errors: [], warnings };
}
