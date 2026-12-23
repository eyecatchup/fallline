# Falllinie

Downhill-Bike-Spiel im Browser: 2,8 km vom verschneiten Gipfel bis zum Sprung in den See. TypeScript, Vite und reines WebGPU, ohne Engine, ohne Bild- oder Tondateien.

Eigenständiges Spiel mit eigenem Namen, eigener Figur, eigenen Strecken und eigener Musik. Der Tech-Stack folgt dem Vorbild von [rallybench](https://github.com/matthewthedude/rallybench); Code und Assets von dort sind nicht enthalten.

```sh
npm install
npm run dev      # http://localhost:5199
npm run build    # dist/index.html, eine einzige Datei
npm run sim      # Autopilot fährt 8 Strecken ohne Grafik ab
CHROME=/pfad/zu/chrome npm run shot   # Testbilder, vorher bauen
```

| Datei | Inhalt |
| --- | --- |
| `src/course.ts` | Strecke aus einer Zahl: Kurven, Schanzen, Wellen, Tore, Abschnittsfarben |
| `src/world.ts`, `src/meshes.ts` | Geländestücke, Bäume, Hütten, Formen |
| `src/ride.ts` | Fahrphysik (120 Schritte pro Sekunde) |
| `src/game.ts` | Tricks, Punkte, Aufträge, Autopilot |
| `src/rider.ts` | Rad, Fahrer, Schal |
| `src/gpu.ts`, `src/shaders.ts` | Renderer: Schatten, HDR, 4x MSAA, Nachbearbeitung |
| `src/audio.ts` | Erzeugte Klänge und Musik |

Stellschrauben: `G`, `grip` und Absprungkraft in `ride.ts`, Streckenmix und `BIOMES` in `course.ts`, Trickwerte in `game.ts`.
