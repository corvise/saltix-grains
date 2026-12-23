# Sites on the network: `my-shop.salt`

> Reflects Saltix 67-sites (draft 2) as of corvise/saltix `c01ef246` (2026-12-23), an app's package and keeping as
> [Apps on the nodes](apps.md) gives them, and the container's policy of [12-grains §8](grains.md). Section numbers are
> 67-sites' own; what concerns wallets alone is left out, so the numbers have gaps.

A site is **an app whose bundle holds one more file, `site.json`**: the same package on the network's nodes, the same
record of a name, the same keeping paid by the day ([Apps on the nodes](apps.md)). People open it in Saltix's browser at
its name's address, page by page, with an address bar, Back and links. There is no domain to rent, no server to run and
no certificate to renew, and nobody can switch it off or point its address elsewhere. The SDK: `grain init --site`,
`grain dev`, `grain lint`, `grain publish`.

What holds, whatever a site or a page does:

- **An address under `.salt` never leaves the phone.** It is no zone of the internet's: Saltix answers every request for
  one itself, and no resolver, search or other browser is given one. An ordinary browser does not open a site.
- **A site learns nothing of who opened it**, and a page of the internet cannot ask which sites a phone holds.
- **A site's page reaches only the origins its manifest names**, which people can see beside its address.
- **Nothing of a page leaves its site by an address** before the person was shown the whole of it and said yes.

## 3. The address

```text
address = "https://" host [ "/" path ] [ "?" query ] [ "#" fragment ]
host    = label ".salt"
label   = the name with each "_" written "-"
```

The name `my_shop` is `my-shop.salt`. A name holds no `-`, so each address is one name's and each name has one address.
People write and are shown it without the scheme, in any case; a port, a user or a password in it makes it no address.
`label.name.salt` — an address in a name's zone — is not opened yet.

## 4. The mark: `site.json`

A file of the bundle, at its root: UTF-8 JSON of at most 4 096 bytes.

| Field | Type | Rule |
|---|---|---|
| `v` | integer | `1` |
| `missing` | string, optional | the page shown where an address names no file, a file of the bundle (`404.html`). Left out: Saltix's own words |

An unknown field is ignored. **A file out of this form makes the app no site**: `grain lint` stops it.

- `entry.sealed.connect` names the servers the pages may ask, as an app's does. **None of them is under `.salt`**: a
  site is no server, nothing answers there, and Saltix leaves such an origin out.
- A site has no wallet's bridge, so its `permissions` stay `0`, and by its name — `@my_shop`, in the Marketplace, from a
  chat — it opens at its address too. One package may be both: with a permission asked for, `@my_shop` opens as an app,
  with the bridge, its paths leading where §5 says.

## 5. What the browser does

**A path is a file.**

| The address | What is shown |
|---|---|
| `/` | the manifest's `start` (`index.html`) |
| `/shop/` | `shop/index.html` |
| `/about` | `about`, else `about.html`, else `about/index.html`, the address going on to `/about/` |
| a path with no file | `missing`, with the status 404 |

Only `GET` and `HEAD` are answered. A new version is taken when the site is opened or reloaded, never under a page being
read.

**The policy** is a sealed app's: scripts, styles and fonts of the bundle's own files alone, pictures, media and data
also of the `connect` origins, no service worker, no peer connection. **No frame**: a site shows none, a video's or a
map's among them — link to it —, and is shown in no other page's. **A form's `action` goes nowhere**: a script reads the
form and sends it with `fetch` to an origin the manifest names.

**Links.** Within the site, a link is a page. A link out of it — to another site, to the internet, a `connect` origin
among them — is asked of the person, tapped or not: a line under the address says where the page wants to go, by the
whole address, and they open it or close the line. Closed once, a page by itself asks no more. No referrer is sent.

**Storage** — `localStorage`, IndexedDB, a script's cookies — is the site's own on that phone, apart for each account,
and is not given to the next holder of the name.

**Signing in** is Saltix Connect's ([connect.md](connect.md)), as on any website: the site's profile is the file
`.well-known/salarium-connect` of `public/`, the one name with a dot first that a bundle takes. `grain connect-profile
--origin https://my-shop.salt --profile texts.json --name "My shop" --category shopping --key owner.key` writes it
there, of the texts a Connect profile holds ([connect.md §11](connect.md#11-the-connect-profile)); keep them out of
`connect.json`, which is an app's.

**While the network does not answer**, a phone that opened the site before shows the version it holds, and says that it
is an earlier one. That version is read and nothing more: nobody signs in, and it asks no server. Write pages that say
something without their server's answer.

**The address bar** shows the address with the network's mark. A tap on it says who holds the name and since which day,
the version, and the origins the pages may ask.

## 6. Making one

```sh
npx grain init my_shop --site --name "My shop"   # three pages, one style, site.json
cd my_shop && npm install
npx grain dev                        # http://localhost:8090, by the rules above: a server until Ctrl-C (an agent: in the background)
npx grain lint                       # links that lead nowhere, what a site may not load, and its address
npx grain publish --key owner.key    # the name bought, the bytes brought to the nodes; run again for the next version
```

`grain dev` serves a site by the same rules as Saltix — its paths, its 404, its policy — and has no simulator for one:
there is no bridge to play. `grain lint` reads the pages as they are written: a link a script makes is not seen.

The vectors every reader is held to: `sites-v1.json` ([Golden vectors](../../vectors/README.md)).
