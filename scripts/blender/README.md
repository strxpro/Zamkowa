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
python scripts/blender/render_all.py                           # wszystko (ok. 55 min na 4 rdzeniach, w tym warstwy 20)
python scripts/blender/render_all.py --only pizza/prosciutto   # jeden obrazek
python scripts/blender/render_all.py --only pizza              # wszystkie pizze z góry
python scripts/blender/render_all.py --only burger,castle      # kilka grup naraz
python scripts/blender/render_all.py --only seq/pizza --frames 0,24,47   # wybrane klatki sekwencji
python scripts/blender/render_all.py --only hero-pizza --samples 96 --size 2000
python scripts/blender/render_all.py --manifest                # tylko odśwież manifest.json
python scripts/blender/render_all.py --only brick              # ceglana ściana na tła (public/media/brick)
python scripts/blender/render_all.py --only parts              # pizza w warstwach (spody, etapy, dodatki)
python scripts/blender/render_all.py --only parts/top-salami   # jedna warstwa
```

Przydatne opcje: `--skip <klucze>`, `--skip-existing` (pomija gotowe pliki), `--out <katalog>`
(np. katalog roboczy na próby), `--samples N`, `--size N`.

## Co jest gdzie

| Plik | Zawartość |
| --- | --- |
| `kit.py` | scena, kolor (AgX), światła, łapacz cieni, kamery, materiały, siatki z numpy, zapis PNG → WebP |
| `pizza.py` | parametryczny generator pizzy: ciasto, sos, ser, dodatki i przepisy (`PIZZAS`) |
| `scenes.py` | pizza z góry, hero na desce, sekwencja „exploded view” |
| `parts.py` | pizza w warstwach do składania w przeglądarce: spody, etapy (ciasto, sos, ser), osobno każdy dodatek |
| `burger.py` | pięć burgerów (`RECIPES`) |
| `castle.py` | zamek i jego obrót 360° |
| `stills.py` | makarony, sałatka, pita, zestaw dla dzieci, frytki, napoje |
| `brick.py` | bezszwowy kafel ceglanej ściany 1040 × 1050 px: `red`, `relief`, `normal`, `height` |
| `render_all.py` | lista zadań, render całości lub wybranych kluczy, `manifest.json` |

## Nowa pizza

Dopisz przepis w `PIZZAS` w `pizza.py` (nazwa dodatku z `TOPPINGS`, liczba sztuk, opcje), a potem uruchom
`render_all.py --only pizza/<slug>`. Wygląd jest powtarzalny: ziarno losowości wynika ze sluga.

## Pizza w warstwach (`parts.py`)

Strona składa pizzę z tych warstw: scena „Pizza, warstwa po warstwie” na stronie głównej (ciasto → sos → ser →
dodatki, w pętli) i obrazek każdej pizzy, którą właściciel ułoży w panelu ze składników. Dawna sekwencja klatek
`seq/pizza` nie jest już używana przez stronę i nie leży w repozytorium; zadanie `--only seq/pizza` zostało na
wypadek, gdyby była potrzebna.

Strona składa dowolną pizzę w przeglądarce, także nową, wpisaną w panelu: kładzie na spód po jednej warstwie
na każdy dodatek. Nowy render nie jest do tego potrzebny. Pliki leżą w `public/media/3d/parts/pizza/`,
wszystkie 900 × 900 px, piksel w piksel zgodne ze sobą i z `pizza/<slug>.webp` (ta sama kamera, światło i obróbka):

| Plik | Co na nim jest |
| --- | --- |
| `base-<klucz>.webp` | gotowy spód: ciasto, sos, ser i cień na stole. Klucze jak na stronie: `tomato`, `rose` (w `pizza.py` „pink”), `pesto` („pistachio”), `oil` („garlic”), `white` (bez sosu) |
| `layer-dough.webp` | ten sam spód krok po kroku, do animacji składania: samo upieczone ciasto z cieniem |
| `layer-sauce-<klucz>.webp` | sam sos (dla `white` go nie ma) |
| `layer-cheese.webp` | sam ser; `layer-cheese-white.webp` to szerszy ser pizzy bez sosu |
| `top-<klucz>.webp` | kawałki jednego dodatku tam, gdzie leżałyby na pizzy, z cieniem, który na nią rzucają |

`parts/manifest.json` wymienia klucze, dla których pliki istnieją:
`{ "size": 900, "pizza": { "bases": […], "layers": […], "toppings": […] } }`.

Kolejność układania: `layer-dough` → `layer-sauce-<klucz>` → `layer-cheese` daje to samo co `base-<klucz>`
(dla `white`: `layer-dough` → `layer-cheese-white`), a na to dodatki w kolejności z przepisu, ostatni na wierzchu.

Jak to powstaje: warstwa nie jest renderowana osobno. Pizza jest renderowana bez niej i z nią, a `matte()` wylicza
obrazek, który położony na pierwszym renderze daje drugi: same kawałki (kolor brany ze środka kawałka, więc na
krawędzi nie ma obwódki w kolorze sera) i miękki cień pod nimi. Dzięki temu stos warstw wygląda jak jeden render.
Pod wszystkimi warstwami leży ta sama pizza (ziarno jak `pizza/margherita`), a każdy dodatek ma własne ziarno
rozrzutu, więc dwa dodatki nie trafiają w te same miejsca.

Klucze dodatków to klucze ze strony (`art.toppings` w `src/lib/seed/menu.ts`). Tam, gdzie `pizza.py` nazywa
coś inaczej, obowiązuje nazwa ze strony: `mozzarella` = `mozz_round`, `bluecheese` = `blue`, `herb` = `oregano`,
`pepper` = `bellpepper` (kolorowa papryka w paskach). Generatory, których strona nie zna, zostają pod własną nazwą:
`chicken_spicy`, `chives`, `mozz_blob`, `onion_red`, `oregano`, `parsley`, `pepper_green` (papryczka pepperoni,
w `pizza.py` „pepper”), `pepper_red`, `salami_spicy`, `yellow_pool`.

Nowy dodatek: generator w `TOPPINGS` w `pizza.py`, wpis w `TOPS` w `parts.py` (generator, liczba sztuk, opcje),
potem `render_all.py --only parts/top-<klucz>`. Manifest odświeża się sam.

## Ustawienia renderu

Cycles (CPU), AgX „Medium High Contrast”, odszumianie OpenImageDenoise, próbkowanie adaptacyjne.
Pizze 900 px / 20 próbek, hero 1600 px / 48, klatki sekwencji 720 px / 14, burgery i dania 900 px / 24
(napoje 40), zamek 1400 px / 32. Po renderze: lekkie podbicie nasycenia i kontrastu, porządki w kanale alfa
(miękki cień, który nigdy nie jest ucięty przez kadr), WebP jakość 88, alfa bezstratna.
Warstwy pizzy (`parts.py`): 900 px / 20 próbek jak pizze, WebP jakość 86 (dodatki do 48 KB, cały zestaw ok. 1,6 MB).

## Ceglana ściana (tła strony)

`brick.py` buduje ścianę jako prawdziwą geometrię (cegły 250 × 65 mm, fuga 10 mm, 4 cegły × 14 rzędów) i oświetla
ją jednym słońcem z lewej-góry, więc cienie w fugach są prawdziwe. Kafel powtarza się bez szwu. Powstają cztery
pliki w `public/media/brick/`: `red.webp` (czerwona ściana), `relief.webp` (ta sama ściana pomalowana na biało,
do mnożenia przez dowolny kolor w CSS), `normal.webp` (mapa normalnych) i `height.webp` (mapa wysokości).
Kolory cegieł i fugi to stałe na górze pliku; `--seed` zmienia układ jaśniejszych i ciemniejszych cegieł.
Render zajmuje około 1,5 minuty. Ten folder nie wchodzi do `manifest.json` zestawu 3D.
