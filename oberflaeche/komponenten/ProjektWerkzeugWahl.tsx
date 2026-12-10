// Agenten-Seite: welche Projekt-Werkzeuge der Agent in Projekt-Chats bekommt – je Werkzeug ein Haken, dazu
// die Beschreibung, wie das Modell sie bekommt (E-114: nichts Verborgenes).
import { useEffect, useState } from "react";
import type { WerkzeugBeschreibung } from "../../gemeinsam/projekt.ts";
import * as api from "../api.ts";

interface Eigenschaften {
  gewaehlt: string[];
  aendere: (werkzeuge: string[]) => void;
}

export function ProjektWerkzeugWahl({ gewaehlt, aendere }: Eigenschaften) {
  const [werkzeuge, setWerkzeuge] = useState<WerkzeugBeschreibung[] | null>(null);
  const [fehler, setFehler] = useState<string | null>(null);

  useEffect(() => {
    api.holeProjektWerkzeuge().then(setWerkzeuge).catch((e) => setFehler(e.message));
  }, []);

  return (
    <fieldset className="feld">
      <legend className="feld-titel">Projekt-Werkzeuge</legend>
      <span className="hinweis">
        Nur in Chats eines Projekts. Damit liest und pflegt der Agent das Projektgedächtnis – schreiben ohne Freigabe; jeder Aufruf steht im Chat. Den
        Projektkontext (Instructions des Projekts, PROJEKT.md) bekommt er im Projekt immer, auch ohne Werkzeuge.
      </span>
      {fehler && <span className="fehler-text">{fehler}</span>}
      {werkzeuge?.map((w) => (
        <label key={w.name} className="haken">
          <input
            type="checkbox"
            checked={gewaehlt.includes(w.name)}
            onChange={(e) => aendere(e.target.checked ? [...gewaehlt, w.name] : gewaehlt.filter((n) => n !== w.name))}
          />
          <code>{w.name}</code>
          <span className="hinweis unter-haken">{w.beschreibung}</span>
        </label>
      ))}
    </fieldset>
  );
}
