// The exact policy `vercel.json` must serve. Any change to the CSP needs a matching, reviewed
// change here; set membership alone let a duplicate or extra directive loosen it unnoticed.

export const EXPECTED_CSP: Record<string, string> = {
  "default-src": "'self'",
  "script-src": "'self'",
  "style-src": "'self'",
  "img-src": "'self' blob: data:",
  "font-src": "'self'",
  "connect-src": "'self'",
  "worker-src": "'self'",
  "manifest-src": "'self'",
  "object-src": "'none'",
  "base-uri": "'self'",
  "frame-ancestors": "'none'",
  "form-action": "'self'",
};

const TOP_LEVEL_KEYS = new Set([
  "$schema",
  "git",
  "cleanUrls",
  "trailingSlash",
  "headers",
]);
const POLICY_HEADERS = [
  "content-security-policy",
  "content-security-policy-report-only",
];

interface Config {
  headers?: { source: string; headers: { key: string; value: string }[] }[];
  [key: string]: unknown;
}

const IMMUTABLE = "public, max-age=31536000, immutable";
/** The worker files: always revalidated, so a broken worker can be replaced at once. */
const WORKER_SOURCES = ["/sw.js", "/sw-kill.js"];

/** Caching rules: hashed assets immutable, the worker never, and no wider worker scope. */
function checkCaching(config: Config): string[] {
  const problems: string[] = [];
  const noCache = new Set<string>();
  for (const rule of config.headers ?? []) {
    for (const h of rule.headers) {
      const name = h.key.toLowerCase();
      if (name === "service-worker-allowed")
        problems.push(
          `vercel.json: Service-Worker-Allowed on "${rule.source}" (scope stays "/")`,
        );
      if (name !== "cache-control") continue;
      if (rule.source === "/_astro/(.*)") {
        if (h.value !== IMMUTABLE)
          problems.push(
            `vercel.json: /_astro/ Cache-Control is "${h.value}", expected "${IMMUTABLE}"`,
          );
      } else if (WORKER_SOURCES.includes(rule.source)) {
        if (h.value === "no-cache") noCache.add(rule.source);
        else
          problems.push(
            `vercel.json: ${rule.source} Cache-Control is "${h.value}", expected "no-cache"`,
          );
      } else {
        problems.push(
          `vercel.json: Cache-Control on "${rule.source}" (only /_astro/ and the worker files)`,
        );
      }
    }
  }
  for (const source of WORKER_SOURCES) {
    if (!noCache.has(source))
      problems.push(
        `vercel.json: ${source} needs Cache-Control: no-cache (outside the immutable rule)`,
      );
  }
  return problems;
}

/** Every way `config` differs from the allowed policy; empty when it matches. */
export function checkVercelConfig(config: Config): string[] {
  const problems: string[] = [];
  for (const key of Object.keys(config)) {
    if (!TOP_LEVEL_KEYS.has(key))
      problems.push(
        `vercel.json: "${key}" is not allowed (rewrites, redirects and routes can send requests off-site)`,
      );
  }

  problems.push(...checkCaching(config));

  const policies: string[] = [];
  for (const rule of config.headers ?? []) {
    for (const h of rule.headers) {
      const name = h.key.toLowerCase();
      if (!POLICY_HEADERS.includes(name)) continue;
      if (rule.source !== "/(.*)" || name !== POLICY_HEADERS[0]) {
        problems.push(
          `vercel.json: ${h.key} on "${rule.source}" (only one enforcing policy, on "/(.*)")`,
        );
        continue;
      }
      policies.push(h.value);
    }
  }
  if (policies.length !== 1) {
    problems.push(
      `vercel.json: expected one Content-Security-Policy on "/(.*)", found ${policies.length}`,
    );
    return problems;
  }

  const seen = new Map<string, string>();
  for (const part of policies[0]!.split(";")) {
    const text = part.trim();
    if (!text) continue;
    const [name = "", ...sources] = text.split(/\s+/);
    const directive = name.toLowerCase();
    if (seen.has(directive))
      problems.push(`vercel.json CSP: "${directive}" appears twice`);
    else seen.set(directive, sources.join(" "));
  }
  for (const [name, sources] of seen) {
    const want = EXPECTED_CSP[name];
    if (want === undefined)
      problems.push(`vercel.json CSP: unexpected directive "${name}"`);
    else if (want !== sources)
      problems.push(
        `vercel.json CSP: ${name} is "${sources}", expected "${want}"`,
      );
  }
  for (const name of Object.keys(EXPECTED_CSP)) {
    if (!seen.has(name)) problems.push(`vercel.json CSP: missing "${name}"`);
  }
  return problems;
}
