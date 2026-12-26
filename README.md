# Showquiz

Ein Partyspiel im Stil einer großen TV-Show: Zwei Teams spielen zehn Spiele gegeneinander, Spiel 1 bringt einen Punkt, Spiel 10 zehn Punkte. Der Fernseher oder Beamer zeigt die Show, der Spielleiter steuert sie vom Laptop oder Handy, und alle Mitspieler antworten, buzzern und tippen auf ihren eigenen Handys. Es gibt nichts zu installieren, die Handys öffnen einfach eine Webseite.

## Starten

Voraussetzung ist Node.js ab Version 20.

```bash
npm install
npm start
```

Im Terminal erscheinen danach drei Adressen und die Spielleiter-PIN:

```
  Showquiz läuft: Die große Weihnachtsshow
  Fernseher:   http://192.168.1.20:3000/tv
  Spielleiter: http://192.168.1.20:3000/gm   PIN 4821
  Handys:      http://192.168.1.20:3000/play
```

1. Öffne die Fernseher-Adresse auf dem Rechner am Beamer oder Fernseher. Einmal klicken schaltet den Ton frei, die Taste F schaltet auf Vollbild.
2. Öffne die Spielleiter-Adresse auf deinem Laptop oder Handy und gib die PIN ein.
3. Die Mitspieler scannen den QR-Code auf dem Fernseher. Alle Geräte müssen im selben WLAN sein.

Die PIN bleibt gleich, bis du `data/gm-pin.txt` löschst. Der Spielstand wird laufend in `data/state.json` gespeichert, ein Neustart des Servers verliert also nichts. Handys, die kurz die Verbindung verlieren oder neu laden, landen automatisch wieder bei ihrem Namen und Team. Jedes Gerät schickt alle paar Sekunden einen Herzschlag: Hängt eine Verbindung nur noch scheinbar (Handy im Standby, WLAN gewechselt), baut es sie selbst neu auf und holt den aktuellen Stand, statt einen alten Begriff oder eine alte Frage zu zeigen.

Für Abwechslung merkt sich die Show, welche Runden schon liefen: „Neue Show“ mischt einen Ablauf mit Showlänge neu und nimmt zuerst, was noch nicht dran war. Ein Film, ein Lied oder ein Begriff kommt in einer Show nur einmal vor, auch über Spiele hinweg (Filmmusik, Emoji-Filme, Filmszenen). Bei „Lieder raten“ und „Liedermix“ spielt der Fernseher erst 3, dann 5, dann 10 Sekunden; wer zuerst richtig tippt, bekommt 3 Punkte, dann 2, dann 1. Ausschnitte bei „Filme raten“ laufen genauso, nur 5, 10 und 20 Sekunden lang.

Unter „Welche Fragen?“ wählt der Spielleiter in der Lobby „Gemischt“ (Fragen zufällig) oder eins von 5 festen Fragen-Sets. Im Set spielt jedes Fragespiel seine 5 Runden (Malen, Emoji-Filme und Vormachen je 6, damit beide Teams gleich oft dran sind), die 5 Leichten eine Runde mit 1 Punkt pro richtiger Antwort. So lässt sich die Show fünfmal mit anderen Fragen spielen. Daneben gibt es zwei Fragen-Modi mit ganz eigenen Fragen für dieselben Spiele: „Silvester“ (Feuerwerk, Bräuche, Partyhits, Dinner for One) und „Memes & Witze“ (Internet-Memes, Meme-Songs, Film-Memes). Ein Modus ist ein Topf, aus dem jede Show neu zieht, schreibt Spielnamen und Regeln passend um (aus „Plätzchen-Alarm“ wird „Raketen-Alarm“) und schaltet sein Theme ein: Silvester das Mitternachts-Theme, Memes & Witze das neue Meme-Theme mit Emoji-Effekt. In `weihnachten.json` stehen die Modi unter `modes`, ihre Fragen tragen `"set": "silvester"` bzw. `"set": "memes"` und kommen im Modus „Gemischt“ nie vor. Bei den Emoji-Filmen geht jedes Emoji der Handy-Tastatur, höchstens drei.

### Mehrere Shows gleichzeitig

Auf einem Server können beliebig viele Shows unabhängig voneinander laufen. Jede Show hat einen Show-Code, der hinten an die Adresse kommt: `/tv?r=stern`, `/gm?r=stern`, `/play?r=stern`. Auf der Startseite lässt sich der Code eintippen oder mit „Neue Show“ würfeln, die drei Links tragen ihn dann mit. QR-Code, Spielstand, Spieler und hochgeladene Bilder gehören jeweils nur zu dieser Show. Ohne Code läuft alles wie bisher in der normalen Show, alte Links funktionieren weiter. Die Spielleiter-PIN ist für alle Shows dieselbe.

Lokal liegt der Spielstand der normalen Show weiter in `data/state.json`, jede weitere Show bekommt `data/rooms/<code>/`. Der lokale Server hält höchstens 50 Shows gleichzeitig (`MAX_ROOMS`). Auf Cloudflare ist jede Show ein eigenes Durable Object.

### Einstellungen

| Variable | Bedeutung | Standard |
| --- | --- | --- |
| `PORT` | Port des Servers | `3000` |
| `GM_PIN` | Feste Spielleiter-PIN | zufällig, gespeichert in `data/gm-pin.txt` |
| `SHOW` | Welche Show aus `content/shows/` geladen wird | `weihnachten` |
| `PUBLIC_URL` | Adresse für QR-Code und Links, falls die automatisch erkannte nicht passt | `http://<LAN-IP>:<PORT>` |
| `DATA_DIR` | Ordner für Spielstand und PIN | `data/` |

Beispiel: `GM_PIN=2412 PORT=8080 npm start`

## Online stellen mit Cloudflare

Die App läuft auch kostenlos auf Cloudflare Workers. Die Seiten kommen dann aus `public/`, die Live-Verbindungen und der Spielstand laufen über ein Durable Object mit derselben Spiellogik. So braucht niemand einen Laptop als Server, und die Handys müssen nicht im selben WLAN sein.

Einmalig einrichten (kostenloses Cloudflare-Konto genügt):

```bash
npx wrangler login
npx wrangler secret put GM_PIN      # PIN für den Spielleiter festlegen
npm run deploy
```

Danach steht die Adresse im Terminal, etwa `https://quizshowlive.<dein-name>.workers.dev`. Fernseher, Spielleiter und Handys öffnen `/tv`, `/gm` und `/play` unter dieser Adresse. Der QR-Code zeigt automatisch auf die richtige Adresse.

Lokal testen lässt sich die Cloudflare-Variante mit `npm run dev`. Die PIN steht dann in `.dev.vars` (`GM_PIN=1234`).

**Automatisch bei jedem Merge:** Die GitHub Action in `.github/workflows/ci.yml` führt bei jedem Pull Request die Tests aus. Nach einem Merge in `main` veröffentlicht sie die App, sobald im Repo unter Settings → Secrets → Actions die Werte `CLOUDFLARE_API_TOKEN` (Vorlage „Edit Cloudflare Workers“), `CLOUDFLARE_ACCOUNT_ID` und `GM_PIN` (die Spielleiter-PIN) hinterlegt sind. Dann ist kein Terminal nötig.

## Die Spiele

| Typ | Was passiert |
| --- | --- |
| `mc` | Multiple Choice, alle antworten gleichzeitig |
| `music` | Die Spieluhr auf dem Fernseher spielt eine Melodie, welches Lied ist es? |
| `tf` | Wahr oder gelogen |
| `buzz` | Buzzer-Frage, wer zuerst drückt, antwortet laut, der Spielleiter bewertet. Mit `hints` (Liste) gibt der Spielleiter nach `q` weitere Hinweise einzeln frei, von schwer zu leicht |
| `reveal` | Bilderrätsel: ein Bild deckt sich Stück für Stück auf (Kacheln oder Zoom), Buzzer pausiert |
| `estimate` | Schätzfrage, wer näher dran ist, gewinnt |
| `stop10` | Stopp bei 10: die Uhr verschwindet nach 3 Sekunden, wer stoppt am genauesten bei 10,00? |
| `sort` | Zeitstrahl: Einträge in die richtige Reihenfolge bringen |
| `tap` | 10 Sekunden so oft wie möglich tippen, die Schlitten fahren auf dem Fernseher mit |
| `live` | Aufgabe im Raum, der Spielleiter trägt das Ergebnis ein |

Jede gewonnene Runde bringt sofort 1 Punkt (`"scoring": "round"` in der Show). Wer am Ende die meisten Punkte hat, gewinnt. Mit `"scoring": "position"` gilt die frühere Wertung: Spiel n bringt n Punkte, der Spielleiter vergibt sie am Spielende. Der Spielleiter kann jederzeit korrigieren, Spiele überspringen oder zu einem Spiel springen.

### Hilfen für den Spielleiter

- **Rückgängig** nimmt die letzte Aktion zurück (falsch gewerteter Buzzer, zu früh aufgelöst, aus Versehen weitergeklickt), bis zu zehn Schritte. Punkte, Antworten und die Uhr stehen danach wieder wie vorher.
- **Noch 10 Sekunden ansagen** startet einen Countdown auf Fernseher und Handys, wenn alle auf Nachzügler warten. Danach geht es von selbst weiter, was auf den Handys schon eingetippt ist, wird mitgenommen.
- **Anstoßen**: Nach dem ersten Spiel hinter der Mitte der Show bitten Fernseher und Handys einmal zum Anstoßen auf den Sieger dieses Spiels.
- **Baum-Finale**: Im Raum liegen gedruckte Bäume mit den Zahlen 1 bis 100. Nach dem letzten Spiel nennt der Fernseher eine zufällige Zahl. Wer vorne liegt, sucht sofort los, alle anderen je nach Rückstand später (Vorgabe: 3 Sekunden pro Punkt, die Letzten höchstens 45 Sekunden). Schon in den Pausen sehen alle, wie viele Sekunden Vorsprung sie haben. Wer den Baum findet, drückt „Gefunden!“, der Spielleiter bestätigt. Dieser Fund gewinnt die Show. An, aus und einstellen lässt es sich im Spielleiter bis zum Finale, auch mitten in der Show. Die Vorgabe steht unter `finale` in der Show-Datei.
- **Siegerehrung** (am Ende): Der Fernseher ehrt alle einzeln, vom letzten Platz bis zum Sieg, mit allem, was sie heute geschafft haben. Danach kommen die Auszeichnungen.
- **Auszeichnungen zeigen** (im Finale) ehrt einzelne Leute, zum Beispiel Buzzer-Blitz, Flunker-Genie oder Blitzreaktion. Jedes Handy zeigt außerdem, was die Person heute geschafft hat. Die Liste steht in `server/game.js` unter `AWARDS`.

## Eigene Inhalte

Inhalte und Aussehen sind reine Daten, dafür muss kein Code angepasst werden.

- **Themes** stehen in `content/themes.json`: Farben, Schriften, Teamnamen, Icons, Hintergrundbilder und Effekte (Schnee, Glut, Funken). Mitgeliefert sind Weihnachten (Kaminabend), Silvester (Mitternacht) und Winter (Polarnacht). Der Spielleiter wechselt das Theme live.
- **Shows** liegen in `content/shows/`. Eine Show ist eine Liste von Spielen mit Titel, Regeln und Runden (`items`). Kopiere `weihnachten.json`, passe die Fragen an und starte mit `SHOW=meineshow npm start`.
- **Showlängen** stehen in der Show unter `lengths`: pro Länge die Spiele (`id`), wie viele Runden (`n`, werden zufällig gezogen) und wo ein Block beginnt (`block`). `defaultLength` ist die Länge einer neuen Show, `alles` nimmt den kompletten Ablauf aus `games`. Der Spielleiter wählt die Länge in der Lobby und sieht die geschätzte Dauer.
- **Fragen-Sets**: `sets` in der Show gibt die Zahl der Sets an, jede Frage mit `"set": k` gehört zu Set k. Fragen ohne `set` gibt es nur im gemischten Modus. Spiele ganz ohne `set` (Filmszenen, Spiele ohne Fragen) ziehen auch im Set zufällig.
- **Feste Runden**: `always` in der Show nennt je Spiel Fragen oder Begriffe, von denen in jeder Show genau eine sicher drankommt, bis zum Zeitpunkt `until`. Danach sind es normale Runden im Topf.
- **Fragenkatalog**: Im Spielleiter öffnet der Stift an einem Spiel den Editor. „Fragen aus dem Katalog“ zeigt alle vorhandenen Fragen für dieses Spiel zum Ankreuzen, mit Suche, Fragen-Modi und passenden Fragen aus anderen Spielen; „Eigene Frage“ schreibt eine neue. „Fragen wählen“ nimmt ein Spiel dazu und öffnet gleich den Katalog. Der Katalog ist die Show-Datei selbst, neue Fragen dort erscheinen automatisch.
- **Bilder** gehören nach `public/assets/` und werden mit `/assets/...` eingebunden.

Probelauf allein: Im Spielleiter öffnet „Test-Handy öffnen“ bei jedem Klick ein weiteres Handy als eigenen Spieler (`/play?test=1`, `/play?test=2` …), alles in einem Browser.

Ein Beispiel für eine Runde je Spieltyp:

```json
{ "q": "Aus welchem Land stammt der Adventskranz?", "o": ["Deutschland", "Schweden", "Österreich", "England"], "a": 0 }
{ "q": "Lametta wurde früher aus echtem Silber hergestellt.", "a": true }
{ "q": "In welchem Jahr erschien „Last Christmas“?", "a": 1984, "unit": "" }
{ "img": "/assets/figures/schneemann.svg", "a": "Der Schneemann", "mode": "tiles" }
{ "q": "Welches Lied ist am ältesten?", "list": ["Stille Nacht", "Jingle Bells"], "years": [1818, 1857], "start": [1, 0] }
```

## Show-Effekte am Fernseher

Der Fernseher bekommt zusätzlich ein paar Showmomente. Die Handys laden davon nichts, nur die Sieger sehen im Finale kurz einen Funkenregen.

- **Bühnenlicht**: Bei Spielkarte, Pause und Finale liegt ein langsam wabernder Farbverlauf hinter der Show. Er ist ein direkter three.js-Nachbau von [ShaderGradient](https://github.com/ruucm/shadergradient) (Voreinstellung „Halo“) ohne React. Die drei Farben stehen je Theme unter `gradient` in `content/themes.json`.
- **3D-Logo**: In der Lobby und im Finale fliegt ein goldener Stern aus rund 50 000 Gaussian Splats zusammen, gerendert mit [Spark](https://github.com/sparkjsdev/spark). Die Farbe steht je Theme unter `star`.
- **Flammenrahmen** aus [Canvas UI](https://github.com/DavidHDev/canvas-ui) (Flame Wrap): Wer vorne liegt, brennt im Punktestand in seiner Farbe. Dazu brennen der Buzzer-Name, die gesuchte Baumnummer im Finale, der Sieger und ein „Kopf an Kopf!“-Schild in der Pause, wenn das nächste Spiel die Führung noch drehen kann. Im Code markiert `data-flame="Farbe"` in `public/js/views.js`, was brennt.
- **Funkenregen** im Finale aus Canvas UI (Blaze).

Alles steckt in `public/js/showfx.js`. Ohne WebGL2 oder mit „Bewegung reduzieren“ bleibt die Show wie vorher. Unten rechts am Fernseher (Maus bewegen) schaltet **Effekte an/aus** alles ab, falls ein älterer Laptop ruckelt; die Wahl merkt sich der Browser.

Die Bibliotheken liegen fertig in `public/vendor/`, damit die Show auch ohne Internet im WLAN läuft: three.js 0.181.2 und Spark 2.4.0 (beide MIT) sowie Flame Wrap und Blaze aus Canvas UI (MIT mit Commons Clause: Nutzung in der eigenen App erlaubt, die Komponenten selbst dürfen nicht weiterverkauft werden). Die Canvas-UI-Dateien sind die Vanilla-Fassungen, nur von TypeScript nach JavaScript übersetzt:

```bash
npx esbuild src/lib/FlameWrap/FlameWrapVanilla.ts --bundle --format=esm --outfile=public/vendor/canvas-ui/flame-wrap.js
```

## Aufbau

- `server/game.js`: die Spiellogik als reine Zustandsmaschine. Lösungen bleiben auf dem Server, bis aufgelöst wird; Fernseher und Handys bekommen nur, was sie anzeigen dürfen.
- `server/hub.js`: Rollen (Fernseher, Spielleiter mit PIN, Spieler mit Geräte-Schlüssel) und das WebSocket-Protokoll, unabhängig vom Hosting.
- `server/index.js`: der Node-Server mit Express und WebSockets für den Betrieb im eigenen WLAN.
- `worker/index.js`: dieselbe App als Cloudflare Worker mit Durable Object.
- `server/store.js`: speichert den Spielstand.
- `public/`: die drei Oberflächen (`tv.html`, `gm.html`, `play.html`) mit gemeinsamem Stylesheet und Darstellung in `public/js/views.js`.

## Tests

```bash
npm test
```

Die Tests prüfen jede Spielart, die Wertung, dass Lösungen und Schlüssel nicht vorzeitig bei Fernseher oder Handys landen, und spielen über echte Verbindungen mit zwölf Handys gleichzeitig (genau ein Buzzer gewinnt, Handys kommen nach einem Abbruch zurück).
