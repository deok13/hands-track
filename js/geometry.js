// ── Portal width ────────────────────────────────────────
// Average of the top edge (index→index) and bottom edge (thumb→thumb).
export function portalWidth(p1, p2, p3, p4) {
    const topW  = Math.hypot(p3[0] - p1[0], p3[1] - p1[1]);
    const botW  = Math.hypot(p4[0] - p2[0], p4[1] - p2[1]);
    return (topW + botW) / 2;
}

// ── Closing-gesture detector (hysteresis) ───────────────
// Triggers once when the portal width drops below `closeRatio * frameWidth`,
// then requires it to rise above `openRatio * frameWidth` before it can
// trigger again. Identical to the Python ClosingGestureDetector.
export class ClosingGestureDetector {
    constructor(closeRatio = 0.16, openRatio = 0.30) {
        this.closeRatio = closeRatio;
        this.openRatio  = openRatio;
        this.isClosed   = false;
    }

    update(width, frameW) {
        const closeThreshold = this.closeRatio * frameW;
        const openThreshold  = this.openRatio  * frameW;

        let triggered = false;
        if (!this.isClosed && width < closeThreshold) {
            this.isClosed = true;
            triggered = true;
        } else if (this.isClosed && width > openThreshold) {
            this.isClosed = false;
        }
        return triggered;
    }
}

// ── Render portal ───────────────────────────────────────
// Extracts the bounding-rect ROI from the canvas, applies the filter,
// draws it back clipped to the quadrilateral, and strokes the outline.

let _tmpCanvas = null;
let _tmpCtx    = null;

export function renderPortal(ctx, p1, p2, p3, p4, filterFn, canvasW, canvasH) {
    // Polygon order: leftIndex → rightIndex → rightThumb → leftThumb
    const poly = [p1, p3, p4, p2];

    // ── Bounding rect (clamped to canvas) ──
    const xs = poly.map(p => p[0]);
    const ys = poly.map(p => p[1]);

    let x  = Math.max(0, Math.floor(Math.min(...xs)));
    let y  = Math.max(0, Math.floor(Math.min(...ys)));
    let x2 = Math.min(canvasW, Math.ceil(Math.max(...xs)));
    let y2 = Math.min(canvasH, Math.ceil(Math.max(...ys)));

    const bw = x2 - x;
    const bh = y2 - y;
    if (bw <= 1 || bh <= 1) return;

    // ── Extract ROI pixels ──
    const imageData = ctx.getImageData(x, y, bw, bh);

    // ── Apply filter in-place ──
    filterFn(imageData.data, bw, bh);

    // ── Draw filtered ROI through polygon clip ──
    if (!_tmpCanvas) {
        _tmpCanvas = document.createElement('canvas');
        _tmpCtx    = _tmpCanvas.getContext('2d');
    }
    _tmpCanvas.width  = bw;
    _tmpCanvas.height = bh;
    _tmpCtx.putImageData(imageData, 0, 0);

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(poly[0][0], poly[0][1]);
    for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i][0], poly[i][1]);
    ctx.closePath();
    ctx.clip();
    ctx.drawImage(_tmpCanvas, x, y);
    ctx.restore();

    // ── Polygon outline ──
    ctx.beginPath();
    ctx.moveTo(poly[0][0], poly[0][1]);
    for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i][0], poly[i][1]);
    ctx.closePath();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth   = 1;
    ctx.stroke();
}
