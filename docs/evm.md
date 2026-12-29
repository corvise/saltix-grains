# An app on Ethereum, Arbitrum, Base and other EVM networks

How a mini-app works with the networks people know from MetaMask (Saltix 70-evm-for-apps; the forms and every refusal:
[protocol/evm.md](protocol/evm.md)). **Saltix gives the person's address and signs; the app does the rest.** Saltix
reaches no such network: balances, prices, gas, nonces and the sending are your app's, by a node you name. Each signature
is confirmed by the person on Saltix's own sheet, which says in words what is signed, and then with the PIN, the phone's
unlock or their Keystone.

A mini-app needs bridge version 6 (`grain_info.bridge`); an older Saltix answers `4200`, and the page says to update. **A
website has the same provider** through Saltix Connect: [below](#on-a-website).

## From a page with viem to a Saltix app

1. **Make the app**: `npx @saltix/grain-cli init dex --name "Dex"`. Bundle viem into the page (`npx esbuild src/app.ts
   --bundle --format=esm --outfile=public/app.js`): a sealed page loads no script from elsewhere.
2. **Name the networks** in `public/evm.json`, by their chain ids:

   ```json
   { "v": 1, "chains": [42161, 8453] }
   ```

   The person sees them on the Connect sheet, as *Address on other networks*, with a switch that is off until they turn
   it on. Name what the app uses and no more.
3. **Name your nodes** in `grain.json`: `entry.sealed.connect` holds the https origin of each
   (`"https://arb1.example"`). The page reaches no other origin, and a node must answer requests of any page (CORS). The
   page's code is public, and so is a key inside a node's URL: use one whose limits you can live with.
4. **Take the provider** in the place of `window.ethereum`:

   ```ts
   import { grain } from "@saltix/grain";
   import { createPublicClient, createWalletClient, custom, http, parseEther } from "viem";
   import { arbitrum } from "viem/chains";

   const RPC = "https://arb1.example/rpc";
   const wallet = createWalletClient({
     chain: arbitrum,
     transport: custom(grain.evm.provider({ rpc: { 42161: RPC }, chainId: 42161 })),
   });
   const chain = createPublicClient({ chain: arbitrum, transport: http(RPC) });

   connect.onclick = async () => {
     const [account] = await wallet.requestAddresses();       // the person agrees, once
     show(await chain.getBalance({ address: account }));
     pay.onclick = () => wallet.sendTransaction({ account, to: SHOP, value: parseEther("0.01") });
   };
   ```

   ethers takes the same object (`new BrowserProvider(provider)`), and wagmi and the lists of wallets find it by
   themselves: it announces itself by EIP-6963 as *Saltix* (`io.saltix`).

   In Saltix's web version the same calls work with nothing changed. The browser holds no such key, so each request shows
   the person a code, and Saltix on their phone shows what is asked and signs: a request takes as long as
   the person needs to scan and read, so show that you wait.
5. **Try it**: `grain dev` signs in the simulator by a test phrase everybody knows (the one Anvil and Hardhat start with,
   `0xf39F…2266`), with the very rules Saltix has. Its list *On other EVM networks* plays what people's accounts are:
   a phone that signs, a Keystone, an account whose phrase was replaced, a key that is on another device, an account with
   no such address, a signature whose answer is lost. `grain lint` says what would not work.

## On a website

A site or a DApp of the internet works with its visitors' Saltix by `connectEvm` of `@saltix/connect`: the same provider,
the same sheet in Saltix, the same rules. The visitor needs no extension: on a computer they scan a QR code, on a phone
they tap **Open Saltix**.

```ts
import { connectEvm } from "@saltix/connect";

const saltix = connectEvm({
  network: "testnet",                                         // the kind of network the relays are of: Saltix's test network
  relays: ["/saltix/r/1/", "/saltix/r/2/", "/saltix/r/3/"],   // relay paths of your own site
  chains: [42161, 8453],                                      // the networks the site works on
  show: { lang: "en", theme: "dark" },
});
const wallet = createWalletClient({
  chain: arbitrum,
  transport: custom(saltix.provider({ rpc: { 42161: "https://arb1.example/rpc" } })),
});
connect.onclick = async () => show(await wallet.requestAddresses());
```

- **What the site needs**: `connect.css` of the package for the dialog, and [relay paths of its own](connect.md#3-the-relay-and-the-node-paths-of-your-own-site),
  the same ones *Sign in with Saltix* takes. No `evm.json`, no profile and no server are required; with
  [a Connect profile](connect.md#1-the-sites-profile) Saltix shows the site's own words on the first sheet instead of
  *no profile*. A strict Content Security Policy names your nodes in `connect-src`.
- **Each request has a code of its own**, shown by the package's dialog: first the address, then each signature. On a
  computer every signature is a scan, so ask for as few as the deal takes: a permit in the place of an allowance's
  transaction is one scan less. There is no second signature of one tap here.
- **What the visitor connects is this browser**, never the site's name: the page keeps a key for its origin, which the
  browser gives no script a copy of, and Saltix signs for the keys its person agreed to. Another browser of theirs connects anew.
  `saltix.disconnect()` forgets the address and the key, and *Take back* in Saltix ends it for every browser: the next
  request is `4100` `no_consent`, and `accountsChanged` says that there is no address any more.
- **The address is the wallet's word to your page, no login.** A server that opens a session by it asks for a sign-in
  text (EIP-4361, `personal_sign`) with a nonce of its own, for its own domain, and checks the signature, as with any
  wallet. To sign a visitor in with their Saltix account, use [Sign in with Saltix](connect.md); a site may use both.
- **On a phone** the page stands behind Saltix while the person signs, and takes the answer when it is in front again.
  Load the page anew meanwhile and the request is lost: ask again with the same nonce. A request of more than 45 000 bytes
  — a contract's code — fits no link: the dialog sends the visitor to a computer.
- **A look of your own**: `show` may be a function. It is given the request (`is`, `watch`, `handOff`, `renew`, `cancel`)
  and returns the way to take it away; draw what `watch` tells, the site's code above all when a second phone read it.
- One request at a time: a second one is `4290` `busy`. Closing the dialog is `4001`, as the person's no in Saltix is.
- A Saltix that does not know such codes yet says so to the person who scans one: they update Saltix.

`telemetry` of the options hears what becomes of the requests, by kinds, reasons and numbers alone: never an address, an
amount, a contract, a text, a key or a slot. Count them to see where visitors stop.

| Event | When |
|---|---|
| `evm_asked` `{is, relay, bytes}` | a code is on the screen |
| `evm_link_opened` | the visitor went to Saltix on this phone |
| `evm_read`, `evm_read_again` | a phone read the code; another one did |
| `evm_handed` `{parts, whole}` | the request went to the phone that read the code |
| `evm_answered` `{away}`, `evm_refused` `{code, why}` | how it ended in Saltix; `away`: on this phone, with the page behind |
| `evm_cancelled` `{state}`, `evm_failed` `{reason}` | the dialog was closed; no relay answered, or the time passed |
| `evm_ignored` `{kind}` | something came to the slot that is no answer |
| `evm_disconnected` | `disconnect()` was called |
| `evm_slot_failed`, `evm_reconnect`, `evm_link_silent` | the connection to a relay: not made, made again, gone quiet |

## Rules that decide whether a request is signed

- **Ask from a tap.** A sheet opens within 5 seconds of the person's tap on your page. Do what is slow — a price, a
  route — before the button is offered, not after it is pressed.
- **Two signatures of one tap.** For 15 seconds after a signature the person gave to a tap, the app may ask for one more
  with no tap: an allowance, then the deposit that uses it. The network has to have the first before the second is
  estimated: on a network of fast blocks wait for its receipt and go on; on a slow one offer the second as a button, or
  use a permit — typed data, with no block to wait for.
- **Ask for the exact allowance.** `approve(spender, amount)` or a permit for what this deal takes. **An allowance with no
  bound is refused for every app** (`unbounded`): it is what a stolen site empties an address by, months later. An
  exchange's SDK that always asks for the maximum has a setting for it; look for *infinite approval*.
- **Name the network in typed data.** Its domain's `chainId` is the request's, or it is refused (`chain`).
- **A text is what a person can read.** `personal_sign` over a hash is refused (`digest`), and there is no `eth_sign`. A
  sign-in is EIP-4361's text for your own domain.
- **What Saltix does not know, it says so.** A call no reader knows is shown as *unknown*, with a tick to understand it.
  If your app's own message deserves words of its own, write to us with samples of it.

## When something goes wrong

| `code`, `data.why` | What happened | What to do |
|---|---|---|
| `4001` | the person declined | nothing; let them try again |
| `4100` `no_consent` | they have not given the address | offer *Connect* again, from a tap |
| `4100` `no_key` | the account has no address on these networks | say so: another account of theirs may have one |
| `-32602` `too_long` | on a website: a request of more than 200 000 bytes | make it smaller |
| `4100` `no_tap` | no tap, or too long after one | offer a button |
| `4200` `elsewhere` | the key is on another device of theirs; in Saltix's web version, an app not published yet | say so: they open your app and sign on the phone where it is |
| `4100` `not_linked`, `no_app` | in Saltix's web version: the browser is not on their account any more; the network has no such app any more, or it is closed to them | ask them to open the app again |
| `4200` with no `why` | a Saltix before bridge 6 | ask them to update Saltix |
| `4290` | another sheet is open, or requests come too fast | wait for the first |
| `4902` | a network not in `evm.json`, or not known to Saltix | add it, or offer another |
| `5000` | the signature may exist and did not reach you | below |

**After `5000`, ask again with the same nonce, never with a new one.** Two transactions of one nonce are one payment; two
nonces are two. The provider's `eth_sendTransaction` does this for you as far as it can: it sends the same bytes twice,
looks for the transaction by its hash, and otherwise rejects with `data.raw` and `data.hash` — keep them, and send those
bytes again rather than ask for a new signature.

**An address may change.** `accountsChanged` says when the person switched accounts, took the agreement back, or replaced
their phrase. After a new phrase the account has two addresses: the new one first, and the earlier one, marked `retired`,
which still signs so that what is there can be moved. `grain.evm.account()` shows both; offer *Move to the new address*.

## What to tell the person

- The balance your app shows is your app's word: it read it from your node. Saltix shows none of it.
- Saltix's limits, its waits after a lost phone and its way back do not work on these networks, and what is sent cannot
  be taken back. Saltix's sheet says so each time.
- Never ask for the 24 words, in any case. Saltix never needs them typed into a page.
