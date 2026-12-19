import { Slider } from "@/components/ui/slider";
import { formatKbLabel, KB_STOPS, toStopIndex } from "../lib/kb-scale";

export type CommitReason = "keyboard" | "pointer";

/** The quick way to set the size limit: the KB field's value on a log scale of round stops. */
export default function KbSlider({
  kb,
  onChange,
  onCommit,
}: {
  kb: number;
  onChange: (kb: number) => void;
  /** Fired when a drag ends, the track is tapped, or a key changes the value. */
  onCommit: (kb: number, reason: CommitReason) => void;
}) {
  const at = (v: number | readonly number[]) =>
    KB_STOPS[Array.isArray(v) ? v[0]! : (v as number)]!;
  return (
    <Slider
      className="px-0"
      min={0}
      max={KB_STOPS.length - 1}
      step={1}
      largeStep={4}
      value={toStopIndex(kb)}
      thumbLabel="Size limit"
      getAriaValueText={(_, v) => formatKbLabel(KB_STOPS[v]!)}
      onValueChange={(v) => onChange(at(v))}
      onValueCommitted={(v, details) =>
        onCommit(at(v), details.reason === "keyboard" ? "keyboard" : "pointer")
      }
    />
  );
}
