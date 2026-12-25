// `grain pair` and `grain status` end to end over a chain the test plays (Saltix 24-app-studio §3a, version 3): the
// command's fields from the command line, the project or the name's record; the key made here and kept owner-only;
// the offer shown (a terminal QR code, the link, a page, the code) with the key's word for the app under the key that
// signs its documents; the app's documents watched — no relay session — until they name the key, the offer renewed
// when it expires and made anew when the app's key changes; then app.key and app.json; the refusals, each before a
// key is made; never a secret printed or logged; and the state `status` reads at every stage. The chain's own rules —
// a name's record proven, a document read, what a server key signs — are the client's, lived against real members by
// Saltix's rehearsal; here: what is asked and in which order. The registry's doctor, of a network of one's own, is
// here too while its parts are moved.
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ed25519 } from "@noble/curves/ed25519";
import { Refused } from "@salarium/client";
import { AppKey, PAIR_OFFER_LIFE_MS, accountId, encodeAddress, fromHex, iconHash, keyFingerprint, offerWordHolds, parseOfferLink, toHex } from "@saltix/grain-server";
import { UsageError } from "../dist/args.js";
import { ensureGitignore, nameForOffer, otherNetworkWords, pair, readPairState, terminalQr } from "../dist/pair.js";
import { chainKeyState, doctor, keyState } from "../dist/status.js";
import { DevLog, reasonOf } from "../dist/devlog.js";
import { scratch } from "../../../scripts/scratch.mjs";

const GENESIS = "5a".repeat(32);
const GENESIS16 = GENESIS.slice(0, 16);
const OWNER_KEY = ed25519.getPublicKey(fromHex("41".repeat(32), 32));
const OWNER = toHex(accountId(OWNER_KEY));
const OWNER_ADDRESS = encodeAddress("devnet", accountId(OWNER_KEY));
const STRANGER = toHex(accountId(ed25519.getPublicKey(fromHex("43".repeat(32), 32))));
const STRANGER_ADDRESS = encodeAddress("devnet", fromHex(STRANGER, 20));
/** The key that signs the app's documents, and the one it changes to. */
const APP_KEY = toHex(ed25519.getPublicKey(fromHex("51".repeat(32), 32)));
const OTHER_APP_KEY = toHex(ed25519.getPublicKey(fromHex("52".repeat(32), 32)));

/** What the chain's client says a server key signs for `name` under `appKey`: here, thirty-two bytes of both. */
const messageOf = (name, appKey) => createHash("sha256").update(`serves ${name} under ${appKey.replace(/^0x/, "")}`).digest("hex");

/** The hash the played chain names an icon's blob by. */
const blobHash = (bytes) => `0x${createHash("sha256").update(bytes).digest("hex")}`;

/**
 * A chain reached, played: `names` holds what the chain says of each name — its owner (hex), and its app, null where
 * it carries none: the key its manifest names for its documents (null: none), the server keys its document names and
 * what it says of itself (`says`: its names, its descriptions, its icon's bytes; "Access keys" and nothing more
 * unless told) —, changed by the test; `down` makes the network stop answering, `iconDown` only a read that would
 * bring the icon to an asker that holds the manifest. Only reads: no relay session, no mailbox. A blob is brought
 * where the asker does not hold it, as the client's task brings one.
 */
function played() {
  const names = new Map();
  const chain = { names, down: false, iconDown: false, reads: 0, asked: [] };
  const opened = (name, holds = {}) => {
    const held = names.get(name);
    const none = { height: 9, slot: 5_000, today: 0, grace: 7, app: null, manifest: null, blobs: [], documents: [], said: null };
    if (held === undefined) return { ...none, record: null };
    const record = { owner: `0x${held.owner}`, version: 1, issued: "1" };
    if (held.app === null) return { ...none, record };
    const says = held.app.says ?? {};
    const icon = says.icon === undefined ? null : { hash: blobHash(says.icon), size: says.icon.length };
    const brought = icon !== null && !(holds.blobs ?? []).includes(icon.hash);
    if (brought && chain.iconDown && holds.manifest !== undefined) throw new Refused("no_answer", "no relay answered at wss://203.0.113.9:30335/");
    return {
      ...none, record, app: { package: `0x${"cd".repeat(32)}`, size: "1", paid: 30, class: 0 },
      manifest: {
        bytes: `0x${Buffer.from(`${name} ${held.app.key}`).toString("hex")}`, app_key: held.app.key === null ? null : `0x${held.app.key}`, icon,
        entry: { chat: {} }, name: says.name ?? { en: "Access keys" }, description: says.description ?? {},
      },
      blobs: brought ? [{ kind: "icon", hash: icon.hash, bytes: Buffer.from(says.icon).toString("base64") }] : [],
      said: {
        servers: held.app.servers.length === 0 ? null : { keys: held.app.servers.map((key) => `0x${key}`), category: 0 },
        access: { owner: `0x${held.owner}`, public: true, members: [] }, silent: [],
      },
    };
  };
  chain.reached = {
    light: { status: { chain: { prefix: "dsalt", genesis: `0x${GENESIS}` } }, serverWord: (name, appKey) => `0x${messageOf(name, appKey)}` },
    run: (task) => task({
      app: async (name, options) => {
        if (chain.down) throw new Refused("no_answer", "no relay answered at wss://203.0.113.9:30335/");
        chain.reads++;
        chain.asked.push({ name, holds: options.holds });
        return opened(name, options.holds);
      },
    }),
  };
  /** The owner's app of `name`, its documents naming `servers`; what it said of itself before is kept. */
  chain.app = (name, servers = [], over = {}) => names.set(name, { owner: OWNER, app: { key: APP_KEY, servers, says: names.get(name)?.app?.says }, ...over });
  /** What the app of `name` says of itself: its owner's words, given in Saltix. */
  chain.says = (name, says) => { names.get(name).app.says = says; };
  return chain;
}

const record = (slug, owner, servers, over = {}) => ({
  slug, owner, version: 1, id: "00".repeat(32), registered: 1, updated: 1, retired: null, deposit: "10000000000", manifest: null,
  servers, category: 9, public: false, members: [], handles: [], ...over,
});

/** A node's wallet interface of a registry of one's own, for its doctor: the registry holds `grains` (by slug). */
function fakeNode() {
  const grains = new Map();
  return {
    grains,
    async call(method, params = {}) {
      switch (method) {
        case "node_status":
          return { network: "devnet", genesis: GENESIS, slot: 1, beacon: { height: 1, hash: "01".padStart(64, "0") } };
        case "grain_get":
          return { grain: structuredClone(grains.get(params.slug) ?? null), deposit: "10000000000" };
        default:
          throw new Error(`the fake node does not answer ${method}`);
      }
    },
  };
}

function project(manifest = { slug: "access", name: { en: "Access keys" } }) {
  const dir = scratch("grain-pair-");
  if (manifest) writeFileSync(join(dir, "grain.json"), JSON.stringify(manifest));
  return dir;
}

const until = async (what, check, ms = 10_000) => {
  const end = Date.now() + ms;
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 20));
  }
};

/** `pair` with its output kept. */
function run(dir, chain, over = {}) {
  const lines = [];
  const log = new DevLog(dir, "pair", "test");
  const done = pair({ dir, reached: chain.reached, flags: "", log, fresh: false, wait: true, tty: false, pollMs: 20, out: (l) => lines.push(l), ...over });
  return { lines, done };
}

const FIELDS = { app: "access", owner: OWNER_ADDRESS, genesis: GENESIS16 };
const linksIn = (lines) => lines.join("\n").match(/salt:grain-pair\?o=[A-Za-z0-9_-]+/g) ?? [];
const linkIn = (lines) => until("the offer's link", () => linksIn(lines)[0]);
const logOf = (dir) => readFileSync(join(dir, ".grain", "log.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
const keyMade = (dir) => existsSync(join(dir, ".grain", "pair.key"));

test("the command's fields make the offer with the key's word; the app's documents, watched, name the key; app.key and app.json follow, nothing secret shown", async () => {
  const chain = played();
  chain.app("access");
  const dir = project(null);
  const { lines, done } = run(dir, chain, FIELDS);
  const link = await linkIn(lines);

  // The key waits owner-only in .grain/, and never appears: not in the output, the page or the state.
  const secretHex = readFileSync(join(dir, ".grain", "pair.key"), "utf8").trim();
  assert.match(secretHex, /^[0-9a-f]{64}$/);
  if (process.platform !== "win32") {
    assert.equal(statSync(join(dir, ".grain", "pair.key")).mode & 0o777, 0o600);
    assert.equal(statSync(join(dir, ".grain")).mode & 0o777, 0o700);
  }
  const offer = parseOfferLink(link);
  assert.equal(offer.version, 3);
  assert.equal(offer.slug, "access");
  assert.equal(offer.owner, OWNER);
  assert.equal(offer.genesis, GENESIS16);
  assert.equal(offer.key, toHex(ed25519.getPublicKey(fromHex(secretHex, 32))));
  // The word is the key's own signature of what the chain's client says a server key signs for this app under the
  // key that signs its documents — and of nothing else.
  assert.ok(offerWordHolds(offer, messageOf("access", APP_KEY)), "the word for this app under its key");
  assert.ok(!offerWordHolds(offer, messageOf("access", OTHER_APP_KEY)), "of one app key");
  assert.ok(!offerWordHolds(offer, messageOf("chess", APP_KEY)), "of one app");
  assert.ok(offer.name.length > 0 && offer.name.length <= 32, "named after the computer");
  const page = readFileSync(join(dir, ".grain", "pair.html"), "utf8");
  assert.ok(page.includes(link) && page.includes("<svg") && page.includes(OWNER_ADDRESS) && page.includes("<b>access.salt</b>"), "the page has the link, its QR code, the app and the owner");
  assert.doesNotMatch(page, /<script/);
  const shown = lines.join("\n");
  assert.match(shown, /^ {2}app {10}access\.salt$/m);
  assert.match(shown, new RegExp(`^ {2}owner {8}${OWNER_ADDRESS}$`, "m"));
  assert.match(shown, new RegExp(`^ {2}server {7}.+ · key ${keyFingerprint(offer.key)} `, "m"));
  assert.match(shown, /^ {2}network {6}devnet 5a5a5a5a5a5a5a5a$/m);
  assert.match(shown, /^ {2}code {9}\d{3} \d{3} /m, "the code to compare");
  assert.match(shown, /the app's owner takes this offer in Saltix, compares the code, confirms\./);
  // How it reaches its owner's Saltix, the way that needs no second screen first: the link opened on the phone that
  // runs Saltix (the owner, 2026-12-05: one device cannot scan a picture it shows itself), the code from another
  // screen, the app's chat from a computer already paired.
  const ways = ["on the phone that runs Saltix: open the link below", "from another screen: scan the QR code", `grain pair --deliver '${link}'`].map((words) => shown.indexOf(words));
  assert.ok(ways.every((at) => at > 0) && ways[0] < ways[1] && ways[1] < ways[2], `the three ways, in their order: ${ways}`);
  assert.ok(shown.indexOf(`  link         ${link}`) > ways[2], "the link itself, as text, under them");
  // Its words, that is: the page's path is the project's own, wherever a run keeps it — a directory named after a
  // relay failed this check once (2026-12-03), and said nothing of the command.
  assert.doesNotMatch(shown.replaceAll(dir, "<project>"), /relay|mailbox|registry/i, "no relay session, and no registry");
  // .gitignore keeps the keys and .grain/ out of git from the start.
  const ignore = readFileSync(join(dir, ".gitignore"), "utf8");
  for (const entry of ["app.key", "*.key", ".grain/"]) assert.ok(ignore.split("\n").includes(entry), entry);
  // The state: the fields and the offer, nothing else.
  assert.deepEqual(readPairState(dir), { version: 3, network: "devnet", genesis: GENESIS, target: { slug: "access", owner: OWNER_ADDRESS, genesis: GENESIS16 }, offer: readPairState(dir).offer });
  // Meanwhile status says waiting, for this app and owner.
  const waiting = await chainKeyState(dir, () => chain.reached);
  assert.equal(waiting.status, "waiting");
  assert.equal(waiting.slug, "access");
  assert.equal(waiting.owner, OWNER_ADDRESS);
  assert.match(waiting.detail, /not paired yet: an offer valid until .* for access\.salt \(owner dsalt1/);
  assert.equal(waiting.next, "grain pair (it shows the offer again and waits for the app's documents)");

  // The owner's document is kept: the app names the key, and the watch ends.
  const readsBefore = chain.reads;
  chain.app("access", ["77".repeat(32), offer.key]);
  assert.equal(await done, 0);
  assert.ok(chain.reads > readsBefore, "the app's documents were read again");
  // Each read is handed what the one before left: the app's bytes are fetched once, and no older document is taken.
  assert.deepEqual(chain.asked[0].holds, {});
  assert.ok(chain.asked.slice(1).every((asked) => typeof asked.holds.manifest === "string"), "the manifest read before is handed on");
  const appKey = AppKey.parse(readFileSync(join(dir, "app.key"), "utf8"));
  assert.equal(appKey.slug, "access");
  assert.equal(appKey.publicKey, offer.key);
  assert.ok(appKey.isFor("devnet", GENESIS));
  if (process.platform !== "win32") assert.equal(statSync(join(dir, "app.key")).mode & 0o777, 0o600);
  const app = JSON.parse(readFileSync(join(dir, "app.json"), "utf8"));
  assert.deepEqual({ ...app, paired_at: "" }, {
    slug: "access", network: "devnet", genesis: GENESIS16, owner: OWNER_ADDRESS, key: offer.key, fingerprint: keyFingerprint(offer.key), paired_at: "",
  });
  assert.ok(!keyMade(dir) && !existsSync(join(dir, ".grain", "pair.json")) && !existsSync(join(dir, ".grain", "pair.html")), "the pending key is app.key now");
  assert.ok(lines.some((l) => l === `Paired: key ${keyFingerprint(offer.key)} is named for access.salt (owner ${OWNER_ADDRESS}) on devnet.`), lines.join("\n"));
  const output = lines.join("\n");
  assert.ok(!output.includes(secretHex), "the secret is never printed");
  assert.ok(!JSON.stringify(app).includes(secretHex));
  assert.ok(!readFileSync(join(dir, ".grain", "holds.json"), "utf8").includes(secretHex), "what the reads left holds nothing of a key");

  // The log: codes and timings only.
  const log = logOf(dir);
  assert.deepEqual(log.map((l) => l.step).filter((s) => ["key_made", "offer_made", "paired", "documents", "record"].includes(s)), ["key_made", "offer_made", "paired"]);
  for (const line of log) {
    assert.deepEqual(Object.keys(line).filter((k) => !["at", "tool", "run", "command", "step", "outcome", "reason", "ms", "network"].includes(k)), []);
    for (const value of Object.values(line)) {
      assert.ok(!String(value).includes(secretHex) && !String(value).includes(offer.key) && !String(value).includes("access") && !String(value).includes(OWNER_ADDRESS));
    }
  }

  // Paired: status says so (paired here: no warning), and pairing again does nothing without --new.
  const state = await chainKeyState(dir, () => chain.reached);
  assert.equal(state.status, "paired");
  assert.match(state.detail, /^paired with access\.salt on devnet \(key [0-9a-f]{8}, not the first key the app names\)$/);
  assert.equal(state.next, null);
  assert.equal(state.warning, undefined);
  const again = run(dir, chain);
  assert.equal(await again.done, 0);
  assert.match(again.lines.join("\n"), /paired with access\.salt .*nothing to do.*grain pair --new/s);
  assert.equal(readFileSync(join(dir, "app.key"), "utf8").trim(), appKey.reveal(), "app.key untouched");
  // Another app while the key serves this one: app.key is one app's.
  chain.app("chess");
  const other = run(dir, chain, { app: "chess" });
  assert.equal(await other.done, 1);
  assert.match(other.lines.join("\n"), /paired with access\.salt .*app\.key serves one app.*grain pair --new --app chess/s);
  assert.ok(!keyMade(dir), "no key made");

  // The owner replaces the key, or removes every key: status says so and points at --new.
  chain.app("access", ["77".repeat(32)]);
  const replaced = await chainKeyState(dir, () => chain.reached);
  assert.deepEqual([replaced.status, replaced.next], ["replaced", "grain pair --new"]);
  chain.app("access", []);
  assert.equal((await chainKeyState(dir, () => chain.reached)).status, "revoked");
  chain.names.set("access", { owner: OWNER, app: null });
  const gone = await chainKeyState(dir, () => chain.reached);
  assert.deepEqual([gone.status, gone.detail], ["unregistered", "app.key: its name carries no app now"]);
  // --new pairs a new key for the same app and owner, with no field named again; the old app.key is kept aside.
  chain.app("access", ["77".repeat(32)]);
  const rotated = run(dir, chain, { fresh: true });
  const next = parseOfferLink(await linkIn(rotated.lines));
  assert.match(rotated.lines.join("\n"), /app\.key no longer works \(replaced\): pairing a new key/);
  assert.deepEqual([next.slug, next.owner], ["access", OWNER]);
  assert.notEqual(next.key, offer.key);
  chain.app("access", [next.key]);
  assert.equal(await rotated.done, 0);
  assert.equal(AppKey.parse(readFileSync(join(dir, "app.key"), "utf8")).publicKey, next.key);
});

/** What an owner said of the app in Saltix: two names, a description, an icon. */
const SAYS = {
  name: { en: "Tide tables", ru: "Таблицы приливов" },
  description: { en: "High and low water, by harbour." },
  icon: new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3]),
};
/** A project as `grain init` writes one where no name is given: the slug for its English name, and no more words. */
const TEMPLATE = { slug: "access", version: 1, name: { en: "access" }, description: {}, icon: "0".repeat(64), entry: { chat: {} }, permissions: 1 };
const manifestOf = (dir) => JSON.parse(readFileSync(join(dir, "grain.json"), "utf8"));

/** `pair` run to its end in `dir` over an app whose documents come to name the key. */
async function paired(dir, chain, over = {}) {
  const { lines, done } = run(dir, chain, { ...FIELDS, ...over });
  const offer = parseOfferLink(await linkIn(lines));
  chain.app("access", [offer.key]);
  assert.equal(await done, 0, lines.join("\n"));
  return lines;
}

test("once paired, a project takes its app's own words where it has none: the names, the description and the icon its owner gave it in Saltix", async () => {
  const chain = played();
  chain.app("access");
  chain.says("access", SAYS);
  const dir = project(TEMPLATE);
  const lines = await paired(dir, chain);

  // The manifest says of the app what its owner said, and nothing else of it changed.
  assert.deepEqual(manifestOf(dir), { ...TEMPLATE, name: SAYS.name, description: SAYS.description, icon: iconHash(SAYS.icon) });
  assert.deepEqual(new Uint8Array(readFileSync(join(dir, "icon.png"))), SAYS.icon, "the icon's bytes as the app's keepers hold them");
  assert.ok(lines.includes("grain.json takes access.salt's own words, as its owner gave them in Saltix — its name, description and icon (icon.png): " +
    "a version changes them only where you change them here."), lines.join("\n"));
  assert.ok(lines.indexOf("Next: grain doctor says what is left.") > lines.findIndex((l) => l.startsWith("grain.json takes")), "said before the next step");
  // The icon was asked for by a read of its own, the icon left out of what the project holds; the reads before
  // brought it once and held it after.
  const icon = blobHash(SAYS.icon);
  const last = chain.asked.at(-1);
  assert.ok(last.holds.manifest !== undefined && !(last.holds.blobs ?? []).includes(icon), "the icon is asked for");
  assert.ok(chain.asked.slice(1, -1).every((read) => (read.holds.blobs ?? []).includes(icon)), "and fetched for no other read once held");
  // The log says that words were taken, and how many — never what they say.
  const step = logOf(dir).find((l) => l.step === "own_words");
  assert.deepEqual({ outcome: step.outcome, taken: step.taken, kept: step.kept, icon: step.icon }, { outcome: "ok", taken: 3, kept: 0, icon: 1 });
  for (const line of logOf(dir)) {
    for (const value of Object.values(line)) assert.ok(!/Tide|приливов|harbour/i.test(String(value)), JSON.stringify(line));
  }
});

test("a project keeps the words it has of its own, and is told where the app says otherwise; an icon file it has is never written over", async () => {
  // A name and a description of the developer's own: left as they are, and said, since a version would change the app's.
  const chain = played();
  chain.app("access");
  chain.says("access", SAYS);
  const own = { ...TEMPLATE, name: { en: "Harbour clock" }, description: { en: "Mine." } };
  const dir = project(own);
  const lines = await paired(dir, chain);
  assert.deepEqual(manifestOf(dir), { ...own, icon: iconHash(SAYS.icon) }, "its own words stand; the icon it had none of is the app's");
  assert.ok(lines.includes("grain.json takes access.salt's own words, as its owner gave them in Saltix — its icon (icon.png): " +
    "a version changes it only where you change it here."), lines.join("\n"));
  assert.ok(lines.includes("grain.json says otherwise of the app than its owner did in Saltix — its name and description: the next version would change them, " +
    "and its owner is told so before confirming it (grain doctor shows both)."), lines.join("\n"));
  const step = logOf(dir).find((l) => l.step === "own_words");
  assert.deepEqual({ taken: step.taken, kept: step.kept, icon: step.icon }, { taken: 1, kept: 2, icon: 1 });

  // An icon file of the project's own stays, whatever grain.json says of it: nothing is read for it, nothing written.
  const second = played();
  second.app("access");
  second.says("access", SAYS);
  const withIcon = project(TEMPLATE);
  writeFileSync(join(withIcon, "icon.png"), "the developer's own picture");
  const said = await paired(withIcon, second);
  assert.equal(readFileSync(join(withIcon, "icon.png"), "utf8"), "the developer's own picture");
  assert.deepEqual(manifestOf(withIcon), { ...TEMPLATE, name: SAYS.name, description: SAYS.description });
  assert.ok(said.some((l) => l.includes("— its name and description: a version changes them")), said.join("\n"));
  assert.ok(second.asked.slice(1).every((read) => (read.holds.blobs ?? []).includes(blobHash(SAYS.icon))), "the icon is fetched for no read of its own");

  // The same words on both sides: nothing to take, nothing said, no step in the log.
  const same = played();
  same.app("access");
  const agreeing = project({ ...TEMPLATE, name: { en: "Access keys" } });
  const quiet = await paired(agreeing, same);
  assert.ok(!quiet.some((l) => /own words|says otherwise/.test(l)), quiet.join("\n"));
  assert.deepEqual(manifestOf(agreeing), { ...TEMPLATE, name: { en: "Access keys" } });
  assert.equal(logOf(agreeing).find((l) => l.step === "own_words"), undefined);

  // A manifest in the registry's signed form is not the chain's to rewrite.
  const signedForm = played();
  signedForm.app("access");
  signedForm.says("access", SAYS);
  const signedDir = project({ manifest: TEMPLATE, signature: "00" });
  await paired(signedDir, signedForm, { app: "access" });
  assert.deepEqual(manifestOf(signedDir), { manifest: TEMPLATE, signature: "00" });
  assert.ok(!existsSync(join(signedDir, "icon.png")));
});

test("words that cannot be read end no pairing: the key is paired, and the project is told to ask grain doctor", async () => {
  const chain = played();
  chain.app("access");
  chain.says("access", SAYS);
  chain.iconDown = true;
  const dir = project(TEMPLATE);
  const lines = await paired(dir, chain);
  assert.ok(existsSync(join(dir, "app.key")) && existsSync(join(dir, "app.json")), "paired all the same");
  assert.deepEqual(manifestOf(dir), TEMPLATE, "nothing is taken by halves");
  assert.ok(!existsSync(join(dir, "icon.png")));
  const told = lines.find((l) => l.startsWith("What access.salt says of itself was not taken into grain.json"));
  assert.ok(told !== undefined && told.endsWith("grain doctor shows what a version would change of it."), lines.join("\n"));
  assert.doesNotMatch(told, /203\.0\.113\.9|wss:/, "no relay is named by its address");
  assert.equal(logOf(dir).find((l) => l.step === "own_words").outcome, "failed");
});

test("the fields fall back: the project's app.json, the offer shown, grain.json's slug with the owner from the name's record; an app is paired once it exists", async () => {
  const chain = played();
  // No field, no project: which app?
  const bare = project(null);
  await assert.rejects(run(bare, chain).done, /which app\? grain pair --app <name> --owner <address> --genesis <16 hex>: copy the command from the app's page in Saltix/);
  assert.ok(!keyMade(bare), "no key made for a command that names no app");

  // grain.json's slug, and nobody holds the name: there is no app to pair with, and no key is made.
  const dir = project();
  const nobody = run(dir, chain);
  assert.equal(await nobody.done, 1);
  assert.match(nobody.lines.join("\n"), /^@access is nobody's on devnet 5a5a5a5a5a5a5a5a: there is no app to pair a server with yet\. Create it first — in Saltix 0\.4\.18 or later \(Apps → Create → Mini-app\), or grain publish/);
  assert.ok(!keyMade(dir));
  // The owner's own name with no app under it: created first.
  chain.names.set("access", { owner: OWNER, app: null });
  const empty = run(dir, chain);
  assert.equal(await empty.done, 1);
  assert.match(empty.lines.join("\n"), new RegExp(`^@access is ${OWNER_ADDRESS}'s and carries no app yet: a server is paired with an app once it exists`));
  assert.ok(!keyMade(dir));
  // Another account's name, whatever it carries: refused, and no key is made.
  chain.names.set("access", { owner: STRANGER, app: { key: APP_KEY, servers: [] } });
  const taken = run(dir, chain, FIELDS);
  assert.equal(await taken.done, 1);
  assert.match(taken.lines.join("\n"), new RegExp(`^@access belongs to another account \\(${STRANGER_ADDRESS}\\), not ${OWNER_ADDRESS}: check the command`));
  assert.ok(!keyMade(dir));
  // A package that names no key for its documents: nothing can name a server for it.
  chain.names.set("access", { owner: OWNER, app: { key: null, servers: [] } });
  const keyless = run(dir, chain);
  assert.equal(await keyless.done, 1);
  assert.match(keyless.lines.join("\n"), /^access\.salt's package names no key for its documents/);
  assert.ok(!keyMade(dir));
  assert.deepEqual(logOf(dir).filter((l) => l.step === "record").map((l) => l.reason), ["no_name", "no_app", "another_account", "no_key"]);

  // The owner's app: grain.json's slug alone does, the owner read from the name's record.
  chain.app("access");
  const first = run(dir, chain, { wait: false });
  assert.equal(await first.done, 0);
  const offer = parseOfferLink(await linkIn(first.lines));
  assert.deepEqual([offer.slug, offer.owner], ["access", OWNER]);
  assert.match(first.lines.at(-1), /^Run grain pair to wait: it watches the app's documents and writes app\.key once they name the key\.$/);
  // Status with no field named: waiting, and while no key waits, the command alone.
  assert.equal((await chainKeyState(dir, () => chain.reached)).status, "waiting");
  const unpaired = await chainKeyState(project(), () => chain.reached);
  assert.deepEqual([unpaired.status, unpaired.next], ["unpaired", "grain pair (the app's owner is read from the chain)"]);
  // Shown again: the same offer while it lives and its word is of the key that signs the app's documents now.
  const again = run(dir, chain, { wait: false });
  assert.equal(await again.done, 0);
  assert.equal(parseOfferLink(await linkIn(again.lines)).nonce, offer.nonce);
  assert.deepEqual(logOf(dir).map((l) => l.step).filter((s) => s.startsWith("offer_")), ["offer_made", "offer_shown_again"]);
  // The app's key changed meanwhile: the word shown is of the old one, so a new offer is made, the same server key.
  chain.names.get("access").app.key = OTHER_APP_KEY;
  const rekeyed = run(dir, chain, { wait: false });
  assert.equal(await rekeyed.done, 0);
  const anew = parseOfferLink(await linkIn(rekeyed.lines));
  assert.equal(anew.key, offer.key);
  assert.notEqual(anew.nonce, offer.nonce);
  assert.ok(offerWordHolds(anew, messageOf("access", OTHER_APP_KEY)) && !offerWordHolds(anew, messageOf("access", APP_KEY)));
  // The key named while nobody waited: the next run finishes at once, showing nothing.
  chain.app("access", [offer.key]);
  const finished = run(dir, chain);
  assert.equal(await finished.done, 0);
  assert.deepEqual(linksIn(finished.lines), [], "nothing shown");
  // A project paired once keeps the fields: app.json names the app and its owner.
  const app = JSON.parse(readFileSync(join(dir, "app.json"), "utf8"));
  assert.deepEqual([app.slug, app.owner], ["access", OWNER_ADDRESS]);

  // An app nobody published under the project's slug: status names the whole command, and where the app comes from.
  const fresh = project({ slug: "dice", name: { en: "Dice" }, entry: { chat: {} } });
  const none = await chainKeyState(fresh, () => chain.reached);
  assert.equal(none.status, "unpaired");
  assert.match(none.next, /^grain pair --app dice --owner <the owner's address> --genesis 5a5a5a5a5a5a5a5a \(the app is created first — in Saltix, Apps → Create → Mini-app, or by grain publish/);
});

test("the watch: the offer is renewed when it expires and made anew when the app's key changes, the network's silence is waited out, a deadline ends it, and the chain's refusals stop it", async () => {
  const chain = played();
  chain.app("access");
  const dir = project();
  let clock = 1_800_000_000_000;
  const { lines, done } = run(dir, chain, { ...FIELDS, now: () => clock });
  const first = parseOfferLink(await linkIn(lines));
  assert.equal(first.expiresAt, clock + PAIR_OFFER_LIFE_MS);
  // Nobody scans, and the offer expires: a new one, the same key, said so.
  clock += PAIR_OFFER_LIFE_MS;
  const second = parseOfferLink(await until("the renewed offer", () => linksIn(lines).find((link) => parseOfferLink(link).nonce !== first.nonce)));
  assert.equal(second.key, first.key);
  assert.match(lines.join("\n"), /The offer expired with nobody having taken it: a new one, the same key\./);
  // The owner publishes the app from another device, under another key: the word is of one app key, so a new offer.
  chain.names.get("access").app.key = OTHER_APP_KEY;
  const third = parseOfferLink(await until("the offer for the app's new key", () => linksIn(lines).find((link) => offerWordHolds(parseOfferLink(link), messageOf("access", OTHER_APP_KEY)))));
  assert.equal(third.key, first.key);
  assert.match(lines.join("\n"), /The key that signs the app's documents changed .* a new offer, the same server key\./s);
  // The network stops answering: waited out, said once in a while, and never with a relay's address.
  chain.down = true;
  await until("the silence said", () => lines.some((l) => /^the network did not answer \(no relay of the network answered.*\): still waiting$/.test(l)));
  assert.ok(!lines.join("\n").includes("203.0.113.9"), "no address of a relay");
  chain.down = false;
  chain.app("access", [first.key], { app: { key: OTHER_APP_KEY, servers: [first.key] } });
  assert.equal(await done, 0);
  assert.deepEqual(logOf(dir).map((l) => l.step).filter((s) => s.startsWith("offer_")), ["offer_made", "offer_renewed", "offer_rekeyed"]);
  assert.ok(logOf(dir).some((l) => l.step === "documents" && l.outcome === "waiting" && l.reason === "network_unreachable"));

  // A deadline ends the wait, saying where it stands; the same offer is shown by the next run.
  const slow = project();
  const timed = run(slow, chain, { ...FIELDS, app: "chess", timeoutMs: 60 });
  chain.app("chess");
  const timedOut = run(slow, chain, { ...FIELDS, app: "chess", timeoutMs: 60 });
  assert.equal(await timed.done, 1, "nobody held the name when it was asked");
  assert.equal(await timedOut.done, 1);
  assert.match(timedOut.lines.join("\n"), /The app's documents do not name the key yet after 0:00\. grain pair again shows the offer \(the same key\) and waits; grain status says where it stands\./);
  assert.ok(keyMade(slow), "the key waits for the next run");

  // The name goes to another account while it waits, or its app is removed: the watch stops, and nothing is written.
  for (const [change, said, reason] of [
    [() => chain.names.set("chess", { owner: STRANGER, app: { key: APP_KEY, servers: [] } }), /@chess belongs to another account now: nothing is written/, "another_account"],
    [() => chain.names.set("chess", { owner: OWNER, app: null }), /@chess carries no app now .*nothing is written/, "no_app"],
    [() => chain.names.set("chess", { owner: OWNER, app: { key: null, servers: [] } }), /chess\.salt's package names no key for its documents now: nothing is written/, "no_key"],
  ]) {
    chain.app("chess");
    const watched = run(slow, chain, { ...FIELDS, app: "chess" });
    await linkIn(watched.lines);
    change();
    assert.equal(await watched.done, 1);
    assert.match(watched.lines.join("\n"), said);
    assert.ok(!existsSync(join(slow, "app.key")), "nothing is written");
    assert.equal(logOf(slow).filter((l) => l.step === "documents" && l.outcome === "refused").at(-1).reason, reason);
  }
});

test("a command out of form, or of another network, is refused before the network is asked or a key is made", async () => {
  const chain = played();
  chain.app("access");
  const dir = project();
  const refused = async (over, check) => {
    const reads = chain.reads;
    await assert.rejects(run(dir, chain, { ...FIELDS, ...over }).done, check);
    assert.equal(chain.reads, reads, "the network is not asked");
    assert.ok(!keyMade(dir), "no key made");
  };
  // The command names another network than the one this release of the SDK is of: one of the two is behind it.
  await refused({ genesis: "ab".repeat(8) }, (e) => !(e instanceof UsageError) && e.message === otherNetworkWords("ab".repeat(8), "devnet", GENESIS));
  assert.match(otherNetworkWords("ab".repeat(8), "devnet", GENESIS),
    /^this computer is set up for another network: the command names the network abababababababab, and this release of the SDK is of devnet 5a5a5a5a5a5a5a5a\. .*one of the two is behind it: update .+; or, where the command came from a Saltix not updated since, update Saltix$/);
  assert.deepEqual(logOf(dir).filter((l) => l.step === "fields").map((l) => [l.outcome, l.reason]), [["refused", "other_network"]]);
  await refused({ genesis: "5A5A" }, (e) => e instanceof UsageError && /--genesis 5A5A: the first 8 bytes of the network's genesis id, 16 lower-case hex digits/.test(e.message));
  await refused({ app: "Access-Keys" }, (e) => e instanceof UsageError && /--app Access-Keys: no name of the network/.test(e.message));
  // The owner's address is read once the name is: not an address, or one of another network.
  await assert.rejects(run(dir, chain, { ...FIELDS, owner: "not-an-address" }).done, (e) => e instanceof UsageError && /--owner not-an-address: not an address of this network \(its prefix: dsalt1…\)/.test(e.message));
  await assert.rejects(run(dir, chain, { ...FIELDS, owner: encodeAddress("testnet", fromHex(OWNER, 20)) }).done, /the owner's address tsalt1\S+ is of another network, and this release of the SDK is of devnet 5a5a5a5a5a5a5a5a/);
  assert.ok(!keyMade(dir));
});

test("where a server stands by its key file: one made elsewhere and carried here, another network's, none that reads, and a network that does not answer", async () => {
  const chain = played();
  const dir = project({ slug: "access", version: 1, name: { en: "Access" }, entry: { chat: {} } });
  // A key made elsewhere, written to app.key with no app.json: the app names it, so it is paired, with the warning.
  const key = AppKey.of("devnet", GENESIS, "access", fromHex("5e".repeat(32), 32));
  writeFileSync(join(dir, "app.key"), key.reveal() + "\n", { mode: 0o600 });
  chain.app("access", [key.publicKey]);
  const carried = await chainKeyState(dir, () => chain.reached);
  assert.deepEqual([carried.status, carried.next], ["paired", null]);
  assert.match(carried.detail, /, the first the app names\)$/);
  assert.match(carried.warning, /a key made elsewhere and carried here, not one paired here: it keeps working; pair a server in its place \(grain pair --new/);
  assert.ok(!JSON.stringify(carried).includes("5e".repeat(32)), "never the secret");
  // The network silent: unknown, in words without an address, and the command to run again.
  chain.down = true;
  const silent = await chainKeyState(dir, () => chain.reached, " --relay R");
  assert.deepEqual([silent.status, silent.next], ["unknown", "grain status --relay R again once the network answers"]);
  assert.match(silent.detail, /^the network did not answer \(no relay of the network answered/);
  assert.ok(!silent.detail.includes("203.0.113.9"));
  chain.down = false;
  // A key of another network — the test network began again —, and a file that is no key.
  writeFileSync(join(dir, "app.key"), AppKey.of("devnet", "5b".repeat(32), "access", fromHex("5e".repeat(32), 32)).reveal() + "\n", { mode: 0o600 });
  const elsewhere = await chainKeyState(dir, () => chain.reached);
  assert.deepEqual([elsewhere.status, elsewhere.next], ["other_network", "grain pair --new"]);
  writeFileSync(join(dir, "app.key"), "not a key\n", { mode: 0o600 });
  assert.equal((await chainKeyState(dir, () => chain.reached)).status, "invalid");
});

test("the server's name: --name, cut to what an offer takes, kept with the offer", async () => {
  const chain = played();
  chain.app("access");
  const dir = project(null);
  const named = run(dir, chain, { ...FIELDS, name: "Dice‮ roller " + "x".repeat(40), wait: false });
  assert.equal(await named.done, 0);
  const offer = parseOfferLink(await linkIn(named.lines));
  assert.equal(offer.name, ("Dice roller " + "x".repeat(40)).slice(0, 32).trim(), "without the characters an offer refuses, at most 32");
  assert.match(named.lines.join("\n"), new RegExp(`^ {2}server {7}${offer.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} · key `, "m"));
  // Shown again without --name: the same name, the same offer.
  const again = run(dir, chain, { wait: false });
  assert.equal(await again.done, 0);
  assert.equal(parseOfferLink(await linkIn(again.lines)).nonce, offer.nonce);
  // Another name: a new offer.
  const renamed = run(dir, chain, { name: "", wait: false });
  assert.equal(await renamed.done, 0);
  const unnamed = parseOfferLink(await linkIn(renamed.lines));
  assert.equal(unnamed.name, "");
  assert.notEqual(unnamed.nonce, offer.nonce);
  assert.match(renamed.lines.join("\n"), /^ {2}server {7}\(unnamed\) · key /m);
  assert.equal(nameForOffer("x".repeat(40)).length, 32);
  assert.equal(nameForOffer("Keys\n​now"), "Keysnow");
});

test("the registry's doctor, of a network of one's own, walks the path and stops at the first thing to do: a key there is named by grain configure, never by a scan", async () => {
  const node = fakeNode();
  const dir = project({ slug: "access", version: 1, name: { en: "Access" }, entry: { chat: {} } });
  writeFileSync(join(dir, "chat.json"), JSON.stringify({ slug: "access", version: 1 }));
  const before = await doctor(dir, node);
  assert.equal(before.state.status, "unpaired");
  const firstFix = before.findings.find((f) => !f.ok);
  assert.equal(firstFix.what, "git");
  assert.ok(before.findings.some((f) => f.what === "key" && /^grain app-key make --slug access, the registry naming its key by grain configure --server \(pairing by a scan is of the Salarium chain: grain pair without --node\)$/.test(f.next)));
  assert.ok(before.findings.some((f) => f.what === "chat spec" && /raise/.test(f.next)));
  ensureGitignore(dir);
  const after = await doctor(dir, node);
  assert.equal(after.findings.find((f) => !f.ok).what, "key");
  assert.match(after.next, /^grain app-key make --slug access/);
  // A key the registry names, with no app.json beside it: paired, and the finding says to pair a server in its place.
  const key = AppKey.of("devnet", GENESIS, "access", fromHex("5e".repeat(32), 32));
  writeFileSync(join(dir, "app.key"), key.reveal() + "\n", { mode: 0o600 });
  node.grains.set("access", record("access", OWNER, [key.publicKey]));
  const state = await keyState(dir, node);
  assert.equal(state.status, "paired");
  assert.equal(state.next, null);
  assert.match(state.warning, /developer key made in Saltix .*not one paired here.*grain pair --new/);
  const checked = await doctor(dir, node);
  const finding = checked.findings.find((f) => f.what === "key");
  assert.ok(finding.ok);
  assert.equal(finding.warning, state.warning);
  assert.ok(!JSON.stringify(checked).includes("5e".repeat(32)), "never the secret");
  // grain.json naming another app than the key's: the way is a new key for that app.
  writeFileSync(join(dir, "grain.json"), JSON.stringify({ slug: "dice", version: 1, name: { en: "Dice" }, entry: { chat: {} } }));
  const other = await doctor(dir, node);
  assert.equal(other.findings.find((f) => f.what === "app").next, "set grain.json's slug to access, or grain pair --new --app dice");
});

test("the terminal's QR code has no escape codes off a terminal, and the log takes codes only", async () => {
  const link = "salt:grain-pair?o=" + "A".repeat(200);
  const plain = await terminalQr(link, false);
  assert.doesNotMatch(plain, /\x1b/);
  const rows = plain.trimEnd().split("\n");
  assert.ok(rows.every((r) => [...r].length === [...rows[0]].length), "a square of half blocks");
  assert.ok(rows.every((r) => /^[█▀▄ ]+$/.test(r)));
  assert.match(await terminalQr(link, true), /\x1b\[47m/, "on a terminal, the colours set");
  assert.equal(reasonOf(Object.assign(new Error("x"), { name: "UsageError" })), "usage");
  assert.equal(reasonOf(new Error("relay_list: no relay answered")), "network_unreachable");
  // Whatever is not a code never reaches the log: a path, an address, a key.
  const dir = project();
  const log = new DevLog(dir, "pair", "test");
  log.step("record", "refused", `/home/someone/app ${"61".repeat(32)}`);
  log.step("a step with words", "ok");
  const lines = logOf(dir);
  assert.deepEqual(lines.map((l) => [l.step, l.reason]), [["record", "other"], ["other", undefined]]);
  // Sixteen of the key's characters, never four: a line's own time may hold "6161" by itself.
  assert.ok(!readFileSync(join(dir, ".grain", "log.jsonl"), "utf8").includes("61".repeat(8)));
  // Off when asked.
  const quiet = project();
  new DevLog(quiet, "pair", "test", false).step("paired", "ok");
  assert.ok(!existsSync(join(quiet, ".grain", "log.jsonl")));
});

test("grain pair in a paired project greets the network: its key registers as its app's server, and it says what the app's chat waits for", { timeout: 60_000 }, async () => {
  // Saltix 12-grains §10, *From the app's console*: a wallet seals a hello to a server key by the key's record, which
  // the relays hold once the key registered. A project paired by an SDK from before the app's chat never did.
  const { createDevRelay } = await import("../../../scripts/dev-relay.mjs");
  const relay = await createDevRelay();
  const chain = played();
  const secret = fromHex("63".repeat(32), 32);
  const key = AppKey.of("devnet", GENESIS, "access", secret);
  const address = encodeAddress("devnet", accountId(ed25519.getPublicKey(secret)));
  chain.app("access", [key.publicKey]);
  relay.apps.set("access", new Set([address]));
  const dir = project();
  writeFileSync(join(dir, "app.key"), `${key.reveal()}\n`, { mode: 0o600 });
  try {
    // A chain reached through no relay that serves — as every test above —: nothing is said of the app's chat.
    let again = run(dir, chain);
    assert.equal(await again.done, 0);
    assert.match(again.lines.join("\n"), /nothing to do\.\nTo pair a new key/);
    assert.ok(!relay.records.has(address));
    // Through a relay that carries an app's chat: the key registers there and serves, and — no phone having said
    // hello to it — the command says what the app's chat waits for.
    chain.reached.relays = [relay.endpoint()];
    chain.reached.round = () => [relay.endpoint()];
    again = run(dir, chain);
    assert.equal(await again.done, 0);
    assert.match(again.lines.join("\n"),
      /nothing to do\.\nIts owner's Saltix has not introduced itself to this computer yet: its owner opens access\.salt's chat in Saltix and taps «Introduce this phone» there \(«Представить телефон»: Saltix asks for it where the owner's account signs with a PIN or a signing device\)\. Until then the app sees nobody of its team here, and grain publish shows a code to scan in the chat's place\.\nTo pair a new key/);
    assert.ok(relay.records.has(address), "the key's record is at the relay: what a wallet seals a hello to it by");
    const steps = logOf(dir).filter((line) => line.step === "console").map((line) => `${line.outcome}:${line.reason}`);
    assert.deepEqual(steps, ["ok:relay_serving", "ok:owner_not_yet"]);
    assert.equal(readFileSync(join(dir, "app.key"), "utf8").trim(), key.reveal(), "app.key untouched");
  } finally {
    await relay.close();
  }
});
