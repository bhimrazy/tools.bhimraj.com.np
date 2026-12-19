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
      url: "https://travel.state.gov/content/travel/en/us-visas/visa-information-resources/photos.html",
      label: "U.S. Department of State - Photo Requirements",
    },
    verifiedAt: null,
    notes:
      "Not yet checked by us: the State Department page blocked our automated check again on 19 Dec 2026 (HTTP 403), so we could not read these figures on it. Open the source and confirm 600 × 600 px, JPEG, no more than 240 kB, and a plain white or off-white background before you submit.",
  },
];
