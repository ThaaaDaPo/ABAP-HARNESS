// Liest Dateien aus einem ZIP-Archiv – nur so viel, wie für Office-Dokumente nötig ist (docx, xlsx,
// pptx, odt … sind ZIP-Archive mit XML darin). Ohne Zusatzpaket: Inhaltsverzeichnis am Ende des
// Archivs lesen, dann je Datei „gespeichert“ (0) oder „deflate“ (8) über node:zlib entpacken.
// ZIP64 und Verschlüsselung werden nicht unterstützt – das brauchen normale Office-Dateien nicht.
import zlib from "node:zlib";

export interface ZipEintrag {
  name: string;
  /** Entpackt den Inhalt */
  lies(): Buffer;
}

const endeSignatur = 0x06054b50;
const verzeichnisSignatur = 0x02014b50;
const kopfSignatur = 0x04034b50;
/** Mehr wird nicht entpackt – schützt vor „ZIP-Bomben“ */
const hoechstensEntpackt = 200 * 1024 * 1024;

export function istZip(daten: Buffer): boolean {
  return daten.length >= 4 && daten.readUInt32LE(0) === kopfSignatur;
}

export function leseZip(daten: Buffer): ZipEintrag[] {
  // Der Abschluss-Eintrag steht am Ende, ggf. gefolgt von einem Kommentar (höchstens 64 KB)
  let ende = -1;
  for (let i = daten.length - 22; i >= Math.max(0, daten.length - 22 - 65_535); i--) {
    if (daten.readUInt32LE(i) === endeSignatur) {
      ende = i;
      break;
    }
  }
  if (ende < 0) throw new Error("Kein gültiges ZIP-Archiv.");
  const anzahl = daten.readUInt16LE(ende + 10);
  let stelle = daten.readUInt32LE(ende + 16);

  const eintraege: ZipEintrag[] = [];
  let summe = 0;
  for (let i = 0; i < anzahl; i++) {
    if (daten.readUInt32LE(stelle) !== verzeichnisSignatur) throw new Error("ZIP-Inhaltsverzeichnis ist beschädigt.");
    const methode = daten.readUInt16LE(stelle + 10);
    const gepackt = daten.readUInt32LE(stelle + 20);
    const groesse = daten.readUInt32LE(stelle + 24);
    const namensLaenge = daten.readUInt16LE(stelle + 28);
    const extraLaenge = daten.readUInt16LE(stelle + 30);
    const kommentarLaenge = daten.readUInt16LE(stelle + 32);
    const kopf = daten.readUInt32LE(stelle + 42);
    const name = daten.subarray(stelle + 46, stelle + 46 + namensLaenge).toString("utf8");
    stelle += 46 + namensLaenge + extraLaenge + kommentarLaenge;
    summe += groesse;
    if (summe > hoechstensEntpackt) throw new Error("Das Archiv ist entpackt zu groß.");

    eintraege.push({
      name,
      lies() {
        if (daten.readUInt32LE(kopf) !== kopfSignatur) throw new Error(`ZIP-Eintrag ${name} ist beschädigt.`);
        const anfang = kopf + 30 + daten.readUInt16LE(kopf + 26) + daten.readUInt16LE(kopf + 28);
        const roh = daten.subarray(anfang, anfang + gepackt);
        if (methode === 0) return Buffer.from(roh);
        if (methode === 8) return zlib.inflateRawSync(roh, { maxOutputLength: Math.max(groesse, 1) });
        throw new Error(`ZIP-Eintrag ${name}: Packverfahren ${methode} wird nicht unterstützt.`);
      },
    });
  }
  return eintraege;
}
