// The app's folder of the person's cloud as a page asks for it (Saltix 65-cloud §7; bridge 5): what `grain.files` and
// `grain.cloud` send the wallet, a write's pieces in order, a path in NFC, and the simulator's binary messages read by
// the wallet's own rule.
import test from "node:test";
import assert from "node:assert/strict";
import { grain, GrainError, ErrorCode, FILES_BRIDGE, filePath, fileUrl, _reset } from "../dist/index.js";
import { readWritePiece, FILE_PIECE_MAX, filePath as walletPath } from "../dist/rules.js";

function wallet(answer, { write = true } = {}) {
  const sent = [];
  const pieces = [];
  globalThis.saltix = {
    isGrain: true,
    request: async (args) => { sent.push(args); return answer(args); },
    on: () => {},
    off: () => {},
    ...(write ? { write: async (w, offset, bytes) => { pieces.push({ write: w, offset, bytes: new Uint8Array(bytes) }); } } : {}),
  };
  _reset();
  return { sent, pieces };
}

test("a file is written in pieces of 1 MiB, in order, after the wallet opened its write", async () => {
  assert.equal(FILES_BRIDGE, 5);
  const { sent, pieces } = wallet(({ method }) => (method === "grain_files_put" ? { write: "ab".repeat(16) } : null));
  const data = new Uint8Array(FILE_PIECE_MAX * 2 + 5).map((_, i) => i % 251);
  const progress = [];
  await grain.files.put("photos/sea.raw", data, { onProgress: (done, total) => progress.push([done, total]) });
  assert.deepEqual(sent, [{ method: "grain_files_put", params: { path: "photos/sea.raw", size: data.length, type: "application/octet-stream" } }]);
  assert.deepEqual(pieces.map((p) => [p.write, p.offset, p.bytes.length]), [
    ["ab".repeat(16), 0, FILE_PIECE_MAX], ["ab".repeat(16), FILE_PIECE_MAX, FILE_PIECE_MAX], ["ab".repeat(16), 2 * FILE_PIECE_MAX, 5],
  ]);
  assert.deepEqual(Buffer.concat(pieces.map((p) => p.bytes)), Buffer.from(data));
  assert.deepEqual(progress, [[FILE_PIECE_MAX, data.length], [2 * FILE_PIECE_MAX, data.length], [data.length, data.length]]);
});

test("text goes as UTF-8, a Blob with its type, and a type given wins", async () => {
  const { sent, pieces } = wallet(() => ({ write: "00".repeat(16) }));
  await grain.files.put("a.txt", "привет");
  assert.deepEqual(sent.at(-1).params, { path: "a.txt", size: 12, type: "text/plain" });
  assert.equal(new TextDecoder().decode(pieces.at(-1).bytes), "привет");
  await grain.files.put("b.png", new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" }));
  assert.deepEqual(sent.at(-1).params, { path: "b.png", size: 3, type: "image/png" });
  await grain.files.put("c.json", "{}", { type: "application/json" });
  assert.equal(sent.at(-1).params.type, "application/json");
  // A view of a larger buffer sends its own bytes alone.
  const big = new Uint8Array([9, 9, 1, 2, 9]);
  await grain.files.put("d.bin", big.subarray(2, 4));
  assert.deepEqual([...pieces.at(-1).bytes], [1, 2]);
});

test("a path goes in NFC, so that what one device wrote another reads by the same words", async () => {
  const { sent } = wallet(({ method }) => (method === "grain_files_list" ? { files: [], next: null } : method === "grain_files_put" ? { write: "00".repeat(16) } : null));
  const decomposed = "Cafe\u0301/реи\u0306ка.txt";
  assert.notEqual(decomposed, decomposed.normalize("NFC"));
  await grain.files.put(decomposed, "x");
  await grain.files.list("Cafe\u0301");
  await grain.files.move(decomposed, "Café/b.txt");
  await grain.files.remove(decomposed);
  for (const { params } of sent) for (const v of Object.values(params)) if (typeof v === "string") assert.equal(v, v.normalize("NFC"));
  assert.equal(sent[0].params.path, "Café/рейка.txt");
  assert.equal(filePath(decomposed), "Café/рейка.txt");
  assert.ok("names" in walletPath(filePath(decomposed)), "the wallet takes what the SDK sends");
  assert.equal(fileUrl("a b/реи\u0306ка#1.txt"), "/.well-known/saltix-files/a%20b/%D1%80%D0%B5%D0%B9%D0%BA%D0%B0%231.txt");
});

test("every other method sends the wallet's words", async () => {
  const { sent } = wallet(({ method }) => ({
    grain_files_list: { files: [{ path: "a", kind: "folder", size: 0, type: "", modified: 1, here: true, kept: "kept" }], next: "c1" },
    grain_files_usage: { used: 5, allowance: 100, room: 95 },
    grain_files_allow: { allowance: 2 ** 30 },
    grain_files_pick: { files: [{ path: "in/a.jpg", kind: "file", size: 3, type: "image/jpeg", modified: 2, here: true, kept: "sending" }] },
    grain_cloud_pick: { files: [{ token: "t0k/en", name: "x.pdf", size: 9, type: "application/pdf" }] },
    grain_files_get: { here: true },
  })[method] ?? null);
  assert.deepEqual(await grain.files.list(), { files: [{ path: "a", kind: "folder", size: 0, type: "", modified: 1, here: true, kept: "kept" }], next: "c1" });
  await grain.files.list("a", "c1");
  await grain.files.get("a/b");
  assert.deepEqual(await grain.files.usage(), { used: 5, allowance: 100, room: 95 });
  assert.equal(await grain.files.allow(2 ** 30), 2 ** 30);
  assert.equal((await grain.files.pick({ path: "in", accept: ["image/*"], multiple: true }))[0].path, "in/a.jpg");
  const picked = await grain.cloud.pick({ accept: ["application/pdf"] });
  assert.equal(grain.cloud.url(picked[0].token), "/.well-known/saltix-cloud/t0k%2Fen");
  assert.deepEqual(sent.map((s) => [s.method, s.params]), [
    ["grain_files_list", {}],
    ["grain_files_list", { path: "a", after: "c1" }],
    ["grain_files_get", { path: "a/b" }],
    ["grain_files_usage", {}],
    ["grain_files_allow", { bytes: 2 ** 30 }],
    ["grain_files_pick", { path: "in", accept: ["image/*"], multiple: true }],
    ["grain_cloud_pick", { accept: ["application/pdf"] }],
  ]);
});

test("a wallet older than bridge 5 writes nothing, and a refusal keeps its code", async () => {
  const older = wallet(() => ({ write: "00".repeat(16) }), { write: false });
  await assert.rejects(grain.files.put("a", "x"), (e) => e instanceof GrainError && e.code === ErrorCode.Unsupported);
  assert.equal(older.sent.length, 0, "nothing is opened that could not be written");
  wallet(() => { throw { code: 4100, message: "past the app's allowance" }; });
  await assert.rejects(grain.files.put("a", "x"), (e) => e.code === ErrorCode.NotPermitted);
  wallet(() => { throw { code: 4507, message: "full" }; });
  await assert.rejects(grain.files.put("a", "x"), (e) => e.code === ErrorCode.StorageFull);
  wallet(() => { throw { code: 4404, message: "nothing" }; });
  await assert.rejects(grain.files.get("a"), (e) => e.code === ErrorCode.NothingAtPath);
  // A piece the wallet refused ends the write, and its code reaches the page.
  globalThis.saltix.request = async () => ({ write: "00".repeat(16) });
  globalThis.saltix.write = async () => { throw { code: -32602, message: "a piece out of order" }; };
  _reset();
  await assert.rejects(grain.files.put("a", "x"), (e) => e.code === ErrorCode.InvalidParams);
  delete globalThis.saltix;
  _reset();
  await assert.rejects(grain.files.put("a", "x"), (e) => e.code === ErrorCode.NoWallet);
});

test("read: the bytes brought here first, then the reserved path read at the page's origin", async () => {
  const { sent } = wallet(() => ({ here: true }));
  const saved = globalThis.fetch;
  const asked = [];
  globalThis.fetch = async (url) => {
    asked.push(url);
    return url.endsWith("/gone") ? new Response("", { status: 404 }) : url.endsWith("/bad") ? new Response("", { status: 504 }) : new Response("hello");
  };
  try {
    assert.equal(await (await grain.files.read("notes/a b.txt")).text(), "hello");
    assert.deepEqual(asked, ["/.well-known/saltix-files/notes/a%20b.txt"]);
    assert.deepEqual(sent[0], { method: "grain_files_get", params: { path: "notes/a b.txt" } });
    await assert.rejects(grain.files.read("gone"), (e) => e.code === ErrorCode.NothingAtPath);
    await assert.rejects(grain.files.read("bad"), (e) => e.code === ErrorCode.Failed && /504/.test(e.message));
  } finally {
    globalThis.fetch = saved;
  }
});

test("in the simulator a piece goes as one binary message, which the wallet's own rule reads back", async () => {
  delete globalThis.saltix;
  const posted = [];
  let listener = null;
  const parent = { postMessage: (m, origin, transfer) => posted.push({ m, transfer }) };
  const saved = { name: globalThis.name, parent: globalThis.parent, add: globalThis.addEventListener };
  globalThis.name = "saltix-simulator";
  globalThis.parent = parent;
  globalThis.addEventListener = (type, f) => { if (type === "message") listener = f; };
  try {
    _reset();
    const putting = grain.files.put("a.bin", new Uint8Array([7, 8, 9]));
    const open = posted.at(-1).m;
    assert.equal(open.method, "grain_files_put");
    listener({ source: parent, data: { saltixSim: 1, id: open.id, result: { write: "0f".repeat(16) } } });
    await new Promise((r) => setTimeout(r, 0));
    const { m, transfer } = posted.at(-1);
    assert.ok(m.piece instanceof ArrayBuffer && transfer[0] === m.piece, "the piece's bytes are moved, never copied");
    const piece = readWritePiece(new Uint8Array(m.piece));
    assert.equal(piece.write, "0f".repeat(16));
    assert.equal(piece.offset, 0);
    assert.deepEqual([...piece.bytes], [7, 8, 9]);
    listener({ source: parent, data: { saltixSim: 1, id: m.id, result: null } });
    await putting;
  } finally {
    globalThis.name = saved.name;
    globalThis.parent = saved.parent;
    globalThis.addEventListener = saved.add;
    _reset();
  }
});
