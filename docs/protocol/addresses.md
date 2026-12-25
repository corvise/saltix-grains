# Addresses under a name: `vanya.my_shop`

> Reflects Saltix 59-zones (draft 8) as of corvise/saltix `1eb6e679` (2026-12-24), as an app's server needs it:
> what a relay keeps and how it is chosen is left out.

Whoever holds a name gives addresses under it: `@vanya.my_shop` to a customer, `@oleg.my_shop` to somebody of the team.
People write to such an address, pay it and open it as they do a name, and Saltix shows where it leads. An address costs
nothing and is no transaction: it is a record of 185 bytes at the most, signed by the key of the name's zone and kept by
the network's relays. One label stands before one name, and nothing stands under a label.

- **The name's record on the chain names one key as its zone's**, and only a record that key signed holds. The name's
  owner names it (`set_zone`), names another or none (`clear_zone`); every address given before then ends at once, and
  so it does when the name is sold or let go.
- **The key gives any address under the name, and moves nothing else**: neither the name nor a coin. An app's server
  gives them by the key it was paired by, so nothing is made or copied for it.
- **The network keeps no list of a name's addresses**, and no relay is asked for one. Which addresses it gave, to whom
  and under which count is the service's own to keep.
- **The relays keep 64 addresses of one name for nothing**, those taken back among them, and today no more than that.

## What an address leads to

| `leads_to` | It leads to |
|---|---|
| `{ account }` | an account, most often another person's: what is sent to the address is theirs |
| `{ name }` | another name, as that name's own record gives it: its owner, or its app |
| `{ key }` | a key of 32 bytes, a service's or an agent's |
| `"nothing"` | nothing: the address was taken back |

**A record has a count, and the highest one stands.** An address given again, or taken back, is a record of a higher
count; a taken-back one stays, so that what it replaced does not come back. A record may name an end (`until`, in
seconds): what must not outlive its withdrawal, an agent's key, is signed for days and signed again.

## Giving addresses from a server

```js
import { appKeyFromEnvironment, giveAddress, reachChain, readAddress } from "@saltix/grain-server";

const key = appKeyFromEnvironment();   // the key `grain pair` wrote: its owner let this server give the addresses
const zone = { name: key.slug, secret: key.secret() };

const reached = await reachChain();
const { count } = await giveAddress(reached, zone, "vanya", { account: "dsalt1…" });
await db.addresses.put({ label: "vanya", to: "dsalt1…", count });

await giveAddress(reached, zone, "vanya", null, { above: count });   // taken back
```

- **The owner lets the server do it in Saltix**, once: the name → its addresses → the server, among those paired with
  the app ([app-studio §3a](app-studio.md#3a-pairing-a-server-by-qr-code)) → *Let the server do it*. One transaction
  names the server's key as the zone's, and every address given before it ends. Never ask the owner to copy a key. Until
  then `giveAddress` refuses: `no_zone`, or `another_key` where a phone or another server gives them.
- **With no phone, on a test network**, the key file that holds the name names the zone's: `accountCalls(reached,
  owner).send({ set_zone: { name, key: zoneKey(zone.secret) } }, 0n, standing)`.
- **A server removed from the app gives the addresses still**: the chain goes by the name's record alone. Its owner ends
  that on the same page.
- **Keep the count beside the address**, and name it the next time (`above`): it is what an older record is told by.
- **`AddressNotGiven.why`** says what stopped it: `no_zone` (the name names no key), `another_key` (its owner named
  another), `full` (the relays keep no more under this name), `unanswered` (no relay said that it took the record —
  which may stand all the same: give it again above `count`); any other word is a relay's.

## Reading one

`readAddress(reached, "my_shop", "vanya")` answers `stands` with `target`, or `nothing`. The name's record is proven by
the chain's client and the zone's record held to the key it names, so a relay can invent nothing.

- **Null is no answer, never "nothing stands"**: ask again, and pay nobody meanwhile.
- **A relay can withhold a record or show an older one.** So two relays are asked, and the higher count is believed; a
  program that keeps the count it met last names it (`above`), and no older record is taken for the latest.
- **An address is its zone's word at this moment.** Whoever holds the name can lead it elsewhere: read it again before
  each payment, never keep an account under it for long, and hang no session or right on the address: hang them on the
  account.
- **`reserved`** marks a label the network lets nobody take as a name (`admin`, `salt`): under a name it is its owner's
  to give, and reads as if the network had spoken. Show it with a mark, or not at all.
