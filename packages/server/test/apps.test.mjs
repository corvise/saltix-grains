// An app put into the network (src/apps.ts; Saltix 54-apps §11): the order of the steps and what is sent at each,
// over a chain the test plays — a name's record, an account, a price, a relay that takes blobs and counts keepers.
// What the chain itself decides (a package's form, a keeping's price, a transaction's verdict) is its own code's,
// tested with it; here: what is bought and when, that nothing is sent whose rest would fail, that a run cut short
// goes on where the chain stands, and each refusal by its name. The package is made by the chain's own client.
// And the app's documents, which go where its package goes (54-apps §6): read where they stood before the record
// lets them go — a read of the chain's client's, played here by its rule's words, the highest count of each kind
// the package's key signed —, and brought to the next package's keepers.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Refused, load, wasmUrl } from "@salarium/client";
import { DocumentRefused, NotPublished, coreOf, daysLeft, fundApp, madePackage, publishApp } from "../dist/index.js";
import { goldenVectors } from "../../../scripts/vectors.mjs";

const module = await load(await readFile(wasmUrl));
// An icon to the standard: the images' vectors' own, 512 × 512.
const ICON = Uint8Array.from(Buffer.from(goldenVectors("images-v1.json").images.find((image) => image.kind === "grain_icon" && image.width === 512).hex, "hex"));
const pngOf = () => ICON;
const SALT = 10n ** 18n;
const RATE = 3_255_208_333_333n;
const FEE = 21_000n * 2_000_000_000n;
const ME = { address: "tsalt1qme", hex: `0x${"aa".repeat(20)}`, key: `0x${"0b".repeat(32)}` };
const OTHER = `0x${"cc".repeat(20)}`;
const ISSUER = `0x${"ee".repeat(20)}`;

/** A ZIP of one stored file, in the form the network keeps (as `grain bundle` writes one). */
function zipOf(name, text) {
  const data = Buffer.from(text);
  const file = Buffer.from(name);
  let crc = 0xffffffff;
  for (const byte of data) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  crc = (crc ^ 0xffffffff) >>> 0;
  const head = (signature, central) => {
    const b = Buffer.alloc(central ? 46 : 30);
    let at = 0;
    b.writeUInt32LE(signature, at); at += 4;
    if (central) { b.writeUInt16LE(20, at); at += 2; }
    b.writeUInt16LE(20, at); at += 2;
    b.writeUInt16LE(0x0800, at); at += 2;
    b.writeUInt16LE(0, at); at += 2;
    b.writeUInt16LE(0, at); at += 2;
    b.writeUInt16LE(0x0021, at); at += 2;
    b.writeUInt32LE(crc, at); at += 4;
    b.writeUInt32LE(data.length, at); at += 4;
    b.writeUInt32LE(data.length, at); at += 4;
    b.writeUInt16LE(file.length, at); at += 2;
    b.writeUInt16LE(0, at);
    return b;
  };
  const local = Buffer.concat([head(0x04034b50, false), file, data]);
  const central = Buffer.concat([head(0x02014b50, true), file]);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(local.length, 16);
  return new Uint8Array(Buffer.concat([local, central, end]));
}

const WORDS = { name: { en: "Notes", ru: "Заметки" }, description: { en: "A place for notes." }, permissions: 1, entry: { sealed: { start: "index.html" } } };
const packaged = (text = "<!doctype html><title>notes</title>") =>
  madePackage(module, WORDS, { bundle: zipOf("index.html", text), icon: pngOf(512, 512) });

/**
 * A chain the test plays: `world` is its state — the names' records, the account, the day, the relay's answers —
 * and what was asked of it is kept in `asked`.
 */
function chainOf(world = {}) {
  const w = {
    version: 5, today: 400, slot: 400 * 86_400 + 7, height: 1000,
    account: { nonce: 3, spendable: 100n * SALT },
    names: new Map(), free: { free: true, why: null, issuer: ISSUER, at_once: (10n * SALT).toString(), start: null, auction: null, clock: "0" },
    kept: new Map(), keepersOf: 4, fetchRounds: 1, puts: [], putAnswers: [], opened: null, failing: null,
    // The documents the keepers of each package hold, each a played one: `0x`, its kind, its count and the key that
    // signed it, a byte each. `appKey` is the key the app's packages name.
    documents: new Map(), appKey: "aa", readFails: null, bringFails: 0, lapsed: new Set(),
    ...world,
  };
  const asked = { standing: 0, sent: [], fees: [], puts: [], kept: 0, opened: 0, rests: [], days: [], read: [], brought: [], order: [] };
  const asked_days = asked.days;
  const mebibytes = (size) => (BigInt(size) + (1n << 20n) - 1n) >> 20n;
  /** The price the kernel would say: of a first app, of another package in a paid one's place, of days from the
   *  call's own day, of days more than the app has. */
  const priced = (name, set, asked) => {
    if (w.version < 5) return { keep: null, keepWhy: "keeping" };
    const held = w.names.get(name) ?? null;
    const carried = held?.kept ?? null;
    if (set === null && carried === null) return { keep: null, keepWhy: "no_app" };
    const size = set?.size ?? carried.size;
    const rate = mebibytes(size) * RATE;
    const least = set === null ? 1 : 30;
    const days = typeof asked === "number" ? asked : Math.max(0, carried.paid - w.today + 1) + asked.more;
    asked_days.push(asked);
    const asking = Math.min(Math.max(days, least), 1095);
    const ahead = carried === null ? 0n : BigInt(Math.max(0, carried.paid - w.today + 1)) * mebibytes(carried.size) * RATE;
    const left = carried !== null && set !== null && set.package !== carried.package && carried.paid >= w.today ? mebibytes(carried.size) * RATE : 0n;
    const need = BigInt(asking) * rate;
    const value = need > ahead - left ? need - (ahead - left) : 0n;
    return { keep: { today: w.today, class: 0, rate: rate.toString(), days: asking, least, most: 1095, value: value.toString(), paid: w.today + asking - 1 }, keepWhy: null };
  };
  const chain = {
    signer: ME,
    async standing(name, set, days) {
      asked.standing += 1;
      const held = w.names.get(name) ?? null;
      return {
        height: w.height, version: w.version, slot: w.slot, baseFee: 1_000_000_000n,
        account: w.account === null ? null : { nonce: String(w.account.nonce), spendable: w.account.spendable },
        held: held === null ? null : { owner: held.owner, version: held.version, kept: held.kept },
        sale: held === null ? w.free : { ...w.free, free: false, why: "held" },
        ...priced(name, set, days),
        judge: { account: null, clock: null, under: { height: w.height, version: w.version, slot: w.slot, base_fee: "1000000000" } },
      };
    },
    async fee(call) {
      asked.fees.push(Object.keys(call)[0]);
      return FEE;
    },
    async send(call, value, standing) {
      const [kind] = Object.keys(call);
      asked.sent.push({ kind, value, nonce: standing.account.nonce, ...call[kind] });
      asked.order.push(`sent:${kind}`);
      if (w.failing === kind) return { applied: false, reason: "keep_days" };
      if (w.account.spendable < value + FEE) return { applied: false, reason: "balance" };
      w.account = { nonce: w.account.nonce + 1, spendable: w.account.spendable - value - FEE };
      if (kind === "buy_name") w.names.set(call.buy_name.name, { owner: ME.hex, version: 0, kept: null });
      if (kind === "set_app_paid") {
        const held = w.names.get(call.set_app_paid.name);
        const quote = priced(call.set_app_paid.name, { package: call.set_app_paid.package, size: call.set_app_paid.size }, 0).keep;
        const days = Number((value + (BigInt(quote.days) * BigInt(quote.rate) - BigInt(quote.value))) / BigInt(quote.rate));
        // A keeper lets a package's documents go with the package.
        if (held.kept !== null && held.kept.package !== call.set_app_paid.package) w.documents.delete(held.kept.package);
        held.kept = { package: call.set_app_paid.package, size: String(call.set_app_paid.size), paid: w.today + days - 1, class: 0 };
        held.version += 1;
      }
      if (kind === "fund_app") {
        const held = w.names.get(call.fund_app.name);
        const rate = mebibytes(held.kept.size) * RATE;
        held.kept = { ...held.kept, paid: Math.max(held.kept.paid, w.today - 1) + Number(value / rate) };
      }
      return { applied: true, reason: null };
    },
    async put(name, pack, blob, bytes) {
      asked.puts.push({ name, pack, blob, bytes: bytes.length });
      const answer = w.putAnswers.shift() ?? { status: 201 };
      if (answer.status === 201) {
        w.puts.push(blob);
        // Once the core is whole at the relay its keepers fetch it, a round of asks at a time.
        w.kept.set(`0x${pack}`, { keepers: 0, of: w.keepersOf, rounds: w.fetchRounds });
      }
      return { status: answer.status, retryAfter: answer.retryAfter ?? null };
    },
    async kept(name, pack) {
      asked.kept += 1;
      const at = w.kept.get(pack);
      if (at === undefined) return null;
      if (at.rounds > 0) at.rounds -= 1;
      else at.keepers = at.of;
      return { keepers: at.keepers, of: at.of };
    },
    /** As the chain's client reads an app's documents: of what is held and what the keepers of the package the name
     *  carries give, the highest count of each kind signed by the key the package names. */
    async documents(name, held, core) {
      const at = w.names.get(name).kept.package;
      // What a host says it holds is taken by the chain's client as `0x` and its hex, and as nothing else.
      for (const bytes of core === undefined ? [] : [core.package, core.manifest, ...core.blobs]) assert.match(bytes, /^0x([0-9a-f]{2})+$/);
      asked.read.push({ at, held: [...held], core });
      asked.order.push("read");
      if (w.readFails !== null) throw w.readFails;
      const best = new Map();
      for (const signed of [...held, ...(w.documents.get(at) ?? [])]) {
        const [kind, count, key] = [signed.slice(2, 4), parseInt(signed.slice(4, 6), 16), signed.slice(6, 8)];
        if (key === w.appKey && (!best.has(kind) || parseInt(best.get(kind).slice(4, 6), 16) < count)) best.set(kind, signed);
      }
      return [...best.values()];
    },
    async bring(name, pack, signed) {
      asked.brought.push({ pack, signed });
      asked.order.push("bring");
      if (w.bringFails > 0) {
        w.bringFails -= 1;
        throw new DocumentRefused("not_kept", "status 503");
      }
      if (w.lapsed.has(signed)) return false;
      const at = w.documents.get(pack) ?? [];
      if (!at.includes(signed)) w.documents.set(pack, [...at, signed]);
      return true;
    },
    async opened(name) {
      asked.opened += 1;
      const held = w.names.get(name);
      return w.opened ?? { height: w.height + 2, record: {}, app: held.kept, today: w.today, grace: 7, manifest: { package: held.kept.package }, blobs: [{}, {}], documents: [] };
    },
    async rest(ms) {
      asked.rests.push(ms);
      w.now = (w.now ?? 0) + ms;
    },
  };
  return { chain, asked, world: w };
}

/** A name that carries `app`, another account's, its keeping paid through the chain's day `paid`. */
const carrying = (app, paid, world = {}) =>
  chainOf({ names: new Map([["notes2026", { owner: OTHER, version: 4, kept: { package: app.made.package, size: app.made.size, paid, class: 0 } }]]), ...world });

const refusedAs = (why) => (error) => error instanceof NotPublished && error.why === why;
const stepsOf = (told) => told.map((step) => `${step.step}${step.state ? `:${step.state}` : ""}${step.step === "kept" ? `:${step.keepers}/${step.of}` : ""}`);

test("a first publish buys the name, sets the package with what its keeping costs, brings the core and opens it back", async () => {
  const app = packaged();
  const { chain, asked, world } = chainOf();
  const told = [];
  const done = await publishApp(chain, "notes2026", app, { tell: (step) => told.push(step), now: () => world.now ?? 0 });
  // Two calls, in their order, each with its own value and the account's nonce as it stood: the name at the price
  // the network asks, the package with thirty days of a mebibyte.
  assert.deepEqual(asked.sent.map(({ kind, value, nonce }) => [kind, value, nonce]),
    [["buy_name", 10n * SALT, "3"], ["set_app_paid", 30n * RATE, "4"]]);
  assert.equal(asked.sent[0].issuer, ISSUER);
  assert.deepEqual([asked.sent[1].package, asked.sent[1].size], [app.made.package, app.made.size]);
  // The whole was counted before the first was sent: the name's fee and the package's.
  assert.deepEqual(asked.fees.slice(0, 2), ["buy_name", "set_app_paid"]);
  // The core's blobs in the order a relay takes them — the manifest first —, each by the hash that names it.
  assert.deepEqual(asked.puts.map((put) => put.blob), app.made.blobs.map((blob) => blob.hash));
  assert.deepEqual(app.made.blobs.map((blob) => blob.kind), ["manifest", "icon", "bundle"]);
  assert.ok(asked.puts.every((put) => put.name === "notes2026" && put.pack === app.made.package.slice(2)));
  assert.deepEqual(stepsOf(told), ["name:bought", "keeping:paid", "put:taken", "put:taken", "put:taken", "kept:0/4", "kept:4/4", "opened"]);
  assert.deepEqual(done, { name: "notes2026", package: app.made.package, version: 1, paid: 429, today: 400, keepers: 4, of: 4, changed: true });
  assert.equal(world.account.spendable, 100n * SALT - 10n * SALT - 30n * RATE - 2n * FEE);
});

test("the same package again is nothing to publish: nothing is sent and nothing brought", async () => {
  const app = packaged();
  const { chain, asked, world } = chainOf();
  await publishApp(chain, "notes2026", app);
  const before = { sent: asked.sent.length, puts: asked.puts.length, spendable: world.account.spendable };
  const told = [];
  const again = await publishApp(chain, "notes2026", app, { tell: (step) => told.push(step) });
  assert.equal(again.changed, false);
  assert.deepEqual([asked.sent.length, asked.puts.length, world.account.spendable], [before.sent, before.puts, before.spendable]);
  assert.deepEqual(stepsOf(told), ["name:held", "keeping:unchanged", "kept:4/4", "opened"]);
  assert.equal(again.version, 1);
});

test("a change of the app is the next version: the package set in the old one's place, what was paid counted", async () => {
  const { chain, asked } = chainOf();
  await publishApp(chain, "notes2026", packaged());
  const next = packaged("<!doctype html><title>notes, again</title>");
  const done = await publishApp(chain, "notes2026", next);
  const set = asked.sent.at(-1);
  // Thirty days were paid the day before; the day the old package leaves on is its own, the rest buys the new one's.
  assert.deepEqual([set.kind, set.package, set.value], ["set_app_paid", next.made.package, RATE]);
  assert.deepEqual([done.version, done.changed], [2, true]);
  assert.equal(asked.sent.filter((call) => call.kind === "buy_name").length, 1);
});

test("an app's documents go with it to its next package: read where they stood before the record lets them go, brought to the new keepers", async () => {
  const first = packaged();
  const { chain, asked, world } = chainOf();
  await publishApp(chain, "notes2026", first);
  // A first publish has no package before it: nothing stood, and nothing is asked of documents.
  assert.deepEqual([asked.read, asked.brought], [[], []]);
  // Its server keys at count 2 and its access at count 1, put since — by a tool, or by its owner's phone.
  const [servers, access] = ["0x0102aa", "0x0201aa"];
  world.documents.set(first.made.package, [servers, access]);
  asked.order.length = 0;
  const next = packaged("<!doctype html><title>notes, again</title>");
  const told = [];
  const kept = [];
  const done = await publishApp(chain, "notes2026", next, { tell: (step) => told.push(step), holding: (held, at) => kept.push([[...held], at]) });
  // What stood was read at the package being replaced, before the call that replaces it; the publisher held it
  // from then on, at no package yet, and at the new one once it was brought there.
  assert.deepEqual(asked.order, ["read", "sent:set_app_paid", "read", "bring", "bring"]);
  assert.deepEqual(kept, [[[servers, access], null], [[servers, access], next.made.package]]);
  // The read before the record changed was of the package in place, holding nothing; the one after of the new
  // package, with its own manifest and blobs handed to the client, so that no byte of the app was fetched for it.
  assert.deepEqual(asked.read, [
    { at: first.made.package, held: [], core: undefined },
    { at: next.made.package, held: [servers, access], core: coreOf(next.made) },
  ]);
  // A package as its maker holds it: its manifest's bytes, and the blobs its manifest names — the icon and the
  // bundle, never the manifest itself — each as the client takes a hash, though a package names them by bare hex.
  const [, icon, bundle] = next.made.blobs;
  assert.deepEqual(coreOf(next.made), { package: next.made.package, manifest: next.made.manifest, blobs: [`0x${icon.hash}`, `0x${bundle.hash}`] });
  assert.ok(!icon.hash.startsWith("0x") && next.made.manifest.startsWith("0x"));
  assert.deepEqual(asked.brought, [{ pack: next.made.package, signed: servers }, { pack: next.made.package, signed: access }]);
  assert.deepEqual(world.documents.get(next.made.package), [servers, access]);
  assert.equal(world.documents.has(first.made.package), false, "the replaced package's keepers let them go");
  assert.deepEqual(stepsOf(told).slice(-3), ["kept:4/4", "documents", "opened"]);
  assert.deepEqual(told.find((step) => step.step === "documents"), { step: "documents", carried: 2 });
  assert.equal(done.changed, true);
  // The same package again, its documents at its keepers: nothing is read of them and nothing brought.
  const quiet = { read: asked.read.length, brought: asked.brought.length };
  const again = await publishApp(chain, "notes2026", next, { documents: { held: [servers, access], at: next.made.package }, holding: () => assert.fail("nothing changed") });
  assert.equal(again.changed, false);
  assert.deepEqual([asked.read.length, asked.brought.length], [quiet.read, quiet.brought]);
  // A publisher that holds the package in place — the one it last published from here — hands the read its
  // manifest and blobs, and nothing of that package is fetched either; a package it holds of another version is
  // not this one's, and is not handed.
  const mine = coreOf(next.made);
  const third = packaged("<!doctype html><title>notes, a third time</title>");
  await publishApp(chain, "notes2026", third, { documents: { held: [], at: null, core: mine } });
  assert.deepEqual(asked.read.at(-2), { at: next.made.package, held: [], core: mine });
  const fourth = packaged("<!doctype html><title>notes, a fourth time</title>");
  await publishApp(chain, "notes2026", fourth, { documents: { held: [], at: null, core: mine } });
  assert.deepEqual([asked.read.at(-2).at, asked.read.at(-2).core], [third.made.package, undefined]);
});

test("of what is carried and what stands, the highest count of each kind the package's key signed goes on; a document past its time no further", async () => {
  const first = packaged();
  const { chain, asked, world } = chainOf();
  await publishApp(chain, "notes2026", first);
  // The keepers hold the server keys at count 3; the publisher's own copy holds count 2 of them, its access at
  // count 4 — which the keepers lost —, and a document another key signed, before the package named this one.
  world.documents.set(first.made.package, ["0x0103aa"]);
  const mine = { held: ["0x0102aa", "0x0204aa", "0x0109bb"], at: first.made.package };
  const next = packaged("<!doctype html><title>notes, again</title>");
  const kept = [];
  await publishApp(chain, "notes2026", next, { documents: mine, holding: (held, at) => kept.push([[...held], at]) });
  assert.deepEqual(asked.brought.map((each) => each.signed).sort(), ["0x0103aa", "0x0204aa"]);
  assert.deepEqual(kept.at(-1), [["0x0103aa", "0x0204aa"], next.made.package]);
  // A document whose time is past says nothing wherever it stands: no keeper takes it, and the publisher holds it
  // no longer.
  world.lapsed.add("0x0103aa");
  const third = packaged("<!doctype html><title>notes, a third time</title>");
  const after = [];
  await publishApp(chain, "notes2026", third, { documents: { held: kept.at(-1)[0], at: kept.at(-1)[1] }, holding: (held, at) => after.push([[...held], at]) });
  assert.deepEqual(after.at(-1), [["0x0204aa"], third.made.package]);
  assert.deepEqual(world.documents.get(third.made.package), ["0x0204aa"]);
});

test("a run cut short between the record and its documents brings them at its next; nothing is replaced while what stood is unknown", async () => {
  const first = packaged();
  const { chain, asked, world } = chainOf();
  await publishApp(chain, "notes2026", first);
  world.documents.set(first.made.package, ["0x0102aa"]);
  // The network does not answer the read of what stands: the failure is the read's own, nothing is sent, and the
  // package in place keeps its documents.
  world.readFails = new Refused("no_answer", "no relay answered");
  const next = packaged("<!doctype html><title>notes, again</title>");
  const sent = asked.sent.length;
  await assert.rejects(publishApp(chain, "notes2026", next), world.readFails);
  assert.equal(asked.sent.length, sent);
  assert.deepEqual(world.documents.get(first.made.package), ["0x0102aa"]);
  // The record is set, and no keeper takes the document within the wait: the publisher holds it, at no package.
  world.readFails = null;
  world.bringFails = 1;
  const kept = [];
  await assert.rejects(publishApp(chain, "notes2026", next, { holding: (held, at) => kept.push([[...held], at]) }),
    (error) => refusedAs("documents")(error) && error.detail.stage === "bring" && error.detail.reason === "not_kept");
  assert.deepEqual(kept, [[["0x0102aa"], null]]);
  assert.equal(world.names.get("notes2026").kept.package, next.made.package);
  assert.equal(world.documents.has(next.made.package), false);
  // The next run finds the same package in place, pays nothing twice, and brings what the publisher held.
  const paid = asked.sent.length;
  const told = [];
  const done = await publishApp(chain, "notes2026", next, {
    documents: { held: kept[0][0], at: kept[0][1] }, holding: (held, at) => kept.push([[...held], at]), tell: (step) => told.push(step),
  });
  assert.equal(asked.sent.length, paid);
  assert.deepEqual(world.documents.get(next.made.package), ["0x0102aa"]);
  assert.deepEqual(kept.at(-1), [["0x0102aa"], next.made.package]);
  assert.deepEqual(stepsOf(told), ["name:held", "keeping:unchanged", "kept:4/4", "documents", "opened"]);
  assert.equal(done.changed, false, "the package is as it was: its documents alone were brought");
});

test("the same package past its last paid day is paid for longer, its version as it was", async () => {
  const app = packaged();
  const { chain, asked, world } = chainOf();
  await publishApp(chain, "notes2026", app);
  // Its last paid day is a day it is paid for: nothing is sent on it.
  world.today += 29;
  world.slot += 29 * 86_400;
  assert.equal((await publishApp(chain, "notes2026", app)).changed, false);
  assert.equal(asked.sent.length, 2);
  // Six days on it is kept unpaid, within its grace.
  world.today += 6;
  world.slot += 6 * 86_400;
  const told = [];
  const done = await publishApp(chain, "notes2026", app, { tell: (step) => told.push(step) });
  const fund = asked.sent.at(-1);
  assert.deepEqual([fund.kind, fund.name], ["fund_app", "notes2026"]);
  assert.equal(fund.value, 30n * RATE);
  assert.equal(done.version, 1);
  assert.equal(stepsOf(told)[1], "keeping:funded");
});

test("a name another account holds is not published under: nothing is sent, and nothing is said of it as the account's", async () => {
  const { chain, asked } = chainOf({ names: new Map([["notes2026", { owner: OTHER, version: 4, kept: null }]]) });
  const told = [];
  await assert.rejects(publishApp(chain, "notes2026", packaged(), { tell: (step) => told.push(step) }), refusedAs("name_taken"));
  assert.deepEqual([asked.sent, asked.puts, told], [[], [], []]);
  // A name that carries another account's app, paid for: the same, whatever the publisher holds.
  const carried = carrying(packaged("<!doctype html><title>theirs</title>"), 410);
  await assert.rejects(publishApp(carried.chain, "notes2026", packaged(), { tell: (step) => told.push(step) }), refusedAs("name_taken"));
  assert.deepEqual([carried.asked.sent, carried.asked.puts, told], [[], [], []]);
});

test("nothing is bought for an app its account cannot pay for whole, or that the network would not keep", async () => {
  // Enough for the name, and not for the name with its app's keeping and both fees: the name is not bought.
  const short = chainOf({ account: { nonce: 0, spendable: 10n * SALT + FEE } });
  await assert.rejects(publishApp(short.chain, "notes2026", packaged()), (error) => {
    assert.ok(refusedAs("funds")(error));
    assert.deepEqual(error.detail, { need: (10n * SALT + 30n * RATE + 2n * FEE).toString(), has: (10n * SALT + FEE).toString() });
    return true;
  });
  assert.deepEqual(short.asked.sent, []);
  // An account the state holds nothing of has nothing.
  const none = chainOf({ account: null });
  await assert.rejects(publishApp(none.chain, "notes2026", packaged()), refusedAs("funds"));
  // A network that sells names and keeps no apps yet: said before the name is bought.
  const fourth = chainOf({ version: 4 });
  await assert.rejects(publishApp(fourth.chain, "notes2026", packaged()), refusedAs("no_keeping"));
  assert.deepEqual(fourth.asked.sent, []);
  // And one that sells no names yet.
  const second = chainOf({ version: 2 });
  second.world.free = { ...second.world.free, issuer: null };
  await assert.rejects(publishApp(second.chain, "notes2026", packaged()), refusedAs("no_issuer"));
  assert.deepEqual(second.asked.sent, []);
});

test("a name the network does not sell at once is refused by why", async () => {
  const sale = (change) => {
    const made = chainOf();
    made.world.free = { ...made.world.free, ...change };
    return made;
  };
  for (const [change, why] of [
    [{ free: false, why: "reserved" }, "name_reserved"],
    [{ free: false, why: "cooling" }, "name_cooling"],
    [{ free: false, why: "name_form" }, "name_form"],
    [{ at_once: null, start: (50n * SALT).toString() }, "name_auction"],
  ]) {
    const { chain, asked } = sale(change);
    await assert.rejects(publishApp(chain, "notes", packaged()), refusedAs(why), why);
    assert.deepEqual(asked.sent, [], why);
  }
  // A free name is bought only where its buying was not declined.
  const { chain, asked } = chainOf();
  await assert.rejects(publishApp(chain, "notes2026", packaged(), { buyName: false }), (error) => refusedAs("name_taken")(error) && error.detail.free === "true");
  assert.deepEqual(asked.sent, []);
});

test("a call the network does not carry out ends the run before any byte is brought", async () => {
  const { chain, asked } = chainOf({ failing: "set_app_paid" });
  await assert.rejects(publishApp(chain, "notes2026", packaged()), (error) => refusedAs("call_failed")(error) && error.detail.call === "set_app_paid" && error.detail.reason === "keep_days");
  assert.deepEqual(asked.puts, []);
  // A purchase that fails is said as the purchase's, and nothing is set for a name that is not the account's.
  const unbought = chainOf({ failing: "buy_name" });
  await assert.rejects(publishApp(unbought.chain, "notes2026", packaged()), (error) => refusedAs("call_failed")(error) && error.detail.call === "buy_name");
  assert.deepEqual(unbought.asked.sent.map((call) => call.kind), ["buy_name"]);
  // The name was bought by then: the next run finds it the account's and buys none.
  const again = chainOf({ names: new Map([["notes2026", { owner: ME.hex, version: 0, kept: null }]]) });
  await publishApp(again.chain, "notes2026", packaged());
  assert.deepEqual(again.asked.sent.map((call) => call.kind), ["set_app_paid"]);
});

test("a relay that cannot take a blob yet is asked again within the wait, and one that refuses its bytes ends it", async () => {
  // The relay's node has not the record's block yet, then has no room, then takes it.
  const slow = chainOf({ putAnswers: [{ status: 404 }, { status: 507, retryAfter: 3 }, { status: 429, retryAfter: 60 }] });
  const done = await publishApp(slow.chain, "notes2026", packaged(), { now: () => slow.world.now ?? 0 });
  assert.equal(done.keepers, 4);
  assert.equal(slow.asked.puts.length, 6);
  // Each wait is the relay's own word of it, within one to ten seconds.
  assert.deepEqual(slow.asked.rests.slice(0, 3), [1000, 3000, 10_000]);
  // Bytes that are not what the record names: no asking again makes them so.
  const refusing = chainOf({ putAnswers: [{ status: 201 }, { status: 409 }] });
  await assert.rejects(publishApp(refusing.chain, "notes2026", packaged()), (error) => refusedAs("put_refused")(error) && error.detail.kind === "icon");
  // A relay that takes nothing within the wait: the name and the keeping are paid, and the run says it waits.
  const never = chainOf({ putAnswers: Array.from({ length: 400 }, () => ({ status: 507 })) });
  await assert.rejects(publishApp(never.chain, "notes2026", packaged(), { bringMs: 30_000, now: () => never.world.now ?? 0 }), refusedAs("no_room"));
  assert.deepEqual(never.asked.sent.map((call) => call.kind), ["buy_name", "set_app_paid"]);
});

test("the keepers are waited for within the wait, and a run cut short goes on where the chain stands", async () => {
  // The keepers take longer than the wait: said as waiting, by how many hold it.
  const late = chainOf({ fetchRounds: 1_000 });
  await assert.rejects(publishApp(late.chain, "notes2026", packaged(), { bringMs: 20_000, now: () => late.world.now ?? 0 }), (error) =>
    refusedAs("not_brought")(error) && error.detail.keepers === "0" && error.detail.of === "4");
  // The next run sends nothing — the record is set and paid — and brings the bytes anew.
  const before = late.asked.sent.length;
  late.world.fetchRounds = 0;
  late.world.now = 0;
  const done = await publishApp(late.chain, "notes2026", packaged(), { now: () => late.world.now ?? 0 });
  assert.equal(late.asked.sent.length, before);
  assert.deepEqual([done.keepers, done.changed], [4, true]);
});

test("what the network serves is held to what was published", async () => {
  const other = `0x${"12".repeat(32)}`;
  const { chain } = chainOf();
  const swapped = chainOf();
  swapped.world.opened = { height: 1, record: {}, app: { package: other, size: "1", paid: 500, class: 0 }, today: 400, grace: 7, manifest: { package: other }, blobs: [], documents: [] };
  await assert.rejects(publishApp(swapped.chain, "notes2026", packaged()), (error) => refusedAs("another_package")(error) && error.detail.package === other);
  const unserved = chainOf();
  unserved.world.opened = { height: 1, record: {}, app: null, today: 400, grace: null, manifest: null, blobs: [], documents: [] };
  await assert.rejects(publishApp(unserved.chain, "notes2026", packaged()), refusedAs("not_served"));
  // Bytes that are not the package's are the caller's fault, said before anything is put.
  const app = packaged();
  await assert.rejects(publishApp(chain, "notes2026", { made: app.made, bytes: new Map([...app.bytes, ["bundle", new Uint8Array(3)]]) }), TypeError);
});

test("a package is made by the chain's own client: each form by its words, a refusal by the rule it breaks", () => {
  const sealed = packaged();
  assert.match(sealed.made.package, /^0x[0-9a-f]{64}$/);
  assert.deepEqual([...sealed.bytes.keys()], ["manifest", "icon", "bundle"]);
  assert.equal(sealed.bytes.get("manifest").length, sealed.made.blobs[0].size);
  // The same words and bytes make the same package on any computer; another byte, another.
  assert.equal(packaged().made.package, sealed.made.package);
  assert.notEqual(packaged("<!doctype html><title>other</title>").made.package, sealed.made.package);
  // A hosted app and a chat keep no bundle; an app without an icon names none.
  const hosted = madePackage(module, { ...WORDS, entry: { hosted: { url: "https://notes.example.org/app", origins: ["https://notes.example.org"] } } }, { icon: pngOf(512, 512) });
  assert.deepEqual(hosted.made.blobs.map((blob) => blob.kind), ["manifest", "icon"]);
  const chat = madePackage(module, { ...WORDS, permissions: 4, entry: { chat: {} } }, {});
  assert.deepEqual(chat.made.blobs.map((blob) => blob.kind), ["manifest"]);
  // What the nodes would refuse is refused here, by the first rule broken.
  const refusal = (words, parts) => {
    try {
      madePackage(module, words, parts);
    } catch (error) {
      assert.ok(error instanceof Refused, String(error));
      return error.refusal;
    }
    return null;
  };
  assert.equal(refusal({ ...WORDS, name: { ru: "Без английского" } }, { bundle: zipOf("index.html", "x") }), "name");
  assert.equal(refusal({ ...WORDS, entry: { sealed: { start: "../index.html" } } }, { bundle: zipOf("index.html", "x") }), "entry");
  // An app that is its chat has no page to keep anything for: it asks for notifications alone.
  assert.equal(refusal({ ...WORDS, entry: { chat: {} } }, {}), "entry");
  assert.equal(refusal(WORDS, { bundle: new TextEncoder().encode("no ZIP") }), "bundle");
  assert.equal(refusal(WORDS, { bundle: zipOf("index.html", "x"), icon: new TextEncoder().encode("no PNG") }), "image");
  assert.throws(() => madePackage(module, WORDS, {}), TypeError);
});

test("the days left of an app's keeping count its last paid day, and none past it", () => {
  assert.deepEqual([daysLeft({ paid: 429 }, 400), daysLeft({ paid: 400 }, 400), daysLeft({ paid: 399 }, 400), daysLeft({ paid: 0 }, 400)], [30, 1, 0, 0]);
});

test("anyone pays for an app's keeping: the days asked beyond those paid, for what the chain says they cost", async () => {
  const app = packaged();
  // Its owner, the day it was published: thirty days are paid, thirty more are bought.
  const own = chainOf();
  await publishApp(own.chain, "notes2026", app);
  const told = [];
  const done = await fundApp(own.chain, "notes2026", 30, (step) => told.push(step));
  const fund = own.asked.sent.at(-1);
  assert.deepEqual([fund.kind, fund.name, fund.value, fund.nonce], ["fund_app", "notes2026", 30n * RATE, "5"]);
  assert.deepEqual(done, { name: "notes2026", version: 1, value: (30n * RATE).toString(), days: 30, paid: 459, today: 400 });
  // Asked of the chain as days more than the app has — never as days counted here from what a read showed.
  assert.deepEqual(own.asked.days.at(-1), { more: 30 });
  assert.deepEqual(told.map((step) => [step.step, step.state, step.value, step.days, step.paid]), [["keeping", "funded", (30n * RATE).toString(), 30, 459]]);
  assert.equal(own.asked.fees.at(-1), "fund_app");
  // An account that does not own the name: eleven days are left, five more are paid through the sixteenth, and the
  // record's version is as it was.
  const stranger = carrying(app, 410);
  const paid = await fundApp(stranger.chain, "notes2026", 5);
  assert.deepEqual([paid.paid, paid.days, paid.version, stranger.asked.sent.at(-1).value], [415, 5, 4, 5n * RATE]);
  assert.equal(stranger.world.names.get("notes2026").owner, OTHER);
  assert.equal(stranger.world.account.spendable, 100n * SALT - 5n * RATE - FEE);
  // Past its last paid day, within its grace: the days asked are paid from today on.
  const lapsed = carrying(app, 396);
  const back = await fundApp(lapsed.chain, "notes2026", 30);
  assert.deepEqual([back.paid, back.days, lapsed.asked.sent.at(-1).value], [429, 30, 30n * RATE]);
});

test("an app's keeping is paid no further ahead than the network takes, and nothing is sent that buys nothing", async () => {
  const app = packaged();
  // Ten days short of the furthest: thirty asked, ten bought.
  const near = carrying(app, 400 + 1084);
  const cut = await fundApp(near.chain, "notes2026", 30);
  assert.deepEqual([cut.days, cut.paid, near.asked.sent.at(-1).value], [10, 400 + 1094, 10n * RATE]);
  // Paid as far ahead as the network takes: said with the days it has, and nothing is sent.
  await assert.rejects(fundApp(near.chain, "notes2026", 1), (error) => refusedAs("paid_ahead")(error) && error.detail.days === "1095" && error.detail.most === "1095");
  assert.equal(near.asked.sent.length, 1);
  // What the record holds pays for the days asked already: a price of nothing is no call.
  const held = carrying(app, 410);
  const standing = held.chain.standing;
  held.chain.standing = async (name, set, days) => {
    const now = await standing(name, set, days);
    return now.keep === null ? now : { ...now, keep: { ...now.keep, value: "0" } };
  };
  await assert.rejects(fundApp(held.chain, "notes2026", 5), refusedAs("paid_ahead"));
  assert.deepEqual(held.asked.sent, []);
  // The days priced are those the app has: nothing is bought, whatever value were named.
  const full = carrying(app, 410);
  const fullStanding = full.chain.standing;
  full.chain.standing = async (name, set, days) => {
    const now = await fullStanding(name, set, days);
    return now.keep === null ? now : { ...now, keep: { ...now.keep, days: 11, value: RATE.toString() } };
  };
  await assert.rejects(fundApp(full.chain, "notes2026", 5), (error) => refusedAs("paid_ahead")(error) && error.detail.days === "11");
  assert.deepEqual(full.asked.sent, []);
  // Days are whole and one at the least.
  for (const days of [0, -1, 1.5, Number.NaN]) await assert.rejects(fundApp(near.chain, "notes2026", days), RangeError, String(days));
  assert.equal(near.asked.sent.length, 1);
});

test("the days said bought are those the record shows, whatever was asked", async () => {
  const app = packaged();
  // A chain whose price buys a day beyond the days asked — its grace, a day that turned —: the record's days are
  // said, and its last paid day.
  const more = carrying(app, 410);
  const send = more.chain.send;
  more.chain.send = async (call, value, standing) => {
    const sent = await send(call, value, standing);
    more.world.names.get("notes2026").kept.paid += 1;
    return sent;
  };
  const told = [];
  const done = await fundApp(more.chain, "notes2026", 5, (step) => told.push(step));
  assert.deepEqual([done.days, done.paid, told[0].days, told[0].paid], [6, 416, 6, 416]);
  // The value said is the one the call carried.
  assert.equal(done.value, more.asked.sent.at(-1).value.toString());
});

test("an app's keeping is not paid where there is no app, no keeping, no coins for it, or the network does not carry the call out", async () => {
  const app = packaged();
  // A name nobody holds, and one that carries no app.
  const free = chainOf();
  await assert.rejects(fundApp(free.chain, "notes2026", 30), refusedAs("no_app"));
  const bare = chainOf({ names: new Map([["notes2026", { owner: OTHER, version: 0, kept: null }]]) });
  await assert.rejects(fundApp(bare.chain, "notes2026", 30), refusedAs("no_app"));
  // A network that keeps no apps yet.
  const fourth = carrying(app, 410, { version: 4 });
  await assert.rejects(fundApp(fourth.chain, "notes2026", 30), (error) => refusedAs("no_keeping")(error) && error.detail.version === "4");
  // Coins for the days and not for the fee: by what it needs and what it has.
  const short = carrying(app, 410, { account: { nonce: 0, spendable: 30n * RATE } });
  await assert.rejects(fundApp(short.chain, "notes2026", 30), (error) => {
    assert.ok(refusedAs("funds")(error));
    assert.deepEqual(error.detail, { need: (30n * RATE + FEE).toString(), has: (30n * RATE).toString() });
    return true;
  });
  // The call refused or failed: said as the call's, with the network's reason.
  const failing = carrying(app, 410, { failing: "fund_app" });
  await assert.rejects(fundApp(failing.chain, "notes2026", 30), (error) => refusedAs("call_failed")(error) && error.detail.call === "fund_app" && error.detail.reason === "keep_days");
  for (const made of [free, bare, fourth, short]) assert.deepEqual(made.asked.sent, []);
  // A record that does not show what the call bought within its wait is no payment said as made.
  const silent = carrying(app, 410);
  const send = silent.chain.send;
  silent.chain.send = async (call, value, standing) => {
    const sent = await send(call, value, standing);
    silent.world.names.get("notes2026").kept.paid = 410;
    return sent;
  };
  await assert.rejects(fundApp(silent.chain, "notes2026", 30), (error) => refusedAs("call_failed")(error) && /did not show the call/.test(error.detail.reason));
});
