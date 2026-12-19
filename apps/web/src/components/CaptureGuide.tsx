import type { CaptureGuide as Guide } from "@tools/image/guide";
import { cn } from "cn";
import { formatEyeLabel } from "../lib/guide-caption";

/**
 * The framing guide drawn over the camera view and the captured photo: SVG in the saved photo's own
 * pixels, so it lines up with the crop, and one label. Nothing here reads the video. Every line is
 * light with a dark halo, so it shows on any background.
 */
export function CaptureGuide({
  guide,
  width,
  height,
}: {
  guide: Guide;
  width: number;
  height: number;
}) {
  const halo =
    "fill-none stroke-image-scrim/70 [stroke-width:3.5] [vector-effect:non-scaling-stroke]";
  const line =
    "fill-none stroke-on-image [stroke-width:1.75] [vector-effect:non-scaling-stroke]";
  const eyeLine =
    guide.eyeBand && (guide.eyeBand.top + guide.eyeBand.bottom) / 2;
  return (
    <>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="pointer-events-none absolute inset-0 size-full"
        aria-hidden="true"
      >
        <line
          x1={width / 2}
          x2={width / 2}
          y1={0}
          y2={height}
          className="stroke-on-image/50 [stroke-dasharray:4_6] [stroke-width:1] [vector-effect:non-scaling-stroke]"
        />
        {guide.eyeBand && (
          <>
            <rect
              x={0}
              width={width}
              y={guide.eyeBand.top * height}
              height={(guide.eyeBand.bottom - guide.eyeBand.top) * height}
              className="fill-on-image/15"
            />
            {[guide.eyeBand.top, guide.eyeBand.bottom].map((y) => (
              <g key={y}>
                <line
                  x1={0}
                  x2={width}
                  y1={y * height}
                  y2={y * height}
                  className={halo}
                />
                <line
                  x1={0}
                  x2={width}
                  y1={y * height}
                  y2={y * height}
                  // Dashed while its figures are not checked against the source.
                  className={cn(
                    line,
                    !guide.eyeBand?.checked && "[stroke-dasharray:6_4]",
                  )}
                />
              </g>
            ))}
          </>
        )}
        {guide.heads.map((o, i) => (
          <g key={i}>
            <ellipse
              cx={o.cx * width}
              cy={o.cy * height}
              rx={o.rx * width}
              ry={o.ry * height}
              className={halo}
            />
            <ellipse
              cx={o.cx * width}
              cy={o.cy * height}
              rx={o.rx * width}
              ry={o.ry * height}
              className={line}
            />
          </g>
        ))}
      </svg>
      {eyeLine !== null && (
        <span
          className="pointer-events-none absolute left-2 -translate-y-1/2 rounded-xs bg-image-scrim px-1.5 py-0.5 text-xs font-semibold text-on-image"
          // Client-only (the camera renders after a tap), so the CSP's style-src is not involved.
          style={{ top: `${eyeLine * 100}%` }}
        >
          {formatEyeLabel(guide)}
        </span>
      )}
    </>
  );
}
