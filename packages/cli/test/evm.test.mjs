// What `grain lint` says of the networks an app declares (Saltix 70-evm-for-apps §8, §9): the file's form and the known
// networks by the chain's client, and what of the app's sources would never work inside Saltix.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { chainModule } from "@saltix/grain-server";
import { HANG_MS } from "../../../scripts/hang.mjs";
import { scratch } from "../../../scripts/scratch.mjs";
import { lintEvm } from "../dist/evm.js";

const main = fileURLToPath(new URL("../dist/main.js", import.meta.url));
const grain = (args, cwd) => spawnSync("node", [main, ...args], { cwd, encoding: "utf8", timeout: HANG_MS });
const reader = await chainModule();
const NODE = "https://arbitrum.example";

/** A new app's project, sealed as `grain init` makes one: `said` is what lint says of it with `connect` its origins. */
function project() {
  const dir = join(scratch("grain-evm-"), "dex");
  assert.equal(grain(["init", dir, "--name", "Dex"]).status, 0);
  const manifest = JSON.parse(readFileSync(join(dir, "grain.json"), "utf8"));
  assert.ok("sealed" in manifest.entry);
  return {
    dir,
    write: (name, text) => writeFileSync(join(dir, "public", name), text),
    said: (connect = [NODE], entry = { sealed: { ...manifest.entry.sealed, connect } }) => lintEvm(reader, { ...manifest, entry }, dir),
  };
}
const uses = (rpc) => `import { grain } from "./grain.js";\nexport const wallet = grain.evm.provider({ rpc: ${rpc} });\n`;

test("an app that asks nothing of other networks is told nothing of them, and one that asks and declares none is", () => {
  const p = project();
  assert.deepEqual(p.said(), { errors: [], warnings: [] });
  p.write("trade.js", uses(`{ 42161: "${NODE}/rpc" }`));
  const { errors, warnings } = p.said();
  assert.deepEqual(errors, []);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /^public\/evm\.json: the app asks .* declares none, so Saltix refuses each with 4100 "undeclared"/);
});

test("a declaration in another form stops the project, by Saltix's own reading of it", () => {
  const p = project();
  for (const text of ['{"v": 2, "chains": [42161]}', '{"v": 1, "chains": []}', '{"v": 1, "chains": [1, 1]}', '{"v": 1, "chains": ["0xa4b1"]}', "[42161]", "", `{"v": 1, "chains": [1], "x": "${"x".repeat(4096)}"}`]) {
    p.write("evm.json", text);
    assert.match(p.said().errors.join(), /^public\/evm\.json: not a declaration of networks/, text.slice(0, 60));
  }
  const linted = grain(["lint"], p.dir);
  assert.equal(linted.status, 1);
  assert.match(linted.stderr, /^error: public\/evm\.json: not a declaration of networks/m);
  p.write("evm.json", '{"v": 1, "chains": [42161], "later": true}');
  p.write("trade.js", uses(`{ 42161: "${NODE}/rpc" }`));
  assert.deepEqual(p.said(), { errors: [], warnings: [] }, "a field of a later version is passed over");
});

test("a network Saltix does not know, one with no node, and a node the page's policy stops are warned of", () => {
  const p = project();
  p.write("evm.json", '{"v": 1, "chains": [42161, 8453, 999]}');
  const none = p.said([]).warnings;
  assert.equal(none.length, 3);
  assert.match(none[0], /999 is no network this release of Saltix knows/);
  assert.match(none[1], /Arbitrum One \(42161\) has no node/);
  assert.match(none[2], /Base \(8453\) has no node/);
  // Named in the sources as a page names them to the provider; the key a node's URL carries is never said again.
  p.write("evm.json", '{"v": 1, "chains": [42161, 8453]}');
  p.write("trade.js", uses(`{ 42161: "${NODE}/rpc", "0x2105": 'https://base.example/v2/hidden-key' }`));
  const { warnings } = p.said();
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /Base \(8453\) is read and sent to through https:\/\/base\.example, which .*entry\.sealed\.connect does not name/);
  assert.doesNotMatch(warnings[0], /hidden-key/);
  assert.deepEqual(p.said([NODE, "https://base.example"]).warnings, []);
  // A number that only ends as a network's is none of its.
  p.write("trade.js", uses(`{ 142161: "https://other.example", 42161: "${NODE}" }`));
  assert.deepEqual(p.said().warnings, []);
});

test("eth_sign, and a page that is not sealed, are said to never work", () => {
  const p = project();
  p.write("evm.json", '{"v": 1, "chains": [42161]}');
  p.write("trade.js", `${uses(`{ 42161: "${NODE}" }`)}export const sign = (hash) => wallet.request({ method: "eth_sign", params: [hash] });\n`);
  assert.match(p.said().warnings.join(), /names eth_sign, which Saltix always refuses \(4200\)/);
  const hosted = p.said([], { hosted: { url: "https://dex.example/", origins: [] } });
  assert.deepEqual(hosted.errors, []);
  assert.match(hosted.warnings.join(), /only a sealed app works on other EVM networks inside Saltix/);
});

test("the protocol's page names the networks Saltix knows, each by its name and number, and no other", () => {
  const page = readFileSync(new URL("../../../docs/protocol/evm.md", import.meta.url), "utf8");
  const table = /\*\*The networks Saltix knows\*\* are a table of its release: ([^]*?)\. Any other/.exec(page)[1].replace(/\s+/g, " ");
  const written = [...table.matchAll(/(?:^|, |and | networks )([A-Z][^,()]*?|zkSync Era) \((\d+)\)/g)].map((m) => [Number(m[2]), m[1]]);
  const known = reader.call({ op: "evm", ask: { is: "networks" } }).map((n) => [n.id, n.name]);
  const byId = (a, b) => a[0] - b[0];
  assert.deepEqual(written.sort(byId), known.sort(byId));
});
