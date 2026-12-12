# Zdjęcia poglądowe

Zdjęcia w tym folderze są **poglądowe** — to nie są zdjęcia dań Zamkowej. Pochodzą z serwisu
[Pexels](https://www.pexels.com) (licencja Pexels: wolno używać komercyjnie, bez podpisu autora)
i stoją tu do czasu, aż restauracja zrobi własne.

- `cut/` — dania wycięte z tła (przezroczyste WebP, do 1100 px). Pokazują się na pierwszym ekranie,
  na tablicy z kategoriami i przy daniach w menu (pole `photo` dania).
- pozostałe pliki — zwykłe zdjęcia (1400 px szerokości) do galerii na stronie głównej.

## Jak podmienić na własne

- **Danie w menu:** panel → Menu → danie → „Zdjęcie” → „Dodaj zdjęcie”. Nic nie trzeba wgrywać do tego folderu.
- **Pierwszy ekran, tablica, galeria:** podmień plik o tej samej nazwie (ten sam format WebP) albo zmień
  listę w `src/lib/photos.ts`.

## Źródła (numer zdjęcia w Pexels)

Adres każdego zdjęcia: `https://www.pexels.com/photo/<numer>/`

| plik | numer |
| --- | --- |
| `cut/pizza-salami.webp` | 11653777 |
| `cut/pizza-veg.webp` | 27582711 |
| `cut/pizza-pepperoni.webp` | 6488932 |
| `cut/pizza-stagioni.webp` | 803290 |
| `cut/pizza-four.webp` | 4394612 |
| `cut/burger.webp` | 1633578 |
| `cut/burger-classic.webp` | 1639557 |
| `cut/spaghetti.webp` | 17499948 |
| `cut/salad.webp` | 1211887 |
| `cut/beer.webp` | 1552630 |
| `cut/juice.webp` | 96974 |
| `cut/coffee.webp` | 312418 |
| `oven.webp` | 905847 |
| `oven-pizzas.webp` | 1566837 |
| `table-top.webp` | 6961560 |
| `slice-hand.webp` | 1653877 |
| `burgers-board.webp` | 15010285 |
| `margheritas.webp` | 2147491 |
| `pasta-fork.webp` | 1279330 |
| `fries.webp` | 1583884 |

Tło z wyciętych zdjęć usunięto automatycznie (rembg, model `isnet-general-use`).
