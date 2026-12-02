// An app's server's view of the Salarium chain (`NamedView`) and the one check of a member's proof over a view
// (`judgeMember`, `Members`): the app's record is what the chain's client's task came to — proven there, never
// here —, a member's proof is held by the client, and its signer judged by the client's task. The client's own rules
// are its own tests (salarium/crates/salarium-client/tests/apps.rs); here, that the SDK asks for them as it should,
// in the order of what each costs, and holds no rule of who signs.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Refused } from "@salarium/client";
import {
  ChatMemberUnchecked, Members, NamedView, RECORD_MS, ROLES, decodeSignedMemberProof, encodeMemberProof, encodeSignedMemberProof,
  fileAppHolds, judgeMember, keepChain, keptChain, memberProofProblem, reachedNetwork, teamOf, toHex,
} from "../dist/index.js";
import { scratch } from "../../../scripts/scratch.mjs";

const hex = (byte, bytes) => byte.repeat(bytes);
const OWNER = hex("11", 20);
const DEVELOPER = hex("22", 20);
const VIEWER = hex("33", 20);
const USER = hex("44", 20);
const STRANGER = hex("55", 20);
const KEY = hex("77", 32);
const GENESIS = hex("ab", 32);
const NOW = 1_800_000_000_000;

/** What the client's task `app` came to for an app with its two documents. */
function opened(change = {}) {
  return {
    height: 77,
    record: { owner: `0x${OWNER}`, version: 3, issued: "42" },
    app: { package: `0x${hex("cd", 32)}`, size: "1482", paid: 31, class: 0 },
    today: 1,
    grace: 7,
    manifest: {
      bytes: "0x0102", icon: { hash: `0x${hex("a1", 32)}`, size: 68 },
      entry: { sealed: { bundle: { hash: `0x${hex("a2", 32)}`, size: 172 }, start: "index.html", connect: [], content: null } },
    },
    blobs: [{ kind: "icon", hash: `0x${hex("a1", 32)}`, bytes: "" }, { kind: "bundle", hash: `0x${hex("a2", 32)}`, bytes: "" }],
    documents: [
      { kind: 1, count: "2", until: "0", lapsed: false, body: "0x", signed: "0x51" },
      { kind: 2, count: "1", until: "0", lapsed: false, body: "0x", signed: "0x52" },
    ],
    said: {
      servers: { keys: [`0x${hex("EE", 32)}`], category: 3 },
      access: {
        owner: `0x${OWNER}`,
        public: false,
        members: [{ account: `0x${DEVELOPER}`, roles: ROLES.developer }, { account: `0x${USER}`, roles: ROLES.user }],
      },
      silent: [],
    },
    ...change,
  };
}

/** A chain reached, played: what each task and each question of the client's own rules is answered, and what was
 *  asked, in order. */
function reached({ app = () => opened(), proof = () => ({ refused: "signature" }), signer = () => ({ verdict: "speaks" }), prefix = "tsalt" } = {}) {
  const asked = [];
  const chain = {
    app: async (name, options) => {
      asked.push({ app: name, options });
      return app(name, options);
    },
    signer: async (account, key) => {
      asked.push({ signer: account, key });
      return signer(account, key);
    },
  };
  const light = {
    status: { chain: { genesis: `0x${GENESIS}`, prefix } },
    memberProof: (bytes, name, key, now) => {
      asked.push({ proof: bytes, name, key, now });
      return proof(bytes);
    },
  };
  return { asked, reached: { light, run: (task) => task(chain) } };
}

const proofOf = (account, key = "account", slug = "passes", grainKey = KEY, expiresAt = NOW + 1000) =>
  ({ proof: { slug, account, grain_key: grainKey, expires_at: expiresAt }, key, signature: hex("09", 64) });

test("an app's record is what the client's task came to: its owner, its keys and its access as its documents say", async () => {
  let now = NOW;
  const { asked, reached: chain } = reached();
  const view = new NamedView(chain, () => now);
  const record = await view.grain("passes");
  assert.deepEqual(record, {
    slug: "passes", owner: OWNER, version: 3, id: hex("cd", 32), registered: 42, updated: 77, retired: null, deposit: "0", manifest: null,
    servers: [hex("ee", 32)], category: 3, public: false,
    members: [{ account: DEVELOPER, roles: ROLES.developer }, { account: USER, roles: ROLES.user }],
  });
  // The first read holds nothing; both kinds of document are asked, so that the client says what they say.
  assert.deepEqual(asked, [{ app: "passes", options: { kinds: [1, 2], holds: {} } }]);
  // The network is the one the chain was reached on — its genesis, and the kind its addresses' prefix names —,
  // never the release's own: a server on a development network reads that network's addresses.
  assert.deepEqual(await view.nodeStatus(), { network: "testnet", genesis: GENESIS, slot: 0, beacon: { height: 0, hash: "" } });
  assert.deepEqual(reachedNetwork(reached({ prefix: "dsalt" }).reached), { name: "devnet", genesis: GENESIS });
  assert.deepEqual(reachedNetwork(reached({ prefix: "salt" }).reached), { name: "mainnet", genesis: GENESIS });
  assert.throws(() => reachedNetwork(reached({ prefix: "xsalt" }).reached), /prefix of no network/);

  // Read again within a block or two: what was read stands, and nothing is asked.
  now += RECORD_MS - 1;
  assert.deepEqual(await view.grain("passes"), record);
  assert.equal(asked.length, 1);
  // Past that, and at once where the reader says so: read anew, and what was read is handed to the read — the
  // manifest and the blobs, which are not fetched again, and the documents, as they were taken.
  now += 1;
  await view.grain("passes");
  const held = { manifest: "0x0102", blobs: [`0x${hex("a1", 32)}`, `0x${hex("a2", 32)}`], documents: ["0x51", "0x52"] };
  assert.deepEqual(asked[1], { app: "passes", options: { kinds: [1, 2], holds: held } });
  await view.grain("passes", true);
  assert.equal(asked.length, 3);
});

test("a read that brings no blob keeps the blobs held before, and takes the documents the task left", async () => {
  let reads = 0;
  const later = () => (reads++ === 0 ? opened() : opened({ blobs: [], documents: [{ kind: 1, count: "3", until: "0", lapsed: false, body: "0x", signed: "0x61" }] }));
  const { asked, reached: chain } = reached({ app: later });
  const view = new NamedView(chain, () => NOW);
  await view.grain("passes", true);
  await view.grain("passes", true);
  await view.grain("passes", true);
  assert.deepEqual(asked[2].options.holds, { manifest: "0x0102", blobs: [`0x${hex("a1", 32)}`, `0x${hex("a2", 32)}`], documents: ["0x61"] });
});

test("of an app's blobs a server holds those its manifest names: a next version that keeps one finds it held, and one named no more is let go", async () => {
  const icon = `0x${hex("a1", 32)}`;
  const [first, second] = [`0x${hex("a2", 32)}`, `0x${hex("b2", 32)}`];
  const manifestOf = (bundle, withIcon = true) => ({
    bytes: bundle === first ? "0x0102" : "0x0103", icon: withIcon ? { hash: icon, size: 68 } : null,
    entry: { sealed: { bundle: { hash: bundle, size: 172 }, start: "index.html", connect: [], content: null } },
  });
  // A next version with another bundle and the icon it had: the read brings the bundle alone, since the icon is held.
  const versions = [
    opened(),
    opened({ manifest: manifestOf(second), blobs: [{ kind: "bundle", hash: second, bytes: "" }] }),
    opened({ manifest: manifestOf(second), blobs: [] }),
    // Then one with no icon, and one that is its chat alone: what the manifest names no more is held no more.
    opened({ manifest: manifestOf(second, false), blobs: [] }),
    opened({ manifest: { bytes: "0x0104", icon: null, entry: "chat" }, blobs: [] }),
  ];
  let read = 0;
  const { asked, reached: chain } = reached({ app: () => versions[Math.min(read++, versions.length - 1)] });
  const view = new NamedView(chain, () => NOW);
  for (let turn = 0; turn < 6; turn += 1) await view.grain("passes", true);
  assert.deepEqual(asked.map((each) => each.options.holds.blobs ?? null), [
    null, [icon, first], [icon, second], [icon, second], [second], [],
  ]);
  assert.deepEqual(asked.map((each) => each.options.holds.manifest ?? null), [null, "0x0102", "0x0103", "0x0103", "0x0103", "0x0104"]);
});

test("a name nobody holds, one that carries no app, and an app with no documents", async () => {
  for (const nothing of [{ record: null, app: null, manifest: null, said: null }, { app: null, manifest: null, said: null }]) {
    const view = new NamedView(reached({ app: () => opened(nothing) }).reached, () => NOW);
    assert.equal(await view.grain("passes"), null);
  }
  // An app that said nothing: no key speaks for it, and it is open to all under its name's owner — the client's
  // reading, taken as it is.
  const silent = { documents: [], said: { servers: null, access: { owner: `0x${OWNER}`, public: true, members: [] }, silent: [] } };
  const record = await new NamedView(reached({ app: () => opened(silent) }).reached, () => NOW).grain("passes");
  assert.deepEqual([record.servers, record.public, record.members, "category" in record], [[], true, [], false]);
});

test("a member's proof is held by the client, and its signer judged by the client's task", async () => {
  const proof = proofOf(DEVELOPER, { ed25519: hex("31", 32) });
  const asking = { genesis: GENESIS, slug: "passes", key: KEY, now: NOW };
  const bytes = `0x${toHex(encodeSignedMemberProof(proof))}`;
  // Refused by the client: it does not hold, and nobody is asked whether its key speaks.
  let played = reached({ proof: () => ({ refused: "signature" }) });
  let view = new NamedView(played.reached);
  assert.equal(await view.holds(proof, asking), false);
  assert.equal(await view.speaks(proof, asking), false);
  assert.deepEqual(played.asked, [{ proof: bytes, name: "passes", key: `0x${KEY}`, now: NOW }, { proof: bytes, name: "passes", key: `0x${KEY}`, now: NOW }]);
  // The account's own key signed it: nothing is left to judge, and no task is run.
  played = reached({ proof: () => ({ account: { address: "dsalt1owner", hex: `0x${DEVELOPER}` }, expires_at: "1", judge: null }) });
  view = new NamedView(played.reached);
  assert.equal(await view.holds(proof, asking), true);
  assert.equal(await view.speaks(proof, asking), true);
  assert.equal(played.asked.filter((each) => "signer" in each).length, 0);
  // A key it names: the task `signer` is asked of the account and the key as the client gave them.
  const judge = { account: "dsalt1developer", key: { ed25519: `0x${hex("31", 32)}` } };
  for (const [verdict, speaks] of [["speaks", true], ["not_a_device", false], ["not_a_phone", false], ["probation", false], ["removing", false], ["dispute", false]]) {
    played = reached({ proof: () => ({ account: { address: judge.account, hex: `0x${DEVELOPER}` }, expires_at: "1", judge }), signer: () => ({ verdict }) });
    view = new NamedView(played.reached);
    assert.equal(await view.speaks(proof, asking), speaks, verdict);
    assert.deepEqual(played.asked.at(-1), { signer: judge.account, key: judge.key });
  }
  // A network that did not answer leaves the question open: it throws, and refuses nothing.
  played = reached({ proof: () => ({ account: { address: judge.account, hex: `0x${DEVELOPER}` }, expires_at: "1", judge }), signer: () => { throw new Error("no relay answered"); } });
  await assert.rejects(new NamedView(played.reached).speaks(proof, asking), /no relay answered/);
});

/** A view played: whether a proof holds and whether its key speaks, counted. */
function playedView({ record = () => null, holds = true, speaks = true } = {}) {
  const asked = { holds: 0, speaks: 0, record: 0 };
  return {
    asked,
    record: async () => { asked.record += 1; return record(); },
    view: {
      nodeStatus: async () => ({ network: "devnet", genesis: GENESIS, slot: 0, beacon: { height: 0, hash: "" } }),
      grain: async () => { asked.record += 1; return record(); },
      holds: async () => { asked.holds += 1; return holds; },
      speaks: async () => { asked.speaks += 1; if (speaks instanceof Error) throw speaks; return speaks; },
    },
  };
}

const record = (open) => ({
  slug: "passes", owner: OWNER, version: 1, id: hex("cd", 32), registered: 0, updated: 0, retired: null, deposit: "0", manifest: null,
  public: open,
  members: [{ account: DEVELOPER, roles: ROLES.developer }, { account: VIEWER, roles: ROLES.viewer }, { account: USER, roles: ROLES.user }],
});

test("a member's proof is held to each rule in the order of what it costs", async () => {
  const asking = { genesis: GENESIS, slug: "passes", key: KEY, now: NOW };
  const judged = async (proof, played) => (await judgeMember(played.view, asking, proof, played.record)).member;
  const none = (problem) => ({ account: null, roles: 0, rights: "none", problem });
  // No proof, another app's, another key's, one past its end or longer than a proof lives: nothing is asked of anyone.
  for (const [proof, problem] of [
    [null, null],
    [proofOf(DEVELOPER, "account", "another"), "mismatch"],
    [proofOf(DEVELOPER, "account", "passes", hex("78", 32)), "mismatch"],
    [proofOf(DEVELOPER, "account", "passes", KEY, NOW), "expired"],
    [proofOf(DEVELOPER, "account", "passes", KEY, NOW + 31 * 86_400_000 + 5 * 60_000 + 1), "expired"],
  ]) {
    const played = playedView({ record: () => record(true) });
    assert.deepEqual(await judged(proof, played), none(problem));
    assert.deepEqual(played.asked, { holds: 0, speaks: 0, record: 0 });
  }
  // A signature that does not hold: the app's record is not read for it.
  let played = playedView({ record: () => record(true), holds: false });
  assert.deepEqual(await judged(proofOf(DEVELOPER), played), none("signature"));
  assert.deepEqual(played.asked, { holds: 1, speaks: 0, record: 0 });
  // An app the network holds no record of, and an account the app does not count: whether its key speaks is not asked.
  played = playedView();
  assert.deepEqual(await judged(proofOf(DEVELOPER), played), none("not_team"));
  for (const [open, account, problem] of [[true, STRANGER, "not_team"], [true, USER, "not_team"], [false, STRANGER, "not_member"]]) {
    played = playedView({ record: () => record(open) });
    assert.deepEqual(await judged(proofOf(account), played), none(problem), `${open} ${account}`);
    assert.deepEqual(played.asked, { holds: 1, speaks: 0, record: 1 });
  }
  // A key that does not speak for the account it names.
  played = playedView({ record: () => record(false), speaks: false });
  assert.deepEqual(await judged(proofOf(DEVELOPER), played), none("signer"));
  // And whom a proof shows: the owner by the name's record, the team by its roles, a private app's user.
  for (const [open, account, roles, rights] of [
    [true, OWNER, ROLES.user | ROLES.developer | ROLES.viewer, "owner"],
    [true, DEVELOPER, ROLES.developer, "developer"],
    [false, VIEWER, ROLES.viewer, "viewer"],
    [false, USER, ROLES.user, "user"],
  ]) {
    played = playedView({ record: () => record(open) });
    assert.deepEqual(await judged(proofOf(account), played), { account, roles, rights, problem: null });
    assert.deepEqual(played.asked, { holds: 1, speaks: 1, record: 1 });
  }
});

test("a page's sign-ins read an app's members with no chat, and a network that did not answer refuses nobody", async () => {
  const events = [];
  const log = (level, event, meta) => events.push([level, event, meta]);
  let played = playedView({ record: () => record(false) });
  let members = new Members({ slug: "passes", view: played.view, now: () => NOW, log });
  assert.deepEqual(await members.member(proofOf(VIEWER), KEY), { account: VIEWER, roles: ROLES.viewer, rights: "viewer", problem: null });
  assert.deepEqual(await members.member(proofOf(STRANGER), KEY), { account: null, roles: 0, rights: "none", problem: "not_member" });
  assert.deepEqual(await members.member(null, KEY), { account: null, roles: 0, rights: "none", problem: null });
  // The journal names what happened and the rights it came to: no account, no key.
  assert.deepEqual(events, [["info", "signin_member", { rights: "viewer" }], ["info", "signin_member_refused", { reason: "not_member" }]]);
  assert.ok(!JSON.stringify(events).includes(VIEWER) && !JSON.stringify(events).includes(KEY));
  await assert.rejects(members.member(proofOf(VIEWER), "not a key"), TypeError);
  // The network did not say: unchecked, to be asked again — never "not one of yours".
  played = playedView({ record: () => record(false), speaks: new Error("no relay answered") });
  members = new Members({ slug: "passes", view: played.view, now: () => NOW });
  await assert.rejects(members.member(proofOf(VIEWER), KEY), (error) => error instanceof ChatMemberUnchecked && /no relay answered/.test(error.message));
  // A failure that names a relay by its address is told without it, to the journal and to the page alike.
  const told = [];
  played = playedView({ record: () => record(false), speaks: new Error("connect ECONNREFUSED 203.0.113.7:30335 (wss://203.0.113.7:30335/)") });
  members = new Members({ slug: "passes", view: played.view, now: () => NOW, log: (level, event, meta) => told.push([level, event, meta]) });
  await assert.rejects(members.member(proofOf(VIEWER), KEY), (error) => error instanceof ChatMemberUnchecked && !/203\.0\.113/.test(error.message));
  assert.equal(told[0][1], "signin_member_unchecked");
  assert.ok(!/203\.0\.113/.test(JSON.stringify(told)) && /<relay>/.test(told[0][2].reason), JSON.stringify(told));
  played = playedView({ record: () => { throw new Error("no relay answered"); } });
  members = new Members({ slug: "passes", view: played.view, now: () => NOW });
  await assert.rejects(members.member(proofOf(VIEWER), KEY), ChatMemberUnchecked);
});

test("a proof of an account's own key names no key: one byte where a device's key stood", () => {
  const signed = proofOf(DEVELOPER);
  const bytes = encodeSignedMemberProof(signed);
  const proved = encodeMemberProof(signed.proof);
  assert.equal(bytes.length, proved.length + 1 + 64);
  assert.equal(bytes[proved.length], 2);
  assert.deepEqual(decodeSignedMemberProof(bytes), signed);
  // A device's key reads as it did, and a form nobody knows is none.
  const device = proofOf(DEVELOPER, { ed25519: hex("31", 32) });
  assert.deepEqual(decodeSignedMemberProof(encodeSignedMemberProof(device)), device);
  const unknown = Uint8Array.from(bytes);
  unknown[proved.length] = 3;
  assert.throws(() => decodeSignedMemberProof(unknown), TypeError);
  // Its signature is typed data under a network's domain — the chain's rule, read by the chain's client: by the
  // registry's rule, which this package holds for a developer's own computer, such a proof is nobody's.
  assert.equal(memberProofProblem(signed, { genesis: GENESIS, slug: "passes", grainKey: KEY, controller: null, now: NOW }), "signature");
});

test("what a server's reads of an app left it is kept between its runs, and handed to its first read", async () => {
  const file = join(scratch("named-view-"), "state", "app-holds.json");
  const held = { manifest: "0x0102", blobs: [`0x${hex("a1", 32)}`, `0x${hex("a2", 32)}`], documents: ["0x51", "0x52"] };
  // A first run: nothing is held, and what the read left is written — whole, and for its owner alone.
  const first = reached();
  await new NamedView(first.reached, () => NOW, fileAppHolds(file, GENESIS)).grain("passes");
  assert.deepEqual(first.asked[0].options.holds, {});
  assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), { genesis: GENESIS, apps: { passes: held } });
  assert.equal(statSync(file).mode & 0o777, 0o600);
  // The next run hands its first read what the last one took: a keeper that fell behind gives this server no older
  // document than it held. A read that leaves the same is not written again.
  const written = statSync(file).mtimeMs;
  const second = reached();
  const view = new NamedView(second.reached, () => NOW, fileAppHolds(file, GENESIS));
  await view.grain("passes");
  await view.grain("passes", true);
  assert.deepEqual(second.asked.map((each) => each.options.holds), [held, held]);
  assert.equal(statSync(file).mtimeMs, written);
  // Another app's holds stand beside it, and each app is handed its own.
  const store = fileAppHolds(file, GENESIS);
  store.save("other", { blobs: [], documents: ["0x77"] });
  assert.deepEqual(store.load("passes"), held);
  assert.deepEqual(store.load("other"), { blobs: [], documents: ["0x77"] });
  assert.equal(store.load("constructor"), undefined, "an app nothing was kept of, whatever its name");
  // Another network's file holds nothing of this one's apps, and neither does a file that does not read or holds
  // what is no server's to keep: the app is read whole again.
  assert.equal(fileAppHolds(file, hex("cd", 32)).load("passes"), undefined);
  for (const text of ["", "{", "[]", JSON.stringify({ genesis: GENESIS, apps: null }),
    JSON.stringify({ genesis: GENESIS, apps: { passes: { documents: ["51"] } } }),
    JSON.stringify({ genesis: GENESIS, apps: { passes: { documents: "0x51" } } }),
    JSON.stringify({ genesis: GENESIS, apps: { passes: { manifest: 7 } } }),
    JSON.stringify({ genesis: GENESIS, apps: { passes: { blobs: ["0xZZ"] } } }),
    JSON.stringify({ genesis: GENESIS, apps: { passes: "0x51" } })]) {
    writeFileSync(file, text);
    assert.equal(fileAppHolds(file, GENESIS).load("passes"), undefined, text);
  }
  // A store that cannot be written costs the next start its memory, never this read.
  const nowhere = fileAppHolds(join(file, "under-a-file", "holds.json"), GENESIS);
  assert.notEqual(await new NamedView(reached().reached, () => NOW, nowhere).grain("passes"), null);
});

test("what the client will not take of what a server held is let go, and the app read whole", async () => {
  const file = join(scratch("named-view-"), "app-holds.json");
  const store = fileAppHolds(file, GENESIS);
  store.save("passes", { blobs: [], documents: ["0x00"] });
  // The client refuses what it was handed: the read is made again holding nothing, once, and what it leaves is kept.
  const refusing = reached({ app: (_name, options) => {
    if ((options.holds.documents ?? []).length > 0) throw new Refused("holds", "a document the host holds does not read");
    return opened();
  } });
  const view = new NamedView(refusing.reached, () => NOW, store);
  assert.notEqual(await view.grain("passes"), null);
  assert.deepEqual(refusing.asked.map((each) => each.options.holds), [{ blobs: [], documents: ["0x00"] }, {}]);
  assert.deepEqual(store.load("passes").documents, ["0x51", "0x52"]);
  // Holding nothing, the refusal is the read's own: thrown, and asked once.
  const bare = reached({ app: () => { throw new Refused("holds", "a manifest of 16 KiB"); } });
  await assert.rejects(new NamedView(bare.reached, () => NOW).grain("passes"), Refused);
  assert.equal(bare.asked.length, 1);
  // Any other failure — a relay that did not answer, another refusal — lets nothing go: the server holds what it held.
  for (const failure of [new Error("no relay answered"), new Refused("unserved", "no keeper")]) {
    let fail = false;
    const flaky = reached({ app: () => { if (fail) throw failure; return opened(); } });
    const kept = new NamedView(flaky.reached, () => NOW);
    await kept.grain("passes", true);
    fail = true;
    await assert.rejects(kept.grain("passes", true), failure);
    fail = false;
    await kept.grain("passes", true);
    assert.equal(flaky.asked.length, 3, "the failed read was not made again holding nothing");
    assert.deepEqual(flaky.asked[2].options.holds.documents, ["0x51", "0x52"]);
  }
});

test("a name that carries no app now withdraws no document: what was held stands for the app's return", async () => {
  let gone = false;
  const { asked, reached: chain } = reached({ app: () => (gone ? opened({ app: null, manifest: null, said: null, blobs: [], documents: [] }) : opened()) });
  const view = new NamedView(chain, () => NOW);
  await view.grain("passes", true);
  gone = true;
  assert.equal(await view.grain("passes", true), null);
  gone = false;
  await view.grain("passes", true);
  assert.deepEqual(asked[2].options.holds, { manifest: "0x0102", blobs: [`0x${hex("a1", 32)}`, `0x${hex("a2", 32)}`], documents: ["0x51", "0x52"] });
});

test("what a client held is kept in a file between its host's runs, of its own network alone", () => {
  const file = join(scratch("named-view-"), "state", "chain.json");
  assert.equal(keptChain(file, GENESIS), undefined, "nothing kept yet");
  keepChain(file, { save: () => "what the client holds" }, GENESIS);
  assert.equal(keptChain(file, GENESIS), "what the client holds");
  assert.equal(statSync(file).mode & 0o777, 0o600);
  assert.equal(keptChain(file, hex("cd", 32)), undefined, "another network's start is not this one's");
  assert.equal(keptChain(file), undefined, "nor the release's own");
  for (const text of ["", "{", JSON.stringify({ genesis: GENESIS }), JSON.stringify({ genesis: GENESIS, saved: 7 })]) {
    writeFileSync(file, text);
    assert.equal(keptChain(file, GENESIS), undefined, text);
  }
  // A place that cannot be written costs the next run a start from the checkpoint, and throws nothing.
  keepChain(join(file, "under-a-file", "chain.json"), { save: () => "x" }, GENESIS);
});

test("an app's team is its owner, who has every role, then who develops or views it: a member who only uses it is not on it", () => {
  const record = {
    owner: OWNER, public: false,
    members: [{ account: DEVELOPER, roles: ROLES.developer | ROLES.user }, { account: USER, roles: ROLES.user }, { account: VIEWER, roles: ROLES.viewer }],
  };
  assert.deepEqual(teamOf(record, { [DEVELOPER]: "tsalt1qdeveloper" }), [
    { account: OWNER, owner: true, roles: ROLES.user | ROLES.developer | ROLES.viewer, address: null },
    { account: DEVELOPER, owner: false, roles: ROLES.developer | ROLES.user, address: "tsalt1qdeveloper" },
    { account: VIEWER, owner: false, roles: ROLES.viewer, address: null },
  ]);
  // A record that names no members: its owner alone.
  assert.deepEqual(teamOf({ owner: OWNER }).map((member) => member.account), [OWNER]);
});
