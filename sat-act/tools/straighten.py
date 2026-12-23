"""Levels a photo of a page, so the lines of a graph or table run straight across and straight down.

A photo taken a little from the side tilts a graph's grid. An AI that reads such a graph straight across
gets the wrong value: 3 degrees of tilt can move a point by a tenth of the axis.

How it works: in small blocks of the picture, find the angle at which the print lines up best (text lines,
table rules, grid lines, axes). One camera angle that explains most blocks gives the main correction, and a
smooth field of small slopes takes care of a page that curls, like an open book. No paper edge is needed.

plan(small) returns None when the photo is fine as it is, when there is too little print to go by, or when
the result would not be clearly more level; the photo then stays exactly as it was. Nothing is ever cropped.
"""
import cv2
import numpy as np

WORK = 1600  # long edge of the picture that is measured
MAX_TILT = 25.0  # degrees
LEVEL = 0.35  # a page tilted less than this (degrees) is left alone
CURLED = 0.6  # average slope (degrees) left after the main correction that counts as a curled page
STROKES = 0.6  # what a block's letter strokes count for, next to lines that line up
TIE = 0.5  # how strongly the camera ties lines down to lines across, in blocks of print
GRID_X, GRID_Y = 11, 7  # nodes of the slope field


def _ink(picture):
    """Print on evenly lit paper: 1 is blank, lower is darker. Evens out shadows and lamp light, and blanks a dark desk."""
    gray = cv2.cvtColor(picture, cv2.COLOR_RGB2GRAY) if picture.ndim == 3 else picture
    tiny = cv2.resize(gray, None, fx=0.25, fy=0.25, interpolation=cv2.INTER_AREA)  # the paper itself has no fine detail
    k = max(5, int(max(tiny.shape) / 40)) | 1
    paper = cv2.GaussianBlur(cv2.morphologyEx(tiny, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k))), (0, 0), k / 2)
    paper = cv2.resize(paper, gray.shape[::-1], interpolation=cv2.INTER_LINEAR)
    ink = np.clip(gray.astype(np.float32) / np.maximum(paper.astype(np.float32), 1), 0, 1)
    ink[paper < 0.25 * np.percentile(paper, 95)] = 1
    return cv2.GaussianBlur(ink, (0, 0), 1.0)


def _blocks(ink, angles, size, step, most=3000):
    """For each block with enough print: its middle, how sharply the print lines up at every angle, for lines
    running across and for lines running down, and how many upright strokes (of letters) lean at every angle.
    (Lining up: sums the edges along each angle. They add up when the angle is right and cancel out when it isn't.)"""
    gx, gy = cv2.Sobel(ink, cv2.CV_32F, 1, 0, ksize=3) / 4, cv2.Sobel(ink, cv2.CV_32F, 0, 1, ksize=3) / 4
    printed = (np.hypot(gx, gy) > 0.06) & (cv2.erode(ink, np.ones((7, 7))) < 0.72)  # dark on light: not wood grain or a shadow
    t = np.radians(angles).astype(np.float32)
    c, s, n = np.cos(t)[:, None], np.sin(t)[:, None], len(t)
    r0 = int(size * 0.75)
    row = (np.arange(n, dtype=np.int32) * 2 * r0 + r0)[:, None]

    def sharpness(offset, edge):
        sums = np.bincount((np.rint(offset).astype(np.int32) + row).ravel(), edge.ravel(), 2 * r0 * n).reshape(n, -1)
        return np.einsum('ij,ij->i', sums, sums)

    bell = np.exp(-(np.arange(-round(4 / (angles[1] - angles[0])), round(4 / (angles[1] - angles[0])) + 1) * (angles[1] - angles[0]) / 2) ** 2 / 2)
    bins = np.append(angles, 2 * angles[-1] - angles[-2]) - (angles[1] - angles[0]) / 2
    lean = np.degrees(np.arctan2(-gy * np.where(gx < 0, -1, 1), np.abs(gx) + 1e-9))
    x, y, across, down, strokes = [], [], [], [], []
    h, w = ink.shape
    for cy in np.arange(size / 2, h - size / 2 + 1, step):
        for cx in np.arange(size / 2, w - size / 2 + 1, step):
            y0, x0 = int(cy - size / 2), int(cx - size / 2)
            py, px = np.nonzero(printed[y0:y0 + size, x0:x0 + size])
            if len(py) < 250:
                continue
            leans, edges = lean[y0 + py, x0 + px], gx[y0 + py, x0 + px] ** 2
            strokes.append(np.convolve(np.histogram(leans, bins, weights=edges)[0], bell, 'same') + 1e-6)
            if len(py) > most:
                pick = np.linspace(0, len(py) - 1, most).astype(int)
                py, px = py[pick], px[pick]
            ex, ey = gx[y0 + py, x0 + px], gy[y0 + py, x0 + px]
            u, v = (px - size / 2).astype(np.float32), (py - size / 2).astype(np.float32)
            x.append(cx)
            y.append(cy)
            across.append(sharpness(v * c - u * s, ey * c - ex * s))
            down.append(sharpness(u * c - v * s, ex * c - ey * s))
    return np.array(x), np.array(y), np.array(across), np.array(down), np.array(strokes)


def _clear(curves):
    """The curves scaled to 0..1, and a weight per block: how clearly one angle beats the others."""
    low, high = np.median(curves, 1, keepdims=True), curves.max(1, keepdims=True)
    return np.clip((curves - low) / np.maximum(high - low, 1e-9), 0, 1), np.clip((high[:, 0] / np.maximum(low[:, 0], 1e-9) - 1.25) / 2.5, 0, 1)


def _upright(down, strokes, x, y):
    """Everything that says which way is down: lines that line up, and the strokes of letters (which count for a bit less)."""
    (d, wd), (s, ws) = _clear(down), _clear(strokes)
    return np.vstack([d, s]), np.concatenate([wd, STROKES * ws]), np.tile(y, 2), np.tile(x, 2)


def _at(curves, angles, degrees):
    i = np.clip((degrees - angles[0]) / (angles[1] - angles[0]), 0, len(angles) - 1.001)
    k = i.astype(int)
    r = np.arange(len(curves))
    return (1 - i + k) * curves[r, k] + (i - k) * curves[r, k + 1]


def _agree(curves, weight, p, q, angles, wide, unlikely=lambda b, c: 0.0):
    """The slope b in the middle and the convergence c that most blocks agree on. p runs along the lines,
    q from line to line; straight lines seen from an angle have slope (b - c q) / (1 - c p)."""
    def score(b, c):
        return float(np.sum(weight * _at(curves, angles, np.degrees(np.arctan2(b - c * q, 1 - c * p))) ** (1 if wide else 2))) - unlikely(b, c)

    best = (score(0.0, 0.0), 0.0, 0.0)
    if wide:
        for b in np.tan(np.radians(np.arange(1 - MAX_TILT, MAX_TILT, 0.75))):
            for c in np.linspace(-0.45, 0.45, 19):
                best = max(best, (score(b, c), b, c))
    db, dc = np.tan(np.radians(0.4 if wide else 1.0)), 0.025 if wide else 0.04
    while db > np.tan(np.radians(0.01)):
        _, b0, c0 = best
        for i in range(-3, 4):
            for j in range(-3, 4):
                best = max(best, (score(b0 + i * db, c0 + j * dc), b0 + i * db, c0 + j * dc))
        db, dc = db / 2, dc / 2
    return best[1], best[2]


def _matrix(bh, ch, bv, cv, w, h):
    """The 3x3 matrix that makes both families of lines level and plumb and keeps sizes at the middle."""
    u = max(w, h) / 2
    horizon = np.cross([1, bh, ch], [bv, 1, cv])
    tilt = np.array([[1, 0, 0], [0, 1, 0], horizon / horizon[2]])
    turn = np.eye(3)
    turn[:2, :2] = np.linalg.inv(np.array([[1, bv], [bh, 1]]) / [np.hypot(1, bh), np.hypot(1, bv)])
    unit = np.array([[1 / u, 0, -w / 2 / u], [0, 1 / u, -h / 2 / u], [0, 0, 1]])
    return np.linalg.inv(unit) @ turn @ tilt @ unit


def _nodes(x, y):
    """How much each node of the slope field counts at each point (x and y in 0..1)."""
    a = np.zeros((len(x), GRID_X * GRID_Y))
    fx, fy = np.clip(x, 0, 1) * (GRID_X - 1), np.clip(y, 0, 1) * (GRID_Y - 1)
    i, j = np.minimum(fx.astype(int), GRID_X - 2), np.minimum(fy.astype(int), GRID_Y - 2)
    r = np.arange(len(x))
    for di, wi in ((0, 1 - fx + i), (1, fx - i)):
        for dj, wj in ((0, 1 - fy + j), (1, fy - j)):
            a[r, (j + dj) * GRID_X + i + di] = wi * wj
    return a


def _bends():
    """Rows that ask neighbouring nodes to change evenly, so the field stays smooth."""
    at = np.arange(GRID_X * GRID_Y).reshape(GRID_Y, GRID_X)
    triples = [(0.5, at[j, i - 1:i + 2]) for j in range(GRID_Y) for i in range(1, GRID_X - 1)] + [(1.0, at[j - 1:j + 2, i]) for j in range(1, GRID_Y - 1) for i in range(GRID_X)]
    rows = np.zeros((len(triples), at.size))
    for row, (k, t) in zip(rows, triples):
        row[t] = k * np.array([1, -2, 1])
    return rows


def _slopes(curves, weight, x, y, angles):
    """A smooth field of slopes through the blocks' best angles. Blocks that don't fit in with the rest lose their say."""
    a, rest = _nodes(x, y), np.vstack([_bends(), 0.03 * np.eye(GRID_X * GRID_Y)])
    best, w = angles[np.argmax(curves, 1)], weight
    for turn in range(12):
        k = np.sqrt(w)
        field = np.linalg.lstsq(np.vstack([a * k[:, None], rest]), np.concatenate([best * k, np.zeros(len(rest))]), rcond=None)[0]
        now, reach = a @ field, max(0.5, 3 - 0.4 * turn)
        best = angles[np.argmax(np.where(np.abs(angles - now[:, None]) <= reach + 0.6, curves, -1), 1)]
        w = weight * np.exp(-((best - now) / reach) ** 2)
    return field.reshape(GRID_Y, GRID_X), float(np.sqrt(np.sum(w * now ** 2) / max(w.sum(), 1e-9)))


class Plan:
    """Where every pixel of the levelled page comes from in the photo. All sizes are those of the measured picture."""

    def __init__(self, matrix, w, h, shift=None):
        self.matrix, self.w, self.h, self.shift = matrix, w, h, shift  # shift: extra up/down moves for a curled page
        edge = np.linspace(0, 1, 21)
        rim = np.concatenate([np.c_[edge, 0 * edge], np.c_[edge, 0 * edge + 1], np.c_[0 * edge, edge], np.c_[0 * edge + 1, edge]]) * [w, h]
        p = np.c_[rim, np.ones(len(rim))] @ matrix.T
        self.seen = bool((p[:, 2] > 0.3).all())  # the whole photo stays in front of the camera
        p = p[:, :2] / np.where(np.abs(p[:, 2:]) < 1e-6, 1e-6, p[:, 2:])
        reach = 0 if shift is None else float(np.abs(shift).max())
        self.box = tuple(float(v) for v in (p[:, 0].min(), p[:, 1].min() - reach, p[:, 0].max(), p[:, 1].max() + reach))  # holds the whole photo

    def apply(self, photo, scale=1.0, box=None):
        """The levelled picture. scale: output pixels per measured pixel in the middle of the page."""
        x0, y0, x1, y1 = box or self.box
        w, h = max(1, round((x1 - x0) * scale)), max(1, round((y1 - y0) * scale))
        x, y = np.meshgrid((np.arange(w, dtype=np.float32) + 0.5) / scale + x0, (np.arange(h, dtype=np.float32) + 0.5) / scale + y0)
        if self.shift is not None:
            y = y + cv2.remap(self.shift, x - 0.5, y - 0.5, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
        m = np.linalg.inv(self.matrix).astype(np.float32)
        d = m[2, 0] * x + m[2, 1] * y + m[2, 2]
        kx, ky = photo.shape[1] / self.w, photo.shape[0] / self.h
        px, py = (m[0, 0] * x + m[0, 1] * y + m[0, 2]) / d * kx - 0.5, (m[1, 0] * x + m[1, 1] * y + m[1, 2]) / d * ky - 0.5
        return cv2.remap(photo, px, py, cv2.INTER_CUBIC, borderMode=cv2.BORDER_CONSTANT, borderValue=(255, 255, 255))


def _level(picture):
    """How level the print is and how upright, each from 0 to 1, judged again from scratch; None when it can't be told."""
    ink = _ink(picture)
    angles = np.arange(-MAX_TILT, MAX_TILT + 0.01, 0.5)
    _, _, across, down, strokes = _blocks(ink, angles, int(min(ink.shape) * 0.2), int(min(ink.shape) * 0.14), 2000)
    if len(across) < 6:
        return None
    zero = np.zeros(len(across))
    parts = _clear(across), _upright(down, strokes, zero, zero)[:2]
    return np.array([float(np.sum(w * _at(c, angles, np.zeros(len(c)))) / max(w.sum(), 1e-9)) for c, w in parts])


def plan(small, focal=1.45):
    """small: the photo (RGB) with a long edge of at most WORK pixels. focal: the lens, in half long edges (a phone's
    main camera is about 1.45). Returns (Plan or None, a note for the log)."""
    cv2.setNumThreads(1)
    h, w = small.shape[:2]
    u, middle = max(h, w) / 2, np.array([w / 2, h / 2])
    ink = _ink(small)
    angles = np.arange(-MAX_TILT, MAX_TILT + 0.01, 0.5)
    size = int(min(h, w) * 0.26)
    x, y, across, down, strokes = _blocks(ink, angles, size, size // 2)
    if len(x) < 6:
        return None, 'too little print to tell'
    x, y = (x - middle[0]) / u, (y - middle[1]) / u
    (a, wa), (d, wd, p, q) = _clear(across), _upright(down, strokes, x, y)
    if wa.sum() < 3 or wd.sum() < 1.5:
        return None, 'no clear lines to go by'
    # Text gives plenty of lines across but few lines down. A camera ties the two together (they are square to
    # each other on the paper), so where the print says little about the lines down, that decides.
    bh, ch = _agree(a, wa, x, y, angles, True)
    bv, cv = _agree(d, wd, p, q, angles, True, lambda b, c: TIE * ((b + bh + focal ** 2 * ch * c) / 0.026) ** 2 + TIE * (c / 0.2) ** 2)
    matrix = _matrix(bh, ch, bv, cv, w, h)

    def seen(m, shift=None):  # the levelled picture at the measured size; what lies outside the photo is blank
        return Plan(m, w, h, shift).apply(small, 1.0, (0, 0, w, h))

    # The same again on the levelled picture, in finer steps.
    fine = np.arange(-4, 4.01, 0.1)
    for _ in range(2):
        x, y, across, down, strokes = _blocks(_ink(seen(matrix)), fine, int(min(h, w) * 0.24), int(min(h, w) * 0.12))
        if len(x) < 6:
            return None, 'too little print to tell'
        x, y = (x - middle[0]) / u, (y - middle[1]) / u
        (a, wa), (d, wd, p, q) = _clear(across), _upright(down, strokes, x, y)
        bh, ch = _agree(a, wa, x, y, fine, False)
        bv, cv = _agree(d, wd, p, q, fine, False, lambda b, c: TIE * ((b + bh) / 0.017) ** 2 + TIE * (c / 0.06) ** 2)
        matrix = _matrix(bh, ch, bv, cv, w, h) @ matrix

    # A curled page: follow the text lines and grid lines where they still slope.
    shift, bend = None, 0.0
    size, step = int(min(h, w) * 0.16), int(min(h, w) * 0.09)
    for turn in range(3):
        angles = np.arange(-14, 14.01, 0.5) if turn == 0 else np.arange(-3, 3.01, 0.15)
        x, y, across, _, _ = _blocks(_ink(seen(matrix, shift)), angles, size, step, 1500)
        if len(x) < 12:
            break
        field, slope = _slopes(*_clear(across), x / w, y / h, angles)
        if turn == 0:
            bend = slope
            if slope < CURLED:
                break
        more = np.cumsum(np.tan(np.radians(cv2.resize(field.astype(np.float32), (w, h), interpolation=cv2.INTER_LINEAR))), 1, dtype=np.float32)
        more -= more[:, w // 2:w // 2 + 1]
        gx, gy = np.meshgrid(np.arange(w, dtype=np.float32), np.arange(h, dtype=np.float32))
        shift = more if shift is None else more + cv2.remap(shift, gx, gy + more, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)

    if shift is not None:  # only when it makes the lines across clearly straighter than the main correction alone
        flat, curled = _level(seen(matrix)), _level(seen(matrix, shift))
        if flat is None or curled is None or curled[0] < flat[0] + 0.08:
            shift = None

    # How far the photo is from level where there is print: what the correction does to short level and plumb lines.
    corners = np.array([[fx * w, fy * h] for fx in (0.2, 0.5, 0.8) for fy in (0.2, 0.5, 0.8)])
    back = np.linalg.inv(matrix)

    def to_photo(p):
        q = np.c_[p, np.ones(len(p))] @ back.T
        return q[:, :2] / q[:, 2:]

    level, plumb = to_photo(corners + [5, 0]) - to_photo(corners - [5, 0]), to_photo(corners + [0, 5]) - to_photo(corners - [0, 5])
    tilt = max(np.abs(np.degrees(np.arctan2(level[:, 1], level[:, 0]))).max(), np.abs(np.degrees(np.arctan2(plumb[:, 0], plumb[:, 1]))).max())
    if shift is None and tilt < LEVEL:
        return None, 'already level'
    result = Plan(matrix, w, h, shift)
    x0, y0, x1, y1 = result.box
    if not result.seen or tilt > MAX_TILT + 10 or (x1 - x0) * (y1 - y0) > 3 * w * h:
        return None, 'no sensible camera angle found'
    # Judge the result from scratch, the same way for every picture; keep the photo unless it is clearly better.
    before, after = _level(small), _level(seen(matrix, shift))
    if before is None or after is None or after.sum() < before.sum() + 0.05 or (after < before - 0.05).any():
        return None, 'levelling did not clearly help'
    return result, f'levelled a tilt of up to {tilt:.1f} degrees' + (f' and a curled page ({bend:.1f} degrees)' if shift is not None else '')
