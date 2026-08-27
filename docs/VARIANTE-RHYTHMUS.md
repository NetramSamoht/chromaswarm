# Variante: Rhythmus — „Die Musik wird nur sichtbar, wenn jemand sie trifft"

Alternative zum Revier-Ansatz aus [KONZEPT.md](KONZEPT.md). Noch nicht gebaut.
Dieses Dokument formuliert die Idee aus, benennt die eine Stelle, an der sie
scheitern kann, und schlägt vor, wie man das in einer Stunde herausfindet.

## Der Kern

Bisher: Das Visual reagiert von selbst auf die Musik. Die Spieler drehen an
Parametern *daneben*.

Neu: **Das Visual reagiert überhaupt nicht auf die Musik — bis jemand im Beat
tippt.** Die Audioreaktivität ist nicht gegeben, sie wird *freigespielt*. Bei
Stille auf den Handys ist die Leinwand fast tot: matt, langsam, entsättigt. Die
Musik läuft, aber man sieht sie nicht. Trifft jemand den Beat, klappt das Bild
für einen Moment auf. Treffen alle sauber, atmet die ganze Leinwand mit dem Track.

Das dreht die Beziehung um: Bisher war das Tippen ein Werkzeug, um das Visual zu
verändern. Jetzt ist das Tippen der **Strom**, aus dem das Visual überhaupt
lebt.

## Warum das besser sein könnte als Revier

- **Der Nebeneffekt ist garantiert, nicht erhofft.** Beim Revier-Ansatz sieht es
  gut aus, *obwohl* gespielt wird. Hier sieht es gut aus, *weil* gut gespielt
  wird. Gutes Spiel und schönes Bild sind dieselbe Sache — nicht zwei Ziele, die
  man in Einklang bringen muss.
- **Sofort verständlich.** „Tippe im Takt" braucht keine Erklärung. Der
  Dichte-gegen-Fläche-Trade-off aus dem Revier-Ansatz braucht eine Runde
  Lernzeit, bevor er Spaß macht.
- **Ehrliche Kopplung an die Musik.** Wenn ein Track gut ist, wird die Runde
  gut. Der Revier-Ansatz ist gegenüber der Musik weitgehend gleichgültig.
- **Skaliert auf beliebig viele Leute.** Es gibt keine technische Obergrenze wie
  die vier Dye-Kanäle (ADR-004). Zehn Leute, die zusammen einen Drop treffen,
  sind der Höhepunkt des Abends.
- **Party-tauglich ohne Einstiegshürde.** Auch wer danebenhaut, trägt bei —
  nur eben weniger.

## Was es kostet

- **Latenz wird von einem Komfortproblem zum Kernproblem.** Siehe unten. Das ist
  das eine echte Risiko.
- **Man braucht ein Beat-Raster, nicht nur Onsets.** Die aktuelle
  Spectral-Flux-Erkennung in `audio.js` reicht dafür nicht.
- **Weniger Tiefe pro Spieler.** Tippen ist eine Dimension. Die kontinuierlichen
  Parameter (`spread`, `spin`) müssten entweder wegfallen oder in eine zweite
  Ebene wandern.
- **Wiederholung.** Rhythmusspiele nutzen sich innerhalb eines Abends schneller
  ab als ein Sandkasten.

---

## Ausgestaltung

### Woher kommen die Noten?

| Ansatz | Beschreibung | Bewertung |
|---|---|---|
| **Live-Beat-Tracking** | Tempo und Phase werden aus der laufenden Musik geschätzt, jeder Beat ist eine Note | **Empfohlen.** Funktioniert mit jedem Track, auch mit Musik aus dem Raum. Kein Vorbereitungsaufwand. Ungenauer, aber gut genug, wenn nur auf Viertel gewertet wird. |
| **Vorberechnete Chart** | Datei wird vorab analysiert, Notenraster wird abgelegt | Präziser und erlaubt Off-Beat-Muster, verlangt aber, dass die Musik aus dem Spiel kommt. Später als „Track-Modus" nachrüstbar. |
| **Handgeschriebene Chart** | Wie Guitar Hero | Zu viel Aufwand für ein Partyspiel. Verworfen. |

Der Einstieg ist Live-Beat-Tracking mit Wertung nur auf Vierteln. Halbe und
Achtel kann man später als Schwierigkeitsgrad öffnen.

### Wo schaut man hin? (die wichtigste Designfrage)

Ein Notenteppich à la Guitar Hero auf dem Beamer würde die Leinwand in ein
Rhythmusspiel-UI verwandeln und genau das zerstören, worum es geht.

Drei Optionen:

1. **Teppich auf dem Handy, Leinwand bleibt rein.** Das Handy ist das
   *Instrument*, die Leinwand das *Ergebnis*. Jeder schaut auf sein Gerät und
   sieht im Augenwinkel, was daraus wird.
   → Sauber, aber die Leute starren auf Handys statt auf die Leinwand. Für ein
   Spiel im selben Raum ist das der falsche Blick.
2. **Kein Teppich, nur ein Puls.** Auf dem Handy pulsiert ein Ring im Takt, mehr
   nicht — genug, um sich einzufinden, zu wenig, um darauf zu starren. Nach ein
   paar Sekunden schaut man wieder hoch.
   → **Empfohlen.** Alle schauen auf die Leinwand, wo sie hinschauen sollen. Die
   Musik gibt den Takt vor, nicht ein Balken auf einem Display. Und es ist
   spielbar, ohne hinzusehen — man *fühlt* den Beat.
3. **Puls in der Leinwand selbst.** Ein subtiler globaler Herzschlag im Visual.
   → Als Ergänzung zu (2) gut, allein zu ungenau, sobald es turbulent wird.

Die Empfehlung ist also: **Kein Notenteppich.** Das ist der Punkt, an dem diese
Variante bewusst *kein* Guitar Hero ist. Guitar Hero belohnt Ablesen. Hier soll
Zuhören belohnt werden.

### Was ein Treffer bewirkt

Ein Tap wird gegen den nächstliegenden Beat gewertet:

| Fenster | Wertung | Wirkung |
|---|---|---|
| ± 45 ms | **Perfekt** | Voller Impuls, Combo +1, kräftige Farbe |
| ± 110 ms | **Gut** | Halber Impuls, Combo +1, blassere Farbe |
| ± 200 ms | **Daneben** | Schwacher, entsättigter Impuls, Combo bricht |
| kein Tap | **Verpasst** | Nichts. Der Beat verpufft ungenutzt. |

Die Fenster sind bewusst weiter als bei einem echten Rhythmusspiel: Es ist ein
Partyspiel, und über WLAN ist mehr Präzision ohnehin nicht ehrlich messbar.

**Kein Tap ist schlimmer als ein schlechter Tap.** Wer danebenhaut, macht das
Bild hässlicher — aber wer gar nichts tut, lässt es sterben. Das hält alle in
Bewegung.

### Combo als Eskalation

Die Combo (Treffer in Folge) ist der eigentliche Spannungsbogen und steuert die
Intensität der Reaktivität:

```
Combo  0–3    matt, langsam, entsättigt          "die Musik ist unsichtbar"
Combo  4–11   Farbe kommt, Bewegung setzt ein
Combo 12–23   volle Audioreaktivität, Bass tritt sichtbar
Combo 24+     Overdrive: zusätzliche Ebene, Symmetrie, Bloom
```

Ein Combo-Bruch fällt nicht auf null, sondern halbiert — sonst ist ein Abend
nach dem ersten Fehler vorbei.

### Wo tippt man hin?

Der Bildschirm des Handys ist kein Knopf, sondern eine Fläche. **Wo** man tippt,
entscheidet, was der Impuls anfasst:

- **vertikal** = Frequenzband: unten Bass (große, träge Wellen), oben Höhen
  (feine, schnelle Funken)
- **horizontal** = Position auf der Leinwand

Damit hat jeder Tap drei Informationen — Zeitpunkt, Band, Ort — bei genau einer
Geste. Das ersetzt die kontinuierlichen Parameter, ohne eine zweite Hand zu
verlangen.

### Kooperativ oder gegeneinander?

Beides ist möglich, und sie fühlen sich völlig verschieden an:

- **Kooperativ (empfohlen für den ersten Test).** Eine gemeinsame Combo. Ein
  Fehler von einem trifft alle. Die Leinwand ist ein gemeinsames Ergebnis. Das
  erzeugt die Momente, um die es geht: alle treffen den Drop, das Bild explodiert.
- **Gegeneinander.** Jeder hat eigene Combo und Farbe; die Leinwand gehört
  anteilig dem, der besser trifft. Hier kommt der Revier-Gedanke zurück — siehe
  unten.

### Was auf der Leinwand einen Fehler zeigt

Ohne sichtbare Strafe ist es kein Spiel, sondern ein Bildschirmschoner. Ein
verpasster oder schlechter Tap muss man **sehen**, nicht als Zahl, sondern als
Bild: kurzes Entsättigen, ein Ruck aus dem Takt, ein Aussetzer im Fluss. Kurz
genug, dass es nicht stört; deutlich genug, dass alle wissen, dass jemand
danebenlag.

---

## Die eine Stelle, an der das scheitert: Latenz

Beim Revier-Ansatz ist Latenz kosmetisch — der Schwarm zieht 60 ms später nach,
niemand merkt es. **Bei einem Rhythmusspiel ist Latenz das Spiel.** Zwischen
Finger und Bild liegen mehrere Strecken:

```
Finger -> Touch-Event des Browsers          5–20 ms, geräteabhängig
       -> WLAN + WebSocket zum Display     10–60 ms, schwankend
       -> nächster Frame auf der Leinwand   0–16 ms
       (parallel) Musik -> Lautsprecher     5–150 ms, bei Bluetooth katastrophal
```

Das summiert sich auf 20–250 ms — mehr als das gesamte „Perfekt"-Fenster, und
schlimmer: es **schwankt**. Ungelöst wäre die Wertung reines Rauschen.

### Die Gegenmaßnahmen — beide sind Pflicht

**1. Auf dem Handy zeitstempeln, nicht bei der Ankunft werten.**
Der Tap bekommt auf dem Handy eine Uhrzeit mitgegeben. Gewertet wird dieser
Zeitstempel, nicht der Moment, in dem das Paket beim Display eintrifft. Damit
fällt die Netzwerklatenz komplett heraus — auch das Schwanken, was der
wichtigere Teil ist.

Dafür brauchen Handy und Display eine gemeinsame Uhr. Das ist ein kleines
NTP-artiges Verfahren über den bestehenden WebSocket: ein paar Ping-Pongs beim
Verbinden, den Versatz aus den schnellsten Antworten mitteln, danach alle paar
Sekunden nachführen. Etwa 40 Zeilen, keine Abhängigkeit.

**2. Pro Spieler kalibrieren.**
Ein Metronom läuft, der Spieler tippt zwanzig Mal mit. Der Median seines
Versatzes wird als persönliche Konstante abgezogen. Das fängt alles ab, was
Schritt 1 nicht erwischt: die Touch-Latenz seines Geräts und — vor allem — die
Audio-Ausgabeverzögerung im Raum. Dauert zehn Sekunden und passiert einmal beim
Beitreten.

Mit beidem zusammen ist ein ±45-ms-Fenster realistisch. **Ohne beides ist diese
Variante nicht spielbar** — das ist keine Politur, die man später nachreicht.

---

## Verhältnis zum Revier-Ansatz

Die beiden sind **keine Gegensätze**. Sie sitzen auf verschiedenen Ebenen:

- Rhythmus ist eine **Eingabe-Ebene**: Woher kommt die Energie?
- Revier ist eine **Ziel-Ebene**: Wofür wird sie ausgegeben?

Das legt einen dritten Weg nahe: **Treffgenauigkeit speist den Schwarm.** Wer im
Takt tippt, dessen Partikel sind kräftig und schnell; wer daneben liegt, malt
blass. Erobert wird weiter Fläche. Der Rhythmus liefert dann die sofortige
Verständlichkeit und die Musikkopplung, das Revier die Taktik und die
Comeback-Dynamik.

Der Preis ist Komplexität — zwei Systeme, die beide funktionieren müssen. Für
einen Prototyp, der eine Frage beantworten soll, ist das zu viel. Aber es ist der
wahrscheinlichste Endzustand, und beide Zwischenschritte sind Vorarbeit dafür.

---

## Vorschlag für das Vorgehen

Die Idee steht und fällt mit der Latenzfrage. Alles andere ist Handwerk.
Deshalb: **erst die Latenzfrage beantworten, dann entscheiden.**

**Schritt 1 — Latenz-Test (klein, etwa eine Stunde).**
Kein Spiel. Ein Metronom auf dem Display, Uhren-Sync über den bestehenden
WebSocket, ein Tap-Feld auf dem Handy. Das Display zeigt für jeden Tap den
Versatz in Millisekunden und die Streuung über die letzten dreißig Taps.

Die Entscheidungsregel steht vorher fest:
- Streuung unter ±30 ms → die Variante trägt, weiterbauen.
- ±30–60 ms → nur mit weiten Fenstern spielbar, „Perfekt" streichen.
- über ±60 ms → im WLAN nicht lösbar; entweder Gamepads am Rechner oder zurück
  zum Revier-Ansatz.

**Schritt 2 — Beat-Raster.** Tempo- und Phasenschätzung in `audio.js`, neben die
vorhandene Onset-Erkennung. Prüfbar, indem man einen Blitz auf jeden geschätzten
Beat legt und schaut, ob er mit dem Fuß mitwippt.

**Schritt 3 — Kooperativer Modus, ein Visual, keine Punkte.** Nur: Combo steuert
Intensität. Wenn *das* schon Spaß macht, ist der Rest Ausbau.

**Schritt 4 — Kalibrierung, Wertungsfenster, Fehler-Feedback.**

## Was am bestehenden Code bleibt

Die Naht hält — das war ihr Zweck:

- **Plugin-Vertrag, Server, Spielschleife, Controller-Gerüst:** bleiben.
- **`FrameState` bekommt pro Spieler dazu:** `combo`, `accuracy`, `lastJudgement`
  und das Beat-Raster (`beatPhase`, `bpm`) unter `audio`. Nach der Regel aus
  [ARCHITEKTUR.md](ARCHITEKTUR.md): neue Information kommt in den FrameState, das
  Visual beschafft sich nichts selbst.
- **`audio.js` wächst** um Tempo-/Phasenschätzung.
- **Server bekommt** Uhren-Sync (Ping-Pong) und leitet Taps mit Zeitstempel weiter.
- **Controller wird einfacher:** Tap-Fläche mit Puls-Ring statt Mehrfinger-Gesten.
- **`fluid-swarm` bleibt nutzbar**, muss aber neu abgestimmt werden: Ohne Combo
  matt und träge, mit hoher Combo voll aufgedreht.

Nichts davon wirft etwas weg. Der Grund, warum das so ist, steht in ADR-003.
