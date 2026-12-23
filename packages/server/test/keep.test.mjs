// A file kept by its uploader's own account (Saltix 26-archive §5, §18; 48-agents §23.1): sealed and uploaded as any
// file, its data root counted by the chain's client a piece at a time, its pin made by the client — its days past the
// chain's day the client reads of a clock — and signed by the account's key here, kept by the relay (`file_kept`, the day
// it counts to); renewed and let go by `pin_put`; refused by the relay's word, never waited on past its answer.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { clockDay, load, wasmUrl } from "@salarium/client";
import {
  KeepRefused, RelayClient, accountId, downloadFile, encodeAddress, fileRefFromJson, fileRefProblem, fileRefToJson, keptFileOf,
  pinAgain, relayRequest, uploadKeptBytes, uploadKeptFile,
} from "../dist/index.js";
import { ed25519 } from "@noble/curves/ed25519";
import { goldenVectors } from "../../../scripts/vectors.mjs";

const module = await load(await readFile(wasmUrl));
/** The chain's clock as a read gives it: the client's views' own record. */
const clock = goldenVectors("client-views-v1.json").clock.record_hex;
const quiet = { log: () => {} };

async function rig() {
  const { createDevRelay } = await import("../../../scripts/dev-relay.mjs");
  const relay = await createDevRelay();
  const secret = new Uint8Array(32).fill(0x41);
  const keep = keepAs(secret);
  const client = await RelayClient.connect({ endpoints: [relay.endpoint()], secret, network: "devnet", timeoutMs: 5_000, keepTimeoutMs: 5_000, ...quiet });
  return { relay, keep, client, close: async () => { client.close(); await relay.close(); } };
}

/** Who keeps a file: the account of `secret`, at its devnet address. */
function keepAs(secret) {
  return { module, secret, address: encodeAddress("devnet", accountId(ed25519.getPublicKey(secret))), clock };
}

test("a file is kept by its uploader's own account for its days past the chain's clock, and reads back whole", { timeout: 60_000 }, async () => {
  const { relay, keep, client, close } = await rig();
  try {
    // Three of the archive's pieces: its root counted a piece at a time.
    const bytes = new Uint8Array(2_500_000).map((_, i) => (i * 7) % 251);
    const kept = await uploadKeptFile(client, bytes, { name: "memory.tgz", mime: "application/gzip" }, keep, 365);
    assert.equal(kept.pin.until, clockDay(module, clock) + 365, "the day it counts to, of the chain's clock");
    assert.equal(kept.pin.size, bytes.length + 16, "the sealed bytes the relay keeps");
    assert.match(kept.pin.dataRoot, /^0x[0-9a-f]{64}$/);
    assert.deepEqual(await downloadFile(kept.ref, relay.endpoint()), bytes);
    // Its reference names whose pin keeps it, in the JSON form a message carries it in.
    assert.equal(kept.ref.owner, keep.address);
    assert.equal(fileRefFromJson(JSON.parse(JSON.stringify(fileRefToJson(kept.ref)))).owner, keep.address);
    // Past the relay's days it is the archive's: read by whoever names its uploader, and by nobody else.
    relay.daysOver(kept.ref.id);
    assert.deepEqual(await downloadFile(kept.ref, relay.endpoint()), bytes);
    const { owner: _, ...nobodys } = kept.ref;
    await assert.rejects(downloadFile(nobodys, relay.endpoint()));
    // Brought back by its account: what its pin names counted again of the reference and the plaintext alone, as the
    // upload counted it — and of no other plaintext.
    const file = { id: kept.ref.id, size: kept.pin.size, dataRoot: kept.pin.dataRoot };
    assert.deepEqual(await keptFileOf(kept.ref, bytes, module), file);
    const other = Uint8Array.from(bytes);
    other[7] ^= 1;
    await assert.rejects(keptFileOf(kept.ref, other, module), /not the file its reference names/);
    await assert.rejects(keptFileOf({ ...kept.ref, piece: 1024 }, bytes, module), /a piece at a time/);
    // Renewed for its days, then let go: each stored by the account's light data, and then read by nobody.
    const renewed = await pinAgain(client, keep, file, 300);
    assert.equal(renewed.until, clockDay(module, clock) + 300);
    assert.deepEqual(await downloadFile(kept.ref, relay.endpoint()), bytes);
    assert.equal((await pinAgain(client, keep, file, 0)).until, 0);
    await assert.rejects(downloadFile(kept.ref, relay.endpoint()));
  } finally {
    await close();
  }
});

test("bytes are kept as they are, and read by their id and their uploader from any byte on", { timeout: 60_000 }, async () => {
  const { relay, keep, client, close } = await rig();
  try {
    const bytes = new Uint8Array(1_500_000).map((_, i) => (i * 11) % 253);
    const kept = await uploadKeptBytes(client, bytes, keep, 90);
    assert.equal(kept.pin.size, bytes.length, "nothing added to them");
    assert.equal(kept.pin.until, clockDay(module, clock) + 90);
    relay.daysOver(kept.id);
    const at = `/_file/${kept.id}?account=${keep.address}`;
    const whole = { maxBytes: bytes.length };
    const all = await relayRequest(kept.endpoint, "GET", at, {}, undefined, whole);
    assert.deepEqual(new Uint8Array(all.body), bytes);
    const rest = await relayRequest(kept.endpoint, "GET", at, { range: "bytes=1000001-" }, undefined, whole);
    assert.equal(rest.status, 206);
    assert.deepEqual(new Uint8Array(rest.body), bytes.subarray(1_000_001));
    // Let go by what its pin names, as a file is.
    await pinAgain(client, keep, { id: kept.id, size: kept.pin.size, dataRoot: kept.pin.dataRoot }, 0);
    assert.equal((await relayRequest(kept.endpoint, "GET", at)).status, 404);
  } finally {
    await close();
  }
});

test("a pin the relay refuses is said by its word, and the next goes on", { timeout: 60_000 }, async () => {
  const { relay, keep, client, close } = await rig();
  try {
    // A file the relay holds no more, or never held: refused at once, never waited on.
    await assert.rejects(client.keepFile("A".repeat(22), "AAAA"), (e) => e instanceof KeepRefused && e.detail === "unavailable");
    const bytes = new Uint8Array(1000).fill(3);
    const kept = await uploadKeptFile(client, bytes, { name: "a.tgz", mime: "application/gzip" }, keep, 30);
    // A pin of the same file another account's key signed: the relay holds the file to its uploader.
    const other = await RelayClient.connect({ endpoints: [relay.endpoint()], secret: new Uint8Array(32).fill(0x42), network: "devnet", timeoutMs: 5_000, keepTimeoutMs: 5_000, ...quiet });
    try {
      const file = { id: kept.ref.id, size: kept.pin.size, dataRoot: kept.pin.dataRoot };
      await assert.rejects(pinAgain(other, keepAs(new Uint8Array(32).fill(0x42)), file, 30), (e) => e instanceof KeepRefused && e.detail === "bad_pin");
    } finally {
      other.close();
    }
    // The client's own judgment before anything is sent: more days than a pin counts.
    await assert.rejects(uploadKeptFile(client, bytes, { name: "b.tgz", mime: "application/gzip" }, keep, 731), /term/);
  } finally {
    await close();
  }
});

test("a reference's owner is an address, or the reference is refused", () => {
  const ref = { id: "A".repeat(22), key: "11".repeat(32), iv: "22".repeat(12), hash: "33".repeat(32), size: 10, name: "a", mime: "text/plain", relay: null };
  const owner = encodeAddress("devnet", accountId(ed25519.getPublicKey(new Uint8Array(32).fill(0x41))));
  assert.equal(fileRefProblem({ ...ref, owner }), null);
  assert.equal(fileRefProblem({ ...ref, owner: owner.slice(0, -1) + (owner.endsWith("q") ? "p" : "q") }), "owner");
  assert.equal(fileRefProblem({ ...ref, owner: "" }), "owner");
  assert.throws(() => fileRefFromJson({ ...fileRefToJson(ref), owner: 7 }), /owner/);
});
