// Bündelt häufige Aufrufe: Während ein Agent arbeitet, kommen viele Live-Hinweise kurz hintereinander
// (jeder Tool-Aufruf, jede Nachricht). Geladen wird höchstens alle `ms` Millisekunden einmal.
import { useEffect, useMemo, useRef } from "react";

export function useGebuendelt(aktion: () => void, ms = 300): () => void {
  const aktionRef = useRef(aktion);
  aktionRef.current = aktion;
  const uhr = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Beim Abbau die Uhr anhalten und vergessen – sonst nimmt der Hook (React baut im Entwicklungsmodus
  // zweimal auf) danach keinen Aufruf mehr an
  useEffect(
    () => () => {
      if (uhr.current) clearTimeout(uhr.current);
      uhr.current = null;
    },
    [],
  );
  return useMemo(
    () => () => {
      if (uhr.current) return;
      uhr.current = setTimeout(() => {
        uhr.current = null;
        aktionRef.current();
      }, ms);
    },
    [ms],
  );
}
