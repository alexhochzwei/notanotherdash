# Not Another Dash

Ein Home-Assistant-Dashboard für Wandtablets, das sich aus deinen Bereichen und Stockwerken aufbaut. Ausgelegt auf ältere iPads (Safari 15), ohne Build-Schritt.

Aufbau und Ideen angelehnt an [HausPanel](https://github.com/alpacalabs-de/hauspanel) (MIT).

| | |
|---|---|
| ![Übersicht](docs/img/uebersicht.jpg) | ![Raumansicht](docs/img/raum.jpg) |
| ![Zeitplan und Bewässerung](docs/img/zeitplan.jpg) | ![Verbraucher](docs/img/verbraucher.jpg) |
| ![Einstellungen](docs/img/einstellungen.jpg) | ![Gerät einrichten](docs/img/geraet.jpg) |

Auf dem Handy:

<img src="docs/img/handy_uebersicht.jpg" width="260" alt="Übersicht auf dem Handy"> <img src="docs/img/handy_raum.jpg" width="260" alt="Raumansicht auf dem Handy">

Die Bilder zeigen Beispieldaten aus `dev/`.

## Stand

- **Übersicht:** Kopfzeile (Datum, Uhrzeit, Wetter, Status), Infoleiste (Müllkalender, Abfahrten, Energie; einzeln ausblendbar, Reihenfolge wählbar), Raumkacheln nach Stockwerken, Einstellungen (Zahnrad unten rechts gedrückt halten).
- **Raumansicht** (Raumkachel antippen): Szenen, Heizung mit Drehrad (Ziehen nach rechts = kälter, nach links = wärmer, gesendet beim Loslassen), Presets, einzelne Heizkörper, 24-h-Temperaturverlauf; Lichter (Tippen schaltet, seitlich Wischen dimmt); Rollläden hochkant (Ziehen stellt die Position ein, Gruppe antippen zeigt die einzelnen).

- **Energie** (passt auf dem iPad auf einen Bildschirm): oben Strom heute, Gas heute und Gas im Monat mit Abweichung; darunter Gas pro Tag mit erwartetem Verbrauch aus der Außentemperatur (Heizgradtage, Ausgleichsgerade über die letzten 30 Tage) und heute je Stunde; unten Strom heute je Stunde und die 4 größten Verbraucher, die ganze Liste unter „Alle … Geräte“. Die Prognose für 7 Tage aus der Wettervorhersage steht in der Gas-Analyse (Tab Modell). Daten aus den Langzeitstatistiken des Recorders.
- **Sauger:** Status, Start/Pause/Station, Raumauswahl auf der Karte (passt sich der Bildschirmhöhe an), Saugkraft, Wisch-Einstellungen (Select-Entitäten des Geräts), Wartung (Restlaufzeiten der Verschleißteile, Schlüssel-Symbol, oranger Punkt wenn fällig; Zurücksetzen per Doppeltipp über die Reset-Knöpfe der Roborock-Integration, die in HA aktiviert sein müssen) und Zeitplan.

- **Klima:** alle Räume mit Ist- und Solltemperatur, Status und Presets für alle Räume auf einmal; bei mehreren Stockwerken in HA nach Stockwerk gegliedert, mit eigenen Presets je Stockwerk; oben Anwesenheit mit Rückkehrtermin (siehe unten).
- **Licht:** alle Lichter nach Räumen (Tippen schaltet, Wischen dimmt), „Alle aus“.
- **Kameras:** Standbilder (alle 10 s), Antippen für das Live-Bild.
- **Zweite Ebene in der Raumansicht:** Pfeil in der Heizungskarte (jedes Thermostat einzeln, Betriebsart, Presets, Standards = Preset-Temperaturen, sofern das Thermostat sie als `number`-Entitäten anbietet wie Versatile Thermostat) und langes Drücken auf ein Licht (Helligkeit, Farbtemperatur, Farbe).
- **Abfahrten:** ganze Haltestelle der Integration [ha_departures](https://github.com/alex-jung/ha-departures) (alle Linien zusammengeführt, Verspätung, Ausfälle) oder einzelne Sensoren.

### Hinweise, Fenster, Ruhemodus

- **Fenster** (Chip in der Kopfzeile antippen): offene Fenster je Raum, seit wann, und ob in dem Raum gerade geheizt wird. Ein Tipp öffnet den Raum. Auf der Raumkachel steht der Fenster-Hinweis an erster Stelle.
- **Hinweise** (Chip mit Schlüssel-Symbol, nur wenn es etwas gibt): schwache Batterien und nicht erreichbare Geräte. Batterien zählen an Geräten, die einem sichtbaren Raum zugeordnet sind (Geräteklasse `battery`: Sensor bis 20 % oder `binary_sensor` an), je Gerät ein Eintrag. Telefone ohne Raum erscheinen nicht. Nicht erreichbar sind Lichter, Rollläden, Thermostate, Fensterkontakte und Geräte der Räume mit Zustand `unavailable`.
- **Verbindung:** Ist die Verbindung zu Home Assistant unterbrochen, steht das über der Leiste, bis sie wieder da ist.
- **Licht, Heizung, Geräte** (Chips in der Kopfzeile antippen): Licht- und Klima-Ansicht bzw. die gerade laufenden Geräte mit Raum und Leistung.
- **Zurück zur Übersicht** (Einstellungen → Darstellung, je Gerät, Standard aus): nach 1, 2 oder 5 Minuten ohne Berührung zurück zur Übersicht, ohne Abdunkeln. Offene Einstellungen bleiben stehen.
- **Energie in der Infoleiste:** Leistung jetzt, Strom und Gas heute, mit Abweichung zu gestern bis zur gleichen Uhrzeit (aus der 5-Minuten-Statistik des Recorders). Ein Tipp öffnet die Energie-Ansicht.
- **Ruhemodus** (Einstellungen → Darstellung, je Gerät, Standard aus): nach 2, 5 oder 10 Minuten ohne Berührung zurück zur Übersicht und eine abgedunkelte Uhr, die gegen Einbrennen langsam wandert. Ein Tipp weckt. Die Helligkeit des Bildschirms selbst kann eine Webseite nicht ändern.

### Geräte (Schaltsteckdosen, Ventile)

Jeder Hauptschalter eines Geräts erscheint als Kachel in seinem Raum, neben den Lichtern: `switch`- oder `valve`-Entität ohne Entitätskategorie und ohne eigenen Namen (z. B. `switch.liv_tv`). Nebenschalter wie Kindersicherung, LED oder Netzwerkanzeige erscheinen nicht. Leistung, Energie, Durchfluss und Batterie kommen von Sensoren am selben Gerät.

- **Verhalten** (Label am Gerät in HA, einstellbar unter Einstellungen → Geräte): **Normal** (Tippen schaltet), **Mit Timer** (beim Einschalten Dauer wählen, die Integration schaltet nach Ablauf aus, auch ohne offenes Dashboard und über einen Neustart hinweg), **Nur Anzeige**, **Mit Zeitplan** (täglich ein und aus, eingestellt in der Raumansicht; geschaltet wird an den Grenzen wie bei einer Automation. Verpasste Grenzen holt die Integration nach: beim Start von HA, nach einer Änderung des Plans und sobald ein nicht erreichbares Gerät wieder da ist). Die Labels („Dashboard Timer“, „Dashboard nur Anzeige“, „Dashboard Zeitplan“) legt das Dashboard bei Bedarf selbst an.
- **Gegen Ausschalten sichern** (Label „Dashboard geschützt“, unabhängig vom Verhalten): Einschalten wie gewohnt, Ausschalten nur mit Rückfrage. Schloss-Symbol auf der Gerätekachel im Raum (nicht in der Übersicht).
- **Auf der Raumkachel** (je Gerät): Aus, Wenn an (Standard) oder Immer. „Immer“ zeigt Zustand und Leistung auch, wenn das Gerät aus ist. Bis zu zwei Geräte stehen einzeln auf der Kachel, mehr werden zusammengefasst.
- **Standby-Erkennung** je Gerät: An, Standby oder Aus nach der gemessenen Leistung (Schwellen einstellbar). Standby zählt nicht als laufendes Gerät.
- **Ventile** (Gerät mit Durchflusssensor): Karte „Bewässerung“ mit „Jetzt gießen“ für 1–10 min, Status, Tagesmenge und Batterie.
- **Langes Drücken** auf eine Gerätekachel: Leistung der letzten 24 h, kWh heute, gestern und im Monat, Schutzmeldungen (z. B. Shelly Überhitzung).
- **Übersicht:** laufende Geräte als Hinweis auf der Raumkachel, Chip „Geräte“ mit Anzahl und Leistung. **Energie:** Karte „Verbraucher“ mit den 4 größten Messstellen, sortierbar nach Leistung jetzt, heute oder Monat; „Alle … Geräte“ öffnet die ganze Liste mit dem nicht einzeln gemessenen Rest. Kosten stehen unter den kWh; der Strompreis kommt aus dem Energie-Dashboard von HA (fester Preis oder Preis-Entität des Netzbezugs). Unter Einstellungen → Energie lässt er sich mit einem eigenen Wert überschreiben.
- **Hängt an** (je Gerät mit Energiesensor): Hängt ein gemessenes Gerät an einer anderen Messsteckdose (z. B. Server im Serverschrank), zählt seine Leistung nur einmal. Die Zuordnung steht im Energie-Dashboard von HA (Geräteverbrauch, „enthalten in“ / `included_in_stat`); das Dashboard liest sie dort und schreibt Änderungen aus den Einstellungen dorthin zurück (nur Administratoren). Die Verbraucherliste zeigt es eingerückt unter der Steckdose, dazu eine Zeile „Rest“; Summen und der Chip „Geräte“ zählen nur die oberste Steckdose. Die Rückfrage beim Ausschalten nennt, was daran hängt.
- **Neu starten** (je Gerät einstellbar, bei Routern voreingestellt): Knopf in der Detailansicht, schaltet aus und nach 10 s wieder an. Läuft in der Integration, also auch, wenn das Tablet dabei kurz sein WLAN verliert.
- **Hinweis bei Dauerbetrieb** (je Gerät 1–8 h, bei Heizlüftern 2 h voreingestellt): Läuft ein Gerät so lange ohne Timer, erscheint es unter „Hinweise“.

### Einstellungen

Aufgebaut wie die iPad-Einstellungen: Seitenleiste mit Suche und Bereichen (Darstellung, Kopfzeile & Infoleiste, Räume, Geräte, Anwesenheit, Energie, Gas & Brenner, Sauger), rechts gruppierte Listen. Unter „Geräte“ alle Geräte nach Raum oder Verhalten; je Gerät Name und Raum (direkt in HA), Symbol, Verhalten, Standby-Erkennung und Anzeige. Neue Geräte ohne Verhalten werden oben vorgeschlagen. Auf dem Handy erst die Liste, dann die Seite mit Zurück-Knopf.

Jede Änderung gilt sofort; „Fertig“ schließt nur. Gespeichert wird nur das geänderte Feld, damit sich zwei Tablets nicht gegenseitig überschreiben. Entitäten wählst du auf einer eigenen Seite mit Suche.

### Energie einrichten

Einstellungen → „Energie“: Gaszähler und Stromzähler (Zählerstand mit `state_class: total_increasing`), aktuelle Leistung, Heizgrenze (Standard 15 °C). Die Außentemperatur kommt aus „Kopfzeile & Infoleiste“; sie braucht Langzeitstatistik (`state_class: measurement`). Ein Min/Max-Helfer hat das.

### Handy

Unter 600 px Breite stellt sich das Dashboard automatisch auf eine Spalte um (z. B. iPhone hochkant in der Companion App): Kopfzeile mit Uhr, Wetter, Zahnrad und wischbaren Chips; Müll und Abfahrten als Karte über den Räumen; Raumkacheln in 2 Spalten; Leiste unten über die ganze Breite. Raumansicht und Gas-Analyse füllen den Bildschirm, Klima zeigt eine Raumkarte je Zeile mit dem Soll-Rad rechts. Einstellungen und Daten sind dieselben wie auf dem Tablet.

### Brenner-Analyse einrichten

Einstellungen → „Gas & Brenner“. Dann hat „Gas – Analyse“ zwei Tabs: **Brenner** und **Modell** (bisherige Analyse).

Oben im Tab **Brenner** steht das **Anlagenschema** („Anlage jetzt“): Kessel mit Brennerstatus (an/aus, seit wann), je Heizkreis Vor- und Rücklauf als Rohre mit Live-Werten, Spreizung und „in Betrieb“/„steht“, dazu die Außentemperatur. Die Rohrfarbe folgt der Temperatur (blau kühl, orange lauwarm, rot heiß); bei messbarer Spreizung (ab 0,5 K) läuft ein Fluss durch die Rohre. Ohne eingetragene Heizkreise zeigt es nur den Kessel.

- **Brenner an** (Pflicht): `binary_sensor`, der an ist, solange der Brenner läuft. Daraus kommen Starts, Lauf- und Pausenlängen und der Zeitstrahl (Rohdaten des Recorders, ca. 10 Tage).
- **Brennerstarts heute / Brennerlaufzeit heute** (optional): Helfer, die um Mitternacht auf 0 springen, mit Langzeitstatistik. Für den Verlauf über 30 Tage. Die erste Stunde jedes Tages wird übergangen, weil sie noch den Endstand des Vortags enthält.
- **Energie je Einheit Gas** (kWh/m³), **kleinste und größte Brennerleistung** (kW, Typenschild): Leistung je Lauf, Modulationsbereich und der Hinweis, wenn der Bedarf unter der Mindestleistung liegt. Die Leistung je Lauf kommt aus den Zählerschritten im Lauf, daher braucht der Gaszähler Rohwerte je Impuls.
- **Kesselrücklauf** (optional, mit **Taupunkt**, Standard 55 °C): Brennwertnutzung = Anteil der Brennzeit mit Rücklauf unter dem Taupunkt.
- **Speichertemperatur** (optional): Fühler im oder am Warmwasserspeicher. Die Wärme in den Speicher ergibt sich aus den Temperaturanstiegen × Speichervolumen × 1,163 Wh/(l·K) (mit Speicherladeleitung zählen nur Anstiege während der Ladung); über den Kesselwirkungsgrad (Standard 95 %) in Gas zurückgerechnet. „Nach Verwendung“ zeigt dann „Speicher (Warmwasser)“ und „Heizkreise“ statt der geschätzten Grundlast.
- **Speicherladeleitung** (optional): Ein Lauf zählt als Warmwasser, wenn die Leitung währenddessen um mindestens 10 K wärmer wird. Dann zeigt der Zeitstrahl Warmwasser getrennt und die Effizienz den Warmwasseranteil am Gas.

### Strom – Analyse

Zeitraum oben umschaltbar: Woche, Monat, Quartal (je Tag) oder Jahr (je Monat). Die Balken zeigen den einzeln gemessenen Teil (Messsteckdosen, ohne Unterzähler aus den Energie-Einstellungen) kräftig und den ungemessenen Rest hell; die gestrichelte Linie ist die Vorperiode (Vorwoche, Vormonat, Vorquartal, Vorjahr). Einen Balken antippen zeigt Datum, kWh, Kosten, Anteil ungemessen und den Wert der Vorperiode. Darunter: **Vergleich & Prognose** (Zeitraum gegen Vorperiode, Ø je Tag, Hochrechnung laufender Monat und Jahr in kWh und €), **Grundlast** (Median der Stundenverbräuche nachts 1–5 Uhr, als W, kWh und €/Jahr, Verlauf der letzten 90 Nächte), **Nach Gerät · heute** und **Ungemessener Rest** im gewählten Zeitraum.

### Gas – Analyse: Verlauf

Tab **Verlauf**: Gas je Tag bzw. Monat mit umschaltbarem Zeitraum (Woche, Monat, Quartal, Jahr), Vorperiode als gestrichelte Linie, Balken antippen für Menge, kWh, Kosten, Ø-Außentemperatur, Heizgradtage und Index (ab 3 Heizgradtagen; auch die Vorperiode). Darunter **Vergleich & Prognose**: Zeitraum gegen Vorperiode, **Heizgradindex** = (Gas − Grundlast × Tage) ÷ Heizgradtage, also Heizgas je Heizgradtag ohne Warmwasser und Speicherverluste (Grundlast aus dem Modell), gegen die Vorperiode; Ø je Tag, Heizgradtage und Hochrechnung für Monat und Jahr (Kosten ohne Grundpreis).

### Erklärungen

Rechenwege und Hinweise in den Kacheln sind standardmäßig ausgeblendet. Ein kleines (i) am Kacheltitel klappt den Text dieser Kachel auf. Unter Einstellungen → Darstellung → „Erklärungen anzeigen“ erscheinen alle dauerhaft.

### Tab Warmwasser

Mit eingetragener Speichertemperatur gibt es in „Gas – Analyse“ den Tab **Warmwasser**: Speicherverlauf der letzten 24 Stunden mit Ladeleitung, Ladefenstern (Ladeleitung mindestens 5 K wärmer als der Speicher; eine kältere Leitung würde den Speicher entladen und zählt nie als Ladung, auch nicht im Anlagenschema und bei den Brennerläufen) und erkannten Zapfungen; Liste der Ladefenster mit Anstieg, Wärme und Gas; Tagesbilanz der letzten 7 Tage (Ladung = Entnahme + Verlust + Änderung des Speicherinhalts) und der **Wärmeverlust** des Speichers. Der Verlustwert (W/K) wird aus ruhigen Abschnitten (mindestens 2 h ohne Ladung und Zapfung) gelernt: Abkühlrate × Speicherinhalt ÷ Abstand zur Raumtemperatur. Optional **Raum am Speicher** eintragen, sonst gelten 18 °C. Die erste Stunde nach dem Anbringen des Fühlers zählt nicht.

### Heizkreise einrichten

Einstellungen → „Gas & Brenner“ → „Heizkreise“: je Kreis (A, B) einen Fühler für Vor- und Rücklauf. Dann hat „Gas – Analyse“ den Tab **Heizkreise**:

- **Jetzt und Ø 7 Tage**: Vorlauf, Rücklauf und Spreizung (Vorlauf − Rücklauf) je Kreis.
- **Vor- und Rücklauf heute** mit den Brennerläufen im Hintergrund (wenn „Brenner an“ eingerichtet ist).
- **Spreizung je Tag** (30 Tage): Eine dauerhaft kleine Spreizung heißt viel Durchfluss für wenig Wärme (Pumpenstufe, hydraulischer Abgleich), eine große wenig Durchfluss.
- **Heizkurve (gemessen)**: Stundenmittel des Vorlaufs gegen die Außentemperatur mit Ausgleichsgerade; daraus Vorlauf bei 0 °C und −10 °C und die Steigung.
- **Auswertung**: Vorlauf und Spreizung bei laufendem und stehendem Brenner, Anteil Rücklauf unter dem Taupunkt.

Gezählt werden nur Zeiten mit Betrieb (Spreizung ab 0,5 K). Die Fühler brauchen eine Langzeitstatistik (`state_class: measurement`); die Werte kommen aus der Statistik des Recorders (5 Minuten für 7 Tage, Stunden für 30 Tage).

### Roborock einrichten

Für die interaktive Karte die Integration [Roborock Custom Map](https://github.com/Python-roborock/RoborockCustomMap) installieren (HACS, benutzerdefiniertes Repository). Sie liefert eine Bild-Entität (`image.…_custom`) mit Kalibrierungspunkten und Raumumrissen; das Dashboard findet sie automatisch und legt die Raumnamen auf die Karte. Antippen wählt Räume aus.

Einstellungen → „Sauger“: Saugroboter wählen, „Räume laden“ (aus der Karte und `roborock.get_maps`) und jedem Bereich seinen Roborock-Raum zuordnen; daraus kommen die Namen auf der Karte. Gereinigt wird mit `vacuum.send_command` / `app_segment_clean`.

### Anwesenheit und Abwesenheit

Einstellungen → „Anwesenheit“: eine Anwesenheits-Entität (`input_boolean`, `binary_sensor`, `switch`, `person`, `device_tracker`, `zone` oder `group`) und optional einen Rückkehrtermin (`input_datetime` mit Datum und Uhrzeit). Zuhause gilt bei `on`/`home` oder mehr als 0 Personen in der Zone.

Optional ein Gäste-Schalter (`input_boolean`), der im Klima-Panel als „Gäste da“ erscheint.

Das Dashboard **zeigt und schaltet nur** diese Entitäten (Klima-Panel oben: Schalter, Rückkehrtermin, Schnellwahl). Was bei Abwesenheit passiert, etwa Heizung absenken und vor der Rückkehr vorheizen, gehört in deine eigenen Automationen in Home Assistant. So passt das Dashboard zu jeder Heizungslogik.

### Reinigungsplan

Im Sauger-Panel unter „Zeitplan“: beliebig viele Einträge mit Wochentagen, Uhrzeit und Räumen (keiner gewählt = alle). Der Plan läuft **in der Integration**, also auch ohne offenes Dashboard. Ist eine Anwesenheits-Entität eingestellt, wartet ein fälliger Eintrag, bis niemand zuhause ist, längstens bis Mitternacht. Ohne Anwesenheits-Entität startet die Reinigung zur Uhrzeit. Pro Minute startet höchstens eine Reinigung; weitere fällige Einträge warten, bis der Sauger wieder frei ist. Einträge, die nach ihrer Uhrzeit angelegt oder geändert werden, laufen erst am nächsten passenden Tag.

## Installation

**HACS** (nur mit öffentlichem Repo): HACS → Benutzerdefinierte Repositories → `https://github.com/alexhochzwei/notanotherdash`, Typ „Integration“. Installieren, Home Assistant neu starten.

**Manuell** (auch bei privatem Repo), z. B. bei HA Container:

```bash
git clone https://github.com/alexhochzwei/notanotherdash.git /opt/notanotherdash
ln -s /opt/notanotherdash/custom_components/notanotherdash /pfad/zu/ha-config/custom_components/notanotherdash
# Update: git -C /opt/notanotherdash pull, danach HA neu starten
```

Hinweis für Docker: Ein Symlink muss innerhalb des Containers auflösbar sein. Sonst den Ordner kopieren oder `/opt/notanotherdash` zusätzlich in den Container mounten.

Danach: Einstellungen → Geräte & Dienste → Integration hinzufügen → „Not Another Dash“. Das Panel erscheint als „Dashboard“ in der Seitenleiste.

## Regeln (kein Raten)

- **Räume** sind die Bereiche aus HA, gruppiert nach Stockwerken (Erdgeschoss, aufwärts, Keller, dann Bereiche ohne Stockwerk).
- **Zuordnung:** Der Bereich der Entität gilt vor dem des Geräts.
- **Ausblenden:** In HA versteckte oder deaktivierte Entitäten, Diagnose-/Konfigurations-Entitäten sowie alles mit dem Label **„Dashboard aus“** (`dashboard_aus`) – an Entität, Gerät oder Bereich. Ganze Räume lassen sich auch in den Einstellungen ausblenden.
- **Raumtemperatur/-feuchte:** aus der Bereichseinstellung in HA; ohne Eintrag die Ist-Temperatur des Thermostats im Raum.
- **Szenen** eines Raums: Szenen-Entitäten, die dem Bereich zugeordnet sind. **CO₂:** Sensoren mit Geräteklasse `carbon_dioxide`.
- **Fenster:** `binary_sensor` mit Geräteklasse `window` oder `opening`. **Anwesenheit:** `motion`, `occupancy`, `presence`.

## Einstellungen

Zahnrad unten rechts **gedrückt halten**. Gespeichert wird in Home Assistant (`.storage/notanotherdash.settings`) und gilt für alle Geräte; der Lite-Modus gilt nur für das jeweilige Gerät.

- **Außentemperatur:** eigener Sensor statt Wetterdienst. Mehrere Sensoren am besten in HA mit einem Min/Max-Helfer (Typ „Minimum“) zusammenfassen.
- **Abfahrten:** Haltestelle (Gerät) der Integration ha_departures, deren Sensoren `line_name`, `direction` und `times` liefern; alternativ ein Sensor mit einer Liste in `departures`, `next_departures` oder `journeys`.

## Entwicklung

```bash
npm test                        # Tests für das Datenmodell (Node 18+)
python3 -m pytest tests         # Tests für Zeitplan und Einstellungen (ohne Home Assistant)
NOTANOTHERDASH_DEV=1            # Umgebungsvariable für HA: Frontend ohne Cache ausliefern
```

**Versionen:** Bei jedem Push auf `main` laufen die Tests (GitHub Actions). Steht in `manifest.json` eine neue Versionsnummer, entsteht daraus automatisch ein Release; HACS bietet dann genau diese Version an.

**Ohne Home Assistant entwickeln:** `dev/` enthält ein nachgebautes HA mit Beispieldaten. `python3 -m http.server 8765` im Wurzelordner starten und `http://localhost:8765/dev/index.html` öffnen. `python3 dev/shots.py` klickt die wichtigsten Wege durch, meldet Konsolenfehler und schreibt Bildschirmfotos nach `dev/out/` (braucht Playwright und Chrome).
