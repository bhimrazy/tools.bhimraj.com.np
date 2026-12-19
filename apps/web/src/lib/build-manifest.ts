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

/**
 * The manifest. Sharing and "Open with" only work while the worker runs: without it a share is a
 * plain POST to the host. So the kill-switch build leaves both out, and installed apps drop them.
 */
export function buildManifest({ kill }: { kill: boolean }) {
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
    // A shortcut or a shared photo reuses the open window instead of opening a second one.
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
    ...(!kill && {
      // "Share" from a phone gallery: the service worker takes the POST on the device
      // (src/sw/sw.ts) and opens Compress to KB with the photo.
      share_target: {
        action: "/share-target",
        method: "POST",
        enctype: "multipart/form-data",
        params: { files: [{ name: "file", accept: ["image/*"] }] },
      },
      // Desktop: "Open with" on an image. The page hands the file on (src/lib/take-launched-file.ts).
      file_handlers: [
        {
          action: "/compress-image",
          accept: {
            "image/jpeg": [".jpg", ".jpeg"],
            "image/png": [".png"],
            "image/webp": [".webp"],
          },
        },
      ],
    }),
  };
}
