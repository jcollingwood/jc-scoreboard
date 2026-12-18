import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";
import { getSharedDb } from "./db/games";
import { runBootMigration } from "./db/migrate";

// Async bootstrap step (game-templates PLAN §3): the one-time legacy
// quick-picks migration is awaited before the first render. runBootMigration
// never throws — a throwing migration is caught + logged inside it so the app
// still renders (no brick); the settings row remains and the idempotent
// migration retries on the next boot. StrictMode's double-mount is safe for
// the same idempotency reason: the migration runs once here, not per mount.
void runBootMigration(getSharedDb()).then(() => {
  createRoot(document.getElementById("root") as HTMLElement).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});

// PWA: register the service worker in production builds only. The dev server
// serves unhashed modules that must never be SW-cached (see public/sw.js).
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    // updateViaCache:"none" — always fetch sw.js from the network on update
    // checks, so a stale copy can never win even if an intermediary caches it.
    void navigator.serviceWorker
      .register("/sw.js", { updateViaCache: "none" })
      .then((reg) => {
        // Actively check for a new SW on every visit. Browsers may postpone
        // their own update check indefinitely, leaving devices on the previous
        // build's caches (stale unhashed assets, unpruned generations — D-20).
        void reg.update();
      });
  });
  // Re-check whenever the app returns to the foreground — the returning-
  // device flow a redeploy needs to reach promptly. update() is cheap when
  // nothing changed (the server sends no-cache + ETag → a 304).
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      void navigator.serviceWorker
        .getRegistration()
        .then((reg) => reg?.update());
    }
  });
}