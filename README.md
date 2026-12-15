# GeoCapture Web

Browser version of the GeoCapture camera, for iPhone Safari (and any phone browser). Step 1: camera and GPS stamp.
Plain HTML and JavaScript, no build step. Camera and location only work over HTTPS (or `localhost`).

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
Zoom is digital (a crop). No tap-to-focus or AE/AF lock. Saving goes through the Share sheet ("Save Image").
Mini map and address come from OpenStreetMap and send the position there; both can be switched off in Settings.
