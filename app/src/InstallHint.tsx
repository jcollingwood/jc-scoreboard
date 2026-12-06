import { useState } from "react";

const DISMISS_KEY = "jc-install-hint-dismissed";

/** True when running as an installed PWA (home screen / standalone). */
function isStandalone(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/** Brief, dismissable install-to-home-screen guidance (PLAN PWA AC).
 * Hidden once installed (standalone) or once dismissed (remembered in
 * localStorage, which itself survives offline). */
export function InstallHint() {
  const [dismissed, setDismissed] = useState(() => {
    if (isStandalone()) return true;
    try {
      return localStorage.getItem(DISMISS_KEY) === "1";
    } catch {
      return false;
    }
  });

  if (dismissed) return null;

  function dismiss() {
    try {
      localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      // Private mode etc.: hide for this session only.
    }
    setDismissed(true);
  }

  return (
    <aside className="install-hint" data-testid="install-hint" role="note">
      <span>
        Install this app: open your browser menu and choose “Add to Home
        Screen”.
      </span>
      <button
        data-testid="dismiss-install-hint"
        aria-label="Dismiss install hint"
        onClick={dismiss}
      >
        ✕
      </button>
    </aside>
  );
}