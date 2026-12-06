import { useEffect, useState } from "react";

/** Minimal hash router (no dependencies; hash routes survive reloads). */
export function useHashRoute(): string {
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const onChange = () => setHash(window.location.hash);
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return hash;
}

export function navigate(to: string): void {
  window.location.hash = to;
}
