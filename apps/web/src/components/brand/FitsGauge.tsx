import { computeGaugeScale, type GaugeState } from "../../lib/gauge";

export interface FitsGaugeProps {
  /** Lower limit in bytes, if the form has one. */
  lo?: number | undefined;
  /** Upper limit in bytes. */
  hi: number;
  /** The saved file's size in bytes; omitted before a file exists. */
  at?: number | undefined;
  /** The figure printed above the pin, e.g. "47.2 KB". */
  atText?: string | undefined;
  state: GaugeState;
  /** Plain-words summary, e.g. "47.2 KB. Your limit is under 50 KB." */
  label: string;
  loText?: string | undefined;
  hiText: string;
  /** Where the marker comes from (bytes), for the one fit motion. Omit under reduced motion. */
  from?: number | undefined;
}

/**
 * The size meter: a read-only rail with a pin at the file's size, its figure above the pin, and the
 * limits as ticks with their numbers below. No round thumb, so it never reads as a slider. SVG with
 * percentage attributes, so it renders on the server without a style attribute (CSP). Limit ticks are
 * drawn above the pin so a limit is never hidden.
 */
export function FitsGauge({
  lo,
  hi,
  at,
  atText,
  state,
  label,
  loText,
  hiText,
  from,
}: FitsGaugeProps) {
  const g = computeGaugeScale({ lo, hi, at });
  const start =
    from === undefined ? undefined : computeGaugeScale({ hi, at: from }).at;
  const pct = (n: number) => `${n}%`;
  const fits = state === "fits" || state === "pending";
  return (
    <svg
      className="gauge block h-[72px] w-full"
      data-state={state}
      role="img"
      aria-label={label}
    >
      <rect className="g-rail" x="0" y="30" width="100%" height="13" rx="6.5" />
      <rect
        className="g-band"
        x={pct(g.lo)}
        y="31.5"
        width={pct(g.hi - g.lo)}
        height="10"
        rx="2"
      />
      {g.offScale && (
        <svg x="100%" y="32.5" overflow="visible">
          <path className="g-off" d="M-9 0l5 4-5 4z" />
        </svg>
      )}
      {g.at !== undefined && (
        <svg x={pct(g.at)} y="0" overflow="visible">
          {start !== undefined && start !== g.at && (
            // SMIL rather than CSS: the position is an attribute, and nothing inline is needed.
            <animate
              attributeName="x"
              from={pct(start)}
              to={pct(g.at)}
              dur="420ms"
              calcMode="spline"
              keyTimes="0;1"
              keySplines="0.16 0.84 0.24 1"
              fill="freeze"
            />
          )}
          {atText && (
            <text
              className="g-at"
              x="0"
              y="11"
              textAnchor={g.at < 12 ? "start" : g.at > 88 ? "end" : "middle"}
              dx={g.at < 12 ? -4 : g.at > 88 ? 4 : 0}
              aria-hidden="true"
            >
              {atText}
            </text>
          )}
          <rect className="g-needle" x="-1" y="20" width="2" height="27" />
          {/* The head's shape carries the state without colour: a pin when it fits, a diamond when not. */}
          {fits ? (
            <path className="g-mark" d="M-6.5 15h13L0 24z" />
          ) : (
            <path className="g-mark" d="M0 13.5l6 6-6 6-6-6z" />
          )}
        </svg>
      )}
      {lo !== undefined && (
        <rect
          className="g-tick"
          x={pct(g.lo)}
          y="26"
          width="2"
          height="24"
          rx="1"
          transform="translate(-1 0)"
        />
      )}
      <rect
        className="g-tick"
        x={pct(g.hi)}
        y="26"
        width="2"
        height="24"
        rx="1"
        transform="translate(-1 0)"
      />
      {lo !== undefined && loText && (
        <text
          x={pct(g.lo)}
          y="66"
          textAnchor={g.lo < 8 ? "start" : "middle"}
          aria-hidden="true"
        >
          {loText}
        </text>
      )}
      <text x={pct(g.hi)} y="66" textAnchor="middle" aria-hidden="true">
        {hiText}
      </text>
    </svg>
  );
}
