# chromaswarm

Ein lokales Mehrspieler-Spiel für **einen Bildschirm oder Beamer** und **beliebig
viele Handys als Controller**. Auf der Leinwand läuft eine audioreaktive
Visualisierung; jeder Spieler steuert einen Schwarm, der Farbe in ein
Flüssigkeits-Feld malt. Das Farbfeld ist gleichzeitig die Punktetafel: **wer mehr
Fläche hält, führt.**

> Status: **Prototyp**. Das Ziel dieser Version ist ein Gefühl für Steuerung,
> Fluss und Lesbarkeit — nicht ein fertiges Spiel.

## Loslegen

```bash
npm install
npm start
```

- Beamer/Rechner: `http://localhost:8080/display/`
- Handys (gleiches WLAN): die IP-Adresse, die beim Start ausgegeben wird,
  z. B. `http://192.168.1.42:8080/controller/`

Auf dem Display oben links Audio wählen: **Mikrofon** (Musik im Raum) oder eine
**Audiodatei**. Ohne Audio läuft ein ruhiger 120-bpm-Ersatztakt weiter, damit
man auch stumm testen kann.

Tasten auf dem Display: `h` HUD aus, `v` Visual wechseln, `f` Vollbild.

## Steuerung (Handy)

| Geste | Parameter | Wirkung |
|---|---|---|
| Ziehen | Position | wohin dein Schwarm strebt |
| Zwei Finger spreizen | `spread` | **eng** = kräftige Farbe, kleine Fläche · **weit** = blasse Farbe, große Fläche |
| Zwei Finger drehen | `spin` | Drall, verwirbelt fremde Farbe |
| Tippen | `burst` | Impuls; auf dem Beat am stärksten |
| Farbkreis antippen | `color` | Malfarbe wählen (nur von `kaleidoscope` genutzt) |
| Achsen +/− | `axes` | Anzahl Spiegelachsen (nur von `kaleidoscope` genutzt) |
| Pinsel antippen | `shape` | Rauch/Linie/Form/Funken (nur von `kaleidoscope` genutzt) |
| Trigger antippen | `trigger` | Immer/Bass/Mitten/Höhen (nur von `kaleidoscope` genutzt) |

Der Spread-Regler ist der eigentliche Spielkern: **Dichte gegen Fläche.**
Dicht überschreibt gegnerische Farbe, breit deckt mehr ab, hält aber schlechter.

## Spielprinzip

- Farbe verblasst langsam (`DYE_DISSIPATION`). Fläche muss **gehalten** werden,
  nicht nur einmal erobert — das hält das Bild in Bewegung und erlaubt Aufholjagden.
- Umkämpfte Zonen entsättigen, gehaltene Zonen leuchten. Führung ist ohne HUD lesbar.
- Zusätzlich: dünne Farbbalken am unteren Bildrand, und jedes Handy sieht seinen
  eigenen Anteil und Platz.
- Neben der Farbe hat jeder Spieler eine **n-zählige Partikelform** als Signatur —
  wichtig bei Farbfehlsichtigkeit und bei vermischtem Bild.

## Dokumentation

- **[docs/KONZEPT.md](docs/KONZEPT.md)** — der Denkweg: welche Spielrahmen und Visual-Engines erwogen wurden, was gewählt wurde und warum, was bewusst fehlt
- **[docs/ENTSCHEIDUNGEN.md](docs/ENTSCHEIDUNGEN.md)** — jede Entscheidung einzeln: Kontext, Entscheidung, Konsequenz (inkl. der Kosten)
- **[docs/VARIANTE-RHYTHMUS.md](docs/VARIANTE-RHYTHMUS.md)** — offene Alternative: Tippen im Beat schaltet die Audioreaktivität überhaupt erst frei. Noch nicht gebaut, inkl. Latenz-Risiko und Testplan
- **[docs/ARCHITEKTUR.md](docs/ARCHITEKTUR.md)** — Schichten, Datenfluss, wie das Fluid-Visual intern arbeitet
- **[public/display/visuals/CONTRACT.md](public/display/visuals/CONTRACT.md)** — die Plugin-Schnittstelle für neue Visuals

## Architektur

```
server/index.js          HTTP + WebSocket, ein Raum, Eingaben rein / Punktestand raus
public/shared/protocol.js  Nachrichten und die normalisierte Eingabe (x,y,spread,spin,burst)
public/controller/       Handy: Gesten -> normalisierte Eingabe. Kennt keine Spielregeln.
public/display/game.js   Spielschleife: Netzwerk, Audio, Scoring, Führung, Visual-Hotswap
public/display/audio.js  FFT -> {level, bass, mid, high, beat, onset}
public/display/visuals/  austauschbare Visuals
```

### Visuals sind austauschbar — das ist der Punkt

Ein Visual ist das **einzige** Modul, das weiß, wie das Spiel aussieht.
Netzwerk, Eingabe, Audio, Scoring und Führung liegen außerhalb und werden pro
Frame hineingereicht. Ein neues Visual anzulegen erfordert **keine** Änderung an
Server, Controller oder Spielschleife.

Siehe **[`public/display/visuals/CONTRACT.md`](public/display/visuals/CONTRACT.md)**
für die vollständige Schnittstelle. Kurz:

```js
export default {
  id, label, context: 'webgl2' | '2d',
  init(ctx), resize(w, h),
  frame(state),        // state: { dt, time, players[].input, audio{...} }
  territory(),         // { [playerId]: anteil 0..1 }  -> das Spiel, ohne dass du es kennst
  dispose()
};
```

Neues Visual: Datei unter `public/display/visuals/` anlegen, in
`visuals/index.js` eintragen — fertig. Umschalten im Dropdown, per `v`-Taste
oder per URL `?v=<id>`.

Mitgeliefert:

- **`fluid-swarm`** — die eigentliche Idee. GPU-Fluidsimulation (WebGL2), CPU-Schwarm,
  Partikel splatten Farbe und Bewegung ins Feld.
- **`blobs`** — bewusst simpel, Canvas2D, ~100 Zeilen. Existiert als lesbare
  Referenz und als Beweis, dass die Naht hält.
- **`kaleidoscope`** — testweise. Jeder Strich wird `axes`-fach um die Bildmitte
  gespiegelt (Diedergruppe), Farbe ist frei aus einer geteilten Palette wählbar
  statt fester Spieler-Hue. Zusätzlich unabhängig wählbar: `shape` (Rauch/Linie/
  Form/Funken) und `trigger` (Immer/Bass/Mitten/Höhen — malt nur, wenn das Band
  laut genug ist). Punkte gibt's nur für Farben, die kein anderer Spieler gerade
  auch benutzt, mit abnehmendem Grenzertrag pro Farbe — siehe
  [docs/ENTSCHEIDUNGEN.md, ADR-013/014](docs/ENTSCHEIDUNGEN.md).

## Bekannte Grenzen dieses Prototyps

- **Maximal 4 Spieler im Fluid-Visual.** Das Dye-Feld hat vier Kanäle, einen pro
  Spieler — dadurch ist der Flächenanteil exakt statt geraten. Mehr Spieler heißt
  eine zweite Dye-Textur, kein Redesign. `blobs` hat diese Grenze nicht.
- Kein Rundenende, keine Siegbedingung, kein Punktestand über Zeit — nur der
  laufende Flächenanteil.
- Ein Raum pro Server. Kein Rejoin nach Verbindungsabbruch (Seite neu laden).
- Kein QR-Code auf der Lobby-Seite, nur die URL.
- Onset-Erkennung ist eine simple Spectral-Flux-Schwelle, kein Tempo-Tracking.

## Nächste sinnvolle Schritte

1. Rundenstruktur: 90 Sekunden, Sieger ist der höchste Durchschnitt — nicht der
   Stand in der letzten Sekunde.
2. Comeback-Mechanik: Wer hinten liegt, bekommt mehr Farbdichte pro Partikel.
3. Zweites, ganz anderes Visual, um den Plugin-Schnitt wirklich zu prüfen
   (z. B. Reaction-Diffusion oder Voronoi-Territorien).
4. QR-Code in der Lobby.
