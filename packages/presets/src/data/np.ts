import type { Preset } from "../index";
import { kbToMaxBytes, kbToMinBytes } from "../bytes";

// Pixel sizes and the 10/5 KB floors come from an applicant-guide site, not PSC. The PSC portal's own upload
// messages (psconline1.psc.gov.np, read 2026-12-19 in its public app code; the upload page needs a login) state only
// "Photograph/Signature file size should not be more than 500KB" and "Jpg or Png format", and give no pixel size.
const source = {
  url: "https://loksewatayariapp.com/tools/photo-signature-resizer",
  label: "Third-party applicant guide (not official)",
};
const common = {
  country: "NP",
  portal: "Lok Sewa Aayog (psconline.psc.gov.np)",
  org: "psc",
  form: "lok-sewa-application",
  formTitle: "Lok Sewa Aayog online application",
  formLocalName: { lang: "ne", text: "लोक सेवा आयोग" },
  source,
  verifiedAt: null,
} as const;

export const np: Preset[] = [
  {
    ...common,
    id: "np-psc-lok-sewa-application-photo",
    upload: "photo",
    title: "Lok Sewa Aayog online application photo",
    kind: "photo",
    rule: {
      format: "image/jpeg",
      fit: "cover",
      width: 300,
      height: 350,
      minBytes: kbToMinBytes(10),
      maxBytes: kbToMaxBytes(200),
      background: "#ffffff",
    },
    notes:
      "Not confirmed by PSC. The PSC online application's upload messages say only that the photo must be a JPG or PNG file of no more than 500 KB; they give no pixel size. The 300 × 350 px size, the 10–200 KB range and the white background come from a third-party guide and stay inside that 500 KB limit. Check your advertisement and the upload page.",
  },
  {
    ...common,
    id: "np-psc-lok-sewa-application-signature",
    upload: "signature",
    title: "Lok Sewa Aayog online application signature",
    kind: "signature",
    rule: {
      format: "image/jpeg",
      fit: "contain",
      width: 300,
      height: 80,
      minBytes: kbToMinBytes(5),
      maxBytes: kbToMaxBytes(100),
      background: "#ffffff",
    },
    notes:
      "Not confirmed by PSC. The PSC online application's upload messages say only that the signature must be a JPG or PNG file of no more than 500 KB; they give no pixel size. The 300 × 80 px size and the 5–100 KB range come from a third-party guide and stay inside that 500 KB limit. Check your advertisement and the upload page.",
  },
];
