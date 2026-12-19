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

/** Every way `config` differs from the allowed policy; empty when it matches. */
export function checkVercelConfig(config: Config): string[] {
  const problems: string[] = [];
  for (const key of Object.keys(config)) {
    if (!TOP_LEVEL_KEYS.has(key))
      problems.push(
        `vercel.json: "${key}" is not allowed (rewrites, redirects and routes can send requests off-site)`,
      );
  }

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
