import type { OutputFormat } from "@tools/image";
import type { SizeRule } from "@tools/presets";
import Check from "lucide-react/icons/check";
import X from "lucide-react/icons/x";
import { cn } from "cn";
import { formatBytes, formatFigureKb } from "../lib/units";
import type { JobResult } from "../lib/use-compress-job";

export const FORMAT_NAME: Record<OutputFormat, string> = {
  "image/jpeg": "JPG",
  "image/webp": "WebP",
};

/** The saved file, measured: size with its byte count, format, and pixels, each against the rule. */
export function ResultChecks({
  result,
  rule,
  className,
}: {
  result: JobResult;
  rule: SizeRule;
  className?: string;
}) {
  const pass = result.fitsBytes;
  const fig = formatFigureKb(result.bytes, pass);
  const pixelsOk =
    (!rule.width || rule.width === result.width) &&
    (!rule.height || rule.height === result.height);
  const rows: { ok: boolean; label: string; value: string; extra?: string }[] =
    [
      {
        ok: pass,
        label: "Size",
        value: `${fig} KB`,
        extra: `(${formatBytes(result.bytes)})`,
      },
      { ok: true, label: "Format", value: FORMAT_NAME[result.format] },
      {
        ok: pixelsOk,
        label: "Width and height",
        value: `${result.width} × ${result.height} px`,
      },
    ];
  return (
    <ul className={cn("num grid gap-1.5 text-sm", className)}>
      {rows.map((r) => (
        <li key={r.label} className="flex items-start gap-2">
          {r.ok ? (
            <Check
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0 text-status-ok"
              strokeWidth={2.25}
            />
          ) : (
            <X
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0 text-status-bad"
              strokeWidth={2.25}
            />
          )}
          <span>
            <span className="text-muted-foreground">{r.label}</span>{" "}
            <b className="font-semibold">{r.value}</b>
            {r.extra && (
              <span className="text-muted-foreground"> {r.extra}</span>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}
