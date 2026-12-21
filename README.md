# Nordwave

Website für Nordwave: Webdesign-Studio mit KI-Projektchat, Festpreis-Angeboten und Bestellstatus.

- Englisch als Standardsprache, umschaltbar auf Deutsch, Spanisch, Französisch, Italienisch, Portugiesisch, Niederländisch, Polnisch und Türkisch (Browsersprache wird automatisch erkannt)
- Animierter Wellen-Hintergrund (WebGL), Glas-Optik, optimiert für Handy und Desktop
- Projektchat über den ganzen Bildschirm. Beim ersten Öffnen erscheint einmalig der Hinweis „Dieser Chat läuft mit KI“ zum Akzeptieren; danach wird er nicht mehr angezeigt. Das KI-Modell wird nicht genannt.
- Die KI antwortet mit einer kurzen, natürlichen Wartezeit (ca. 3–10 Sekunden, einstellbar in `public/js/chat.js`, Funktion `replyDelay`)
- Preise werden immer vom Server aus `public/pricing.json` berechnet, nie von der KI
- Kunden können im Chat Dateien schicken: über die Büroklammer, per Drag & Drop oder durch Einfügen (Strg+V). Erlaubt sind Bilder (JPG, PNG, WebP, GIF, SVG), PDFs, Word-Dokumente (.docx) und Textdateien, bis 10 MB pro Datei, 5 pro Nachricht und 30 pro Gespräch. Große Fotos werden vor dem Hochladen automatisch verkleinert. Die KI sieht Bilder und PDFs und liest den Text aus Word- und Textdateien. Die Originale werden dauerhaft gespeichert und sind für den Bau der Website abrufbar.
- Alle Chats werden dauerhaft gespeichert (auch die ohne Bestellung), samt Dateien, Angebot und Bestellung.
- Nach der Bestellung zeigt der Chat „Your website is in progress“ (bzw. in der gewählten Sprache)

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

Live: **https://nordwave.toni-sagmeister11.workers.dev**. Eine eigene Domain kannst du im Cloudflare-Dashboard verbinden.

Der Speicher für Gespräche und Bestellungen (`NORDWAVE_KV`) ist bereits angelegt und in `wrangler.toml` eingetragen.

### API-Key im Dashboard eintragen (ohne Terminal)

Cloudflare-Dashboard → Workers & Pages → **nordwave** → Settings → Variables and Secrets → Add:
- `ANTHROPIC_API_KEY` (Typ: Secret): dein Claude-API-Key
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

Alle Bestellungen ansehen:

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

Mögliche Status: `in_progress`, `preview_ready`, `awaiting_payment`, `delivered`, `cancelled`.

## KI-Modell und Aufwand

- Modell: **Claude Sonnet 5.5** (`MODEL` in `wrangler.toml`)
- Verkaufschat: Aufwand `low` (schnelle, günstige Antworten; änderbar über `CHAT_EFFORT` in `wrangler.toml`)
- Bau der Website: Beim Erstellen des Angebots entscheidet Claude selbst anhand von Größe und Umfang, ob `low`, `medium` oder `high` nötig ist. Der Wert wird in der Bestellung gespeichert (`quote.buildEffort`), der Kunde sieht ihn nicht.

## Bei Google gefunden werden

Die Seite liefert automatisch `/robots.txt` und `/sitemap.xml`. Außerdem:

1. Eigene Domain verbinden (z. B. nordwave.at oder .com) statt der `workers.dev`-Adresse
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

## Nächste Ausbaustufe (noch nicht enthalten)

Ziel: Die KI erledigt alles selbst, ohne dass du eingreifen musst. Kein Hosting, der Kunde bekommt die fertigen Dateien.

1. Automatische Erstellung der Website aus dem Briefing und den Inhalten, die der Kunde im Chat schickt (Aufwand low/medium/high wie im Angebot festgelegt)
2. Vorschau-Link mit Wasserzeichen (nicht herunterladbar)
3. Änderungswünsche im Chat → KI baut sie ein → neue Vorschau
4. Freigabe → Zahlung an Nordwave über Stripe Checkout
5. Nach erfolgreicher Zahlung automatisch: Download-Link (ZIP) mit Anleitung zum Online-Stellen
6. Zahlungsfunktionen in Kunden-Websites über das eigene Stripe-Konto des Kunden
7. E-Mail-Benachrichtigungen an den Kunden
