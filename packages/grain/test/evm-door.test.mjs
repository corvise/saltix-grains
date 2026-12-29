// The wallet's door to other EVM networks as the simulator plays it (Saltix 70-evm-for-apps §5–§7), over the judge Saltix
// has: the chain's client the SDK carries. What Saltix's own door answers, this one does (GrainEvmTest.kt).
import test from "node:test";
import assert from "node:assert/strict";
import { chainModule } from "../../server/dist/index.js";
import { GrainError } from "../dist/index.js";
import { BridgeLimiter, EVM_KINDS, EVM_NEXT_MS, EvmDoor, isBridgeMethod, permissionRule } from "../dist/rules.js";

const chain = await chainModule();
const judge = (ask) => chain.call({ op: "evm", ask });
const SEED = "0x9dfc3c64c2f8bede1533b6a79f8570e5943e0b8fd1cf77107adf7b72cef42185d564a3aee24cab43f80e3c4538087d70fc824eabbad596a23c97b6ee8322ccc0";
const { address } = judge({ is: "address", seed: SEED });
const declared = judge({ is: "declared", file: "0x" + Buffer.from('{"v": 1, "chains": [42161, 8453, 999999]}').toString("hex") });
const payment = { chainId: 42161, nonce: 8, to: "0x3333333333333333333333333333333333333333", value: "1000000000000000", gas: 100000, maxFeePerGas: "40000000", maxPriorityFeePerGas: 0 };

/** A wallet: `yes` answers its sheets; what they showed is in `shown`. */
function wallet({ agreed = [42161, 8453], accounts = [{ address, signer: "phone" }], makes = true, yes = true } = {}) {
  const w = {
    now: 1_000_000, shown: [], networks: [...agreed], yes, judge,
    accounts: () => accounts, makes: () => makes, agreed: () => w.networks,
    async agree(networks) {
      w.shown.push(networks.map((n) => n.name));
      if (typeof w.yes === "function") return w.yes(networks);
      if (!w.yes) return null;
      w.networks.push(...networks.map((n) => n.id));
      return w.networks;
    },
    async sign(asked, reading) {
      w.shown.push(reading);
      if (typeof w.yes === "function") return w.yes(asked);
      return w.yes ? judge({ is: "sign", ...asked, seed: SEED }).signed : null;
    },
  };
  return w;
}
const door = (w, of = declared) => new EvmDoor(of, ["dex.example"], w, () => w.now);

test("nobody is told the address before the person agreed, on a tap", async () => {
  const w = wallet({ agreed: [] });
  const d = door(w);
  assert.deepEqual(d.account(), { accounts: [], chains: [], why: "no_consent" });
  assert.equal((await d.sign("transaction", payment, true)).why, "no_consent");
  const untapped = await d.request(false);
  assert.deepEqual([untapped.refuse, untapped.why], [4100, "no_tap"]);
  assert.deepEqual(w.shown, []);
  w.yes = false;
  assert.equal((await d.request(true)).refuse, 4001);
  w.yes = true;
  assert.deepEqual((await d.request(true)).answer, { accounts: [{ address, signer: "phone" }], chains: [42161, 8453] });
  assert.deepEqual(w.shown.at(-1), ["Arbitrum One", "Base"], "the declared networks Saltix knows");
  const before = w.shown.length;
  await d.request(true);
  assert.equal(w.shown.length, before, "nothing left to ask");
});

test("an app that has a part of it keeps it where the rest is declined or no tap was; one that declares none has nothing", async () => {
  const w = wallet({ agreed: [42161], yes: false });
  for (const tapped of [false, true]) assert.deepEqual((await door(w).request(tapped)).answer.chains, [42161]);
  assert.equal((await door(w, null).sign("transaction", payment, true)).why, "undeclared");
  const keyless = wallet({ agreed: [], accounts: [], makes: false });
  assert.deepEqual((await door(keyless).request(true)).answer, { accounts: [], chains: [], why: "no_key" });
  assert.deepEqual(keyless.shown, [], "nobody is asked for what there is not");
});

test("a signature is of a tap, and one more may follow it", async () => {
  const w = wallet();
  const d = door(w);
  assert.equal((await d.sign("transaction", payment, false)).why, "no_tap");
  const { answer } = await d.sign("transaction", payment, true);
  assert.match(answer.raw, /^0x02/);
  assert.match(answer.hash, /^0x[0-9a-f]{64}$/);
  assert.deepEqual([w.shown[0].class, w.shown[0].action.amount.written, w.shown[0].network.name], ["payment", "0.001", "Arbitrum One"]);
  w.now += EVM_NEXT_MS;
  assert.deepEqual((await d.sign("transaction", payment, false)).answer, answer, "the same request, the same bytes");
  assert.equal((await d.sign("transaction", payment, false)).why, "no_tap", "one, and no more");
  await d.sign("transaction", payment, true);
  w.now += EVM_NEXT_MS + 1;
  assert.equal((await d.sign("transaction", payment, false)).why, "no_tap", "nor later");
  await d.sign("transaction", payment, true);
  w.yes = false;
  assert.equal((await d.sign("message", { message: "hello" }, false)).refuse, 4001);
  w.yes = true;
  assert.equal((await d.sign("message", { message: "hello" }, false)).why, "no_tap", "a decline lets nothing follow");
});

test("what the rules refuse is shown to nobody, by the judge's own words", async () => {
  const w = wallet();
  const d = door(w);
  const refused = async (kind, request) => {
    const { refuse, why } = await d.sign(kind, request, true);
    return [refuse, why];
  };
  assert.deepEqual(await refused("transaction", { ...payment, chainId: 1 }), [4902, "network"]);
  assert.deepEqual(await refused("transaction", { ...payment, gas: undefined }), [-32602, "form"]);
  assert.deepEqual(await refused("transaction", { ...payment, authorizationList: [] }), [4100, "delegation"]);
  assert.deepEqual(await refused("message", { message: "0x" + "ab".repeat(32) }), [4100, "digest"]);
  assert.deepEqual(w.shown, []);
  const elsewhere = wallet({ accounts: [{ address, signer: null }] });
  assert.equal((await door(elsewhere).sign("transaction", payment, true)).why, "elsewhere");
});

test("one request is before the person at a time, and a wallet that failed is never told as a decline", async () => {
  const w = wallet();
  let let_go;
  w.yes = () => new Promise((resolve) => { let_go = () => resolve({ raw: "0x02" }); });
  const d = door(w);
  const first = d.sign("transaction", payment, true);
  const second = await d.sign("transaction", payment, true);
  assert.deepEqual([second.refuse, second.why], [4290, "busy"]);
  let_go();
  assert.deepEqual((await first).answer, { raw: "0x02" });
  w.yes = () => { throw new Error("no answer of the device"); };
  const failed = await d.sign("transaction", payment, true);
  assert.equal(failed.refuse, 5000);
  assert.ok(!failed.message.includes("device"), "the reason is the wallet's own");
});

test("a wallet's own refusal is told as it is, and an address it turned out not to have as `no_key`", async () => {
  const w = wallet({ yes: () => { throw new GrainError(4100, "that browser is not the account's", { why: "not_linked" }); } });
  const d = door(w);
  const refusal = { refuse: 4100, message: "that browser is not the account's", why: "not_linked" };
  assert.deepEqual(await d.sign("transaction", payment, true), refusal);
  assert.equal((await d.sign("transaction", payment, false)).why, "no_tap", "it lets nothing follow");
  const asked = wallet({ agreed: [], accounts: [] });
  asked.yes = w.yes;
  assert.deepEqual(await door(asked).request(true), refusal);
  // The wallet that keeps the key is elsewhere: that there is none is heard once the person has agreed.
  asked.yes = (networks) => networks.map((n) => n.id);
  assert.deepEqual((await door(asked).request(true)).answer, { accounts: [], chains: [], why: "no_key" });
  asked.yes = () => { throw new Error("no relay"); };
  await assert.rejects(door(asked).request(true), /no relay/);
});

test("the four methods are the bridge's, need no permission of the manifest, and two signatures may come at once", () => {
  for (const method of ["grain_evm_account", ...Object.keys(EVM_KINDS)]) {
    assert.ok(isBridgeMethod(method), method);
    assert.equal(permissionRule(method, 0), null, method);
  }
  const limiter = new BridgeLimiter();
  assert.deepEqual([0, 0, 0, 2_001].map((at) => limiter.take("grain_evm_signTypedData", at)), ["ok", "ok", "rate_limited", "ok"]);
});
