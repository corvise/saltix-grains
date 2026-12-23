// A site of the network (Saltix 67-sites): an app whose bundle carries the mark `site.json`, opened as pages in Saltix's
// browser at the name's address, `my_shop` at `my-shop.salt`. What `grain init --site` makes, how a path of a site is
// answered — the reader's own rule, by which `grain dev` serves one and `grain lint` follows its links —, and what
// `grain lint` says of one.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Manifest } from "@saltix/grain-server";

/** The file that marks a bundle as a site's, at its root, and its bound in bytes (67-sites §4). */
export const SITE_MARK = "site.json";
export const SITE_BYTES = 4096;
/** The site's Connect profile, which a sign-in there shows (19-connect §11.3): the one name with a dot first that a
 *  bundle holds. */
export const SITE_PROFILE = ".well-known/salarium-connect";

/** Whether the project in `dir` is a site and no app besides: the rules of an app's page — its Connect profile, its frame
 *  in the wallet, the simulator — are none of its. A site with a `connect.json` is both. */
export const siteAlone = (dir: string): boolean => existsSync(join(dir, "public", SITE_MARK)) && !existsSync(join(dir, "connect.json"));

/** The host of the site under `name` (67-sites §3). */
export const siteHost = (name: string): string => `${name.replaceAll("_", "-")}.salt`;

export interface SiteMark {
  /** The page shown where an address names no file, or null: the browser's own words. */
  missing: string | null;
}

/** The mark `bytes` are, of a bundle that holds `files`; null for what is not in its form (67-sites §4). */
export function siteMark(bytes: Uint8Array, files: ReadonlySet<string>): SiteMark | null {
  if (bytes.length > SITE_BYTES) return null;
  let value: unknown;
  try {
    value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const { v, missing } = value as { v?: unknown; missing?: unknown };
  if (v !== 1) return null;
  if (missing === undefined) return { missing: null };
  return typeof missing === "string" && files.has(missing) ? { missing } : null;
}

export interface Served {
  file: string;
  status: 200 | 404;
  /** The path the address goes on to: a folder's, with the `/` its own links count from. */
  settled?: string;
}

/** What `path` of a site — an address's, decoded, a `/` first — is answered with, of a bundle that holds `files`; null
 *  where it holds nothing for it and names no page to say so (67-sites §5). */
export function servedAt(files: ReadonlySet<string>, start: string, mark: SiteMark, path: string): Served | null {
  const name = path.replace(/^\//, "") || start;
  const found = name.endsWith("/") ? [`${name}index.html`] : [name, `${name}.html`, `${name}/index.html`];
  const file = found.find((f) => files.has(f));
  if (file !== undefined) return file === `${name}/index.html` ? { file, status: 200, settled: `${path}/` } : { file, status: 200 };
  return mark.missing === null ? null : { file: mark.missing, status: 404 };
}

/** The site `publicDir` holds, whose bundle's names are `files`: its mark, null for a mark out of its form, and
 *  undefined for an app that is no site. */
export function siteIn(publicDir: string, files: ReadonlySet<string>): SiteMark | null | undefined {
  const path = join(publicDir, SITE_MARK);
  return existsSync(path) ? siteMark(new Uint8Array(readFileSync(path)), files) : undefined;
}

/** What an element of a page names: a link the reader follows, or something the page loads. */
const NAMED = /<(a|area|link|script|img|source|video|audio|track|iframe|embed|object|form)\b((?:[^>"']|"[^"]*"|'[^']*')*)>/gi;
const ATTRIBUTE = /(?:^|\s)(href|src|action|poster|data|rel)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi;
/** A style's own files: another stylesheet, or what one draws with. */
const STYLED = /(@import\s+)(?:"([^"]*)"|'([^']*)')|(@import\s+)?url\(\s*(?:"([^"]*)"|'([^']*)'|([^)"'\s]+))\s*\)/gi;
const FONT = /\.(woff2?|ttf|otf)([?#]|$)/i;

/** What a page does with an address it names, as its policy tells them apart (12-grains §8, `sealedCsp`): `link`, goes
 *  there; `form`, sends to it; `frame`, shows it inside the page, which a site never does; `media`, a picture, sound or
 *  film, the site's own or of an origin in `entry.sealed.connect`; `own`, a script, a style or a font, its own alone. */
type Use = "link" | "form" | "frame" | "media" | "own";
interface Named { url: string; use: Use }

function useOf(tag: string, rel: string): Use {
  if (tag === "a" || tag === "area") return "link";
  if (tag === "form") return "form";
  if (tag === "iframe" || tag === "embed" || tag === "object") return "frame";
  if (tag === "script") return "own";
  // <link rel="canonical"> and its like name a page and load nothing.
  if (tag === "link") return /stylesheet|manifest/i.test(rel) ? "own" : /icon|preload/i.test(rel) ? "media" : "link";
  return "media";
}

/** The addresses a page or a stylesheet of a site names, as they are written. A heuristic: what a script makes is not seen. */
function namedIn(file: string, text: string): Named[] {
  const out: Named[] = [];
  const styles = (css: string): void => {
    for (const m of css.matchAll(STYLED)) {
      const url = m[2] ?? m[3] ?? m[5] ?? m[6] ?? m[7] ?? "";
      out.push({ url, use: m[1] !== undefined || m[4] !== undefined || FONT.test(url) ? "own" : "media" });
    }
  };
  if (file.endsWith(".css")) {
    styles(text.replace(/\/\*[\s\S]*?\*\//g, ""));
    return out;
  }
  const page = text.replace(/<!--[\s\S]*?-->/g, "");
  for (const m of page.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) styles(m[1]!);
  // A script's text holds no elements: only its own tag is read.
  for (const m of page.replace(/(<script\b[^>]*>)[\s\S]*?<\/script>/gi, "$1").matchAll(NAMED)) {
    const tag = m[1]!.toLowerCase();
    const attributes = new Map([...m[2]!.matchAll(ATTRIBUTE)].map((a) => [a[1]!.toLowerCase(), a[2] ?? a[3] ?? a[4] ?? ""]));
    const url = attributes.get(tag === "form" ? "action" : tag === "object" ? "data" : tag === "a" || tag === "area" || tag === "link" ? "href" : "src");
    if (attributes.has("poster")) out.push({ url: attributes.get("poster")!, use: "media" });
    if (url !== undefined) out.push({ url: url.replaceAll("&amp;", "&").trim(), use: useOf(tag, attributes.get("rel") ?? "") });
  }
  return out;
}

export interface SiteLint {
  errors: string[];
  warnings: string[];
  /** The site's address; null for an app that is no site. */
  host: string | null;
}

/** Whether `origin` is under `.salt`, where nobody has a server: nothing asks one, and no resolver is told of it (67-sites
 *  §2, W2). */
export const underSalt = (origin: string): boolean => {
  try {
    return /(^|\.)salt\.?$/.test(new URL(origin).hostname);
  } catch {
    return false;
  }
};

/**
 * What `grain lint` says of a site, `m`'s with its pages in `publicDir`: its mark's form, every link and file its pages
 * name that leads to nothing, and what its policy refuses — a file of another host its manifest does not name, a form
 * sent anywhere. Of an app that is no site, only a `connect` origin that is a site's address.
 */
export function lintSite(m: Manifest, publicDir: string, names: readonly string[]): SiteLint {
  if (!("sealed" in m.entry)) return { errors: [], warnings: [], host: null };
  const errors = m.entry.sealed.connect.filter(underSalt)
    .map((o) => `entry.sealed.connect: ${o} is a site's address, and a site is no server: nothing answers there, and Saltix asks nobody for it`);
  const files = new Set(names);
  const mark = siteIn(publicDir, files);
  if (mark === undefined) return { errors, warnings: [], host: null };
  const host = siteHost(m.slug);
  if (mark === null) {
    return {
      errors: [...errors, `public/${SITE_MARK}: not a site's mark: {"v": 1} or {"v": 1, "missing": "404.html"}, the page it names among public/'s files, at most ${SITE_BYTES} bytes`],
      warnings: [], host,
    };
  }
  const { start, connect } = m.entry.sealed;
  const warnings: string[] = [];
  for (const file of names.filter((f) => /\.(html?|css)$/i.test(f))) {
    // A page stands at its own address: its links count from there.
    const base = `https://${host}/${file.split("/").map(encodeURIComponent).join("/")}`;
    const said = new Set<string>();
    for (const { url, use } of namedIn(file, readFileSync(join(publicDir, file), "utf8"))) {
      if (use === "form") {
        said.add(`public/${file}: a form's action, ${url}: a site's forms are sent nowhere; read it in a script and ask one of entry.sealed.connect's origins`);
        continue;
      }
      if (use === "frame") {
        said.add(`public/${file}: ${url} is shown in a frame, and a site shows none, not even of its own pages: link to it`);
        continue;
      }
      let to: URL;
      let path: string;
      try {
        to = new URL(url, base);
        path = decodeURIComponent(to.pathname);
      } catch {
        said.add(`public/${file}: ${url} is no address`);
        continue;
      }
      if (to.host === host) {
        if (servedAt(files, start, mark, path)?.status !== 200) said.add(`public/${file}: ${url} leads to no file of public/`);
      } else if (use !== "link" && /^https?:$/.test(to.protocol) && !(use === "media" && connect.includes(to.origin))) {
        said.add(`public/${file}: ${url} is loaded from ${to.host}, and a site loads ${use === "own" ? "scripts, styles and fonts" : "pictures and media"} from its own files` +
          (use === "own" ? " alone: put it into public/" : `: put it into public/, or name ${to.origin} in entry.sealed.connect`));
      }
    }
    warnings.push(...said);
  }
  return { errors, warnings, host };
}

const page = (o: { lang: string; site: string; title: string; home: string; about: string; here: string; body: string }) => `<!doctype html>
<html lang="${o.lang}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${o.title}</title>
  <link rel="stylesheet" href="/style.css">
</head>
<body>
  <header>
    <a class="name" href="/">${o.site}</a>
    <nav>
      <a href="/"${o.here === "/" ? ' aria-current="page"' : ""}>${o.home}</a>
      <a href="/about"${o.here === "/about" ? ' aria-current="page"' : ""}>${o.about}</a>
    </nav>
  </header>
  <main>
${o.body}
  </main>
</body>
</html>
`;

const STYLE = `/* One file for every page. Light and dark follow the phone. */
:root {
  color-scheme: light dark;
  --back: #ffffff; --text: #111827; --quiet: #5b6472; --line: #e3e7ee; --accent: #0b7a6b;
}
@media (prefers-color-scheme: dark) {
  :root { --back: #121417; --text: #eef1f5; --quiet: #a4acb8; --line: #2a2f36; --accent: #35d6bd; }
}
* { box-sizing: border-box; }
body { margin: 0; background: var(--back); color: var(--text); font: 17px/1.55 system-ui, sans-serif; }
header, main { max-width: 720px; margin: 0 auto; padding: 16px 20px; }
header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 20px; border-bottom: 1px solid var(--line); }
.name { font-weight: 700; color: inherit; text-decoration: none; }
nav { display: flex; gap: 4px; }
nav a { padding: 10px 12px; border-radius: 10px; color: var(--quiet); text-decoration: none; }
nav a[aria-current] { color: var(--accent); font-weight: 600; }
h1 { margin: 24px 0 8px; font-size: 30px; line-height: 1.2; text-wrap: balance; }
a { color: var(--accent); }
a:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
img { max-width: 100%; height: auto; }
`;

const escaped = (text: string): string => text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** The files of a new site, each by its place in the project: three pages, one style, the mark. In Russian where the
 *  site's name was given in Russian alone, else in English. */
export function siteFiles(names: { page: string; ru?: string }): [path: string, text: string][] {
  const ru = names.ru === names.page;
  const site = escaped(names.page);
  const t = ru
    ? { lang: "ru", home: "Главная", about: "О нас", first: "Расскажите здесь о главном: что это, для кого и чем полезно.", second: "Напишите, кто вы и как с вами связаться.", none: "Такой страницы нет", back: "На главную" }
    : { lang: "en", home: "Home", about: "About", first: "Say the main thing here: what this is, whom it is for and what they get.", second: "Say who you are and how to reach you.", none: "There is no such page", back: "Go home" };
  const at = { lang: t.lang, site, home: t.home, about: t.about };
  return [
    ["public/index.html", page({ ...at, title: site, here: "/", body: `    <h1>${site}</h1>\n    <p>${t.first}</p>` })],
    ["public/about.html", page({ ...at, title: `${t.about} — ${site}`, here: "/about", body: `    <h1>${t.about}</h1>\n    <p>${t.second}</p>` })],
    ["public/404.html", page({ ...at, title: `${t.none} — ${site}`, here: "", body: `    <h1>${t.none}</h1>\n    <p><a href="/">${t.back}</a></p>` })],
    ["public/style.css", STYLE],
    [`public/${SITE_MARK}`, `{ "v": 1, "missing": "404.html" }\n`],
  ];
}

/** `AGENTS.md` of a site's project, for whoever works on it. */
export const siteAgentsMd = (slug: string, docs: string): string => `# AGENTS.md

Rules for coding agents, and people, working on this site. It opens in Saltix's browser at **${siteHost(slug)}** — the
address of the name \`${slug}\` on the network, each \`_\` written \`-\`. Its pages lie on the network's nodes: there is no
domain, no server and no hosting to set up, and nobody to switch it off. The protocol: [sites](${docs}/sites.md).

## What is here

- \`public/\`: the site, as it is published. A path is a file: \`/\` is \`index.html\`, \`/about\` is \`about.html\`, \`/shop/\` is
  \`shop/index.html\`. Link pages from the root and without \`.html\` (\`/about\`).
- \`public/${SITE_MARK}\`: the mark that makes it a site, with the page shown where there is none (\`missing\`).
- \`grain.json\`: the name (\`slug\`), the site's title in the network's lists, its version. \`grain publish\` writes the rest.
- \`owner.key\`: the key whose account owns the name. **Never commit, print or paste it.**

## Commands

\`npm install\` once; then:

- \`npx grain dev\` — the site at http://localhost:8090, by the same rules as in Saltix. It runs until Ctrl-C: a coding agent
  runs it in the background.
- \`npx grain lint\` — the mark, every link that leads to no file, everything a site may not load; and its address.
- \`npx grain publish --key owner.key\` — the site into the network, or its next version. The name costs 10 SALT once (8
  characters or more; a shorter one is sold by auction) and keeping is paid by the day: \`npx grain doctor\` says what it
  takes, \`npx grain faucet --wait\` gives test SALT, \`npx grain show\` says through which day it is paid.
- \`npx grain retire\` — the site off the network.

## What a site can and cannot do

1. **Everything it shows is in \`public/\`**: pages, styles, scripts, fonts, pictures. Nothing loads from another host, no CDN
   among them. 16 MiB in all, so shrink pictures. No page is shown inside a page (a video's or a map's frame): link to it.
2. **To ask a server of yours for data**, name its origin in \`grain.json\`'s \`entry.sealed.connect\` (\`"https://api.example.com"\`)
   and \`fetch\` it. People see the origins it names, and that server sees their internet address: name none you can do without.
3. **A form is read by a script** and sent by \`fetch\` to such an origin; its \`action\` goes nowhere.
4. **A link out of the site opens once the person has said yes to its whole address**, tapped or not. Nobody leaves by a
   script alone.
5. **It knows nothing of who came.** \`localStorage\` works and stays on that phone. Signing in is Saltix Connect's.
6. There is no wallet's bridge (\`grain.js\`) here: that is a mini-app's, opened as \`@${slug}\`.
7. It is read on phones first: check a 360 px width, light and dark.
`;

/** `README.md` of a site's project. */
export const siteReadme = (slug: string): string => `# ${siteHost(slug)}

A site of the Saltix network: open \`${siteHost(slug)}\` in Saltix. Its files are in \`public/\`.

\`\`\`sh
npm install                          # once: links the grain command
npx grain dev                        # the site at http://localhost:8090: a server until Ctrl-C (an agent: in the background)
npx grain lint                       # links that lead nowhere, and the address
npx grain faucet --wait              # test SALT for owner.key's account, before the first publish
npx grain publish --key owner.key    # into the network; run again after a change for the next version
\`\`\`

\`AGENTS.md\` says what a site can and cannot do. \`owner.key\` owns the name: keep it secret and out of git.
`;
