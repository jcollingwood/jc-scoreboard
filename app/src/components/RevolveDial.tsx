import { useRef } from "react";

import { advanceSpin, posOf, snapSpin, thetaOf, PER_TURN } from "../domain/revolve";

/**
 * RevolveDial (D-29) — fully-revolvable 360° odometer dial for the composed
 * scoring sheet. Ported from the approved prototype
 * (docs/features/batch-scoring/design/05-odometer.html).
 *
 * Drag is RELATIVE: each pointer move contributes its angular delta (CW =
 * add, CCW = subtract) to a float accumulator; the draft value is the integer
 * snap of the accumulator. Spin direction IS the sign — no direction segment.
 * The draft is UNBOUNDED (D-29); the only gate is the D-26/D-28 below-zero
 * floor at COMMIT, owned by GameScreen.applyDelta — this component never
 * touches scores itself, it emits the draft value via onChange.
 *
 * Geometry: viewBox 240, θ clockwise from 12 o'clock, one lap = PER_TURN
 * points (odometer accumulation past 12 o'clock). The progress arc shows the
 * WITHIN-LAP position; completed laps render as a full ring. Scaling is
 * size-independent because the pointer math divides by the rendered rect
 * width (210px portrait / 180px landscape — D-28 sizes). Pointer-only by
 * design (accepted inherited limitation, D-29 — same as the picker it
 * replaces); keyboard spin is out of scope.
 */

const CX = 120;
const CY = 120;
const R = 92;

const rad = (d: number) => (d * Math.PI) / 180;
const pt = (theta: number, r: number): [number, number] => [
  CX + r * Math.sin(rad(theta)),
  CY - r * Math.cos(rad(theta)),
];

const TOP = `M ${CX} ${CY - R}`;

/** Arc from angle a0 to a1; sweep 1 = clockwise, 0 = counter-clockwise. */
function arcSpan(a0: number, a1: number, sweep: 0 | 1): string {
  const [x0, y0] = pt(a0, R);
  const [x1, y1] = pt(a1, R);
  const span = sweep ? (a1 - a0 + 360) % 360 : (a0 - a1 + 360) % 360;
  if (span < 1) return "";
  const large = span > 180 ? 1 : 0;
  return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${R} ${R} 0 ${large} ${sweep} ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}

/** Full ring as two half-arcs — the completed-lap rendering. */
function fullCircle(sweep: 0 | 1): string {
  return `${TOP} A ${R} ${R} 0 0 ${sweep} ${CX} ${CY + R} A ${R} ${R} 0 0 ${sweep} ${CX} ${CY - R}`;
}

/** PER_TURN ticks (major every 5) — static markup, computed once. */
const TICKS = Array.from({ length: PER_TURN }, (_, i) => {
  const t = thetaOf(i);
  const major = i % 5 === 0;
  const [x1, y1] = pt(t, major ? 106 : 109);
  const [x2, y2] = pt(t, 116);
  return { x1, y1, x2, y2, major };
});

/** Signed display glyph — Unicode minus (−) for negatives, as designed. */
const sgn = (v: number) => `${v > 0 ? "+" : "−"}${Math.abs(v)}`;

export function RevolveDial({
  value,
  onChange,
  playerName,
}: {
  value: number;
  onChange: (value: number) => void;
  playerName: string;
}) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragging = useRef(false);
  // Float accumulator (unbounded — D-29): lets sub-tick moves stack; the
  // committed value is the integer snap. Re-synced with `value` on grab, so
  // chip/stepper input mid-session never leaves the accumulator stale.
  const dragAcc = useRef(0);
  const lastA = useRef(0);

  /** Pointer position → angle from the dial centre (deg; screen coords,
   *  0 at 12 o'clock, clockwise positive). */
  function pointerAngle(e: { clientX: number; clientY: number }): number {
    const dial = svgRef.current;
    if (!dial) return 0;
    const rect = dial.getBoundingClientRect();
    const cx = rect.left + CX * (rect.width / 240);
    const cy = rect.top + CY * (rect.height / 240);
    return (Math.atan2(e.clientY - cy, e.clientX - cx) * 180) / Math.PI;
  }

  const pos = posOf(value);
  const theta = thetaOf(pos);
  const [hx, hy] = pt(theta, R);
  const color = value < 0 ? "var(--color-danger)" : "var(--color-accent)";
  const progress =
    value === 0
      ? ""
      : pos === 0
        ? fullCircle(value > 0 ? 1 : 0) // completed lap(s)
        : value > 0
          ? arcSpan(0, theta, 1)
          : arcSpan(0, theta, 0);

  return (
    <div
      className={`revolve${value < 0 ? " neg" : ""}${value === 0 ? " zero" : ""}`}
    >
      <div className="dialwrap">
        <svg
          ref={svgRef}
          className="dial"
          viewBox="0 0 240 240"
          role="slider"
          aria-label={`Score change for ${playerName} — spin clockwise to add, counterclockwise to subtract`}
          aria-valuenow={value}
          aria-valuetext={value === 0 ? "0" : sgn(value)}
          onPointerDown={(e) => {
            dragging.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            dragAcc.current = value;
            lastA.current = pointerAngle(e);
          }}
          onPointerMove={(e) => {
            if (!dragging.current) return;
            const a = pointerAngle(e);
            dragAcc.current = advanceSpin(dragAcc.current, a - lastA.current);
            lastA.current = a;
            const nv = snapSpin(dragAcc.current);
            if (nv !== value) onChange(nv);
          }}
          onPointerUp={() => {
            dragging.current = false;
          }}
          onPointerCancel={() => {
            dragging.current = false;
          }}
        >
          {/* Hit area: pointer events anywhere on the dial space spin. */}
          <circle cx="120" cy="120" r="118" fill="transparent" pointerEvents="all" />
          <g>
            {TICKS.map((t, i) => (
              <line
                key={i}
                x1={t.x1.toFixed(2)}
                y1={t.y1.toFixed(2)}
                x2={t.x2.toFixed(2)}
                y2={t.y2.toFixed(2)}
                stroke={t.major ? "var(--color-text)" : "var(--color-text-muted)"}
                strokeWidth={t.major ? 3 : 2}
                strokeLinecap="round"
                opacity={t.major ? 1 : 0.6}
              />
            ))}
          </g>
          <path
            d={fullCircle(1)}
            fill="none"
            stroke="var(--dial-track)"
            strokeWidth="12"
            strokeLinecap="round"
          />
          <path
            d={progress}
            fill="none"
            stroke={color}
            strokeWidth="12"
            strokeLinecap="round"
          />
          <g transform={`translate(${hx.toFixed(2)} ${hy.toFixed(2)})`}>
            <circle r="24" fill="var(--color-surface)" stroke="var(--color-border)" strokeWidth="2.5" />
            <circle r="5" fill={color} />
          </g>
        </svg>
        <div className="dial-readout">{value === 0 ? "0" : sgn(value)}</div>
        <div className="dial-sub" aria-hidden="true">
          {value === 0 ? "spin to score" : ""}
        </div>
      </div>
    </div>
  );
}