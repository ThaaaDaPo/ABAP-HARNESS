// Liest Dateien aus einem ZIP-Archiv – nur so viel, wie für Office-Dokumente und importierte Skills nötig
// ist (docx, xlsx, pptx, odt … sind ZIP-Archive mit XML darin). Ohne Zusatzpaket: Inhaltsverzeichnis am
// Ende des Archivs lesen, dann je Datei „gespeichert“ (0) oder „deflate“ (8) über node:zlib entpacken.
// ZIP64 und Verschlüsselung werden nicht unterstützt – das brauchen normale Office-Dateien nicht.
// Für den Export von Skills schreibt schreibeZip ein Archiv.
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

/**
 * Packt Dateien in ein ZIP-Archiv (für den Export von Skills). Namen mit / für Unterordner. Gepackt wird
 * mit „deflate“ über node:zlib; die Prüfsumme liefert zlib.crc32. Kein ZIP64 – Skills sind klein.
 */
export function schreibeZip(dateien: { name: string; daten: Buffer }[]): Buffer {
  const teile: Buffer[] = [];
  const verzeichnis: Buffer[] = [];
  let stelle = 0;
  // Zeit als DOS-Datum: Export-Zeitpunkt für alle Dateien
  const jetzt = new Date();
  const dosZeit = (jetzt.getHours() << 11) | (jetzt.getMinutes() << 5) | Math.floor(jetzt.getSeconds() / 2);
  const dosDatum = ((jetzt.getFullYear() - 1980) << 9) | ((jetzt.getMonth() + 1) << 5) | jetzt.getDate();

  for (const datei of dateien) {
    const name = Buffer.from(datei.name, "utf8");
    const gepackt = zlib.deflateRawSync(datei.daten);
    const crc = zlib.crc32(datei.daten);
    // Bit 11: Name ist UTF-8 (Umlaute)
    const kopf = Buffer.alloc(30);
    kopf.writeUInt32LE(kopfSignatur, 0);
    kopf.writeUInt16LE(20, 4);
    kopf.writeUInt16LE(0x0800, 6);
    kopf.writeUInt16LE(8, 8);
    kopf.writeUInt16LE(dosZeit, 10);
    kopf.writeUInt16LE(dosDatum, 12);
    kopf.writeUInt32LE(crc, 14);
    kopf.writeUInt32LE(gepackt.length, 18);
    kopf.writeUInt32LE(datei.daten.length, 22);
    kopf.writeUInt16LE(name.length, 26);
    kopf.writeUInt16LE(0, 28);

    const eintrag = Buffer.alloc(46);
    eintrag.writeUInt32LE(verzeichnisSignatur, 0);
    eintrag.writeUInt16LE(20, 4);
    eintrag.writeUInt16LE(20, 6);
    eintrag.writeUInt16LE(0x0800, 8);
    eintrag.writeUInt16LE(8, 10);
    eintrag.writeUInt16LE(dosZeit, 12);
    eintrag.writeUInt16LE(dosDatum, 14);
    eintrag.writeUInt32LE(crc, 16);
    eintrag.writeUInt32LE(gepackt.length, 20);
    eintrag.writeUInt32LE(datei.daten.length, 24);
    eintrag.writeUInt16LE(name.length, 28);
    eintrag.writeUInt32LE(stelle, 42);
    verzeichnis.push(eintrag, name);

    teile.push(kopf, name, gepackt);
    stelle += kopf.length + name.length + gepackt.length;
  }

  const verzeichnisDaten = Buffer.concat(verzeichnis);
  const ende = Buffer.alloc(22);
  ende.writeUInt32LE(endeSignatur, 0);
  ende.writeUInt16LE(dateien.length, 8);
  ende.writeUInt16LE(dateien.length, 10);
  ende.writeUInt32LE(verzeichnisDaten.length, 12);
  ende.writeUInt32LE(stelle, 16);
  return Buffer.concat([...teile, verzeichnisDaten, ende]);
}
