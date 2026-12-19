import { expect, test } from "bun:test";
import vercel from "../vercel.json";
import { checkVercelConfig } from "./csp-policy";

type Config = Parameters<typeof checkVercelConfig>[0];
const clone = () => structuredClone(vercel) as Config;
const CSP = "Content-Security-Policy";

function withCsp(edit: (csp: string) => string) {
  const c = clone();
  const h = c.headers![0]!.headers.find((x) => x.key === CSP)!;
  h.value = edit(h.value);
  return c;
}
function withRule(key: string, source: string, value: string) {
  const c = clone();
  c.headers!.push({ source, headers: [{ key, value }] });
  return c;
}

test("the shipped vercel.json passes", () => {
  expect(checkVercelConfig(clone())).toEqual([]);
});

const bypasses: [string, Config][] = [
  [
    "a duplicate directive placed first",
    withCsp(
      (v) =>
        `connect-src https://x.example; script-src https://x.example; ${v}`,
    ),
  ],
  [
    "a script-src-elem override",
    withCsp((v) => `${v}; script-src-elem 'self' https://x.example`),
  ],
  [
    "img-src *",
    withCsp((v) => v.replace("img-src 'self' blob: data:", "img-src *")),
  ],
  [
    "a dropped form-action",
    withCsp((v) => v.replace("; form-action 'self'", "")),
  ],
  ["a dropped base-uri", withCsp((v) => v.replace("base-uri 'self'; ", ""))],
  [
    "worker-src *",
    withCsp((v) => v.replace("worker-src 'self'", "worker-src *")),
  ],
  [
    "worker-src with blob:",
    withCsp((v) => v.replace("worker-src 'self'", "worker-src 'self' blob:")),
  ],
  [
    "a connect-src source added",
    withCsp((v) =>
      v.replace("connect-src 'self'", "connect-src 'self' https://x.example"),
    ),
  ],
  [
    "a later rule with its own policy",
    withRule(
      "content-security-policy",
      "/forms/(.*)",
      "default-src * 'unsafe-inline'",
    ),
  ],
  [
    "a report-only policy",
    withRule(
      "Content-Security-Policy-Report-Only",
      "/(.*)",
      "default-src 'none'",
    ),
  ],
  [
    "a rewrite to a third party",
    {
      ...clone(),
      rewrites: [
        { source: "/ingest/(.*)", destination: "https://x.example/$1" },
      ],
    },
  ],
  [
    "a redirect",
    {
      ...clone(),
      redirects: [{ source: "/a", destination: "https://x.example" }],
    },
  ],
  [
    "an immutable rule that reaches the worker",
    withRule("Cache-Control", "/(.*)", "public, max-age=31536000, immutable"),
  ],
  [
    "a long cache on the worker",
    withRule("Cache-Control", "/sw.js", "public, max-age=31536000"),
  ],
  ["a wider worker scope", withRule("Service-Worker-Allowed", "/sw.js", "/")],
  [
    "no no-cache rule for the worker",
    {
      ...clone(),
      headers: clone().headers!.filter((r) => r.source !== "/sw.js"),
    },
  ],
  ["no policy at all", { ...clone(), headers: [] }],
];

for (const [name, config] of bypasses) {
  test(`fails on ${name}`, () => {
    expect(checkVercelConfig(config).length).toBeGreaterThan(0);
  });
}
