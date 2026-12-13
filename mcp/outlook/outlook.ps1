# Outlook über COM – gestartet von bruecke.ts, einmal je Outlook-MCP-Prozess, läuft bis die Pipe zugeht.
# Parameter: die Adresse der Named Pipe (\\.\pipe\<name>), über die es sich bei der App meldet. Nicht stdin:
# Das liest Windows PowerShell bei -Command selbst mit.
# Je Zeile kommt ein Auftrag als JSON in Base64: { id, aktion, parameter }. Je Auftrag geht eine Zeile zurück:
# { id, ok, ergebnis } oder { id, ok: false, fehler }. Zeiten: Ortszeit yyyy-MM-ddTHH:mm:ss.
#
# Nur das klassische Outlook für den Desktop hat COM; das „neue Outlook“ nicht.
# Geschrieben für Windows PowerShell 5.1. Zwei Regeln, die hier überall gelten:
# - Jeder nicht aufgefangene Wert einer Funktion wird Teil ihres Ergebnisses. Deshalb [void] bzw. $null = …
#   vor allem, was etwas zurückgibt (ArrayList.Add, Recipients.Add, Resolve …).
# - Vergleiche mit $null immer mit $null links: Ist links eine Liste, filtert PowerShell sonst die Liste.

param([string]$rohr)

$ErrorActionPreference = 'Stop'
$utf8 = New-Object System.Text.UTF8Encoding $false
$script:invariant = [Globalization.CultureInfo]::InvariantCulture
$script:zeitFormat = "yyyy-MM-dd'T'HH:mm:ss"
# Outlook trennt Kategorien mit dem Listentrennzeichen der Ländereinstellung (deutsch: Semikolon)
$script:listenTrenner = (Get-Culture).TextInfo.ListSeparator + ' '
$script:outlook = $null
$script:ns = $null

# Feste Ordner von Outlook (OlDefaultFolders); die Namen gehen deutsch und englisch
$script:bekannteOrdner = @{
  'posteingang' = 6; 'inbox' = 6
  'gesendete elemente' = 5; 'gesendet' = 5; 'sent items' = 5
  'entwürfe' = 16; 'entwuerfe' = 16; 'drafts' = 16
  'gelöschte elemente' = 3; 'geloeschte elemente' = 3; 'papierkorb' = 3; 'deleted items' = 3
  'postausgang' = 4; 'outbox' = 4
  'junk-e-mail' = 23; 'junk' = 23
}

# ---------------------------------------------------------------------------------------------
# Hilfen
# ---------------------------------------------------------------------------------------------

function Verbinde {
  if ($null -ne $script:ns) {
    try { $null = $script:ns.CurrentUser.Name; return } catch { $script:ns = $null; $script:outlook = $null }
  }
  # Läuft Outlook, verbindet sich COM mit dem laufenden; sonst startet Outlook ohne Fenster.
  $script:outlook = New-Object -ComObject Outlook.Application
  $script:ns = $script:outlook.GetNamespace('MAPI')
}

# Liefert den Wert des Blocks oder $ersatz, wenn er fehlschlägt (nicht jedes Element hat jede Eigenschaft)
function Versuche([scriptblock]$block, $ersatz) {
  try {
    $__wert = & $block
    if ($null -eq $__wert) { return $ersatz }
    return $__wert
  } catch { return $ersatz }
}

function Datum($text) {
  return [datetime]::ParseExact([string]$text, $script:zeitFormat, $script:invariant)
}

# Outlook kennzeichnet „kein Datum“ mit dem Jahr 4501
function AlsText($datum) {
  if ($null -eq $datum) { return $null }
  $d = [datetime]$datum
  if ($d.Year -ge 4500) { return $null }
  return $d.ToString($script:zeitFormat, $script:invariant)
}

function Gekuerzt([string]$text, [int]$laenge) {
  if ($text.Length -le $laenge) { return $text }
  return $text.Substring(0, $laenge) + "`n[… gekürzt, der Text ist länger]"
}

function Element([string]$id) {
  if (-not $id) { throw 'Bitte die id angeben.' }
  try { return $script:ns.GetItemFromID($id) }
  catch { throw 'Zu dieser id gibt es in Outlook nichts (mehr) – vielleicht verschoben oder gelöscht. Bitte neu suchen.' }
}

function Wurzel {
  return $script:ns.GetDefaultFolder(6).Parent
}

function Unterordner($ordner, [string]$name) {
  foreach ($f in $ordner.Folders) { if ($f.Name -ieq $name) { return $f } }
  throw "Den Ordner '$name' gibt es unter '$($ordner.Name)' nicht. ordner_auflisten zeigt alle Ordner."
}

# Pfad wie „Posteingang/Projekte“; leer = Posteingang
function Ordner([string]$pfad) {
  $teile = @($pfad.Trim('/', '\', ' ') -split '[/\\]' | Where-Object { $_ })
  if ($teile.Count -eq 0) { return $script:ns.GetDefaultFolder(6) }
  $erster = $teile[0].ToLowerInvariant()
  if ($script:bekannteOrdner.ContainsKey($erster)) { $aktuell = $script:ns.GetDefaultFolder($script:bekannteOrdner[$erster]) }
  else { $aktuell = Unterordner (Wurzel) $teile[0] }
  for ($i = 1; $i -lt $teile.Count; $i++) { $aktuell = Unterordner $aktuell $teile[$i] }
  return $aktuell
}

# „\\david@firma.de\Posteingang\Projekte“ → „Posteingang/Projekte“
function OrdnerPfad($ordner) {
  $teile = @(([string]$ordner.FolderPath).TrimStart('\') -split '\\')
  return (($teile | Select-Object -Skip 1) -join '/')
}

function Kategorien($element) {
  $text = Versuche { [string]$element.Categories } ''
  if (-not $text) { return @() }
  return $text -split '\s*[,;]\s*' | Where-Object { $_ }
}

function SetzeKategorien($element, $liste) {
  $element.Categories = (@($liste | Where-Object { $_ }) -join $script:listenTrenner)
}

function WichtigkeitWert($text) {
  switch ([string]$text) { 'niedrig' { return 0 } 'hoch' { return 2 } default { return 1 } }
}

function WichtigkeitText($wert) {
  switch ([int]$wert) { 0 { return 'niedrig' } 2 { return 'hoch' } default { return 'normal' } }
}

# „Name <adresse>“ – bei Exchange die SMTP-Adresse statt der internen
function Absender($element) {
  $name = Versuche { [string]$element.SenderName } ''
  $adresse = Versuche { [string]$element.SenderEmailAddress } ''
  if ((Versuche { [string]$element.SenderEmailType } '') -eq 'EX') {
    $smtp = Versuche { [string]$element.Sender.GetExchangeUser().PrimarySmtpAddress } ''
    if ($smtp) { $adresse = $smtp }
  }
  if (-not $adresse -or $adresse -eq $name) { return $name }
  return "$name <$adresse>"
}

function Adresse($empfaenger) {
  $name = [string]$empfaenger.Name
  $adresse = [string]$empfaenger.Address
  $smtp = Versuche { [string]$empfaenger.AddressEntry.GetExchangeUser().PrimarySmtpAddress } ''
  if ($smtp) { $adresse = $smtp }
  if (-not $adresse -or $adresse -eq $name) { return $name }
  return "$name <$adresse>"
}

function FuegeEmpfaengerHinzu($element, $adressen, [int]$typ) {
  if ($null -eq $adressen) { return }
  foreach ($adresse in $adressen) {
    if (-not $adresse) { continue }
    $r = $element.Recipients.Add([string]$adresse)
    $r.Type = $typ
  }
}

# Vor dem Senden: Jeder Empfänger muss im Adressbuch eindeutig sein oder eine volle Adresse haben.
function PruefeEmpfaenger($element) {
  if ($element.Recipients.ResolveAll()) { return }
  $offen = New-Object System.Collections.ArrayList
  foreach ($r in $element.Recipients) { if (-not $r.Resolved) { [void]$offen.Add([string]$r.Name) } }
  throw ('Diese Empfänger kennt Outlook nicht eindeutig: ' + ($offen -join ', ') + '. Mit person_finden die Adresse suchen und die volle E-Mail-Adresse angeben.')
}

# Text in die Mail: über dem Zitat (Antwort, Weiterleitung) bzw. über der Signatur
function SetzeText($mail, [string]$text, [string]$format) {
  # Über den Inspector setzt Outlook Signatur bzw. Zitat ins Element, wie beim Öffnen von Hand
  try { $null = $mail.GetInspector } catch {}
  if (-not $text) { return }
  if ([int]$mail.BodyFormat -eq 1) {
    # Nur-Text-Mail
    $mail.Body = ($text -replace "(?<!`r)`n", "`r`n") + "`r`n`r`n" + [string]$mail.Body
    return
  }
  if ($format -eq 'html') { $html = $text } else { $html = TextAlsHtml $text }
  $alt = [string]$mail.HTMLBody
  $body = [regex]::Match($alt, '<body[^>]*>', [Text.RegularExpressions.RegexOptions]::IgnoreCase)
  if ($body.Success) { $mail.HTMLBody = $alt.Insert($body.Index + $body.Length, $html) }
  else { $mail.HTMLBody = $html + $alt }
}

# Je Zeile ein Absatz im Stil „MsoNormal“ – so nimmt Outlook die Schrift, die David zum Schreiben eingestellt hat.
function TextAlsHtml([string]$text) {
  $absaetze = foreach ($zeile in ($text -split "`r?`n")) {
    if ($zeile.Trim()) { '<p class=MsoNormal>' + [System.Net.WebUtility]::HtmlEncode($zeile) + '</p>' }
    else { '<p class=MsoNormal>&nbsp;</p>' }
  }
  return ($absaetze -join '') + '<p class=MsoNormal>&nbsp;</p>'
}

function MailArt($element) {
  switch ([int]$element.Class) {
    53 { return 'einladung' }
    54 { return 'absage' }
    { $_ -ge 55 -and $_ -le 57 } { return 'antwort' }
    default { return 'mail' }
  }
}

function MailKurz($element) {
  $vorschau = ((Versuche { [string]$element.Body } '') -replace '\s+', ' ').Trim()
  if ($vorschau.Length -gt 160) { $vorschau = $vorschau.Substring(0, 160) + '…' }
  $kennzeichnung = ''
  $flagge = Versuche { [int]$element.FlagStatus } 0
  if ($flagge -eq 2) { $kennzeichnung = 'gesetzt' } elseif ($flagge -eq 1) { $kennzeichnung = 'erledigt' }
  # Entwürfe haben kein Empfangsdatum
  $datum = AlsText (Versuche { $element.ReceivedTime } $null)
  if ($null -eq $datum) { $datum = AlsText (Versuche { $element.LastModificationTime } $null) }
  return @{
    id = [string]$element.EntryID
    art = (MailArt $element)
    datum = $datum
    von = (Absender $element)
    betreff = [string]$element.Subject
    ungelesen = [bool](Versuche { $element.UnRead } $false)
    anhaenge = [int](Versuche { $element.Attachments.Count } 0)
    wichtig = ((Versuche { [int]$element.Importance } 1) -eq 2)
    kennzeichnung = $kennzeichnung
    kategorien = @(Kategorien $element)
    vorschau = $vorschau
  }
}

# ---------------------------------------------------------------------------------------------
# Konto und Ordner
# ---------------------------------------------------------------------------------------------

function Konto {
  $ich = $script:ns.CurrentUser
  $email = Versuche { [string]$ich.AddressEntry.GetExchangeUser().PrimarySmtpAddress } ''
  if (-not $email) { $email = [string]$ich.Address }
  return @{ name = [string]$ich.Name; email = $email; postfach = [string](Wurzel).Name; version = [string]$script:outlook.Version }
}

function AlleOrdner {
  $liste = New-Object System.Collections.ArrayList
  foreach ($f in (Wurzel).Folders) { SammleOrdner $f ([string]$f.Name) $liste 0 }
  return ,$liste.ToArray()
}

function SammleOrdner($ordner, [string]$pfad, $liste, [int]$tiefe) {
  # Nur Mail-Ordner (Kalender, Kontakte … haben einen anderen Standardtyp)
  if ([int]$ordner.DefaultItemType -ne 0) { return }
  [void]$liste.Add(@{ pfad = $pfad; ungelesen = [int]$ordner.UnReadItemCount; gesamt = [int]$ordner.Items.Count })
  if ($tiefe -ge 5 -or $liste.Count -ge 300) { return }
  foreach ($u in $ordner.Folders) { SammleOrdner $u ($pfad + '/' + [string]$u.Name) $liste ($tiefe + 1) }
}

function LegeOrdnerAn($p) {
  $teile = @(([string]$p.pfad).Trim('/', '\', ' ') -split '[/\\]' | Where-Object { $_ })
  if ($teile.Count -eq 0) { throw 'Bitte den Pfad des neuen Ordners angeben, z. B. Posteingang/Projekte.' }
  if ($teile.Count -eq 1) { $eltern = Wurzel } else { $eltern = Ordner ($teile[0..($teile.Count - 2)] -join '/') }
  $name = $teile[$teile.Count - 1]
  foreach ($f in $eltern.Folders) { if ($f.Name -ieq $name) { throw "Den Ordner '$name' gibt es dort schon." } }
  [void]$eltern.Folders.Add($name)
  return @{}
}

# ---------------------------------------------------------------------------------------------
# Mails
# ---------------------------------------------------------------------------------------------

function Dasl([string]$text) {
  return $text.Replace("'", "''")
}

function SucheMails($p) {
  $ordner = Ordner ([string]$p.ordner)
  $bedingungen = New-Object System.Collections.ArrayList
  if ($p.text) {
    $t = Dasl $p.text
    [void]$bedingungen.Add("(""urn:schemas:httpmail:subject"" LIKE '%$t%' OR ""urn:schemas:httpmail:textdescription"" LIKE '%$t%')")
  }
  if ($p.von) {
    $v = Dasl $p.von
    [void]$bedingungen.Add("(""urn:schemas:httpmail:fromname"" LIKE '%$v%' OR ""urn:schemas:httpmail:fromemail"" LIKE '%$v%')")
  }
  if ($p.nurUngelesen) { [void]$bedingungen.Add('"urn:schemas:httpmail:read" = 0') }
  $elemente = $ordner.Items
  if ($bedingungen.Count -gt 0) { $elemente = $elemente.Restrict('@SQL=' + ($bedingungen -join ' AND ')) }
  $elemente.Sort('[ReceivedTime]', $true)

  # Die Zeitgrenzen prüft die Schleife selbst: Datumsangaben in Filtern hängen von der Ländereinstellung ab.
  $seit = $null; $bis = $null
  if ($p.seit) { $seit = Datum $p.seit }
  if ($p.bis) { $bis = Datum $p.bis }
  $anzahl = [int]$p.anzahl
  $liste = New-Object System.Collections.ArrayList
  $gesehen = 0
  $element = $elemente.GetFirst()
  while ($null -ne $element -and $liste.Count -lt $anzahl -and $gesehen -lt 5000) {
    $gesehen++
    $klasse = [int]$element.Class
    if ($klasse -eq 43 -or ($klasse -ge 53 -and $klasse -le 57)) {
      $datum = Versuche { $element.ReceivedTime } $null
      # Neueste zuerst: ab hier ist alles älter
      if ($null -ne $seit -and $null -ne $datum -and $datum -lt $seit) { break }
      if ($null -eq $bis -or $null -eq $datum -or $datum -le $bis) { [void]$liste.Add((MailKurz $element)) }
    }
    $element = $elemente.GetNext()
  }
  return ,$liste.ToArray()
}

function LiesMail($p) {
  $element = Element $p.id
  $mail = MailKurz $element
  $an = New-Object System.Collections.ArrayList
  $cc = New-Object System.Collections.ArrayList
  foreach ($r in $element.Recipients) {
    if ([int]$r.Type -eq 2) { [void]$cc.Add((Adresse $r)) } elseif ([int]$r.Type -eq 1) { [void]$an.Add((Adresse $r)) }
  }
  $anhaenge = New-Object System.Collections.ArrayList
  $anzahl = Versuche { [int]$element.Attachments.Count } 0
  for ($i = 1; $i -le $anzahl; $i++) {
    $anhang = $element.Attachments.Item($i)
    $name = Versuche { [string]$anhang.FileName } ''
    if (-not $name) { $name = [string]$anhang.DisplayName }
    [void]$anhaenge.Add(@{ nr = $i; name = $name; groesse = [int]$anhang.Size })
  }
  $mail.an = $an.ToArray()
  $mail.cc = $cc.ToArray()
  $mail.text = Gekuerzt (Versuche { [string]$element.Body } '') 30000
  $mail.anhangListe = $anhaenge.ToArray()
  $mail.ordner = OrdnerPfad $element.Parent
  $mail.entwurf = -not [bool](Versuche { $element.Sent } $true)
  return $mail
}

function SpeichereAnhang($p) {
  $element = Element $p.id
  $nr = [int]$p.nr
  if ($nr -lt 1 -or $nr -gt [int]$element.Attachments.Count) { throw "Die Mail hat keinen Anhang Nr. $nr." }
  $element.Attachments.Item($nr).SaveAsFile([string]$p.ziel)
  return @{}
}

function ErstelleMail($p) {
  if ($p.antwortAuf) {
    $original = Element $p.antwortAuf
    switch ([string]$p.art) {
      'allen_antworten' { $mail = $original.ReplyAll() }
      'weiterleiten' { $mail = $original.Forward() }
      default { $mail = $original.Reply() }
    }
  } else {
    $mail = $script:outlook.CreateItem(0)
  }
  try {
    FuegeEmpfaengerHinzu $mail $p.an 1
    FuegeEmpfaengerHinzu $mail $p.cc 2
    FuegeEmpfaengerHinzu $mail $p.bcc 3
    if ($p.betreff) { $mail.Subject = [string]$p.betreff }
    SetzeText $mail ([string]$p.text) ([string]$p.format)
    if ($null -ne $p.anhaenge) { foreach ($datei in $p.anhaenge) { [void]$mail.Attachments.Add([string]$datei) } }
    $mail.Importance = WichtigkeitWert $p.wichtigkeit
    if ($p.senden) {
      if ([int]$mail.Recipients.Count -eq 0) { throw 'Die Mail hat keinen Empfänger.' }
      PruefeEmpfaenger $mail
      $mail.Send()
      return @{ id = $null }
    }
    [void]$mail.Recipients.ResolveAll()
    $mail.Save()
    return @{ id = [string]$mail.EntryID }
  } catch {
    # Nichts halb Fertiges liegen lassen (ein Entwurf entsteht erst beim Speichern)
    try { $mail.Close(1) } catch {}
    throw
  }
}

function VerschiebeMail($p) {
  $element = Element $p.id
  $neu = $element.Move((Ordner ([string]$p.ordner)))
  return @{ id = [string]$neu.EntryID }
}

function MarkiereMail($p) {
  $element = Element $p.id
  if ($null -ne $p.gelesen) { $element.UnRead = -not [bool]$p.gelesen }
  switch ([string]$p.kennzeichnung) {
    'setzen' { $element.MarkAsTask(4) }    # olMarkNoDate
    'erledigt' { $element.MarkAsTask(5) }  # olMarkComplete
    'entfernen' { $element.ClearTaskFlag() }
  }
  if ($null -ne $p.kategorien) { SetzeKategorien $element $p.kategorien }
  $element.Save()
  return @{}
}

function LoescheMail($p) {
  (Element $p.id).Delete()
  return @{}
}

# ---------------------------------------------------------------------------------------------
# Kalender
# ---------------------------------------------------------------------------------------------

# Ein Termin einer Serie hat die Id „<EntryID der Serie>|<Beginn>“
function TerminId($termin) {
  $zustand = [int]$termin.RecurrenceState   # 2 Vorkommen, 3 Ausnahme
  if ($zustand -eq 2 -or $zustand -eq 3) { return [string]$termin.Parent.EntryID + '|' + (AlsText $termin.Start) }
  return [string]$termin.EntryID
}

function TerminElement([string]$id) {
  $teile = $id -split '\|', 2
  $element = Element $teile[0]
  if ($teile.Count -lt 2) { return $element }
  $start = Datum $teile[1]
  $muster = $element.GetRecurrencePattern()
  try { return $muster.GetOccurrence($start) } catch {}
  # Verschobene Termine einer Serie (Ausnahmen) findet GetOccurrence nicht unter ihrem neuen Beginn
  foreach ($ausnahme in $muster.Exceptions) {
    if (-not $ausnahme.Deleted) {
      $termin = $ausnahme.AppointmentItem
      if ($termin.Start -eq $start) { return $termin }
    }
  }
  throw 'Diesen Termin der Serie gibt es nicht (mehr). Mit termine_lesen neu suchen.'
}

function AntwortText([int]$status, [int]$besprechung) {
  if ($besprechung -eq 0) { return '' }
  switch ($status) { 1 { return 'organisiert' } 2 { return 'mit_vorbehalt' } 3 { return 'angenommen' } 4 { return 'abgelehnt' } default { return 'offen' } }
}

function AnzeigenAlsText([int]$wert) {
  switch ($wert) { 0 { return 'frei' } 1 { return 'mit_vorbehalt' } 3 { return 'abwesend' } 4 { return 'woanders' } default { return 'gebucht' } }
}

function AnzeigenAlsWert([string]$text) {
  switch ($text) { 'frei' { return 0 } 'mit_vorbehalt' { return 1 } 'abwesend' { return 3 } 'woanders' { return 4 } default { return 2 } }
}

function Teilnehmer([string]$text) {
  if (-not $text) { return @() }
  return $text -split '\s*;\s*' | Where-Object { $_ }
}

function SetzeErinnerung($termin, $minuten) {
  if ($null -eq $minuten) { return }
  if ([int]$minuten -lt 0) { $termin.ReminderSet = $false }
  else { $termin.ReminderSet = $true; $termin.ReminderMinutesBeforeStart = [int]$minuten }
}

function TerminDaten($termin, [bool]$mitText) {
  $status = [int]$termin.MeetingStatus   # 0 kein, 1 eigene Besprechung, 3 erhalten, 5/7 abgesagt
  $erinnerung = $null
  if ($termin.ReminderSet) { $erinnerung = [int]$termin.ReminderMinutesBeforeStart }
  $daten = @{
    id = (TerminId $termin)
    betreff = [string]$termin.Subject
    start = (AlsText $termin.Start)
    ende = (AlsText $termin.End)
    ganztaegig = [bool]$termin.AllDayEvent
    ort = [string]$termin.Location
    organisator = [string]$termin.Organizer
    besprechung = ($status -ne 0)
    ichBinOrganisator = ($status -eq 1)
    antwort = (AntwortText ([int]$termin.ResponseStatus) $status)
    teilnehmer = @(Teilnehmer ([string]$termin.RequiredAttendees))
    optional = @(Teilnehmer ([string]$termin.OptionalAttendees))
    serie = [bool]$termin.IsRecurring
    anzeigenAls = (AnzeigenAlsText ([int]$termin.BusyStatus))
    kategorien = @(Kategorien $termin)
    erinnerungMinuten = $erinnerung
  }
  if ($mitText) { $daten.text = Gekuerzt (Versuche { [string]$termin.Body } '') 30000 }
  return $daten
}

function Termine($p) {
  $von = Datum $p.von
  $bis = Datum $p.bis
  $elemente = $script:ns.GetDefaultFolder(9).Items
  # Reihenfolge laut Microsoft: erst aufsteigend nach Beginn sortieren, dann Serien einschließen, dann filtern.
  $elemente.Sort('[Start]')
  $elemente.IncludeRecurrences = $true
  # Der Filter will Datum und Uhrzeit im Format der Ländereinstellung („g“); die Schleife prüft genau nach.
  $filter = "[Start] < '" + $bis.ToString('g') + "' AND [End] > '" + $von.ToString('g') + "'"
  $treffer = $elemente.Restrict($filter)
  $liste = New-Object System.Collections.ArrayList
  $termin = $treffer.GetFirst()
  # Mit Serien kennt die Liste keine Anzahl – deshalb GetNext bis zum Ende, höchstens 500
  while ($null -ne $termin -and $liste.Count -lt 500) {
    if ($termin.Start -lt $bis -and $termin.End -gt $von) { [void]$liste.Add((TerminDaten $termin $false)) }
    $termin = $treffer.GetNext()
  }
  return ,$liste.ToArray()
}

function LiesTermin($p) {
  return TerminDaten (TerminElement ([string]$p.id)) $true
}

function LegeTerminAn($p) {
  $termin = $script:outlook.CreateItem(1)
  $gespeichert = $false
  try {
    $termin.Subject = [string]$p.betreff
    if ($p.ganztaegig) { $termin.AllDayEvent = $true }
    $termin.Start = Datum $p.start
    $termin.End = Datum $p.ende
    if ($p.ort) { $termin.Location = [string]$p.ort }
    if ($p.text) { $termin.Body = [string]$p.text }
    SetzeErinnerung $termin $p.erinnerungMinuten
    if ($p.anzeigenAls) { $termin.BusyStatus = AnzeigenAlsWert $p.anzeigenAls }
    if ($null -ne $p.kategorien) { SetzeKategorien $termin $p.kategorien }
    $mitTeilnehmern = (@($p.teilnehmer | Where-Object { $_ }).Count + @($p.optional | Where-Object { $_ }).Count) -gt 0
    if ($mitTeilnehmern) {
      $termin.MeetingStatus = 1   # olMeeting
      FuegeEmpfaengerHinzu $termin $p.teilnehmer 1   # olRequired
      FuegeEmpfaengerHinzu $termin $p.optional 2     # olOptional
      PruefeEmpfaenger $termin
    }
    $termin.Save()
    $gespeichert = $true
    # Nach dem Senden taugt das Objekt nicht mehr zum Lesen – die Id vorher merken
    $id = [string]$termin.EntryID
    if ($mitTeilnehmern) { $termin.Send() }
    return @{ id = $id }
  } catch {
    # Ging die Einladung nicht hinaus, soll auch kein halber Termin im Kalender stehen
    if ($gespeichert) { try { $termin.Delete() } catch {} } else { try { $termin.Close(1) } catch {} }
    throw
  }
}

function AendereTermin($p) {
  $termin = TerminElement ([string]$p.id)
  $status = [int]$termin.MeetingStatus
  $inhalt = ($null -ne $p.betreff) -or ($null -ne $p.start) -or ($null -ne $p.ende) -or ($null -ne $p.ort) -or ($null -ne $p.text)
  if (($status -eq 3 -or $status -eq 7) -and $inhalt) {
    throw "Das ist eine Besprechung von $($termin.Organizer) – Betreff, Zeit, Ort und Text ändert nur der Organisator. Antworten geht mit einladung_beantworten (einen Vorschlag in den Text schreiben)."
  }
  if ($null -ne $p.betreff) { $termin.Subject = [string]$p.betreff }
  # Outlook verschiebt beim neuen Beginn das Ende mit (gleiche Dauer)
  if ($null -ne $p.start) { $termin.Start = Datum $p.start }
  if ($null -ne $p.ende) { $termin.End = Datum $p.ende }
  if ($null -ne $p.ort) { $termin.Location = [string]$p.ort }
  if ($null -ne $p.text) { $termin.Body = [string]$p.text }
  SetzeErinnerung $termin $p.erinnerungMinuten
  if ($p.anzeigenAls) { $termin.BusyStatus = AnzeigenAlsWert $p.anzeigenAls }
  if ($null -ne $p.kategorien) { SetzeKategorien $termin $p.kategorien }
  $termin.Save()
  # Eigene Besprechung: Die Teilnehmer bekommen die Änderung (wie „Update senden“ in Outlook)
  $senden = ($status -eq 1 -and $inhalt)
  if ($senden) { $termin.Send() }
  return @{ gesendet = $senden }
}

function LoescheTermin($p) {
  $termin = TerminElement ([string]$p.id)
  $status = [int]$termin.MeetingStatus
  if ($status -eq 3) { throw "Das ist eine Besprechung von $($termin.Organizer). Absagen geht mit einladung_beantworten (antwort: ablehnen)." }
  if ($status -eq 1) {
    # Eigene Besprechung: absagen, wie es Outlook beim Löschen anbietet (Beispiel von Microsoft)
    $termin.MeetingStatus = 5   # olMeetingCanceled
    if ($p.text) { $termin.Body = [string]$p.text + "`r`n`r`n" + [string]$termin.Body }
    $termin.Send()
    $termin.Delete()
    return @{ gesendet = $true }
  }
  $termin.Delete()
  return @{ gesendet = $false }
}

function BeantworteEinladung($p) {
  $element = TerminElement ([string]$p.id)
  # Die Einladungs-Mail führt zum Termin im Kalender
  if ([int]$element.Class -eq 53) { $termin = $element.GetAssociatedAppointment($true) } else { $termin = $element }
  if ($null -eq $termin -or [int]$termin.Class -ne 26) { throw 'Das ist weder ein Termin noch eine Einladung.' }
  if ([int]$termin.MeetingStatus -ne 3) { throw 'Das ist keine Einladung an dich (eigener Termin oder eigene Besprechung).' }
  $werte = @{ 'annehmen' = 3; 'mit_vorbehalt' = 2; 'ablehnen' = 4 }   # OlMeetingResponse
  $betreff = [string]$termin.Subject
  $antwort = $termin.Respond($werte[[string]$p.antwort], $true)
  if ($null -ne $antwort) {
    if ($p.text) { $antwort.Body = [string]$p.text }
    $antwort.Send()
  }
  return @{ betreff = $betreff }
}

# Frei/Gebucht anderer Personen: ab Mitternacht des Tages je 30 Minuten ein Zeichen (30 Tage)
function Belegung($p) {
  $tag = (Datum $p.von).Date
  $liste = New-Object System.Collections.ArrayList
  if ($null -eq $p.personen) { return ,$liste.ToArray() }
  foreach ($person in $p.personen) {
    $name = [string]$person
    try {
      $r = $script:ns.CreateRecipient($name)
      [void]$r.Resolve()
      if (-not $r.Resolved) { throw 'im Adressbuch nicht eindeutig gefunden' }
      [void]$liste.Add(@{ person = $name; zeichen = [string]$r.FreeBusy($tag, 30, $true) })
    } catch {
      [void]$liste.Add(@{ person = $name; zeichen = $null; fehler = [string]$_.Exception.Message })
    }
  }
  return ,$liste.ToArray()
}

# ---------------------------------------------------------------------------------------------
# Personen und Aufgaben
# ---------------------------------------------------------------------------------------------

function PersonDaten($eintrag, [string]$quelle, [bool]$genau) {
  $daten = @{ name = [string]$eintrag.Name; email = [string]$eintrag.Address; quelle = $quelle; abteilung = ''; position = ''; telefon = ''; genau = $genau }
  $benutzer = Versuche { $eintrag.GetExchangeUser() } $null
  if ($null -ne $benutzer) {
    $daten.email = [string]$benutzer.PrimarySmtpAddress
    $daten.abteilung = [string]$benutzer.Department
    $daten.position = [string]$benutzer.JobTitle
    $daten.telefon = [string]$benutzer.BusinessTelephoneNumber
  }
  return $daten
}

function FindePerson($p) {
  $name = [string]$p.name
  $liste = New-Object System.Collections.ArrayList
  $r = $script:ns.CreateRecipient($name)
  [void]$r.Resolve()
  if ($r.Resolved) { [void]$liste.Add((PersonDaten $r.AddressEntry 'Adressbuch' $true)) }
  # Persönliche Kontakte (meist wenige)
  $muster = '*' + [System.Management.Automation.WildcardPattern]::Escape($name) + '*'
  $gesehen = 0
  foreach ($kontakt in $script:ns.GetDefaultFolder(10).Items) {
    $gesehen++
    if ($gesehen -gt 2000 -or $liste.Count -ge 20) { break }
    if ([int]$kontakt.Class -ne 40) { continue }
    if ($kontakt.FullName -like $muster -or $kontakt.Email1Address -like $muster -or $kontakt.CompanyName -like $muster) {
      [void]$liste.Add(@{
        name = [string]$kontakt.FullName; email = [string]$kontakt.Email1Address; quelle = 'Kontakte'
        abteilung = [string]$kontakt.Department; position = [string]$kontakt.JobTitle; telefon = [string]$kontakt.BusinessTelephoneNumber; genau = $true
      })
    }
  }
  if ($liste.Count -eq 0) {
    # Kein eindeutiger Treffer: der ähnlichste Eintrag der globalen Adressliste (wie „Suchen“ im Adressbuch)
    $eintrag = Versuche { $script:ns.GetGlobalAddressList().AddressEntries.Item($name) } $null
    if ($null -ne $eintrag) { [void]$liste.Add((PersonDaten $eintrag 'Adressbuch' $false)) }
  }
  return ,$liste.ToArray()
}

function AufgabeDaten($aufgabe) {
  return @{
    id = [string]$aufgabe.EntryID
    betreff = [string]$aufgabe.Subject
    faellig = (AlsText $aufgabe.DueDate)
    erledigt = [bool]$aufgabe.Complete
    wichtigkeit = (WichtigkeitText $aufgabe.Importance)
    text = Gekuerzt (Versuche { [string]$aufgabe.Body } '') 2000
  }
}

function Aufgaben($p) {
  $elemente = $script:ns.GetDefaultFolder(13).Items
  if (-not $p.auchErledigte) { $elemente = $elemente.Restrict('[Complete] = False') }
  $liste = New-Object System.Collections.ArrayList
  foreach ($aufgabe in $elemente) {
    if ($liste.Count -ge 200) { break }
    if ([int]$aufgabe.Class -eq 48) { [void]$liste.Add((AufgabeDaten $aufgabe)) }
  }
  return ,$liste.ToArray()
}

function LegeAufgabeAn($p) {
  $aufgabe = $script:outlook.CreateItem(3)
  $aufgabe.Subject = [string]$p.betreff
  if ($p.faellig) { $aufgabe.DueDate = Datum $p.faellig }
  if ($p.text) { $aufgabe.Body = [string]$p.text }
  $aufgabe.Importance = WichtigkeitWert $p.wichtigkeit
  $aufgabe.Save()
  return @{ id = [string]$aufgabe.EntryID }
}

function ErledigeAufgabe($p) {
  $aufgabe = Element $p.id
  if ([int]$aufgabe.Class -ne 48) { throw 'Das ist keine Aufgabe.' }
  $aufgabe.MarkComplete()
  $aufgabe.Save()
  return @{ betreff = [string]$aufgabe.Subject }
}

# ---------------------------------------------------------------------------------------------
# Fehlertexte und Schleife
# ---------------------------------------------------------------------------------------------

# Die häufigsten COM-Fehler mit einem Satz, was zu tun ist
function Fehlertext($fehler) {
  $ausnahme = $fehler.Exception
  while ($null -ne $ausnahme.InnerException) { $ausnahme = $ausnahme.InnerException }
  $text = [string]$ausnahme.Message
  if ($text -match '80080005') { return "$text – Outlook und die App laufen mit unterschiedlichen Rechten (z. B. eins als Administrator). Beide normal starten." }
  if ($text -match '80040154') { return "$text – Kein klassisches Outlook installiert. Das 'neue Outlook' hat keine COM-Schnittstelle." }
  if ($text -match '80010001|8001010A') { return "$text – Outlook ist beschäftigt (vielleicht ist ein Dialog offen). Kurz warten und erneut versuchen." }
  return $text
}

# Bei der App melden: Pipe öffnen (Name ohne \\.\pipe\)
$rohrName = $rohr -replace '^\\\\\.\\pipe\\', ''
$rohrVerbindung = New-Object System.IO.Pipes.NamedPipeClientStream('.', $rohrName, [System.IO.Pipes.PipeDirection]::InOut)
$rohrVerbindung.Connect(30000)
$eingabe = New-Object System.IO.StreamReader($rohrVerbindung, $utf8)
$ausgabe = New-Object System.IO.StreamWriter($rohrVerbindung, $utf8)
$ausgabe.AutoFlush = $true

while ($true) {
  $zeile = $eingabe.ReadLine()
  if ($null -eq $zeile) { break }
  if (-not $zeile.Trim()) { continue }
  $id = $null
  try {
    $anfrage = $utf8.GetString([Convert]::FromBase64String($zeile.Trim())) | ConvertFrom-Json
    $id = $anfrage.id
    $p = $anfrage.parameter
    $null = Verbinde
    $ergebnis = $null
    switch ([string]$anfrage.aktion) {
      'konto' { $ergebnis = Konto }
      'ordner' { $ergebnis = AlleOrdner }
      'ordner_anlegen' { $ergebnis = LegeOrdnerAn $p }
      'mails_suchen' { $ergebnis = SucheMails $p }
      'mail_lesen' { $ergebnis = LiesMail $p }
      'anhang_speichern' { $ergebnis = SpeichereAnhang $p }
      'mail_erstellen' { $ergebnis = ErstelleMail $p }
      'mail_verschieben' { $ergebnis = VerschiebeMail $p }
      'mail_markieren' { $ergebnis = MarkiereMail $p }
      'mail_loeschen' { $ergebnis = LoescheMail $p }
      'termine' { $ergebnis = Termine $p }
      'termin_lesen' { $ergebnis = LiesTermin $p }
      'termin_anlegen' { $ergebnis = LegeTerminAn $p }
      'termin_aendern' { $ergebnis = AendereTermin $p }
      'termin_loeschen' { $ergebnis = LoescheTermin $p }
      'einladung_beantworten' { $ergebnis = BeantworteEinladung $p }
      'belegung' { $ergebnis = Belegung $p }
      'person_finden' { $ergebnis = FindePerson $p }
      'aufgaben' { $ergebnis = Aufgaben $p }
      'aufgabe_anlegen' { $ergebnis = LegeAufgabeAn $p }
      'aufgabe_erledigen' { $ergebnis = ErledigeAufgabe $p }
      default { throw "Unbekannte Aktion: $($anfrage.aktion)" }
    }
    $antwort = @{ id = $id; ok = $true; ergebnis = $ergebnis }
  } catch {
    $antwort = @{ id = $id; ok = $false; fehler = (Fehlertext $_) }
  }
  $json = ConvertTo-Json -InputObject $antwort -Depth 8 -Compress
  $ausgabe.WriteLine([Convert]::ToBase64String($utf8.GetBytes($json)))
  $ausgabe.Flush()
}
