// Signatures on other EVM networks as a page asks for them (Saltix 70-evm-for-apps §9; bridge 6): what `grain.evm` sends
// the wallet, and the provider a library of Ethereum's speaks to — what it asks the wallet, what it asks the app's own
// node, and what it does when that node does not answer.
import test from "node:test";
import assert from "node:assert/strict";
import { grain, GrainError, EvmNodeError, ErrorCode, EVM_BRIDGE, evmProvider, _reset } from "../dist/index.js";

const ADDRESS = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";
const OLD = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8";
const TO = "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC";
const HASH = "0x" + "ab".repeat(32);
const given = { accounts: [{ address: ADDRESS, signer: "phone" }], chains: [42161] };
const none = { accounts: [], chains: [], why: "no_consent" };

/** A Saltix: `answers` by the method, a function of the params or what to answer; what it was asked is `sent`. */
function saltix(answers = {}, bridge = EVM_BRIDGE) {
  const sent = [];
  const heard = new Map();
  globalThis.saltix = {
    isGrain: true,
    request: async ({ method, params }) => {
      sent.push([method, params]);
      if (method === "grain_info") return { bridge };
      const a = answers[method];
      if (a === undefined) throw { code: 4200, message: `no ${method}` };
      return typeof a === "function" ? a(params) : a;
    },
    on: (event, h) => { if (!heard.has(event)) heard.set(event, new Set()); heard.get(event).add(h); },
    off: (event, h) => heard.get(event)?.delete(h),
  };
  _reset();
  return { sent, tell: (event, data) => heard.get(event)?.forEach((h) => h(data)) };
}

/** A node: `answers` by the method, a value, a function, or an Error to fail with; `asked` is what it was asked. */
function node(answers) {
  const asked = [];
  const fetch = async (url, { body }) => {
    const { id, method, params } = JSON.parse(body);
    asked.push([url, method, params]);
    let a = answers[method];
    if (typeof a === "function") a = a(params);
    if (a instanceof Error) throw a;
    const error = a === undefined ? { code: -32601, message: `no ${method}` } : a?.error;
    return new Response(JSON.stringify(error ? { jsonrpc: "2.0", id, error } : { jsonrpc: "2.0", id, result: a }));
  };
  return { asked, fetch };
}

const RPC = { 42161: "https://arbitrum.example/rpc", 8453: "https://base.example/rpc" };
const reading = {
  eth_getTransactionCount: "0x7", eth_estimateGas: "0xc350", eth_gasPrice: "0x989680",
  eth_getBlockByNumber: { baseFeePerGas: "0x989680" }, eth_maxPriorityFeePerGas: "0x0", eth_sendRawTransaction: HASH,
};
const by = (n) => ({ rpc: RPC, chainId: 42161, fetch: n.fetch });
const refused = (code, why) => (e) => {
  assert.ok(e instanceof GrainError, String(e));
  assert.equal(e.code, code);
  if (why) assert.equal(e.data?.why, why);
  return true;
};

test("the four calls go to the wallet as it reads them: bigints as digits, nothing left undefined", async () => {
  const { sent } = saltix({
    grain_evm_account: given, grain_evm_signTransaction: { raw: "0x02", hash: HASH },
    grain_evm_signTypedData: { signature: "0x11" }, grain_evm_signMessage: { signature: "0x22" },
  });
  assert.deepEqual(await grain.evm.account(), given);
  assert.deepEqual(await grain.evm.account({ ask: true }), given);
  const tx = { chainId: 42161, nonce: 0, to: TO, value: 10n ** 18n, data: undefined, gas: "21000", maxFeePerGas: 1n, maxPriorityFeePerGas: 0 };
  assert.deepEqual(await grain.evm.signTransaction(tx), { raw: "0x02", hash: HASH });
  assert.equal(await grain.evm.signTypedData({ chainId: 42161, typedData: { message: { amount: 5n } } }), "0x11");
  assert.equal(await grain.evm.signTypedData({ chainId: 42161, typedData: "{}" }), "0x11");
  assert.equal(await grain.evm.signMessage({ message: "привет", from: ADDRESS }), "0x22");
  assert.deepEqual(sent, [
    ["grain_evm_account", {}], ["grain_evm_account", { ask: true }],
    ["grain_evm_signTransaction", { chainId: 42161, nonce: 0, to: TO, value: "1000000000000000000", gas: "21000", maxFeePerGas: "1", maxPriorityFeePerGas: 0 }],
    ["grain_evm_signTypedData", { chainId: 42161, typedData: '{"message":{"amount":"5"}}' }],
    ["grain_evm_signTypedData", { chainId: 42161, typedData: "{}" }],
    ["grain_evm_signMessage", { message: "привет", from: ADDRESS }],
  ]);
});

test("a refusal keeps the wallet's word, and an older Saltix says it has no such method", async () => {
  saltix({ grain_evm_signMessage: () => { throw { code: 4100, message: "no", data: { why: "digest" } }; } });
  await assert.rejects(grain.evm.signMessage({ message: "x" }), refused(ErrorCode.NotPermitted, "digest"));
  await assert.rejects(grain.evm.account(), refused(ErrorCode.Unsupported));
});

test("a library connects: the address is asked for once it is needed, and never by reading", async () => {
  let agreed = false;
  const { sent } = saltix({ grain_evm_account: (p) => { if (p.ask) agreed = true; return agreed ? given : none; } });
  const p = grain.evm.provider(by(node(reading)));
  assert.deepEqual(await p.request({ method: "eth_accounts" }), []);
  assert.ok(!sent.some(([, params]) => params?.ask), "reading asks the person nothing");
  assert.deepEqual(await p.request({ method: "eth_requestAccounts" }), [ADDRESS]);
  assert.deepEqual(await p.request({ method: "eth_requestAccounts" }), [ADDRESS]);
  assert.equal(sent.filter(([, params]) => params?.ask).length, 1, "asked once");
  assert.equal(await p.request({ method: "eth_chainId" }), "0xa4b1");
  assert.equal(await p.request({ method: "net_version" }), "42161");
});

test("an account with no address there, and a person who declines, are told apart", async () => {
  saltix({ grain_evm_account: { accounts: [], chains: [], why: "no_key" } });
  await assert.rejects(grain.evm.provider(by(node(reading))).request({ method: "eth_requestAccounts" }), refused(ErrorCode.NotPermitted, "no_key"));
  saltix({ grain_evm_account: (p) => { if (p.ask) throw { code: 4001, message: "declined" }; return none; } });
  await assert.rejects(grain.evm.provider(by(node(reading))).request({ method: "eth_requestAccounts" }), refused(ErrorCode.UserRejected));
});

test("a payment is filled by the app's node, signed by the wallet and sent by the node", async () => {
  const { sent } = saltix({ grain_evm_account: given, grain_evm_signTransaction: { raw: "0x02ff", hash: HASH } });
  const n = node(reading);
  const p = grain.evm.provider(by(n));
  assert.equal(await p.request({ method: "eth_sendTransaction", params: [{ from: ADDRESS, to: TO, value: "0x1", data: "0x1234" }] }), HASH);
  assert.deepEqual(sent.at(-1), ["grain_evm_signTransaction", {
    chainId: 42161, from: ADDRESS, to: TO, value: "0x1", data: "0x1234", nonce: "7",
    gas: "62500", maxFeePerGas: "20000000", maxPriorityFeePerGas: "0",
  }]);
  assert.deepEqual(n.asked.at(-1), [RPC[42161], "eth_sendRawTransaction", ["0x02ff"]]);
  assert.deepEqual(n.asked.find(([, m]) => m === "eth_getTransactionCount")[2], [ADDRESS, "pending"]);
});

test("what the library gave is never asked again, an older kind's price is offered whole, a plain payment takes its own gas", async () => {
  const { sent } = saltix({ grain_evm_account: { ...given, chains: [42161, 8453] }, grain_evm_signTransaction: { raw: "0x02", hash: HASH } });
  const n = node({ ...reading, eth_estimateGas: "0x5208" });
  const p = grain.evm.provider(by(n));
  await p.request({ method: "eth_sendTransaction", params: [{ to: TO, nonce: "0x1", gasLimit: "0x5208", gasPrice: "0x3b9aca00", type: "0x0", input: "0x", chainId: "0x2105" }] });
  assert.deepEqual(n.asked.map(([url, m]) => [url, m]), [[RPC[8453], "eth_sendRawTransaction"]], "the network it names, and nothing asked");
  assert.deepEqual(sent.at(-1)[1], { chainId: 8453, from: ADDRESS, to: TO, nonce: "0x1", gas: "0x5208", data: "0x", maxFeePerGas: "0x3b9aca00", maxPriorityFeePerGas: "0x3b9aca00" });
  await p.request({ method: "eth_sendTransaction", params: [{ from: ADDRESS, to: TO }] });
  assert.equal(sent.at(-1)[1].gas, "21000");
});

test("fees: the tip where the node names none, and a cap the library gave holds the tip under it", async () => {
  const { sent } = saltix({ grain_evm_account: given, grain_evm_signTransaction: { raw: "0x02", hash: HASH } });
  const quiet = { ...reading, eth_gasPrice: "0x64", eth_getBlockByNumber: { baseFeePerGas: "0x50" }, eth_maxPriorityFeePerGas: undefined };
  await grain.evm.provider(by(node(quiet))).request({ method: "eth_sendTransaction", params: [{ from: ADDRESS, to: TO }] });
  assert.equal(sent.at(-1)[1].maxPriorityFeePerGas, "20", "the price over the base fee");
  assert.equal(sent.at(-1)[1].maxFeePerGas, "180");
  await grain.evm.provider(by(node({ ...quiet, eth_maxPriorityFeePerGas: "0x64" }))).request({ method: "eth_sendTransaction", params: [{ from: ADDRESS, to: TO, maxFeePerGas: "0x5a" }] });
  assert.equal(sent.at(-1)[1].maxFeePerGas, "90");
  assert.equal(sent.at(-1)[1].maxPriorityFeePerGas, "90");
});

test("a delegation of the address goes to the wallet as it came, for it to refuse", async () => {
  const { sent } = saltix({ grain_evm_account: given, grain_evm_signTransaction: () => { throw { code: 4100, message: "no", data: { why: "delegation" } }; } });
  const list = [{ chainId: "0xa4b1", address: TO, nonce: "0x0" }];
  await assert.rejects(grain.evm.provider(by(node(reading))).request({ method: "eth_sendTransaction", params: [{ from: ADDRESS, to: TO, type: "0x4", authorizationList: list }] }), refused(4100, "delegation"));
  assert.deepEqual(sent.at(-1)[1].authorizationList, list);
  assert.equal(sent.at(-1)[1].type, "0x4");
});

test("a lost answer sends the same bytes again, and what the node has already is sent", async () => {
  const { sent } = saltix({ grain_evm_account: given, grain_evm_signTransaction: { raw: "0x02ff", hash: HASH } });
  const pay = { method: "eth_sendTransaction", params: [{ from: ADDRESS, to: TO }] };
  // Lost once, and the node does not have it: the same bytes, not a second signature.
  let times = 0;
  const lossy = node({ ...reading, eth_sendRawTransaction: () => (++times === 1 ? new TypeError("fetch failed") : HASH), eth_getTransactionByHash: null });
  assert.equal(await grain.evm.provider(by(lossy)).request(pay), HASH);
  assert.deepEqual(lossy.asked.filter(([, m]) => m === "eth_sendRawTransaction").map(([, , p]) => p), [["0x02ff"], ["0x02ff"]]);
  assert.equal(sent.filter(([m]) => m === "grain_evm_signTransaction").length, 1);
  // The answer was lost and the transaction was not.
  const got = node({ ...reading, eth_sendRawTransaction: new TypeError("fetch failed"), eth_getTransactionByHash: { hash: HASH } });
  assert.equal(await grain.evm.provider(by(got)).request(pay), HASH);
  assert.equal(got.asked.filter(([, m]) => m === "eth_sendRawTransaction").length, 1);
  // Never taken: the page holds the bytes and may send them again.
  const dead = node({ ...reading, eth_sendRawTransaction: new TypeError("fetch failed"), eth_getTransactionByHash: new TypeError("fetch failed") });
  await assert.rejects(grain.evm.provider(by(dead)).request(pay), (e) => refused(ErrorCode.Failed)(e) && e.data.raw === "0x02ff" && e.data.hash === HASH);
  // Refused by the node's own rule: said at once, not tried again.
  const poor = node({ ...reading, eth_sendRawTransaction: { error: { code: -32000, message: "insufficient funds" } }, eth_getTransactionByHash: null });
  await assert.rejects(grain.evm.provider(by(poor)).request(pay), (e) => refused(ErrorCode.Failed)(e) && /insufficient funds/.test(e.message));
  assert.equal(poor.asked.filter(([, m]) => m === "eth_sendRawTransaction").length, 1);
});

test("a node that answers nonsense signs nothing", async () => {
  for (const [method, answer] of [["eth_getTransactionCount", "seven"], ["eth_estimateGas", "0x"], ["eth_gasPrice", 5]]) {
    const { sent } = saltix({ grain_evm_account: given, grain_evm_signTransaction: { raw: "0x02", hash: HASH } });
    await assert.rejects(grain.evm.provider(by(node({ ...reading, [method]: answer }))).request({ method: "eth_sendTransaction", params: [{ from: ADDRESS, to: TO }] }), EvmNodeError);
    assert.ok(!sent.some(([m]) => m === "grain_evm_signTransaction"), method);
  }
});

test("texts and typed data: bytes that are text are signed as text, others by nobody", async () => {
  const { sent } = saltix({ grain_evm_account: given, grain_evm_signMessage: { signature: "0x22" }, grain_evm_signTypedData: { signature: "0x11" } });
  const p = grain.evm.provider(by(node(reading)));
  const hexed = "0x" + Buffer.from("\ufeffВойти").toString("hex");
  assert.equal(await p.request({ method: "personal_sign", params: [hexed, ADDRESS] }), "0x22");
  assert.deepEqual(sent.at(-1)[1], { message: "\ufeffВойти", from: ADDRESS }, "a text whose first character is a byte-order mark keeps it");
  await p.request({ method: "personal_sign", params: [ADDRESS, "0x6869"] });
  assert.deepEqual(sent.at(-1)[1], { message: "hi", from: ADDRESS }, "the older order of the two");
  await assert.rejects(p.request({ method: "personal_sign", params: [HASH, ADDRESS] }), refused(ErrorCode.InvalidParams));
  assert.equal(await p.request({ method: "eth_signTypedData_v4", params: [ADDRESS, "{}"] }), "0x11");
  assert.deepEqual(sent.at(-1)[1], { chainId: 42161, typedData: "{}", from: ADDRESS });
});

test("the network is changed among the app's own, asking for one the person has not agreed to", async () => {
  let chains = [42161];
  const { sent } = saltix({ grain_evm_account: (p) => { if (p.ask) chains = [42161, 8453]; return { ...given, chains }; } });
  const p = evmProvider(grain.evm, { rpc: { ...RPC, 10: "https://op.example" }, chainId: 42161, fetch: node(reading).fetch });
  const changed = [];
  p.on("chainChanged", (id) => changed.push(id));
  assert.equal(await p.request({ method: "wallet_switchEthereumChain", params: [{ chainId: "0x2105" }] }), null);
  assert.deepEqual(changed, ["0x2105"]);
  assert.equal(await p.request({ method: "eth_chainId" }), "0x2105");
  assert.equal(sent.filter(([, x]) => x?.ask).length, 1);
  await assert.rejects(p.request({ method: "wallet_switchEthereumChain", params: [{ chainId: "0x1" }] }), refused(ErrorCode.UnknownNetwork, "network"));
  await assert.rejects(p.request({ method: "wallet_switchEthereumChain", params: [{ chainId: "0xa" }] }), refused(ErrorCode.UnknownNetwork, "network"));
  assert.equal(await p.request({ method: "eth_chainId" }), "0x2105", "it stays where it was");
});

test("a change of the account reaches the library, once", async () => {
  const { tell } = saltix({ grain_evm_account: given });
  const p = grain.evm.provider(by(node(reading)));
  const heard = [];
  const on = (a) => heard.push(a);
  p.on("accountsChanged", on);
  await p.request({ method: "eth_accounts" });
  assert.deepEqual(heard, [], "what it asked for is no change");
  const next = { accounts: [{ address: OLD, signer: "phone" }, { address: ADDRESS, signer: "phone", retired: true }], chains: [42161] };
  tell("evm", next);
  tell("evm", next);
  tell("evm", none);
  assert.deepEqual(heard, [[OLD, ADDRESS], []]);
  p.removeListener("accountsChanged", on);
  tell("evm", given);
  assert.equal(heard.length, 2);
});

test("everything else is the app's node's; what signs blind, and what Saltix does not do, is refused here", async () => {
  saltix({ grain_evm_account: given });
  const n = node({ eth_call: { error: { code: 3, message: "execution reverted", data: "0x08c379a0" } }, eth_getBalance: "0x5" });
  const p = grain.evm.provider(by(n));
  assert.equal(await p.request({ method: "eth_getBalance", params: [ADDRESS, "latest"] }), "0x5");
  await assert.rejects(p.request({ method: "eth_call", params: [{}] }), (e) => e instanceof EvmNodeError && e.code === 3 && e.data === "0x08c379a0");
  const before = n.asked.length;
  for (const method of ["eth_sign", "eth_signTypedData", "eth_signTypedData_v3", "wallet_addEthereumChain", "wallet_sendCalls", "wallet_requestPermissions", "eth_decrypt", "debug_traceCall"]) {
    await assert.rejects(p.request({ method, params: [] }), refused(ErrorCode.Unsupported), method);
  }
  assert.equal(n.asked.length, before, "none of them reaches the node");
});

test("Saltix is announced to the page's libraries where it signs, and nowhere else", async () => {
  const listeners = {};
  const seen = [];
  const settle = () => new Promise((r) => setTimeout(r, 5));
  globalThis.dispatchEvent = (e) => { seen.push(e); (listeners[e.type] ?? []).forEach((h) => h(e)); return true; };
  globalThis.addEventListener = (type, h) => { (listeners[type] ??= []).push(h); };
  try {
    saltix({ grain_evm_account: given }, 5);
    grain.evm.provider(by(node(reading)));
    await settle();
    delete globalThis.saltix;
    _reset();
    const outside = grain.evm.provider(by(node({ eth_getBalance: "0x5" })));
    await settle();
    assert.deepEqual(seen, [], "an older Saltix, and no Saltix");
    assert.equal(await outside.request({ method: "eth_getBalance", params: [] }), "0x5", "a page outside still reads");
    await assert.rejects(outside.request({ method: "eth_requestAccounts" }), refused(ErrorCode.NoWallet));
    saltix({ grain_evm_account: given });
    const p = grain.evm.provider(by(node(reading)));
    await settle();
    globalThis.dispatchEvent(new Event("eip6963:requestProvider"));
    const told = seen.filter((e) => e.type === "eip6963:announceProvider");
    assert.equal(told.length, 2, "at once, and again for whoever asks later");
    const { info, provider } = told[0].detail;
    assert.equal(provider, p);
    assert.deepEqual([info.name, info.rdns], ["Saltix", "io.saltix"]);
    assert.match(info.uuid, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    assert.equal(info.uuid, told[1].detail.info.uuid);
    assert.match(info.icon, /^data:image\/svg\+xml,/);
  } finally {
    delete globalThis.dispatchEvent;
    delete globalThis.addEventListener;
  }
});
