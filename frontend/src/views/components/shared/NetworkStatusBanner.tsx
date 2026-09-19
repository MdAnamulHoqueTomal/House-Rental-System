import { useSyncExternalStore } from "react";

function subscribe(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

function getSnapshot() {
  return navigator.onLine;
}

/** Global, non-blocking connectivity notice used by every route. */
export function NetworkStatusBanner() {
  const isOnline = useSyncExternalStore(subscribe, getSnapshot, () => true);
  if (isOnline) return null;

  return (
    <div
      className="fixed inset-x-0 top-0 z-[100] bg-[var(--color-primary)] px-4 py-2 text-center text-xs tracking-wide text-white shadow-lg"
      role="status"
      aria-live="polite"
    >
      You are offline. Existing content remains available; new requests will resume when your connection returns.
    </div>
  );
}
