// =====================================================================
// main.js — 1:1 port of main.py
// Webcam → MediaPipe Hands → Portal → Filter
// =====================================================================

import { FILTROS, FILTRO_NAMES } from './filters.js';
import { portalWidth, ClosingGestureDetector, renderPortal } from './geometry.js';

// MediaPipe landmark indices (same as hand_tracking.py)
const INDEX_TIP = 8;
const THUMB_TIP = 4;

// ── DOM refs ────────────────────────────────────────────
const video            = document.getElementById('webcam');
const canvas           = document.getElementById('output');
const ctx              = canvas.getContext('2d', { willReadFrequently: true });
const loadingEl        = document.getElementById('loading');
const uiOverlay        = document.getElementById('ui-overlay');
const filterNameEl     = document.getElementById('filter-name');
const filterNumberEl   = document.getElementById('filter-number');
const filterIndicator  = document.getElementById('filter-indicator');

// ── Constants ───────────────────────────────────────────
const W = 640;
const H = 480;
canvas.width  = W;
canvas.height = H;

// ── State ───────────────────────────────────────────────
let filtroIndex  = 0;
let modelReady   = false;
const closingDetector = new ClosingGestureDetector();

// ── UI helpers ──────────────────────────────────────────
function updateFilterUI() {
    filterNameEl.textContent   = FILTRO_NAMES[filtroIndex];
    filterNumberEl.textContent = `${filtroIndex + 1} / ${FILTROS.length}`;

    // Trigger pulse animation
    filterIndicator.classList.remove('switching');
    void filterIndicator.offsetWidth; // force reflow
    filterIndicator.classList.add('switching');
}

// ── MediaPipe results callback ──────────────────────────
function onResults(results) {
    // Hide loading overlay on first successful frame
    if (!modelReady) {
        modelReady = true;
        loadingEl.style.display  = 'none';
        uiOverlay.style.display  = 'flex';
        updateFilterUI();
    }

    // Video is already drawn to canvas (mirrored) in the onFrame callback.
    const w = canvas.width;
    const h = canvas.height;

    let leftHand  = null;
    let rightHand = null;

    if (results.multiHandLandmarks && results.multiHandedness) {
        for (let i = 0; i < results.multiHandLandmarks.length; i++) {
            const landmarks = results.multiHandLandmarks[i];
            const handedness = results.multiHandedness[i];
            const rawLabel = handedness.label;

            // Invert label — same as Python code:
            //   raw_label = handedness.classification[0].label
            //   label = "Right" if raw_label == "Left" else "Left"
            // This is needed because we feed a mirrored frame to MediaPipe.
            const label = rawLabel === 'Left' ? 'Right' : 'Left';

            if (label === 'Left') leftHand  = landmarks;
            else                  rightHand = landmarks;
        }
    }

    // Portal is only rendered when BOTH hands are visible
    if (leftHand && rightHand) {
        const p1 = [leftHand[INDEX_TIP].x  * w, leftHand[INDEX_TIP].y  * h];
        const p2 = [leftHand[THUMB_TIP].x  * w, leftHand[THUMB_TIP].y  * h];
        const p3 = [rightHand[INDEX_TIP].x * w, rightHand[INDEX_TIP].y * h];
        const p4 = [rightHand[THUMB_TIP].x * w, rightHand[THUMB_TIP].y * h];

        const width = portalWidth(p1, p2, p3, p4);

        if (closingDetector.update(width, w)) {
            filtroIndex = (filtroIndex + 1) % FILTROS.length;
            updateFilterUI();
        }

        renderPortal(ctx, p1, p2, p3, p4, FILTROS[filtroIndex], w, h);
    }
}

// ── Initialisation ──────────────────────────────────────
async function init() {
    try {
        // Set up MediaPipe Hands (globals from CDN)
        const hands = new window.Hands({
            locateFile: (file) =>
                `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`,
        });

        hands.setOptions({
            maxNumHands:            2,
            minDetectionConfidence: 0.6,
            minTrackingConfidence:  0.6,
            modelComplexity:        1,
        });

        hands.onResults(onResults);

        // Camera utility — opens webcam and drives the frame loop
        const camera = new window.Camera(video, {
            onFrame: async () => {
                // Draw mirrored video to canvas (same as cv2.flip(frame, 1))
                ctx.save();
                ctx.translate(W, 0);
                ctx.scale(-1, 1);
                ctx.drawImage(video, 0, 0, W, H);
                ctx.restore();

                // Send the mirrored canvas to MediaPipe for hand detection
                await hands.send({ image: canvas });
            },
            width:  W,
            height: H,
        });

        await camera.start();
    } catch (err) {
        loadingEl.innerHTML = `
            <div style="text-align:center">
                <p style="color:#ff6b6b;font-size:18px;margin-bottom:10px">
                    ❌ ${err.message}
                </p>
                <p style="color:rgba(255,255,255,0.45);font-size:13px">
                    Please allow camera access and reload the page.
                </p>
            </div>
        `;
    }
}

init();
