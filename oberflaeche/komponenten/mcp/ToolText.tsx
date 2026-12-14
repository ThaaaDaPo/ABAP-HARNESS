// Name und Beschreibung eines Tools – gleich auf der MCP-Seite und bei den Regeln auf der Agenten-Seite.
import type { McpTool } from "../../../gemeinsam/typen.ts";

export function ToolText({ tool }: { tool: McpTool }) {
  return (
    <span className="tool-text">
      <span className="tool-name">
        {tool.name}
        {tool.nurLesend && (
          <span className="marke ok" title="Laut Server ändert dieses Tool nichts">
            lesend
          </span>
        )}
      </span>
      {tool.beschreibung && (
        <span className="tool-beschreibung" title={tool.beschreibung}>
          {tool.beschreibung}
        </span>
      )}
    </span>
  );
}
