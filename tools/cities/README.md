# City builder

Makes `public/cities/<id>.city` from open map data. Only needed to add or refresh a city.

1. `python -m venv venv && venv/bin/pip install pyarrow shapely scipy rasterio pyproj pillow`, then `mkdir -p data out`
2. Add the city to `cities.json` (centre, slope, trees; optional `skip` circles where a hand-made landmark goes, `plain` circles for ruins, `low` circles `[x, z, radius, height]` for old palace areas).
3. `index.py`: which map files cover which area. `get.py`: download buildings, roads, water, land use, trees. `hgt.py`: terrain and building heights.
4. `cover.py`: look for holes in the building data. Do not skip this: the first Cairo had no western half.
5. `make.py <id> out` for one city, `all.sh` for all.
6. Add the city to `CAPITALS` in `src/capital.ts`, a landmark in `src/landmarks.ts` and two pictures: `public/cities/<id>.webp` (480 x 270, menu) and `public/covers/<id>.webp` (1400 x 1400, loading screen).

Paths in the scripts are written for a folder that holds `scripts/`, `data/` and `out/` side by side.
The output is a derived database under ODbL 1.0, see `public/cities/CREDITS.txt`.
