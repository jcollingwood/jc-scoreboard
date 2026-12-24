import { useState } from "react";

import { parsePickValue } from "../domain/quickPick";

export interface PickSelectorProps {
  /** Accessible section label, e.g. "Quick picks" / "Default quick picks". */
  label: string;
  /** Currently selected values (deduped; any order — display is sorted). */
  value: number[];
  /** Called with the NEW FULL selection on every change (toggle or add).
   * The parent owns persistence/draft state; the component never writes. */
  onChange(values: number[]): void;
  /** Candidate toggle buttons offered. Default [1,5,10]. Rendered set =
   * sorted union(candidates, value) — a selected value ALWAYS has a button. */
  candidates?: readonly number[];
}

const DEFAULT_CANDIDATES: readonly number[] = [1, 5, 10];

/** Shared pick-selection control (PLAN §4): controlled value/onChange, zero
 * I/O — no repository access inside the component. Removal is toggle-off:
 * because the rendered set always includes every selected value there is no
 * separate remove control. */
export function PickSelector({
  label,
  value,
  onChange,
  candidates = DEFAULT_CANDIDATES,
}: PickSelectorProps) {
  const [addInput, setAddInput] = useState("");
  const [error, setError] = useState<string | null>(null);

  // Rendered set = sorted union(candidates, value), negatives first.
  const rendered = Array.from(new Set([...candidates, ...value])).sort(
    (a, b) => a - b,
  );
  const selectedSet = new Set(value);

  function toggle(candidate: number): void {
    if (selectedSet.has(candidate)) {
      // Never-empty invariant: the last remaining selection can't be removed.
      if (value.length <= 1) return;
      onChange(value.filter((v) => v !== candidate));
    } else {
      onChange([...value, candidate]);
    }
    setError(null);
  }

  function addCustom(): void {
    const parsed = parsePickValue(addInput);
    if (!parsed.ok) {
      // Invalid → inline cue, selection unchanged.
      setError(parsed.error);
      return;
    }
    setAddInput("");
    if (selectedSet.has(parsed.value)) return; // valid duplicate → silent no-op
    onChange([...value, parsed.value]);
    setError(null);
  }

  return (
    <div role="group" aria-label={label}>
      <p className="pick-label">{label}</p>
      <div className="pick-grid">
        {rendered.map((candidate) => {
          const selected = selectedSet.has(candidate);
          // Invariant enforced by disabling: the last remaining selection is
          // untoggleable (never-empty). There is no selection cap — the
          // approved game-config design (04) lets chips wrap freely.
          const disabled = selected && value.length <= 1;
          return (
            <button
              key={candidate}
              type="button"
              data-testid={`pick-toggle-${candidate}`}
              className={`pick-toggle${
                selected ? (candidate > 0 ? " positive" : " danger-filled") : ""
              }`}
              aria-pressed={selected}
              disabled={disabled}
              onClick={() => toggle(candidate)}
            >
              {candidate > 0 ? `+${candidate}` : candidate}
            </button>
          );
        })}
      </div>
      <div className="row">
        <input
          data-testid="pick-add-input"
          type="text"
          placeholder="e.g. -5 or 20"
          value={addInput}
          aria-label={`Custom ${label.toLowerCase()} value`}
          onChange={(event) => {
            setAddInput(event.target.value);
            if (error) setError(null);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") addCustom();
          }}
        />
        <button
          data-testid="pick-add-button"
          className="primary"
          onClick={addCustom}
        >
          Add
        </button>
      </div>
      {error && (
        <p data-testid="pick-error" role="alert" className="clamp-cue">
          {error}
        </p>
      )}
    </div>
  );
}
