// Die Regeln der eingebauten Werkzeuge (E-162) anwenden: Verbotene bekommt der Agent gar nicht erst, die
// übrigen laufen durch das Gateway – mit Freigabe warten sie auf David, mit „melden“ landen sie im Postfach.
// Alle anderen Werkzeuge der Sitzung (agent_beauftragen, workflow_starten …) bleiben, wie sie sind.
import { eingebautServer, istEingebaut } from "../../gemeinsam/eingebaut.ts";
import type { PlattformTool } from "../postfach/plattform-tools.ts";
import type { ToolGateway } from "./gateway.ts";

export function mitRegeln(tools: PlattformTool[], gateway: ToolGateway): PlattformTool[] {
  return tools.flatMap((tool) => {
    if (!istEingebaut(tool.name)) return [tool];
    const adresse = { server: eingebautServer, tool: tool.name };
    if (gateway.regel(adresse) === "verbieten") return [];
    return [
      {
        ...tool,
        async fuehreAus(argumente) {
          const entscheidung = await gateway.vorAufruf(adresse, argumente);
          if (!entscheidung.ausfuehren) return entscheidung.grund;
          const ergebnis = await tool.fuehreAus(argumente);
          gateway.nachAufruf(adresse, argumente, ergebnis);
          return ergebnis;
        },
      },
    ];
  });
}
