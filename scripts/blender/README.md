# Ilustracje 3D (Blender + Cycles)

Skrypty, które modelują i renderują stylizowane ilustracje jedzenia („designer toy”) z przezroczystym
tłem. Wynik trafia do `public/media/3d/` jako WebP z kanałem alfa, razem z `manifest.json`.

## Czego potrzeba

Python w wersji, którą obsługuje pakiet `bpy` (tu: 3.13 i `bpy` 5.3), plus dwie biblioteki. Okienkowy
Blender nie jest potrzebny, render idzie na samym CPU:

```bash
python -m venv venv && ./venv/bin/pip install bpy numpy pillow
```

## Jak uruchomić

```bash
python scripts/blender/render_all.py --list                    # lista zadań z rozmiarem i próbkami
python scripts/blender/render_all.py                           # wszystko (ok. 35 min na 4 rdzeniach)
python scripts/blender/render_all.py --only pizza/prosciutto   # jeden obrazek
python scripts/blender/render_all.py --only pizza              # wszystkie pizze z góry
python scripts/blender/render_all.py --only burger,castle      # kilka grup naraz
python scripts/blender/render_all.py --only seq/pizza --frames 0,24,47   # wybrane klatki sekwencji
python scripts/blender/render_all.py --only hero-pizza --samples 96 --size 2000
python scripts/blender/render_all.py --manifest                # tylko odśwież manifest.json
python scripts/blender/render_all.py --only brick              # ceglana ściana na tła (public/media/brick)
```

Przydatne opcje: `--skip <klucze>`, `--skip-existing` (pomija gotowe pliki), `--out <katalog>`
(np. katalog roboczy na próby), `--samples N`, `--size N`.

## Co jest gdzie

| Plik | Zawartość |
| --- | --- |
| `kit.py` | scena, kolor (AgX), światła, łapacz cieni, kamery, materiały, siatki z numpy, zapis PNG → WebP |
| `pizza.py` | parametryczny generator pizzy: ciasto, sos, ser, dodatki i przepisy (`PIZZAS`) |
| `scenes.py` | pizza z góry, hero na desce, sekwencja „exploded view” |
| `burger.py` | pięć burgerów (`RECIPES`) |
| `castle.py` | zamek i jego obrót 360° |
| `stills.py` | makarony, sałatka, pita, zestaw dla dzieci, frytki, napoje |
| `brick.py` | bezszwowy kafel ceglanej ściany 1040 × 1050 px: `red`, `relief`, `normal`, `height` |
| `render_all.py` | lista zadań, render całości lub wybranych kluczy, `manifest.json` |

## Nowa pizza

Dopisz przepis w `PIZZAS` w `pizza.py` (nazwa dodatku z `TOPPINGS`, liczba sztuk, opcje), a potem uruchom
`render_all.py --only pizza/<slug>`. Wygląd jest powtarzalny: ziarno losowości wynika ze sluga.

## Ustawienia renderu

Cycles (CPU), AgX „Medium High Contrast”, odszumianie OpenImageDenoise, próbkowanie adaptacyjne.
Pizze 900 px / 20 próbek, hero 1600 px / 48, klatki sekwencji 720 px / 14, burgery i dania 900 px / 24
(napoje 40), zamek 1400 px / 32. Po renderze: lekkie podbicie nasycenia i kontrastu, porządki w kanale alfa
(miękki cień, który nigdy nie jest ucięty przez kadr), WebP jakość 88, alfa bezstratna.

## Ceglana ściana (tła strony)

`brick.py` buduje ścianę jako prawdziwą geometrię (cegły 250 × 65 mm, fuga 10 mm, 4 cegły × 14 rzędów) i oświetla
ją jednym słońcem z lewej-góry, więc cienie w fugach są prawdziwe. Kafel powtarza się bez szwu. Powstają cztery
pliki w `public/media/brick/`: `red.webp` (czerwona ściana), `relief.webp` (ta sama ściana pomalowana na biało,
do mnożenia przez dowolny kolor w CSS), `normal.webp` (mapa normalnych) i `height.webp` (mapa wysokości).
Kolory cegieł i fugi to stałe na górze pliku; `--seed` zmienia układ jaśniejszych i ciemniejszych cegieł.
Render zajmuje około 1,5 minuty. Ten folder nie wchodzi do `manifest.json` zestawu 3D.
