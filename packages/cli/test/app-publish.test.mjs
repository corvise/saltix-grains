// The command line on the Salarium network (src/app-publish.ts): a project read for publishing, the words it says,
// and what it does where the chain cannot be asked — a relay given that cannot be one, relays that answer nothing
// the chain's client takes — and the test network's faucet, whose answers are a node's own word. What the chain's
// own code decides, and the order of a publish's steps, are tested with them (the server package's apps.test.mjs);
// the whole of it against real nodes is the protocol repository's rehearsal.
import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ed25519 } from "@noble/curves/ed25519";
import { keyOf, readAddress } from "@salarium/client";
import { AppKey, CHAIN, DocumentRefused, NotPublished, ROLES, chainModule, madePackage } from "@saltix/grain-server";
import { UsageError } from "../dist/args.js";
import {
  KEEPING_SOON_DAYS, PURCHASES_FILE, accessSaid, appNameOf, draftApp, heldPurchases, holdPurchase, lintApp, ownWordsChanged, publishedFindings, readAppProject,
  recordInManifest, refusalWords, saltOfWei, serversSaid, signingOf, stepWords, unfinishedWords, wordsFor, wordsWith,
} from "../dist/app-publish.js";
import { makeBundle } from "../dist/bundle.js";
import { chainKeyState } from "../dist/status.js";
import { connectJson } from "../dist/template.js";
import { goldenVectors } from "../../../scripts/vectors.mjs";
import { scratch } from "../../../scripts/scratch.mjs";
import { gateway, tls } from "./gateway-helpers.mjs";

const main = fileURLToPath(new URL("../dist/main.js", import.meta.url));
const grain = (args, cwd) => new Promise((resolve) => {
  execFile("node", [main, ...args], { cwd, timeout: 60_000 }, (error, stdout, stderr) => resolve({ code: error ? error.code : 0, stdout, stderr }));
});
const ICONS = goldenVectors("images-v1.json").images.filter((image) => image.kind === "grain_icon");
const ICON = Buffer.from(ICONS.find((image) => image.width === 512).hex, "hex");
/** An icon of before the standard: wallets take it with a warning, and the network keeps no such icon. */
const OLD_ICON = ICONS.find((image) => image.width === 256);

/** A page's project: grain.json as `grain init` writes one, public/ with a page, owner.key. */
function project(manifest = {}) {
  const dir = scratch("grain-chain-");
  mkdirSync(join(dir, "public", "img"), { recursive: true });
  writeFileSync(join(dir, "public", "index.html"), "<!doctype html><title>Notes</title>");
  writeFileSync(join(dir, "public", "img", "a.txt"), "a");
  writeFileSync(join(dir, "owner.key"), "61".repeat(32) + "\n", { mode: 0o600 });
  writeFileSync(join(dir, ".gitignore"), "app.key\n*.key\n.grain/\n");
  writeFileSync(join(dir, "grain.json"), JSON.stringify({
    slug: "notes2026", version: 1, name: { en: "Notes", ru: "Заметки" }, description: { en: "A place for notes." }, icon: "00".repeat(32),
    entry: { sealed: { bundle: "00".repeat(32), size: 0, sources: [], start: "index.html", connect: [] } }, permissions: 1, sponsor: null, min_host: 1,
    ...manifest,
  }, null, 2));
  return dir;
}

test("an app's name on the network is its project's slug, of a name's form", () => {
  for (const name of ["notes2026", "a", "my_app_1", "x".repeat(32)]) assert.equal(appNameOf({ slug: name }), name);
  for (const slug of ["my-app", "Notes", "1notes", "notes_", "no__tes", "", "x".repeat(33), "заметки", undefined, 7]) {
    assert.throws(() => appNameOf({ slug }), /is no name of the network: 1 to 32 of a-z, 0-9 and _, a letter first/, String(slug));
  }
});

test("wei are said as SALT, exactly", () => {
  assert.equal(saltOfWei(0n), "0");
  assert.equal(saltOfWei(10n ** 19n), "10");
  assert.equal(saltOfWei(10n ** 18n + 5n * 10n ** 17n), "1.5");
  assert.equal(saltOfWei(3_255_208_333_333n * 30n), "0.00009765624999999");
  assert.equal(saltOfWei(1n), "0.000000000000000001");
});

test("a project is read as it is published: its page sealed here, its icon the file the manifest names", () => {
  const sealed = readAppProject(join(project(), "grain.json"));
  assert.deepEqual([sealed.name, sealed.files, sealed.icon], ["notes2026", 2, undefined]);
  assert.deepEqual(sealed.words.entry, { sealed: { start: "index.html", connect: [] } });
  assert.deepEqual([sealed.words.name.ru, sealed.words.permissions, sealed.words.min_host], ["Заметки", 1, 1]);
  // The bundle is the same bytes from the same files, whatever grain.json said of it before.
  assert.deepEqual(readAppProject(join(project(), "grain.json")).bundle, sealed.bundle);
  // An icon the manifest names is the project's icon.png, whole; one it names and the project lacks is said.
  const iconed = project({ icon: "ab".repeat(32) });
  assert.throws(() => readAppProject(join(iconed, "grain.json")), /names an icon and the project has no icon\.png/);
  writeFileSync(join(iconed, "icon.png"), ICON);
  assert.deepEqual(Buffer.from(readAppProject(join(iconed, "grain.json")).icon), ICON);
  // A page at the developer's own origin and a chat keep no bundle.
  const hosted = readAppProject(join(project({ entry: { hosted: { url: "https://notes.example.org/", origins: ["https://notes.example.org"] } } }), "grain.json"));
  assert.deepEqual([hosted.bundle, hosted.words.entry], [undefined, { hosted: { url: "https://notes.example.org/", origins: ["https://notes.example.org"] } }]);
  assert.deepEqual(readAppProject(join(project({ entry: { chat: {} } }), "grain.json")).words.entry, { chat: {} });
  // What cannot be published is said before the network is asked.
  assert.throws(() => readAppProject(join(project({ entry: { sealed: { start: "main.html" } } }), "grain.json")), /main\.html, is no file of public/);
  assert.throws(() => readAppProject(join(project({ slug: "my-notes" }), "grain.json")), /is no name of the network/);
  assert.throws(() => readAppProject(join(project({ entry: {} }), "grain.json")), /entry is sealed .*, hosted .* or chat/);
});

test("lint takes the network's own word with nothing asked of it: the package by the chain's code, and where the last publish from here left the project", async () => {
  const dir = project();
  const path = join(dir, "grain.json");
  const network = `the test network ${CHAIN.genesis.slice(0, 16)}`;
  // Nothing published from here: said with what is left, never "ready".
  assert.deepEqual(await lintApp(path), { error: null, line: "notes2026.salt: no errors; not published from here yet; left: grain publish (grain doctor says what a first publish takes)" });
  // connect.json still grain init's words: what to do about it, after the publish that is left.
  writeFileSync(join(dir, "connect.json"), connectJson("notes2026", "Notes", false));
  assert.equal((await lintApp(path)).line, "notes2026.salt: no errors; not published from here yet; left: grain publish (grain doctor says what a first publish takes); " +
    "rewrite connect.json for this app (docs/agents/app.md: the Connect profile): it still holds grain init's words, which grain profile refuses");
  rmSync(join(dir, "connect.json"));
  // What grain publish keeps of the package the network took from here.
  const read = readAppProject(path);
  const pack = madePackage(await chainModule(), read.words, { bundle: read.bundle }).made.package;
  const published = (state) => {
    mkdirSync(join(dir, ".grain"), { recursive: true });
    writeFileSync(join(dir, ".grain", "published.json"), JSON.stringify({
      genesis: CHAIN.genesis, name: "notes2026", package: pack, version: 3, paid: 40, paid_until: Date.UTC(2027, 0, 11, 2), at: "2026-12-02T03:00:00.000Z", ...state,
    }));
  };
  published({});
  assert.equal((await lintApp(path)).line, `notes2026.salt: no errors; published from here as it is, v3 on ${network}, its keeping paid through 2027-01-11 ` +
    "(grain doctor asks the chain now). A change to public/ or grain.json is its next version: grain publish");
  // The page changed since, or grain.json's own words did: the next version is left, in doctor's words.
  writeFileSync(join(dir, "public", "index.html"), "<!doctype html><title>Notes 2</title>");
  const changed = `notes2026.salt: no errors; v3 was published from here on ${network}; left: public/ or grain.json changed since v3: grain publish sets v4`;
  assert.equal((await lintApp(path)).line, changed);
  writeFileSync(join(dir, "public", "index.html"), "<!doctype html><title>Notes</title>");
  assert.match((await lintApp(path)).line, /published from here as it is, v3/);
  const manifest = JSON.parse(readFileSync(path, "utf8"));
  writeFileSync(path, JSON.stringify({ ...manifest, description: { en: "Another description." } }));
  assert.equal((await lintApp(path)).line, changed);
  writeFileSync(path, JSON.stringify(manifest));
  // Another network's publish, or another app's, says nothing of this one.
  published({ genesis: "00".repeat(32) });
  assert.match((await lintApp(path)).line, /not published from here yet/);
  published({ name: "notes2027" });
  assert.match((await lintApp(path)).line, /not published from here yet/);
  // What the network would not keep is an error by the name of the chain's own rule, and what the project lacks is
  // said as publishing would say it.
  for (const [manifest, pattern] of [
    [{ entry: { chat: {} }, permissions: 1 }, /^package: the network would not keep this app: /],
    [{ name: { en: "N".repeat(33) } }, /^package: the network would not keep this app: /],
    [{ entry: { sealed: { start: "main.html" } } }, /main\.html, is no file of public/],
    [{ icon: "ab".repeat(32) }, /names an icon and the project has no icon\.png/],
  ]) {
    const refused = await lintApp(join(project(manifest), "grain.json"));
    assert.match(refused.error, pattern, JSON.stringify(manifest));
    assert.equal(refused.line, undefined);
  }
  // The command line, in projects grain init made: an error where the chain's rule refuses what the manifest's own
  // form allows, and the last line.
  const old = scratch("grain-chain-");
  assert.equal((await grain(["init", "--slug", "oldicon2026"], old)).code, 0);
  assert.equal((await grain(["lint"], old)).code, 0, "a page as grain init makes it passes");
  writeFileSync(join(old, "icon.png"), Buffer.from(OLD_ICON.hex, "hex"));
  writeFileSync(join(old, "grain.json"), JSON.stringify({ ...JSON.parse(readFileSync(join(old, "grain.json"), "utf8")), icon: OLD_ICON.hash }));
  const refused = await grain(["lint"], old);
  assert.equal(refused.code, 1, refused.stdout + refused.stderr);
  assert.match(refused.stderr, /^error: package: the network would not keep this app: /m);
  assert.equal(refused.stderr.match(/^error: /gm).length, 1, "the manifest's own form allows it: the chain's rule alone refuses");
  assert.doesNotMatch(refused.stdout, /no errors/);
  assert.match(readFileSync(join(old, ".grain", "log.jsonl"), "utf8"), /"step":"lint","outcome":"refused","reason":"package"/);
  const page = scratch("grain-chain-");
  assert.equal((await grain(["init", "--slug", "pagenotes26"], page)).code, 0);
  const made = readAppProject(join(page, "grain.json"));
  mkdirSync(join(page, ".grain"), { recursive: true });
  writeFileSync(join(page, ".grain", "published.json"), JSON.stringify({
    genesis: CHAIN.genesis, name: "pagenotes26", version: 1, paid: 40, paid_until: Date.UTC(2027, 0, 11, 2), at: "2026-12-02T03:00:00.000Z",
    package: madePackage(await chainModule(), made.words, { bundle: made.bundle }).made.package,
  }));
  const asIs = await grain(["lint"], page);
  assert.equal(asIs.code, 0, asIs.stdout + asIs.stderr);
  assert.match(asIs.stdout, /^pagenotes26\.salt: no errors; published from here as it is, v1 on the test network [0-9a-f]{16}, its keeping paid through 2027-01-11 \(grain doctor asks the chain now\); left: rewrite connect\.json for this app/m);
  writeFileSync(join(page, "public", "index.html"), readFileSync(join(page, "public", "index.html"), "utf8") + "<!-- changed -->\n");
  const linted = await grain(["lint"], page);
  assert.equal(linted.code, 0, linted.stdout + linted.stderr);
  assert.match(linted.stdout, /^pagenotes26\.salt: no errors; v1 was published from here on the test network [0-9a-f]{16}; left: public\/ or grain\.json changed since v1: grain publish sets v2; rewrite connect\.json for this app/m);
  assert.doesNotMatch(linted.stdout, /ready to|registry|registering/);
});

test("a draft is the package publishing would bring, in files, with no key of its documents", async () => {
  const dir = project({ icon: "ab".repeat(32), app_key: "11".repeat(32) });
  writeFileSync(join(dir, "icon.png"), ICON);
  const out = join(dir, "draft");
  const read = (file) => new Uint8Array(readFileSync(join(out, file)));
  const path = join(dir, "grain.json");
  const made = await draftApp(path, out);
  const app = readAppProject(path);
  const { app_key, ...words } = app.words;
  assert.equal(app_key, "11".repeat(32), "the project names the key its documents are signed by");
  const whole = madePackage(await chainModule(), words, { bundle: app.bundle, icon: app.icon });
  assert.deepEqual([read("manifest"), read("bundle.zip"), read("icon.png")], ["manifest", "bundle", "icon"].map((part) => whole.bytes.get(part)));
  assert.deepEqual(made, {
    error: null, name: "notes2026", size: read("manifest").length + read("bundle.zip").length + read("icon.png").length,
    files: { manifest: "manifest", bundle: "bundle.zip", icon: "icon.png" },
  });
  assert.equal(JSON.parse(readFileSync(path, "utf8")).app_key, app_key, "the project is left as it was");
  // The next draft leaves nothing of the one before: an icon taken off the app is no file of its draft.
  writeFileSync(path, JSON.stringify({ ...JSON.parse(readFileSync(path, "utf8")), icon: "00".repeat(32) }));
  assert.deepEqual((await draftApp(path, out)).files, { manifest: "manifest", bundle: "bundle.zip" });
  assert.equal(existsSync(join(out, "icon.png")), false);
  // What the network would not keep is no draft, and neither is an app with no page of its own.
  for (const [manifest, pattern] of [
    [{ name: { en: "N".repeat(33) } }, /^package: the network would not keep this app: /],
    [{ entry: { hosted: { url: "https://notes.saltix.io/", origins: ["https://notes.saltix.io"] } } }, /only a sealed app/],
    [{ entry: { chat: {} }, permissions: 0 }, /only a sealed app/],
  ]) {
    const other = project(manifest);
    assert.match((await draftApp(join(other, "grain.json"), join(other, "draft"))).error, pattern, JSON.stringify(manifest));
    assert.equal(existsSync(join(other, "draft")), false);
  }
});

test("grain draft checks the project as lint does, and publishes nothing", async () => {
  const page = scratch("grain-chain-");
  assert.equal((await grain(["init", "--slug", "pagedraft26"], page)).code, 0);
  rmSync(join(page, "owner.key"));
  const made = await grain(["draft"], page);
  assert.equal(made.code, 0, made.stdout + made.stderr);
  assert.match(made.stdout, /^pagedraft26\.salt: a draft of \d+ bytes in .*\.grain.draft, as grain publish would bring it; nothing was published$/m);
  assert.equal(existsSync(join(page, ".grain", "draft", "manifest")), true);
  assert.equal(existsSync(join(page, ".grain", "published.json")), false);
  const elsewhere = await grain(["draft", "--out", "shown"], page);
  assert.equal(elsewhere.code, 0, elsewhere.stdout + elsewhere.stderr);
  assert.equal(existsSync(join(page, "shown", "bundle.zip")), true);
  // What a program reads: the app's name, where its files are and what each is.
  const told = JSON.parse((await grain(["draft", "--json"], page)).stdout);
  assert.deepEqual([told.name, told.files], ["pagedraft26", { manifest: "manifest", bundle: "bundle.zip" }]);
  assert.equal(readFileSync(join(told.dir, told.files.bundle)).length + readFileSync(join(told.dir, told.files.manifest)).length, told.size);
  // What lint stops, a draft is refused by, in the same words.
  writeFileSync(join(page, "public", "server.key"), "61".repeat(32) + "\n");
  const refused = await grain(["draft"], page);
  assert.equal(refused.code, 1);
  assert.match(refused.stderr, /^error: public\/server\.key: /m);
  assert.equal(refused.stdout, "");
  assert.match(readFileSync(join(page, ".grain", "log.jsonl"), "utf8"), /"step":"draft","outcome":"refused","reason":"errors"/);
});

test("grain.json says what was published: the version the chain counts and the bundle's hash and size, as grain bundle writes them", async () => {
  const dir = project();
  const path = join(dir, "grain.json");
  const before = JSON.parse(readFileSync(path, "utf8"));
  const sealed = readAppProject(path).sealed;
  assert.deepEqual([sealed.hash, sealed.size], [makeBundle(join(dir, "public")).hash, sealed.zip.length]);
  recordInManifest(path, 4, sealed);
  const after = JSON.parse(readFileSync(path, "utf8"));
  // Nothing else of the manifest moved: its words, where it starts, what it may reach.
  assert.deepEqual(after, { ...before, version: 4, entry: { sealed: { ...before.entry.sealed, bundle: sealed.hash, size: sealed.size } } });
  // What grain bundle would write of the same files is what stands: a CI that rebuilds it finds the file unchanged.
  const text = readFileSync(path, "utf8");
  assert.equal((await grain(["bundle"], dir)).code, 0);
  assert.deepEqual(JSON.parse(readFileSync(path, "utf8")), after);
  // Written only where it differs: a file that says it already is left as its author laid it out.
  const compact = JSON.stringify(after);
  writeFileSync(path, compact);
  recordInManifest(path, 4, sealed);
  assert.equal(readFileSync(path, "utf8"), compact);
  recordInManifest(path, 5, sealed);
  assert.notEqual(readFileSync(path, "utf8"), compact);
  assert.notEqual(text, compact);
  // A signed manifest's file keeps its form; a hosted page and a chat name no bundle.
  writeFileSync(path, JSON.stringify({ manifest: before, signature: "ab" }));
  recordInManifest(path, 5, sealed);
  const signed = JSON.parse(readFileSync(path, "utf8"));
  assert.deepEqual([signed.signature, signed.manifest.version, signed.manifest.entry.sealed.bundle], ["ab", 5, sealed.hash]);
  const chat = join(project({ entry: { chat: {} } }), "grain.json");
  recordInManifest(chat, 2, undefined);
  assert.deepEqual([JSON.parse(readFileSync(chat, "utf8")).version, JSON.parse(readFileSync(chat, "utf8")).entry], [2, { chat: {} }]);
});

test("doctor calls an app published only where it is paid for and every keeper holds it, and says while there is time that its keeping runs out", () => {
  const app = (left, keepers) => publishedFindings({ name: "notes2026", version: 3, left, until: "2027-01-11", keepers });
  const all = { keepers: 8, of: 8 };
  // Paid well ahead and held by all: published, nothing to do.
  assert.deepEqual(app(30, all), [{ ok: true, what: "publish", detail: "published: notes2026.salt v3, 8 of 8 keepers hold it, kept through 2027-01-11" }]);
  assert.deepEqual(app(KEEPING_SOON_DAYS + 1, all).map((f) => f.ok), [true]);
  // Within a week of its last paid day: published still, and something to do — paying for it, which anyone may.
  assert.equal(KEEPING_SOON_DAYS, 7);
  for (const left of [7, 2, 1]) {
    const [held, keeping] = app(left, all);
    assert.equal(held.ok, true);
    assert.deepEqual([keeping.ok, keeping.waiting, keeping.what, keeping.next], [false, undefined, "keeping", "grain fund (30 days more; anyone may pay)"]);
    assert.equal(keeping.detail, `notes2026.salt's keeping is paid through 2027-01-11: ${left} day${left === 1 ? "" : "s"} more`);
  }
  // Past it: never "published" — the nodes keep it a week longer, and paying is what is left.
  for (const left of [0, -3]) {
    const found = app(left, all);
    assert.deepEqual(found.map((f) => [f.ok, f.what, f.next]), [[false, "keeping", "grain fund (30 days more; anyone may pay)"]]);
    assert.match(found[0].detail, /its paid days ended on 2027-01-11 — the nodes keep it a week longer, and then let it go/);
  }
  // Bytes not at every keeper yet is a wait; a relay that does not say, something to do; none of the two is "published".
  const [some] = app(30, { keepers: 3, of: 8 });
  assert.deepEqual([some.ok, some.waiting, some.next], [false, true, "grain publish (it brings the bytes anew and waits for the keepers)"]);
  assert.match(some.detail, /3 of its 8 keepers hold its bytes so far/);
  const [unknown] = app(30, null);
  assert.deepEqual([unknown.ok, unknown.waiting], [false, false]);
  assert.deepEqual(app(30, { keepers: 0, of: 0 })[0].ok, false, "a network that places it nowhere holds it nowhere");
  // Both at once: the wait is said, and what is to do is the keeping.
  assert.deepEqual(app(3, { keepers: 3, of: 8 }).map((f) => [f.what, f.ok, f.waiting ?? false]), [["publish", false, true], ["keeping", false, false]]);
});

test("misuse and what a project lacks are said before any relay is asked", async () => {
  const dir = project();
  for (const [args, code, pattern] of [
    [["publish", "--days", "0"], 2, /--days N: the days of keeping to leave paid, 1 or more/],
    [["publish", "--timeout", "soon"], 2, /--timeout S/],
    [["publish", "--wallet"], 2, /takes no --wallet/],
    [["show", "--slug", "My-App"], 2, /"My-App" is no name of the network/],
    // A name is read as it is shown, too — `@name`, its address —: such a command goes on to the relay it was given.
    [["show", "--slug", "My-Shop.salt", "--relay", "wss://10.0.0.1:30335/"], 78, /relay 1 given/],
    [["show", "--slug", "@my_shop", "--relay", "wss://10.0.0.1:30335/"], 78, /relay 1 given/],
    [["show", "--slug", "my-shop.com", "--relay", "wss://10.0.0.1:30335/"], 2, /"my-shop.com" is no name of the network/],
    [["fund", "--days", "0"], 2, /--days N: the days of keeping to pay for, 1 or more/],
    [["fund", "--days", "a year"], 2, /--days N/],
    [["fund", "--days"], 2, /--days N/],
    [["fund", "--slug"], 2, /--slug S: a name of the network/],
    [["show", "--slug"], 2, /--slug S: a name of the network/],
    [["fund", "--slug", "My-App"], 2, /"My-App" is no name of the network/],
    [["fund", "--no-buy"], 2, /takes no --no-buy/],
    [["fund", "--relay", "wss://10.0.0.1:30335/"], 78, /relay 1 given/],
    // An app's documents are the chain's too: what is said of its server keys and of who may use it.
    [["configure"], 2, /--server KEY \(up to 4\), or --revoke-all to name none: nothing would speak for the app but its package/],
    [["configure", "--server", "server.key", "--revoke-all"], 2, /--server or --revoke-all, not both/],
    [["configure", "--revoke-all", "--slug", "My-App"], 2, /"My-App" is no name of the network/],
    [["configure", "--revoke-all", "--relay", "wss://10.0.0.1:30335/"], 78, /relay 1 given/],
    [["access"], 2, /--public or --private/],
    [["access", "--public", "--private"], 2, /--public or --private/],
    [["access", "--private", "--slug"], 2, /--slug S: a name of the network/],
    [["publish", "--relay", "wss://10.0.0.1:30335/"], 78, /relay 1 given: not wss:\/\/host:port\/#<the SHA-256 of its certificate, 64 hex>/],
    [["faucet", "--relay", "SALARIUM-RELAY:x"], 78, /relay 1 given/],
  ]) {
    const r = await grain(args, dir);
    assert.equal(r.code, code, `${args.join(" ")}: ${r.stdout}${r.stderr}`);
    assert.match(r.stderr, pattern, args.join(" "));
  }
  assert.match(readFileSync(join(dir, ".grain", "log.jsonl"), "utf8"), /"reason":"relay_given_form"/);
  // A text that begins as a relay's ticket does and is none: the reason is its reader's, the chain's client's.
  assert.match(readFileSync(join(dir, ".grain", "log.jsonl"), "utf8"), /"reason":"relay_given_encoding"/);
  // A key file named that is not there: said, and nothing was asked of the network. (With none named, who sets
  // the name's record is read off the chain: the rehearsal against real members lives that.)
  const keyless = project();
  writeFileSync(join(keyless, "owner.key"), "");
  const none = await grain(["publish", "--key", "missing.key"], keyless);
  assert.equal(none.code, 1);
  assert.match(none.stderr, /missing\.key: no key file\. --key names the key file of the account that owns the app, or will own it/);
  assert.ok(!existsSync(join(keyless, ".grain", "published.json")));
  // Paying for an app's keeping is signed by the account that pays: no key file, nobody asked.
  const unpaid = await grain(["fund", "--slug", "notes2026", "--key", "missing.key"], keyless);
  assert.equal(unpaid.code, 1);
  assert.match(unpaid.stderr, /missing\.key: no key file\. An app's keeping is paid for by the account whose key file signs/);
  // An app's documents are signed by the key its package names: no key file, nobody asked.
  for (const args of [["configure", "--revoke-all"], ["access", "--private"]]) {
    const unsigned = await grain([...args, "--key", "missing.key"], keyless);
    assert.equal(unsigned.code, 1, args.join(" "));
    assert.match(unsigned.stderr, /missing\.key: no key file\. An app's documents are signed by the key its package names/);
  }
});

test("relays that answer nothing the chain's client takes: said in words with no address, and nothing is sent", tls, async (t) => {
  // A relay of something else: it answers every question of the chain with an error.
  const g = await gateway({ answer: () => ({ error: { code: -32601, message: "not served here" } }) });
  t.after(() => g.close());
  const dir = project();
  for (const args of [["publish", "--key", "owner.key", "--relay", g.relay], ["show", "--relay", g.relay], ["doctor", "--relay", g.relay]]) {
    const r = await grain(args, dir);
    const said = `${r.stdout}${r.stderr}`;
    assert.equal(r.code, args[0] === "doctor" ? 75 : 1, `${args.join(" ")}: ${said}`);
    assert.ok(!said.includes("127.0.0.1"), `${args[0]} names no relay's address: ${said}`);
    assert.match(said, /relay|network/);
  }
  // Nothing but reads of the chain was asked: no transaction was submitted, no blob put.
  assert.ok(g.asked.length > 0);
  assert.ok(g.asked.every((a) => a.path === "POST /rpc" && !/submit|faucet/.test(a.method)), JSON.stringify(g.asked.map((a) => a.method)));
  assert.ok(!readFileSync(join(dir, ".grain", "log.jsonl"), "utf8").includes("127.0.0.1"), "no relay's address in the log");
  // A relay that shows another certificate than its pin is sent nothing at all.
  g.asked.length = 0;
  const wrong = await grain(["show", "--relay", `${g.url}#${"ab".repeat(32)}`], dir);
  assert.equal(wrong.code, 1);
  assert.match(wrong.stderr, /no relay of the network answered/);
  assert.deepEqual(g.asked, []);
});

test("grain faucet asks the node that keeps the purse, and says a grant or a refusal in words", tls, async (t) => {
  // Two relays: the first's node keeps no purse, the second's does.
  const status = { network: "testnet", height: 7 };
  const plain = await gateway({ answer: (method) => (method === "node_status" ? { result: status } : { error: { code: -32601, message: "no" } }) });
  let answer = { granted: { envelope: "0x53", amount: (100n * 10n ** 18n).toString() } };
  const purse = await gateway({
    answer: (method) => method === "node_status" ? { result: { ...status, faucet: { address: "tsalt1qpurse", amount: "1", every_ms: 3_600_000 } } }
      : method === "faucet_request" ? { result: answer } : { error: { code: -32601, message: "no" } },
  });
  t.after(() => { plain.close(); purse.close(); });
  const dir = project();
  const relays = ["--relay", plain.relay, "--relay", purse.relay];
  const granted = await grain(["faucet", ...relays], dir);
  assert.equal(granted.code, 0, granted.stderr);
  assert.match(granted.stdout, /^100 SALT granted to tsalt1q[a-z0-9]+: in the account within a few seconds \(grain faucet --wait waits for it\)$/m);
  // The purse's node alone was asked for the grant, for the key file's account.
  assert.deepEqual(plain.asked.map((a) => a.method), ["node_status"]);
  assert.deepEqual(purse.asked.map((a) => a.method), ["node_status", "faucet_request"]);
  const address = purse.asked[1].params.address;
  assert.match(address, /^tsalt1q/);
  assert.ok(granted.stdout.includes(address));
  // An address named is the one asked for.
  await grain(["faucet", "--address", "tsalt1qsomeoneelse", ...relays], dir);
  assert.equal(purse.asked.at(-1).params.address, "tsalt1qsomeoneelse");
  // A refusal in words, with when to ask again where waiting helps.
  for (const [refused, words] of [
    [{ reason: "too_soon", retry_ms: 1_500_000 }, /granted this address, or this computer's network, within the hour: ask again in 25 minutes/],
    [{ reason: "too_soon", retry_ms: 900 }, /ask again in 1 seconds/],
    [{ reason: "empty" }, /the faucet's purse is empty: its keeper fills it again/],
    [{ reason: "self" }, /the faucet refused \(self\)/],
  ]) {
    answer = { refused };
    const r = await grain(["faucet", ...relays], dir);
    assert.equal(r.code, 1, JSON.stringify(refused));
    assert.match(r.stdout, words);
  }
  // No relay's node keeps a purse: said, exit 1.
  const none = await grain(["faucet", "--relay", plain.relay], dir);
  assert.equal(none.code, 1);
  assert.match(none.stdout, /no relay of the test network [0-9a-f]{16} that answered keeps a faucet now/);
  // Nothing of it names a relay's address, in what is said or logged.
  assert.ok(!`${granted.stdout}${none.stdout}${readFileSync(join(dir, ".grain", "log.jsonl"), "utf8")}`.includes("127.0.0.1"));
});

test("a slug is one thing to every part of the SDK: the page's own rule is the server's", async () => {
  const { slugOk } = await import("@saltix/grain-server");
  const { slugLink } = await import("@saltix/grain");
  const linked = (slug) => {
    try {
      return slugLink(slug) === `salt:grain/${slug}`;
    } catch {
      return false;
    }
  };
  const samples = ["a", "go", "chess", "my_app", "chess-bot", "9lives", "9x", "a-", "-a", "_a", "a_", "a__b", "Chess", "", "x".repeat(32), "x".repeat(33),
    "x".repeat(31) + "_", "ab-", "a-b", "1", "12", "123", "a1", "заметки", "a b", "a.b"];
  for (const slug of samples) assert.equal(linked(slug), slugOk(slug), JSON.stringify(slug));
  // And an app's address: the page's own and the server's take the same names and the same starts, and write the same.
  const server = await import("@saltix/grain-server");
  const page = await import("@saltix/grain");
  const written = (of, ...words) => {
    try {
      return `${of.appAddress(...words)} ${of.appLink(...words)}`;
    } catch {
      return null;
    }
  };
  for (const slug of samples) {
    for (const start of [undefined, "room-7", "a b", "", "x".repeat(64), "x".repeat(65)]) {
      assert.equal(written(page, slug, start), written(server, slug, start), JSON.stringify([slug, start]));
    }
    assert.equal(written(page, slug) !== null, server.handleProblem({ name: slug }) === null, JSON.stringify(slug));
  }
  assert.ok(samples.filter(slugOk).length >= 8 && samples.filter((slug) => !slugOk(slug)).length >= 8);
  for (const not of [undefined, null, 7, {}]) assert.equal(slugOk(not), false);
});

test("a project names the key that signs its app's documents, and its package is made with it wherever it is built", async () => {
  const dir = project();
  const plain = readAppProject(join(dir, "grain.json"));
  assert.equal(plain.words.app_key, undefined, "a project that names none: the key file that publishes it signs them");
  const manifest = JSON.parse(readFileSync(join(dir, "grain.json"), "utf8"));
  writeFileSync(join(dir, "grain.json"), JSON.stringify({ ...manifest, app_key: "ab".repeat(32) }));
  const named = readAppProject(join(dir, "grain.json"));
  assert.equal(named.words.app_key, "ab".repeat(32));
  // The key is part of what the network keeps: another key is another package, the same key the same one.
  const module = await chainModule();
  const pack = (words) => madePackage(module, words, { bundle: named.bundle }).made.package;
  assert.notEqual(pack(named.words), pack(plain.words));
  assert.equal(pack(named.words), pack({ ...plain.words, app_key: "ab".repeat(32) }));
  // What grain publish publishes: the key the project names, and for a project that names none the publishing key
  // file's own — its public half, bare —, which grain publish then writes into grain.json.
  assert.equal(wordsWith(named.words, `0x${"cd".repeat(32)}`).app_key, "ab".repeat(32), "the key the project names stays");
  assert.equal(wordsWith(plain.words, `0x${"cd".repeat(32)}`).app_key, "cd".repeat(32));
  assert.equal(wordsWith(plain.words, "cd".repeat(32)).app_key, "cd".repeat(32));
  assert.equal(plain.words.app_key, undefined, "the project's own words are as they were read");
  // Lint makes the package the project's own files give: the one grain publish made, with no key file read.
  assert.equal((await lintApp(join(dir, "grain.json"))).error, null);
  for (const bad of ["AB".repeat(32), "ab".repeat(31), `0x${"ab".repeat(32)}`, 7, null]) {
    writeFileSync(join(dir, "grain.json"), JSON.stringify({ ...manifest, app_key: bad }));
    assert.throws(() => readAppProject(join(dir, "grain.json")), /app_key is the key that signs the app's documents/, String(bad));
  }
});

test("an app's server keys are said by their own words, whole: a key file's word signed here, a server's word as it gave it", async () => {
  const dir = project();
  const appKey = "ab".repeat(32);
  // The chain's client says what a server key signs; here, the bytes it is asked to sign for this name and app key.
  const message = (name, key) => Buffer.from(`serves ${name} under ${key}`);
  const reached = { light: { serverWord: (name, key) => `0x${message(name, key).toString("hex")}` } };
  const standing = (servers) => ({ appKey, said: { servers, access: { owner: "0x00", public: true, members: [] }, silent: [] } });
  const secret = new Uint8Array(32).fill(0x63);
  const serverKey = Buffer.from(ed25519.getPublicKey(secret)).toString("hex");
  writeFileSync(join(dir, "server.key"), Buffer.from(secret).toString("hex"), { mode: 0o600 });
  const said = serversSaid(reached, "notes2026", standing(null), [join(dir, "server.key")], "games");
  const [named] = said.said.servers.keys;
  assert.equal(named.key, `0x${serverKey}`);
  assert.ok(ed25519.verify(Buffer.from(named.proof.slice(2), "hex"), message("notes2026", `0x${appKey}`), Buffer.from(serverKey, "hex")), "the key's own word, for this name and this app key");
  assert.deepEqual([said.said.servers.category, said.same], [4, false]);
  assert.match(said.line, new RegExp(`^notes2026\\.salt's server keys: ${serverKey.slice(0, 16)}…; category games$`));
  // A server elsewhere gave its word: named as it was given, with nothing of its key here.
  const word = `${"CD".repeat(32)}:${"EF".repeat(64)}`;
  const given = serversSaid(reached, "notes2026", standing(null), [word], undefined);
  assert.deepEqual(given.said, { servers: { keys: [{ key: `0x${"cd".repeat(32)}`, proof: `0x${"ef".repeat(64)}` }], category: 0 } });
  // What is named replaces what stood; with no category said, the one that stands stays.
  const stood = { keys: [`0x${"CD".repeat(32)}`, `0x${serverKey}`], category: 3 };
  const both = serversSaid(reached, "notes2026", standing(stood), [join(dir, "server.key"), word], undefined);
  assert.deepEqual([both.said.servers.category, both.same], [3, true], "the same keys in any order and the same category: nothing to change");
  assert.equal(serversSaid(reached, "notes2026", standing(stood), [word], undefined).same, false);
  assert.equal(serversSaid(reached, "notes2026", standing(stood), [join(dir, "server.key"), word], "tools").same, false);
  // No key at all is a word too: said once, and not again.
  const none = serversSaid(reached, "notes2026", standing(stood), [], undefined);
  assert.deepEqual([none.said.servers.keys, none.same], [[], false]);
  assert.match(none.line, /server keys: none — nothing speaks for it but its package; category social/);
  assert.equal(serversSaid(reached, "notes2026", standing({ keys: [], category: 3 }), [], undefined).same, true);
  assert.equal(serversSaid(reached, "notes2026", standing(null), [], undefined).same, false, "an app that said nothing has not said none");
  // Refused before anything is signed: a category the network has none of, a key that is neither a file nor a word,
  // and a package that names no key for its documents.
  assert.throws(() => serversSaid(reached, "notes2026", standing(null), [], "cooking"), (e) => e instanceof UsageError && /--category cooking: 0 to 9, or other, tools/.test(e.message));
  assert.throws(() => serversSaid(reached, "notes2026", standing(null), ["cd".repeat(32)], undefined), (e) => e instanceof UsageError && /a server's key file on this computer.*<its key>:<its proof>/.test(e.message));
  assert.throws(() => serversSaid(reached, "notes2026", { appKey: null, said: null }, [], undefined), (e) => e instanceof DocumentRefused && e.why === "no_key");
});

test("who may use an app is said whole, its members by addresses the chain's own code reads", async () => {
  const module = await chainModule();
  const account = (byte) => keyOf(module, `0x${byte.repeat(32)}`, CHAIN.prefix);
  const [ann, ben] = [account("61"), account("62")];
  const standing = (access, document = { kind: 2, lapsed: false }, silent = []) =>
    ({ documents: document === null ? [] : [document], said: { servers: null, access: { owner: "0x00", ...access }, silent } });
  const open = standing({ public: true, members: [] }, null);
  const said = accessSaid(module, "notes2026", open, false, [`${ann.address}:developer`, `${ben.hex}:user+viewer`]);
  assert.deepEqual(said.said, { access: { public: false, members: [{ account: ann.address, roles: ROLES.developer }, { account: ben.address, roles: ROLES.user | ROLES.viewer }] } });
  assert.equal(said.same, false);
  assert.equal(said.line, `notes2026.salt is its owner's and its members' alone; members: ${ann.address} (developer), ${ben.address} (user+viewer)`);
  // What stands, in any order and either written form: nothing to change.
  const stood = { public: false, members: [{ account: ben.hex.toUpperCase().replace("0X", "0x"), roles: 5 }, { account: ann.hex, roles: 2 }] };
  assert.equal(accessSaid(module, "notes2026", standing(stood), false, [`${ann.address}:2`, `${ben.address}:5`]).same, true);
  assert.equal(accessSaid(module, "notes2026", standing(stood), true, [`${ann.address}:2`, `${ben.address}:5`]).same, false);
  assert.equal(accessSaid(module, "notes2026", standing(stood), false, [`${ann.address}:3`, `${ben.address}:5`]).same, false);
  assert.equal(accessSaid(module, "notes2026", standing(stood), false, [`${ann.address}:2`]).same, false);
  // An app that said nothing of its access is open to all — and has not said so: saying it is a word of its own.
  // A document that says nothing now — its time past, its body unread — is no word that stands either.
  assert.equal(accessSaid(module, "notes2026", open, true, []).same, false);
  assert.equal(accessSaid(module, "notes2026", standing({ public: true, members: [] }), true, []).same, true);
  assert.equal(accessSaid(module, "notes2026", standing({ public: true, members: [] }, { kind: 2, lapsed: true }), true, []).same, false);
  assert.equal(accessSaid(module, "notes2026", standing({ public: true, members: [] }, { kind: 2, lapsed: false }, [2]), true, []).same, false);
  assert.equal(accessSaid(module, "notes2026", open, true, []).line, "notes2026.salt is open to anyone; no members");
  // Refused before anything is signed: a member with no roles, roles the network has none of, an address of no
  // account or of another network.
  const other = keyOf(module, `0x${"61".repeat(32)}`, CHAIN.prefix === "dsalt" ? "tsalt" : "dsalt").address;
  for (const [member, pattern] of [
    [ann.address, /<address>:<roles>/], [`${ann.address}:admin`, /<address>:<roles>/], [`${ann.address}:0`, /<address>:<roles>/],
    ["nobody:user", /no address of the test network/], [`${other}:user`, /no address of the test network/],
  ]) {
    assert.throws(() => accessSaid(module, "notes2026", open, false, [member]), (e) => e instanceof UsageError && pattern.test(e.message), member);
  }
});

test("a purchase begun is kept whole until it ends, each name's and each network's its own, its owner's alone to read, and a file that cannot be read is never taken for none", () => {
  const dir = scratch("grain-purchases-");
  const path = join(dir, PURCHASES_FILE);
  const of = (name, byte) => ({ name, buyer: "tsalt1qme", issuer: `0x${"ee".repeat(20)}`, secret: `0x${byte.repeat(32)}` });
  const [notes, other] = [of("notes2026", "07"), of("other2026", "08")];
  assert.deepEqual(heldPurchases(dir), []);
  holdPurchase(dir, "notes2026", notes);
  assert.deepEqual(heldPurchases(dir), [notes]);
  if (process.platform !== "win32") assert.equal(statSync(path).mode & 0o777, 0o600);
  // The project's slug changed meanwhile: the first name's price is with the network still, and its purchase stays.
  holdPurchase(dir, "other2026", other);
  holdPurchase(dir, "notes2026", null);
  assert.deepEqual(heldPurchases(dir), [other]);
  // So does another network's, of the very name, which says nothing here.
  const elsewhere = { genesis: "00", ...notes };
  writeFileSync(path, JSON.stringify([elsewhere]));
  assert.deepEqual(heldPurchases(dir), []);
  holdPurchase(dir, "notes2026", notes);
  holdPurchase(dir, "notes2026", null);
  assert.deepEqual(JSON.parse(readFileSync(path, "utf8")), [elsewhere]);
  // What cannot be read may be paid for: it is said, and nothing is bought over it.
  for (const bytes of ["{", "null", "{}", "[null]", JSON.stringify([{ genesis: CHAIN.genesis, ...notes, secret: "0x07" }]), JSON.stringify([{ ...notes }])]) {
    writeFileSync(path, bytes);
    assert.throws(() => heldPurchases(dir), undefined, bytes);
    assert.throws(() => holdPurchase(dir, "other2026", other), undefined, bytes);
    assert.equal(readFileSync(path, "utf8"), bytes);
  }
  writeFileSync(path, JSON.stringify([{ genesis: CHAIN.genesis, ...notes }]));
  holdPurchase(dir, "notes2026", null);
  assert.equal(existsSync(path), false);
  holdPurchase(dir, "notes2026", null);
  // A project that cannot be written to pays for no name.
  writeFileSync(join(dir, "a file"), "");
  assert.throws(() => holdPurchase(join(dir, "a file"), "notes2026", notes));
  assert.match(unfinishedWords("other2026"), /"other2026" was begun from here and has not ended.*thirty days/);
});

test("a name's purchase is said at each step and each end, its price as SALT and never its secret", () => {
  const step = (more) => stepWords({ step: "name", ...more }, "notes2026", 0);
  assert.equal(step({ state: "paid", price: "10000000000000000000", waits: 90 }),
    "name     10 SALT paid: @notes2026 comes in 90 seconds — until then nobody sees which name is bought, so nobody can be first");
  assert.match(step({ state: "paid", waits: 12 }), /^name     paid for: @notes2026 comes in 12 seconds/);
  assert.equal(step({ state: "bought" }), "name     @notes2026 bought");
  assert.equal(step({ state: "bought", price: "10000000000000000000" }), "name     @notes2026 bought for 10 SALT");
  const refused = (why, detail) => refusalWords(new NotPublished(why, detail), "notes2026", "tsalt1qme", "");
  assert.match(refused("name_taken", { returned: "true" }), /was bought by another account a moment before, and its price is back with tsalt1qme/);
  assert.match(refused("name_waits", {}), /is paid for.*pays nothing twice/);
  assert.match(refused("name_paid", { buyer: "tsalt1qother" }), /paid for by tsalt1qother/);
});

test("who sets a name's record is read off the chain: a key file named or the name's own, nobody, or its owner's Saltix through this computer's paired key", async () => {
  const module = await chainModule();
  const genesis = CHAIN.genesis;
  const serverSecret = new Uint8Array(32).fill(0x63);
  const appKey = "5b".repeat(32);
  const other = `0x${"cc".repeat(20)}`;
  /** A chain reached, played: the name's record as `held` says it, and its app as the client's task opens one. */
  const reachedOf = (held, servers = []) => ({
    module,
    light: {
      status: { chain: { prefix: CHAIN.prefix, genesis: `0x${genesis}` } },
      namesFree: (names) => ({ height: null, names: names.map((name) => ({ name, free: null, why: "no_marks" })) }),
    },
    run: (task) => task({
      records: async (keys) => ({
        height: 9, header: { height: 9, version: 5, slot: 77, base_fee: "1000" },
        records: keys.map((key) => (typeof key !== "string" && "name_held" in key ? { record: held, bytes: null } : { record: null, why: "no_app", bytes: null })),
      }),
      app: async () => (held === null
        ? { record: null, app: null, manifest: null, blobs: [], documents: [], said: null }
        : {
          record: { owner: held.owner }, app: held.kept, blobs: [], documents: [],
          manifest: held.kept === null ? null : { bytes: "0x01", app_key: `0x${appKey}`, icon: null, entry: "chat" },
          said: held.kept === null ? null : { servers: { keys: servers, category: 0 }, access: { owner: held.owner, public: true, members: [] }, silent: [] },
        }),
    }),
  });
  const kept = { package: `0x${"cd".repeat(32)}`, size: "1", paid: 500, class: 0 };
  const dir = project();
  const read = () => readAppProject(join(dir, "grain.json"));
  const mine = keyOf(module, `0x${"61".repeat(32)}`, CHAIN.prefix);
  const signing = async (held, keyNamed, servers) => (await signingOf(read(), reachedOf(held, servers), join(dir, "owner.key"), keyNamed, " --relay x")).signing;

  // A key file here: nobody's name is nobody's to set unless --key names the file; a name its account holds is its own.
  let who = await signing(null, false);
  assert.deepEqual([who.by, who.account.address], ["nobody", mine.address]);
  who = await signing(null, true);
  assert.deepEqual([who.by, who.owns, who.account.hex], ["key_file", false, mine.hex]);
  who = await signing({ owner: mine.hex.toUpperCase().replace("0X", "0x"), version: 2, kept }, false);
  assert.deepEqual([who.by, who.owns], ["key_file", true]);
  // The package such a signer publishes names its own key for the app's documents, unless grain.json names another.
  assert.equal(wordsFor(read().words, who).app_key, mine.public.slice(2));
  // --key names a file whose account does not hold the name: the file's still — what is said of it is publish's own.
  who = await signing({ owner: other, version: 2, kept }, true);
  assert.deepEqual([who.by, who.owns], ["key_file", false]);

  // Another account's name with no --key: its owner's, in their Saltix. With no key of the app here, said with the
  // command that pairs this computer — the relays asked the same way.
  who = await signing({ owner: other, version: 4, kept }, false);
  assert.equal(who.by, "owner");
  assert.equal(who.owner, readAddress(module, other, CHAIN.prefix).address);
  assert.ok(!(who.server instanceof AppKey));
  assert.match(who.server.why, /this computer holds no key of the app/);
  assert.equal(who.server.next, "grain pair --app notes2026 --relay x");
  assert.deepEqual([who.named.appKey, who.named.package], [appKey, "cd".repeat(32)]);
  // The package proposed carries the app's key on: the one its documents are signed by now.
  assert.equal(wordsFor(read().words, who).app_key, appKey);
  // `grain status` says it by the same rule. A page alone runs no server, but where its owner's Saltix sets its
  // versions this computer proposes them by a paired key: unpaired, with the command that pairs — never "nothing to
  // pair", after which an agent builds a page it cannot publish. Where a key file of this computer's own sets them,
  // or nobody yet, there is nothing to pair.
  const status = (held) => chainKeyState(dir, async () => reachedOf(held), " --relay x");
  let state = await status({ owner: other, version: 4, kept });
  assert.deepEqual([state.status, state.slug, state.owner], ["unpaired", "notes2026", who.owner]);
  // In the words `grain publish` and `grain doctor` say it by, with the command that pairs.
  assert.equal(state.detail, `@notes2026 is ${who.owner}'s, and ${who.server.why}`);
  assert.equal(state.next, who.server.next);
  state = await status({ owner: other, version: 4, kept: null });
  assert.equal(state.status, "unpaired");
  assert.match(state.detail, /carries no app yet: its owner makes it in Saltix first \(Apps → Create → Mini-app\), and this computer is paired then$/);
  assert.equal(state.next, "grain pair --app notes2026 --relay x, once the app is made");
  for (const held of [null, { owner: mine.hex, version: 2, kept }]) {
    state = await status(held);
    assert.deepEqual([state.status, state.next], ["not_needed", "grain doctor --relay x"], JSON.stringify(held));
  }
  // The key this computer was paired with: of this app, on this network.
  const paired = AppKey.of(CHAIN.network, genesis, "notes2026", serverSecret);
  writeFileSync(join(dir, "app.key"), paired.reveal() + "\n", { mode: 0o600 });
  who = await signing({ owner: other, version: 4, kept }, false, [`0x${paired.publicKey}`]);
  assert.ok(who.server instanceof AppKey);
  assert.deepEqual([who.server.publicKey, who.named.record.servers], [paired.publicKey, [paired.publicKey]]);
  // No key file at all changes nothing of it: an app made in Saltix needs none here.
  rmSync(join(dir, "owner.key"));
  who = await signing({ owner: other, version: 4, kept }, false, [`0x${paired.publicKey}`]);
  assert.deepEqual([who.by, who.server instanceof AppKey], ["owner", true]);
  assert.deepEqual([(await signing(null, false)).by, (await signing(null, false)).account], ["nobody", null]);
  // Another app's key, another network's, and a file that is no key: each said, with the command that pairs anew.
  for (const [text, why] of [
    [AppKey.of(CHAIN.network, genesis, "chess2026", serverSecret).reveal(), /app\.key is the server key of chess2026\.salt, and this project is notes2026\.salt/],
    [AppKey.of(CHAIN.network, "ab".repeat(32), "notes2026", serverSecret).reveal(), /app\.key is for .* abababababababab, and this release of the SDK is of/],
    ["not a key", /app\.key is not a server key/],
  ]) {
    writeFileSync(join(dir, "app.key"), text + "\n", { mode: 0o600 });
    who = await signing({ owner: other, version: 4, kept }, false);
    assert.match(who.server.why, why);
    assert.equal(who.server.next, "grain pair --app notes2026 --relay x --new");
    assert.ok(!who.server.why.includes(Buffer.from(serverSecret).toString("hex")), "a key's secret is in no word");
  }
});

test("doctor says what the next version would change of what an app says of itself, and calls a name left as the template's a thing to fix", () => {
  const icon = `0x${"ab".repeat(32)}`;
  /** The package a project makes, by its blobs: with the icon `hash` names, or none. */
  const made = (hash) => ({ blobs: [{ kind: "manifest", hash: `0x${"01".repeat(32)}`, size: 200 }, ...(hash === null ? [] : [{ kind: "icon", hash, size: 900 }])] });
  /** What its owner said of the app in Saltix. */
  const own = { name: { en: "Tide tables", ru: "Таблицы приливов" }, description: { en: "High and low water." }, icon: "ab".repeat(32) };
  const says = (name, description = own.description) => ({ name: "tides", words: { name, description, entry: { chat: {} } } });

  // A name that carries no app has no words to hold a version to; the same words, in any order, change nothing.
  assert.equal(ownWordsChanged(says({ en: "tides" }), made(null), null), null);
  assert.equal(ownWordsChanged(says({ ru: "Таблицы приливов", en: "Tide tables" }), made(icon), own), null);
  assert.equal(ownWordsChanged(says(own.name), made(icon.toUpperCase().replace("0X", "0x")), own), null, "a hash is the same in either case");

  // The slug for a name is what grain init wrote: the version would rename the owner's app, and that is to fix first.
  const template = ownWordsChanged(says({ en: "tides" }, {}), made(null), own);
  assert.deepEqual(template, {
    ok: false, what: "words",
    detail: 'grain.json still names the app by its slug, and its owner named it "Tide tables" in Saltix: the next version would rename it (and change its description and icon)',
    next: 'set "name" in grain.json to the app\'s own, {"en":"Tide tables","ru":"Таблицы приливов"}, or to the name you mean; then grain doctor',
  });
  assert.equal(ownWordsChanged(says({ en: "tides" }), made(icon), own).detail,
    'grain.json still names the app by its slug, and its owner named it "Tide tables" in Saltix: the next version would rename it');

  // Words a developer means are said as what the version does, each by its kind: the owner is told the same.
  assert.deepEqual(ownWordsChanged(says({ en: "Harbour clock" }), made(icon), own), {
    ok: true, what: "words",
    detail: 'the next version changes what the app says of itself — its name ("Tide tables" becomes "Harbour clock") —, and its owner is told so before confirming it',
  });
  assert.match(ownWordsChanged(says(own.name, { en: "Another." }), made(icon), own).detail, /— its description —/);
  assert.match(ownWordsChanged(says(own.name), made(`0x${"cd".repeat(32)}`), own).detail, /— its icon —/);
  assert.match(ownWordsChanged(says(own.name), made(null), own).detail, /— its icon \(this project has none: the app would lose its own\) —/);
  assert.match(ownWordsChanged(says(own.name), made(icon), { ...own, icon: null }).detail, /— its icon —/, "an icon where the app had none");
  assert.match(ownWordsChanged(says({ en: "Harbour clock" }, {}), made(null), own).detail,
    /— its name \("Tide tables" becomes "Harbour clock"\), its description, its icon \(this project has none: the app would lose its own\) —/);
  // An app whose owner named it by its slug is not renamed by a project that says the same.
  assert.equal(ownWordsChanged(says({ en: "tides" }, {}), made(null), { name: { en: "tides" }, description: {}, icon: null }), null);
});
