"""Makes phone-like photos of a page, with the exact tilt known. A pinhole camera looks at a sheet on a desk."""
import numpy as np, cv2

def camera(photo, pitch, yaw, roll, fill, shift=(0, 0)):
    """3x3 matrix from page units (page width = 1, y down, centred) to photo pixels."""
    W, H = photo; f = max(W, H) / 2 / np.tan(np.radians(33.5))
    p, y, r = np.radians([pitch, yaw, roll])
    Rx = np.array([[1, 0, 0], [0, np.cos(p), -np.sin(p)], [0, np.sin(p), np.cos(p)]])
    Ry = np.array([[np.cos(y), 0, np.sin(y)], [0, 1, 0], [-np.sin(y), 0, np.cos(y)]])
    Rz = np.array([[np.cos(r), -np.sin(r), 0], [np.sin(r), np.cos(r), 0], [0, 0, 1]])
    R = Rz @ Rx @ Ry; K = np.array([[f, 0, W / 2 + shift[0] * W], [0, f, H / 2 + shift[1] * H], [0, 0, 1]]); d = f / (fill * W)
    return K, R, np.array([0, 0, d])

def photo_of(page, size=(1512, 2016), pitch=0, yaw=0, roll=0, fill=0.86, shift=(0, 0), curl=0.0, seed=0, light=0.35, blur=1.0, noise=6):
    rng = np.random.default_rng(seed); W, H = size; ph, pw = page.shape[:2]; aspect = ph / pw
    K, R, t = camera(size, pitch, yaw, roll, fill, shift)
    u, v = np.meshgrid(np.arange(W, dtype=np.float32), np.arange(H, dtype=np.float32))
    ray = np.stack([(u - K[0, 2]) / K[0, 0], (v - K[1, 2]) / K[1, 1], np.ones_like(u)], -1) @ R  # camera -> page axes
    cam = -R.T @ t; z = np.zeros_like(u)
    for _ in range(12 if curl else 1):  # where each ray meets the (curled) sheet
        k = (z - cam[2]) / ray[..., 2]; X = cam[0] + k * ray[..., 0]; Y = cam[1] + k * ray[..., 1]
        if curl: z = -curl * np.exp(-((np.clip(X, -0.5, 0.5) + 0.5) / 0.35) ** 2)
    mx = ((X + 0.5) * pw - 0.5).astype(np.float32); my = ((Y / aspect + 0.5) * ph - 0.5).astype(np.float32)
    sheet = cv2.remap(page, mx, my, cv2.INTER_AREA if pw > 2 * W else cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE).astype(np.float32)
    inside = (np.abs(X) <= 0.5) & (np.abs(Y) <= aspect / 2)
    grain = cv2.resize(rng.normal(0, 1, (H // 6, W // 90)).astype(np.float32), (W, H), interpolation=cv2.INTER_CUBIC)
    base = rng.uniform([40, 60, 90], [130, 150, 180]); desk = base + grain[..., None] * 9
    img = np.where(inside[..., None], sheet * 0.93, desk)
    a = rng.uniform(0, 2 * np.pi); ramp = ((u / W - 0.5) * np.cos(a) + (v / H - 0.5) * np.sin(a)); img *= (1 - light * (ramp + 0.5))[..., None]
    if light: # soft shadow of a hand or the phone
        cx, cy, rad = rng.uniform(0, W), rng.uniform(0, H), rng.uniform(0.35, 0.7) * W
        img *= (1 - 0.35 * light / 0.35 / (1 + np.exp((np.hypot(u - cx, v - cy) - rad) / (0.03 * W))))[..., None]
    if blur: img = cv2.GaussianBlur(img, (0, 0), blur)
    img += rng.normal(0, noise, img.shape[:2])[..., None] + rng.normal(0, noise / 3, img.shape)
    return np.clip(img, 0, 255).astype(np.uint8), (K, R, t, aspect, curl)

def to_photo(cam, P):
    """Page points (N,2) in page units -> photo pixels."""
    K, R, t, aspect, curl = cam; z = -curl * np.exp(-((P[:, 0] + 0.5) / 0.35) ** 2) if curl else np.zeros(len(P))
    q = (np.c_[P, z] @ R.T + t) @ K.T; return q[:, :2] / q[:, 2:]

def tilt_left(cam, warp=None, n=7):
    """How far page-horizontal and page-vertical directions are from level/plumb (degrees) over the page, after an optional warp."""
    a = cam[3]; g = np.stack(np.meshgrid(np.linspace(-0.4, 0.4, n), np.linspace(-0.42, 0.42, n) * a), -1).reshape(-1, 2); e = 0.02
    f = (lambda P: to_photo(cam, P)) if warp is None else (lambda P: warp(to_photo(cam, P)))
    h = f(g + [e, 0]) - f(g - [e, 0]); v = f(g + [0, e]) - f(g - [0, e])
    return np.degrees(np.arctan2(h[:, 1], h[:, 0])), np.degrees(np.arctan2(v[:, 0], v[:, 1]))
