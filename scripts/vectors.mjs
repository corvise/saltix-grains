// The golden vectors — the protocol's own bytes, and the formats the apps alone share (vectors/README.md) — as this
// SDK's tests read them. They stand in one of two places, and this file alone knows which:
//   - in the SDK's public repository, copies in vectors/ beside the packages, each held byte for byte to the commit of
//     corvise/saltix that vectors/SOURCE names (scripts/sync-vectors.mjs makes them, scripts/check-vectors.mjs checks);
//   - in corvise/saltix itself, where they are written, the repository's own, read in place: the protocol's in one
//     directory and the apps' own formats in another, a file in the one its name says (sourcePath).
// A test reads a file by its name written out, `goldenVectors("<name>.json")`: the names read that way are the copies
// the public repository carries (vectorNames), so a vector a test reads is never missing there and none is carried
// unread. Nothing else in the SDK's code names the repository's directories, so a move of one is a change of one line
// here (packages/server/test/vector-copies.test.mjs holds the rules).
import { existsSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/** This SDK's directory. */
export const SDK = join(dirname(fileURLToPath(import.meta.url)), "..");
/** Where corvise/saltix keeps the protocol's vectors, from its root (this SDK is its mini-apps/). */
export const PROTOCOL_VECTORS = "salarium/vectors";
/** Where it keeps the vectors of the formats its apps alone share, which no node checks. */
export const APP_VECTORS = "vectors";
/**
 * The apps' own formats this SDK reads, by name: the link that carries an app's address to whoever is outside Saltix,
 * which `appLink` writes and Saltix and its site read. Every other name is the protocol's. A file is read from the one
 * directory that is its kind's, never looked for in both: a vector the protocol's directory lacks is not taken from
 * the other, where an older file of its name may stand.
 */
export const APP_FORMATS = new Set(["address-links-v1.json"]);

/** A file of vectors as corvise/saltix names it, from its root. */
export const sourcePath = (name) => `${APP_FORMATS.has(name) ? APP_VECTORS : PROTOCOL_VECTORS}/${name}`;

const NAME = /^[a-z0-9-]+\.json$/;
/** The SDK's code: what reads vectors is among it. */
const CODE_DIRS = ["packages", "scripts", "simulator", "examples"];
const CODE = /\.(mjs|cjs|js|ts)$/;
const NOT_CODE = new Set(["node_modules", "dist", "vectors"]);

/** A path of corvise/saltix, given from its root, beside an SDK that is its mini-apps/. */
const ofRepository = (sdk, path) => join(sdk, "..", ...path.split("/"));

/**
 * Whether this SDK stands in corvise/saltix, as its mini-apps/ beside the protocol's vectors, and not in its public
 * repository. The directory's name is part of it: a clone of the public repository may stand beside any directory.
 */
export function inProtocolRepository(sdk = SDK) {
  return basename(realpathSync(sdk)) === "mini-apps" && existsSync(ofRepository(sdk, PROTOCOL_VECTORS));
}

/**
 * The file a vector is read from: the SDK's copy where it has copies, else the repository's own. The copies come
 * first, so in corvise/saltix the SDK carries none (vector-copies.test.mjs): a copy there would be read in place of
 * the vector it was made from.
 */
export function vectorFile(name, sdk = SDK) {
  const copies = join(sdk, "vectors");
  if (existsSync(join(copies, "SOURCE"))) return join(copies, name);
  if (existsSync(ofRepository(sdk, PROTOCOL_VECTORS))) return ofRepository(sdk, sourcePath(name));
  throw new Error(`the golden vectors are not here: ${copies} holds no copies (no SOURCE), and no ${PROTOCOL_VECTORS}/ ` +
    `stands beside this SDK (it is neither its public repository nor corvise/saltix's mini-apps/)`);
}

/** A file of vectors, parsed. */
export function goldenVectors(name) {
  if (typeof name !== "string" || !NAME.test(name)) throw new Error(`${JSON.stringify(name)} names no file of vectors (<name>.json)`);
  return JSON.parse(readFileSync(vectorFile(name), "utf8"));
}

/** Every file of the SDK's code, as paths from its directory with `/`, in order; this file, which reads none, left out. */
export function codeFiles(sdk = SDK) {
  const out = [];
  const walk = (dir, rel) => {
    for (const e of readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (e.name.startsWith(".") || NOT_CODE.has(e.name)) continue;
      const at = `${rel}/${e.name}`;
      if (e.isDirectory()) walk(join(dir, e.name), at);
      else if (e.isFile() && CODE.test(e.name) && at !== "scripts/vectors.mjs") out.push(at);
    }
  };
  for (const d of CODE_DIRS) if (existsSync(join(sdk, d))) walk(join(sdk, d), d);
  return out;
}

/** The files of vectors the SDK's code reads, by name, in order: what the public repository carries copies of. */
export function vectorNames(sdk = SDK) {
  const names = new Set();
  for (const f of codeFiles(sdk)) {
    for (const m of readFileSync(join(sdk, f), "utf8").matchAll(/\bgoldenVectors\("([a-z0-9-]+\.json)"\)/g)) names.add(m[1]);
  }
  return [...names].sort();
}
