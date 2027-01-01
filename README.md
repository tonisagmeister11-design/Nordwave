# Cyavo

Website für Cyavo: Webdesign-Studio mit KI-Projektchat, Festpreis-Angeboten und Bestellstatus.

- Englisch als Standardsprache, umschaltbar auf Deutsch, Spanisch, Französisch, Italienisch, Portugiesisch, Niederländisch, Polnisch und Türkisch (Browsersprache wird automatisch erkannt)
- Animierter Wellen-Hintergrund (WebGL), Glas-Optik, optimiert für Handy und Desktop
- Projektchat über den ganzen Bildschirm. Beim ersten Öffnen erscheint einmalig der Hinweis „Dieser Chat läuft mit KI“ zum Akzeptieren; danach wird er nicht mehr angezeigt. Das KI-Modell wird nicht genannt.
- Die KI antwortet mit einer kurzen, natürlichen Wartezeit (ca. 3–10 Sekunden, einstellbar in `public/js/chat.js`, Funktion `replyDelay`)
- Preise werden immer vom Server aus `public/pricing.json` berechnet, nie von der KI
- Kunden können im Chat Dateien schicken: über die Büroklammer, per Drag & Drop oder durch Einfügen (Strg+V). Erlaubt sind Bilder (JPG, PNG, WebP, GIF, SVG), PDFs, Word-Dokumente (.docx) und Textdateien, bis 10 MB pro Datei, 5 pro Nachricht und 30 pro Gespräch. Große Fotos werden vor dem Hochladen automatisch verkleinert. Die KI sieht Bilder und PDFs und liest den Text aus Word- und Textdateien. Die Originale werden dauerhaft gespeichert und sind für den Bau der Website abrufbar.
- **Web-Apps zum Selbst-Hosten** (Paket `webapp`, z. B. soziale Netzwerke, Mitgliederbereiche, Buchungssysteme mit Login): Cyavo baut die komplette App mit Server (Node.js), Datenbank (SQLite) und Benutzerkonten und liefert den Quellcode samt Einrichtungsanleitung. Der Kunde betreibt sie auf seinem eigenen Server. Die Vorschau zeigt eine klickbare Demo mit Beispieldaten; der Server-Code ist in der Vorschau nicht sichtbar. Preis in `public/pricing.json`, auf der Startseite noch nicht als eigene Preiskarte.
- **Admin-Dashboard** (Extra `admin`): Bei Onlineshops schlägt die KI es von sich aus vor. Der Shop bekommt dann einen eigenen Server-Teil mit Datenbank (wie eine Web-App) und einen geschützten Bereich für Produkte, Lagerstand, Bestellungen, Kunden, Anfragen und Einnahmen. Es kann auch vor der Bestellung in einer Änderungsrunde dazukommen; die vorhandenen Seiten ziehen dabei nach `public/` um.
- **Anrede:** Die KI, die Oberfläche auf Deutsch und die gebauten Websites siezen, außer der Kunde wünscht es ausdrücklich anders.
- **Hosting-Erklärung:** Nach „Gefällt mir“ erklärt der Chat, wie die Website online kommt (`src/hosting.ts`, eigener Text für einfache Websites und für Websites mit Server-Teil). Cyavo selbst bietet kein Hosting an.
- **Erst die Vorschau, dann der Preis:** Sobald der Kunde im Chat zustimmt, baut das gewählte Modell (Swell) im Hintergrund eine kostenlose, unverbindliche Vorschau aus dem Chat und den Dateien. Danach erscheint „Vorschau öffnen“. Erst nach „Gefällt mir“ sieht der Kunde das Angebot mit Festpreis und kann mit Name und E-Mail zahlungspflichtig bestellen (Status `awaiting_payment`). Danach erscheint im Chat „Jetzt sicher bezahlen“ (Stripe Checkout, `src/payments.ts`) und nach der Zahlung „Website herunterladen“ (ZIP mit Anleitung und Bestellbestätigung, Status `delivered`). E-Mails werden keine verschickt. Fragt jemand vorher nach dem Preis, nennt die KI ihn offen aus der Preisliste.
- **Schutz fürs Guthaben:** Eine Vorschau kostet je nach Größe etwa 1 bis 2 US-Dollar, mit Admin-Dashboard mehr, an API-Guthaben; darum höchstens 3 neue Vorschauen pro IP-Adresse und Tag (`MAX_PREVIEWS_PER_IP_PER_DAY` in `src/index.ts`)
- **Vorschau:** läuft unter `/preview/BESTELL-ID/`, mit Wasserzeichen „Preview · Cyavo“, für Suchmaschinen gesperrt und abgeschottet von der Cyavo-Seite (Sandbox)
- **Änderungen:** Der Kunde schreibt seine Wünsche in den Chat, die KI fasst sie zusammen und startet eine neue Version (bis zu 5 Änderungsrunden pro Bestellung)
- **Bau ohne Abbruch (Cloudflare Workflows, Gratis-Tarif):** Jeder Bau läuft für sich, mehrere Kunden gleichzeitig. Claude plant zuerst das Design und alle Dateien und schreibt die Website dann in mehreren mittelgroßen Teilen (gemeinsame Styles und Startseite zuerst, dann die übrigen Seiten parallel). Jeder fertige Teil wird sofort gespeichert. Ist ein Teil zu lang, wird er automatisch halbiert; fehlt eine Datei, wird sie nachgeliefert. Seiten, die verlinkt sind, aber fehlen, werden vor der Vorschau automatisch ergänzt.
- Bei Problemen mit der Claude-API (kein Guthaben, Überlastung, Zeitüberschreitung) wartet der Bau und versucht es weiter, bis es klappt; nach dem Aufladen des Guthabens geht es innerhalb von etwa 10 Minuten weiter. Alle 10 Minuten prüft außerdem ein Cron-Job jede Bestellung „in Arbeit“ und setzt gestoppte Baus mit den schon fertigen Teilen fort. Endgültig gestoppt wird ein Bau nur, wenn Claude das Projekt ablehnt.
- **Chat ohne Abbruch:** Überlastung, Zeitüberschreitungen und Verbindungsprobleme werden automatisch wiederholt (erst auf dem Server, dann noch einmal im Browser, insgesamt etwa 1,5 Minuten), ohne dass der Kunde eine Fehlermeldung sieht oder eine Antwort doppelt bekommt. Wird ein Gesprächsverlauf von der API nicht mehr angenommen, wird er aus dem Chat-Text neu aufgebaut. Bis zu 150 Nachrichten pro Gespräch. Eine Fehlermeldung kommt nur noch, wenn das Anthropic-Guthaben leer ist oder der API-Schlüssel nicht stimmt.
- **Rechtstexte:** Impressum, Datenschutzerklärung und AGB (mit Rücktrittsbelehrung und Muster-Formular) auf Deutsch (verbindlich) und Englisch; Besucher in anderen Sprachen sehen die englische Fassung. Beim Bestellen bestätigt der Kunde zusätzlich, dass vor Ablauf der Rücktrittsfrist geliefert werden soll; der Zeitpunkt wird in der Bestellung gespeichert (`termsAcceptedAt`, `startNowRequestedAt`). Erzeugt mit den Angaben aus dem Formular; Änderungen direkt in `public/imprint.html`, `privacy.html`, `terms.html`.
- Alle Chats werden dauerhaft gespeichert (auch die ohne Bestellung), samt Dateien, Angebot und Bestellung.
- Während des Baus zeigt der Chat „Your website is in progress“ (bzw. in der gewählten Sprache)

![Startseite](docs/vorschau-startseite.png)
![Chat mit Angebot](docs/vorschau-chat.png)

## Aufbau

| Pfad | Inhalt |
|---|---|
| `public/` | Die Website selbst (HTML, CSS, JavaScript) |
| `public/pricing.json` | **Preisliste**: hier änderst du alle Preise |
| `public/js/i18n.js` | Alle Texte in allen Sprachen |
| `public/imprint.html`, `privacy.html`, `terms.html` | Impressum, Datenschutz, AGB (Vorlagen, **müssen ausgefüllt werden**) |
| `src/` | Server (Cloudflare Worker): Chat, Angebote, Bestellungen |
| `src/assistant.ts` | Anweisungen für den KI-Assistenten |

Der API-Key steht **nie** im Code. Er wird als geheimes Secret bei Cloudflare hinterlegt.

## Einrichtung (einmalig)

Voraussetzungen: [Node.js](https://nodejs.org) und ein kostenloses Cloudflare-Konto.

```bash
npm install
npx wrangler login

# Geheime Schlüssel hinterlegen (werden abgefragt, nicht im Code gespeichert)
npx wrangler secret put ANTHROPIC_API_KEY
npx wrangler secret put ADMIN_TOKEN      # ein langes, zufälliges Passwort für den Admin-Zugang

# Online stellen (packt automatisch alle Dateien aus public/ in den Worker)
npm run deploy
```

Live: **https://cyavo.toni-sagmeister11.workers.dev**. Eine eigene Domain kannst du im Cloudflare-Dashboard verbinden.

Der Speicher für Gespräche und Bestellungen (`NORDWAVE_KV`) ist bereits angelegt und in `wrangler.toml` eingetragen.

### API-Key im Dashboard eintragen (ohne Terminal)

Cloudflare-Dashboard → Workers & Pages → **cyavo** → Settings → Variables and Secrets → Add:
- `ANTHROPIC_API_KEY` (Typ: Secret): dein Claude-API-Key
- `STRIPE_SECRET_KEY` (Typ: Secret): geheimer Schlüssel deines Stripe-Kontos (`sk_test_…` zum Testen, `sk_live_…` für echte Zahlungen). Ohne ihn können Kunden bestellen, aber noch nicht bezahlen.
- `ADMIN_TOKEN` (Typ: Secret): ein langes, zufälliges Passwort für den Admin-Zugang

## Lokal testen

Lege eine Datei `.dev.vars` an (wird nicht ins Repo hochgeladen):

```
ANTHROPIC_API_KEY=dein-key
ADMIN_TOKEN=irgendein-test-passwort
```

```bash
npm run dev
```

Dann <http://localhost:8787> öffnen.

## Chats ansehen und löschen

Alle Chats auflisten (neueste zuerst, mit Vorschau, Anzahl Nachrichten/Dateien und ggf. Angebotssumme):

```bash
curl https://DEINE-DOMAIN/api/admin/sessions -H "Authorization: Bearer DEIN_ADMIN_TOKEN"
```

Einen Chat komplett ansehen (Verlauf, Dateien, Angebot, Bestellung):

```bash
curl https://DEINE-DOMAIN/api/admin/sessions/CHAT-ID -H "Authorization: Bearer DEIN_ADMIN_TOKEN"
```

Einen Chat mit allen Dateien löschen (z. B. wenn ein Kunde das verlangt; eine Bestellung bleibt dabei erhalten):

```bash
curl -X DELETE https://DEINE-DOMAIN/api/admin/sessions/CHAT-ID -H "Authorization: Bearer DEIN_ADMIN_TOKEN"
```

Speicherplatz: Im kostenlosen Cloudflare-Tarif hat der Speicher (KV) 1 GB. Chats brauchen sehr wenig, Dateien mehr. Wird es knapp, entweder den Workers-Paid-Tarif nehmen (5 $/Monat, dann 0,50 $ pro weiterem GB) oder Dateien auf Cloudflare R2 umstellen (10 GB gratis, muss im Dashboard aktiviert werden).

## Bestellungen verwalten

Alle Projekte ansehen (auch Vorschauen, die noch nicht bestellt sind; bestellt ist ein Projekt, wenn `termsAcceptedAt` gesetzt ist):

```bash
curl https://DEINE-DOMAIN/api/admin/orders -H "Authorization: Bearer DEIN_ADMIN_TOKEN"
```

Eine Bestellung mit Chatverlauf ansehen:

```bash
curl https://DEINE-DOMAIN/api/admin/orders/BESTELL-ID -H "Authorization: Bearer DEIN_ADMIN_TOKEN"
```

Die Antwort enthält auch die Liste der Dateien (`files`), die der Kunde geschickt hat. Eine Datei herunterladen:

```bash
curl -OJ https://DEINE-DOMAIN/api/admin/files/SESSION-ID/DATEI-ID -H "Authorization: Bearer DEIN_ADMIN_TOKEN"
```

Status ändern (der Kunde sieht ihn im Chat), z. B. Vorschau ist fertig:

```bash
curl -X POST https://DEINE-DOMAIN/api/admin/orders/BESTELL-ID \
  -H "Authorization: Bearer DEIN_ADMIN_TOKEN" -H "Content-Type: application/json" \
  -d '{"status":"preview_ready","previewUrl":"https://..."}'
```

Bau einer Bestellung von Hand fortsetzen (fertige Teile bleiben erhalten) bzw. mit `?fresh=1` komplett neu bauen:

```bash
curl -X POST https://DEINE-DOMAIN/api/admin/orders/BESTELL-ID/build -H "Authorization: Bearer DEIN_ADMIN_TOKEN"
```

Bau einer Bestellung anhalten (`"hold": true`) bzw. wieder freigeben (`"hold": false`):

```bash
curl -X POST https://DEINE-DOMAIN/api/admin/orders/BESTELL-ID \
  -H "Authorization: Bearer DEIN_ADMIN_TOKEN" -H "Content-Type: application/json" -d '{"hold":false}'
```

Beim Ansehen einer Bestellung zeigt das Feld `build`, wie weit der Bau ist (`queued`, `building`, `done`, `failed`), `waiting` den Grund einer Wartezeit (`credit` = kein Guthaben bei Anthropic, `api_key`, `rate_limit`, `api_unavailable`, `retry`) und `error` die letzte Fehlermeldung.

Mögliche Status: `in_progress`, `preview_ready`, `awaiting_payment`, `delivered`, `cancelled`.

## KI-Modell und Aufwand

Kunden wählen im Chat das Modell für ihre Website (einstellbar in `src/models.ts`):

| Name auf der Seite | Dahinter | Aufwand |
|---|---|---|
| Swell 4.2 | Claude Sonnet 5.5 | `medium` |
| Swell 5.1 | Claude Sonnet 5.6 | `low` |
| Swell 5.2 (Standard) | Claude Sonnet 5.6 | `medium` |
| Swell 5.3 | Claude Sonnet 5.6 | `high` |

- Große Projekte (Shop, Web-App und Ähnliches) laufen immer mit `high`, egal welches Modell gewählt ist. Ob ein Projekt groß ist, wird beim Angebot festgelegt (`quote.buildEffort`).
- Die Wahl wird in der Bestellung gespeichert (`siteModel`). Eine neue Wahl gilt ab der nächsten Änderungsrunde.
- Verkaufschat mit Beratung und Angebot: **Claude Haiku 5.5** (`CHAT_MODEL` in `wrangler.toml`), Aufwand `low` (`CHAT_EFFORT`)
- Auf der Seite wird nur der Name Swell genannt. Nicht behaupten, Cyavo hätte die KI selbst entwickelt.

## Bei Google gefunden werden

Die Seite liefert automatisch `/robots.txt` und `/sitemap.xml`. Außerdem:

1. Eigene Domain verbinden (z. B. cyavo.de oder .at) statt der `workers.dev`-Adresse
2. Domain in der [Google Search Console](https://search.google.com/search-console) bestätigen und `https://DEINE-DOMAIN/sitemap.xml` einreichen
3. Optional ein Google-Unternehmensprofil anlegen

## Schutz vor hohen Kosten

- max. 2000 Zeichen pro Nachricht
- max. 40 Nachrichten pro Gespräch
- max. 60 Nachrichten pro Stunde und IP-Adresse
- max. 40 hochgeladene Dateien pro Stunde und IP-Adresse

Die Werte stehen oben in `src/index.ts`.

## Vor dem Livegang

- [ ] Impressum, Datenschutzerklärung und AGB mit echten Daten füllen (am besten rechtlich prüfen lassen). In der Datenschutzerklärung auch erwähnen, dass hochgeladene Dateien gespeichert und von der KI verarbeitet werden (dauerhaft, bis zur Löschung).
- [ ] Preise in `public/pricing.json` prüfen
- [ ] Gewerbe anmelden

## Testversion in Claude

Private Seite „Cyavo Testversion“: https://claude.ai/artifact/ELHd4vW5heBnywjhzW8X4t

Sie läuft mit demselben Code wie die Live-Website (`src/` und `public/`), aber komplett im Browser. Die KI-Anfragen gehen über das Claude-Limit der Person, die sie öffnet, und kosten kein API-Guthaben. Chats, Bestellungen und Websites bleiben im Browser und kommen nicht in die echte Datenbank. Die Zahlung ist nur simuliert.

- `testversion/` ersetzt nur, was im Browser fehlt: Datenbank und Workflows (`cloudflare.mjs`), die Claude-API (`claude.mjs`), die Auslieferung der Vorschau (`preview.mjs`) und Stripe (`server.mjs`).
- `npm run testversion` baut sie nach `dist/testversion`.
- Nach jeder Änderung an der Website wird sie neu gebaut und auf derselben Seite aktualisiert (siehe `CLAUDE.md`).

## Nächste Ausbaustufe (noch nicht enthalten)

Fertig: automatischer Bau der Website, Vorschau mit Wasserzeichen, Änderungsrunden im Chat, Zahlungs-Platzhalter (Stripe Payment Links) in Kunden-Websites.

Noch offen:

1. E-Mail-Benachrichtigungen an den Kunden und an dich (neue Bestellung, Vorschau fertig, Bau fehlgeschlagen)
