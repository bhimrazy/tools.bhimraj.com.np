# Product standards

Hard checks for anything user-facing. An owner correction that isn't here yet becomes a new line.
A **tool page** is any page that accepts a file, including every preset page.

## Privacy

- No file content, file name or derived data leaves the device. Tool pages make no cross-origin request; the CSP
  header and the build's CSP check enforce it.
- No third-party scripts, fonts, analytics or ads on tool pages.
- Output files carry no EXIF, GPS or thumbnail data from the input.
- Every claim on the site is true today and can be checked by a visitor. "Works offline" appears only once a service
  worker makes airplane mode work.

## Size rules

- Every form page shows each size rule's source, and either "Checked <date>" or a visible "Not checked yet" badge, plus
  a "Report a different rule" link.
- "Checked" means every figure was read on an official source on that date.
- The result shows the output's actual pixel size, format and size next to the size rule, with a clear pass or fail. A
  file that misses the size rule is never presented as done.
- Nothing is cropped silently: signatures and scans are fitted onto the background colour; photos crop only inside a
  frame the user can see and move. Doing nothing keeps the centre crop; a moved frame hides the old file until
  "Use this crop" makes the new one.
- Sizes are shown the way the portal states them (KB); the exact byte count is in the result details.
- Research notes never reach the page. A preset's internal `notes` stay in data; the page shows at most one plain
  sentence from the copy deck.
- Say each thing once. The not-checked state appears once per upload and once in the summary, never as a glyph, a
  pill and a sentence together.
- Reporting a wrong rule needs no account. Until there is a no-account route, the link says plainly where it goes and
  that it needs one.

## Experience

- The tool is the first thing on the page; explanation comes after.
- Works at 360px with no horizontal scroll, in light and dark.
- The page never decodes a full-size original. Previews come from the worker at display size (longest side
  1600 px); one worker serves the whole page, one job at a time.
- A 12 MP photo finishes in under 3 s in Chrome with 4× CPU throttling; `packages/image` PRs state the measured time.
- Pages without a tool ship no JavaScript except the theme script (about 2 KB gzip, applies the saved theme
  before paint); a tool page, home included, ships at most 50 KB gzip before a file is chosen.
- Keyboard reachable, visible focus, WCAG AA contrast, 44px tap targets.
- One filled button per view, the phone action bar included. In-slot buttons that repeat the bar's verb are hidden
  below 768px.
- No placeholder UI: no dashed "appears here" boxes, and no gauges before there is a file to measure.
- A sticky bar never covers the focused element or the first screen's main control (`scroll-padding-bottom` equals
  the bar's height).
- A form has one name. The title, heading, breadcrumb, chip, footer and search all use it (`lib/form-name.ts`).
- Privacy cues state a fact, never a counter.
- Errors say what happened and what to do next; nothing fails silently.
- Copy is plain English a non-native reader follows.
- Professional and restrained, per `apps/web/DESIGN.md`: no illustrations, emoji, gradients or decorative motion.
  The one fit motion is functional and is off under `prefers-reduced-motion`.
- Countries are listed in the owner's order (`COUNTRY_ORDER`: Nepal, United States, Bangladesh), never
  alphabetically.

## Search

- Every page has a unique title and description, one canonical URL, and is in the sitemap.
- Every form page is tied to distinct, cited size rules; no page exists only to target a keyword.
