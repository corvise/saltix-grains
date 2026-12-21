// The person's own database of an app (Saltix 65-cloud §7.4): devices that hold the same changes hold the same records,
// in whatever order they came — a field's write with the higher stamp stands, a deletion stands against every write
// stamped below it —; logs and snapshots in the app's folder, a log never written again with other words, a gap waited
// for, a deletion's mark folded away past its days, what another device wrote read as any input.
import test from "node:test";
import assert from "node:assert/strict";
import { GrainDb, GrainError, ErrorCode, memoryStore, DB_SNAP_LOGS, DB_RECORD_MAX, TOMBSTONE_DAYS, _reset } from "../dist/index.js";

const DAY = 86_400_000;

/** The app's folder as several devices see it: one map of paths to texts; each device told of the others' writes. */
function cloud() {
  const files = new Map();
  const watchers = new Set();
  let failPuts = 0;
  const view = (who) => ({
    async list(path) {
      const prefix = path + "/";
      const names = new Map();
      for (const p of files.keys()) {
        if (!p.startsWith(prefix)) continue;
        const rest = p.slice(prefix.length).split("/");
        names.set(rest[0], rest.length > 1 ? "folder" : "file");
      }
      return [...names].map(([name, kind]) => ({ name, kind }));
    },
    async put(path, text) {
      if (failPuts > 0) {
        failPuts--;
        throw new GrainError(5000, "the network did not take it");
      }
      files.set(path, text);
      for (const w of watchers) if (w.who !== who) w.f(path);
    },
    async read(path) {
      if (!files.has(path)) throw new GrainError(4404, "nothing stands at that path");
      return files.get(path);
    },
    async remove(path) {
      files.delete(path);
    },
    watch(f) {
      const w = { who, f };
      watchers.add(w);
      return () => watchers.delete(w);
    },
  });
  return { files, view, failNext: (n = 1) => { failPuts = n; } };
}

/** A device: its own store and clock on the shared cloud. */
async function device(c, who, schema = {}, clock = { t: 1_000_000 }, store = memoryStore()) {
  const errors = [];
  const db = await GrainDb.open("main", schema, { store, files: c.view(who), now: () => clock.t, onError: (e) => errors.push(e) });
  return { db, clock, store, errors, notes: db.collection("notes") };
}

const shownAll = async (d, collection = "notes") => (await d.db.collection(collection).query({ limit: 1000 })).records;

test("a record written on one device is read on another, and of two writes of a field the later stands", async () => {
  const c = cloud();
  const a = await device(c, "a", {}, { t: 1_000 });
  const b = await device(c, "b", {}, { t: 1_000 });
  await a.notes.put("n1", { title: "hello", score: 0 });
  await a.db.sync();
  await b.db.sync();
  assert.deepEqual(await b.notes.get("n1"), { title: "hello", score: 0 });
  // Both change one field, each on its own: the higher stamp stands on both, whoever syncs first.
  a.clock.t = 2_000;
  await a.notes.update("n1", { score: 1 });
  b.clock.t = 3_000;
  await b.notes.update("n1", { score: 2, seen: true });
  await b.db.sync();
  await a.db.sync();
  await b.db.sync();
  assert.deepEqual(await a.notes.get("n1"), { title: "hello", score: 2, seen: true });
  assert.deepEqual(await b.notes.get("n1"), { title: "hello", score: 2, seen: true });
  await a.db.close();
  await b.db.close();
});

test("a deletion stands against what was written below it; a write above it brings the record back with what came after", async () => {
  const c = cloud();
  const a = await device(c, "a", {}, { t: 1_000 });
  const b = await device(c, "b", {}, { t: 1_000 });
  await a.notes.put("n", { a: 1, b: 1 });
  await a.db.sync();
  await b.db.sync();
  b.clock.t = 1_500;
  await b.notes.update("n", { b: 2 }); // before the deletion: hidden by it
  a.clock.t = 2_000;
  await a.notes.delete("n");
  await a.db.sync();
  await b.db.sync();
  assert.equal(await b.notes.get("n"), null, "the deletion stands against a write stamped below it");
  b.clock.t = 3_000;
  await b.notes.update("n", { c: 3 }); // after it: the record comes back with this alone
  await b.db.sync();
  await a.db.sync();
  for (const d of [a, b]) assert.deepEqual(await d.notes.get("n"), { c: 3 });
  await a.db.close();
  await b.db.close();
});

test("put is the record whole, update some fields, undefined removes one", async () => {
  const c = cloud();
  const a = await device(c, "a");
  await a.notes.put("n", { a: 1, b: 2 });
  await a.notes.update("n", { b: 3, c: 4 });
  assert.deepEqual(await a.notes.get("n"), { a: 1, b: 3, c: 4 });
  await a.notes.update("n", { a: undefined });
  assert.deepEqual(await a.notes.get("n"), { b: 3, c: 4 });
  await a.notes.put("n", { z: 1 });
  assert.deepEqual(await a.notes.get("n"), { z: 1 }, "fields a put does not name are gone");
  await a.notes.update("fresh", { x: 1 });
  assert.deepEqual(await a.notes.get("fresh"), { x: 1 }, "an update of no record makes one");
  await a.notes.put("empty", {});
  assert.deepEqual(await a.notes.get("empty"), {}, "an empty record stands");
  // What the page gave is copied: changing it after changes nothing kept.
  const value = { list: [1] };
  await a.notes.put("copy", value);
  value.list.push(2);
  assert.deepEqual(await a.notes.get("copy"), { list: [1] });
  await a.db.close();
});

test("devices that hold the same changes hold the same records, in whatever order the logs came", async () => {
  // Three devices write to the same few records and fields, each at its own times, then sync in two different orders.
  for (const seed of [1, 2, 3, 4, 5]) {
    let r = seed;
    const rand = (n) => ((r = (r * 1103515245 + 12345) % 2147483648) % n);
    const c = cloud();
    const devices = [];
    for (const who of ["a", "b", "c"]) devices.push(await device(c, who, {}, { t: 10_000 }));
    for (let step = 0; step < 60; step++) {
      const d = devices[rand(3)];
      d.clock.t += 1 + rand(50);
      const id = "r" + rand(4);
      const op = rand(4);
      if (op === 0) await d.notes.put(id, { f: rand(100), g: rand(3) });
      else if (op === 1) await d.notes.update(id, { [["f", "g", "h"][rand(3)]]: rand(100) });
      else if (op === 2) await d.notes.delete(id);
      else await d.notes.update(id, { g: undefined });
      if (rand(5) === 0) await d.db.sync();
    }
    const order = seed % 2 ? [0, 1, 2, 0, 1, 2] : [2, 1, 0, 2, 1, 0];
    for (const i of order) await devices[i].db.sync();
    const seen = await Promise.all(devices.map((d) => shownAll(d)));
    assert.deepEqual(seen[1], seen[0], `seed ${seed}: b holds what a holds`);
    assert.deepEqual(seen[2], seen[0], `seed ${seed}: c holds what a holds`);
    for (const d of devices) await d.db.close();
  }
});

test("a batch is taken whole: on this device in one step, on another from one log, or not at all", async () => {
  const c = cloud();
  const a = await device(c, "a");
  const b = await device(c, "b");
  await a.db.batch((w) => {
    w.put("notes", "x", { v: 1 });
    w.put("tags", "t", { name: "home" });
    w.delete("notes", "y");
  });
  await a.db.sync();
  const logs = [...c.files.keys()].filter((p) => p.includes("/log/"));
  assert.equal(logs.length, 1, "one log carries the batch");
  await b.db.sync();
  assert.deepEqual(await b.notes.get("x"), { v: 1 });
  assert.deepEqual(await b.db.collection("tags").get("t"), { name: "home" });
  await assert.rejects(a.db.batch((w) => {
    w.put("notes", "z", { v: 1 });
    w.put("notes", "", { v: 2 });
  }), (e) => e.code === ErrorCode.InvalidParams);
  assert.equal(await a.notes.get("z"), null, "a batch refused wrote nothing");
  await a.db.close();
  await b.db.close();
});

test("a query by an index: equals on its first fields, a range or a prefix on the next, its order, a limit and a cursor", async () => {
  const c = cloud();
  const schema = { scores: { indexes: { byLevel: ["level", "points"], byName: ["name"] } } };
  const a = await device(c, "a", schema);
  const s = a.db.collection("scores");
  const rows = [["p1", 1, 50, "ann"], ["p2", 1, 70, "bob"], ["p3", 2, 10, "anna"], ["p4", 1, 70, "al"], ["p5", 2, 90, "cy"]];
  for (const [id, level, points, name] of rows) await s.put(id, { level, points, name });
  await s.put("p6", { level: 1, name: "no points" }); // lacks a field of byLevel: not in it
  await s.put("p7", { level: 1, points: [1], name: "a list" }); // a field that is no scalar: not in it
  const ids = (page) => page.records.map((r) => r.id);
  assert.deepEqual(ids(await s.query({ index: "byLevel", equals: [1] })), ["p1", "p2", "p4"], "points, then the id");
  assert.deepEqual(ids(await s.query({ index: "byLevel", equals: [1], order: "desc" })), ["p4", "p2", "p1"]);
  assert.deepEqual(ids(await s.query({ index: "byLevel", equals: [1], range: { gte: 60 } })), ["p2", "p4"]);
  assert.deepEqual(ids(await s.query({ index: "byLevel", equals: [1], range: { gt: 50, lt: 70 } })), []);
  assert.deepEqual(ids(await s.query({ index: "byLevel", range: { lte: 1 } })), ["p1", "p2", "p4"]);
  assert.deepEqual(ids(await s.query({ index: "byName", prefix: "an" })), ["p1", "p3"]);
  assert.deepEqual(ids(await s.query({ prefix: "p" , limit: 3 })), ["p1", "p2", "p3"], "by id without an index");
  // A cursor goes on where a page ended, in its order.
  const first = await s.query({ index: "byLevel", limit: 2 });
  assert.deepEqual(ids(first), ["p1", "p2"]);
  const second = await s.query({ index: "byLevel", limit: 2, after: first.next });
  assert.deepEqual(ids(second), ["p4", "p3"]);
  const third = await s.query({ index: "byLevel", limit: 2, after: second.next });
  assert.deepEqual(ids(third), ["p5"]);
  assert.equal(third.next, null);
  for (const bad of [{ index: "nope" }, { index: "byName", equals: ["a", "b"] }, { index: "byLevel", equals: [1], range: { gt: 1 }, prefix: "a" },
    { index: "byName", equals: ["ann"], range: { gt: "a" } }, { limit: 0 }, { limit: 1001 }, { after: "not a cursor" }, { equals: [1] }]) {
    await assert.rejects(s.query(bad), (e) => e.code === ErrorCode.InvalidParams, JSON.stringify(bad));
  }
  await a.db.close();
});

test("watch tells a query's records as this device or another changes them, and only when they changed", async () => {
  const c = cloud();
  const a = await device(c, "a");
  const b = await device(c, "b");
  const pages = [];
  const stop = b.notes.watch({}, (page) => pages.push(page.records.map((r) => [r.id, r.value])));
  assert.deepEqual(pages, [[]], "the records now");
  await b.notes.put("own", { v: 1 });
  assert.deepEqual(pages.at(-1), [["own", { v: 1 }]]);
  await b.db.collection("other").put("x", { v: 1 });
  assert.equal(pages.length, 2, "a write to another collection tells nothing");
  await a.notes.put("theirs", { v: 2 });
  await a.db.sync();
  await b.db.sync();
  assert.deepEqual(pages.at(-1), [["own", { v: 1 }], ["theirs", { v: 2 }]]);
  await b.db.sync();
  assert.equal(pages.length, 3, "nothing changed, nothing told");
  stop();
  await b.notes.put("after", { v: 3 });
  assert.equal(pages.length, 3);
  await a.db.close();
  await b.db.close();
});

test("another device's change comes by the folder's event, with no sync asked", async () => {
  const c = cloud();
  const a = await device(c, "a");
  const b = await device(c, "b");
  await a.notes.put("n", { v: 1 });
  await a.db.sync();
  const until = Date.now() + 3_000;
  while ((await b.notes.get("n")) === null && Date.now() < until) await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(await b.notes.get("n"), { v: 1 });
  await a.db.close();
  await b.db.close();
});

test("a snapshot folds the logs and removes what it holds; a new device starts from it", async () => {
  const c = cloud();
  const a = await device(c, "a", {}, { t: 1_000 });
  for (let i = 0; i <= DB_SNAP_LOGS; i++) {
    a.clock.t += 10;
    await a.notes.put("n" + i, { i });
    await a.db.sync(); // a log each
  }
  const paths = [...c.files.keys()];
  assert.equal(paths.filter((p) => p.includes("/snap/")).length, 1, "one snapshot once the logs passed the count");
  assert.equal(paths.filter((p) => p.includes("/log/")).length, 0, "the logs it holds are gone");
  const fresh = await device(c, "z");
  await fresh.db.sync();
  assert.equal((await shownAll(fresh)).length, DB_SNAP_LOGS + 1);
  assert.deepEqual(await fresh.notes.get("n7"), { i: 7 });
  // Written on after the snapshot: a log after it, read by whoever holds the snapshot.
  await a.notes.put("later", { v: 1 });
  await a.db.sync();
  await fresh.db.sync();
  assert.deepEqual(await fresh.notes.get("later"), { v: 1 });
  await a.db.close();
  await fresh.db.close();
});

test("a deletion's mark is folded away past its days, and a change stamped below the floor is passed by", async () => {
  const c = cloud();
  const a = await device(c, "a", {}, { t: 1_000 });
  const late = await device(c, "late", {}, { t: 1_000 });
  await a.notes.put("gone", { v: 1 });
  await a.notes.put("kept", { v: 1 });
  await a.db.sync();
  await late.db.sync();
  // A device away for long writes below what the others will fold.
  late.clock.t = 2_000;
  await late.notes.update("gone", { v: 2 });
  a.clock.t = 3_000;
  await a.notes.delete("gone");
  await a.db.sync();
  a.clock.t = 3_000 + (TOMBSTONE_DAYS + 1) * DAY;
  await a.db.compact();
  const snap = JSON.parse([...c.files].find(([p]) => p.includes("/snap/"))[1]);
  assert.ok(snap.floor > 3_000, "the snapshot names its floor");
  assert.deepEqual(snap.records.map((r) => r[1]).sort(), ["kept"], "the deletion's mark went with its record");
  await late.db.sync(); // the late write goes out now, stamped below the floor
  await a.db.sync();
  assert.equal(await a.notes.get("gone"), null, "the late write does not bring the record back");
  await a.db.close();
  await late.db.close();
});

test("a log is written again under its number with the same words, never others", async () => {
  const c = cloud();
  const a = await device(c, "a");
  await a.notes.put("first", { v: 1 });
  c.failNext();
  await assert.rejects(a.db.sync());
  await a.notes.put("second", { v: 2 });
  await a.db.sync();
  const logs = [...c.files].filter(([p]) => p.includes("/log/")).map(([p, text]) => [p.split("/").at(-1), JSON.parse(text).changes.map((ch) => ch.id)]);
  assert.deepEqual(logs.sort(), [["1", ["first"]], ["2", ["second"]]]);
  await a.db.close();
});

test("a gap in another device's logs is waited for: what is held is every log up to a number", async () => {
  const c = cloud();
  const a = await device(c, "a", {}, { t: 1_000 });
  const b = await device(c, "b");
  for (const id of ["x", "y", "z"]) {
    a.clock.t += 10;
    await a.notes.put(id, { v: id });
    await a.db.sync();
  }
  const second = [...c.files.keys()].find((p) => p.endsWith("/2"));
  const text = c.files.get(second);
  c.files.delete(second); // not here yet
  await b.db.sync();
  assert.deepEqual((await shownAll(b)).map((r) => r.id), ["x"], "the log after the gap waits for it");
  c.files.set(second, text);
  await b.db.sync();
  assert.deepEqual((await shownAll(b)).map((r) => r.id), ["x", "y", "z"]);
  await a.db.close();
  await b.db.close();
});

test("a snapshot made over a gap removes only the logs it holds every one of", async () => {
  const c = cloud();
  const a = await device(c, "a", {}, { t: 1_000 });
  const b = await device(c, "b");
  for (const id of ["x", "y", "z"]) {
    a.clock.t += 10;
    await a.notes.put(id, { v: id });
    await a.db.sync();
  }
  const aDevice = [...c.files.keys()].find((p) => p.endsWith("/1")).split("/").at(-2);
  const second = `.db/main/log/${aDevice}/2`;
  const text = c.files.get(second);
  c.files.delete(second);
  await b.db.compact();
  assert.ok(c.files.has(`.db/main/log/${aDevice}/3`), "the log after the gap is no snapshot's yet");
  assert.ok(!c.files.has(`.db/main/log/${aDevice}/1`), "the log it holds went into the snapshot");
  c.files.set(second, text);
  const fresh = await device(c, "fresh");
  await fresh.db.sync();
  assert.deepEqual((await shownAll(fresh)).map((r) => r.id), ["x", "y", "z"]);
  await a.db.close();
  await b.db.close();
  await fresh.db.close();
});

test("what another device wrote is read as any input: a log that does not read is passed by", async () => {
  const c = cloud();
  const b = await device(c, "b");
  const dev = "0123456789abcdef";
  const stamp = (ms) => ms.toString(16).padStart(12, "0") + "0000" + dev;
  c.files.set(`.db/main/log/${dev}/1`, "not json {");
  c.files.set(`.db/main/log/${dev}/2`, JSON.stringify({ v: 1, changes: [
    { c: "notes", id: "ok", s: stamp(5), set: { v: 1 } },
    { c: "notes", id: "bad-stamp", s: "zz", set: { v: 1 } },
    { c: "notes", id: "proto", s: stamp(6), set: JSON.parse('{"__proto__": {"polluted": true}}') },
    { c: "no such collection!", id: "x", s: stamp(7), set: { v: 1 } },
    { c: "notes", id: "nothing", },
    { c: "notes", id: "unset-without-stamp", unset: ["a"] },
  ] }));
  c.files.set(`.db/main/log/${dev}/3`, JSON.stringify({ v: 2, changes: [{ c: "notes", id: "future", s: stamp(8), set: { v: 1 } }] }));
  c.files.set(`.db/main/log/nothex/1`, JSON.stringify({ v: 1, changes: [{ c: "notes", id: "nothex", s: stamp(9), set: { v: 1 } }] }));
  await b.db.sync();
  assert.deepEqual((await shownAll(b)).map((r) => r.id), ["ok"]);
  assert.equal({}.polluted, undefined, "no prototype was written");
  assert.deepEqual(b.errors, []);
  await b.db.close();
});

test("the page's own store keeps it: reopened, the database is as it was, and what had not gone goes", async () => {
  const c = cloud();
  const store = memoryStore();
  const a = await device(c, "a", {}, { t: 1_000 }, store);
  await a.notes.put("n", { v: 1 });
  c.failNext(5);
  await assert.rejects(a.db.sync());
  await a.db.close().catch(() => {});
  c.failNext(0);
  const again = await device(c, "a", {}, { t: 2_000 }, store);
  assert.deepEqual(await again.notes.get("n"), { v: 1 }, "answered from the device at once");
  await again.db.sync();
  const b = await device(c, "b");
  await b.db.sync();
  assert.deepEqual(await b.notes.get("n"), { v: 1 }, "the change that had not gone went at the next open");
  await again.db.close();
  await b.db.close();
});

test("outside a wallet the database is this device's alone: told once, never tried again", async () => {
  delete globalThis.saltix;
  _reset();
  const errors = [];
  const db = await GrainDb.open("solo", {}, { store: memoryStore(), onError: (e) => errors.push(e) });
  await db.collection("notes").put("n", { v: 1 });
  await assert.rejects(db.sync(), (e) => e.code === ErrorCode.NoWallet);
  await new Promise((r) => setTimeout(r, 50));
  assert.deepEqual(errors.map((e) => e.code), [ErrorCode.NoWallet], "told once");
  assert.deepEqual(await db.collection("notes").get("n"), { v: 1 });
  await db.close();
});

test("a record is an object of at most 256 KiB of JSON, its id 1 to 128 bytes, its collection a short word", async () => {
  const c = cloud();
  const a = await device(c, "a");
  const refused = (p) => assert.rejects(p, (e) => e instanceof GrainError && e.code === ErrorCode.InvalidParams);
  await refused(a.notes.put("", { v: 1 }));
  await refused(a.notes.put("я".repeat(65), { v: 1 }));
  await a.notes.put("я".repeat(64), { v: 1 });
  await refused(a.notes.put("x\u0000y", { v: 1 }));
  await refused(a.notes.put("n", [1, 2]));
  await refused(a.notes.put("n", "text"));
  await refused(a.notes.put("n", JSON.parse('{"__proto__": 1}')));
  await refused(a.notes.put("n", { big: "x".repeat(DB_RECORD_MAX) }));
  await a.notes.put("n", { big: "x".repeat(DB_RECORD_MAX - 20) });
  const cyclic = {};
  cyclic.self = cyclic;
  await refused(a.notes.put("n", cyclic));
  assert.throws(() => a.db.collection("no spaces"), GrainError);
  await refused(GrainDb.open("../escape", {}, { store: memoryStore(), files: c.view("x") }));
  await refused(GrainDb.open("main", { notes: { indexes: { empty: [] } } }, { store: memoryStore(), files: c.view("x") }));
  await a.db.close();
});
