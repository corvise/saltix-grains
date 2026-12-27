// The wallet's bridge rules as Saltix applies them (saltix-wallet GrainBridge.kt, GrainContainer.kt, GrainStorage.kt,
// SealedSite.kt), which the simulator plays by: a tap before a payment, the chat, the app's page and the first asks;
// the manifest's permissions; the team for the app's page; rate limits per known method only; 64 KiB per answer and
// event; storage's bounds; a sealed grain's origin and Content-Security-Policy.
import test from "node:test";
import assert from "node:assert/strict";
import {
  BRIDGE_METHODS, BRIDGE_MESSAGE_MAX, BridgeLimiter, DEFAULT_BRIDGE_RATE, BRIDGE_RATES, USER_ACTIVATION_MS, STORAGE_MAX_GRAIN_BYTES,
  STORAGE_MAX_KEY_BYTES, STORAGE_MAX_VALUE_BYTES, bridgeAnswer, bridgeEvent, devPageUrl, manageRule, permissionRule, storageRule,
  tapRule, RULES_BRIDGE, FILE_MAX_BYTES, FILES_UNASKED, FILE_ALLOWANCES, FILE_PIECE_MAX, FILE_WRITE_HEAD, FILES_PATH, CLOUD_PATH, NOTHING_AT_PATH,
  STORAGE_FULL, fileNameRefusal, filePath, filePutRule, fileMoveRule, readWritePiece, writePieceRule, filesUrl, AppFolder, DevFiles, byteRange,
  FILES_PAGE, FILE_WRITE_IDLE_MS, DEV_FILES, DEV_PIECE, DEV_PICKED, DEV_PLACE, filePathRefusal, nameCharRefused,
} from "../dist/rules.js";
import { goldenVectors } from "../../../scripts/vectors.mjs";
import { MAX_RELAY_PAYLOAD } from "../dist/index.js";

test("a payment, the chat and the app's page need a tap; the address and notifications ask only from one", () => {
  for (const method of ["grain_pay", "grain_chat_open", "grain_manage_open"]) {
    assert.deepEqual(tapRule(method, { tapped: true, consented: false }), { go: true, ask: false }, method);
    const refused = tapRule(method, { tapped: false, consented: true });
    assert.equal(refused.refuse, 4100, method);
    assert.match(refused.message, /tap of the user/);
  }
  assert.deepEqual(tapRule("grain_requestAddress", { tapped: false, consented: true }), { go: true, ask: false }, "shared on the sheet");
  assert.deepEqual(tapRule("grain_requestAddress", { tapped: true, consented: false }), { go: true, ask: true });
  assert.deepEqual(tapRule("grain_requestAddress", { tapped: false, consented: false }),
    { refuse: 4001, message: "the user has not shared the address: ask from a tap" });
  assert.deepEqual(tapRule("grain_notifications_allow", { tapped: false, consented: true }), { answer: { allowed: true } });
  assert.deepEqual(tapRule("grain_notifications_allow", { tapped: false, consented: false }), { answer: { allowed: false } }, "never asked without a tap");
  assert.deepEqual(tapRule("grain_notifications_allow", { tapped: true, consented: false }), { go: true, ask: true });
  assert.deepEqual(tapRule("grain_login", { tapped: false, consented: false }), { go: true, ask: true }, "a sign-in asks once, tap or not");
  assert.deepEqual(tapRule("grain_storage_get", { tapped: false, consented: false }), { go: true, ask: false });
  assert.equal(USER_ACTIVATION_MS, 5_000);
});

test("what the manifest does not ask for is refused, and the app's page is for its team", () => {
  assert.deepEqual(permissionRule("grain_storage_set", 0), { refuse: 4100, message: "the manifest does not ask for this" });
  assert.equal(permissionRule("grain_storage_set", 1), null);
  assert.equal(permissionRule("grain_relay_send", 1)?.refuse, 4100);
  assert.equal(permissionRule("grain_relay_send", 2), null);
  assert.equal(permissionRule("grain_notifications_allow", 3)?.refuse, 4100);
  assert.equal(permissionRule("grain_requestAddress", 63)?.message, "the manifest does not ask for the address");
  assert.equal(permissionRule("grain_requestAddress", 64), null);
  assert.equal(permissionRule("grain_info", 0), null);
  assert.equal(manageRule(true), null);
  assert.deepEqual(manageRule(false), { refuse: 4100, message: "the app's page is for its team" });
  assert.deepEqual(manageRule(null), { refuse: 5000, message: "the wallet cannot read the app's team now" });
});

test("rate limits keep a bucket per known method only, and refuse past the burst", () => {
  const limiter = new BridgeLimiter();
  for (let i = 0; i < 1000; i++) assert.equal(limiter.take(`grain_made_up_${i}`, 0), "unsupported");
  assert.equal(limiter.size, 0, "an arbitrary name makes no bucket");
  assert.deepEqual(BRIDGE_RATES.grain_pay, [0.5, 1]);
  assert.deepEqual(DEFAULT_BRIDGE_RATE, [20, 40]);
  assert.equal(limiter.take("grain_pay", 0), "ok");
  assert.equal(limiter.take("grain_pay", 1), "rate_limited");
  assert.equal(limiter.take("grain_pay", 2_001), "ok", "half a request a second");
  for (let i = 0; i < 40; i++) assert.equal(limiter.take("grain_info", 10), "ok");
  assert.equal(limiter.take("grain_info", 10), "rate_limited");
  assert.equal(limiter.size, 2);
  assert.ok(BRIDGE_METHODS.includes("grain_manage_open") && BRIDGE_METHODS.includes("grain_permissions") && BRIDGE_METHODS.length === 34,
    String(BRIDGE_METHODS.length));
  for (const m of Object.keys(BRIDGE_RATES)) assert.ok(BRIDGE_METHODS.includes(m), m);
});

test("an answer or an event over 64 KiB is not the page's: the answer becomes an error, the event is dropped", () => {
  assert.equal(BRIDGE_MESSAGE_MAX, 65_536);
  const small = bridgeAnswer(7, { result: { value: "x" } });
  assert.deepEqual(JSON.parse(small), { result: { value: "x" }, id: 7 });
  // A stored value of 60 KiB of quotes is twice as long as JSON: Saltix cannot answer it.
  const big = JSON.parse(bridgeAnswer(8, { result: { value: '"'.repeat(STORAGE_MAX_VALUE_BYTES) } }));
  assert.deepEqual(big, { id: 8, error: { code: 5000, message: "the answer is over 64 KiB" } });
  // A relay frame of the most a page may send arrives as hex twice its size: over the limit, so dropped.
  assert.equal(bridgeEvent("relay", { from: "dsalt1q", payload: "ab".repeat(MAX_RELAY_PAYLOAD) }), null);
  assert.ok(bridgeEvent("relay", { from: "dsalt1q", payload: "ab".repeat(32_000) }));
  assert.equal(bridgeEvent("relay", { from: "dsalt1q", payload: "ab".repeat(33_000) }), null);
});

test("storage takes keys of 1 to 128 bytes without U+0000, values of at most 60 KiB, 1 MiB a grain", () => {
  assert.equal(STORAGE_MAX_KEY_BYTES, 128);
  assert.equal(STORAGE_MAX_GRAIN_BYTES, 1 << 20);
  const kept = new Map([["a", "b".repeat(1000)]]);
  assert.equal(storageRule("set", { key: "score", value: "12" }, kept), null);
  for (const key of ["", "k".repeat(129), "a\u0000b", 7, undefined]) {
    assert.equal(storageRule("get", { key }, kept)?.refuse, -32602, String(key));
  }
  assert.equal(storageRule("get", { key: "й".repeat(64) }, kept), null, "128 bytes of UTF-8");
  assert.equal(storageRule("set", { key: "k", value: 5 }, kept)?.refuse, -32602);
  assert.equal(storageRule("set", { key: "k", value: "v".repeat(STORAGE_MAX_VALUE_BYTES + 1) }, kept)?.refuse, -32602);
  const full = new Map(Array.from({ length: 17 }, (_, i) => [`k${i}`, "v".repeat(STORAGE_MAX_VALUE_BYTES)]));
  assert.deepEqual(storageRule("set", { key: "more", value: "v".repeat(10_000) }, full), { refuse: 4100, message: "the grain's storage holds at most 1 MiB" });
  assert.equal(storageRule("set", { key: "k0", value: "short" }, full), null, "a smaller value under a key it holds");
});

test("a development wallet opens a sealed grain's start page from the bundle's root, never beside the manifest", () => {
  // grain dev serves public/ (the bundle's files) at the root of its origin and the manifest at /.well-known/: the start
  // page resolved against the manifest's own URL was /.well-known/index.html, a 404 (what an agent met after publishing).
  const manifest = "http://localhost:8097/.well-known/saltix-grain";
  const sealed = (start) => ({ sealed: { bundle: "ab".repeat(32), size: 1, sources: [], start, connect: [] } });
  assert.equal(devPageUrl(sealed("index.html"), manifest), "http://localhost:8097/index.html");
  assert.equal(devPageUrl(sealed("game/start.html"), manifest), "http://localhost:8097/game/start.html");
  assert.equal(devPageUrl(sealed("/index.html"), "http://10.0.2.2:8090/.well-known/saltix-grain"), "http://10.0.2.2:8090/index.html");
  // A hosted grain opens where it says; a chat-only grain has no page.
  assert.equal(devPageUrl({ hosted: { url: "http://localhost:8097/app/", origins: ["http://localhost:8097"] } }, manifest), "http://localhost:8097/app/");
  assert.equal(devPageUrl({ chat: {} }, manifest), null);
});

// ── Files: the app's folder of the person's cloud (Saltix 65-cloud §7; bridge 5) ──

test("a name of the app's folder is a name of an entry, by the reasons Saltix's reader gives", () => {
  assert.equal(RULES_BRIDGE, 5);
  for (const ok of ["notes.txt", "Фото 2026.jpg", ".db", "a".repeat(255), "ä", "日本語", "a b", "-", "..."]) assert.equal(fileNameRefusal(ok), null, ok);
  assert.equal(fileNameRefusal(""), "empty");
  assert.equal(fileNameRefusal("a".repeat(256)), "long", "256 bytes");
  assert.equal(fileNameRefusal("я".repeat(128)), "long", "128 letters of two bytes each");
  assert.equal(fileNameRefusal("я".repeat(127)), null);
  assert.equal(fileNameRefusal("."), "dots");
  assert.equal(fileNameRefusal(".."), "dots");
  assert.equal(fileNameRefusal("a/b"), "slash");
  assert.equal(fileNameRefusal("a\\b"), "slash");
  assert.equal(fileNameRefusal("a\u0308"), "nfc", "a and a combining diaeresis: NFC makes one letter of them");
  for (const c of ["\u0000", "\n", "\u007f", "\u200b", "\u200d", "\ufeff", "\u2028", "\u2029", "\u00ad"]) {
    assert.equal(fileNameRefusal(`a${c}b`), "char", JSON.stringify(c));
  }
});

test("a name and a path say what the chain's formats say of them, in vectors/cloud-names-v1.json", () => {
  const v = goldenVectors("cloud-names-v1.json");
  assert.equal(v.version, 1);
  for (const { name, refused } of v.names) assert.equal(fileNameRefusal(name), refused, JSON.stringify(name).slice(0, 40));
  for (const { path, refused } of v.paths) assert.equal(filePathRefusal(path), refused, JSON.stringify(path).slice(0, 40));
  // The text rule's list is fixed: a format character a newer Unicode added is refused, one it never was is not.
  assert.equal(nameCharRefused(0x0890), true);
  assert.equal(nameCharRefused(0x13438), true);
  assert.equal(nameCharRefused(0x0041), false);
});

test("a path is 1 to 16 names of at most 1 024 bytes, joined by a slash", () => {
  assert.deepEqual(filePath("photos/2026/sea.jpg"), { names: ["photos", "2026", "sea.jpg"] });
  assert.deepEqual(filePath(".db/main/log/0123456789abcdef/1"), { names: [".db", "main", "log", "0123456789abcdef", "1"] });
  for (const bad of [undefined, 7, "", "/a", "a/", "a//b", "a/./b", "a/../b", "a".repeat(1025), Array(17).fill("a").join("/")]) {
    const r = filePath(bad);
    assert.equal(r.refuse, -32602, JSON.stringify(bad)?.slice(0, 40));
  }
  assert.deepEqual(filePath(Array(16).fill("a").join("/")).names.length, 16);
  assert.ok("names" in filePath("a".repeat(255) + "/" + "b".repeat(255) + "/" + "c".repeat(255) + "/" + "d".repeat(255)), "1 023 bytes");
  assert.equal(filesUrl("photos/a b/#1?.jpg"), FILES_PATH + "photos/a%20b/%231%3F.jpg");
  assert.equal(FILES_PATH, "/.well-known/saltix-files/");
  assert.equal(CLOUD_PATH, "/.well-known/saltix-cloud/");
});

test("a write is judged by its path, its size and type, the app's allowance and the person's storage", () => {
  const room = { used: 10, allowance: FILES_UNASKED, free: 1_000 };
  assert.equal(FILES_UNASKED, 100 * 1024 * 1024);
  assert.deepEqual(FILE_ALLOWANCES, [1, 2, 5].map((g) => g * 1024 ** 3));
  assert.equal(filePutRule({ path: "a.txt", size: 5, type: "text/plain" }, room), null);
  assert.equal(filePutRule({ path: "a.txt", size: 5 }, room), null, "a type is the wallet's to guess where none is given");
  assert.equal(filePutRule({ path: "a/", size: 5 }, room).refuse, -32602);
  for (const size of [0, -1, 1.5, "5", FILE_MAX_BYTES + 1, Number.MAX_SAFE_INTEGER + 2]) assert.equal(filePutRule({ path: "a", size }, room)?.refuse, -32602, String(size));
  for (const type of ["text", "text/plain; charset=utf-8", "/x", "a".repeat(120) + "/plainxx", 5]) assert.equal(filePutRule({ path: "a", size: 1, type }, room)?.refuse, -32602, String(type));
  // Past the app's allowance: 4100, with what it would take more.
  const over = filePutRule({ path: "big", size: FILES_UNASKED }, { used: 10, allowance: FILES_UNASKED, free: FILE_MAX_BYTES });
  assert.equal(over.refuse, 4100);
  assert.equal(over.needs, 10);
  // A file written over counts what it held: the same size again fits.
  assert.equal(filePutRule({ path: "big", size: FILES_UNASKED }, { used: FILES_UNASKED, allowance: FILES_UNASKED, free: 0 }, FILES_UNASKED), null);
  // Past the person's storage: 4507, whatever the allowance.
  assert.equal(filePutRule({ path: "a", size: 1_001 }, room).refuse, STORAGE_FULL);
  assert.equal(STORAGE_FULL, 4507);
  assert.equal(NOTHING_AT_PATH, 4404);
});

test("a move is two paths, never an entry into itself", () => {
  assert.equal(fileMoveRule({ from: "a/b", to: "c/b" }), null);
  assert.equal(fileMoveRule({ from: "a", to: "ab" }), null, "a sibling whose name begins alike");
  assert.equal(fileMoveRule({ from: "a", to: "a" }).refuse, -32602);
  assert.equal(fileMoveRule({ from: "a", to: "a/b" }).refuse, -32602);
  assert.equal(fileMoveRule({ from: "a", to: "" }).refuse, -32602);
  assert.equal(fileMoveRule({ to: "b" }).refuse, -32602);
});

test("a write's piece is its head and 1 byte to 1 MiB, in order, within the file", () => {
  const write = "00112233445566778899aabbccddeeff";
  const piece = (offset, bytes) => {
    const out = new Uint8Array(FILE_WRITE_HEAD + bytes.length);
    for (let i = 0; i < 16; i++) out[i] = parseInt(write.slice(2 * i, 2 * i + 2), 16);
    new DataView(out.buffer).setBigUint64(16, BigInt(offset));
    out.set(bytes, FILE_WRITE_HEAD);
    return out;
  };
  // Read through a pooled Buffer too: a reader reads its own view, never the pool's start.
  const pooled = Buffer.concat([Buffer.from([9, 9, 9]), Buffer.from(piece(5, new Uint8Array([1, 2, 3])))]).subarray(3);
  for (const message of [piece(5, new Uint8Array([1, 2, 3])), new Uint8Array(pooled)]) {
    const read = readWritePiece(message);
    assert.equal(read.write, write);
    assert.equal(read.offset, 5);
    assert.deepEqual([...read.bytes], [1, 2, 3]);
  }
  const fromPool = readWritePiece(pooled);
  assert.equal(fromPool.offset, 5, "a Buffer of the pool read from its own place");
  assert.equal(readWritePiece(piece(0, new Uint8Array(0))).refuse, -32602, "no bytes");
  assert.equal(readWritePiece(piece(0, new Uint8Array(FILE_PIECE_MAX + 1))).refuse, -32602, "past 1 MiB");
  assert.equal(readWritePiece(piece(0, new Uint8Array(FILE_PIECE_MAX))).bytes.length, FILE_PIECE_MAX);
  assert.equal(readWritePiece(new Uint8Array(10)).refuse, -32602, "no head");
  assert.match(readWritePiece(piece(2 ** 40, new Uint8Array(1))).message, /past any file/, "an offset past any file");
  assert.equal(readWritePiece(piece(FILE_MAX_BYTES, new Uint8Array(1))).offset, FILE_MAX_BYTES, "the reader leaves the size to the write");
  const open = { size: 10, next: 4 };
  assert.equal(writePieceRule(open, { write, offset: 4, bytes: new Uint8Array(6) }), null);
  assert.match(writePieceRule(open, { write, offset: 5, bytes: new Uint8Array(1) }).message, /out of order/);
  assert.match(writePieceRule(open, { write, offset: 3, bytes: new Uint8Array(1) }).message, /out of order/);
  assert.match(writePieceRule(open, { write, offset: 4, bytes: new Uint8Array(7) }).message, /past the file/);
  assert.match(writePieceRule(undefined, { write, offset: 0, bytes: new Uint8Array(1) }).message, /no such write/);
});

test("the files' methods need the storage permission, a picker and an allowance a tap", () => {
  for (const method of ["grain_files_list", "grain_files_put", "grain_files_pick", "grain_files_get", "grain_files_move", "grain_files_remove", "grain_files_usage", "grain_files_allow"]) {
    assert.ok(BRIDGE_METHODS.includes(method), method);
    assert.equal(permissionRule(method, 0)?.refuse, 4100, method);
    assert.equal(permissionRule(method, 1), null, method);
  }
  assert.equal(permissionRule("grain_cloud_pick", 0), null, "what the person picks is theirs to hand: no permission");
  for (const method of ["grain_files_pick", "grain_cloud_pick", "grain_files_allow"]) {
    assert.deepEqual(tapRule(method, { tapped: true, consented: false }), { go: true, ask: true }, method);
    assert.equal(tapRule(method, { tapped: false, consented: true }).refuse, 4100, method);
  }
  assert.deepEqual(tapRule("grain_files_put", { tapped: false, consented: false }), { go: true, ask: false });
  assert.deepEqual(BRIDGE_RATES.grain_files_put, [10, 20]);
  assert.deepEqual(BRIDGE_RATES.grain_cloud_pick, [0.5, 1]);
});

/** A write's piece as a page posts it. */
function pieceOf(write, offset, bytes) {
  const out = new Uint8Array(FILE_WRITE_HEAD + bytes.length);
  for (let i = 0; i < 16; i++) out[i] = parseInt(write.slice(2 * i, 2 * i + 2), 16);
  new DataView(out.buffer).setBigUint64(16, BigInt(offset));
  out.set(bytes, FILE_WRITE_HEAD);
  return out;
}

test("the app's folder as the wallet keeps it: a write stands at its last piece, its folders made", () => {
  const folder = new AppFolder(() => 10_000);
  const { write } = folder.put({ path: "photos/2026/sea.raw", size: 5, type: "image/x-raw" }, 0);
  assert.match(write, /^[0-9a-f]{32}$/);
  assert.equal(folder.read("photos/2026/sea.raw"), null, "nothing stands before its last piece");
  assert.deepEqual(folder.piece(pieceOf(write, 0, new Uint8Array([1, 2])), 1), { path: "photos/2026/sea.raw", done: false });
  assert.equal(folder.piece(pieceOf(write, 0, new Uint8Array([1])), 2).refuse, -32602, "a piece out of order ends its write");
  assert.equal(folder.piece(pieceOf(write, 2, new Uint8Array([3, 4, 5])), 3).refuse, -32602, "the write is ended");
  const again = folder.put({ path: "photos/2026/sea.raw", size: 5, type: "image/x-raw" }, 4).write;
  folder.piece(pieceOf(again, 0, new Uint8Array([1, 2])), 5);
  assert.deepEqual(folder.piece(pieceOf(again, 2, new Uint8Array([3, 4, 5])), 6), { path: "photos/2026/sea.raw", done: true });
  assert.deepEqual([...folder.read("photos/2026/sea.raw").bytes], [1, 2, 3, 4, 5]);
  assert.deepEqual(folder.list({}).files.map((f) => [f.path, f.kind]), [["photos", "folder"]]);
  assert.deepEqual(folder.list({ path: "photos/2026" }).files.map((f) => [f.path, f.size, f.type]), [["photos/2026/sea.raw", 5, "image/x-raw"]]);
  assert.equal(folder.list({ path: "nowhere" }).refuse, NOTHING_AT_PATH);
  assert.equal(folder.put({ path: "photos", size: 1 }, 7).refuse, -32602, "a folder stands there");
  assert.equal(folder.put({ path: "photos/2026/sea.raw/x", size: 1 }, 7).refuse, -32602, "a file stands where a folder would");
  assert.deepEqual(folder.usage(), { used: 5, allowance: FILES_UNASKED, room: 10_000 });
});

test("a listing comes a page at a time, a write left alone is ended, and the allowance is the person's", () => {
  const folder = new AppFolder(() => FILE_MAX_BYTES);
  for (let i = 0; i < FILES_PAGE + 3; i++) folder.place(`n${String(i).padStart(4, "0")}`, new Uint8Array([i % 256]), "text/plain", 0);
  const first = folder.list({});
  assert.equal(first.files.length, FILES_PAGE);
  const second = folder.list({ after: first.next });
  assert.deepEqual(second.files.map((f) => f.path), ["n0256", "n0257", "n0258"]);
  assert.equal(second.next, null);
  const { write } = folder.put({ path: "slow", size: 2 }, 0);
  folder.piece(pieceOf(write, 0, new Uint8Array([1])), 1);
  assert.equal(folder.piece(pieceOf(write, 1, new Uint8Array([2])), 1 + FILE_WRITE_IDLE_MS + 1).refuse, -32602, "ended after ten minutes of nothing");
  const big = folder.put({ path: "big", size: FILES_UNASKED }, 0);
  assert.equal(big.refuse, 4100);
  assert.ok(big.needs > 0);
  assert.equal(folder.allow(FILE_ALLOWANCES[0]).allowance, FILE_ALLOWANCES[0]);
  assert.ok("write" in folder.put({ path: "big", size: FILES_UNASKED }, 0));
  assert.equal(folder.allow(FILE_ALLOWANCES[0] / 2).allowance, FILE_ALLOWANCES[0], "an allowance is never made smaller by asking");
  assert.equal(folder.allow("all").allowance, folder.used + FILE_MAX_BYTES);
});

test("a write counts from its opening until it ends", () => {
  const folder = new AppFolder(() => FILE_MAX_BYTES);
  const half = FILES_UNASKED / 2;
  const { write } = folder.put({ path: "a", size: half }, 0);
  assert.equal(folder.usage().room, half);
  assert.ok("write" in folder.put({ path: "b", size: half }, 0));
  assert.deepEqual(folder.usage(), { used: 0, allowance: FILES_UNASKED, room: 0 });
  assert.equal(folder.put({ path: "c", size: 1 }, 0).needs, 1, "of several opened at once none passes as the only one");
  assert.ok("write" in folder.put({ path: "a", size: half }, 0), "one more at the same path is one file in the end");
  assert.equal(folder.usage().room, 0);
  assert.equal(folder.piece(pieceOf(write, 5, new Uint8Array([1])), 0).refuse, -32602);
  assert.ok("write" in folder.put({ path: "c", size: 1 }, FILE_WRITE_IDLE_MS + 1), "left alone, they are ended");
  const little = new AppFolder(() => 100);
  little.put({ path: "d", size: 60 }, 0);
  assert.equal(little.put({ path: "e", size: 41 }, 0).refuse, STORAGE_FULL);
  assert.ok("write" in little.put({ path: "e", size: 40 }, 0));
});

test("a move takes an entry with what it holds; a removal is for good", () => {
  const folder = new AppFolder();
  folder.place("a/b/c.txt", new Uint8Array([1]), "text/plain", 0);
  folder.place("a/d.txt", new Uint8Array([2]), "text/plain", 0);
  folder.place("e/f.txt", new Uint8Array([3]), "text/plain", 0);
  assert.equal(folder.move({ from: "a/b", to: "e/b" }, 5), null);
  assert.deepEqual([...folder.read("e/b/c.txt").bytes], [1]);
  assert.equal(folder.read("a/b/c.txt"), null);
  assert.equal(folder.move({ from: "a/d.txt", to: "e/f.txt" }, 6).refuse, -32602, "something stands there");
  assert.equal(folder.move({ from: "a/d.txt", to: "nowhere/d.txt" }, 6).refuse, NOTHING_AT_PATH);
  assert.equal(folder.move({ from: "gone", to: "x" }, 6).refuse, NOTHING_AT_PATH);
  assert.equal(folder.move({ from: "e", to: "e/inside" }, 6).refuse, -32602);
  assert.deepEqual(folder.get({ path: "e/b/c.txt" }), { here: true });
  assert.equal(folder.remove({ path: "e" }), null);
  assert.equal(folder.get({ path: "e/b/c.txt" }).refuse, NOTHING_AT_PATH);
  assert.equal(folder.remove({ path: "e" }).refuse, NOTHING_AT_PATH);
  assert.equal(folder.used, 1);
});

test("a development server's cloud: the methods, a piece, a picked file, and the reserved paths with a range", async () => {
  const files = new DevFiles();
  const ask = (method, params) => JSON.parse(files.answer({ method: "POST", url: DEV_FILES, body: new TextEncoder().encode(JSON.stringify({ method, params })) }, 0).body);
  const { result: { write } } = ask("grain_files_put", { path: "docs/a b.txt", size: 11, type: "text/plain" });
  const piece = files.answer({ method: "POST", url: DEV_PIECE, body: pieceOf(write, 0, new TextEncoder().encode("hello world")) }, 1);
  assert.deepEqual(JSON.parse(piece.body), { result: { path: "docs/a b.txt", done: true } });
  const whole = files.answer({ method: "GET", url: "/.well-known/saltix-files/docs/a%20b.txt" }, 2);
  assert.equal(whole.status, 200);
  assert.equal(whole.headers["content-type"], "text/plain");
  assert.equal(new TextDecoder().decode(whole.body), "hello world");
  const part = files.answer({ method: "GET", url: "/.well-known/saltix-files/docs/a%20b.txt", range: "bytes=6-" }, 2);
  assert.equal(part.status, 206);
  assert.equal(part.headers["content-range"], "bytes 6-10/11");
  assert.equal(new TextDecoder().decode(part.body), "world");
  assert.equal(files.answer({ method: "GET", url: "/.well-known/saltix-files/none" }, 2).status, 404);
  assert.equal(files.answer({ method: "GET", url: "/.well-known/saltix-files/%E0%A4%A" }, 2).status, 404, "a path that does not decode");
  assert.equal(files.answer({ method: "GET", url: "/index.html" }, 2), null, "any other path is the server's own");
  assert.deepEqual(ask("grain_files_get", { path: "docs/a b.txt" }), { result: { here: true } });
  assert.deepEqual(ask("grain_files_usage", {}).result.used, 11);
  assert.equal(ask("grain_nothing", {}).error.code, 4200);
  const over = ask("grain_files_put", { path: "big", size: FILES_UNASKED });
  assert.equal(over.error.code, 4100);
  assert.ok(over.error.data.needs > 0, "what it would take more goes with the refusal");
  const placed = JSON.parse(files.answer({ method: "POST", url: `${DEV_PLACE}?path=in%2Fp.png&type=image%2Fpng`, body: new Uint8Array([1, 2]) }, 3).body);
  assert.equal(placed.result.path, "in/p.png");
  const token = JSON.parse(files.answer({ method: "POST", url: `${DEV_PICKED}?type=application%2Fpdf`, body: new Uint8Array([9]) }, 3).body).result.token;
  const read = files.answer({ method: "GET", url: `/.well-known/saltix-cloud/${token}` }, 3);
  assert.equal(read.headers["content-type"], "application/pdf");
  assert.deepEqual([...read.body], [9]);
  assert.equal(files.answer({ method: "GET", url: "/.well-known/saltix-cloud/nope" }, 3).status, 404);
});

test("a range header is one span of the file, or none the wallet serves", () => {
  assert.deepEqual(byteRange("bytes=0-4", 10), { start: 0, end: 4 });
  assert.deepEqual(byteRange("bytes=5-", 10), { start: 5, end: 9 });
  assert.deepEqual(byteRange("bytes=-3", 10), { start: 7, end: 9 });
  assert.deepEqual(byteRange("bytes=8-100", 10), { start: 8, end: 9 });
  for (const none of [null, "", "bytes=-", "bytes=10-", "bytes=5-4", "items=0-1", "bytes=0-1,3-4", "bytes=-0"]) assert.equal(byteRange(none, 10), null, String(none));
});
