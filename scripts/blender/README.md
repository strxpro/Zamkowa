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
python scripts/blender/render_all.py                           # wszystko (ok. 85 min na 4 rdzeniach, w tym warstwy pizzy 20 i części dań 30)
python scripts/blender/render_all.py --only pizza/prosciutto   # jeden obrazek
python scripts/blender/render_all.py --only pizza              # wszystkie pizze z góry
python scripts/blender/render_all.py --only burger,salad       # kilka grup naraz
python scripts/blender/render_all.py --only hero               # osiem dużych pizz pierwszego ekranu (hero/<slug>, 1400 px)
python scripts/blender/render_all.py --manifest                # tylko odśwież manifest.json
python scripts/blender/render_all.py --only brick              # ceglana ściana na tła (public/media/brick)
python scripts/blender/render_all.py --only parts              # pizza w warstwach (spody, etapy, dodatki)
python scripts/blender/render_all.py --only parts/top-salami   # jedna warstwa
python scripts/blender/render_all.py --only layers             # burgery i dania w częściach (do rozkładania w karcie dania)
python scripts/blender/render_all.py --only layers/burger      # pięć burgerów; layers/salad: jedno danie
```

Przydatne opcje: `--skip <klucze>`, `--skip-existing` (pomija gotowe pliki), `--out <katalog>`
(np. katalog roboczy na próby), `--samples N`, `--size N`.

## Co jest gdzie

| Plik | Zawartość |
| --- | --- |
| `kit.py` | scena, kolor (AgX), światła, łapacz cieni, kamery, materiały, siatki z numpy, zapis PNG → WebP |
| `pizza.py` | parametryczny generator pizzy: ciasto, sos, ser, dodatki i przepisy (`PIZZAS`) |
| `scenes.py` | pizza z góry (obrazki w menu i duże pizze pierwszego ekranu) |
| `parts.py` | pizza w warstwach do składania w przeglądarce: spody, etapy (ciasto, sos, ser), osobno każdy dodatek |
| `burger.py` | pięć burgerów (`RECIPES`: dokładnie to, co wymienia opis burgera w karcie, od spodu do góry) |
| `stills.py` | makarony, sałatka, pita, zestaw dla dzieci, frytki, napoje (lemoniada, cola bez znaków marki, kawa, piwo, wino) |
| `layers.py` | burgery i dania z `stills.py` rozłożone na części: bułka, mięso, ser…, talerz, makaron, sos…, szklanka, napój |
| `brick.py` | bezszwowy kafel ceglanej ściany 1040 × 1050 px: `red`, `relief`, `normal`, `height` |
| `render_all.py` | lista zadań, render całości lub wybranych kluczy, `manifest.json` |

## Nowa pizza

Dopisz przepis w `PIZZAS` w `pizza.py` (nazwa dodatku z `TOPPINGS`, liczba sztuk, opcje), a potem uruchom
`render_all.py --only pizza/<slug>`. Wygląd jest powtarzalny: ziarno losowości wynika ze sluga.

## Pizza w warstwach (`parts.py`)

Strona składa pizzę z tych warstw: scena „Pizza, warstwa po warstwie” na stronie głównej (ciasto → sos → ser →
dodatki, w pętli) i obrazek każdej pizzy, którą właściciel ułoży w panelu ze składników.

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

## Dania w częściach (`layers.py`)

W karcie dania stuknięcie w burgera, makaron czy napój rozkłada go na części i składa z powrotem (`DishApart`
w `src/components/site/explode.tsx`). Części leżą w `public/media/3d/parts/<klucz>/`, gdzie `<klucz>` to ścieżka
całego renderu bez rozszerzenia: `burger/wolowy`, `salad`, `beer`. Strona znajduje je po adresie obrazka dania
(`dishLayers()` w `src/lib/parts.ts`), więc w danych dania nic się nie zmienia: obrazek wybrany w panelu
przynosi swoje części ze sobą.

| Plik | Co na nim jest |
| --- | --- |
| `<część>.webp` | jedna część, cała (także to, co w daniu zasłaniają inne), bez cienia na stole |
| `<część>-front.webp` | tylko dla naczynia, które coś trzyma (miska, szklanka, rożek, pita): jego przednia ścianka, rysowana na końcu, żeby zawartość wychodziła ze środka |
| `shadow.webp` | sam cień całego dania na stole |
| `layers.json` | kolejność rysowania, nazwy, poziomy i ramki części; `render_all.py` zbiera to do `parts/manifest.json` pod kluczem `dishes` |

Scena, kamera, światło i obróbka są te same co w całym renderze (`burger.scene`, `stills.scene`), więc każdy plik
jest z nim zgodny piksel w piksel. Budujące funkcje mówią tylko, które obiekty należą do której części:
`kit.mark("<nazwa>")` po każdym kroku. Opis dania to wpis w `DISHES` w `layers.py`: widok (`side`: z boku,
`plate`: z góry) i lista części w kolejności rysowania, każda z nazwą pliku, kluczem nazwy na stronie
(`d.menu.apart.parts` w `src/lib/dict/menu.ts`; `None` = bez podpisu) i znacznikami `kit.mark`. `level` mówi, jak
wysoko część odlatuje (0 zostaje na stole; domyślnie o jeden wyżej niż poprzednia), `front=True` oznacza naczynie,
`cut=True` część, z której zostaje tylko to, co widać zza niższych (lód w szklance).

Część jest oświetlona tak, jak wygląda po rozłożeniu: pozostałe są niewidoczne dla kamery, ale stoją wokół niej
rozsunięte (`LIFT` na poziom) i rzucają miękkie cienie. Dlatego stos części jest jaśniejszy niż cały render
(w złożonym daniu części zasłaniają sobie światło), a strona w spoczynku pokazuje cały render i podmienia go
na części w chwili startu (100 ms, pod dociśnięciem). Obrazek kontrolny całego dania z tego samego przebiegu:
`LAYERS_WHOLE=1 python scripts/blender/render_all.py --only layers/<klucz> --out <katalog roboczy>` zapisuje
dodatkowo `whole.webp` (strona go nie używa).

Nazwy części opisują to, co widać na obrazku. Obrazki, które stoją w karcie za kilka dań naraz (`pasta-penne`,
`pasta-spaghetti`, `salad`, `pita`, `coffee`, `cola`, `beer`, `wine`), mają nazwy ogólne, prawdziwe dla każdego z nich
(„sos”, „dodatki”, „napój”), nie nazwy konkretnych składników.

Burger ma w sobie to, co wymienia jego opis w `src/lib/seed/menu.ts`, i nic więcej (bez plastra sera, którego
w opisie nie ma). Gdy opis się zmieni, zmień `RECIPES` w `burger.py` i części w `DISHES`, potem
`render_all.py --only burger/<slug>,layers/burger/<slug>`. Dwie rzeczy, które leżą razem, dzielą jedną część
(„sałata i rukola”, „cebula świeża i prażona”), żeby burger miał ich najwyżej dziewięć: tyle mieści się z podpisami
na wąskim telefonie.

Nowe danie w częściach: `kit.mark(...)` w funkcji, która je buduje, wpis w `DISHES`, nazwy w trzech językach
w `d.menu.apart.parts`, potem `render_all.py --only layers/<klucz>`. Manifest odświeża się sam.

## Ustawienia renderu

Cycles (CPU), AgX „Medium High Contrast”, odszumianie OpenImageDenoise, próbkowanie adaptacyjne.
Pizze 900 px / 20 próbek, duże pizze pierwszego ekranu (`hero/`) 1400 px / 40, burgery i dania 900 px / 24 (napoje 40).
Po renderze: lekkie podbicie nasycenia i kontrastu, porządki w kanale alfa
(miękki cień, który nigdy nie jest ucięty przez kadr), WebP jakość 88, alfa bezstratna.
Warstwy pizzy (`parts.py`): 900 px / 20 próbek jak pizze, WebP jakość 86 (dodatki do 48 KB, cały zestaw ok. 1,6 MB).
Części dań (`layers.py`): 900 px, próbki jak w całym renderze dania (24, napoje 40), WebP jakość 86, alfa bezstratna;
część 4–90 KB, cień 3–27 KB, danie 60–200 KB, wszystkie siedemnaście ok. 1,9 MB. Jedno danie renderuje się
75–200 s (cały render do ramki i cienia, potem po jednym renderze na część), komplet ok. 30 min.

## Ceglana ściana (tła strony)

`brick.py` buduje ścianę jako prawdziwą geometrię (cegły 250 × 65 mm, fuga 10 mm, 4 cegły × 14 rzędów) i oświetla
ją jednym słońcem z lewej-góry, więc cienie w fugach są prawdziwe. Kafel powtarza się bez szwu. Powstają cztery
pliki w `public/media/brick/`: `red.webp` (czerwona ściana), `relief.webp` (ta sama ściana pomalowana na biało,
do mnożenia przez dowolny kolor w CSS), `normal.webp` (mapa normalnych) i `height.webp` (mapa wysokości).
Kolory cegieł i fugi to stałe na górze pliku; `--seed` zmienia układ jaśniejszych i ciemniejszych cegieł.
Render zajmuje około 1,5 minuty. Ten folder nie wchodzi do `manifest.json` zestawu 3D.
