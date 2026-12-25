# Sites on the network: `my-shop.salt`

> Reflects Saltix 67-sites (draft 10) as of corvise/saltix `680b3178` (2026-12-25), an app's package and keeping as
> [Apps on the nodes](apps.md) gives them, and the container's policy of [12-grains §8](grains.md). Section numbers are
> 67-sites' own; what concerns wallets alone is left out, so the numbers have gaps.

A site is **an app whose bundle holds one more file, `site.json`**: the same package on the network's nodes, the same
record of a name, the same keeping paid by the day ([Apps on the nodes](apps.md)). People open it in Saltix's browser at
its name's address, page by page, with an address bar, Back and links. There is no domain to rent, no server to run and
no certificate to renew, and nobody can switch it off or point its address elsewhere. The SDK: `grain init --site`,
`grain dev`, `grain lint`, `grain publish`.

What holds, whatever a site or a page does:

- **An address under `.salt` never leaves the phone.** It is no zone of the internet's: Saltix answers every request for
  one itself, and no resolver, search or other browser is given one. An ordinary browser does not know such an address:
  where no Saltix may be, it goes by the link that carries it (§3.1), and the web version of Saltix shows the site (§9).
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
`label.name.salt` is [an address under the name](addresses.md): Saltix opens what it leads to — another name's own
address, or a person's card —, and no page ever runs at it (from Saltix for Android 0.4.94).

**`@name` is who, `name.salt` is where.** A name is one, and so is its record on the chain: `@my_shop` is said of
whoever holds the name — in a chat, for a payment —, `my-shop.salt` of what it leads to. **Each is written one way**:
an app or a site is shown, copied and shared by its address, and nowhere as `@my_shop`, which says an account — `@name`
runs no code, and an address sends no message and no payment. `appAddress(name)` writes the address, the page's module
and the server's package alike; `saltHost(name)` is its host. What a person types is read more widely than what is
written: `@my_shop` in the apps' field is read as the name of `my-shop.salt`.

**A name's address opens whatever stands there**, and whoever types one need not know which it is:

| The name | Saltix |
|---|---|
| carries a site | opens it, page by page (§5) |
| carries an app that is no site | opens the app; `my-shop.salt?start=…` passes it what `salt:grain/my_shop?start=…` does ([12-grains §4](grains.md#4-opening)), and nothing else of the address |
| carries a private app | opens it to whoever its documents name, and tells anyone else that it is private |
| carries nothing | shows the name's page: that no site stands here yet and whose the name is, or that the name can be taken |

### 3.1 The link that carries an address

An address under `.salt` opens nothing in a browser of the internet, and a message or a post is read where no Saltix
is. There an address goes by a link of the project's site, the address after the `#`:

```text
link     = page address
page     = "https://saltix.io/open#"  /  "https://saltix.io/en/open/#"  /  "https://saltix.io/ru/open/#"
handed   = "salt:open?at=" address              ; each character of the address as it is, or as its "%" escape
address  = host [ tail ]                        ; 2048 characters at the most
host     = label ".salt"                        ; §3's label in lower case: 37 characters at the most
tail     = "/" 1*char  /  ( "?" / "#" ) *char   ; a path begins with neither "?" nor "#"
char     = %x21 / %x23-24 / %x26-3B / %x3D / %x3F-5B / %x5D-5F / %x61-7E  /  "%" 2HEXDIG
```

`https://saltix.io/open#my-shop.salt` carries the address of the name `my_shop`. `appLink(name, start?)` writes it, by
the first `page`; the other two are that page as a browser names it once its visitor's language is known, read alike.

- **Share the link, copy the address.** Saltix gives the link wherever an address is shared — the system's sheet, from
  an app's page and from the browser's menu —, and the address itself where one is copied. An app does the same: the
  link where its words leave Saltix — a page of the internet, a post, a letter —, with the address as the link's text.
- **The address reaches no server.** A browser sends nothing that stands after a `#`. The page is one document and one
  script: it shows the address as text, hands it to Saltix on the same phone — `handed`, offered to Saltix alone — or to
  Saltix's web version in that browser (§9), or says where Saltix is had, and leads nowhere else. It asks for nothing
  more, sends nothing and keeps nothing.
- **Inside Saltix the link is the address it carries**, wherever a person types, pastes, scans or taps one, and the page
  is never loaded for it. What opens is what the address typed opens (§3).
- **It is read to the letter**, by the page and by Saltix alike. A capital in the name, a `_`, a scheme, a dot after the
  host, the `/` of the first page, a space, a character outside `char` make the link one that carries nothing: the page
  says so, and offers nothing to open. Another path of the site, a query, a port or plain `http` make it a page of the
  internet as any other. So a link is written by `appLink`, never by hand.
- **What no link holds is shared as it is written**: an address longer than the bound, or with a character outside
  `char`.
- `https://saltix.io/g/<name>`, which earlier pages gave for an app, was never a page of the site: Saltix reads it
  still as an app's link, and nothing writes it.

Saltix for Android writes an app by its address and takes the link from 0.4.92.

## 4. The mark: `site.json`

A file of the bundle, at its root: UTF-8 JSON of at most 4 096 bytes.

| Field | Type | Rule |
|---|---|---|
| `v` | integer | `1` |
| `missing` | string, optional | the page shown where an address names no file, a file of the bundle (`404.html`). Left out: Saltix's own words |

An unknown field is ignored. **A file out of this form makes the app no site**: `grain lint` stops it.

- `entry.sealed.connect` names the servers the pages may ask, as an app's does. **None of them is under `.salt`**: a
  site is no server, nothing answers there, and Saltix leaves such an origin out.
- A site has no wallet's bridge, so its `permissions` stay `0`, and opened as an app — from the Marketplace, by an
  app's link in a chat — it opens at its address too, in the browser. One package may be both: with a permission asked
  for, it opens as the app it is, with the bridge, its paths leading where §5 says.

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
`grain publish` ends with the address people open the site at, and the link that carries it (§3.1).

What an address, a mark and a path are, and what a file is served as and with, both commands ask of the chain's client,
by which Saltix opens sites on a phone and in a browser: there is no second reading of them to differ from. The vectors
that reader is held to ([Golden vectors](../../vectors/README.md)): `sites-v1.json` — the names with their hosts, the
mark, the paths, the policy, the files' types —, and `address-links-v1.json` — the link of §3.1 with what it carries
and what it does not.

## 9. In any browser

`https://web.saltix.io/apps/#my-shop.salt/shop` shows the site whole to whoever has a browser and no Saltix: its pages,
scripts, links and storage, by the paths and the policy of §5. The page proves the bundle as Saltix does and shows it
in a frame at an origin of the site's own under `saltix.me`, a word of that browser's which names no site. What an
author meets there and not in Saltix:

- **`location` is that origin's**, never `my-shop.salt`: link from the root (`/shop`), and write the site's address
  where one is shown or shared, never `location.href`.
- **Nobody signs in, and no wallet answers.** Say so on the page that needs it, with the link that opens the site in
  Saltix (§3.1).
- **`Origin` of a request to your server is that origin**, another in every browser: answer data that is anyone's with
  `access-control-allow-origin: *`, and tell nobody apart by it.
- **What a page stores may be let go sooner**: some browsers drop it after days without a visit.
- **A cookie ends with the visit.** Keep what should stay in `localStorage` or IndexedDB.
