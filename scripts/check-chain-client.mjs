#!/usr/bin/env node
// The chain's client the SDK carries (vendor/salarium-client/) is the one its SOURCE names, byte for byte: each file
// has the SHA-256 SOURCE records for it, SOURCE names every file, and its first line names the commit of
// corvise/saltix it was built from. The chain's sources are not public, so this copy is what the SDK was built and
// tested with: Saltix's sync-chain-client script writes it whole, and nothing of it is edited by hand — a module
// changed here would check a node's answers by other rules than the network's. CI runs this.
//
//   node scripts/check-chain-client.mjs [vendor dir] [--tree]
//
// `--tree` takes a copy made from a working tree, which SOURCE says of itself: a change being made, never one that
// is published.
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, realpathSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const SDK = fileURLToPath(new URL("..", import.meta.url));
/** Where the SDK carries the client. */
export const CHAIN_CLIENT = join(SDK, "vendor", "salarium-client");

const COMMIT = /^corvise\/saltix ([0-9a-f]{40})$/;
const FROM_TREE = /^corvise\/saltix ([0-9a-f]{40}) \(the working tree's: not a commit's\)$/;
const ENTRY = /^([0-9a-f]{64}) {2}((?:lib|wasm)\/[A-Za-z0-9_./-]+|package\.json)$/;

/** What SOURCE says: the commit, whether the copy is a working tree's, and each file's SHA-256. */
export function readSource(dir) {
  const lines = readFileSync(join(dir, "SOURCE"), "utf8").split("\n").filter((line) => line !== "");
  const head = lines[0] ?? "";
  const from = COMMIT.exec(head) ?? FROM_TREE.exec(head);
  if (!from) throw new Error("SOURCE: the first line is `corvise/saltix <commit>`");
  const sums = new Map();
  for (const line of lines.slice(1)) {
    const entry = ENTRY.exec(line);
    if (!entry || entry[2].split("/").includes("..")) throw new Error(`SOURCE: "${line}" is not "<sha256>  <file>"`);
    if (sums.has(entry[2])) throw new Error(`SOURCE: ${entry[2]} is named twice`);
    sums.set(entry[2], entry[1]);
  }
  return { commit: from[1], tree: FROM_TREE.test(head), sums };
}

/** Every file under `dir` but SOURCE, by its path from it with `/`. */
function filesUnder(dir, from = dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return filesUnder(path, from);
    const name = relative(from, path).split(sep).join("/");
    return name === "SOURCE" ? [] : [name];
  }).sort();
}

/** Why the client in `dir` is not the one its SOURCE names, one line each; empty when it is. `tree`: a copy made
 *  from a working tree is taken. */
export function chainClientProblems(dir, tree = false) {
  const source = readSource(dir);
  const problems = [];
  if (source.tree && !tree) {
    problems.push("SOURCE: built from a working tree, not from a commit: sync it again from the commit that holds the change");
  }
  const files = filesUnder(dir);
  for (const file of files) {
    const want = source.sums.get(file);
    if (want === undefined) problems.push(`${file}: not in SOURCE (the copy is written whole by sync-chain-client, never by hand)`);
    else if (createHash("sha256").update(readFileSync(join(dir, file))).digest("hex") !== want) {
      problems.push(`${file}: not the bytes SOURCE names: never edit the chain's client here`);
    }
  }
  for (const file of source.sums.keys()) if (!files.includes(file)) problems.push(`${file}: in SOURCE, missing here`);
  for (const needed of ["package.json", "lib/index.js", "lib/index.d.ts", "wasm/salarium_client.wasm"]) {
    if (!source.sums.has(needed)) problems.push(`${needed}: the client has none`);
  }
  return problems;
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const tree = args.includes("--tree");
  const dir = args.find((arg) => !arg.startsWith("--")) ?? CHAIN_CLIENT;
  let problems;
  try {
    problems = chainClientProblems(dir, tree);
  } catch (e) {
    problems = [e.message];
  }
  if (problems.length > 0) {
    for (const problem of problems) console.error(`check-chain-client: ${problem}`);
    process.exit(1);
  }
  const { commit, sums } = readSource(dir);
  console.log(`check-chain-client: ${sums.size} files of the chain's client at corvise/saltix ${commit.slice(0, 12)}`);
}
