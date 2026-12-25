// A name looked for with nobody told which (src/names.ts; Saltix 55-issuers §5.6, A1 to A5): what a relay is asked, over
// a reach the test plays. The marks, a commitment and its age are the chain's client's own, tested with it.
import test from "node:test";
import assert from "node:assert/strict";
import { appChain, freeName, purchaseOf, purchaseStands, unsaidName } from "../dist/index.js";

const ISSUER = `0x${"ee".repeat(20)}`;
const PRICE = (10n ** 19n).toString();

/** A network of two relays: what each says of the names it marks, and all that each was asked. */
function reachOf(world = {}) {
  const w = { commits: true, issuer: ISSUER, marks: { one: ["annabella"], other: ["annabella"] }, silent: new Set(), alone: false, held: new Set(["annabella"]), made: null, ...world };
  const asked = [];
  const answer = (marks) => (names) => ({
    height: 9, names: names.map((name) => {
      const why = name === "salarium" ? "reserved" : name.length < 8 ? "auction" : marks === null ? "no_marks" : marks.includes(name) ? "held" : null;
      return { name, free: why === null ? true : why === "no_marks" ? null : false, why };
    }),
  });
  const reach = (relay) => ({
    light: { namesFree: answer(null) },
    others: () => (w.alone || relay === "other" ? reach(relay) : reach("other")),
    run: (task) => task({
      async namesFree(names) {
        asked.push([relay, "marks"]);
        if (w.silent.has(relay)) throw new Error("no answer");
        return answer(w.marks[relay])(names);
      },
      async records(keys) {
        asked.push([relay, ...keys.map((key) => JSON.stringify(key))]);
        return {
          height: 12, header: { version: 16, slot: 1, base_fee: "1" },
          records: keys.map((key) => ({
            record: "name_purchase" in key ? { commits: w.commits, issuer: w.issuer, price: PRICE, made: w.made, clock: "50", height: "12" }
              : "name_held" in key ? (w.held.has(key.name_held) ? { owner: ISSUER, version: 1, kept: null } : null) : null,
          })),
        };
      },
    }),
  });
  const reached = reach("one");
  if (w.alone) reached.others = () => reached;
  return { reached, asked, world: w };
}

test("a free name is told by the marks of another relay than the one that reads, and named to none", async () => {
  const { reached, asked } = reachOf();
  assert.deepEqual(await freeName(reached, "bellatrix"), { price: PRICE, issuer: ISSUER, height: 12 });
  assert.deepEqual(asked.map(([relay, what]) => [relay, what === "marks"]), [["one", false], ["other", true]]);
  assert.doesNotMatch(JSON.stringify(asked), /bellatrix/);
  assert.equal(await freeName(reached, "annabella"), null);
});

test("a name sold by auction or never sold is known at home, and one the network sells as before is asked by its name", async () => {
  const { reached, asked } = reachOf();
  assert.equal(await freeName(reached, "anna"), null);
  assert.equal(await freeName(reached, "salarium"), null);
  assert.deepEqual(asked, []);
  for (const world of [{ commits: false }, { issuer: null }]) {
    const before = reachOf(world);
    assert.equal(await freeName(before.reached, "bellatrix"), null);
    assert.equal(before.asked.length, 1, "no marks are asked for");
  }
});

test("the marks are the reading relay's own where the others give none, and with none at all nobody is asked by the name", async () => {
  const one = reachOf({ silent: new Set(["other"]) });
  assert.notEqual(await freeName(one.reached, "bellatrix"), null);
  assert.deepEqual(one.asked.map(([relay]) => relay), ["one", "other", "one"]);
  const alone = reachOf({ alone: true });
  assert.notEqual(await freeName(alone.reached, "bellatrix"), null);
  assert.deepEqual(alone.asked.map(([relay]) => relay), ["one", "one"]);
  const none = reachOf({ silent: new Set(["one", "other"]) });
  await assert.rejects(freeName(none.reached, "bellatrix"), /no answer/);
  await assert.rejects(appChain(none.reached, null).standing("bellatrix", null, 0), /no answer/);
  assert.doesNotMatch(JSON.stringify(none.asked), /bellatrix/);
});

test("where a name and its app's price stand is read under another name while the name is free, and by the name once it was told", async () => {
  const { reached, asked, world } = reachOf();
  const signer = { address: "tsalt1qme", hex: `0x${"aa".repeat(20)}`, key: `0x${"0b".repeat(32)}`, secret: new Uint8Array(32) };
  const chain = appChain(reached, signer);
  const standing = await chain.standing("bellatrix", null, 0);
  assert.deepEqual([standing.free.price, standing.held, standing.sale], [PRICE, null, null]);
  assert.doesNotMatch(JSON.stringify(asked), /bellatrix/);
  assert.match(asked.at(-1)[1], /^\{"name_held":"[a-z]{32}"\}$/);
  // A purchase's call that says the name tells it: the record after it is the name's own, whatever the marks say yet.
  await chain.send({ buy_name: { name: "bellatrix", issuer: ISSUER } }, 0n, standing).catch(() => {});
  world.held.add("bellatrix");
  const marks = () => asked.filter(([, what]) => what === "marks").length;
  const before = marks();
  assert.equal((await chain.standing("bellatrix", null, 0)).free, null);
  assert.equal(asked.at(-1)[1], '{"name_held":"bellatrix"}');
  assert.equal(marks(), before);
  // A taken name is asked by its name, and by it again.
  assert.notEqual((await chain.standing("annabella", null, 0)).held, null);
  assert.equal(marks(), before + 1);
  await chain.standing("annabella", null, 0);
  assert.equal(marks(), before + 1);
});

test("a purchase's secret is its own, and where nothing stands paid for it there is nothing to take", async () => {
  const [one, two] = [purchaseOf("bellatrix", "tsalt1qme", { issuer: ISSUER }), purchaseOf("bellatrix", "tsalt1qme", { issuer: ISSUER })];
  assert.match(one.secret, /^0x[0-9a-f]{64}$/);
  assert.notEqual(one.secret, two.secret);
  assert.match(unsaidName(), /^[a-z]{32}$/);
  const { reached, world } = reachOf();
  assert.equal(await purchaseStands(reached, one), null);
  world.made = { at: { clock: "10", height: "3" }, takes: { clock: "100", height: "19" }, expires: "9", ripe: false };
  assert.deepEqual(await purchaseStands(reached, one), { ...world.made, clock: "50" });
});
