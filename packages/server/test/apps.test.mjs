// An app put into the network (src/apps.ts; Saltix 54-apps §11): the order of the steps and what is sent at each,
// over a chain the test plays — a name's record, an account, a price, a relay that takes blobs and counts keepers.
// What the chain itself decides (a package's form, a keeping's price, a transaction's verdict) is its own code's,
// tested with it; here: what is bought and when, that nothing is sent whose rest would fail, that a run cut short
// goes on where the chain stands, and each refusal by its name. The package is made by the chain's own client.
// And the app's documents, which go where its package goes (54-apps §6): read where they stood before the record
// lets them go — a read of the chain's client's, played here by its rule's words, the highest count of each kind
// the package's key signed —, and brought to the next package's keepers.
// And a version its owner confirms in Saltix (12-grains §10, on the chain of names): proposed by an offer, the name's
// record watched until it carries the package, nothing bought, sent or paid from here; the offer itself is the
// chain's client's — made, signed here and judged by the module as a wallet will judge it.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { ed25519 } from "@noble/curves/ed25519";
import { Refused, load, wasmUrl } from "@salarium/client";
import { DocumentRefused, NotPublished, appChain, coreOf, daysLeft, fundApp, madePackage, proposedOffer, publishApp, reachChain, retireApp, slugOk, toHex } from "../dist/index.js";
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
    // Whether the network sells names for a commitment, and the prices it holds by each purchase's secret, with the
    // second each may take its name from.
    commits: false, paidFor: new Map(), clock: 0,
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
        free: w.commits && held === null ? { price: w.free.at_once, issuer: ISSUER, height: w.height } : null,
        sale: w.commits && held === null ? null : held === null ? w.free : { ...w.free, free: false, why: "held" },
        ...priced(name, set, days),
      };
    },
    async purchase({ name, buyer, secret }) {
      const paid = w.unseen > 0 ? undefined : w.paidFor.get(secret);
      w.unseen = Math.max((w.unseen ?? 0) - 1, 0);
      if (paid === undefined || paid.name !== name || paid.buyer !== buyer) return null;
      return { at: { clock: "0", height: "0" }, takes: { clock: String(paid.takes), height: "0" }, expires: "0", ripe: w.clock >= paid.takes, clock: String(w.clock) };
    },
    async fee(call) {
      asked.fees.push(Object.keys(call)[0]);
      return FEE;
    },
    async send(call, value, standing) {
      const [kind] = Object.keys(call);
      asked.sent.push({ kind, value, nonce: standing.account.nonce, ...call[kind] });
      asked.order.push(`sent:${kind}`);
      if (w.failing === kind) return { applied: false, reason: w.failingReason ?? "keep_days" };
      if (w.account.spendable < value + FEE) return { applied: false, reason: "balance" };
      w.account = { nonce: w.account.nonce + 1, spendable: w.account.spendable - value - FEE };
      // The contract takes a commitment once: another call of it brings what it carried back.
      if (kind === "commit_name" && w.paidFor.has(call.commit_name.secret)) {
        w.account.spendable += value;
        return { applied: false, reason: "reverted" };
      }
      if (kind === "commit_name") w.paidFor.set(call.commit_name.secret, { name: call.commit_name.name, buyer: call.commit_name.buyer, value, takes: w.clock + 90 });
      if (kind === "buy_name" && w.commits) {
        const paid = w.paidFor.get(call.buy_name.secret);
        if (paid === undefined || w.clock < paid.takes) return { applied: false, reason: "reverted" };
        w.paidFor.delete(call.buy_name.secret);
        // Taken by another meanwhile: the price comes back in the same call.
        if (w.names.has(call.buy_name.name)) w.account.spendable += paid.value;
        else w.names.set(call.buy_name.name, { owner: ME.hex, version: 0, kept: null });
      } else if (kind === "buy_name") w.names.set(call.buy_name.name, { owner: ME.hex, version: 0, kept: null });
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
      // An app taken off leaves its name the owner's, its count as it was; a name released is nobody's.
      if (kind === "clear_app") w.names.get(call.clear_app.name).kept = null;
      if (kind === "release_name") w.names.delete(call.release_name.name);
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
      if (!w.stands) w.clock += ms / 1000;
      w.meanwhile?.();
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

test("where the network sells names for a commitment, the name is paid for before it is said and taken once the payment is old enough", async () => {
  const app = packaged();
  const { chain, asked, world } = chainOf({ version: 16, commits: true });
  const [told, kept] = [[], []];
  const keep = (purchase) => { kept.push(purchase); asked.order.push(purchase === null ? "let go" : "kept"); };
  let had = null;
  const tell = (step) => {
    told.push(step);
    if (step.state === "bought") had = world.clock;
  };
  const done = await publishApp(chain, "notes2026", app, { tell, now: () => world.now ?? 0, purchase: { held: null, keep } });
  assert.deepEqual(asked.sent.map(({ kind, value, nonce }) => [kind, value, nonce]),
    [["commit_name", 10n * SALT, "3"], ["buy_name", 0n, "4"], ["set_app_paid", 30n * RATE, "5"]]);
  // One purchase from its payment to its end: its secret kept before anything is paid, let go of once the name is had.
  assert.deepEqual(asked.order.slice(0, 5), ["kept", "sent:commit_name", "sent:buy_name", "let go", "sent:set_app_paid"]);
  const [purchase] = kept;
  assert.deepEqual([purchase.name, purchase.buyer, purchase.issuer], ["notes2026", ME.address, ISSUER]);
  assert.match(purchase.secret, /^0x[0-9a-f]{64}$/);
  assert.equal(kept[1], null);
  const { kind: _paid, value: _value, nonce: _nonce, ...paid } = asked.sent[0];
  assert.deepEqual(paid, purchase);
  assert.deepEqual([asked.sent[1].secret, asked.sent[1].issuer], [purchase.secret, ISSUER]);
  // All three were counted before the first was sent, and the wait is the chain's clock's.
  assert.deepEqual(asked.fees.slice(0, 3), ["commit_name", "buy_name", "set_app_paid"]);
  assert.equal(had, 90);
  assert.deepEqual(told[0], { step: "name", state: "paid", price: (10n * SALT).toString(), waits: 90 });
  assert.deepEqual(stepsOf(told).slice(0, 3), ["name:paid", "name:bought", "keeping:paid"]);
  assert.equal(done.version, 1);
  assert.equal(world.account.spendable, 100n * SALT - 10n * SALT - 30n * RATE - 3n * FEE);
});

test("a purchase cut short is finished by the next run, and pays nothing twice", async () => {
  const app = packaged();
  const { chain, asked, world } = chainOf({ version: 16, commits: true, stands: true });
  let held = null;
  const purchase = () => ({ held, keep: (now) => { held = now; } });
  // The chain's clock stands: the run ends by its own wait, its purchase kept.
  await assert.rejects(publishApp(chain, "notes2026", app, { now: () => world.now ?? 0, purchase: purchase() }), refusedAs("name_waits"));
  assert.notEqual(held, null);
  const spent = world.account.spendable;
  world.stands = false;
  const told = [];
  await publishApp(chain, "notes2026", app, { now: () => world.now ?? 0, purchase: purchase(), tell: (step) => told.push(step) });
  assert.deepEqual(asked.sent.map((call) => call.kind), ["commit_name", "buy_name", "set_app_paid"]);
  assert.equal(told[0].price, undefined, "nothing was paid by this run for the name");
  assert.equal(world.account.spendable, spent - 30n * RATE - 2n * FEE);
  assert.equal(held, null);
  // What was paid for is finished also where the network keeps no app any more: its name, or its price, is the account's.
  const none = chainOf({ version: 4, commits: true, stands: true });
  await assert.rejects(publishApp(none.chain, "notes2026", app, { now: () => none.world.now ?? 0 }), refusedAs("no_keeping"));
  held = { name: "notes2026", buyer: ME.address, issuer: ISSUER, secret: `0x${"08".repeat(32)}` };
  none.world.paidFor.set(held.secret, { name: held.name, buyer: held.buyer, value: 10n * SALT, takes: 0 });
  await assert.rejects(publishApp(none.chain, "notes2026", app, { purchase: purchase() }), refusedAs("no_keeping"));
  assert.deepEqual([held, none.world.names.get("notes2026").owner], [null, ME.hex]);
  // One whose name an earlier run took, cut short before it let go of it, is let go of; another name's says nothing.
  held = { name: "notes2026", buyer: ME.address, issuer: ISSUER, secret: `0x${"07".repeat(32)}` };
  await publishApp(chain, "notes2026", app, { purchase: purchase() });
  assert.equal(held, null);
  assert.equal(asked.sent.length, 3);
  // Another name's is its host's mistake: nothing is sent, and it stays held.
  held = { name: "other2026", buyer: ME.address, issuer: ISSUER, secret: `0x${"07".repeat(32)}` };
  await assert.rejects(publishApp(chain, "notes2026", app, { purchase: purchase() }), /is of "other2026"/);
  assert.notEqual(held, null);
  assert.equal(asked.sent.length, 3);
});

test("a purchase whose payment nobody saw is paid for as it was begun, so that one price takes the name whichever call lands", async () => {
  const begun = { name: "notes2026", buyer: ME.address, issuer: ISSUER, secret: `0x${"09".repeat(32)}` };
  const run = async (world, held = begun) => {
    const made = chainOf({ version: 16, commits: true, ...world });
    const kept = [];
    await publishApp(made.chain, "notes2026", packaged(), { now: () => made.world.now ?? 0, purchase: { held, keep: (now) => { kept.push(now); } } });
    return { ...made, kept };
  };
  // It never landed: this run's call is the same commitment.
  const lost = await run({});
  assert.equal(lost.asked.sent[0].secret, begun.secret);
  assert.deepEqual(lost.kept, [begun, null]);
  // It lands before this run's call does, which the contract refuses: the name is taken by the one price paid.
  const landed = await run({ unseen: 1, paidFor: new Map([[begun.secret, { name: begun.name, buyer: begun.buyer, value: 10n * SALT, takes: 0 }]]) });
  assert.deepEqual(landed.asked.sent.map((call) => call.kind), ["commit_name", "buy_name", "set_app_paid"]);
  assert.equal(landed.world.account.spendable, 100n * SALT - 30n * RATE - 3n * FEE);
  // One begun with the contract the network no longer sells by is begun anew.
  const moved = await run({}, { ...begun, issuer: `0x${"dd".repeat(20)}` });
  assert.notEqual(moved.asked.sent[0].secret, begun.secret);
  assert.equal(moved.asked.sent[0].issuer, ISSUER);
});

test("a name another account took meanwhile gives its price back, and nothing more is sent", async () => {
  const { chain, asked, world } = chainOf({ version: 16, commits: true });
  world.meanwhile = () => world.names.set("notes2026", { owner: OTHER, version: 0, kept: null });
  let held = null;
  await assert.rejects(publishApp(chain, "notes2026", packaged(), { now: () => world.now ?? 0, purchase: { held, keep: (now) => { held = now; } } }),
    (error) => refusedAs("name_taken")(error) && error.detail.returned === "true");
  assert.deepEqual(asked.sent.map((call) => call.kind), ["commit_name", "buy_name"]);
  assert.equal(world.account.spendable, 100n * SALT - 2n * FEE);
  assert.equal(held, null);
});

test("nothing is paid for a name that cannot be kept in hand, is not to be bought, or whose app the account cannot pay for", async () => {
  const app = packaged();
  const none = async (world, options, why) => {
    const { chain, asked } = chainOf({ version: 16, commits: true, ...world });
    await assert.rejects(publishApp(chain, "notes2026", app, options), why);
    assert.deepEqual(asked.sent, []);
  };
  const full = { held: null, keep: () => { throw new Error("no room on the disk"); } };
  await none({}, { purchase: full }, /no room/);
  await none({ version: 4 }, {}, refusedAs("no_keeping"));
  await none({}, { buyName: false }, (error) => refusedAs("name_taken")(error) && error.detail.free === "true");
  await none({ account: { nonce: 0, spendable: 10n * SALT + 30n * RATE + 2n * FEE } }, {}, refusedAs("funds"));
  // Another account's purchase of the name stands paid for: that account alone can take it, and its secret is not lost.
  const theirs = { name: "notes2026", buyer: "tsalt1qother", issuer: ISSUER, secret: `0x${"09".repeat(32)}` };
  const paidFor = new Map([[theirs.secret, { name: theirs.name, buyer: theirs.buyer, value: 10n * SALT, takes: 0 }]]);
  await none({ paidFor }, { purchase: { held: theirs, keep: () => assert.fail("let go of") } }, (error) => refusedAs("name_paid")(error) && error.detail.buyer === theirs.buyer);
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
  // A record that does not show what the call bought is no payment said as made.
  const silent = carrying(app, 410);
  const send = silent.chain.send;
  silent.chain.send = async (call, value, standing) => {
    const sent = await send(call, value, standing);
    silent.world.names.get("notes2026").kept.paid = 410;
    return sent;
  };
  await assert.rejects(fundApp(silent.chain, "notes2026", 30), (error) => refusedAs("call_failed")(error) && /does not show the call/.test(error.detail.reason));
});

test("an app is taken off by the account that owns its name: the name kept, or given up with --release; what is not there is said", async () => {
  const app = packaged();
  const own = (world = {}) =>
    chainOf({ names: new Map([["notes2026", { owner: ME.hex, version: 2, kept: { package: app.made.package, size: app.made.size, paid: 420, class: 0 } }]]), ...world });
  // Taken off: one call of the names' module, carrying nothing, judged and paid for by the owner's account; the
  // record then names no package, and the name is the owner's still, its count as it was.
  const kept = own();
  assert.deepEqual(await retireApp(kept.chain, "notes2026", false), { name: "notes2026", did: "cleared", version: 2 });
  assert.deepEqual(kept.asked.sent.map((sent) => [sent.kind, sent.name, sent.value, sent.nonce]), [["clear_app", "notes2026", 0n, "3"]]);
  assert.deepEqual(kept.asked.fees, ["clear_app"]);
  assert.deepEqual(kept.world.names.get("notes2026"), { owner: ME.hex, version: 2, kept: null });
  // Run again: nothing to take off, and nothing sent.
  assert.deepEqual(await retireApp(kept.chain, "notes2026", false), { name: "notes2026", did: "no_app", version: 2 });
  assert.equal(kept.asked.sent.length, 1);
  // Given up: the name is nobody's; run again, it says so and sends nothing. A name with no app is given up too.
  const given = own();
  assert.deepEqual(await retireApp(given.chain, "notes2026", true), { name: "notes2026", did: "released", version: 2 });
  assert.deepEqual(given.asked.sent.map((sent) => [sent.kind, sent.name, sent.value]), [["release_name", "notes2026", 0n]]);
  assert.equal(given.world.names.has("notes2026"), false);
  assert.deepEqual(await retireApp(given.chain, "notes2026", true), { name: "notes2026", did: "not_held", version: 0 });
  const bare = chainOf({ names: new Map([["notes2026", { owner: ME.hex, version: 0, kept: null }]]) });
  assert.deepEqual(await retireApp(bare.chain, "notes2026", true), { name: "notes2026", did: "released", version: 0 });
  // Another account's name: its owner's to take off, and nothing is sent.
  const theirs = carrying(app, 420);
  await assert.rejects(retireApp(theirs.chain, "notes2026", false), refusedAs("name_taken"));
  await assert.rejects(retireApp(theirs.chain, "notes2026", true), refusedAs("name_taken"));
  // An account that cannot pay the call's fee sends nothing.
  const short = own({ account: { nonce: 3, spendable: FEE - 1n } });
  await assert.rejects(retireApp(short.chain, "notes2026", false), (error) => refusedAs("funds")(error) && error.detail.need === FEE.toString());
  // A call the network refused or failed is said as the call's, with its reason: an app whose days are owed past its
  // paid end, which taking it off pays first from what its record holds.
  const owed = own({ failing: "clear_app", failingReason: "keep_owed" });
  await assert.rejects(retireApp(owed.chain, "notes2026", false),
    (error) => refusedAs("call_failed")(error) && error.detail.call === "clear_app" && error.detail.reason === "keep_owed");
  for (const made of [theirs, short]) assert.deepEqual(made.asked.sent, []);
  // A record that does not show the call is no app said as taken off.
  const silent = own();
  silent.chain.send = async () => ({ applied: true, reason: null });
  await assert.rejects(retireApp(silent.chain, "notes2026", false), (error) => refusedAs("call_failed")(error) && /does not show the call/.test(error.detail.reason));
});

// ── A version its owner confirms in Saltix (12-grains §10, on the chain of names) ──

/** A chain with no account to sign from here, of a name another account holds with the app `current` under it:
 *  its owner's, made in their Saltix. `confirmed(app)` plays the owner's phone: one `setApp` of theirs. */
function ownersApp(current, paid = 420, world = {}) {
  const played = carrying(current, paid, world);
  played.chain.signer = null;
  played.confirmed = (app) => {
    const held = played.world.names.get("notes2026");
    // A keeper lets a package's documents go with the package.
    played.world.documents.delete(held.kept.package);
    held.kept = { package: app.made.package, size: app.made.size, paid: Math.max(held.kept.paid, played.world.today + 29), class: 0 };
    held.version += 1;
  };
  return played;
}

/** What the tool is asked while its owner is waited for: each offer by the package it was made over, each look. */
function proposing(played, { until = Infinity, after = Infinity, then = () => {}, waitMs } = {}) {
  const seen = { offers: [], looks: 0 };
  return {
    seen,
    propose: {
      offer: async (over, keep) => {
        seen.offers.push({ over, value: keep?.value ?? null });
        played.asked.order.push("offer");
        return (played.world.now ?? 0) + until;
      },
      looked: () => {
        seen.looks += 1;
        if (seen.looks === after) then();
      },
      ...(waitMs === undefined ? {} : { waitMs }),
    },
  };
}

test("a version proposed to its owner's Saltix is brought once the name's record carries it: nothing is bought, sent or paid from here", async () => {
  const current = packaged("<!doctype html><title>made in Saltix</title>");
  const next = packaged("<!doctype html><title>built on a computer</title>");
  const played = ownersApp(current);
  const { chain, asked, world } = played;
  // The app's documents stand at the package its owner made: its server keys, who may use it.
  world.documents.set(current.made.package, ["0x0103aa", "0x0201aa"]);
  const { seen, propose } = proposing(played, { after: 2, then: () => played.confirmed(next) });
  const told = [];
  const held = [];
  const done = await publishApp(chain, "notes2026", next, {
    propose, tell: (step) => told.push(step), now: () => world.now ?? 0, holding: (documents, at) => held.push([documents, at]),
  });
  // One offer, over the package the name carried, with what the chain prices the next one's keeping at: thirty
  // days of it, the twenty-one the app has counted but for the day the old package leaves on.
  assert.deepEqual(seen.offers, [{ over: current.made.package, value: (10n * RATE).toString() }]);
  // No call of an account's was counted, signed or sent: the name is its owner's, and so is its record.
  assert.deepEqual([asked.sent, asked.fees], [[], []]);
  // The documents were read where they stood before the offer was shown, and brought once the bytes were kept.
  assert.deepEqual(asked.order.slice(0, 2), ["read", "offer"]);
  assert.deepEqual(asked.order.slice(-2), ["bring", "bring"]);
  assert.deepEqual(world.documents.get(next.made.package), ["0x0103aa", "0x0201aa"]);
  assert.deepEqual(held, [[["0x0103aa", "0x0201aa"], null], [["0x0103aa", "0x0201aa"], next.made.package]]);
  assert.deepEqual(stepsOf(told), ["confirmed", "put:taken", "put:taken", "put:taken", "kept:0/4", "kept:4/4", "documents", "opened"]);
  assert.equal(told[0].paid, world.names.get("notes2026").kept.paid);
  assert.deepEqual(asked.puts.map((put) => put.blob), next.made.blobs.map((blob) => blob.hash));
  assert.deepEqual([done.package, done.version, done.changed], [next.made.package, 5, true]);
  // The record was read every three seconds while its owner was waited for.
  assert.deepEqual(asked.rests.slice(0, 2), [3_000, 3_000]);
  assert.equal(seen.looks, 2);
  // A version its owner confirmed is a change of the app whatever is left to bring: here its keepers hold the
  // bytes already.
  const kept = ownersApp(current);
  kept.world.kept.set(next.made.package, { keepers: 4, of: 4, rounds: 0 });
  const quick = proposing(kept, { after: 1, then: () => kept.confirmed(next) });
  const steps = [];
  const set = await publishApp(kept.chain, "notes2026", next, { propose: quick.propose, tell: (step) => steps.push(step), now: () => kept.world.now ?? 0 });
  assert.deepEqual([stepsOf(steps), kept.asked.puts, set.changed], [["confirmed", "kept:4/4", "opened"], [], true]);
});

test("a version is proposed only of an app its owner made, and never in place of one that changed meanwhile", async () => {
  const current = packaged("<!doctype html><title>made in Saltix</title>");
  const next = packaged("<!doctype html><title>built on a computer</title>");
  const nothing = (played, seen) => assert.deepEqual([played.asked.sent, played.asked.puts, seen.offers], [[], [], []]);
  // Nobody holds the name, or its holder made no app under it: the app is made in Saltix first — nothing is bought
  // from here in somebody's name.
  for (const names of [new Map(), new Map([["notes2026", { owner: OTHER, version: 0, kept: null }]])]) {
    const played = chainOf({ names });
    played.chain.signer = null;
    const { seen, propose } = proposing(played);
    await assert.rejects(publishApp(played.chain, "notes2026", next, { propose }), refusedAs("not_created"));
    nothing(played, seen);
  }
  // The record moved to another package while its owner was waited for — they set one elsewhere —: nothing of
  // this one is brought.
  const moved = ownersApp(current);
  const elsewhere = packaged("<!doctype html><title>set elsewhere</title>");
  const watched = proposing(moved, { after: 1, then: () => moved.confirmed(elsewhere) });
  await assert.rejects(publishApp(moved.chain, "notes2026", next, { propose: watched.propose }), (error) =>
    refusedAs("another_package")(error) && error.detail.package === elsewhere.made.package);
  assert.deepEqual([moved.asked.puts, watched.seen.offers.length], [[], 1]);
  // The name let go meanwhile is nobody's app: the same.
  const released = ownersApp(current);
  const gone = proposing(released, { after: 1, then: () => released.world.names.delete("notes2026") });
  await assert.rejects(publishApp(released.chain, "notes2026", next, { propose: gone.propose }), refusedAs("another_package"));
  // The same package past its last paid day is no version to propose: its keeping is anyone's to pay, and no key
  // here pays.
  const lapsed = ownersApp(next, 395);
  const unshown = proposing(lapsed);
  await assert.rejects(publishApp(lapsed.chain, "notes2026", next, { propose: unshown.propose }), (error) =>
    refusedAs("keeping_ended")(error) && error.detail.paid === "395");
  nothing(lapsed, unshown.seen);
});

test("the owner is waited for with no end unless told, a new offer shown each time one ran out; a version confirmed meanwhile is brought by the next run", async () => {
  const current = packaged("<!doctype html><title>made in Saltix</title>");
  const next = packaged("<!doctype html><title>built on a computer</title>");
  // An offer that lives nine seconds here: shown anew at the fourth look, and again at the seventh.
  const slow = ownersApp(current);
  const renewing = proposing(slow, { until: 9_000, after: 8, then: () => slow.confirmed(next) });
  const done = await publishApp(slow.chain, "notes2026", next, { propose: renewing.propose, now: () => slow.world.now ?? 0 });
  assert.equal(renewing.seen.offers.length, 3);
  assert.ok(renewing.seen.offers.every((offer) => offer.over === current.made.package));
  assert.equal(done.changed, true);
  // Told to wait no longer than nothing (`--no-wait`): the offer is shown, the record read once, and the run ends
  // as one that only waits — with nothing brought.
  const quick = ownersApp(current);
  const once = proposing(quick, { waitMs: 0 });
  await assert.rejects(publishApp(quick.chain, "notes2026", next, { propose: once.propose, now: () => quick.world.now ?? 0 }), refusedAs("not_confirmed"));
  assert.deepEqual([once.seen.offers.length, once.seen.looks, quick.asked.puts, quick.asked.rests], [1, 0, [], []]);
  // Its owner confirms while no command runs: the next run finds the record carrying the package, shows no offer
  // and brings the bytes.
  quick.confirmed(next);
  const again = proposing(quick, { waitMs: 0 });
  const told = [];
  const brought = await publishApp(quick.chain, "notes2026", next, { propose: again.propose, tell: (step) => told.push(step), now: () => quick.world.now ?? 0 });
  assert.deepEqual(again.seen.offers, []);
  assert.deepEqual(stepsOf(told), ["keeping:unchanged", "put:taken", "put:taken", "put:taken", "kept:0/4", "kept:4/4", "opened"]);
  assert.deepEqual([brought.package, brought.version, brought.changed], [next.made.package, 5, true]);
  // A bounded wait ends once its time is past, the offer shown still alive.
  const bounded = ownersApp(current);
  const patient = proposing(bounded, { waitMs: 7_000 });
  await assert.rejects(publishApp(bounded.chain, "notes2026", next, { propose: patient.propose, now: () => bounded.world.now ?? 0 }), refusedAs("not_confirmed"));
  assert.deepEqual([patient.seen.offers.length, patient.seen.looks, bounded.asked.rests], [1, 3, [3_000, 3_000, 3_000]]);
});

test("an offer is the chain's client's — made of the package, signed by the server key here, and shown only where the owner's wallet would sign for it", async () => {
  // The release's own network, with no relay asked: an offer is made and judged by the module alone.
  const offline = await reachChain({ relays: [`wss://192.0.2.7:443/#${"ab".repeat(32)}`], ask: async () => { throw new Error("no relay is asked for an offer"); } });
  const SERVER = new Uint8Array(32).fill(0x63);
  const serverKey = toHex(ed25519.getPublicKey(SERVER));
  const appKey = "5b".repeat(32);
  const ownerHex = "0c".repeat(20);
  const words = (key) => ({ ...WORDS, ...(key === null ? {} : { app_key: key }) });
  const made = (text, key = appKey) => madePackage(offline.module, words(key), { bundle: zipOf("index.html", text), icon: pngOf() }).made;
  const current = made("<!doctype html><title>made in Saltix</title>");
  const next = made("<!doctype html><title>built on a computer</title>");
  const named = (change = {}) => ({
    record: { owner: ownerHex, carries: true, servers: [serverKey] }, package: current.package.slice(2), appKey, holds: {}, ...change,
  });
  const now = 1_800_000_000_000;
  const offer = proposedOffer(offline, "notes2026", next, current.package, named(), SERVER, now);
  assert.match(offer.link, /^salt:grain-publish\?o=[A-Za-z0-9_-]+$/);
  assert.equal(offer.link, `salt:grain-publish?o=${offer.text}`, "the link is the offer's text behind its prefix");
  assert.equal(offer.until, now + 30 * 60_000);
  // The same offer by its text, as a card of the app's console carries it.
  assert.deepEqual(offline.light.publishOfferedByText(offer.text, now), offline.light.publishOffered(offer.link, now));
  // What the wallet that scans it reads: this app, this package over the one carried, by this computer's key.
  const read = offline.light.publishOffered(offer.link, now);
  assert.deepEqual([read.name, read.over, read.key, read.manifest.bytes, read.manifest.package],
    ["notes2026", current.package, `0x${serverKey}`, next.manifest, next.package]);
  const judged = offline.light.publishOffered(offer.link, now, {
    account: `0x${ownerHex}`, record: { owner: `0x${ownerHex}`, package: current.package, app_key: `0x${appKey}`, servers: [`0x${serverKey}`] },
  });
  assert.deepEqual([judged.verdict, judged.signs], ["next", true]);

  const refused = (why, package_, change, over = current.package) =>
    assert.throws(() => proposedOffer(offline, "notes2026", package_, over, named(change), SERVER, now), refusedAs(why), why);
  // Nobody's name, or one with no app under it: the app is made in Saltix first.
  refused("not_created", next, { record: null, package: null, appKey: null });
  refused("not_created", next, { record: { owner: ownerHex, carries: false, servers: [] }, package: null, appKey: null });
  // The app names another server's key, or none: this computer is paired with it no longer.
  refused("unpaired", next, { record: { owner: ownerHex, carries: true, servers: ["d4".repeat(32)] } });
  refused("unpaired", next, { record: { owner: ownerHex, carries: true, servers: [] } });
  // A package that names another key for the app's documents, or none, would end every one of them.
  refused("other_key", made("<!doctype html><title>rekeyed</title>", "7e".repeat(32)), {});
  refused("other_key", made("<!doctype html><title>keyless</title>", null), {});
  // The name carries another package than the offer was made over — it changed between the two reads —, or this
  // very one already.
  refused("another_package", next, { package: "77".repeat(32) });
  refused("another_package", next, { package: next.package.slice(2) });
  // A manifest that says more than a QR code carries — descriptions nothing compresses, in sixteen languages — is
  // offered all the same: by its text, which a card carries, and with no link.
  const noise = (seed) => Array.from({ length: 200 }, (_, i) => String.fromCharCode(0x4e00 + ((seed * 7919 + i * 104729) % 20000))).join("");
  const languages = ["en", "ru", "es", "zh", "ar", "hi", "pt", "fr", "de", "ja", "ko", "tr", "it", "pl", "uk", "nl"];
  const wordy = madePackage(offline.module, {
    ...words(appKey), name: Object.fromEntries(languages.map((language) => [language, "Notes"])),
    description: Object.fromEntries(languages.map((language, at) => [language, noise(at + 1)])),
  }, { bundle: zipOf("index.html", "<!doctype html><title>wordy</title>"), icon: pngOf() }).made;
  const wide = proposedOffer(offline, "notes2026", wordy, current.package, named(), SERVER, now);
  assert.equal(wide.link, null);
  assert.ok(wide.text.length > 2048, `${wide.text.length}`);
  assert.equal(offline.light.publishOfferedByText(wide.text, now).manifest.package, wordy.package);
  // And it is judged as any offer is: an app that names another server's key is offered nothing, by a card either.
  refused("unpaired", wordy, { record: { owner: ownerHex, carries: true, servers: ["d4".repeat(32)] } });
});

test("the chain's client the SDK carries refuses a publishing link as the golden vectors say, and takes no other network's offer", async () => {
  const offline = await reachChain({ relays: [`wss://192.0.2.7:443/#${"ab".repeat(32)}`], ask: async () => { throw new Error("no relay is asked to read a link"); } });
  const vectors = goldenVectors("app-publish-v1.json");
  const now = Number(vectors.now_ms);
  const refusalOf = (link) => {
    try {
      offline.light.publishOffered(link, now);
    } catch (error) {
      return error instanceof Refused ? error.refusal : `threw ${error}`;
    }
    return "taken";
  };
  // A link is refused by its form before any network is asked of: the same rule's name as the vectors'.
  const links = vectors.refused.filter((refused) => refused.what === "link");
  assert.deepEqual(links.map((refused) => refused.error).sort(), ["malformed", "malformed", "malformed", "malformed", "malformed", "not_publishing", "older_sdk", "size"]);
  for (const refused of links) assert.equal(refusalOf(refused.text), refused.error, refused.why);
  // The vectors' own offers read whole and are of their network, which this release is not of.
  assert.equal(vectors.chain.network, "devnet");
  for (const offer of vectors.offers) assert.equal(refusalOf(offer.link), "other_network", offer.case);
  // A card's text (22-grain-chats 11) is read by the same client: what the vectors refuse for its form is no
  // offer's text here, and what they take — or refuse only for whose app it is — reads as an offer, of their network.
  const textOf = (text) => {
    try {
      offline.light.publishOfferedByText(text, now);
    } catch (error) {
      return error instanceof Refused ? error.refusal : `threw ${error}`;
    }
    return "taken";
  };
  assert.deepEqual(vectors.cards.map((card) => card.error).sort((a, b) => String(a).localeCompare(String(b))), ["bounds", "bounds", "bounds", "bounds", "bounds", "bounds", null, null, null, null, "slug", "slug"].sort((a, b) => String(a).localeCompare(String(b))));
  for (const card of vectors.cards) assert.equal(textOf(card.text), card.error === "bounds" ? "malformed" : "other_network", card.why);
  // An app's name is its slug in a chat's forms (22-grain-chats 11): every name the vectors take a card under is
  // one this SDK's bounds of a message take — a name with an underscore and one of a single letter among them,
  // which a registry's rule of a slug holds neither of —, and what cannot be written as a name is none.
  const names = vectors.cards.filter((card) => card.error === null).map((card) => card.chat);
  for (const name of names) assert.ok(slugOk(name), name);
  assert.ok(names.some((name) => name.includes("_")) && names.some((name) => name.length < 3), "names no registry's slug is");
  for (const card of vectors.cards.filter((card) => card.chat.length > 32)) assert.ok(card.error === "slug" && !slugOk(card.chat), card.why);
  assert.ok(vectors.cards.some((card) => card.error === null && card.text.length > 2048), "a card that carries what no code does");
  for (const offer of vectors.offers) assert.equal(offer.link, `salt:grain-publish?o=${offer.text}`);
});

test("what publishing reads of the chain is one proven read: the name, its sale, the clock and the price — and the account of whoever signs here, where one does", async () => {
  // The client's read, played: each key answered by its kind, in the order asked.
  const asked = [];
  const shown = {
    name_held: { record: { owner: `0x${"0c".repeat(20)}`, version: 4, kept: null }, bytes: "0x01" },
    name_sale: { record: { free: false, why: "held" }, bytes: null },
    app_keep: { record: null, why: "no_app", bytes: null },
    address: { record: { account: { nonce: "7", balance: "1000", locked: "250" } }, bytes: "0xa1" },
  };
  const reached = {
    // Version 5 sells no name for a commitment: how names are sold is asked first, naming none.
    light: { namesFree: (names) => ({ height: null, names: names.map((name) => ({ name, free: null, why: "no_marks" })) }) },
    run: (task) => task({
      records: async (keys) => {
        if ("name_purchase" in keys[0]) return { height: 90, records: [{ record: { commits: false, issuer: null, price: "1", made: null } }] };
        asked.push(keys);
        return {
          height: 90, header: { height: 90, version: 5, slot: 777, base_fee: "1000000000" },
          records: keys.map((key) => shown[typeof key === "string" ? key : Object.keys(key)[0]]),
        };
      },
    }),
  };
  const account = { address: "tsalt1qme", hex: `0x${"aa".repeat(20)}`, key: `0x${"0b".repeat(32)}`, secret: new Uint8Array(32).fill(7) };
  const set = { package: `0x${"cd".repeat(32)}`, size: "2048" };
  const keys = [{ name_held: "notes2026" }, { name_sale: "notes2026" }, { app_keep: { name: "notes2026", days: 30, ...set } }];

  const signed = await appChain(reached, account).standing("notes2026", set, 30);
  assert.deepEqual(asked[0], [...keys, { address: "tsalt1qme" }]);
  assert.deepEqual(signed.account, { nonce: "7", spendable: 750n });
  assert.deepEqual([signed.held.version, signed.sale.why, signed.keep, signed.keepWhy], [4, "held", null, "no_app"]);
  assert.deepEqual([signed.height, signed.version, signed.slot, signed.baseFee], [90, 5, 777, 1_000_000_000n]);
  assert.deepEqual(appChain(reached, account).signer, { address: "tsalt1qme", hex: account.hex }, "the secret is the chain's alone to sign with");

  // With nobody to sign from here — the name's owner signs in their Saltix — one record less is asked, and every
  // other is the same record as before.
  const nobody = appChain(reached, null);
  const unsigned = await nobody.standing("notes2026", null, { more: 30 });
  assert.deepEqual(asked[1], [{ name_held: "notes2026" }, { name_sale: "notes2026" }, { app_keep: { name: "notes2026", more: 30 } }]);
  assert.equal(nobody.signer, null);
  assert.equal(unsigned.account, null);
  assert.deepEqual([unsigned.held.version, unsigned.sale.why, unsigned.keepWhy], [4, "held", "no_app"]);
  // And no call is counted or sent in nobody's name: said before anything is asked of the chain.
  for (const call of [() => nobody.fee({ fund_app: { name: "notes2026" } }, 1n, unsigned), () => nobody.send({ fund_app: { name: "notes2026" } }, 1n, unsigned)]) {
    await assert.rejects(call(), (error) => error instanceof TypeError && /no account signs here/.test(error.message));
  }
  assert.equal(asked.length, 2);
});
