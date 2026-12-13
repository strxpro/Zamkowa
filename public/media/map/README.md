# The map of the neighbourhood

`skoczow-1.pmtiles` is the base map of every map on the site (`src/components/map/basemap.ts` draws it in the
site's own colours). It is one file of vector tiles (PMTiles v3, gzipped MVT) that the browser reads piece by
piece with HTTP `Range` requests, so the address must answer `206 Partial Content`.

## What is in it

- Source: the Protomaps daily build of OpenStreetMap,
  `https://s3.us-west-2.amazonaws.com/us-west-2.opendata.source.coop/protomaps/openstreetmap/v4.pmtiles`
  (Protomaps Basemap 4.14.3, OpenStreetMap data of 2026-03-31).
- Centre: the restaurant, 49.802002, 18.789327. Deliveries reach 6.6 km.
- 594 tiles, 11 382 640 bytes. Detailed tiles near the restaurant, coarser ones further out; where a detailed
  tile is missing the renderer enlarges the nearest coarser one, so there is no hole at the edge.

| zoom | tiles | reach from the restaurant | covered (west, south, east, north)          |
| ---- | ----- | ------------------------- | ------------------------------------------- |
| 15   | 342   | 7 km                      | 18.68774, 49.73868, 18.89648, 49.86632      |
| 14   | 132   | 8.5 km                    | 18.65479, 49.72448, 18.91846, 49.88048      |
| 13   | 64    | 11 km                     | 18.63281, 49.69606, 18.98438, 49.92294      |
| 12   | 25    | 14 km                     | 18.54492, 49.66763, 18.98438, 49.95122      |
| 11   | 16    | 19 km                     | 18.45703, 49.61071, 19.16016, 50.06419      |
| 10   | 9     | 27 km                     | 18.28125, 49.38237, 19.33594, 50.06419      |
| 9    | 4     | 27 km                     | 18.28125, 49.38237, 19.68750, 50.28934      |
| 8, 6 | 1 + 1 | the tile over the town    |                                             |

The map cannot be dragged or zoomed out of the zoom 10 box (`MAP_BOUNDS`, `MAP_MIN_ZOOM` in `basemap.ts`).

## Cutting a new one

Streets change slowly; once a year is plenty. Either tool works:

- `pmtiles extract <source> skoczow-2.pmtiles --bbox=18.28,49.38,19.34,50.07 --maxzoom=15` (the `pmtiles`
  command of go-pmtiles) gives every zoom for the whole box: simple, but several times bigger.
- This file was cut with the `pmtiles` Python library (PyPI): read the source with range requests, for each
  zoom take the tiles within the reach above and write them with `pmtiles.writer.Writer` (tile type MVT,
  gzip, min zoom 6, max zoom 15).

A new cut gets a new name (`skoczow-2.pmtiles`) and `MAP_FILE` in `basemap.ts` is pointed at it: the file is
cached for a day by its address. Update `MAP_BOUNDS` when the box changes.

## Licence

Map data © OpenStreetMap contributors, Open Database Licence (ODbL). The tiles were made by Protomaps.
The credit "© OpenStreetMap · Protomaps" in the corner of the map must stay.
