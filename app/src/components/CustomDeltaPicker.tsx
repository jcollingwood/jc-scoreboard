import { useRef, useState } from "react";

/**
 * CustomDeltaPicker (D-27, flattened by D-28) — rotary dial for arbitrary
 * add/subtract deltas.
 *
 * Ported from the approved design docs/design/explore/custom-delta/02-dial.html
 * and the scoring-flow flat sheet (docs/features/scoring-flow/design/
 * 01-flat-sheet.html). A direction segment (+ Add / − Subtract) plus a 270°
 * rotary dial (1–100) with a signed readout in the centre. Emits ONE signed
 * delta via onApply; GameScreen routes it through applyDelta, which owns the
 * D-26/D-28 clamp gate — this component never touches scores itself.
 *
 * D-28: the picker renders AUTOMATICALLY in the adjustment sheet of a
 * custom-delta game (no "+/−" chip tap) and has no Cancel button — Done in
 * the sheet head closes it (prototype control inventory).
 *
 * The dial is a plain <svg role="slider"> driven by pointer events. Scaling
 * (portrait 210px / landscape 180px) works because the pointer math divides
 * by the rendered rect width, so the angle→value mapping is size-independent.
 */

const CX = 120;
const CY = 120;
const R = 92;
const TH0 = -135; // start angle (deg; 0 = 12 o'clock, clockwise positive)
const SWEEP = 270; // total sweep (deg) — a 3/4 ring with a bottom gap

const rad = (d: number) => (d * Math.PI) / 180;
const pt = (theta: number, r: number): [number, number] => [
  CX + r * Math.sin(rad(theta)),
  CY - r * Math.cos(rad(theta)),
];
const thetaOf = (v: number) => TH0 + (v / 100) * SWEEP; // v in 0..100

function arc(r: number, a0: number, a1: number) {
  const [x0, y0] = pt(a0, r);
  const [x1, y1] = pt(a1, r);
  const large = a1 - a0 > 180 ? 1 : 0;
  return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}

// 21 ticks (0..100 step 5); every 25th is a major tick.
const TICKS = Array.from({ length: 21 }, (_, i) => i * 5);

export function CustomDeltaPicker({
  playerName,
  disabled,
  onApply,
}: {
  playerName: string;
  disabled?: boolean;
  onApply: (delta: number) => void;
}) {
  const [dir, setDir] = useState<1 | -1>(1);
  const [amount, setAmount] = useState(1);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragging = useRef(false);

  const sign = dir > 0 ? "+" : "−";
  const color = dir > 0 ? "var(--color-accent)" : "var(--color-danger)";
  const theta = thetaOf(amount);
  const [hx, hy] = pt(theta, R);

  /** Pointer position → dial value. Angle from the dial centre; taps/drags in
   * the bottom gap snap to the nearest end. Clamped to 1..100. */
  function valueFromEvent(e: { clientX: number; clientY: number }): number {
    const dial = svgRef.current;
    if (!dial) return amount;
    const rect = dial.getBoundingClientRect();
    const dx = e.clientX - rect.left - CX * (rect.width / 240);
    const dy = e.clientY - rect.top - CY * (rect.height / 240);
    let deg = (Math.atan2(dx, -dy) * 180) / Math.PI; // -180..180, 0 at 12 o'clock
    if (deg > 135 && deg <= 180) deg = 135; // bottom gap → nearest end
    if (deg < -135 && deg >= -180) deg = -135;
    deg = Math.max(TH0, Math.min(TH0 + SWEEP, deg));
    return Math.max(1, Math.min(100, Math.round(((deg - TH0) / SWEEP) * 100)));
  }

  return (
    <div className={`delta-picker${dir < 0 ? " neg" : ""}`}>
      <div className="seg" role="group" aria-label="Direction">
        <button
          type="button"
          data-testid="delta-dir-add"
          className={`seg-btn${dir > 0 ? " sel" : ""}`}
          aria-pressed={dir > 0}
          onClick={() => setDir(1)}
        >
          + Add
        </button>
        <button
          type="button"
          data-testid="delta-dir-sub"
          className={`seg-btn${dir < 0 ? " sel" : ""}`}
          aria-pressed={dir < 0}
          onClick={() => setDir(-1)}
        >
          − Subtract
        </button>
      </div>

      <div className="dialwrap">
        <svg
          ref={svgRef}
          className="dial"
          width="240"
          height="240"
          viewBox="0 0 240 240"
          role="slider"
          aria-label={`Amount, 1 to 100, for ${playerName}`}
          aria-valuemin={1}
          aria-valuemax={100}
          aria-valuenow={amount}
          onPointerDown={(e) => {
            dragging.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            setAmount(valueFromEvent(e));
          }}
          onPointerMove={(e) => {
            if (!dragging.current) return;
            setAmount(valueFromEvent(e));
          }}
          onPointerUp={() => {
            dragging.current = false;
          }}
          onPointerCancel={() => {
            dragging.current = false;
          }}
        >
          {/* Hit area: taps on empty dial space still set a value. */}
          <circle cx="120" cy="120" r="118" fill="transparent" pointerEvents="all" />
          <g>
            {TICKS.map((v) => {
              const t = thetaOf(v);
              const major = v % 25 === 0;
              const [x1, y1] = pt(t, major ? 106 : 109);
              const [x2, y2] = pt(t, 116);
              return (
                <line
                  key={v}
                  x1={x1.toFixed(2)}
                  y1={y1.toFixed(2)}
                  x2={x2.toFixed(2)}
                  y2={y2.toFixed(2)}
                  stroke={major ? "var(--color-text)" : "var(--color-text-muted)"}
                  strokeWidth={major ? 3 : 2}
                  strokeLinecap="round"
                  opacity={major ? 1 : 0.6}
                />
              );
            })}
          </g>
          <path
            d={arc(R, TH0, TH0 + SWEEP)}
            fill="none"
            stroke="var(--dial-track)"
            strokeWidth="12"
            strokeLinecap="round"
          />
          <path
            d={amount > 0 ? arc(R, TH0, theta) : ""}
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
        <div className="dial-readout">{`${sign}${amount}`}</div>
      </div>
      <p className="dial-hint">Drag the handle, or tap the ring</p>

      <div className="delta-actions">
        <button
          type="button"
          data-testid="delta-apply"
          className="delta-apply"
          disabled={disabled}
          onClick={() => onApply(dir * amount)}
        >
          {`Apply ${sign}${amount}`}
        </button>
      </div>
    </div>
  );
}