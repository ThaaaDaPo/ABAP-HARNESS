// Einstieg: npm start
import path from "node:path";
import { adtOrdner, richteAdtEin } from "./adt/adt-einrichten.ts";
import { AenderungenDienst } from "./adt/aenderungen-dienst.ts";
import { ladeKonfiguration } from "./adt/adt-konfiguration.ts";
import { SsoAnmeldung } from "./adt/sso-anmeldung.ts";
import { richteStandardAgentenEin } from "./agenten/agenten-dienst.ts";
import { richteAgentenOrdnerEin } from "./agenten/agenten-ordner.ts";
import { uebernimmAgentenAusDatenbank } from "./agenten/aus-datenbank.ts";
import { ChatAuftraege } from "./beauftragung/chat-auftraege.ts";
import { ChatDienst } from "./chat/chat-dienst.ts";
import { oeffneDatenbank } from "./datenbank/datenbank.ts";
import { ladeEinstellungen } from "./einstellungen.ts";
import { erstelleHttpServer } from "./http/http-server.ts";
import { erstelleLaufzeit } from "./laufzeit/laufzeit.ts";
import { McpAufrufer } from "./mcp/mcp-aufrufer.ts";
import { leseVeralteteTools } from "./mcp/mcp-dienst.ts";
import { richteMcpEin } from "./mcp/server-liste.ts";
import { richteStellvertreterEin } from "./mcp/stellvertreter.ts";
import { uebernimmServerAusDatenbank } from "./mcp/uebernahme-aus-datenbank.ts";
import { PostfachDienst } from "./postfach/postfach-dienst.ts";
import { WorkflowDienst } from "./workflows/workflow-dienst.ts";
import { beispiele } from "./workflows/beispiel.ts";
import { richteOrdnerEin } from "./workflows/workflow-ordner.ts";
import { SprachDienst } from "./sprache/sprach-dienst.ts";
import { richteSprachAgentenEin } from "./sprache/sprach-agent.ts";
import { Zeitsteuerung } from "./zeitsteuerung/zeitsteuerung.ts";
import { ProjektDienst } from "./projekte/projekt-dienst.ts";
import { GeplantDienst } from "./geplant/geplant-dienst.ts";
import { richteOutlookEin } from "./outlook/outlook-einrichten.ts";
import { richteEinrichterEin } from "./einrichter/einrichter-agent.ts";
import { EinrichterDienst } from "./einrichter/einrichter-dienst.ts";

const einstellungen = ladeEinstellungen();
const db = oeffneDatenbank(einstellungen.datenOrdner);
// Eigene MCP-Server stehen in mcp.json (Format wie bei GitHub Copilot). Bis 2026-12-13 standen sie in der
// Datenbank: einmal übernehmen. Beim allerersten Start kommen die Stellvertreter hinein.
const mcpDatei = path.join(einstellungen.datenOrdner, "mcp.json");
uebernimmServerAusDatenbank(db, mcpDatei);
const stellvertreterRegeln = richteStellvertreterEin(db, mcpDatei);
richteMcpEin(mcpDatei);
// Agenten: Dateien *.agent.md im Ordner agents/ des Instructions-Ordners (E-145). Bis 2026-12-13 standen sie
// in der Datenbank – einmal übernehmen.
richteAgentenOrdnerEin(path.join(einstellungen.instructionsOrdner, "agents"));
uebernimmAgentenAusDatenbank(db, einstellungen.workflowOrdner);
// Danach, damit der Standard-Agent beim allerersten Start auch die Stellvertreter bekommt.
richteStandardAgentenEin(einstellungen, stellvertreterRegeln);
// Der Voice Agent wird immer mitgeliefert (Sprechen im Chat).
richteSprachAgentenEin();
// Der Einrichter ebenso: Skills, Instructions, Agenten und geplante Aufgaben im Chat anlegen (E-174).
richteEinrichterEin();
// ADT-MCP (mcp/adt/) als eingebauter Server; er bekommt keinen Agenten automatisch.
const adtSchluessel = await richteAdtEin(einstellungen);
// Outlook-MCP (mcp/outlook/): E-Mail, Kalender, Aufgaben über das klassische Outlook; ebenso eingebaut, ohne Agenten.
const outlookSchluessel = await richteOutlookEin(einstellungen);
// Tools der Server aus mcp.json im Hintergrund auslesen – ein langsamer Server hält den Start nicht auf.
void leseVeralteteTools(einstellungen.workspaceOrdner);
// Die SSO-Anmeldung am SAP-System gibt es einmal für alle ADT-MCP-Prozesse.
const sso = new SsoAnmeldung(() => ladeKonfiguration(db), path.join(adtOrdner(einstellungen), "edge-profil"));
// Ruft MCP-Tools ohne Agent auf: in der Simulation und beim Freigeben im Postfach
const aufrufer = new McpAufrufer();
const laufzeit = await erstelleLaufzeit(einstellungen, aufrufer);
const chat = new ChatDienst(db, laufzeit, einstellungen);
const postfach = new PostfachDienst(db, chat, aufrufer);
// Workflows: Dateien im Workflow-Ordner, Läufe in der Datenbank, Start auch nach Zeitplan. Beim ersten
// Start entstehen die drei Beispiel-Workflows.
richteOrdnerEin(einstellungen.workflowOrdner, beispiele());
const workflows = new WorkflowDienst(db, einstellungen.workflowOrdner, chat, aufrufer);
// Orchestratoren im Chat: agent_beauftragen für Agenten, die andere beauftragen dürfen
const auftraege = new ChatAuftraege(db, chat);
const zeitsteuerung = new Zeitsteuerung(workflows.zeitplanQuelle());
// Vergleich und Rückgängig für Änderungen des ADT-MCP im Chat
const aenderungen = new AenderungenDienst(db, einstellungen, chat, aufrufer);
// Sprechen im Chat: Erkennung und Stimme lokal; fehlende Modelle lädt die App beim Start im Hintergrund.
const sprache = new SprachDienst(db, laufzeit, einstellungen, chat, postfach, auftraege);
sprache.ladeModelleImHintergrund();
// Projekte: Gedächtnis je Thema über Chats hinweg
const projekte = new ProjektDienst(db, einstellungen.workspaceOrdner, chat);
// Geplante Aufgaben: ein Prompt nach Zeitplan, jeder Lauf ein eigener Chat (eigene Zeitsteuerung)
const geplant = new GeplantDienst(db, chat);
// Werkzeuge des Einrichters – nur in Chats, die David selbst mit ihm führt
new EinrichterDienst(db, chat, geplant, einstellungen.instructionsOrdner);
const { app, vite } = await erstelleHttpServer(
  einstellungen,
  db,
  laufzeit,
  chat,
  postfach,
  { sso, schluessel: adtSchluessel, aenderungen },
  { schluessel: outlookSchluessel },
  workflows,
  sprache,
  projekte,
  geplant,
);

// Nur auf diesem Rechner erreichbar (127.0.0.1), nicht im Netzwerk.
const server = app.listen(einstellungen.port, "127.0.0.1", () => {
  console.log(`C.A.S.E läuft: http://localhost:${einstellungen.port}`);
  console.log(`Modus: ${laufzeit.name}   Workspace: ${einstellungen.workspaceOrdner}`);
  // Läufe, die beim Beenden liefen, sind unterbrochen (lassen sich fortsetzen); ihre offenen
  // Freigaben bleiben bestehen. Danach kommt dran, was im Chat noch in der Warteschlange lag.
  workflows.raeumeNachNeustartAuf();
  chat.starte();
  zeitsteuerung.starte();
  geplant.starteZeitsteuerung();
});
// Verbindungen länger offen halten als Nodes Standard (5 s): Die ADT-MCP-Prozesse rufen die App in
// Abständen von einigen Sekunden auf und gerieten sonst an eine gerade geschlossene Verbindung
// (erster ADT-Aufruf scheiterte, siehe mcp/gemeinsam/app-anfrage.ts). headersTimeout muss darüber liegen.
server.keepAliveTimeout = 65_000;
server.headersTimeout = 66_000;

async function herunterfahren() {
  console.log("\nFahre herunter …");
  server.close();
  zeitsteuerung.beende();
  geplant.beende();
  await sprache.beendeAlle();
  await chat.beenden();
  await aufrufer.schliesseAlle();
  await vite.close();
  db.close();
  process.exit(0);
}
process.on("SIGINT", herunterfahren);
process.on("SIGTERM", herunterfahren);
