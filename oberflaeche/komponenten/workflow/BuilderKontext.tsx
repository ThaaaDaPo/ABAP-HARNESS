// Was alle Teile des Builders brauchen (Eigenschaften-Panel, Formulare): die Definition im Entwurf, die
// Umgebung (Agenten, Modelle) und Änderungsfunktionen. Über einen React-Kontext, damit nicht jede
// Komponente alles durchreichen muss.
import { createContext, useContext } from "react";
import type { BuilderUmgebung, Knoten, WorkflowDefinition } from "../../../gemeinsam/workflow/typen.ts";

export interface BuilderWerkzeug {
  definition: WorkflowDefinition;
  umgebung: BuilderUmgebung;
  aendere(aenderung: (d: WorkflowDefinition) => WorkflowDefinition): void;
  aendereKnoten(id: string, aenderung: (k: Knoten) => Knoten): void;
}

export const BuilderKontext = createContext<BuilderWerkzeug | null>(null);

export function useBuilder(): BuilderWerkzeug {
  const werkzeug = useContext(BuilderKontext);
  if (!werkzeug) throw new Error("useBuilder außerhalb des Builders");
  return werkzeug;
}
