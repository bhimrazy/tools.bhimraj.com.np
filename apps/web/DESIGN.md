# Design system

Bright and calm: white pages, warm ink, one hero colour and soft per-country tints. Every tool ends the
same way: the saved file, its real size, and proof that it fits the form's size rule. One sky-blue dot
means "your file", and nothing else uses sky. No red, no gradients, no glass, no neon.

## Where the theme lives

Everything visual comes from **one block** at the top of `src/styles/global.css`, between
`THEME` and `end of THEME`. Nothing else in the app defines a colour, font, radius or shadow.

1. **Layer 1, palettes.** Each palette names the same swatches twice, `--l-*` for light and `--d-*` for
   dark (`--l-ground`, `--l-ink`, `--l-hero`, `--d-surface`…), on `:root` (marigold, the default) and on
   `:root[data-palette="pistachio"]` and `:root[data-palette="sun-and-ink"]`. Country tints, sky, fuchsia,
   amber and a few neutrals are shared by all three. Only layer 2 may point at them.
2. **Layer 2, semantic tokens.** `@theme { --color-paper: var(--l-ground); … }`, once for light, then
   the same names from the `--d-*` swatches for dark. `--color-*: initial` removes Tailwind's default
   palette, so only these names exist as utilities: `bg-paper`, `text-ink`, `bg-hero`, `bg-tint-np`.
3. **shadcn names.** `--background`, `--primary`, `--muted` and the rest are aliases of layer 2
   (`--primary: var(--color-accent)`), so shadcn components take the brand untouched. Never give
   them a colour of their own.

Dark mode follows `prefers-color-scheme`; `<html data-theme="dark|light">` overrides it. The
`dark:` variant follows the same rule, but components rarely need it: the tokens change instead.

**Palettes.** Marigold (warm yellow on warm ink, the default), Pistachio (soft green on green-black) and
Sun and ink (yellow on blue-black). Each has its own light and dark, so a palette never decides the mode.
A palette changes only the ground, surfaces, lines, ink and the hero colour; meaning never moves: sky is
still only "your file", magenta still "does not fit", amber still "not checked yet".

**Theme and colour switches.** The footer strip holds two radiogroups with the same behaviour: "Colours"
(a swatch per palette, named Marigold, Pistachio, Sun and ink) and "Theme" (System / Light / Dark: lucide
`monitor`, `sun`, `moon`). One Tab stop each, arrow keys, Home and End choose at once; 44px targets on
phones. `src/scripts/theme.js` is loaded blocking in `<head>` (an external hashed file, since the CSP
allows no inline script; `public/theme.js` is a copy for pages cached before it moved): it reads
`localStorage.theme` and `localStorage.palette`, sets `data-theme` and `data-palette` on `<html>` before
first paint, sets every `theme-color` meta to the page colour (`--color-paper`) so the browser bar follows
both choices, follows `prefers-color-scheme` while System is chosen, then wires the controls. The
defaults (System, Marigold) store nothing, and an unknown saved value falls back to them. Both groups are
`hidden` in the HTML and shown by the script, so without JavaScript the OS theme and marigold apply.

**To add or change a palette:** give it every `--l-*` and `--d-*` swatch in one block, add its swatch
colours (`[data-swatch]`) and its name to `PALETTES` in `theme.js` and the footer list, then run
`e2e/palette.e2e.ts`: it reads every key pair in each palette and mode from the browser and fails below
4.5:1 for text or 3:1 for borders and glyphs.

### Tokens

| Token                                   | Light          | Dark        | Use                                                           |
| --------------------------------------- | -------------- | ----------- | ------------------------------------------------------------- |
| `paper`                                 | `l-ground`     | `d-ground`  | page background (white in every light palette)                |
| `surface` (shadcn `card`, `popover`)    | `l-surface`    | `d-surface` | cards, fields, header, rule rows on a tint                    |
| `sunk` (shadcn `muted`), `accent-soft`  | `l-sunk`       | `d-sunk`    | footer, drop box, chips' hover, inset notes                   |
| `ink`                                   | `l-ink`        | `d-ink`     | text, the ring of the mark                                    |
| `ink-2`, `muted-foreground`             | `l-ink-2`      | `d-ink-2`   | ledes, labels, help text                                      |
| `line` (shadcn `border`)                | `l-line`       | `d-line`    | hairlines only, never a control's only edge                   |
| `line-strong` (shadcn `input`)          | `l-edge`       | `d-edge`    | control borders, the drop box's dashed edge                   |
| `accent` (shadcn `primary`)             | `l-ink`        | `d-ink`     | the main button, once per view                                |
| `accent-ink`, `focus` (shadcn `ring`)   | `l-ink`        | `d-ink`     | links, the 2px focus outline                                  |
| `hero`, `on-hero`                       | `l-hero`       | `d-hero`    | the sample compare card, the chip's tick, the drop box tile   |
| `tool`                                  | `l-tool`       | `d-tool`    | the home tool cards                                           |
| `tint-np`, `tint-us`, `tint-bd`, `-ink` | shared         | shared      | one tint per country on home form cards and trust tiles       |
| `signal`, `signal-bright`               | sky-600/400    | sky-400     | the logo dot, the gauge marker, the Fits dot. Nothing else    |
| `band`, `on-band`, `on-band-muted`      | `l-band`       | `d-band`    | the result head when a file fits, the "Ours" tag (`.on-band`) |
| `status-bad` (shadcn `destructive`)     | fuchsia-700    | fuchsia-300 | does not fit, cannot open. Magenta, never red                 |
| `status-warn`, `status-warn-icon`       | ink, amber-500 | amber-400   | not-checked glyph only                                        |
| `rail-*`                                |                |             | the fit gauge                                                 |
| `viewfinder`                            | neutral-950    | neutral-950 | the camera view, dark in both themes; text is `on-image`      |

Two names differ from the design system because shadcn already uses them: the system's
`color-muted` (help text) is `muted-foreground` here, and shadcn's `muted` is the `sunk` fill.

## Type

One family, **Onest**, self-hosted from `@fontsource-variable/onest` (no third-party request).
Devanagari and Bengali runs use **Noto Sans Devanagari** and **Noto Sans Bengali**
(`font-deva`, `font-beng` or the `.deva` / `.beng` classes), imported only by pages that print
them (home and form pages); the browser fetches a script's file only when that script appears.
Set `lang` on every such run.

Styles: `.t-hero` (home headline only; 36 / 52 / 64px at phone / 768 / 1024, weight 800, tight tracking), `.t-h1` (21 / 36 / 40px),
`.t-h2` (19 / 24px), `.t-h3`; body 16px; captions 13px. The task sentence on a tool is 19 / 26px.
Figures use `.num` (tabular, lining). Inputs stay 16px or larger so phones don't zoom.

## Shape and space

Tailwind's 4px grid. Page gutter 16px on phone, 32px from 768px; content max 1120px.
Radii: `rounded-xs` 4px, `rounded-sm` 6px, `rounded-lg` 10px (buttons, fields), `rounded-xl`
14px (cards, result slab), `rounded-2xl` (home search, compare image), `rounded-3xl` (home drop box,
form cards, tool cards, the compare card), `rounded-full` (chips, rail, header links). Flat by default; `shadow-e1`/`shadow-e2`
only on things that float. Buttons are 48px (`sm` 44px on phone, 40px from 640px).

## Brand pieces (`src/components/brand`)

- **Mark and lockup** (`Mark.tsx`): ring at 16,16, outer radius 15, inner 11; dot r 3.5 at
  20.5,16 (3 o'clock). Never move, centre or recolour the dot except to `signal-on-band` on the
  band. "by Bhimraj" is 55% of "Tools" on the same baseline; never drop or stack it.
- **Status glyphs** (`StatusGlyph.tsx`): fits, work, no, err, unv, idle, all drawn from the ring.
  Always pair one with a word. The Fits glyph describes a file, never a size rule.
- **Size meter** (`FitsGauge.tsx`): a read-only rail, `role="img"` with a sentence, never focusable. SVG
  with percentage attributes, so it server-renders without a `style` attribute. The upper limit sits at
  two thirds; limit ticks with their numbers below the rail, drawn above the pin. The file's size is a
  pin (a head and a 2px needle through the rail) with its figure above it ("64.4 KB", "Now 1.2 MB").
  A file that fits has a sky downward pin; one that doesn't has a magenta diamond head, so the state
  never rests on colour alone. No round thumb: on a rail, a round knob means "drag me", and only real
  sliders have one. Figures round down on a pass and up on a fail (`formatFigureKb`).
- **Silhouette** (`Silhouette.tsx`): a form's upload shape at true proportion, filled with `sunk` and
  never dashed, in a 40px box (search results, the dropped file) or 20px beside each upload in a home
  form card. `SilhouetteFrame` is the large version in an empty kit slot, with the pixel width above and
  height beside it; the whole shape is a tap target for the slot's file input.
- **Fit motion**: when a result appears, the meter's pin moves from the original file's size to the
  saved size (420ms, `--ease-settle`, an SVG `<animate>` so nothing inline is needed) and the result
  band fades in. Under `prefers-reduced-motion` the animate element is not rendered and durations are 0.

Favicon and app icons in `public/` are the system's Logos files (app tile, maskable tile).

## Components

shadcn/ui, Base UI variant, in `src/components/ui`, added with `bunx shadcn add <name>`.
Restyle through their `cva` variants, not per use. Button variants: `default` (main, one per view),
`outline` (secondary; `aria-pressed` makes it a selected chip: an ink border two pixels wide and a tick,
never a fill), `ghost`, `destructive` (outlined magenta), `link`, `inverse` and `outline-band` (on the
band). Buttons are never underlined; links in text always are.

Every disclosure (`<details>`) uses a lucide `chevron-right` that turns 90° when open; the native marker
is hidden globally.

`Slider` (Base UI) has a 44px-tall control, a `sunk` track filled with `primary`, and a 20px `surface` thumb
with an ink edge and the standard focus outline. It server-renders a style attribute, so it only appears in
code that renders after hydration. Uses: the crop zoom, and the size limit on `/compress-image`
(`KbSlider.tsx`), directly under the KB field: round stops from 10 KB to 1 MB on a log scale
(`lib/kb-scale.ts`), `aria-valuetext` "50 KB", "10 KB" and "1 MB" under its ends. It moves the field live
and makes the file only on release (a key held makes it once the keys stop). Until its code loads, an SVG
copy of the same track and thumb holds its place, so nothing shifts.

`FilePreview.tsx` is the preview area after a file is chosen, on the tool page and in every kit slot. It
loads with `React.lazy` once a file exists and draws only from the worker's display-size copy:

- **Crop frame** (photo rules: `fit: "cover"` with a width and a height). The whole image with a frame at the
  rule's exact shape: an SVG with the image, a `image-scrim` veil outside the frame, a white edge with a dark
  rim (readable on light and dark photos) and corner marks. Drag moves it (pointer and touch; a frame that is
  already full height lets vertical swipes scroll the page), and a tap outside it moves it there. The frame is focusable (`role="application"`,
  "Crop frame"): arrow keys move it 1% of the image, Shift 10%, `+` and `-` zoom; each move is announced, and so is an
  edge or the zoom limit when a key can't move it further. Below it: "Move the frame to
  fit your face.", zoom out, a Slider, zoom in, and Reset. Zoom stops where the frame would hold fewer pixels
  than the output once the photo is decoded on this device (8.4 MP on phones with 4 GB or less), so it
  never makes the photo blurrier. It starts at the centre crop; moving it hides the
  result and the downloads ("Crop changed" in the slot header) until "Use this crop" makes the file again.
  Signatures and scans keep "fit on white" and show no frame.
- **Compare** (once a file is made). An outlined toggle with `aria-pressed`, so the default view stays calm. One
  slider over the image: the original on the left, ours on the right, both showing the same region at the
  same size (the result's `region`), with "Original" and "Ours" tags and the figures underneath ("900 KB ·
  2848 × 3840", "39.0 KB · 300 × 350"). Drag anywhere on it; keys move it through a native range input
  ("Showing 50% original"). "Zoom 2×" shows the middle half of both sides. The original side is the
  worker's preview, so when that is smaller than the file the tag reads "Original (preview)", the view is
  never drawn wider than the preview's own pixels (`lib/compare-view.ts`), and Zoom 2× is offered only
  where the preview still has the pixels for it: the original never looks worse than it is. It fades in, and not under reduced
  motion.

`CameraSheet.tsx` is guided capture for photo slots ("Take photo", beside "Add photo"; never on signatures). It
loads with `import()` only when tapped and is a native modal `<dialog>` (focus stays inside, Escape closes or
cancels the timer, focus returns to "Take photo"), full screen on phones and 440px wide from 640px:

- **Tips** (`CaptureIntro.tsx`), four steps with Skip, Back and Next, shown until seen once (`localStorage`);
  the "?" in the camera reopens them.
- **Camera**, on `viewfinder`: the viewfinder has the saved photo's exact shape, the front camera's preview
  is mirrored (the saved photo never is), and `CaptureGuide.tsx` draws the framing in SVG: the official eye
  band and smallest and largest head for forms whose preset has a `guide` (DV), else one outline captioned
  "Guide, not an official size". A band whose figures are not checked against their source is dashed and
  labelled "Eye band: guide, not checked yet", and the caption says only "around" it. A hint pill ("Too dark…", "Busy background…") comes from a 160 px copy read
  twice a second; it never blocks. Self-timer Off / 3 s / 10 s with a large countdown, Cancel, and an
  optional beep; torch only where the camera offers one.
- **Review**: the photo as saved with the guide over it, "This is how others see you." for the front camera,
  a short "Check it yourself" list, and Retake (outline) / Use photo (filled), which hands a JPEG to the slot.
- **Focus**: the camera's title while it starts, the shutter once it is on, Cancel during the countdown,
  the heading of a notice. Escape, Enter or Space cancel a countdown; Escape otherwise closes.
- **Can't open**: plain words for denied, missing, busy or unsupported, Try again, and "Use your camera app"
  (a file input with `capture`).

`ResultChecks.tsx` is the measured result, shared by the tool page and kit slots: size with its byte
count, format, and width and height, each with a tick, or a magenta cross when it misses the rule. Icons are `lucide-react`, imported
per icon (`lucide-react/icons/download`), 20px at 1.75 stroke or 16px at 2.

In `.astro` files, use `cn(buttonVariants(...))` so conflicting classes merge.

## Page patterns

- **One hero per page.** On home the hero colour fills one thing, the sample compare card. On tools the
  band (`.on-band`) is the result head when a file fits (tool page and kit slot header). Header and
  footer stay quiet: white header with a hairline, `sunk` footer with link columns, then a strip with the
  lockup, one sentence, Install, the two switches, the independence notice and "A product by Bhimraj
  Yadav".
- **Names.** A form has one short name ("Lok Sewa", "DV Lottery", "Teletalk") from `lib/form-name.ts`;
  an upload is "{name} {kind}" ("Lok Sewa photo"). Every label derives from it. The tool is "Compress to
  KB" (the phone nav shows "Compress" and keeps " to KB" for screen readers).
- **Home layout.** Desktop: two columns, the launcher on the left (eyebrow chip "Free · Works offline once
  saved on this device", the headline, search, Try chips, the drop box) and the sample compare card on the
  right; then the trust row (Free, No account, Nothing is uploaded, Works offline once saved: a tinted icon
  tile and a few words each), "Your recent forms", "Pick your form", and the two tool cards. Phones keep
  the placement rule: header, headline, search, chips, drop box, forms, tools, then the sample and the
  trust row (`max-lg:order-*`; the DOM keeps the desktop order).
- **Sample compare** (`CompareCard.astro`, `scripts/compare-card.ts`): one real pair made on this site by
  `scripts/make-sample.ts` (a rendered 4000 × 3000 studio shot through `compressImage` with the Lok Sewa
  photo rule; files in `src/assets/sample/`). The left side is the original's own pixels for the same region,
  never softened. A native range input (opacity 0) carries the keys and "Showing N% original"; a drag
  anywhere moves the line; a tag steps aside when its side is under 30%. The caption gives both figures
  ("3.6 MB → 29.4 KB", read as "to") and says what the sample is. Without JavaScript it rests at 50%.
- **Form cards** (`FormCard.astro`): one per form, tinted by country, with the country, a badge ("Checked
  {date}" solid, or "Not checked yet" dashed with the amber glyph; from the presets' `verifiedAt`, only
  when every upload is checked), the short name as the card's only link (its `::after` covers the card),
  the local-script name and form title, and one row per upload (shape, kind, size rule).
- **Home is a launcher.** Search first (`Launcher.tsx`): it reads sizes and limits ("300x350 50kb",
  "under 100 kb"; small figures without a unit read as mm and never match a px rule) and matches
  form names in English, Nepali and Bengali, over real presets only. The drop box takes a file and lists
  where it can go; a wide image offers signature uploads first. The chosen page receives the file
  through IndexedDB (`lib/handoff.ts`, deleted on arrival or after 5 minutes). Forms follow
  `COUNTRY_ORDER` in `@tools/presets` (Nepal, United States, Bangladesh), one card per form on home
  (`FormCard.astro`) and one row per form on `/forms` (`FormRow.astro`). Search lists forms that miss a typed size or
  limit under "Other forms", after the row that makes exactly what was typed. Before a file, the drop box
  shows no gauge. "Your recent forms" (names and dates only, in `localStorage`) is drawn by a few lines of
  plain script, never React.
- **Tool page: one work slot.** The task sentence and the drop area sit in one card (the limit is
  text; no gauge before a file); after a file it becomes preview plus result in the same card. When the
  tool also made the image narrower to reach the limit, the result says so. The result, its band and
  the phone bar all read the rule the file was made with. A chip, the slider or the format makes the
  file again at once; a typed value (KB, width, height) marks the result stale instead: "Settings
  changed", "This file was made for under 100 KB", and "Make it again" becomes the main action while
  the old file drops to a link. "Use it for a form" lists every form upload and carries the original
  file to the chosen one (`lib/handoff.ts`), where it is made to that rule.
- **Order of a result, everywhere.** Verdict, then the main action, then "Use another {noun}" (outline),
  then the proof (checks, compare, rule), then the source. A file that misses its rule, or was made for
  other settings, is only ever a link, and comes last among the actions. On phones the main action
  lives in the bar; on desktop it sits directly under the verdict.
- **Focus after a change.** A new result focuses its verdict heading and scrolls the band to the top on
  phones (only as far as needed on wider screens; instant under reduced motion). An error focuses the
  alert's heading. A setting changed after a result leaves focus on the control.
- **Kit (form page).** H1 "{name} {kinds} size". One slot per upload, side by side from 768px: header
  with the upload's name ("Lok Sewa photo"), status glyph and word (on the band when it fits; "Meets our rule" while the rule is unchecked,
  "Ready" once checked), the shape at true proportion, then the result checks, the rule line, and
  either "Rule not checked yet. Check your notice." (amber glyph) or "Checked {date} against the official
  notice." (badge-check glyph in the text colour) once per upload; both states carry the same weight. "Where this rule comes from" is a closed
  disclosure at the foot of each slot (source, "Report a different rule"). The next slot's button is
  filled, the others outlined. A file that can't be opened shows its alert right under the slot
  header, with "Choose another {noun}" inside it. Once every file is ready, each slot's own Download
  is the way to save: the first one not saved yet is filled (in the bar on phones), the rest outlined.
  On phones a ready slot folds to one row (figure, status, download icon, chevron) once another slot is
  being worked on. One summary below: checklist with "n of m files ready", one sunk panel (the
  not-checked note, or "Checked {date}" with the linked source and "Report a different rule"), and
  an outlined "Download all as .zip" (store-only, `lib/zip.ts`) only when every file is ready. Preset `notes` are never
  rendered.
- **Phone action bar** (`ActionBar.tsx`): sticky to the bottom while its tool is on screen, one figure
  and one verb ("98.7 KB · Download image", "1 of 2 ready · Add signature"), the same verb the slot
  uses ("Crop changed · Use this crop" after the frame moves; "Can't open · Choose another signature"
  after an error; "Settings changed · Make it again" on the tool page). With every file of a kit ready,
  it saves one file per tap ("Download photo", then "Download signature", counting "1 of 2 saved"); a
  .zip is hard to open on a phone, so it is never the bar's verb. In-slot buttons that repeat its verb are hidden below 768px. Its file action stays a `<label>`
  (it works before the island loads); keyboard users reach the file input, whose focus ring is drawn on
  the bar's button (`data-bar-target` / `data-bar-action` in global.css). `scroll-padding-bottom` below
  768px keeps focus clear of the bar; a kit's hidden file input scrolls the button it is drawn on into
  view when it takes focus.
- **Before the island loads.** A tap on a button only starts the load, so `load-island.ts` holds it and
  replays it once the island is ready. A link to `/compress-image#custom` opens the width and height
  fields and focuses Width without waiting for the code.

## Copy

Plain words for someone filling in a form on a phone, maybe in a second language. Visible formats say
"JPG". "Upload" is only a verb about sending files; a count of files says "files". Buttons start
with a verb and name the thing ("Download image"). Numbers over adjectives ("Too big: 61 KB.
Your limit is 20 KB."). Say "size rule", never "spec". Privacy as checkable facts ("Your files
stay on this device"), never "secure". Never promise acceptance: "Meets the size rule we have.
Check your notice before you submit." Sentence case, no exclamation marks, no emoji.

## Constraints

- CSP `style-src 'self'`: no `style=""` in server HTML and no `<style>` elements. Islands run inside
  Base UI's `CSPProvider` with `disableStyleElements`. Controls that server-render a style
  attribute (`Select`, `Slider`) render only after hydration.
- Content pages ship no JavaScript except the theme script (about 2 KB gzip, a hashed `/_astro/` file). Tool islands load their
  code on first use and must work as server HTML until then (see `docs/adr/0005-react-islands.md`);
  a URL with a query (a size rule from search, a file from home) loads it at once.
- 44px tap targets, visible focus, AA contrast, 360px width, light and dark. Nothing scrolls sideways at
  320px (400% zoom): below 640px the nav text is 14px, and below 360px the header also tightens its gaps,
  lockup and link padding.
- No bottom tab bar: on phones the only fixed bar is the tool's action bar.
- `prefers-reduced-motion` sets all durations to 0.
