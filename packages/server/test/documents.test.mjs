// An app's documents as a tool makes and brings them (src/documents.ts; Saltix 54-apps §6, §6.1), over a chain the
// test plays: what the chain's client says of an app — its package, the key its manifest names, the documents that
// stand — and what a relay answers a document brought to it. The client's own rules — a document's form, a count's
// order, a body's reading — are its own tests, and lived against real members by Saltix's rehearsal; here: what is
// asked and in which order, that nothing is signed by a key the app does not name or that says nothing, and each
// answer of a relay by what it means.
import test from "node:test";
import assert from "node:assert/strict";
import { ed25519 } from "@noble/curves/ed25519";
import { Refused } from "@salarium/client";
import {
  ACCESS, DOCUMENT_KINDS, DocumentRefused, SERVER_KEYS, appChain, bringDocument, carriedIcon, namedApp, nextCount, putDocument, serverWord, standingOf, toHex,
} from "../dist/index.js";

const APP = new Uint8Array(32).fill(0x41);
const APP_KEY = toHex(ed25519.getPublicKey(APP));
const SERVER = new Uint8Array(32).fill(0x63);
const PACKAGE = "cd".repeat(32);

/**
 * A chain reached, played. `app` is what the client's task comes to; the client's own rules are stand-ins that say
 * what they were asked: a document's message is its form's JSON, a signed document `0x` and the hex of that JSON with
 * its signature after it, a server key's word the name and the app key. `answers` are the relay's, in order, to each
 * request outside the client's tasks; the last one answers every request after it.
 */
function reached({ app = {}, answers = [{ status: 200 }], refuses = null } = {}) {
  const asked = { tasks: [], requests: [], messages: [] };
  const opened = {
    height: 9, slot: 5_000, record: {}, app: { package: `0x${PACKAGE}`, size: "1", paid: 30, class: 0 },
    manifest: {
      bytes: "0x0102", app_key: `0x${APP_KEY}`, icon: null,
      entry: { sealed: { bundle: { hash: `0x${"a2".repeat(32)}`, size: 172 }, start: "index.html", connect: [], content: null } },
    },
    blobs: [{ kind: "bundle", hash: `0x${"a2".repeat(32)}`, bytes: "" }],
    documents: [{ kind: 1, count: "4", until: "0", lapsed: false, body: "0x", signed: "0x51" }],
    said: { servers: { keys: [], category: 0 }, access: { owner: "0x00", public: true, members: [] }, silent: [] },
    ...app,
  };
  const chain = { app: async (name, options) => { asked.tasks.push({ name, options }); return opened; } };
  const light = {
    serverWord: (name, appKey) => `0x${Buffer.from(`serves ${name} under ${appKey}`).toString("hex")}`,
    documentMessage: (form) => {
      if (refuses !== null) throw refuses;
      asked.messages.push(form);
      return { message: `0x${Buffer.from(JSON.stringify(form)).toString("hex")}` };
    },
    documentSigned: (form, signature) => ({ signed: `0x${Buffer.from(JSON.stringify(form)).toString("hex")}${signature.slice(2)}` }),
  };
  let at = 0;
  return {
    asked,
    reached: {
      light,
      run: (task) => task(chain),
      ask: async (method, path, body, maxBytes) => {
        asked.requests.push({ method, path, body: body === undefined ? null : Buffer.from(body).toString("hex"), maxBytes });
        const answer = answers[Math.min(at, answers.length - 1)];
        at += 1;
        return { status: answer.status, headers: {}, body: answer.body ?? new Uint8Array() };
      },
    },
  };
}

/** A wait the test plays: its clock moves by what was rested. */
function waiting(waitMs) {
  let now = 0;
  const rests = [];
  return { rests, options: { waitMs, now: () => now, rest: async (ms) => { rests.push(ms); now += ms; } } };
}

const refusedAs = (why) => (error) => error instanceof DocumentRefused && error.why === why;

test("where an app's documents stand is a proven read: its package, the key its manifest names, each document, and what to hand the next read", async () => {
  const { asked, reached: chain } = reached();
  const standing = await standingOf(chain, "notes2026");
  // Both kinds every host reads are asked, so that the client says what they say; nothing is held at a first read.
  assert.deepEqual(asked.tasks, [{ name: "notes2026", options: { kinds: [SERVER_KEYS, ACCESS], holds: {} } }]);
  assert.deepEqual([standing.package, standing.appKey, standing.slot], [PACKAGE, APP_KEY, 5_000]);
  assert.deepEqual(standing.documents, [{ kind: 1, count: 4n, until: 0, lapsed: false, signed: "0x51" }]);
  assert.deepEqual(standing.said.servers, { keys: [], category: 0 });
  // What the read left: the manifest and the blobs, so that the app's bytes are fetched once, and the documents, so
  // that a relay hands this reader no older one.
  assert.deepEqual(standing.holds, { manifest: "0x0102", blobs: [`0x${"a2".repeat(32)}`], documents: ["0x51"] });
  await standingOf(chain, "notes2026", standing.holds, DOCUMENT_KINDS);
  assert.deepEqual(asked.tasks[1].options, { kinds: [1, 2, 3, 4, 5], holds: standing.holds });
  // A read that brings no blob keeps the blobs its manifest names where they were held, and lets go one it does
  // not name; a manifest that names no key is said so, and a name that carries no app has no documents to stand.
  const bundle = `0x${"a2".repeat(32)}`;
  const keyless = { bytes: "0x0102", app_key: null, icon: null, entry: { sealed: { bundle: { hash: bundle, size: 172 }, start: "index.html", connect: [], content: null } } };
  const later = reached({ app: { blobs: [], manifest: keyless } });
  const kept = await standingOf(later.reached, "notes2026", { blobs: ["0x77", bundle.toUpperCase().replace("0X", "0x")] });
  assert.deepEqual([kept.appKey, kept.holds.blobs], [null, [bundle]]);
  for (const nothing of [{ app: null }, { manifest: null }]) {
    await assert.rejects(standingOf(reached({ app: nothing }).reached, "notes2026"), refusedAs("no_app"));
  }
});

test("the next document of a kind is one count above the one that stands, the first where none does", () => {
  const standing = { documents: [{ kind: 1, count: 4n }, { kind: 2, count: 1n }] };
  assert.deepEqual([nextCount(standing, 1), nextCount(standing, 2), nextCount(standing, 3)], [5n, 2n, 1n]);
});

test("a server key's word is its own signature of what the client says a server key signs, for this app and this app key", () => {
  const { reached: chain } = reached();
  const word = serverWord(chain, "notes2026", APP_KEY, SERVER);
  assert.equal(word.key, `0x${toHex(ed25519.getPublicKey(SERVER))}`);
  const signs = (name, appKey) => ed25519.verify(Buffer.from(word.proof.slice(2), "hex"), Buffer.from(`serves ${name} under 0x${appKey}`), ed25519.getPublicKey(SERVER));
  assert.ok(signs("notes2026", APP_KEY));
  assert.ok(!signs("another", APP_KEY) && !signs("notes2026", "ab".repeat(32)), "a word for another app, or another app key, is another word");
  // An app key given with its 0x, or in upper case, is the same key.
  assert.deepEqual(serverWord(chain, "notes2026", `0x${APP_KEY.toUpperCase()}`, SERVER), word);
});

test("a document is made by the client, signed by the app's key here, and brought until a keeper keeps it", async () => {
  const { asked, reached: chain } = reached();
  const standing = await standingOf(chain, "notes2026");
  const said = { servers: { keys: [], category: 3 } };
  const put = await putDocument(chain, "notes2026", standing, APP, said, 9_000);
  // Its kind's next count, the app's key, the end it names — and the app key's own signature of what the client
  // gave to sign.
  const form = { name: "notes2026", count: "5", app_key: `0x${APP_KEY}`, said, until: 9_000 };
  assert.deepEqual(asked.messages, [form]);
  assert.deepEqual([put.kind, put.count], [SERVER_KEYS, 5n]);
  const message = Buffer.from(JSON.stringify(form));
  assert.equal(put.signed.slice(0, 2 + 2 * message.length), `0x${message.toString("hex")}`);
  assert.ok(ed25519.verify(Buffer.from(put.signed.slice(2 + 2 * message.length), "hex"), message, ed25519.getPublicKey(APP)));
  // Brought to the keepers of the package the name carries, its signed bytes the body.
  assert.deepEqual(asked.requests, [{ method: "PUT", path: `/_app/notes2026/${PACKAGE}/document`, body: put.signed.slice(2), maxBytes: undefined }]);
  // The access is kind 2, the first where none stands; another kind's body is its maker's own; no end is named
  // where none is given.
  const access = await putDocument(chain, "notes2026", standing, APP, { access: { public: false, members: [] } });
  assert.deepEqual([access.kind, access.count, "until" in asked.messages[1]], [ACCESS, 1n, false]);
  assert.equal((await putDocument(chain, "notes2026", standing, APP, { body: { kind: 3, body: "0x00" } })).kind, 3);
});

test("nothing is signed by a key the app's package does not name, or that the client would not make", async () => {
  const { asked, reached: chain } = reached();
  const standing = await standingOf(chain, "notes2026");
  await assert.rejects(putDocument(chain, "notes2026", standing, SERVER, { servers: { keys: [], category: 0 } }), refusedAs("not_its_key"));
  await assert.rejects(putDocument(chain, "notes2026", { ...standing, appKey: null }, APP, { servers: { keys: [], category: 0 } }), refusedAs("no_key"));
  assert.deepEqual([asked.messages, asked.requests], [[], []], "nothing was made, and nothing brought");
  // A body that breaks a rule of its kind, a member's account that is no address of the network: said in the
  // client's own words, before anything is signed. Any other refusal is the client's own, thrown as it is.
  for (const refusal of ["document", "address"]) {
    const refusing = reached({ refuses: new Refused(refusal, "at most four keys") });
    await assert.rejects(putDocument(refusing.reached, "notes2026", standing, APP, { servers: { keys: [], category: 0 } }),
      (error) => refusedAs("form")(error) && /at most four keys/.test(error.detail));
    assert.deepEqual(refusing.asked.requests, []);
  }
  const broken = reached({ refuses: new Refused("panic", "the client fell") });
  await assert.rejects(putDocument(broken.reached, "notes2026", standing, APP, { servers: { keys: [], category: 0 } }), Refused);
});

test("a relay's answer to a document brought is read by what it means, and one not taken yet is brought again within the wait", async () => {
  const bring = (answers, wait = waiting(120_000)) => {
    const played = reached({ answers });
    return { played, wait, done: bringDocument(played.reached, "notes2026", `0x${PACKAGE.toUpperCase()}`, "0x5152", wait.options) };
  };
  // Kept; held already at that count or a later one — which is no failure of whoever carries a document on.
  assert.equal(await bring([{ status: 200 }]).done, "kept");
  assert.equal(await bring([{ status: 409 }]).done, "held");
  // The package by its bare hash in the path, whatever form it was given in.
  const pathed = bring([{ status: 200 }]);
  await pathed.done;
  assert.equal(pathed.played.asked.requests[0].path, `/_app/notes2026/${PACKAGE}/document`);
  for (const [status, why] of [[403, "not_its_key"], [410, "lapsed"], [400, "form"], [500, "not_kept"], [301, "not_kept"]]) {
    await assert.rejects(bring([{ status }]).done, refusedAs(why), String(status));
  }
  // No keeper has it yet, the relay's node has not the record's block yet, too many were asked: brought again, two
  // seconds on, until one takes it.
  const slow = bring([{ status: 503 }, { status: 404 }, { status: 429 }, { status: 200 }]);
  assert.equal(await slow.done, "kept");
  assert.deepEqual([slow.wait.rests, slow.played.asked.requests.length], [[2_000, 2_000, 2_000], 4]);
  // And given up at the wait's end, with what the relay said last: nothing is asked after it.
  const never = bring([{ status: 503 }], waiting(5_000));
  await assert.rejects(never.done, (error) => refusedAs("not_kept")(error) && /503/.test(error.detail));
  assert.equal(never.played.asked.requests.length, 4, "asked at 0, 2, 4 and 6 seconds: the wait is five");
  // A new document the keepers already hold a later word than is stale: its maker reads what stands, and says anew.
  const stale = reached({ answers: [{ status: 409 }] });
  const standing = await standingOf(stale.reached, "notes2026");
  await assert.rejects(putDocument(stale.reached, "notes2026", standing, APP, { servers: { keys: [], category: 0 } }),
    (error) => refusedAs("stale")(error) && /count 5/.test(error.detail));
});

test("the documents a publisher carries are read by the chain's client, every kind asked; a package the network keeps no more has none", async () => {
  // What stands, of what the publisher holds and what the keepers give: the client's choice, as the task left it —
  // a read whoever's, so the chain is asked with no account to sign from here.
  const standing = reached({ app: { documents: [
    { kind: 1, count: "4", until: "0", lapsed: false, body: "0x", signed: "0x51" }, { kind: 3, count: "1", until: "0", lapsed: false, body: "0x", signed: "0x53" },
  ] } });
  const chain = appChain(standing.reached, null);
  const core = { package: `0x${PACKAGE}`, manifest: "0x0102", blobs: [`0x${"a2".repeat(32)}`] };
  assert.deepEqual(await chain.documents("notes2026", ["0x50"], core), ["0x51", "0x53"]);
  // The client is handed the package's manifest and blobs as what its host holds, and nothing it has no word for.
  assert.deepEqual(standing.asked.tasks, [{ name: "notes2026", options: { kinds: [...DOCUMENT_KINDS], holds: { manifest: core.manifest, blobs: core.blobs, documents: ["0x50"] } } }]);
  assert.deepEqual(standing.asked.requests, [], "nothing is read off a relay's own answer");
  // With nothing of the package held, the read fetches it: the holds name the documents alone.
  await chain.documents("notes2026", []);
  assert.deepEqual(standing.asked.tasks[1].options.holds, { documents: [] });
  // The name carries no app, or the network keeps its package no more — its keeping ran past its grace, its bytes
  // are at no keeper —: its documents went with it, and nothing stands to carry on.
  assert.deepEqual(await appChain(reached({ app: { app: null } }).reached, null).documents("notes2026", ["0x50"]), []);
  for (const gone of ["unserved", "missing"]) {
    const lost = { ...standing.reached, run: async () => { throw new Refused(gone, "the relay's node serves the package no more"); } };
    assert.deepEqual(await appChain(lost, null).documents("notes2026", ["0x50"]), [], gone);
  }
  // A network that did not answer says nothing of what stands: the failure is the read's own.
  for (const failure of [new Refused("no_answer", "no relay answered"), new Refused("manifest_hash", "a relay's bytes"), new Error("a socket")]) {
    const down = { ...standing.reached, run: async () => { throw failure; } };
    await assert.rejects(appChain(down, null).documents("notes2026", ["0x50"]), failure);
  }
});

test("what an app says of itself comes with its name's read, and its icon's bytes by a read that leaves the icon out of what the asker holds", async () => {
  const OWNER = "0b".repeat(20);
  const ICON = `0x${"1c".repeat(32)}`;
  const BUNDLE = `0x${"a2".repeat(32)}`;
  const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 7, 7]);
  const manifest = {
    bytes: "0x0102", app_key: `0x${APP_KEY}`, icon: { hash: ICON, size: png.length },
    name: { en: "Tide tables", ru: "Таблицы приливов" }, description: { en: "High and low water." },
    entry: { sealed: { bundle: { hash: BUNDLE, size: 172 }, start: "index.html", connect: [], content: null } },
  };
  const blobs = [{ kind: "bundle", hash: BUNDLE, bytes: "" }, { kind: "icon", hash: ICON, bytes: Buffer.from(png).toString("base64") }];
  const app = reached({ app: { record: { owner: `0x${OWNER}` }, manifest, blobs } });
  const read = await namedApp(app.reached, "notes2026");
  // Its names and descriptions as the manifest has them, its icon by its blob's hash — the reader's own copy.
  assert.deepEqual(read.words, { name: manifest.name, description: manifest.description, icon: "1c".repeat(32) });
  read.words.name.en = "changed by its reader";
  assert.equal(manifest.name.en, "Tide tables");
  assert.deepEqual(read.holds.blobs, [ICON, BUNDLE]);

  // The icon's bytes: asked with the icon left out of what is held — the bundle stays held, and is not fetched —,
  // by its hash in either case.
  assert.deepEqual(await carriedIcon(app.reached, "notes2026", "1C".repeat(32), read.holds), png);
  assert.deepEqual(app.asked.tasks.at(-1).options.holds, { ...read.holds, blobs: [BUNDLE] });
  assert.deepEqual(await carriedIcon(app.reached, "notes2026", ICON), png, "with nothing held");
  // The app names another icon now, or the name carries no app: its words were read before it changed.
  const other = `0x${"2d".repeat(32)}`;
  const moved = reached({ app: { record: { owner: `0x${OWNER}` }, manifest: { ...manifest, icon: { hash: other, size: 3 } }, blobs: [{ kind: "icon", hash: other, bytes: "AAAA" }] } });
  assert.equal(await carriedIcon(moved.reached, "notes2026", ICON, read.holds), null);
  const gone = reached({ app: { record: null, app: null, manifest: null, blobs: [], documents: [], said: null } });
  assert.equal(await carriedIcon(gone.reached, "notes2026", ICON), null);
  // An app with no icon and no description says so.
  const plain = reached({ app: { record: { owner: `0x${OWNER}` }, manifest: { bytes: "0x0102", app_key: null, icon: null, name: { en: "Notes" }, description: {}, entry: { chat: {} } }, blobs: [] } });
  assert.deepEqual((await namedApp(plain.reached, "notes2026")).words, { name: { en: "Notes" }, description: {}, icon: null });
});

test("a name as whoever pairs a server reads it: nobody's, its holder's with no app, or its app's key and the server keys its document names", async () => {
  const OWNER = "0b".repeat(20);
  const KEY = "c3".repeat(32);
  // Nobody holds the name: no record, and nothing to hand a next read.
  const free = reached({ app: { record: null, app: null, manifest: null, blobs: [], documents: [], said: null } });
  assert.deepEqual(await namedApp(free.reached, "notes2026"), { record: null, issued: null, open: null, package: null, appKey: null, words: null, holds: {} });
  assert.deepEqual(free.asked.tasks, [{ name: "notes2026", options: { kinds: [SERVER_KEYS, ACCESS], holds: {} } }]);
  // Held, with no app under it: its holder is known all the same — an offer for it is refused by whose it is.
  const empty = reached({ app: { record: { owner: `0x${OWNER.toUpperCase()}` }, app: null, manifest: null, blobs: [], documents: [], said: null } });
  assert.deepEqual(await namedApp(empty.reached, "notes2026"), { record: { owner: OWNER, carries: false, servers: [] }, issued: null, open: null, package: null, appKey: null, words: null, holds: {} });
  // An app: the key its manifest names, and the keys its document of server keys names by the client's one reading;
  // what the read left is handed to the next.
  const said = { servers: { keys: [`0x${KEY}`], category: 0 }, access: { owner: `0x${OWNER}`, public: true, members: [] }, silent: [] };
  const app = reached({ app: { record: { owner: `0x${OWNER}`, issued: "42" }, said } });
  const read = await namedApp(app.reached, "notes2026");
  assert.deepEqual([read.record, read.package, read.appKey], [{ owner: OWNER, carries: true, servers: [KEY] }, PACKAGE, APP_KEY]);
  // The name's issue, which a person's keys in the app are kept by, and whether it is open to all.
  assert.deepEqual([read.issued, read.open], ["42", true]);
  for (const [issued, read] of [[42, "42"], ["042", null], ["-1", null], [-1, null], [1.5, null], [undefined, null], ["1".repeat(21), null]]) {
    const one = reached({ app: { record: { owner: `0x${OWNER}`, issued }, said } });
    assert.equal((await namedApp(one.reached, "notes2026")).issued, read, String(issued));
  }
  const closed = reached({ app: { record: { owner: `0x${OWNER}`, issued: "42" }, said: { ...said, access: { ...said.access, public: false } } } });
  assert.equal((await namedApp(closed.reached, "notes2026")).open, false);
  assert.deepEqual(read.holds, { manifest: "0x0102", blobs: [`0x${"a2".repeat(32)}`], documents: ["0x51"] });
  await namedApp(app.reached, "notes2026", read.holds);
  assert.deepEqual(app.asked.tasks[1].options.holds, read.holds);
  // No key speaks for it, or its package names none for its documents.
  const silent = reached({ app: { record: { owner: `0x${OWNER}` }, said: { ...said, servers: null } } });
  assert.deepEqual((await namedApp(silent.reached, "notes2026")).record.servers, []);
  const keyless = reached({ app: { record: { owner: `0x${OWNER}` }, manifest: { bytes: "0x0102", app_key: null, icon: null, entry: { chat: {} } }, blobs: [] } });
  assert.equal((await namedApp(keyless.reached, "notes2026")).appKey, null);
  // What the client will not take of what its reader kept is let go, and the name is read whole.
  let asked = 0;
  const changed = reached({ app: { record: { owner: `0x${OWNER}` }, said } });
  const run = changed.reached.run;
  changed.reached.run = (task) => run((chain) => task({ app: async (name, options) => {
    asked += 1;
    if (Object.keys(options.holds).length > 0) throw new Refused("holds", "a manifest that does not read");
    return chain.app(name, options);
  } }));
  const whole = await namedApp(changed.reached, "notes2026", { manifest: "0xff" });
  assert.equal(asked, 2);
  assert.deepEqual(whole.holds, { manifest: "0x0102", blobs: [`0x${"a2".repeat(32)}`], documents: ["0x51"] });
});
