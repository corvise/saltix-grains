# Signatures on other EVM networks

> Reflects Saltix 70-evm-for-apps (draft 5, 2026-12-29), §4–§10 — a sealed app inside Saltix, and a website by Saltix
> Connect —, as of corvise/saltix `d0440ed6` (2026-12-29) and the changes that build it. The guide for an app's or a
> site's author is [An app on Ethereum, Arbitrum, Base and other EVM networks](../evm.md).

Saltix holds a key for other EVM networks beside the account's own: of an account with 24 words, the key at
`m/44'/60'/0'/0/0` of the words as BIP-39 reads them, whose address MetaMask shows for the same words; of a Keystone's
account, the account's own. Saltix signs with it for an app, **and reaches none of these networks itself**: it fills in
nothing, sends nothing and asks nobody anything.

## What an app declares

A sealed app's bundle holds `evm.json` at its root: UTF-8 JSON of at most 4 096 bytes, `{"v": 1, "chains": [42161,
8453]}`, 1 to 16 chain ids, none twice. An unknown field is passed over; a file in another form declares nothing. A
hosted app declares nothing (its page can change under a person's hand), and a chat-only app has no page. An app that
cannot work without it names `min_host` 6.

**The networks Saltix knows** are a table of its release: Ethereum (1), OP Mainnet (10), BNB Smart Chain (56), Gnosis
(100), Polygon (137), zkSync Era (324), Mantle (5000), Base (8453), Arbitrum One (42161), Avalanche C-Chain (43114), Linea
(59144), Scroll (534352), and the test networks BNB Smart Chain Testnet (97), Base Sepolia (84532), Arbitrum Sepolia (421614) and
Sepolia (11155111). Any other is `4902`: Saltix could name neither the network nor its coin. There is no
`wallet_addEthereumChain`; a network is added by a release, on request.

## The methods (bridge version 6)

| Method | Takes | Returns |
|---|---|---|
| `grain_evm_account` | `{ask?}` | `{accounts, chains, why?}`; with `ask: true`, from a tap, the person is asked for what `evm.json` names and they have not agreed to |
| `grain_evm_signTransaction` | `{chainId, from?, nonce, to?, value?, data?, gas, maxFeePerGas, maxPriorityFeePerGas, accessList?}` | `{raw, hash}`: the signed bytes of a type 2 transaction (EIP-1559), and their hash |
| `grain_evm_signTypedData` | `{from?, chainId, typedData}`, as `eth_signTypedData_v4` takes it: an object, or its JSON in a string | `{signature}`: 65 bytes, `r ‖ s ‖ v`, `v` 27 or 28 |
| `grain_evm_signMessage` | `{from?, message}` | `{signature}`, over EIP-191's digest |

- **The account**: `accounts` is `[{address, signer, why?, retired?}]` — the address with EIP-55's checksum; `signer`
  `"phone"`, `"keystone"`, or `null` with `why: "elsewhere"` where this device holds no key for it; `retired: true` of the
  address of an earlier phrase, which still signs. `chains` are those the person agreed to. Where `accounts` is empty,
  `why` is `no_consent` or `no_key`. The event `evm` brings the same answer as it changes.
- **Numbers** are a decimal string, a `0x…` quantity or an integer up to 2⁵³ − 1. The nonce, the gas and the fees are
  below 2⁶⁴, the value below 2¹²⁸. Bytes are `0x` and an even count of digits. `data` is at most 64 KiB, typed data and a
  text at most 32 KiB.
- **Every field is the app's to give**; without `to` a transaction makes a contract. A request repeated signs, of a phone's
  key, to the same bytes.
- **Rates**: one signature of a kind every two seconds, two at once.

## What is refused, in this order

| Code | `data.why` | When |
|---|---|---|
| `4100` | `undeclared`, `no_consent`, `no_key` | the app names no network; the person agreed to none, or not to this one; the account has no address |
| `4902` | `network` | the app does not name the network, or Saltix does not know it |
| `-32602` | `form` | a field missing, unknown or out of range; a tip above the cap; an address in another checksum; typed data whose message and types do not agree |
| `4100` | `delegation` | EIP-7702, in any wrapping: it hands the whole address to a contract |
| `4100` | `own` | typed data of Salarium's own domain or types |
| `4100` | `chain` | typed data whose domain names no `chainId`, or another than the request's |
| `4100` | `unbounded` | an allowance of 2¹²⁸ or more, or the older `Permit` whose field is `allowed` |
| `4100` | `characters` | a text with an invisible, a control or a direction-changing character |
| `4100` | `digest` | a text that is 32 bytes, or 64 hex digits and nothing else |
| `4100` | `sign_in` | an EIP-4361 text for another site or address, or not in its form |
| `4200` | `elsewhere`, `too_long` | the key is on another device, or a draft asks in the web version; a Keystone would refuse a message of this size |
| `4100` | `not_linked`, `no_app` | the web version alone, by the phone's word: the browser is not the account's any more; the network has no such app under the name's issue any more, or it is closed to the account |
| `4290` | `busy`, or none | another sheet is open; the rate is passed |
| `4100` | `no_tap` | no tap within 5 seconds, and no signature given to a tap within 15 |
| `4001` | — | the person declined |
| `5000` | — | the wallet failed, or its answer did not reach the page: the signature may exist |

## What the person sees

Who asks; the network; the action in words, with the amount and the token; the whole address it goes to; the address it
goes from; the fee, at the most; and that Saltix's limits and recovery do not work there. The words come of the signed
bytes and Saltix's own table of networks and tokens, never of the page: a token the table does not hold is shown as its
contract's address with the raw number.

Some requests ask for a tick of their own, *I understand…*, before **Sign** can be pressed: an allowance; an action or a
contract Saltix does not know; a payment to an address nobody can move it from; a fee past the network's usual. Asked
each time.

## The provider

`grain.evm.provider({ rpc, chainId? })` is EIP-1193 over these methods and the app's own nodes, announced by EIP-6963.

| Asked of | Methods |
|---|---|
| Saltix | `eth_accounts`, `eth_requestAccounts`, `personal_sign`, `eth_signTypedData_v4`, `eth_signTransaction` |
| both | `eth_sendTransaction`: the nonce, the gas and the fees it was not given from the network's node, the signature from Saltix, the bytes sent to the node |
| the page itself | `eth_chainId`, `net_version`, `wallet_switchEthereumChain` within `rpc` |
| the network's node | every other `eth_`, `net_` and `web3_` method |
| nobody (`4200`) | `eth_sign`, `eth_signTypedData`, `eth_signTypedData_v1`, `eth_signTypedData_v3`, and every other `wallet_` method |

An error of the app's node keeps the node's own code and data (`EvmNodeError`).

## A website's requests

A site asks by a code of its own for each request, and is answered at the slot of a relay it opened for that request
alone ([link slots](relays.md#link-slots)). `connectEvm` of `@saltix/connect` is the whole of it.

```text
salarium-connect:ask:1:<relay node key>:<sid>:<Q>:<origin>              the QR code: the request waits at the page
salarium-connect:ask:1:<relay node key>:<sid>:<Q>:<origin>:<request>    a link on the phone itself carries it, after https://saltix.io/connect#
request = SignedPageRequest { request: PageRequest, signature: [u8; 64] }
signature: the page key's, Ed25519, over H("Salarium page request v1", borsh(PageRequest))
PageRequest { version: u8 = 1, sid: [u8; 32], origin: String, key: [u8; 32], at: u64, until: u64, ask: PageAsk }
PageAsk = 0 Account { chains: Vec<u64> } | 1 Transaction { request: String } | 2 TypedData { request: String }
        | 3 Message { request: String }                                 request: the method's parameters above, as JSON
AskRead { tag: u8 = 8, at: u64, relay: [u8; 32], sid: [u8; 32], key: [u8; 32] }   the wallet read the code: hand the request here
AskPart { tag: u8 = 9, index: u8, count: u8, bytes: Vec<u8> }                     the request to the wallet, and the answer to the page
```

- **Values** are base64url without padding, the relay's node key, `sid` and `Q` (X25519) 32 bytes each; `origin` is the
  page's, as in [an offer](connect.md#3-the-offer), and `https://`. Times are Unix ms: `at` at most 10 minutes ahead of the
  wallet's clock, `until` not passed and at most 10 minutes after `at`.
- **Sealing** is a link payload's ([the login](connect.md#5-the-login)): what goes to the page is sealed to `Q` for the slot
  `sid`; the request, handed over, to `AskRead`'s `key` for its `sid`.
- **Parts** are of at most 6 000 bytes, at most 34 of them, in any order. A link carries a request of at most 45 000 bytes.
- **The answer** is JSON: `{"answered": …}` with what the method returns, or `{"refused": {"code", "message", "why"}}` with a
  refusal above. The first request is `Account`: the wallet's sheet asks the person for the networks, and the answer is
  `grain_evm_account`'s. A signature under a key the person did not agree to for this origin is `no_consent`.
- The page hands the request to the first wallet that says it read the code, and to no other. `vectors/connect-ask-v1.json`
  holds every form, with the codes and requests a wallet refuses.
