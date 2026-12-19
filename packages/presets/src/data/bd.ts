import type { Preset } from "../index";
import { kbToMaxBytes } from "../bytes";

// Each circular on Teletalk sets its own rule; these agree across the official ones read on 2026-12-19:
// ndr.teletalk.com.bd general instructions 2026 (items 5-6, circular DG-1740/26, applications 3-23 Dec 2026),
// bpsc.teletalk.com.bd/ncad Help and Photo/Signature Validator (BPSC Form 5A), dsw.teletalk.com.bd circular (2025).
const common = {
  country: "BD",
  portal: "Teletalk Alljobs (alljobs.teletalk.com.bd)",
  org: "teletalk",
  form: "job-application",
  formTitle: "Teletalk job application",
  formLocalName: { lang: "bn", text: "টেলিটক" },
  source: {
    url: "https://ndr.teletalk.com.bd/docs/ndr_general_instructions.pdf",
    label:
      "Teletalk online application instructions 2026 (NDR circular), items 5-6",
  },
  verifiedAt: "2026-12-19",
} as const;

export const bd: Preset[] = [
  {
    ...common,
    id: "bd-teletalk-job-application-photo",
    upload: "photo",
    title: "Teletalk job application photo",
    kind: "photo",
    rule: {
      format: "image/jpeg",
      fit: "cover",
      width: 300,
      height: 300,
      maxBytes: kbToMaxBytes(100),
    },
    notes:
      "The instructions say: a colour photo of exactly 300 × 300 pixels, no more than 100 KB, as a .jpg file. Black and white photos are not accepted. Each job circular sets its own rule, so check yours.",
  },
  {
    ...common,
    id: "bd-teletalk-job-application-signature",
    upload: "signature",
    title: "Teletalk job application signature",
    kind: "signature",
    rule: {
      format: "image/jpeg",
      fit: "contain",
      width: 300,
      height: 80,
      maxBytes: kbToMaxBytes(60),
      background: "#ffffff",
    },
    notes:
      "The instructions say: a signature of exactly 300 × 80 pixels, no more than 60 KB, as a .jpg file. The BPSC help page on the same portal asks you to sign on white paper with a black pen. Each job circular sets its own rule, so check yours.",
  },
];
