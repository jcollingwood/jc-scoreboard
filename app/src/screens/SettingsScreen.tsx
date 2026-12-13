import { useEffect, useState } from "react";

import { navigate } from "../router";
import { settingsRepo } from "../state/repos";
import { QUICK_PICK_INCREMENT_DEFAULTS } from "../domain/quickPick";
import { PickSelector } from "../components/PickSelector";

/** Settings screen (PLAN §3): model configuration form — one self-contained
 * card per setting, each loading and persisting its own value. */
export default function SettingsScreen() {
  // Stored app-level picks, loaded ONCE on mount. null until the read lands —
  // gating on it (like NewGameScreen) so a tap before load can't persist a
  // set derived from stale defaults over the stored value.
  const [picks, setPicks] = useState<number[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    void settingsRepo.getQuickPicks().then((values) => {
      if (!cancelled) setPicks(values);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  /** Persist on EVERY change — no Save/Cancel (per-tap persistence means no
   * lost edits, unlike the old edit-mode text flow). */
  function updatePicks(values: number[]): void {
    setPicks(values);
    void settingsRepo.setQuickPicks(values);
  }

  if (picks === null) return <main className="screen">Loading…</main>;

  // candidates = union of stored value and defaults, so a previously chosen
  // custom pick keeps its toggle button.
  const candidates = Array.from(
    new Set([...picks, ...QUICK_PICK_INCREMENT_DEFAULTS]),
  );

  return (
    <main className="screen">
      <button data-testid="back-button" className="back" onClick={() => navigate("/")}>
        ← Games
      </button>
      <h1>Settings</h1>
      <section className="card" data-testid="settings-picks-card" aria-label="Default quick picks">
        <PickSelector label="Default quick picks" value={picks} onChange={updatePicks} candidates={candidates} />
      </section>
    </main>
  );
}
