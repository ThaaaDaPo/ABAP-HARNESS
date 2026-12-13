// Dateien zum Herunterladen schicken und hochgeladene (Base64) annehmen – für Export und Import.
import type { Response } from "express";
import { Fehler } from "../fehler.ts";

/** Datei zum Herunterladen; der Name auch mit Umlauten (RFC 5987) */
export function sendeDatei(antwort: Response, dateiname: string, daten: Buffer | string, typ: string): void {
  antwort.setHeader("Content-Type", typ);
  antwort.setHeader("Content-Disposition", `attachment; filename="${dateiname.replace(/[^\x20-\x7e]|"/g, "_")}"; filename*=UTF-8''${encodeURIComponent(dateiname)}`);
  antwort.send(daten);
}

export function base64(wert: unknown): Buffer {
  if (typeof wert !== "string") throw new Fehler(400, "Inhalt der Datei fehlt.");
  return Buffer.from(wert, "base64");
}
