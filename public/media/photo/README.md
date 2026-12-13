# Zdjęcia poglądowe

Zdjęcia w tym folderze są **poglądowe** — to nie są zdjęcia dań Zamkowej. Pochodzą z serwisu
[Pexels](https://www.pexels.com) (licencja Pexels: wolno używać komercyjnie, bez podpisu autora)
i stoją tu do czasu, aż restauracja zrobi własne.

- `cut/` — dania wycięte z tła (przezroczyste WebP, 1400 × 1400 px, danie na środku). Pokazują się na
  pierwszym ekranie, na tablicy z kategoriami i przy daniach w menu (pole `photo` dania).
- pozostałe pliki — zwykłe zdjęcia (1600 px na dłuższym boku) do galerii na stronie głównej.

## Jak podmienić na własne

- **Danie w menu:** panel → Menu → danie → „Zdjęcie” → „Dodaj zdjęcie”. Nic nie trzeba wgrywać do tego folderu.
- **Pierwszy ekran, tablica, galeria:** podmień plik o tej samej nazwie (ten sam format WebP) albo zmień
  listę w `src/lib/photos.ts`.

## Źródła (numer zdjęcia w Pexels)

Adres każdego zdjęcia: `https://www.pexels.com/photo/<numer>/`

| plik | numer |
| --- | --- |
| `cut/pizza-salami.webp` | 6493571 |
| `cut/pizza-veg.webp` | 27582711 |
| `cut/pizza-pepperoni.webp` | 6488932 |
| `cut/pizza-stagioni.webp` | 5639971 |
| `cut/pizza-four.webp` | 27582704 |
| `cut/burger.webp` | 5474836 |
| `cut/burger-classic.webp` | 19247585 |
| `cut/spaghetti.webp` | 17499948 |
| `cut/salad.webp` | 1211887 |
| `cut/beer.webp` | 6223373 |
| `cut/juice.webp` | 11009214 |
| `cut/coffee.webp` | 4860407 |
| `oven.webp` | 905847 |
| `oven-pizzas.webp` | 1566837 |
| `table-top.webp` | 6961560 |
| `pizza-close.webp` | 9957551 |
| `dough.webp` | 38478658 |
| `margheritas.webp` | 2147491 |
| `pasta-fork.webp` | 1279330 |
| `fries.webp` | 1583884 |

Tło z wyciętych zdjęć usunięto automatycznie (rembg, model `isnet-general-use`), a wszystkie zdjęcia
dostały tę samą korektę kolorów (neutralna, lekko ciepła biel), żeby wyglądały jak z jednej sesji.
