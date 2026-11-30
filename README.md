# NEON SWARM

Arena-Survival im Browser. Du bewegst dich, die Waffe zielt selbst. Der Schwarm wird dichter, alle 55 Sekunden kommt ein Boss, Kristalle machen dich stärker.

- Vanilla JS + Canvas 2D, keine Dependencies, kein Build-Schritt
- Tastatur (WASD / Pfeile) und Touch (Ziehen)
- 10 Upgrades, drei Gegnertypen, Bosse, lokaler Highscore
- Ton per WebAudio synthetisiert, abschaltbar

## Lokal spielen

`index.html` direkt öffnen, oder:

```sh
python3 -m http.server 8000
# http://localhost:8000
```

## Steuerung

| Taste | Wirkung |
| --- | --- |
| WASD / Pfeile | Bewegen |
| Ziehen | Bewegen auf Touch |
| 1 / 2 / 3 | Upgrade wählen |
| P / Esc | Pause |
| M | Ton an/aus |
| R | Nach dem Run neu starten |

## Inspiration

Das Genre der Auto-Shooter (vampire-survivors-artig) ist im Open-Source-Umfeld weit verbreitet. Code, Gestaltung und Artwork hier sind eigenständig geschrieben und MIT-lizenziert.

## Lizenz

MIT — siehe [LICENSE](LICENSE).
