// Files next to the relay, as a reader takes them (Saltix 09-relay §10.5.2): a file sealed whole read up to the bytes its
// reference names — never an answer's bound of another kind, which refused every file past 4 MiB —, and a file sealed a
// piece at a time taken to the disk a piece at a time, each piece opened by itself (vectors/file-pieces-v1.json), a stream
// cut short gone on with from where it stood, and what is not the file refused with nothing left where it was to be.
import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { open } from "node:fs/promises";
import { join } from "node:path";
import {
  FILE_PIECE_BYTES, MAX_FILE_BYTES, MAX_PIECED_FILE_BYTES, NotTheFile, decodeFileRef, downloadFile, downloadFileTo, encodeFileRef, fileRefFromJson,
  fileRefProblem, fileRefToJson, fromHex, openPiece, pieceBound, pieceNonce, piecesOf, sealFile, sealPiece, sealedBytesOf, toBase64Url, toHex,
} from "../dist/index.js";
import { createDevRelay } from "../../../scripts/dev-relay.mjs";
import { scratch } from "../../../scripts/scratch.mjs";
import { goldenVectors } from "../../../scripts/vectors.mjs";

const vectors = goldenVectors("file-pieces-v1.json");
const ref = (over = {}) => ({
  relay: null, id: "A".repeat(22), key: "11".repeat(32), iv: "22".repeat(12), hash: "33".repeat(32), size: 3, name: "a.bin", mime: "application/octet-stream", ...over,
});

test("each piece is sealed and opened as the protocol's vectors say, and a piece out of its place does not open", async () => {
  assert.equal(vectors.piece, FILE_PIECE_BYTES);
  for (const v of vectors.sealed) {
    const key = fromHex(v.key, 32);
    const iv = fromHex(v.iv, 12);
    assert.equal(toHex(pieceNonce(iv, v.n)), v.nonce, `${v.name}: the nonce`);
    assert.equal(toHex(pieceBound(v.n, v.last)), v.bound, `${v.name}: the associated data`);
    assert.equal(toHex(await sealPiece(key, iv, v.n, v.last, fromHex(v.plain))), v.sealed, `${v.name}: sealed`);
    assert.equal(toHex(await openPiece(key, iv, v.n, v.last, fromHex(v.sealed))), v.plain, `${v.name}: opened`);
  }
  for (const v of vectors.refused) {
    await assert.rejects(openPiece(fromHex(v.key, 32), fromHex(v.iv, 12), v.n, v.last, fromHex(v.sealed)), /does not open/, v.name);
  }
  for (const v of vectors.sizes) {
    assert.equal(piecesOf(v.size), v.pieces, `${v.size} bytes: pieces`);
    assert.equal(sealedBytesOf({ size: v.size, piece: FILE_PIECE_BYTES }), v.sealed, `${v.size} bytes: sealed`);
  }
});

test("a reference says its pieces in its JSON form alone: one size, its bounds, and no Borsh form", () => {
  const pieced = ref({ size: MAX_FILE_BYTES + 1, piece: FILE_PIECE_BYTES });
  assert.equal(fileRefProblem(pieced), null);
  const json = fileRefToJson(pieced);
  assert.equal(json.piece, FILE_PIECE_BYTES);
  assert.deepEqual(fileRefFromJson(json), pieced, "read back as written");
  assert.equal(fileRefProblem({ ...pieced, piece: 65_536 }), "piece", "another piece is no file");
  assert.throws(() => fileRefFromJson({ ...json, piece: "1048576" }), /file_ref: piece/);
  assert.equal(fileRefProblem({ ...pieced, size: MAX_PIECED_FILE_BYTES }), null, "2 GiB a piece at a time");
  assert.equal(fileRefProblem({ ...pieced, size: MAX_PIECED_FILE_BYTES + 1 }), "size");
  assert.equal(fileRefProblem({ ...pieced, size: 0 }), null, "a file of no bytes is one piece of none");
  assert.equal(fileRefProblem(ref({ size: MAX_FILE_BYTES + 1 })), "size", "past 50 MiB sealed whole");
  assert.equal(fileRefProblem(ref({ size: 0 })), "size", "a file sealed whole has a byte at least");
  assert.throws(() => encodeFileRef(pieced), /no Borsh form/, "a grain's chat carries files sealed whole");
  assert.deepEqual(decodeFileRef(encodeFileRef(ref())), ref(), "the Borsh form of one sealed whole stands");
});

/** A file put at the relay as a writer leaves it: sealed whole where it is 50 MiB at the most, a piece at a time else. */
async function put(relay, plain, pieced) {
  const id = toBase64Url(randomBytes(16));
  if (!pieced) {
    const sealed = await sealFile(plain);
    relay.files.set(id, { size: sealed.ciphertext.length, bytes: Buffer.from(sealed.ciphertext), done: true });
    return { relay: null, id, key: sealed.key, iv: sealed.iv, hash: sealed.hash, size: sealed.size, name: "a.bin", mime: "application/octet-stream" };
  }
  const key = randomBytes(32);
  const iv = randomBytes(12);
  const pieces = piecesOf(plain.length);
  const parts = [];
  for (let n = 0; n < pieces; n++) parts.push(await sealPiece(key, iv, n, n === pieces - 1, plain.subarray(n * FILE_PIECE_BYTES, (n + 1) * FILE_PIECE_BYTES)));
  const bytes = Buffer.concat(parts);
  relay.files.set(id, { size: bytes.length, bytes, done: true });
  const { createHash } = await import("node:crypto");
  return {
    relay: null, id, key: toHex(key), iv: toHex(iv), hash: createHash("sha256").update(plain).digest("hex"), size: plain.length, name: "big.zip",
    mime: "application/zip", piece: FILE_PIECE_BYTES,
  };
}

const noPause = async () => undefined;
const leftovers = (dir) => readdirSync(dir).filter((name) => name.endsWith(".part"));

test("a file sealed whole past 4 MiB is taken: its answer is read up to the bytes its reference names", async () => {
  const relay = await createDevRelay();
  try {
    const plain = randomBytes(6 * 1024 * 1024);
    const f = await put(relay, plain, false);
    assert.deepEqual(Buffer.from(await downloadFile(f, relay.endpoint())), plain, "six MiB, whole");
    const dir = scratch("grain-files-");
    await downloadFileTo(f, relay.endpoint(), join(dir, "whole.bin"), { pause: noPause });
    assert.deepEqual(readFileSync(join(dir, "whole.bin")), plain);
    // An answer longer than the file it names is no answer: its reader takes no more than it.
    relay.files.get(f.id).bytes = Buffer.concat([relay.files.get(f.id).bytes, Buffer.alloc(1)]);
    await assert.rejects(downloadFile(f, relay.endpoint()), /longer than/);
  } finally {
    await relay.close();
  }
});

test("a file sealed a piece at a time is taken to the disk a piece at a time, and goes on from where a cut stream stood", async () => {
  const relay = await createDevRelay();
  const dir = scratch("grain-files-");
  try {
    const plain = randomBytes(3 * FILE_PIECE_BYTES + 12_345);
    const f = await put(relay, plain, true);
    await assert.rejects(downloadFile(f, relay.endpoint()), /a piece at a time/, "never held whole");
    const seen = [];
    await downloadFileTo(f, relay.endpoint(), join(dir, "a.zip"), { pause: noPause, onProgress: (done) => seen.push(done) });
    assert.deepEqual(readFileSync(join(dir, "a.zip")), plain);
    assert.deepEqual(seen, [FILE_PIECE_BYTES, 2 * FILE_PIECE_BYTES, 3 * FILE_PIECE_BYTES, plain.length], "a piece at a time, each once open");
    // Cut short twice, mid-piece: each stream goes on with Range from where the bytes stood.
    const asked = [];
    let cuts = 2;
    relay.fileGetHook = (_id, from) => { asked.push(from); return cuts-- > 0 ? 1_500_000 : undefined; };
    await downloadFileTo(f, relay.endpoint(), join(dir, "b.zip"), { pause: noPause });
    assert.deepEqual(readFileSync(join(dir, "b.zip")), plain);
    assert.deepEqual(asked, [0, 1_500_000, 3_000_000], "from where each stream stopped");
    // A relay that keeps cutting it off before anything comes: given up, nothing left behind.
    relay.fileGetHook = () => 0;
    await assert.rejects(downloadFileTo(f, relay.endpoint(), join(dir, "c.zip"), { pause: noPause }), /did not give the file/);
    assert.equal(existsSync(join(dir, "c.zip")), false);
    assert.deepEqual(leftovers(dir), []);
  } finally {
    relay.fileGetHook = null;
    await relay.close();
  }
});

test("what is not the file is refused and never asked again: a piece changed, one dropped, a hash, a file gone", async () => {
  const relay = await createDevRelay();
  const dir = scratch("grain-files-");
  try {
    const plain = randomBytes(2 * FILE_PIECE_BYTES + 7);
    const f = await put(relay, plain, true);
    const original = Buffer.from(relay.files.get(f.id).bytes);
    let asks = 0;
    relay.fileGetHook = () => { asks++; return undefined; };
    const refused = async (bytes, why, ref = f) => {
      relay.files.get(ref.id).bytes = bytes;
      asks = 0;
      await assert.rejects(downloadFileTo(ref, relay.endpoint(), join(dir, "x.bin"), { pause: noPause }), (e) => e instanceof NotTheFile && why.test(e.message));
      assert.equal(asks, 1, `${why}: asked once, never again`);
      assert.equal(existsSync(join(dir, "x.bin")), false, "nothing where the file was to be");
      assert.deepEqual(leftovers(dir), []);
    };
    const changed = Buffer.from(original);
    changed[FILE_PIECE_BYTES + 16 + 5] ^= 1;
    await refused(changed, /piece 1 of the file does not open/);
    await refused(Buffer.concat([original.subarray(0, FILE_PIECE_BYTES + 16), original.subarray(2 * (FILE_PIECE_BYTES + 16))]), /not the length its reference names/);
    await refused(Buffer.concat([original, Buffer.alloc(3)]), /not the length its reference names/);
    relay.files.get(f.id).bytes = original;
    await refused(original, /hash/, { ...f, hash: "00".repeat(32) });
    relay.files.delete(f.id);
    await assert.rejects(downloadFileTo(f, relay.endpoint(), join(dir, "y.bin"), { pause: noPause }), /the file is gone/);
    assert.deepEqual(leftovers(dir), []);
  } finally {
    relay.fileGetHook = null;
    await relay.close();
  }
});

test("what the disk refuses is thrown as it came, and the relay is not asked again for it", async (t) => {
  const relay = await createDevRelay();
  const dir = scratch("grain-files-");
  try {
    const plain = randomBytes(2 * FILE_PIECE_BYTES + 99);
    const f = await put(relay, plain, true);
    let asks = 0;
    relay.fileGetHook = () => { asks++; return undefined; };
    // Every file handle's write, in this process, says the disk is full — as a write past the room there is does.
    const probe = await open(join(dir, "probe"), "w");
    const handles = Object.getPrototypeOf(probe);
    await probe.close();
    let writes = 0;
    t.mock.method(handles, "write", async () => {
      writes++;
      throw Object.assign(new Error("no space left on device"), { code: "ENOSPC" });
    });
    await assert.rejects(downloadFileTo(f, relay.endpoint(), join(dir, "full.zip"), { pause: noPause }), (e) => e.code === "ENOSPC");
    assert.equal(asks, 1, "the relay asked once: the disk's refusal is no cut stream");
    assert.equal(writes, 1, "the piece written once, never again");
    t.mock.restoreAll();
    assert.equal(existsSync(join(dir, "full.zip")), false);
    assert.deepEqual(leftovers(dir), []);
  } finally {
    relay.fileGetHook = null;
    await relay.close();
  }
});
