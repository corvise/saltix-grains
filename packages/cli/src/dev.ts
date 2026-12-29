// `grain dev`: serve a grain's `public/` on this computer with its manifest signed for the origin each request came
// to — localhost for a browser, 10.0.2.2 for a debug Saltix in the Android emulator (developer origins, 12-grains §10).
// A sealed grain's bundle is made from `public/` for every manifest asked for and served at `/_bundle.zip`. The
// simulator (saltix-grains' `simulator/`, built into this package) is at `/_simulator/`: the page framed as Saltix
// frames it, with the wallet's controls, on a phone, the Galaxy Z Fold's sizes and an iPhone-like screen, and the bridge
// answered. A development registry stands in for the network's (`/api/dev`, for the simulator: the team, a private app's
// members, so that sign-ins carry member proofs; `/api/dev/rpc`, a node's wallet interface for the app's own server), and
// a sealed grain's pages carry what Saltix serves them with, its Content-Security-Policy first. The person's cloud is
// played in memory while it runs (`DevFiles`): the app's folder the simulator writes to, and its files at the reserved
// paths the page reads. The person's key on other EVM networks is played by the simulator itself, by the chain's client
// served to it.
// What a file is served as and with, and what a site's paths are answered with (Saltix 67-sites), is said by the reader
// Saltix opens apps and sites by: the chain's client (`chainModule`).
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { readFileSync, existsSync, statSync } from "node:fs";
import { basename, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { siteHeaders, siteType, wasmUrl } from "@salarium/client";
import { type AppKey, type Manifest, ROLES, chainModule, iconHash } from "@saltix/grain-server";
import { createDevRegistry } from "@saltix/grain-server/dev";
import { DEV_CLIENT, DevFiles, FILE_PIECE_MAX, FILE_WRITE_HEAD } from "@saltix/grain/rules";
import { forOrigin, sign, originOf } from "./project.js";
import { filesUnder, makeBundle, refusedInBundle, sealed } from "./bundle.js";
import { ICON_FILES } from "./icon.js";
import { type Served, servedAt, siteAlone, siteIn } from "./site.js";

export const WELL_KNOWN = "/.well-known/saltix-grain";
export const DEV_BUNDLE = "/_bundle.zip";
/** Where the project's Connect profile (`connect.json`) is served, for the simulator's preview of the Connect sheet. */
export const DEV_CONNECT = "/_connect.json";
/** Where the project's icon is served (the file whose hash `grain.json`'s `icon` is), for the simulator's Connect sheet and
 *  splash: Saltix draws the icon the manifest names, and the app's monogram without one. */
export const DEV_ICON = "/_icon.png";
/** Where the simulator is served; it loads the manifest and opens the page. */
export const SIMULATOR = "/_simulator/";
/** The simulator's files, built next to this module. */
const SIMULATOR_DIR = fileURLToPath(new URL("./simulator/", import.meta.url));

/** Where `grain dev` listens unless told: this computer alone. It signs with `owner.key` and takes writes to its
 *  development registry, so a network's worth of readers is asked for (`--host 0.0.0.0`). The Android emulator reaches
 *  the host's loopback at 10.0.2.2 without it. */
export const DEV_HOST = "127.0.0.1";

/** The file of `dir` that `path` (below it, already decoded) names, or null when it would leave `dir`, is none, or is
 *  one a bundle refuses (a key file left under `public/`: never served either). */
function fileIn(dir: string, path: string): string | null {
  const root = dir.endsWith(sep) ? dir.slice(0, -1) : dir;
  const file = normalize(join(root, path.endsWith("/") ? path + "index.html" : path));
  if (refusedInBundle(basename(file)) !== null) return null;
  return file.startsWith(root + sep) && existsSync(file) && statSync(file).isFile() ? file : null;
}

/** A request's path as its escapes say it, without its query; empty where they are broken: it names nothing here. */
function pathOf(url: string): string {
  try {
    return decodeURIComponent(url.split("?")[0]!);
  } catch {
    return "";
  }
}

/** The simulator's view of the development registry. */
export const DEV_API = "/api/dev";

/** What the simulator may send of the person's cloud in one request: a write's piece, or a file the person picked
 *  (the simulator's own bound, not the network's). */
const PICKED_MOST = 64 * 1024 * 1024;

/** A request's bytes, at most `most`; null past it. */
async function bytesBody(req: IncomingMessage, most: number): Promise<Uint8Array | null> {
  const parts: Buffer[] = [];
  let n = 0;
  for await (const chunk of req) {
    n += (chunk as Buffer).length;
    if (n > most) return null;
    parts.push(chunk as Buffer);
  }
  return new Uint8Array(Buffer.concat(parts));
}

/** The person's cloud as `grain dev` plays it: what `DevFiles` answers, its bytes read and written here. */
async function answerFiles(files: DevFiles, req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  const url = req.url ?? "/";
  const method = req.method ?? "GET";
  const reading = method === "GET" || method === "HEAD";
  if (!reading && !url.startsWith("/_simulator/files") && !url.startsWith("/_simulator/cloud")) return false;
  if (reading && !url.startsWith("/.well-known/saltix-files/") && !url.startsWith("/.well-known/saltix-cloud/")) return false;
  const whole = url.startsWith("/_simulator/cloud") || url.startsWith("/_simulator/files/place");
  const body = reading ? undefined : await bytesBody(req, whole ? PICKED_MOST : FILE_WRITE_HEAD + FILE_PIECE_MAX);
  if (body === null) {
    res.writeHead(413).end("too large");
    return true;
  }
  const answer = files.answer({ method, url, body, range: req.headers.range ?? null }, Date.now());
  if (!answer) return false;
  res.writeHead(answer.status, answer.headers).end(method === "HEAD" ? undefined : answer.body);
  return true;
}

/** A request's JSON body, at most 16 KiB. */
async function jsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  let text = "";
  for await (const chunk of req) {
    text += chunk;
    if (text.length > 16_384) throw new Error("too large");
  }
  const value = JSON.parse(text || "{}") as unknown;
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

export interface ServeOptions {
  /** A developer key: the development registry is then of its network and genesis and names its key, so the app's
   *  server started from it runs against the registry (`node: <origin>/api/dev/rpc`). */
  appKey?: AppKey;
}

/** The server; `manifest` is read again for every request, so edits show without a restart. */
export async function serve(root: string, manifest: () => Manifest, secret: Uint8Array, port: number, host = DEV_HOST, o: ServeOptions = {}): Promise<Server> {
  const reader = await chainModule();
  const publicDir = join(root, "public");
  // The bundle the last manifest named: what `/_bundle.zip` serves, so the two always agree.
  let bundle: Uint8Array | null = null;
  // The development registry: the grain public until the simulator makes it private, its owner the owner key's account.
  const registry = createDevRegistry({
    slug: manifest().slug, ownerSecret: secret, servers: o.appKey ? [o.appKey.publicKey] : [],
    // A developer key names its network's genesis by a prefix: the registry's starts with it.
    network: o.appKey?.network ?? "devnet", genesis: o.appKey ? o.appKey.genesis.padEnd(64, "0") : undefined,
  });
  const json = (res: ServerResponse, status: number, body: unknown): void => {
    res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(body));
  };
  const files = new DevFiles();
  const dev = async (req: IncomingMessage, res: ServerResponse, path: string): Promise<void> => {
    const g = registry.grain;
    if (path === DEV_API) {
      return json(res, 200, {
        chain: { genesis: registry.genesis, network: registry.network }, chat: null, relay: null, servers: g.servers ?? [],
        access: { owner: g.owner, public: g.public, members: g.members ?? [] },
      });
    }
    if (req.method !== "POST") return json(res, 405, { error: "POST" });
    const body = await jsonBody(req);
    if (path === `${DEV_API}/access`) {
      // Who uses and develops the app besides its owner: on its team, so their sign-ins carry member proofs.
      const members = (Array.isArray(body.members) ? body.members : [])
        .filter((m): m is string => typeof m === "string" && /^[0-9a-f]{40}$/.test(m) && m !== g.owner)
        .slice(0, 64).map((account) => ({ account, roles: ROLES.user | ROLES.developer }));
      registry.setAccess(body.public !== false, members);
      return json(res, 200, { access: { public: g.public, members: g.members ?? [] } });
    }
    // `${DEV_API}/rpc`: JSON-RPC 2.0, as a node's wallet interface answers it.
    try {
      const result = await registry.call(String(body.method ?? ""), (body.params ?? {}) as object);
      return json(res, 200, { jsonrpc: "2.0", id: body.id ?? null, result });
    } catch (e) {
      return json(res, 200, { jsonrpc: "2.0", id: body.id ?? null, error: { code: -32601, message: (e as Error).message } });
    }
  };
  const server = createServer((req, res) => {
    answerFiles(files, req, res).then((done) => {
      if (!done) route(req, res);
    }, (e: Error) => json(res, 400, { error: e.message })).catch((e: Error) => {
      // One request that fails — a file gone as it is read — is that request's, and the server goes on.
      if (res.headersSent) res.destroy();
      else json(res, 500, { error: e.message });
    });
  });
  const send = (res: ServerResponse, status: number, file: string, more: Record<string, string> = {}): void => {
    res.writeHead(status, { "Content-Type": siteType(reader, file), "Cache-Control": "no-store", ...more }).end(readFileSync(file));
  };
  const route = (req: IncomingMessage, res: ServerResponse): void => {
    const url = req.url ?? "/";
    const path = pathOf(url);
    if (path === DEV_API || path === `${DEV_API}/access` || path === `${DEV_API}/rpc`) {
      dev(req, res, path).catch((e: Error) => json(res, 400, { error: e.message }));
      return;
    }
    if (path === SIMULATOR.slice(0, -1)) {
      res.writeHead(302, { location: SIMULATOR }).end();
      return;
    }
    if (path === DEV_CLIENT) {
      // What the simulator reads and signs for other EVM networks by (70-evm-for-apps §9), in the browser itself.
      res.writeHead(200, { "content-type": "application/wasm", "cache-control": "no-store" }).end(readFileSync(wasmUrl));
      return;
    }
    if (path.startsWith(SIMULATOR)) {
      const file = fileIn(SIMULATOR_DIR, path.slice(SIMULATOR.length - 1));
      if (file === null) res.writeHead(404).end("not found");
      else send(res, 200, file);
      return;
    }
    if (path === DEV_CONNECT) {
      const file = join(root, "connect.json");
      if (!existsSync(file)) res.writeHead(404).end("no connect.json: every app ships a Connect profile (grain lint)");
      else send(res, 200, file);
      return;
    }
    if (path === DEV_ICON) {
      let file: string | undefined;
      try {
        const named = manifest().icon;
        file = ICON_FILES.map((f) => join(root, f)).find((f) => existsSync(f) && iconHash(new Uint8Array(readFileSync(f))) === named);
      } catch {
        file = undefined;
      }
      if (file === undefined) res.writeHead(404).end("no icon file here is the one grain.json names: grain icon makes one");
      else send(res, 200, file);
      return;
    }
    if (path === DEV_BUNDLE) {
      if (bundle === null) res.writeHead(404).end("ask for the manifest first");
      else res.writeHead(200, { "content-type": "application/zip", "cache-control": "no-store" }).end(bundle);
      return;
    }
    if (path === WELL_KNOWN) {
      const origin = originOf(`http://${req.headers.host ?? ""}`, true);
      if (origin === null) {
        res.writeHead(400).end("grain dev answers localhost, 127.0.0.1 and 10.0.2.2 only");
        return;
      }
      try {
        const m = manifest();
        let local: Manifest;
        if ("sealed" in m.entry) {
          const made = makeBundle(publicDir);
          bundle = made.zip;
          local = sealed(m, made, { sources: [origin + DEV_BUNDLE] });
        } else {
          local = forOrigin(m, origin);
        }
        const signed = sign(local, secretOf(), true);
        res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(signed));
      } catch (e) {
        res.writeHead(500).end((e as Error).message);
      }
      return;
    }
    let m: Manifest | null = null;
    try {
      m = manifest();
    } catch {
      /* a manifest being edited: a file is served as it is */
    }
    // A site's paths are its reader's (67-sites §5): the same here as in Saltix's browser. Undefined for an app that is
    // no site, whose path is a file's.
    const site = m && siteIn(reader, m, publicDir, () => filesUnder(publicDir, false));
    const at: Served | null | undefined = site ? servedAt(reader, site, url) : undefined;
    if (at?.settled) {
      res.writeHead(302, { location: at.settled }).end();
      return;
    }
    const file = fileIn(publicDir, at === undefined ? path : at === null ? "" : `/${at.file}`);
    if (file === null) {
      res.writeHead(404).end("not found");
      return;
    }
    send(res, at?.status ?? 200, file, m && "sealed" in m.entry ? sealedHeaders(m.entry.sealed.connect) : {});
  };
  /** What a sealed grain's files carry as Saltix serves them: what it refuses, the browser refuses here first. Two of the
   *  headers are not for here: an edit shows at the next load, and the engine's list beside the policy (12-grains §8,
   *  `Connection-Allowlist`) stops nothing more of what a page asks, and here a link out too, of which Saltix asks the
   *  person before the list is. A site that is an app besides is shown by the simulator, in its frame. */
  const sealedHeaders = (connect: readonly string[]): Record<string, string> => {
    const { "Connection-Allowlist": _list, "Cache-Control": _kept, ...headers } = siteHeaders(reader, connect, siteAlone(root) ? "none" : null);
    return headers;
  };
  const secretOf = () => secret;
  return new Promise((resolve, reject) => {
    server.once("error", (e: NodeJS.ErrnoException) => {
      reject(e.code === "EADDRINUSE" ? new Error(`port ${port} is taken (by npm run dev, or another grain dev?): pass --port`) : e);
    });
    server.listen(port, host, () => resolve(server));
  });
}

/** The link that opens the grain served at `origin`. */
export const linkFor = (origin: string) => "salt:grain?manifest=" + encodeURIComponent(origin + WELL_KNOWN);

/** The simulator's page for the grain served at `origin`. */
export const simulatorFor = (origin: string) => `${origin}${SIMULATOR}?manifest=${encodeURIComponent(WELL_KNOWN)}`;
