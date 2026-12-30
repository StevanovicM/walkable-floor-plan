"""Rebuilds skills/walkable-floor-plan/engine/textures from CC0 scans by Poly Haven (polyhaven.com). Only needed to change the textures.
usage: pip install pillow numpy && python tools/textures.py"""
import io, json, os, urllib.request
import numpy as np
from PIL import Image

OUT = os.path.join(os.path.dirname(__file__), '..', 'skills', 'walkable-floor-plan', 'engine', 'textures')
CACHE = os.environ.get('TEXTURE_CACHE', os.path.join(os.path.dirname(__file__), '.cache'))
os.makedirs(OUT, exist_ok=True); os.makedirs(CACHE, exist_ok=True)
rng = np.random.default_rng(3)


def fetch(name, *path):
    file = os.path.join(CACHE, name + '.jpg')
    if not os.path.exists(file):
        get = lambda u: urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'walkable-floor-plan/1.0'}), timeout=120).read()
        at = json.loads(get(f'https://api.polyhaven.com/files/{name}'))
        for p in path: at = at[p]
        open(file, 'wb').write(get(at['url']))
    return Image.open(file).convert('RGB')


def save(name, a, q):
    Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(f'{OUT}/{name}.webp', quality=q, method=6)
    print(f'{name:12s} {a.shape[1]}x{a.shape[0]} {os.path.getsize(f"{OUT}/{name}.webp") // 1024} KB')


arr = lambda im, size: np.asarray(im.resize(size, Image.LANCZOS), np.float32)
grade = lambda a, target, contrast: np.array(target) * (a / a.reshape(-1, 3).mean(0)) ** contrast   # recolour, keeping the grain

# oak: the scan covers 1.83 m, grain runs vertically
oak = fetch('oak_veneer_01', 'Diffuse', '2k', 'jpg')
save('wood', grade(arr(oak, (1024, 1024)), (202, 168, 128), .6).transpose(1, 0, 2), 82)
boards = grade(arr(oak, (1464, 1464)), (206, 172, 131), .75)          # 800 px/m


def board(w, l, keep=(.62, .86, .96)):
    """one board, grain along its length, with a fine dark edge"""
    y, x = rng.integers(0, 1464 - l), rng.integers(0, 1464 - w)
    b = boards[y:y + l, x:x + w].transpose(1, 0, 2)
    if rng.random() < .5: b = b[:, ::-1]
    if rng.random() < .5: b = b[::-1]
    e = np.ones((w, l), np.float32)
    for d, v in enumerate(keep): e[d, d:l - d] = e[w - 1 - d, d:l - d] = v; e[d:w - d, d] = e[d:w - d, l - 1 - d] = v
    return b * rng.normal(1, .05) * (1 + rng.normal(0, .004, 3)) * e[..., None]


# herringbone, staves 10 x 60 cm, repeats every 2.4 m
W, L, T = 80, 480, 1920
floor, seen = np.zeros((T, T, 3), np.float32), set()
for i in range(-60, 60):
    for j in range(-10, 10):
        for up in (0, 1):
            x, y = i * W + j * L - (W if up else 0), i * W - j * L
            if (x % T, y % T, up) in seen: continue
            seen.add((x % T, y % T, up)); b = board(W, L)
            if up: b = b.transpose(1, 0, 2)
            floor[np.ix_((y + np.arange(b.shape[0])) % T, (x + np.arange(b.shape[1])) % T)] = b
assert len(seen) == T * T // (W * L)                                   # the staves cover the square exactly once
save('herringbone', floor, 78)

# straight planks 20 cm wide, two to a row, repeats every 2.4 m
floor = np.zeros((T, T, 3), np.float32)
for r in range(12):
    l, o = rng.integers(700, 1220), rng.integers(0, T)
    for start, length in ((o, l), (o + l, T - l)): floor[np.ix_(r * 160 + np.arange(160), (start + np.arange(length)) % T)] = board(160, length)
save('planks', floor, 78)


def cloud(n, beta, seed):
    """soft periodic noise"""
    f = np.hypot(np.fft.fftfreq(n)[:, None], np.fft.fftfreq(n)[None]); f[0, 0] = 1
    z = np.fft.ifft2(np.fft.fft2(np.random.default_rng(seed).normal(size=(n, n))) / f ** beta).real
    return (z - z.mean()) / z.std()


def tiles(name, tw, th, base, grout, seed, n=1536):
    px, (yy, xx), r = n / 240, np.mgrid[0:n, 0:n], np.random.default_rng(seed)
    c1, c2, c3, out = cloud(n, 1.7, seed), cloud(n, 1.0, seed + 1), cloud(n, .3, seed + 2), np.zeros((n, n, 3), np.float32)
    for a in range(240 // tw):
        for b in range(240 // th):
            m, (dx, dy) = (xx // int(tw * px) == a) & (yy // int(th * px) == b), r.integers(0, n, 2)
            v = 1 + .028 * np.roll(c1, (dy, dx), (0, 1)) + .014 * np.roll(c2, (dx, dy), (0, 1)) + .006 * c3 + r.normal(0, .012)
            out[m] = (np.array(base) * v[..., None])[m]
    dx, dy = np.minimum(xx % (tw * px), tw * px - xx % (tw * px)), np.minimum(yy % (th * px), th * px - yy % (th * px))
    g = np.clip(1.6 - np.minimum(dx, dy), 0, 1)[..., None]             # about 3 mm of grout
    save(name, out * (1 - g) + np.array(grout) * g, 80)


tiles('tile', 60, 60, (190, 187, 181), (150, 147, 141), 11)
tiles('walltile', 120, 60, (201, 195, 184), (170, 164, 153), 21)

# fabrics: grey weave, tinted by the material
for name, im, contrast in (('linen', fetch('rough_linen', 'AO', '1k', 'jpg'), .6), ('rug', fetch('jogging_melange', 'Diffuse', '2k', 'jpg'), .75)):
    g = arr(im, (512, 512)).mean(-1)
    save(name, np.repeat((228 * (g / g.mean()) ** contrast)[..., None], 3, -1), 78)

# what you see from the windows: all round, from 60 degrees up to 75 degrees down, best side in the middle
Image.MAX_IMAGE_PIXELS = None
for name, source, best in (('garden', 'suburban_garden', .362), ('street', 'wide_street_01', .62)):
    im = fetch(source, 'tonemapped'); w, h = im.size
    a = np.roll(np.asarray(im), int(w * (.5 - best)), 1)[int(h * 30 / 180):int(h * 165 / 180)]
    save(name, arr(Image.fromarray(a), (4096, 1536)), 66)
