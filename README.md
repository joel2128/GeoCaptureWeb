# GeoCapture Web

Browser version of the GeoCapture camera, for iPhone Safari (and any phone browser).
Plain HTML and JavaScript, no build step. Camera and location only work over HTTPS (or `localhost`).

## What it does
- Photos and video with the GPS stamp, 1x/2x/5x digital zoom and pinch zoom, a photo while recording
- 10 stamp templates (quick strip on the camera screen, tap the stamp to open it), and customizing:
  map position and shape, stamp at top or bottom, background darkness, size, full-spectrum colors, what to show
- Saved sites, manual position and time, import a photo (uses the photo's own GPS and date)
- Gallery (by day, search, select, share, delete) and a photo map with a date filter and sharing
- GPS, date and time are written into every saved photo's EXIF data

## Try it on a computer
    cd GeoCaptureWeb && python3 -m http.server 8000
Open http://localhost:8000/ . To pretend to be somewhere: http://localhost:8000/?demo=14.5826,120.97675

## Put it on your iPhone
The files must be served from an HTTPS address. The simplest free way is GitHub Pages:
1. Create a new GitHub repository, push this folder to it.
2. Repository Settings > Pages > Deploy from branch `main`, folder `/ (root)`.
3. Open the `https://<you>.github.io/<repo>/` address in **Safari** on the iPhone, allow Camera and Location.
4. Share button > Add to Home Screen, so it opens full screen.

## Tests
    node test/test.mjs some.jpg out.jpg      (MGRS values, and writes GPS EXIF into out.jpg)

## Limits of a web app on iPhone
Zoom is digital (a crop), except 0.5x on phones with an ultra-wide lens. No tap-to-focus or AE/AF lock. The compass reads degrees from magnetic north (no local correction).
Saving goes through the Share sheet ("Save Image" / "Save Video"). The gallery and photo map only show copies
kept inside the app (stored on the phone; Safari may clear them after a while if the app is not on the Home Screen).
Mini map, map pictures and the address come from OpenStreetMap and send the position there; each can be switched off.


Map styles (OpenStreetMap, OpenTopoMap, CyclOSM, Esri) come from the ATAK map list; Google Satellite, Hybrid, Roadmap and Terrain are included at the owner's request (they load from Google's tile server, which can stop working or be blocked at any time). Bing is not used.
Manual location accepts an MGRS grid, and both maps can be searched by place, MGRS or "lat, lon".

Developed by Joel Marinay. © 2026 Joel Marinay. All rights reserved.
