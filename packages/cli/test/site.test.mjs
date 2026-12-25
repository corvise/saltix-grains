// A site of the network (Saltix 67-sites) as its author makes one: the address and the paths held to the vectors every
// reader is held to, what `grain init --site` writes, what `grain lint` says of its links, and `grain dev` answering as
// Saltix's browser does. The rules themselves are the chain's client's, and its tests hold them.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as server from "@saltix/grain-server";
import * as page from "@saltix/grain";
import { goldenVectors } from "../../../scripts/vectors.mjs";
import { HANG_MS } from "../../../scripts/hang.mjs";
import { scratch } from "../../../scripts/scratch.mjs";
import { makeBundle } from "../dist/bundle.js";
import { serve } from "../dist/dev.js";
import { connectJson } from "../dist/template.js";
import { SITE_PROFILE, lintSite, servedAt } from "../dist/site.js";

const main = fileURLToPath(new URL("../dist/main.js", import.meta.url));
const grain = (args, cwd) => spawnSync("node", [main, ...args], { cwd, encoding: "utf8", timeout: HANG_MS });
const vectors = goldenVectors("sites-v1.json");
const reader = await server.chainModule();
/** The link that carries an address to whoever is outside Saltix: one of the apps' own formats, which `appLink` writes. */
const links = goldenVectors("address-links-v1.json");

/** A new site's project. */
function made(...words) {
  const dir = join(scratch("grain-site-"), "vanya_shop");
  const r = grain(["init", dir, "--site", ...words]);
  assert.equal(r.status, 0, r.stderr);
  return { dir, said: r.stdout, write: (path, text) => { mkdirSync(join(dir, path, ".."), { recursive: true }); writeFileSync(join(dir, path), text); } };
}
const manifestOf = (dir) => JSON.parse(readFileSync(join(dir, "grain.json"), "utf8"));

test("a name is read as it is shown where a command asks for one: @name and its address, in any case", () => {
  for (const { name, host } of vectors.hosts) {
    assert.equal(server.typedName(`@${name}`), name);
    assert.equal(server.typedName(host), name);
    assert.equal(server.typedName(` @${name.toUpperCase()}\n`), name);
    assert.equal(server.typedName(host.toUpperCase()), name);
    assert.equal(server.typedName(name), name, "the name itself comes back as it is");
  }
  // A `_` a person wrote in an address is the `-` it stands under.
  assert.equal(server.typedName("my_shop.salt"), "my_shop");
  // What is none of them comes back as it was typed, for its reader's own refusal: a name with a capital, a slug of the
  // registry's form, a label no name can be, a zone's address, an address with a scheme or a path, another zone's.
  for (const no of ["Notes", "my-shop", "@my-shop", "a--b.salt", "shop-.salt", "9lives.salt", "@", ".salt", "a.b.salt", "https://chess.salt", "chess.salt/board", "chess.com", "x".repeat(33) + ".salt", ""]) {
    assert.equal(server.typedName(no), no, no);
  }
});

test("a name's address is every reader's, and so is the link that carries it", () => {
  const { carrier, addresses } = links;
  for (const { name, host } of vectors.hosts) {
    assert.equal(server.saltHost(name), host);
    assert.equal(server.appWritten(name), host, "what the SDK's own words say an app by");
    // An app's address and its link: the server's and the page's own, which imports nothing, write the same.
    for (const of of [server, page]) {
      assert.equal(of.appAddress(name), host);
      assert.equal(of.appLink(name), carrier + host);
      assert.equal(of.appAddress(name, "room-7"), `${host}?start=room-7`);
      assert.equal(of.appLink(name, "room-7"), `${carrier}${host}?start=room-7`);
    }
  }
  // What the functions write is what the link's readers take: each of the vectors' carried addresses that is a name's
  // alone, or a name's with what an app's link passes on, is written again from its name.
  const written = addresses.filter(({ tail }) => tail === "" || /^\?start=[A-Za-z0-9_-]{1,64}$/.test(tail));
  assert.ok(written.some(({ tail }) => tail !== "") && written.length >= 5, "an address with a start among them");
  for (const { address, host, tail } of written) {
    const name = host.slice(0, -".salt".length).replaceAll("-", "_");
    const start = tail === "" ? undefined : tail.slice("?start=".length);
    for (const of of [server, page]) {
      assert.equal(of.appAddress(name, start), address);
      assert.equal(of.appLink(name, start), carrier + address);
    }
  }
  // A slug of the registry's form before stands at no address: the SDK's words say it by its link, and it has no other.
  assert.equal(server.appWritten("chess-bot"), "salt:grain/chess-bot");
  for (const of of [server, page]) assert.throws(() => of.appAddress("chess-bot"));
});

test("a path leads where every reader leads it", () => {
  const { files, start, missing } = vectors.site;
  const site = { files: new Set(files), start, mark: { missing } };
  for (const { path, file, status, settled } of vectors.paths) {
    assert.deepEqual(servedAt(reader, site, path), { file, status, settled: settled ?? null }, path);
  }
  assert.equal(servedAt(reader, { ...site, mark: { missing: null } }, "/nope"), null, "the reader's own words");
});

test("grain init --site makes a site that lint passes, and says its address", () => {
  const { dir, said } = made("--name", "Vanya's shop");
  assert.match(said, /people will open it at vanya-shop\.salt in Saltix/);
  assert.deepEqual(readdirSync(join(dir, "public")).sort(), ["404.html", "about.html", "index.html", "site.json", "style.css"]);
  assert.ok(!existsSync(join(dir, "connect.json")), "an app's profile is none of a site's");
  const m = manifestOf(dir);
  assert.deepEqual([m.slug, m.permissions, m.entry.sealed.start, m.entry.sealed.connect], ["vanya_shop", 0, "index.html", []]);
  assert.match(readFileSync(join(dir, "public", "index.html"), "utf8"), /<html lang="en">[\s\S]*<h1>Vanya's shop<\/h1>/);
  for (const file of ["AGENTS.md", "README.md"]) {
    const text = readFileSync(join(dir, file), "utf8");
    assert.ok(text.includes("`vanya-shop.salt`") || text.includes("**vanya-shop.salt**"), file);
    assert.ok(text.includes("<https://saltix.io/open#vanya-shop.salt>"), `${file}: the link for whoever has no Saltix`);
  }
  assert.match(readFileSync(join(dir, ".gitignore"), "utf8"), /^owner\.key$/m);
  const lint = grain(["lint"], dir);
  assert.equal(lint.status, 0, lint.stderr);
  assert.match(lint.stdout, /a site: vanya-shop\.salt in Saltix/);
  assert.deepEqual(lint.stdout.split("\n").filter((l) => l.startsWith("warning:")).map((l) => l.slice(9, 13)), ["icon", "name"], "of a new one only its icon and its name's other language are asked");
});

test("a site named in Russian alone speaks Russian, and a name is text, never a page's markup", () => {
  const { dir } = made("--name", "Лавка <b>");
  const page = readFileSync(join(dir, "public", "index.html"), "utf8");
  assert.match(page, /<html lang="ru">/);
  assert.match(page, /<h1>Лавка &lt;b&gt;<\/h1>/);
  assert.match(page, />О нас<\/a>/);
});

test("a site is neither a chat nor an app for some people, and is no app's page to drive", () => {
  const dir = scratch("grain-site-");
  for (const other of ["--chat", "--sign-in"]) {
    const r = grain(["init", join(dir, "both"), "--site", other]);
    assert.equal(r.status, 2, r.stderr);
    assert.ok(!existsSync(join(dir, "both")), "nothing is made");
  }
  const checked = grain(["dev", "--check"], made().dir);
  assert.equal(checked.status, 1);
  assert.match(checked.stderr, /grain lint checks its links/);
});

test("lint tells of what leads nowhere and what no reader loads, and of nothing else", () => {
  const { dir, write } = made();
  const publicDir = join(dir, "public");
  const said = (page, connect = []) => {
    write("public/shop/index.html", page);
    const m = manifestOf(dir);
    m.entry.sealed.connect = connect;
    const names = ["404.html", "about.html", "index.html", "shop/index.html", "site.json", "style.css"];
    return lintSite(reader, m, publicDir, names).warnings;
  };
  const clean = `<a href="/about">a</a><a href="../about.html#x">b</a><a href="/shop">c</a><a href='https://vanya-shop.salt/'>d</a>
    <a href=https://web.example/>out</a><a href="mailto:a@b.example">m</a><a href="#top">t</a><img src="data:image/png;base64,AA">
    <!-- <img src="/gone.png"> --><script>const s = '<img src="/made.png">';</script><link rel="canonical" href="https://web.example/">
    <a title="a > b" href="/?a=1&amp;b=2">q</a><style>p { background: url(/style.css) }</style>`;
  assert.deepEqual(said(clean), []);
  for (const [page, what] of [
    ['<a href="about">x</a>', /shop\/index\.html: about leads to no file/],
    ['<a href="/missing">x</a>', /\/missing leads to no file/],
    ['<a href="/%zz">x</a>', /\/%zz leads to no file/],
    ['<img alt="a > b" src="pic.png">', /pic\.png leads to no file/],
    ['<video poster="/p.jpg">', /\/p\.jpg leads to no file/],
    ['<style>p{background:url("/b.png")}</style>', /\/b\.png leads to no file/],
    ['<script src="https://cdn.example/x.js"></script>', /loaded from cdn\.example, and a site loads scripts, styles and fonts from its own files alone: put it into public\/$/],
    ['<img src="//img.example/x.png">', /or name https:\/\/img\.example in entry\.sealed\.connect/],
    ['<link rel="stylesheet" href="https://fonts.example/css">', /loaded from fonts\.example/],
    ['<style>@import url(https://fonts.example/css);</style>', /loads scripts, styles and fonts from its own files alone/],
    ['<style>@font-face{src:url("https://fonts.example/a.woff2?v=1")}</style>', /loads scripts, styles and fonts from its own files alone/],
    ['<iframe src="https://video.example/embed/1"></iframe>', /shown in a frame, and a site shows none/],
    ['<iframe src="/about"></iframe>', /shown in a frame, and a site shows none/],
    ['<form method="post" action="https://api.example/buy">', /a site's forms are sent nowhere/],
    ['<a href="https://[">x</a>', /is no address/],
  ]) {
    const warned = said(page);
    assert.equal(warned.length, 1, `${page}: ${warned}`);
    assert.match(warned[0], what);
  }
  // An origin the site names gives it pictures and media, never what runs or styles its pages: the policy's own line.
  const named = ["https://img.example"];
  for (const page of ['<img src="https://img.example/x">', '<video src="https://img.example/v.mp4">', '<link rel="icon" href="https://img.example/i.png">', "<style>p{background:url(https://img.example/b)}</style>"])
    assert.deepEqual(said(page, named), [], page);
  for (const page of ['<script src="https://img.example/x.js"></script>', '<link rel="stylesheet" href="https://img.example/x.css">', '<style>@import "https://img.example/x.css";</style>', "<style>@font-face{src:url(https://img.example/a.ttf)}</style>"])
    assert.match(said(page, named)[0] ?? "", /from its own files alone/, page);
  assert.equal(said('<a href="/missing">x</a><a href="/missing">y</a><img src="/missing">').length, 1, "each once");
});

test("no site is a server: a connect origin under .salt stops a site and an app alike", () => {
  const { dir, write } = made();
  const m = manifestOf(dir);
  m.entry.sealed.connect = ["https://api.example.com", "https://other.salt", "https://a.b.salt:8443", "https://salt.example"];
  const { errors } = lintSite(reader, m, join(dir, "public"), []);
  assert.deepEqual(errors.map((e) => /^entry\.sealed\.connect: (\S+) is a site's address/.exec(e)?.[1]).filter(Boolean), ["https://other.salt", "https://a.b.salt:8443"]);
  write("grain.json", JSON.stringify(m));
  const lint = grain(["lint"], dir);
  assert.equal(lint.status, 1);
  assert.match(lint.stderr, /https:\/\/other\.salt is a site's address/);
});

test("a mark out of its form is an error, never an app taken for no site", () => {
  const { dir, write } = made();
  for (const mark of ['{"v":2}', '{"v":1,"missing":"gone.html"}', "{"]) {
    write("public/site.json", mark);
    const lint = grain(["lint"], dir);
    assert.equal(lint.status, 1, mark);
    assert.match(lint.stderr, /public\/site\.json: not a site's mark/);
  }
});

test("the site's Connect profile goes into the bundle, and no other hidden file", () => {
  const { dir, write } = made();
  write(`public/${SITE_PROFILE}`, "{}");
  write("public/.well-known/other", "x");
  write("public/.env", "x");
  const { files } = makeBundle(join(dir, "public"));
  assert.deepEqual(files.filter((f) => f.includes(".well-known") || f.includes(".env")), [SITE_PROFILE]);
});

test("a site's Connect profile is a file of its bundle, and nobody is asked for the one before", () => {
  const { dir, write } = made();
  const profile = JSON.parse(connectJson("vanya_shop", "Vanya", false));
  delete profile.subject;
  Object.assign(profile, {
    texts: { en: { tagline: "Bread and tea by the station", about: "Order ahead and pick it up.", highlights: ["Ready in ten minutes"], privacy: "Keeps your order for a day." } },
    support: "mailto:help@vanya.example",
  });
  write("texts.json", JSON.stringify(profile));
  for (const revision of [1, 2]) {
    const r = grain(["connect-profile", "--origin", "https://vanya-shop.salt", "--name", "Vanya", "--category", "shopping", "--profile", "texts.json", "--key", "owner.key"], dir);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /a file of the site/);
    const { profile } = JSON.parse(readFileSync(join(dir, "public", SITE_PROFILE), "utf8"));
    assert.deepEqual([profile.revision, profile.subject.site.origin], [revision, "https://vanya-shop.salt"]);
  }
});

test("grain dev answers a site's paths as Saltix's browser does", async () => {
  const { dir, write } = made();
  write("public/shop/index.html", "the shop");
  const server = await serve(dir, () => manifestOf(dir), new Uint8Array(32).fill(7), 0, "127.0.0.1");
  const at = (path) => fetch(`http://127.0.0.1:${server.address().port}${path}`, { redirect: "manual" });
  try {
    for (const [path, status, has] of [["/", 200, /<h1>vanya_shop/], ["/about", 200, /<h1>About/], ["/about.html", 200, /<h1>About/], ["/shop/", 200, /the shop/], ["/gone", 404, /no such page/], ["/%zz", 404, /no such page/]]) {
      const answer = await at(path);
      assert.equal(answer.status, status, path);
      assert.match(await answer.text(), has, path);
    }
    const folder = await at("/shop?size=4");
    assert.deepEqual([folder.status, folder.headers.get("location")], [302, "/shop/?size=4"], "a folder goes on to its own address");
    const { headers } = await at("/");
    assert.match(headers.get("content-security-policy"), /^default-src 'self'; .*; frame-ancestors 'none'$/, "a site is shown in nobody's frame");
    assert.equal(headers.get("referrer-policy"), "no-referrer");
    write("public/site.json", "{");
    assert.equal((await at("/about")).status, 404, "with no mark in its form it is an app's bundle: a path is a file");
    assert.equal((await at("/%zz")).status, 404, "a path nobody can read names nothing, and the server goes on");
    assert.equal((await at("/about.html")).status, 200);
  } finally {
    server.close();
    server.closeAllConnections();
  }
});
