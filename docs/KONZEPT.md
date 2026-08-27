# Konzept

Wie aus „bunte audioreaktive Visuals, an denen mehrere Leute drehen" ein Spiel
wurde. Dieses Dokument hält den Denkweg fest — auch die Wege, die wir *nicht*
gegangen sind, damit sie später nicht versehentlich neu diskutiert werden.

## Ausgangspunkt

Die ursprüngliche Idee:

- Mehrere Leute spielen **am gleichen Gerät / vor dem gleichen Beamer**.
- Auf der Leinwand läuft eine **bunte, audioreaktive Visualisierung**.
- **Jeder Spieler verändert Parameter** dieser Visualisierung, dadurch wandelt
  sie sich fortlaufend.
- Als Nebeneffekt sollen tolle Visuals entstehen — es soll aber **ein Spiel**
  sein, kein VJ-Tool.

Offen war: Wie wird gesteuert? Was ist das Ziel beim Parameterdrehen? Woran
sieht man, wer führt?

## Das Kernproblem

„Parameter verändern" ist keine Spielhandlung, solange es keine Richtung gibt.
Und die naheliegende Richtung — „mach es schön" — ist nicht messbar. Wir
brauchten ein Ziel, das

1. eine Maschine objektiv bewerten kann,
2. sich für den Spieler wie eine Handlung anfühlt, nicht wie ein Mischpult,
3. beim Verfolgen **automatisch** interessante Visuals erzeugt.

## Vier erwogene Spielrahmen

| | Rahmen | Idee | Warum nicht |
|---|---|---|---|
| A | **Ziel-Visual** | Ein Zielzustand wird gezeigt, alle steuern das Live-Bild dorthin; Abstand im Parameterraum = Score | Sauber messbar, aber das Spiel wird ein Suchvorgang. Belohnt Präzision, nicht Präsenz. Als *Modus* später interessant. |
| B | **Revier / Tauziehen** | Jeder hat eine Farbe; wer mehr Fläche hält, führt | **Gewählt.** Siehe unten. |
| C | **Rhythmus-Duell** | Treffer auf den Beat geben Kontrolle über Parameter | Sehr partytauglich, koppelt aber Spielspaß an Timing-Skill. **Wurde später in einer stärkeren Fassung wieder aufgegriffen — siehe [VARIANTE-RHYTHMUS.md](VARIANTE-RHYTHMUS.md).** |
| D | **Kooperativ + Saboteur** | Alle stimmen auf Harmonie, einer auf Chaos | Braucht viele Leute und eine Abstimmungsphase. Ein anderes Spiel, nicht dieses. |

### Warum B

Der entscheidende Vorteil von Revier: **das Bild ist die Punktetafel.** Es
braucht kein HUD, keine Zahlen, keinen Fortschrittsbalken. Wer führt, sieht man,
weil der Bildschirm seine Farbe trägt. Damit erfüllt B Punkt 3 der Anforderung
von selbst — die Handlung „Fläche erobern" *ist* die Handlung „das Bild
verändern". Es gibt keinen Konflikt zwischen Spielen und Schönsein.

A und B schließen sich nicht aus: A liefert Struktur (messbare Ziele), B liefert
Darstellung (Farbdominanz statt Zahlen). Aktuell ist nur B umgesetzt.

## Von oben nach unten war Schluss — bottom up weiter

An diesem Punkt hing alles am konkreten Visual: Ob „Revier" funktioniert, hängt
davon ab, ob man Besitz überhaupt sehen kann. Also drei konkrete Engines
gegeneinander:

| | Engine | Stärke | Schwäche |
|---|---|---|---|
| 1 | **Fluid-Simulation** (Navier-Stokes, Dye-Feld) | Sieht garantiert gut aus; Verdrängung ist physikalisch echt und fühlt sich sofort nach Kampf an | Man besitzt nichts Konkretes. Taktik flach. |
| 2 | **Partikelschwärme** (Boids) | Besitz glasklar; echte Taktik; Eroberung durch lokale Überzahl | Allein eher technisch als psychedelisch |
| 3 | **Voronoi / Reaction-Diffusion** | Revier ist buchstäblich die Landkarte, Scoring trivial | Sieht aus wie eine Strategiekarte, nicht wie ein VJ-Set |

### Gewählt: 1 + 2 kombiniert

**Du steuerst einen Schwarm, der Farbe in ein Fluid malt.**

- Der **Schwarm** ist deine Einheit — klarer Besitz, Taktik, Gefühl von Kontrolle.
- Das **Fluid** ist die Leinwand — Schönheit, Verwirbelung, Audioreaktivität.
- Das **Dye-Feld** ist die Punktetafel — Farbanteil = Führung, ohne HUD.

Jede Schicht macht genau das, worin sie gut ist. Und: Farbe verblasst langsam.
Fläche muss **gehalten** werden, nicht einmal erobert. Das hält das Bild
dauerhaft in Bewegung und ermöglicht Aufholjagden.

## Steuerung

Erwogen: geteilte Tastatur (billig, fühlt sich bei kontinuierlichen Werten
schlecht an), Gamepads (beste Latenz, Analogsticks ideal, aber max. ~4 und keine
privaten Anzeigen), **Handys über einen lokalen Webserver** — gewählt.

Handys gewinnen, weil sie beliebig viele Spieler erlauben, keine Hardware
brauchen und jedem Spieler ein **privates Display** geben. Letzteres brauchen
spätere Modi zwingend (geheime Ziele in A, die Saboteur-Rolle in D). Preis ist
Netzwerklatenz — dagegen hilft, dass alle Eingaben auf dem Display geglättet
werden (siehe [ENTSCHEIDUNGEN.md](ENTSCHEIDUNGEN.md), ADR-006).

### Gestenbelegung

| Geste | Parameter | Spielerische Wirkung |
|---|---|---|
| Ziehen | Position `x, y` | wohin dein Schwarm strebt |
| Zwei Finger spreizen | `spread` | **eng** = kräftige Farbe, kleine Fläche · **weit** = blasse Farbe, große Fläche |
| Zwei Finger drehen | `spin` | Drall / Vorticity — verwirbelt fremde Farbe, defensiv |
| Tippen | `burst` | Impuls; auf dem Beat am stärksten |

**`spread` ist der eigentliche Spielkern: Dichte gegen Fläche.** Es ist die eine
Entscheidung, die ein Spieler permanent trifft, sie hat keine dominante Antwort,
und sie verändert das Visual massiv. Genau der Nebeneffekt, der gewünscht war.

`spin` relaxiert nach dem Loslassen gegen null: es ist eine Geste, kein Zustand.

## Führung lesbar machen — ohne das Bild zu verschmutzen

Drei Ebenen, absteigend nach Wichtigkeit:

1. **Im Bild selbst.** Umkämpfte Zonen entsättigen, gehaltene Zonen leuchten.
   Umgesetzt im Display-Shader über die „Reinheit" eines Pixels
   (`dominanter Kanal / Summe aller Kanäle`).
2. **Am Rand.** Ein dünner Farbbalken pro Spieler am unteren Bildschirmrand,
   Breite = Anteil. 6 Pixel hoch, animiert.
3. **Auf dem Handy.** Eigener Anteil in Prozent, Platz, Vibration bei Führung.

## Was ist bewusst *nicht* drin

- **Kein Rundenende, keine Siegbedingung.** Dieser Prototyp soll zeigen, ob sich
  Steuerung und Fluss gut anfühlen. Eine Rundenstruktur würde diese Frage nur
  überdecken.
- **Keine Zahlen auf dem Beamer.** Wenn die Führung nur an einer Ziffer ablesbar
  ist, ist das Visual gescheitert.
- **Kein Spieler kann das Bild hässlich machen.** Alle Parameter kommen als
  `0..1` an; was dieser Bereich *bedeutet*, legt das Visual fest — und zwar auf
  einen kuratierten Bereich. Es gibt keine Einstellung, die zu Matsch führt.

## Offene Fragen für die nächste Runde

1. **Rundenstruktur.** Vorschlag: 90 Sekunden, Sieger ist der höchste
   *Durchschnitt* über die Runde, nicht der Stand in der letzten Sekunde —
   sonst gewinnt ein Endspurt gegen zwei Minuten gutes Spiel.
2. **Comeback-Mechanik.** Wer hinten liegt, könnte mehr Farbdichte pro Partikel
   bekommen. Risiko: bestraft gutes Spiel. Erst nach echtem Playtest entscheiden.
3. **Skaliert `spread` gut auf 4 Spieler?** Bei vollem Feld könnte „eng" immer
   dominant sein. Falls ja: Kosten für Dichte einführen (z. B. langsamerer
   Schwarm bei kleinem Radius).
4. **Reicht Mikrofon-Audio im lauten Raum?** Line-In wäre robuster.
