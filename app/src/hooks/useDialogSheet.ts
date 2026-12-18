import { useEffect, useRef, useState, type RefObject } from "react";

/** Bottom-sheet mechanics (D-18), shared by every sheet in the app:
 * mount closed → `.open` two frames later (slide-in transition), 260ms
 * deferred unmount so the slide-out plays, Escape closes, Tab/Shift+Tab
 * trap inside the dialog, focus returns to the opener on close. The open
 * token re-triggers the slide-in when a reopen lands inside the
 * close-unmount window (the sheet is still mounted, so `mounted` alone
 * would not re-run it). */
export interface DialogSheet {
  mounted: boolean;
  open: boolean;
  token: number;
  sheetRef: RefObject<HTMLElement | null>;
  openSheet: (opener?: HTMLElement | null) => void;
  closeSheet: () => void;
}

export function useDialogSheet(): DialogSheet {
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  // Bumped on EVERY open — see the interface comment above.
  const [token, setToken] = useState(0);
  const sheetRef = useRef<HTMLElement | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const closeTimer = useRef<number | undefined>(undefined);

  // Slide-in: the sheet mounts with its closed transform; add `.open` two
  // frames later so the transition has a starting style to animate from
  // (same mechanics as the adjustment sheet, D-18).
  useEffect(() => {
    if (!mounted) return;
    let inner = 0;
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => setOpen(true));
    });
    return () => {
      cancelAnimationFrame(outer);
      cancelAnimationFrame(inner);
    };
  }, [mounted, token]);

  // Clear any pending close-unmount when the screen goes away.
  useEffect(() => () => window.clearTimeout(closeTimer.current), []);

  // Escape closes the sheet; Tab is trapped inside it while open (an
  // aria-modal dialog must not leak focus — same handling as the
  // adjustment sheet in GameScreen).
  useEffect(() => {
    if (!mounted) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        closeSheet();
        return;
      }
      if (event.key !== "Tab") return;
      const sheet = sheetRef.current;
      if (!sheet) return;
      const focusables = Array.from(
        sheet.querySelectorAll<HTMLElement>(
          'button, input, [tabindex]:not([tabindex="-1"])',
        ),
      ).filter(
        (el) => !el.hasAttribute("disabled") && el.offsetParent !== null,
      );
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (!first || !last) return;
      const active = document.activeElement;
      if (!sheet.contains(active)) {
        // Focus escaped the dialog — pull it back in.
        event.preventDefault();
        first.focus();
        return;
      }
      if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // Same dep shape as the pre-extraction inline effect; closeSheet only
    // touches setters/refs, so the stale closure is harmless.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mounted]);

  function openSheet(opener?: HTMLElement | null) {
    openerRef.current = opener ?? null;
    window.clearTimeout(closeTimer.current);
    setToken((value) => value + 1);
    setMounted(true);
  }

  /** Close: slide out, then unmount once the transition has played; focus
   * returns to the element that opened the dialog. */
  function closeSheet() {
    setOpen(false);
    window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(
      () => setMounted(false),
      260, // just over --motion-base (240ms)
    );
    openerRef.current?.focus();
    openerRef.current = null;
  }

  return { mounted, open, token, sheetRef, openSheet, closeSheet };
}
