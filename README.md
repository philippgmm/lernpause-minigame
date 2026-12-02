# Lernpause Minigame für RemNote

Nach jeweils 10 richtig gewussten Karteikarten (Bewertung „Gut“ oder „Leicht“) öffnet sich
ein kleines Jump'n'Run („Karti rennt“) für 60 Sekunden. Danach geht es mit einem Klick
(oder Enter) zurück zu den Karten.

- „Vergessen“ zählt nie, „Schwer“ nur, wenn du es in den Einstellungen einschaltest.
- In der Lern-Queue zeigt ein kleines Abzeichen „🎮 7/10“ den Fortschritt.
- Einstellungen: Anzahl Karten, Spieldauer, „Schwer“ mitzählen, an/aus.
- Befehle (Strg/Cmd + K): „Minigame: Jetzt spielen“, „Minigame: Zähler zurücksetzen“.

Steuerung: Leertaste / Pfeil hoch / Klick = springen, halten = höher, in der Luft nochmal = Doppelsprung.

## Installation

**Schnell ausprobieren (Entwicklermodus):**
1. Node.js installieren (https://nodejs.org, LTS-Version).
2. Diesen Ordner entpacken, im Terminal hineinwechseln und `npm install` ausführen.
3. `npm run dev` starten (Terminal offen lassen).
4. In RemNote: Einstellungen → Plugins → Build → „Develop from localhost“ → `http://localhost:8080`.

**Dauerhaft installieren (privat, nicht im Marketplace gelistet):**
1. Den Ordner als öffentliches GitHub-Repo hochladen und in `public/manifest.json` bei `repoUrl` die Repo-Adresse eintragen.
2. `npm run build` ausführen → erzeugt `PluginZip.zip`.
3. In RemNote: Einstellungen → Plugins → Build → „Upload plugin“ → `PluginZip.zip` wählen.
4. Danach https://www.remnote.com/plugins/lernpause-minigame öffnen und installieren.
