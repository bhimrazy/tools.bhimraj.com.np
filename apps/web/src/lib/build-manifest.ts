import { formPath, groupByForm } from "@tools/presets";
import { getFormName } from "./form-name";

// Relative URLs only: the manifest is resolved against whichever host serves it (host-neutral).
const icon = { src: "/icon-192.png", sizes: "192x192", type: "image/png" };

const forms = [...groupByForm().values()].map((uploads) => uploads[0]!);
const shortcuts = [
  {
    name: "Compress to KB",
    short_name: "Compress",
    url: "/compress-image",
    icons: [icon],
  },
  ...forms.map((preset) => ({
    name: getFormName(preset),
    url: formPath(preset),
    icons: [icon],
  })),
];

export function buildManifest() {
  return {
    id: "/",
    name: "Tools by Bhimraj",
    short_name: "Tools",
    description:
      "Photos and signatures at the exact size your form asks for. Your files stay on your device.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    display_override: ["standalone", "minimal-ui"],
    // A shortcut reuses the open window instead of opening a second one.
    launch_handler: { client_mode: ["navigate-existing", "auto"] },
    categories: ["utilities", "productivity"],
    // The page's <meta name="theme-color"> follows the theme; a manifest can hold only one colour.
    background_color: "#f5f5f5",
    theme_color: "#171717",
    icons: [
      {
        src: "/favicon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
      { ...icon, purpose: "any" },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icon-maskable.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "maskable",
      },
      {
        src: "/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
    shortcuts,
  };
}
