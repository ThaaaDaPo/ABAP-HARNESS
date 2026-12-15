// Der Einrichter (E-174): eingebauter Agent, mit dem David im Chat Skills, Instructions, Agenten und geplante
// Aufgaben anlegt und ändert. Er ändert die Konfiguration der App – deshalb darf ihn nur David selbst
// ansprechen: kein Orchestrator, kein Workflow, kein Zeitplan und nicht der Sprachassistent. Seine Werkzeuge
// gibt es nur in einem Chat, den David selbst führt (server/einrichter/).

export const einrichterId = "einrichter";

/** Unter diesem Schlüssel stehen die Regeln seiner Werkzeuge (kein MCP-Server darf so heißen) */
export const einrichtungServer = "einrichtung";

export const einrichtungsWerkzeuge = ["einrichtung_lesen", "skill_speichern", "instruction_speichern", "agent_speichern", "geplante_aufgabe_speichern"] as const;

/** Ändern nichts – voreingestellt „Erlauben“; alles andere „Freigabe nötig“ */
export const nurLesendeEinrichtung: readonly string[] = ["einrichtung_lesen"];

/** Agenten, die nur David direkt im Chat ansprechen darf – nie ein anderer Agent, ein Workflow oder ein Zeitplan */
export function nurDirekt(agentId: string): boolean {
  return agentId === einrichterId;
}
