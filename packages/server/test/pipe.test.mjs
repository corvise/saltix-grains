// A relay asked through another's pipe (Saltix 09-relay §13.4, *a pipe*; 41-transport §18.5, *a blocked client's
// witnesses*): the connection inside is this computer's with the relay it asks, under that relay's pin — the relay
// between passes bytes it cannot read, and a refusal, a silence or another certificate is that way's failure alone.
import test from "node:test";
import assert from "node:assert/strict";
import { connect, createServer } from "node:net";
import { WebSocketServer } from "ws";
import { PipeRefused, pipe, pipedAsk, relayRequest } from "../dist/index.js";
import { hasOpenssl, tlsRelay, within } from "./tls-relay.mjs";

const openssl = { skip: !hasOpenssl() && "no openssl", timeout: 20_000 };
const KEY = "5e".repeat(32);
const NO_PIN = "00".repeat(32);

/** The relay `pin` as `between` carries this computer to it. */
const piped = (pin, between) => ({ ...pin.endpoint, key: KEY, through: between.endpoint });
const rpc = (endpoint, text = "{}", options = {}) => relayRequest(endpoint, "POST", "/rpc", {}, new TextEncoder().encode(text), { timeoutMs: 5_000, ...options });

/** A relay that answers `POST /rpc` with what it heard. */
const hearing = () => tlsRelay((req, res) => {
  const heard = [];
  req.on("data", (piece) => heard.push(piece));
  req.on("end", () => res.end(JSON.stringify({ heard: Buffer.concat(heard).toString(), at: req.url })));
});

/**
 * A relay that carries pipes: every `transport_open` it was sent, the bytes it passed each way, how many pipes stand
 * and how many stood at once, how many times it was told a pipe is over and how many of those a pipe said again. It
 * goes where the frame says — or `to`, a port of its own choosing —, `refuse`s with a reason, or stays `silent`; one
 * that is `lingering` says a pipe is over and leaves the connection to whoever asked for it.
 */
async function carrying({ to, refuse, silent, lingering } = {}) {
  const relay = await tlsRelay((_req, res) => res.writeHead(404).end());
  const wss = new WebSocketServer({ server: relay.server, path: "/_pipe" });
  const told = { asked: [], passed: [], closes: 0, repeated: 0, standing: 0, most: 0, largest: 0 };
  wss.on("connection", (ws) => {
    let far = null;
    let said = 0;
    ws.on("message", (data, binary) => {
      if (binary) {
        told.largest = Math.max(told.largest, data.length);
        told.passed.push(Buffer.from(data));
        far?.write(data);
        return;
      }
      const frame = JSON.parse(data.toString());
      if (frame.type === "transport_close") {
        told.closes++;
        if (++said > 1) told.repeated++;
        far?.end();
      }
      if (frame.type !== "transport_open") return;
      told.asked.push(frame);
      if (silent) return;
      if (refuse) return ws.send(JSON.stringify({ type: "transport_refused", reason: refuse }));
      far = connect(to ?? Number(new URL(frame.endpoint).port), "127.0.0.1");
      told.standing++;
      told.most = Math.max(told.most, told.standing);
      far.on("connect", () => ws.send(JSON.stringify({ type: "transport_opened", endpoint: frame.endpoint, service: frame.service })));
      far.on("data", (bytes) => {
        told.passed.push(Buffer.from(bytes));
        ws.send(bytes, { binary: true });
      });
      far.on("end", () => ws.send(JSON.stringify({ type: "transport_closed", reason: "eof" })));
      far.on("error", () => {});
      far.on("close", () => {
        told.standing--;
        if (!lingering) ws.close();
      });
    });
    ws.on("close", () => far?.destroy());
  });
  return {
    ...relay, told, connections: () => wss.clients.size,
    close: () => {
      for (const client of wss.clients) client.terminate();
      wss.close();
      relay.close();
    },
  };
}

/** Waits until `done()`, `ms` at the most. */
async function until(done, what, ms = 3_000) {
  const end = Date.now() + ms;
  while (!done()) {
    if (Date.now() > end) assert.fail(`waited ${ms} ms for ${what}`);
    await new Promise((r) => setTimeout(r, 20));
  }
}

/** What a pipe that does not open ends with. */
const ended = (stream) => new Promise((resolve) => stream.once("error", resolve));

test("what is asked of a relay goes through another that reads none of it, and the relay's own answer comes back whole", openssl, async () => {
  const pin = await hearing();
  const between = await carrying();
  try {
    const answer = await rpc(piped(pin, between), "a question no relay between may read");
    assert.equal(answer.status, 200);
    assert.deepEqual(JSON.parse(answer.body.toString()), { heard: "a question no relay between may read", at: "/rpc" });
    assert.deepEqual(between.told.asked, [{ type: "transport_open", relay: KEY, endpoint: pin.endpoint.url, service: "relay" }],
      "the relay asked for is named by its node's key and its endpoint as its record publishes it");
    const passed = Buffer.concat(between.told.passed).toString("latin1");
    assert.ok(passed.length > 0 && !passed.includes("a question no relay") && !passed.includes("heard"), "what the relay between passes is the connection's ciphertext, each way");
    // The questions that follow ride the pipe that stands.
    assert.equal(JSON.parse((await rpc(piped(pin, between), "the next")).body.toString()).heard, "the next");
    assert.equal(between.told.asked.length, 1);
    // The same relay asked by itself is asked on a connection of its own, never over the pipe that stands.
    const passed_ = between.told.passed.length;
    assert.equal(JSON.parse((await rpc({ ...pin.endpoint, key: KEY }, "by itself")).body.toString()).heard, "by itself");
    assert.deepEqual([between.told.passed.length, between.told.asked.length], [passed_, 1]);
  } finally {
    between.close();
    pin.close();
  }
});

test("a long request goes in messages a relay takes, and an answer its relay ends the connection with is read to its last byte", openssl, async () => {
  const long = "x".repeat(300 * 1024);
  const pin = await tlsRelay((req, res) => {
    let heard = 0;
    req.on("data", (piece) => { heard += piece.length; });
    req.on("end", () => {
      res.writeHead(200, { connection: "close", "x-heard": String(heard) });
      res.end(Buffer.alloc(300 * 1024, 7));
    });
  });
  const between = await carrying();
  try {
    const answer = await rpc(piped(pin, between), long);
    assert.equal(answer.headers["x-heard"], String(long.length), "the request came whole");
    assert.ok(between.told.largest <= 64 * 1024, `no message past a pipe's longest: ${between.told.largest}`);
    assert.equal(answer.body.length, 300 * 1024);
    assert.ok(answer.body.every((byte) => byte === 7));
    // The connection ended with its answer: its pipe's place is given back, and the next question asks for another.
    await until(() => between.told.standing === 0, "the pipe to end with its connection");
    await rpc(piped(pin, between), "again");
    assert.equal(between.told.asked.length, 2);
  } finally {
    between.close();
    pin.close();
  }
});

test("whoever a relay leads to under another certificate is asked nothing", openssl, async () => {
  let asked = 0;
  const pin = await hearing();
  const other = await tlsRelay((_req, res) => {
    asked++;
    res.end("{}");
  });
  const between = await carrying({ to: Number(new URL(other.endpoint.url).port) });
  try {
    await assert.rejects(rpc(piped(pin, between)), /certificate does not match the relay record/);
    assert.equal(asked, 0);
    await until(() => between.connections() === 0, "the pipe to be let go");
  } finally {
    between.close();
    other.close();
    pin.close();
  }
});

test("a refusal is an answer, said by the relay's word and asked for once", openssl, async () => {
  const pin = await hearing();
  for (const [said, reason] of [["unknown_relay", "unknown_relay"], ["payment_required", "payment_required"], ["Not A Word!", "refused"]]) {
    const between = await carrying({ refuse: said });
    try {
      await assert.rejects(rpc(piped(pin, between)), (e) => e instanceof PipeRefused && e.reason === reason && e.message === `no pipe: ${reason}`);
      assert.equal(between.told.asked.length, 1, "no second ask of a relay that refused");
      await until(() => between.connections() === 0, "the connection that asked to be let go");
    } finally {
      between.close();
    }
  }
  assert.equal(pin.open(), 0, "and the relay asked for heard nothing");
  pin.close();
});

test("a relay that says nothing has the pipe's time and no more; one that is not there, or shows another certificate, is no way at all", openssl, async () => {
  const pin = await hearing();
  const to = { ...pin.endpoint, key: KEY };
  const silent = await carrying({ silent: true });
  try {
    const started = Date.now();
    const quiet = await within(3_000, ended(pipe(silent.endpoint, to, 200)), "the pipe's own time");
    assert.ok(quiet instanceof PipeRefused && quiet.reason === "silent", String(quiet));
    assert.ok(Date.now() - started < 2_000);
    await until(() => silent.connections() === 0, "the silent relay's connection to be let go");
    // A request's own time is shorter than a pipe's: it ends the pipe with itself.
    const late = await rpc(piped(pin, silent), "{}", { timeoutMs: 300 }).then(() => null, (e) => e);
    assert.equal(late?.code, "ETIMEDOUT", String(late));
    await until(() => silent.connections() === 0, "the pipe of a request given up to be let go");
    // No relay at the address: nothing to wait for.
    const absent = await within(3_000, ended(pipe({ url: "wss://127.0.0.1:1/", cert_sha256: NO_PIN }, to)), "a relay that is not there");
    assert.ok(absent instanceof PipeRefused && absent.reason === "unanswered", String(absent));
    // Another certificate than the pin of the relay between: it is told nothing, not even which relay was wanted.
    const stranger = await within(3_000, ended(pipe({ ...silent.endpoint, cert_sha256: NO_PIN }, to)), "a relay under another certificate");
    assert.ok(stranger instanceof PipeRefused && stranger.reason === "untrusted", String(stranger));
    assert.equal(silent.told.asked.length, 2, "asked by the two that held it to its pin, and by no other");
  } finally {
    silent.close();
    pin.close();
  }
});

test("a caller that leaves and a connection let go give the pipe's place back, and one relay is asked on one pipe", openssl, async () => {
  let wait = true;
  const pin = await tlsRelay((req, res) => {
    req.resume();
    req.on("end", () => {
      if (!wait) res.end("{}");
    });
  });
  const between = await carrying();
  try {
    // The caller leaves while its question waits for an answer.
    const leaving = new AbortController();
    const asked = rpc(piped(pin, between), "{}", { signal: leaving.signal }).then(() => null, (e) => e);
    await until(() => between.told.standing === 1 && pin.open() === 1, "the question to reach its relay");
    leaving.abort(new Error("the caller left"));
    assert.match(String(await asked), /the caller left/);
    await until(() => between.told.standing === 0 && between.connections() === 0, "the place to be given back");
    // Questions asked at once wait for one pipe: a network has two places at a relay, and an old start's witnesses
    // need as many.
    wait = false;
    const answers = await Promise.all([rpc(piped(pin, between)), rpc(piped(pin, between)), rpc(piped(pin, between))]);
    assert.deepEqual(answers.map((answer) => answer.status), [200, 200, 200]);
    assert.equal(between.told.most, 1);
    assert.equal(between.told.asked.length, 2, "the one that was left, and one for the three");
    // The same relay named by another node's key is another way: the relay between is asked for it by that key,
    // whatever stands open under the first.
    const other = "6f".repeat(32);
    assert.equal((await rpc({ ...piped(pin, between), key: other })).status, 200);
    assert.deepEqual(between.told.asked.map((frame) => frame.relay), [KEY, KEY, other], "a pipe opened under one key carries nothing asked under another");
    // A connection nothing is asked over is kept a few seconds and let go, its place with it — said to the relay.
    await until(() => between.told.standing === 0 && between.connections() === 0, "the idle pipe to be let go", 9_000);
    assert.deepEqual([between.told.closes, between.told.repeated], [3, 0], "the relay between is told each pipe is over, once");
  } finally {
    between.close();
    pin.close();
  }
});

test("a pipe's stream goes in messages a relay takes, and its end is said to the relay between: by itself, and once where the pipe is also let go", openssl, async () => {
  // Where the pipe leads takes what it is sent and answers nothing: the pipe stands until this side ends it.
  let heard = 0;
  const far = createServer((socket) => socket.on("data", (bytes) => { heard += bytes.length; }));
  await new Promise((listening) => far.listen(0, "127.0.0.1", listening));
  const between = await carrying({ to: far.address().port, lingering: true });
  const opened = () => {
    const stream = pipe(between.endpoint, { url: "wss://127.0.0.1:1/", cert_sha256: NO_PIN, key: KEY });
    stream.on("error", () => {});
    return stream;
  };
  try {
    // What is written before the pipe opens waits for it, and a long write is cut: no message past a relay's longest.
    const first = opened();
    await new Promise((sent) => first.write(Buffer.alloc(200 * 1024, 1), sent));
    await until(() => heard === 200 * 1024, "the bytes to arrive whole");
    assert.ok(between.told.largest <= 64 * 1024, `no message past a pipe's longest: ${between.told.largest}`);
    // A stream that ended says so, nothing else asked of it: the relay ends the pipe, and the stream reads its end
    // by the relay's word — this relay does not close the connection after it.
    const read = new Promise((over) => first.once("end", over));
    first.resume();
    first.end();
    await within(3_000, read, "the stream to read its end");
    await until(() => between.connections() === 0, "the pipe's connection to be let go");
    assert.deepEqual([between.told.closes, between.told.repeated], [1, 0]);
    // One let go the moment it ended has said it already.
    const second = opened();
    await new Promise((sent) => second.write("a byte, sent once the pipe is open", sent));
    await new Promise((ended) => second.end(ended));
    second.destroy();
    await until(() => between.connections() === 0, "the second pipe's connection to be let go");
    assert.deepEqual([between.told.closes, between.told.repeated], [2, 0]);
  } finally {
    between.close();
    far.close();
  }
});

test("a relay asked through another is held to its pin and named by its node's key before anything is sent", async () => {
  const through = { url: "wss://127.0.0.1:1/", cert_sha256: NO_PIN };
  for (const endpoint of [
    { url: "wss://127.0.0.1:2/", cert_sha256: NO_PIN, through },
    { url: "wss://127.0.0.1:2/", cert_sha256: null, key: KEY, through },
    { url: "wss://127.0.0.1:2/", cert_sha256: NO_PIN, key: KEY.toUpperCase(), through },
    { url: "ws://127.0.0.1:2/", cert_sha256: null, key: KEY, through },
  ]) {
    await assert.rejects(rpc(endpoint), TypeError);
  }
});

test("a relay out of reach is asked by another's pipe, and by itself only where that gave no answer", async () => {
  const pin = { url: "wss://pin.example.org:443/", cert_sha256: NO_PIN, key: KEY };
  const through = { url: "wss://found.example.org:443/", cert_sha256: NO_PIN, key: "c7".repeat(32) };
  const answer = (byte) => ({ status: 200, headers: {}, body: Uint8Array.of(byte) });
  const asked = [];
  const told = [];
  let byPipe = async () => answer(1);
  const ask = async (endpoint, method, path) => {
    assert.deepEqual([endpoint.url, endpoint.cert_sha256, endpoint.key, method, path], [pin.url, pin.cert_sha256, pin.key, "POST", "/rpc"]);
    asked.push(endpoint.through === undefined ? "itself" : "pipe");
    if (endpoint.through === undefined) return answer(2);
    assert.equal(endpoint.through, through);
    return byPipe();
  };
  const either = pipedAsk(ask, through, (refusal) => told.push(refusal ?? "answered"));
  const options = { timeoutMs: 1_000, maxBytes: 1_000 };
  const once = async (more = {}) => [...(await either(pin, "POST", "/rpc", {}, undefined, { ...options, ...more })).body];
  assert.deepEqual(await once(), [1]);
  assert.deepEqual([asked.splice(0), told.splice(0)], [["pipe"], ["answered"]], "the pipe's answer is the relay's own: itself is not asked");
  // The relay between refuses, by its word; or the way fails otherwise: the relay is asked by itself, once.
  byPipe = async () => {
    throw new PipeRefused("unknown_relay");
  };
  assert.deepEqual(await once(), [2]);
  byPipe = async () => {
    throw Object.assign(new Error("the relay did not answer in time"), { code: "ETIMEDOUT" });
  };
  assert.deepEqual(await once(), [2]);
  assert.deepEqual([asked.splice(0), told.splice(0)], [["pipe", "itself", "pipe", "itself"], ["unknown_relay", "failed"]]);
  // A question its asker gave up is asked no other way, and tells nothing of the pipe.
  const left = new AbortController();
  left.abort();
  await assert.rejects(once({ signal: left.signal }), /did not answer in time/);
  assert.deepEqual([asked, told], [["pipe"], []]);
});
