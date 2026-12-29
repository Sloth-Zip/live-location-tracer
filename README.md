# Live Location Tracer

![tests](https://github.com/Sloth-Zip/live-location-tracer/actions/workflows/tests.yml/badge.svg)

![banner](banner.svg)

Record your own walk, run or ride in the browser and watch the trail, distance and speed update live.

**Live:** https://sloth-zip.github.io/live-location-tracer/

![Preview](og.jpg)

## Features
- Live trail drawn on a canvas, with start point, current position, scale bar and north arrow
- Distance, time, current, average and top speed, and GPS accuracy
- Filters out GPS jitter and very inaccurate fixes
- Saves trips in your browser, and exports any trip as GPX
- Recovers your route if the page reloads or closes while tracing
- Demo walk for trying it without GPS
- Light and dark themes

## Privacy
The page asks for your location only after you press Start. There is no server and no account, so your points are never uploaded. The "Open in OpenStreetMap" link sends your current position to OpenStreetMap only if you click it.

## Run it
Location needs `https` or `localhost`:

```
python3 -m http.server 8000
```

Then open http://localhost:8000. Keep the tab open and the screen on while tracing, because phones pause location for background pages.

## Tests
```
node tests.js
```

Plain HTML, CSS and JavaScript. No libraries.

## Themes

Pick violet, midnight or emerald and cream from the dots on the page. Tap empty space for a splash.
