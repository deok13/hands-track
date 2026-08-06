```
 _______ _______ _        _______ _______ _______ _______
|   _   |_     _|_|      |_     _|    ___|    ___|    ___|
|.  1___|_|   |_ _  _     _|   |_|    ___|    ___|__     |
|.  __) |_______||_||_|  |_______|_______|_______||_______|
|:  |   |   ___  |  |  |  |   ___
|::.|   |  |   | |  |  |  |  |___
`---'   `--'   `-'--'--'--`------'
  Hand-Tracking Portal Filter — runs in any modern browser
```

# Filters — Hand Portal

> A zero-install, webcam-powered augmented-reality experience.
> Form a portal between your hands. Close them to cycle through eight real-time visual filters.
> No backend. No canvas libraries. Pure HTML, CSS, and JavaScript.

---

## How It Works

```
Webcam feed
    |
    v
 MediaPipe Hands  (CDN -- WASM model, runs in-browser)
    |
    |-- detects 21 landmarks per hand, both hands simultaneously
    |
    v
 Portal geometry  (geometry.js)
    |
    |-- index finger tip  (landmark 8)  +  thumb tip  (landmark 4)
    |-- four points form the corners of a quadrilateral "portal"
    |-- portal width = avg( top edge, bottom edge )
    |
    v
 Closing gesture detector  (ClosingGestureDetector)
    |
    |-- hysteresis: triggers once when width < 16% of frame width
    |-- resets once width > 30% of frame width
    |-- on trigger: filtroIndex = (filtroIndex + 1) % 8
    |
    v
 Filter applied to ROI  (filters.js)
    |
    |-- getImageData() on the bounding rect of the portal quad
    |-- filter function mutates the Uint8ClampedArray in-place
    |-- putImageData() onto an offscreen canvas
    |-- draw back through a canvas clip path (the polygon itself)
    |
    v
 Output canvas  (640 x 480, mirrored -- matches a selfie camera)
```

The webcam video is **never shown directly** -- it is drawn onto the `<canvas>` each frame (horizontally flipped via `ctx.scale(-1,1)`), then that same canvas is fed into MediaPipe. This mirrors the landmark coordinates to match what the user sees.

---

## The Eight Filters

```
 #   Name             Effect
 --- ---------------- -------------------------------------------------------
 1   Grid             Semi-transparent white grid overlaid every 22 px.
                      Grid pixels blended 75% white + 25% original.

 2   Duotone          Four-band luminance posterize:
                      < 60  -> near-black  (10, 8, 15)
                      < 130 -> hot pink    (214, 30, 118)
                      < 195 -> amber       (235, 140, 35)
                      else  -> off-white   (240, 240, 235)

 3   Halftone B/W     Black-and-white halftone dot pattern.
                      Cell size 6 px. Dot radius scales inversely
                      with luminance (bright = small dot).

 4   Chromatic        Chromatic aberration + scanlines.
                      Red channel shifted +6 px right.
                      Blue channel shifted -6 px left.
                      Every 3rd row darkened to 72%.

 5   Thermal          JET colormap (precomputed 256-entry LUT).
                      Dark areas -> deep blue, bright areas -> red.
                      Mimics a thermal/infrared camera.

 6   Vintage          Sepia matrix + radial vignette + film grain.
                      Vignette falls off from center.
                      Grain: uniform random noise 0-24 per pixel.

 7   Frosted          Frosted-glass blur.
                      Separable box blur (radius 12, O(n) per pass).
                      Blended: 55% blur + 45% white.

 8   Halftone Pink    Same algorithm as Halftone B/W but in pink.
                      Background (245, 190, 215), dot (130, 20, 55).
                      Cell size 5 px, tighter dot pattern.
```

---

## File Structure

```
Filters-Web/
|
|-- index.html          Entry point. Loads MediaPipe from CDN,
|                       wires up the loading overlay and UI pill.
|
|-- style.css           Dark theme, glassmorphism filter pill,
|                       animated loader rings, fade-in instructions.
|
`-- js/
    |
    |-- main.js         Orchestrator.
    |                   Initialises MediaPipe Hands + Camera,
    |                   handles the results callback,
    |                   drives the filter-switch UI.
    |
    |-- geometry.js     Three exports:
    |                     portalWidth()           - avg of two edges
    |                     ClosingGestureDetector  - hysteresis class
    |                     renderPortal()          - clip + draw ROI
    |
    `-- filters.js      Eight filter functions + name list.
                        All operate on raw Uint8ClampedArray in-place.
                        Shared helpers: gray(), JET LUT, box blur.
```

---

## Running Locally

This is a fully static site. Serve it from any local HTTP server -- browsers block webcam access on `file://` origins.

**Option 1 -- VS Code Live Server**
Install the Live Server extension, right-click `index.html`, and select *Open with Live Server*.

**Option 2 -- Python**
```bash
# Python 3
python -m http.server 8080
# then open http://localhost:8080
```

**Option 3 -- Node.js**
```bash
npx serve .
```

---

## Usage

```
1. Open the page in a browser that has webcam access.
2. Grant camera permission when prompted.
3. Wait for the hand-tracking model to load (first load fetches the WASM
   model from the CDN -- takes a few seconds).
4. Hold up BOTH hands in view of the camera.
5. Extend your INDEX FINGER and THUMB on each hand.
   The four fingertips define the corners of the portal rectangle.
6. The area inside the portal shows the currently active filter.
7. Slowly bring both hands TOGETHER until the portal closes
   (width < ~16% of frame) to advance to the next filter.
8. Spread your hands apart again to reset and cycle again.
```

---

## Browser Compatibility

```
Chrome  91+   -- full support (recommended)
Edge    91+   -- full support
Firefox 90+   -- supported
Safari  15.4+ -- partial (WebAssembly threading restrictions may apply)
```

Requires:
- `getUserMedia` (webcam access)
- WebAssembly (for MediaPipe WASM backend)
- ES Modules (`type="module"`)
- `CanvasRenderingContext2D.getImageData` / `putImageData`

---

## Dependencies

| Package | Source | Purpose |
|---|---|---|
| `@mediapipe/hands` | jsDelivr CDN | Hand landmark detection (21 points, 2 hands) |
| `@mediapipe/camera_utils` | jsDelivr CDN | Webcam frame loop |
| Inter (font) | Google Fonts | UI typography |

No npm install. No build step. No bundler.

---

## Technical Notes

**Why the label inversion in `main.js`?**
MediaPipe labels hands from its own perspective (as if looking through the camera). Because the canvas feed is mirrored before being sent to MediaPipe, the returned labels are swapped -- a raw `"Left"` label is the user's right hand. The code explicitly inverts this to correctly assign `leftHand` and `rightHand`.

**Why a separable box blur instead of Gaussian in the Frosted filter?**
A true Gaussian requires a full convolution kernel. The separable box blur with a horizontal pass followed by a vertical pass runs in O(w*h) regardless of radius -- fast enough to run on the main thread at 30+ fps without offscreen workers.

**Why `willReadFrequently: true` on the canvas context?**
Every frame calls `getImageData()` to extract the portal ROI. This hint tells the browser to keep the internal buffer in CPU-readable memory rather than GPU VRAM, which significantly reduces readback latency.

**Hysteresis in the gesture detector**
A single threshold would cause the filter to flicker if the portal width hovers near the trigger point. The two-threshold design (close at 16%, re-open at 30%) ensures the gesture fires exactly once per deliberate hand-closing motion.

---

## Origin

This project is a **1:1 browser port of a Python/OpenCV implementation**.
The original used `cv2`, `numpy`, and `mediapipe` in a desktop Python script.
Every filter algorithm, the gesture detector thresholds, and the landmark indices
are preserved exactly -- only the rendering layer changed (Canvas API instead of NumPy arrays).

---

## License

MIT
