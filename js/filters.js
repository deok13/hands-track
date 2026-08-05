// =====================================================================
// 8 visual filters — 1:1 port from filters.py (OpenCV/NumPy → Canvas)
// Each function: (data: Uint8ClampedArray, w: number, h: number) → void
// data is RGBA pixel buffer, modified in-place.
// =====================================================================

// ── Helpers ──────────────────────────────────────────────

// Luminance (matches OpenCV's BGR2GRAY weights)
function gray(r, g, b) {
    return 0.299 * r + 0.587 * g + 0.114 * b;
}

// Precomputed JET colormap LUT (256 entries × 3 channels)
const JET_LUT = buildJetLUT();

function buildJetLUT() {
    const lut = new Uint8Array(256 * 3);
    for (let v = 0; v < 256; v++) {
        let r, g, b;
        if (v < 32) {
            r = 0; g = 0; b = 128 + 4 * v;
        } else if (v < 96) {
            r = 0; g = (v - 32) * 4; b = 255;
        } else if (v < 160) {
            r = (v - 96) * 4; g = 255; b = 255 - (v - 96) * 4;
        } else if (v < 224) {
            r = 255; g = 255 - (v - 160) * 4; b = 0;
        } else {
            r = 255 - (v - 224) * 4; g = 0; b = 0;
        }
        const i = v * 3;
        lut[i] = Math.min(255, Math.max(0, r));
        lut[i + 1] = Math.min(255, Math.max(0, g));
        lut[i + 2] = Math.min(255, Math.max(0, b));
    }
    return lut;
}

// Separable box-blur (sliding-window, O(n) regardless of radius)
function boxBlurH(src, dst, w, h, r) {
    const div = 2 * r + 1;
    for (let y = 0; y < h; y++) {
        let sR = 0, sG = 0, sB = 0;
        for (let ix = -r; ix <= r; ix++) {
            const cx = Math.max(0, Math.min(ix, w - 1));
            const j = (y * w + cx) * 4;
            sR += src[j]; sG += src[j + 1]; sB += src[j + 2];
        }
        for (let x = 0; x < w; x++) {
            const j = (y * w + x) * 4;
            dst[j] = sR / div;
            dst[j + 1] = sG / div;
            dst[j + 2] = sB / div;
            dst[j + 3] = 255;
            const rj = (y * w + Math.max(x - r, 0)) * 4;
            const aj = (y * w + Math.min(x + r + 1, w - 1)) * 4;
            sR += src[aj] - src[rj];
            sG += src[aj + 1] - src[rj + 1];
            sB += src[aj + 2] - src[rj + 2];
        }
    }
}

function boxBlurV(src, dst, w, h, r) {
    const div = 2 * r + 1;
    for (let x = 0; x < w; x++) {
        let sR = 0, sG = 0, sB = 0;
        for (let iy = -r; iy <= r; iy++) {
            const cy = Math.max(0, Math.min(iy, h - 1));
            const j = (cy * w + x) * 4;
            sR += src[j]; sG += src[j + 1]; sB += src[j + 2];
        }
        for (let y = 0; y < h; y++) {
            const j = (y * w + x) * 4;
            dst[j] = sR / div;
            dst[j + 1] = sG / div;
            dst[j + 2] = sB / div;
            dst[j + 3] = 255;
            const rj = (Math.max(y - r, 0) * w + x) * 4;
            const aj = (Math.min(y + r + 1, h - 1) * w + x) * 4;
            sR += src[aj] - src[rj];
            sG += src[aj + 1] - src[rj + 1];
            sB += src[aj + 2] - src[rj + 2];
        }
    }
}

// =====================================================================
// Filters
// =====================================================================

// 1. Grid overlay ────────────────────────────────────────
// Matches filtro_grid: semi-transparent white grid (step 22px).
// Python blends 0.75 × overlay + 0.25 × original on grid pixels.
function filtroGrid(data, w, h) {
    const step = 22;
    for (let y = 0; y < h; y++) {
        const isRow = y % step === 0;
        for (let x = 0; x < w; x++) {
            if (isRow || x % step === 0) {
                const i = (y * w + x) * 4;
                data[i] = 235 * 0.75 + data[i] * 0.25;
                data[i + 1] = 235 * 0.75 + data[i + 1] * 0.25;
                data[i + 2] = 235 * 0.75 + data[i + 2] * 0.25;
            }
        }
    }
}

// 2. Posterize / duotone ─────────────────────────────────
// Matches filtro_1: 4 colour bands by luminance threshold.
// Colours converted BGR→RGB from Python source.
function filtro1(data, w, h) {
    for (let i = 0; i < data.length; i += 4) {
        const g = gray(data[i], data[i + 1], data[i + 2]);
        if (g < 60) {
            data[i] = 10; data[i + 1] = 8; data[i + 2] = 15;
        } else if (g < 130) {
            data[i] = 214; data[i + 1] = 30; data[i + 2] = 118;
        } else if (g < 195) {
            data[i] = 235; data[i + 1] = 140; data[i + 2] = 35;
        } else {
            data[i] = 240; data[i + 1] = 240; data[i + 2] = 235;
        }
    }
}

// 3. Halftone B/W ────────────────────────────────────────
// Matches filtro_2: cell=6, background 245, dot 15.
function filtro2(data, w, h) {
    const cell = 6;
    const half = cell / 2;
    const cellDiv = cell / 1.4;

    for (let y = 0; y < h; y++) {
        const cy = (y % cell) - half;
        const cy2 = cy * cy;
        for (let x = 0; x < w; x++) {
            const i = (y * w + x) * 4;
            const g = gray(data[i], data[i + 1], data[i + 2]);
            const cx = (x % cell) - half;
            const dist = Math.sqrt(cx * cx + cy2);
            const radius = (1 - g / 255) * cellDiv;

            if (dist < radius) {
                data[i] = 15; data[i + 1] = 15; data[i + 2] = 15;
            } else {
                data[i] = 245; data[i + 1] = 245; data[i + 2] = 245;
            }
        }
    }
}

// 4. Chromatic aberration ────────────────────────────────
// Matches filtro_3: R channel shifted left 6px, B shifted right 6px,
// every 3rd row darkened ×0.72.
function filtro3(data, w, h) {
    const shift = 6;
    const out = new Uint8ClampedArray(data.length);

    for (let y = 0; y < h; y++) {
        const row = y * w;
        for (let x = 0; x < w; x++) {
            const i = (row + x) * 4;
            // Red from (x + shift) — np.roll(r, -shift, axis=1)
            const rSrc = (row + ((x + shift) % w)) * 4;
            // Blue from (x - shift) — np.roll(b, +shift, axis=1)
            const bSrc = (row + (((x - shift) % w) + w) % w) * 4;

            out[i] = data[rSrc];       // R
            out[i + 1] = data[i + 1];      // G (unchanged)
            out[i + 2] = data[bSrc + 2];   // B
            out[i + 3] = 255;
        }
    }

    // Darken every 3rd row (y % 3 === 0) — matches out[::3, :, :] *= 0.72
    for (let y = 0; y < h; y += 3) {
        const row = y * w;
        for (let x = 0; x < w; x++) {
            const i = (row + x) * 4;
            out[i] = out[i] * 0.72;
            out[i + 1] = out[i + 1] * 0.72;
            out[i + 2] = out[i + 2] * 0.72;
        }
    }

    data.set(out);
}

// 5. Thermal camera (JET colormap) ───────────────────────
// Matches filtro_5: grayscale → cv2.COLORMAP_JET.
function filtro5(data, w, h) {
    for (let i = 0; i < data.length; i += 4) {
        const g = Math.round(gray(data[i], data[i + 1], data[i + 2]));
        const idx = Math.min(255, Math.max(0, g)) * 3;
        data[i] = JET_LUT[idx];
        data[i + 1] = JET_LUT[idx + 1];
        data[i + 2] = JET_LUT[idx + 2];
    }
}

// 6. Vintage sepia + vignette + grain ────────────────────
// Matches filtro_6: sepia matrix (BGR→BGR in Python, converted to RGB here),
// radial vignette, random noise 0-24.
function filtro6(data, w, h) {
    const cx = w / 2;
    const cy = h / 2;
    const maxDist = Math.sqrt(cx * cx + cy * cy) || 1;

    for (let y = 0; y < h; y++) {
        const dy = y - cy;
        for (let x = 0; x < w; x++) {
            const i = (y * w + x) * 4;
            const r = data[i], g = data[i + 1], b = data[i + 2];

            // Sepia (matching Python's matrix applied to BGR data, re-mapped to RGB)
            let sR = 0.189 * r + 0.769 * g + 0.393 * b;
            let sG = 0.168 * r + 0.686 * g + 0.349 * b;
            let sB = 0.131 * r + 0.534 * g + 0.272 * b;

            sR = Math.min(255, sR);
            sG = Math.min(255, sG);
            sB = Math.min(255, sB);

            // Vignette
            const dx = x - cx;
            const dist = Math.sqrt(dx * dx + dy * dy);
            const vig = Math.max(0, 1 - 0.5 * (dist / maxDist));

            sR *= vig;
            sG *= vig;
            sB *= vig;

            // Grain noise (0–24)
            const noise = Math.random() * 25;

            data[i] = Math.min(255, sR + noise);
            data[i + 1] = Math.min(255, sG + noise);
            data[i + 2] = Math.min(255, sB + noise);
        }
    }
}

// 7. Frosted glass ───────────────────────────────────────
// Matches filtro_blanco: GaussianBlur(35,35) → blend 55% blur + 45% white.
// Approximated with a separable box blur (radius 12).
function filtroBlanco(data, w, h) {
    const r = 12;
    const temp = new Uint8ClampedArray(data.length);

    boxBlurH(data, temp, w, h, r);
    boxBlurV(temp, data, w, h, r);

    // Blend with white: out = blur * 0.55 + 255 * 0.45
    const white = 255 * 0.45; // 114.75
    for (let i = 0; i < data.length; i += 4) {
        data[i] = data[i] * 0.55 + white;
        data[i + 1] = data[i + 1] * 0.55 + white;
        data[i + 2] = data[i + 2] * 0.55 + white;
    }
}

// 8. Halftone pink ───────────────────────────────────────
// Matches filtro_rosa: cell=5, bg (245,190,215), dot (130,20,55) in RGB.
function filtroRosa(data, w, h) {
    const cell = 5;
    const half = cell / 2;
    const cellDiv = cell / 1.3;

    for (let y = 0; y < h; y++) {
        const cy = (y % cell) - half;
        const cy2 = cy * cy;
        for (let x = 0; x < w; x++) {
            const i = (y * w + x) * 4;
            const g = gray(data[i], data[i + 1], data[i + 2]);
            const cx = (x % cell) - half;
            const dist = Math.sqrt(cx * cx + cy2);
            const radius = (1 - g / 255) * cellDiv;

            if (dist < radius) {
                data[i] = 130; data[i + 1] = 20; data[i + 2] = 55;
            } else {
                data[i] = 245; data[i + 1] = 190; data[i + 2] = 215;
            }
        }
    }
}

// ── Exports ─────────────────────────────────────────────

export const FILTROS = [
    filtroGrid,
    filtro1,
    filtro2,
    filtro3,
    filtro5,
    filtro6,
    filtroBlanco,
    filtroRosa,
];

export const FILTRO_NAMES = [
    'Grid',
    'Duotone',
    'Halftone B/W',
    'Chromatic',
    'Thermal',
    'Vintage',
    'Frosted',
    'Halftone Pink',
];
