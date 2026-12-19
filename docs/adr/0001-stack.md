# 0001: Stack

Status: accepted (2026-11-17)

- **Bun workspaces and built-ins** (`fmt`, `lint`, `check`, `test`, `--filter`, catalogs,
  `audit`) replace Biome, ESLint, Turborepo, Vitest, syncpack and lefthook. Fewer tools, one
  version to pin. Update (2026-12-19): Bun 1.5 adds `bun lint` (ESLint and typescript-eslint
  recommended rules by default), which closes the linter gap; strict `tsconfig` flags stay.
  Revisit Turborepo if CI builds get slow enough to need caching (`--filter` has none).
  `bun fmt`, `bun lint` and `bun check` skip `.astro` files: `astro check` type-checks them and
  they are formatted by hand. No script may be named `fmt`, `lint` or `check`.
- **Astro 7, static output, Preact islands, Tailwind 4.** (Preact superseded by React; see 0005.) Pages ship no JavaScript
  by default; only the tool island hydrates. Hundreds of preset pages come from
  `getStaticPaths` over `@tools/presets`. Next.js static export was rejected: it
  sends a React runtime to every page and its server features go unused.
- **Cloudflare Workers static assets.** Superseded by [0006](0006-vercel-hosting.md): Vercel,
  with the CSP in `apps/web/vercel.json`.
- **Source-only packages.** `exports` point at TypeScript sources; Vite compiles them
  in the app. No per-package build step.
