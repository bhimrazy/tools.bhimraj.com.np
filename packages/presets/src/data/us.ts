import type { Preset } from "../index";
import { kbToMaxBytes } from "../bytes";

export const us: Preset[] = [
  {
    id: "us-state-dept-dv-lottery-entry-photo",
    country: "US",
    portal: "Diversity Visa Program (dvprogram.state.gov)",
    org: "state-dept",
    form: "dv-lottery-entry",
    formTitle: "US DV Lottery entry",
    upload: "photo",
    title: "US DV Lottery entry photo",
    kind: "photo",
    rule: {
      format: "image/jpeg",
      fit: "cover",
      width: 600,
      height: 600,
      maxBytes: kbToMaxBytes(240),
      background: "#ffffff",
    },
    source: {
      url: "https://www.govinfo.gov/content/pkg/FR-2024-10-01/pdf/2024-22482.pdf",
      label:
        "Federal Register: Diversity Visa Instructions for DV-2026 (Public Notice 12558, 1 Oct 2024), Submitting a Digital Photograph",
    },
    verifiedAt: "2026-12-19",
    notes:
      "The DV-2026 instructions say: a colour JPEG (.jpg) photo, square, exactly 600 × 600 pixels, no more than 240 kB, on a plain white or off-white background, taken within the last six months. Your head, from the bottom of the chin to the top of the head, must be 50% to 69% of the photo's height; we crop to the size but cannot check your head size, so frame it yourself. Your spouse and every unmarried child under 21 need their own photo to the same rules, unless they are already a U.S. citizen or permanent resident. Reusing a photo from a past year's entry makes you ineligible, and an older or edited photo can too. The DV-2027 instructions are not yet in the Federal Register (checked 19 Dec 2026), so check them when they are published.",
  },
];
