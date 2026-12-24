// Draws a design mock (tests/share-page/mocks/*.dc.html) in a test page: fills {{values}}, <sc-for> and
// <sc-if> from its renderVals(), so the app can be measured against the approved design itself.
import { readFileSync } from "node:fs";
import path from "node:path";
import type { Page } from "playwright-core";

/** The mock's sample rows, with the app's round names ("Round 1" on the mock is "R16 1" here). */
function source(name: string, link: string): string {
  let t = readFileSync(
    path.join(process.cwd(), "tests/share-page/mocks", `${name}.dc.html`),
    "utf8",
  )
    .replace(/<script src="[^"]*"><\/script>/g, "")
    .replace(/<link [^>]*>/g, "")
    .replace(/Winner of (?:Round 1 · |R1 )(\d)/g, "Winner of R16 $1")
    .replace("tournaments.example.com/share/[code]", link);
  t = t
    .split("\n")
    .map((line) => {
      if (!/^\s+(tts|ttd|cs|cd|fd): \['/.test(line)) return line;
      let n = 0;
      line = line.replace(/\|Round 1\|/g, () => `|R16 ${++n}|`);
      return /^\s+tts/.test(line) ? line.replace("|Final|", "|Final · best of 5|") : line;
    })
    .join("\n");
  if (name === "Share-Print-Player")
    t = t
      .replace("TT doubles · Round 1", "TT doubles · R16 2")
      .replace("Carrom doubles · Round 1", "Carrom doubles · R16 4");
  if (name === "Share-Print") {
    let n = 0;
    t = t.replace(/'Round 1'/g, () => `'R16 ${++n}'`);
  }
  return t;
}

const DRAW = `(props) => {
  class DCLogic { constructor(p) { this.props = p; } setState() {} }
  const code = document.querySelector('script[type="text/x-dc"]').textContent;
  const Component = new Function("DCLogic", code + ";return Component")(DCLogic);
  const vals = new Component(props).renderVals();
  const key = (s) => s.replace(/[{}\\s]/g, "");
  const get = (scope, e) => e.split(".").reduce((o, k) => (o == null ? o : o[k]), scope);
  const fill = (text, scope) => text.replace(/\\{\\{\\s*([\\w.]+)\\s*\\}\\}/g, (_, e) => {
    const v = get(scope, e);
    return typeof v === "function" ? "" : (v ?? "");
  });
  const draw = (n, scope) => {
    if (n.nodeType === 3) return document.createTextNode(fill(n.data, scope));
    const f = document.createDocumentFragment();
    if (n.nodeType !== 1) return f;
    const kids = (s) => [...n.childNodes].map((c) => draw(c, s));
    if (n.localName === "sc-for") {
      for (const it of get(scope, key(n.getAttribute("list"))))
        f.append(...kids({ ...scope, [n.getAttribute("as")]: it }));
      return f;
    }
    if (n.localName === "sc-if") {
      if (get(scope, key(n.getAttribute("value")))) f.append(...kids(scope));
      return f;
    }
    if (n.localName === "helmet") {
      f.append(...[...n.querySelectorAll("style")].map((s) => s.cloneNode(true)));
      return f;
    }
    const el = n.cloneNode(false);
    for (const a of [...el.attributes]) {
      if (/^on/i.test(a.name)) el.removeAttribute(a.name);
      else a.value = fill(a.value, scope);
    }
    el.append(...kids(scope));
    return el;
  };
  const f = document.createDocumentFragment();
  f.append(...[...document.querySelector("x-dc").childNodes].map((c) => draw(c, vals)));
  document.body.replaceChildren(f);
}`;

export async function drawMock(page: Page, name: string, link: string, props: object = {}) {
  await page.setContent(source(name, link));
  await page.evaluate(`(${DRAW})(${JSON.stringify(props)})`);
}

/** Every visible piece of text with its place, size, weight and colour. */
const TEXTS = `() => {
  const out = [];
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let n;
  while ((n = w.nextNode())) {
    const text = n.data.replace(/\\s+/g, " ").trim();
    const el = n.parentElement;
    if (!text || el.closest("script,style,nextjs-portal,next-route-announcer")) continue;
    const r = document.createRange();
    r.selectNodeContents(n);
    const b = r.getBoundingClientRect();
    if (!b.width) continue;
    const c = getComputedStyle(el);
    out.push({ text, x: b.x, y: b.y + scrollY, w: b.width, h: b.height,
      style: [c.fontSize, c.fontWeight, c.color, c.textTransform].join(" ") });
  }
  return out;
}`;
type Text = { text: string; x: number; y: number; w: number; h: number; style: string };

export const texts = (page: Page) => page.evaluate(`(${TEXTS})()`) as Promise<Text[]>;

/** What differs between the mock and the app, in words. Up to `px` pixels apart is the same. */
export function differences(mock: Text[], app: Text[], px = 1): string[] {
  const out: string[] = [];
  if (mock.length !== app.length) out.push(`${mock.length} texts on the mock, ${app.length} here`);
  for (const [i, m] of mock.entries()) {
    const a = app[i];
    if (!a || a.text !== m.text) {
      out.push(`"${m.text}" on the mock, "${a?.text}" here`);
      break; // everything after it would be off by one
    }
    if (a.style !== m.style) out.push(`"${m.text}": ${m.style} on the mock, ${a.style} here`);
    for (const k of ["x", "y", "w", "h"] as const)
      if (Math.abs(a[k] - m[k]) > px)
        out.push(`"${m.text}": ${k} ${m[k].toFixed(1)} on the mock, ${a[k].toFixed(1)} here`);
  }
  return out;
}
