# Entscheidungen (ADRs)

Kurzform pro Entscheidung: **Kontext → Entscheidung → Konsequenz.** Was hier
steht, ist bewusst so und nicht zufällig so.

---

## ADR-001 — Revier statt Zielvorgabe als Spielrahmen

**Kontext.** „Parameter verändern" ist erst dann eine Spielhandlung, wenn es
eine Richtung gibt. Vier Rahmen standen zur Wahl (siehe
[KONZEPT.md](KONZEPT.md)).

**Entscheidung.** Revier/Tauziehen: jeder Spieler hat eine Farbe, wer mehr
Bildschirmfläche hält, führt.

**Konsequenz.** Das Bild ist die Punktetafel — kein HUD nötig, und die Handlung
„erobern" ist identisch mit der Handlung „das Bild verändern". Damit gibt es
keinen Zielkonflikt zwischen Spielen und Schönsein. Preis: taktisch flacher als
ein Rahmen mit expliziten Zielen; das Ziel-Visual bleibt als späterer Modus offen.

---

## ADR-002 — Handys als Controller, nicht Gamepads oder Tastatur

**Kontext.** Lokales Mehrspieler an einem Bildschirm braucht N Eingabegeräte.

**Entscheidung.** Lokaler Webserver, Handys verbinden sich per WLAN und
WebSocket.

**Konsequenz.** Beliebig viele Spieler, keine Hardware, und — wichtiger — jeder
Spieler hat ein **privates Display**. Spätere Modi mit geheimen Zielen oder einer
Saboteur-Rolle brauchen das zwingend. Preis: Netzwerklatenz und Jitter, siehe
ADR-006. Gamepads bleiben nachrüstbar, weil der Controller ohnehin nur
normalisierte Werte liefert.

---

## ADR-003 — Das Visual ist ein austauschbares Plugin

**Kontext.** Ausdrückliche Anforderung: die konkreten Visuals müssen sich später
ändern lassen. Sie sind der Teil, an dem am meisten experimentiert wird.

**Entscheidung.** Ein dokumentierter Vertrag
([`CONTRACT.md`](../public/display/visuals/CONTRACT.md)) mit fünf Methoden. Alles
Nicht-Visuelle liegt außerhalb und wird pro Frame als `FrameState`
hineingereicht. Der Registry-Import ist lazy.

**Konsequenz.** Ein neues Visual erfordert eine neue Datei und eine Zeile in der
Registry — keine Änderung an Server, Controller oder Spielschleife. Ein kaputtes
Experiment reißt das Display nicht mit. Preis: `FrameState` muss erweitert
werden, wenn ein Visual etwas Neues braucht; ein Visual darf sich nichts selbst
beschaffen. Damit die Naht überprüfbar bleibt, gibt es mit `blobs` bewusst eine
zweite, völlig andersartige Implementierung (Canvas2D statt WebGL2).

---

## ADR-004 — Vier-Kanal-Dye-Feld statt gemischter RGB-Farbe

**Kontext.** Für den Punktestand muss pro Pixel feststehen, wem er gehört. Der
naheliegende Weg — Spielerfarben als RGB ins Dye-Feld malen und beim Auszählen
den Farbton klassifizieren — scheitert an Mischung: Rot plus Blau ergibt
Magenta, das niemandem gehört.

**Entscheidung.** Das Dye-Feld ist `RGBA16F` und trägt **vier Dichten, eine pro
Spieler**. Erst der Display-Shader übersetzt Kanäle in Farben.

**Konsequenz.**
- Der Flächenanteil ist ein exaktes Per-Pixel-Argmax, keine Heuristik.
- Der Shader kennt „Reinheit" (dominanter Kanal / Summe) und kann damit
  umkämpfte Zonen entsättigen und gehaltene leuchten lassen — Führung wird ohne
  HUD lesbar. Das war ein unerwarteter Gewinn, kein geplanter.
- **Kosten: maximal vier Spieler im Fluid-Visual.** Spieler 5+ dürfen zusehen.
  Die Erweiterung ist eine zweite Dye-Textur, kein Redesign. `blobs` hat die
  Grenze nicht, weil es analytisch auf einem Gitter zählt.

---

## ADR-005 — Der Punktestand entsteht auf dem Display, nicht auf dem Server

**Kontext.** Irgendwer muss Fläche zählen.

**Entscheidung.** Das Visual liefert `territory()`; die Spielschleife auf dem
Display liest das ~2,5× pro Sekunde und schickt das Ergebnis an den Server, der
es nur noch verteilt.

**Konsequenz.** Die Simulation existiert genau einmal. Der Server ist ein Router
mit Spielerverwaltung und braucht kein WebGL. Preis: keine Manipulationssicherheit
— irrelevant, wenn alle im selben Raum sitzen und auf dieselbe Leinwand schauen.

---

## ADR-006 — Rohe Gesten am Handy, Glättung auf dem Display

**Kontext.** Eingaben treffen mit ~30 Hz und schwankender Latenz ein. Direkt
angewendet ruckeln sie sichtbar.

**Entscheidung.** Das Handy sendet ungeglättete, normalisierte Werte. Jedes
Visual glättet selbst (exponentiell bzw. über Federn). `burst` ist ein Ereignis:
Das Handy setzt es auf 1 und sofort zurück, das Abklingen macht die
Spielschleife. `spin` relaxiert nach dem Loslassen gegen null.

**Konsequenz.** Jede Eingabe sieht aus wie eine Animation, nicht wie ein Sprung.
Das Visual behält die Kontrolle über sein eigenes Trägheitsgefühl. Preis: jedes
neue Visual muss ans Glätten denken — deshalb steht es in `CONTRACT.md` unter
den Faustregeln.

---

## ADR-007 — `spread` als zentraler Trade-off: Dichte gegen Fläche

**Kontext.** Damit „Parameter drehen" eine Entscheidung ist, braucht es einen
Regler ohne dominante Antwort.

**Entscheidung.** `spread` koppelt zwei Dinge gegenläufig: **eng** = kleiner
Radius, kräftige Farbe, überschreibt gegnerisches Dye. **weit** = großer Radius,
blasse Farbe, deckt mehr ab, hält aber schlechter.

**Konsequenz.** Der Spieler trifft permanent eine echte Wahl, und diese Wahl
verändert das Visual sichtbar — genau der gewünschte Nebeneffekt. Offen: ob
„eng" bei vier Spielern und vollem Feld immer dominant wird. Falls ja, bekommt
Dichte einen Preis (z. B. langsamerer Schwarm bei kleinem Radius).

---

## ADR-008 — Farbe verblasst

**Kontext.** Wenn Farbe liegen bleibt, ist ein Vorsprung uneinholbar und das
Bild erstarrt.

**Entscheidung.** Dye dissipiert dauerhaft (`DYE_DISSIPATION = 0.35/s`).

**Konsequenz.** Fläche muss *gehalten* werden, nicht einmal erobert. Das Bild
bleibt in Bewegung, Aufholjagden sind möglich, und Passivität wird bestraft,
ohne dass es dafür eine Regel braucht.

---

## ADR-009 — Formsignatur zusätzlich zur Farbe

**Kontext.** Ein Spiel, dessen gesamte Information im Farbton steckt, ist für
Rot-Grün-Blinde unspielbar — und selbst mit intaktem Sehen ist ein vermischtes
Bild schwer zu lesen.

**Entscheidung.** Jeder Spieler bekommt zusätzlich eine `n`-zählige
Partikelform (3-, 4-, 5-zählig …), gezeichnet im Fragment-Shader.

**Konsequenz.** Besitz bleibt an der Textur erkennbar, auch wenn Farben
ineinanderlaufen. Kostet nichts: es ist eine Zeile im Shader.

---

## ADR-010 — Kein Spieler kann das Bild hässlich machen

**Kontext.** „Als Nebeneffekt sollen tolle Visuals entstehen" ist keine Hoffnung,
sondern eine Anforderung.

**Entscheidung.** Zwei Regeln. Erstens: Eingaben kommen immer als `0..1` an; was
dieser Bereich *bedeutet*, legt allein das Visual fest — auf einen kuratierten
Bereich. Es gibt keine Einstellung, die zu Matsch führt. Zweitens: alles läuft
durch Glättung (ADR-006).

**Konsequenz.** Der Controller kann nichts kaputtmachen, egal was gesendet wird.
Steht als Faustregel in `CONTRACT.md`, damit es für neue Visuals gilt.

---

## ADR-011 — Prototyp ohne Rundenstruktur

**Kontext.** Die eigentliche offene Frage war „fühlt sich das gut an?", nicht
„wie gewinnt man?".

**Entscheidung.** Kein Rundenende, keine Siegbedingung, kein Punktestand über
Zeit — nur der laufende Flächenanteil.

**Konsequenz.** Ein Playtest misst genau das, was unklar war: Steuerung,
Fluss, Lesbarkeit. Eine Rundenstruktur hätte diese Frage überdeckt. Sie ist der
naheliegendste nächste Schritt — Vorschlag: 90 Sekunden, Sieger ist der höchste
*Durchschnitt*, nicht der Stand am Ende, damit ein Endspurt nicht zwei Minuten
gutes Spiel schlägt.

---

## ADR-012 — Ein Raum, kein Zustand auf der Platte

**Kontext.** Ein Wohnzimmer, ein Beamer.

**Entscheidung.** Der Server hält genau einen Raum im Speicher. Keine Datenbank,
keine Raumcodes, kein Rejoin nach Verbindungsabbruch (Seite neu laden).

**Konsequenz.** Der Server ist ~130 Zeilen und hat eine einzige Abhängigkeit
(`ws`). Mehrere gleichzeitige Partien auf einem Server gehen nicht — dafür
startet man einen zweiten Prozess auf einem anderen Port.

---

## ADR-013 — `kaleidoscope`: gespiegelte Striche statt Simulation, geteilte Farbpalette statt Spieler-Hue

**Kontext.** Beide bestehenden Visuals brauchten Nacharbeit, um gut auszusehen
(siehe Whiteout-Fix an fluid-swarm und den Feedback-Warp an blobs) — Schönheit
war etwas, das erkämpft werden musste. Gesucht: ein Visual, das strukturell
kaum hässlich werden kann. Testweise implementiert, noch nicht durchgespielt.

**Entscheidung.** Symmetrie statt Simulation. Jeder Spielerstrich wird um die
gemeinsame Bildmitte `axes`-fach rotiert und zusätzlich gespiegelt (Diedergruppe,
klassischer Papier-Kaleidoskop-Trick) — fast jede Eingabe ergibt ein stimmiges
Mandala, weil die Geometrie die Arbeit übernimmt, nicht das Timing oder die
Fingerfertigkeit. Dazu eine geteilte, diskrete Farbpalette (`COLOR_PALETTE`,
10 Farbtöne) statt der festen Spieler-Identitäts-Hue: Spieler wählen ihre
Malfarbe selbst, statt sie zugewiesen zu bekommen.

**Scoring.** Eine Farbe zahlt nur aus, solange genau ein Spieler sie aktiv
einsetzt (`usage` klingt ab, kein „einmal beansprucht, für immer gehalten“ —
konsistent mit ADR-008). Sobald ein zweiter Spieler dieselbe Farbe berührt,
zahlt sie für niemanden mehr, bis sie wieder abklingt: Eine fremde Farbe zu
kopieren zerstört ihren Wert, statt ihn zu stehlen. Jede Farbe hat zusätzlich
abnehmenden Grenzertrag (`USAGE_CAP`, Reinhard-artige Sättigung) — die fünfte
Einheit derselben Farbe bringt kaum noch etwas, die erste Einheit einer neuen
Farbe viel. Das macht Streuen über viele Farben zur besseren Strategie als
eine Farbe vollzumalen, ganz ohne einen separaten „Diversität"-Bonusterm.

**Konsequenz.** `color` und `axes` sind zwei neue Felder in `INPUT_SHAPE`
(`shared/protocol.js`), dauerhaft im Gestenvokabular des Handys — nicht nur
sichtbar, wenn `kaleidoscope` aktiv ist, weil der Controller laut ADR-002
nicht wissen soll, welches Visual gerade läuft. `fluid-swarm` und `blobs`
ignorieren die Felder einfach (siehe `CONTRACT.md`). Kein 4-Spieler-Limit wie
bei fluid-swarm, weil hier kein Vier-Kanal-Dye-Feld gezählt wird, sondern pro
Farbe ein `Map`-Eintrag pro Spieler. Offen: ob die Konstanten (`USAGE_DECAY`,
`USAGE_CAP`, `USAGE_THRESHOLD`, Palettengröße) nach echtem Spieltest noch
stimmen — sie sind aktuell geschätzt, nicht getestet.

---

## ADR-014 — `shape` + `trigger`: Pinsel und Farbe getrennt wählbar, statt Farbe = fixer Effekt

**Kontext.** Nach dem ersten Test von `kaleidoscope`: Steuerung macht Spaß,
aber die Anfrage war „jede Farbe soll auch einen Effekt bekommen", „mehr
Variation", „gerade Linien und feste Strukturen zeichnen können" und „ein
Frequenzband als Trigger, damit Teile nur an bestimmten Stellen im Track
sichtbar werden". Wörtlich gelesen hieße das: Farbe *bestimmt* den Effekt fest.

**Entscheidung.** Stattdessen zwei weitere unabhängige Felder,
`shape` (`BRUSH_SHAPES`: smoke/line/polygon/spark) und `trigger`
(`TRIGGER_BANDS`: always/bass/mid/high), zusätzlich zu `color` und `axes` —
ein Spieler kombiniert alle vier frei, statt dass eine Farbe fest an einen
Effekt gekoppelt ist. Das ist mehr Freiheit als angefragt; falls eine feste
Zuordnung tatsächlich gewünscht war, ist sie eine reine UI-Frage (Presets
statt vier getrennter Regler), das Datenmodell bräuchte dafür keine Änderung.

**`shape`** wechselt, was ein Strich zeichnet, nicht wie er gefärbt ist:
`smoke` (die ursprüngliche Orbit-Wolke), `line` (ein gezeichnetes Band entlang
der letzten ~40 geglätteten Positionen — die „geraden Linien"), `polygon`
(ein starrer rotierender Stern, `axes` als Zackenzahl — die „festen
Strukturen"), `spark` (audioreaktiv verstreute Punkte).

**`trigger`** blendet einen Strich erst ein, wenn `audio.bass`/`mid`/`high`
eine Schwelle überschreitet (`TRIGGER_THRESHOLD`/`TRIGGER_SOFTNESS`), statt
ihn hart an/auszuschalten — fühlt sich weniger wie ein Bug an. Wertung ist
konsequent daran gekoppelt: `usage` läuft nur mit, während der Strich
sichtbar ist, sonst würde „male etwas Verstecktes" keinen Sinn ergeben.

**Rotation.** Bonusbeobachtung aus demselben Gespräch: Die feste
Drehrichtung im Feedback-Warp war nie eine Entscheidung, nur eine
unhinterfragte Konstante. Jetzt randomisiert `spinDir` bei jedem Laden, und
die vorhandene `spin`-Geste (Zwei-Finger-Drehen, bereits Teil des
Gestenvokabulars) steuert zusätzlich per gemitteltem `globalSpin` die
gemeinsame Rotation — kein neuer Regler, keine Tastatur-Taste auf dem Display
(würde gegen `CONTRACT.md`s „kein DOM-Zugriff im Visual" verstoßen), sondern
Wiederverwendung einer Geste, die inhaltlich sowieso zu „drehen" passt.

**Konsequenz.** Vier unabhängige Wähler auf dem Handy (`color`, `axes`,
`shape`, `trigger`) statt zwei — mehr Bildschirmfläche für Controls, mehr
Kombinationen. Offen: ob vier getrennte Regler auf einem Handy-Bildschirm zu
viel sind: noch nicht mit echten Nutzern getestet, nur mit simulierten
Eingaben.
