# Architektur

## Leitgedanke

Genau ein Modul weiß, wie das Spiel **aussieht**. Alles andere — Netzwerk,
Gesten, Audio, Scoring, Führung — weiß davon nichts. Diese Naht ist die
wichtigste Eigenschaft des Codes, weil die Visuals das sind, was sich am
häufigsten ändern wird.

## Schichten

```
  Handy (public/controller/)
    Touch-Events  ->  normalisierte Eingabe {x, y, spread, spin, burst}
    kennt keine Spielregeln, keine Visuals, keinen Punktestand ausser dem eigenen
        |
        |  WebSocket, ~30 Hz
        v
  Server (server/index.js)
    HTTP-Auslieferung + ein Spielraum
    vergibt id / hue / symmetry, reicht Eingaben weiter, verteilt Punktestand zurueck
    kennt keine Visuals und rechnet nichts aus
        |
        v
  Display (public/display/game.js)                     <- die Spielschleife
    Roster, Eingabe-Abklingen, Audio-Analyse, Scoring-Takt, Fuehrung, HUD
    laedt und wechselt Visuals zur Laufzeit
        |
        |  FrameState pro Frame   /   territory() ein paar Mal pro Sekunde
        v
  Visual (public/display/visuals/*.js)                 <- das Aussehen
    fluid-swarm (WebGL2)  |  blobs (Canvas2D)  |  dein naechstes
```

## Datenfluss eines Fingers

1. `pointermove` auf dem Handy → Gestenerkennung → `input.x/y` gesetzt.
2. Sende-Timer (30 Hz) schickt `{t:'input', ...}` nur wenn sich etwas geändert hat.
3. Server klemmt die Werte in ihren Wertebereich und leitet an das Display weiter.
4. `game.js` schreibt sie in das Spielerobjekt. `burst` wird nur *hochgesetzt* —
   das Abklingen macht die Spielschleife, nicht das Handy.
5. Jeder Frame: `visual.frame(state)` mit dem kompletten `FrameState`.
6. Alle 0,4 s: `visual.territory()` → Anteile → Balken am Bildrand → Server →
   jedes Handy bekommt seinen Platz.

## Warum das Display rechnet, nicht der Server

Der Punktestand entsteht aus Pixeln. Nur das Display sieht Pixel. Ihn auf dem
Server nachzubauen hieße, die Simulation zweimal zu schreiben und synchron zu
halten. Der Server ist deshalb bewusst dumm: er ist ein Router mit
Spielerverwaltung. Das kostet Manipulationssicherheit — irrelevant für ein Spiel,
bei dem alle im selben Raum sitzen.

## Der FrameState

Alles, was ein Visual je über die Welt wissen muss, an einer Stelle:

```js
state = {
  dt, time, width, height,
  players: [{ id, hue, symmetry, input: { x, y, spread, spin, burst } }],
  audio:   { level, bass, mid, high, beat, onset }
}
```

Braucht ein Visual etwas Neues, wird es **hier** ergänzt — nicht im Visual
beschafft. Ein Visual, das selbst am Socket oder am DOM zieht, hat die Naht
kaputtgemacht.

Vollständiger Vertrag: [`../public/display/visuals/CONTRACT.md`](../public/display/visuals/CONTRACT.md)

## Audio

`audio.js` liefert bewusst nur **sechs** Zahlen. Ein FFT-Array durchzureichen
wäre einfacher gewesen, hätte aber jedes Visual gezwungen, Bandaufteilung und
Onset-Erkennung selbst zu erfinden — und damit jedes Visual anders auf dieselbe
Musik reagieren lassen.

- `level, bass, mid, high` — geglättete Bandenergien aus einer 2048er FFT
- `beat` — Hüllkurve, springt bei einem Onset auf 1 und klingt ab
- `onset` — nur in dem einen Frame `true`, in dem etwas erkannt wurde

Onset = Spectral Flux über die untere Spektrumshälfte gegen einen laufenden
Mittelwert. Kein Tempo-Tracking. Ohne Audioquelle läuft ein 120-bpm-Ersatztakt,
damit man auch stumm entwickeln kann.

## Das Fluid-Visual im Detail

Standard-Stam-Solver auf der GPU, alles in WebGL2-Framebuffern:

```
Partikel splatten additiv  ->  Velocity-Feld  und  Dye-Feld
Curl -> Vorticity-Confinement -> Divergenz -> Druck (18 Jacobi-Iterationen)
     -> Gradient abziehen -> Velocity advektieren -> Dye advektieren
Display-Shader: 4 Dye-Kanaele x Spielerfarbe -> Bild
```

- Schwarm auf der **CPU** (220 Partikel pro Spieler, Feder auf ein rotierendes
  Ziel plus Beat-Kick), Fluid auf der **GPU**. Die Partikel gehen als ein
  einziger `POINTS`-Draw pro Feld rüber, nicht als Draw pro Partikel.
- Auflösungen: Velocity/Druck 192², Dye 384², Scoring 64². Bewusst niedrig; das
  Fluid muss nicht scharf sein, es muss flüssig laufen.
- Die Partikelform im Fragment-Shader ist eine `n`-zählige Sternfunktion —
  daher die `symmetry` pro Spieler.

Warum das Dye-Feld vier Kanäle hat statt einer gemischten RGB-Farbe, und was das
kostet: [ENTSCHEIDUNGEN.md, ADR-004](ENTSCHEIDUNGEN.md).

## Ein neues Visual anlegen

1. Datei unter `public/display/visuals/` anlegen, Default-Export nach
   `CONTRACT.md`.
2. Eintrag in `visuals/index.js` (der Import ist lazy — ein kaputtes
   Experiment reißt das Display nicht mit).
3. Umschalten: Dropdown, Taste `v`, oder direkt `?v=<id>` in der URL.

Server, Controller und Spielschleife bleiben unangetastet. `blobs.js` ist
absichtlich kurz und ohne GPU-Tricks — als Vorlage zum Kopieren.
