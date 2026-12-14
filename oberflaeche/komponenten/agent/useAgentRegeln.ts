// Die Regeln eines Agenten je Tool laden und setzen. Eine Änderung schreibt der Server sofort in die Datei des
// Agenten (regeln:) – unabhängig von „Speichern“ im Formular, und sie wirkt auch in laufenden Chats.
import { useEffect, useState } from "react";
import type { ServerRegeln, ToolRegel, Umgebung } from "../../../gemeinsam/typen.ts";
import * as api from "../../api.ts";

export function useAgentRegeln(agentId: string) {
  const [regeln, setRegeln] = useState<ServerRegeln[]>([]);
  const [beschaeftigt, setBeschaeftigt] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);

  useEffect(() => {
    api.holeRegelnDesAgenten(agentId).then(setRegeln).catch((e) => setFehler(e.message));
  }, [agentId]);

  /** tool "*" = Standardregel des Servers; regel "standard" = eigene Regel des Tools entfernen */
  async function setzeRegel(server: string, tool: string, regel: ToolRegel | "standard", umgebung: Umgebung = "chat") {
    setBeschaeftigt(true);
    setFehler(null);
    try {
      setRegeln(await api.setzeToolRegel(agentId, server, tool, regel, umgebung));
    } catch (e) {
      setFehler((e as Error).message);
    } finally {
      setBeschaeftigt(false);
    }
  }

  return { regeln, setzeRegel, beschaeftigt, fehler };
}
