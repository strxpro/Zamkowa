"""parts.py — the pizza taken apart into layers that the website stacks in the browser.

    base-<key>          a plain pizza (dough, sauce, melted cheese, ground shadow), one per sauce the site knows
    layer-dough         the same pizza step by step: the bare baked dough with its ground shadow,
    layer-sauce-<key>   only the sauce,
    layer-cheese        only the melted cheese (layer-cheese-white: the wider cheese of the pizza without sauce)
    top-<key>           the pieces of one topping alone, lying where they would lie on that pizza

Everything is shot exactly like scenes.pizza_top (same pizza underneath, camera, lights, grade), so the files
are pixel-registered to each other and to the whole-pizza renders.

A layer is never rendered on its own. The pizza is rendered without it and with it, and `matte` works out
the picture that turns the first render into the second when it is laid on top: the pieces themselves plus
the small shadows they cast on what is below. So a stack of layers reads as one render.
"""
import json
import os
import tempfile

import bpy
import numpy as np
from PIL import Image, ImageFilter

import kit
import pizza
import scenes

SIZE = 900
SAMPLES = 20
QUALITY = 86
SEED = pizza.slug_seed("margherita")  # the pizza under every layer is the one of pizza/margherita

# site key (DishArt.base) -> sauce in pizza.SAUCES
BASES = {"tomato": "tomato", "rose": "pink", "pesto": "pistachio", "oil": "garlic", "white": None}

# layer key -> [(generator in pizza.TOPPINGS, count[, options]), ...]; counts are typical for pizza.PIZZAS.
# The first block uses the keys of the website (art.toppings in src/lib/seed/menu.ts), the second one keeps
# the generators the site has no key for under their own names.
TOPS = {
    "bacon": [("bacon", 7)],
    "basil": [("basil", 6, dict(sep=1.3))],
    "bluecheese": [("blue", 14)],
    "broccoli": [("broccoli", 7)],
    "burrata": [("burrata", 1)],
    "camembert": [("camembert", 6)],
    "cherry": [("cherry", 9)],
    "chicken": [("chicken", 9)],
    "chilli": [("chilli", 14)],
    "corn": [("corn", 32)],
    "cranberry": [("cranberry", 16)],
    "egg": [("egg", 1)],
    "ham": [("ham", 10)],
    "herb": [("oregano", 100)],
    "mascarpone": [("mascarpone", 8)],
    "mozzarella": [("mozz_round", 7)],
    "mushroom": [("mushroom", 10)],
    "olive": [("olive", 11)],
    "onion": [("onion", 10)],
    "oscypek": [("oscypek", 7)],
    "parma": [("parma", 6, dict(rmin=0.36, rmax=0.60))],
    "pear": [("pear", 8)],
    "pepper": [("bellpepper", 10)],
    "pickle": [("pickle", 10)],
    "pineapple": [("pineapple", 13)],
    "pistachio": [("pistachio", 60)],
    "porcini": [("porcini", 9)],
    "rocket": [("rocket", 14)],
    "salami": [("salami", 9)],
    "sausage": [("sausage", 9)],
    "shrimp": [("shrimp", 8)],
    "sundried": [("sundried", 9)],
    "tomato": [("tomato", 5)],
    "tuna": [("tuna", 9)],
    # --- pizza.py only
    "chicken_spicy": [("chicken_spicy", 10)],
    "chives": [("chives", 80)],
    "mozz_blob": [("mozz_blob", 7)],
    "onion_red": [("onion_red", 7)],
    "oregano": [("oregano", 100)],
    "parsley": [("parsley", 90)],
    "pepper_green": [("pepper", 6)],
    "pepper_red": [("pepper_red", 6)],
    "salami_spicy": [("salami_spicy", 10)],
    "yellow_pool": [("yellow_pool", 7)],
}

SAUCED = [k for k, v in BASES.items() if v is not None]
ORDER = (["base-" + k for k in BASES] + ["layer-dough"] + ["layer-sauce-" + k for k in SAUCED] +
         ["layer-cheese", "layer-cheese-white"] + ["top-" + k for k in TOPS])


def max_kb(name):
    return 48 if name.startswith("top-") else 60 if name.startswith("layer-sauce") else 150


# ----------------------------------------------------------------------------
# scenes
# ----------------------------------------------------------------------------
def _shoot():
    kit.shadow_catcher()
    kit.lights("top")
    kit.camera_top(scenes.TOP_VIEW)


def stage(name):
    """The pizza up to one step: 'dough', 'sauce-<key>' (dough + sauce) or 'base-<key>' (+ cheese)."""
    kind, _, key = name.partition("-")
    kit.reset()
    root, L = pizza.build_base(SEED, sauce=BASES[key] if key else None, coverage=1.0 if kind == "base" else 0.0)
    _shoot()
    return root, L


def topping(key):
    """The plain tomato pizza with one topping scattered over it."""
    kit.reset()
    root, L = pizza.build_base(SEED)
    S = pizza.Scatter(pizza.slug_seed("top-" + key), L["toppings"])  # its own seed: layers do not share spots
    for item in TOPS[key]:
        name, n = item[0], item[1]
        opts = dict(item[2]) if len(item) > 2 else {}
        if name == "parma":
            S.parma(n, **opts)
        else:
            S.put(name, n, **opts)
    bpy.context.view_layer.update()
    _shoot()
    return root, L


def _height(objs):
    """How far the tallest of the objects stands out (its own height), in scene units."""
    h = 0.0
    for o in objs:
        z = kit.world_coords([o])[:, 2]
        if len(z):
            h = max(h, float(z.max() - z.min()))
    return h


# ----------------------------------------------------------------------------
# renders
# ----------------------------------------------------------------------------
def _f(im):
    return np.asarray(im, dtype=np.float32) / 255.0


def _u8(x):
    return Image.fromarray(np.clip(x * 255.0 + 0.5, 0, 255).astype(np.uint8))


def _tmp(tag):
    return os.path.join(tempfile.gettempdir(), "zamkowa-parts-%d-%s.png" % (os.getpid(), tag))


def _beauty(size, samples):
    """Render the scene like every other job (graded, alpha tidied) and read it back as float RGBA."""
    png = kit.render(_tmp("beauty"), size, samples)
    with Image.open(png) as im:
        a = _f(im.convert("RGBA"))
    os.remove(png)
    return a


def _cover(L, below, size):
    """How much of each pixel (0..1) is covered by what remains when the layers `below` are held out."""
    sc = bpy.context.scene
    for k in below:
        for o in L[k].children:
            o.is_holdout = True
    bpy.data.objects["Catcher"].hide_render = True
    c = sc.cycles
    c.samples = 32
    c.use_adaptive_sampling = False
    c.use_denoising = False
    c.max_bounces = 0
    sc.render.resolution_x = sc.render.resolution_y = size
    sc.render.filepath = _tmp("cover")
    bpy.ops.render.render(write_still=True)
    with Image.open(sc.render.filepath) as im:
        a = _f(im.convert("RGBA").getchannel("A"))
    os.remove(sc.render.filepath)
    return a


_PLATES = {}  # (stage, size, samples) -> (picture, coverage of the part added last); one run renders each once


def plate(name, size, samples):
    key = (name, size, samples)
    if key not in _PLATES:
        root, L = stage(name)
        pic = _beauty(size, samples)
        cover = None
        if name.startswith("sauce-"):
            cover = _cover(L, ("dough",), size)
        elif name in ("base-tomato", "base-white"):
            cover = _cover(L, ("dough", "sauce"), size)
        _PLATES[key] = (pic, cover)
    return _PLATES[key]


# ----------------------------------------------------------------------------
# the matte
# ----------------------------------------------------------------------------
SUN = (3.4 / 4.6, 3.0 / 4.6)  # shadow offset in the picture (right, down) per unit of height: key of kit.lights("top")
TOL = 3.0 / 255               # differences this small are render noise
HAZE = 0.05                   # the faintest shadow worth keeping
RIDGE = 0.02                  # pulls the rim alpha to the coverage where a piece has the colour of its ground


def _blur(x, sigma):
    r = int(3 * sigma) + 1
    k = np.exp(-0.5 * (np.arange(-r, r + 1) / sigma) ** 2).astype(np.float32)
    k /= k.sum()
    for ax in (0, 1):
        n = x.shape[ax]
        p = np.pad(x, [(r, r) if i == ax else (0, 0) for i in range(x.ndim)], mode="edge")
        x = sum(w * (p[j:j + n] if ax == 0 else p[:, j:j + n]) for j, w in enumerate(k))
    return x


def _shift(x, dx, dy):
    out = np.zeros_like(x)
    h, w = x.shape
    out[max(dy, 0):h + min(dy, 0), max(dx, 0):w + min(dx, 0)] = \
        x[max(-dy, 0):h + min(-dy, 0), max(-dx, 0):w + min(-dx, 0)]
    return out


def matte(under, over, cover, lift=0.0):
    """The layer that turns the render `under` into the render `over` when laid on top of it.

    under, over: float RGBA pictures (graded); cover: 0..1, how much of each pixel the new pieces take;
    lift: how high they stand, i.e. how far their shadows can reach. Returns a PIL RGBA image.

    Pieces keep their own colour right up to the rim (taken from inside the piece, never mixed with the
    cheese behind it), so they can lie on anything without a halo. Shadows are a dark, slightly warm veil:
    only as much colour as two of the three channels ask for, which never glows on a dark topping below.
    """
    size = under.shape[0]
    k = size / 900.0
    A, B = under[..., :3], over[..., :3]
    solid = (under[..., 3] > 0.98) & (over[..., 3] > 0.98)
    piece = (cover > 0.004) & solid
    m = piece.astype(np.float32)
    c = cover * m

    # --- shadows: darker than before, smooth, next to a piece or down-right of it (speckles, hairlines = noise)
    need = np.clip(1.0 - (B + TOL) / np.maximum(A, 1e-4), 0, 1)
    a0 = np.median(need, axis=-1)
    deep = np.clip((a0 - 0.25) / 0.5, 0, 1)  # the dark crease right at a piece keeps its true colour
    a0 = a0 + deep * deep * (3 - 2 * deep) * (need.max(-1) - a0)
    a0 = np.minimum(a0, _f(_u8(np.where(piece, 1.0, a0)).filter(ImageFilter.MedianFilter(5))))
    tint = np.clip((B - A * (1 - a0[..., None])) / np.maximum(a0[..., None], 1e-3), 0, 1)
    zone = _u8(m)
    for _ in range(max(1, int(round(5 * k)))):
        zone = zone.filter(ImageFilter.MaxFilter(5))
    zone = _f(zone)
    for i in range(2, int(lift * size / scenes.TOP_VIEW) + 1, 2):
        zone = np.maximum(zone, _shift(m, int(round(i * SUN[0])), int(round(i * SUN[1]))))
    gate = np.clip(_blur(zone, 4.0 * k) * 2.0, 0, 1)
    faint = np.clip((a0 - 0.5 * HAZE) / (1.5 * HAZE), 0, 1)
    s = a0 * faint * faint * (3 - 2 * faint) * gate * (1 - m) * solid
    K = _blur(tint * s[..., None], 1.5) / np.maximum(_blur(s, 1.5), 1e-4)[..., None]
    # the shadow carries on under the rim of a piece
    su = np.clip(np.where(piece, _blur(s, 1.5) / np.maximum(_blur(1 - m, 1.5), 1e-3), s), 0, 1)
    ground = K * su[..., None] + A * (1 - su[..., None])

    # --- pieces: colour from their inside, alpha so that the rim blends as it does in the render
    w = c ** 6
    wsum = _blur(w, 1.2)
    T = _blur(B * w[..., None], 1.2) / np.maximum(wsum, 1e-4)[..., None]
    thin = np.clip((B - ground * (1 - c[..., None])) / np.maximum(c[..., None], 0.05), 0, 1)
    T = np.where((wsum < 0.02)[..., None], thin, T)
    d = T - ground
    a = (((B - ground) * d).sum(-1) + RIDGE * c) / ((d * d).sum(-1) + RIDGE)
    inside = c >= 0.99
    a = np.where(inside, 1.0, np.clip(a, 0, 1)) * m
    T = np.where(inside[..., None], B, T)

    alpha = a + su * (1 - a)
    rgb = (T * a[..., None] + K * (su * (1 - a))[..., None]) / np.maximum(alpha, 1e-4)[..., None]
    a8 = np.clip(alpha, 0, 1) * 255.0
    a8 = np.where(a8 < 235, np.round(a8 / 2) * 2, a8)  # as kit.clean_alpha: smaller file, no visible banding
    out = np.dstack([np.clip(rgb, 0, 1) * 255.0, a8])
    out = np.clip(out + 0.5, 0, 255).astype(np.uint8)
    out[out[..., 3] == 0, :3] = 0
    return Image.fromarray(out, "RGBA")


# ----------------------------------------------------------------------------
# jobs
# ----------------------------------------------------------------------------
def render(name, path, size=SIZE, samples=SAMPLES, max_bytes=None):
    """Render one file of the set (name as in ORDER) to `path` (.webp)."""
    kind, _, key = name.partition("-")
    if kind == "top":
        under = plate("base-tomato", size, samples)[0]
        root, L = topping(key)
        lift = _height(L["toppings"].children)
        over = _beauty(size, samples)
        im = matte(under, over, _cover(L, ("dough", "sauce", "cheese"), size), lift)
    elif kind == "base":
        im = _u8(plate(name, size, samples)[0])
    elif key == "dough":
        im = _u8(plate("dough", size, samples)[0])
    elif key.startswith("sauce-"):
        over, cover = plate(key, size, samples)
        im = matte(plate("dough", size, samples)[0], over, cover)
    else:  # the cheese, on the tomato sauce or (cheese-white) straight on the dough
        white = key.endswith("-white")
        over, cover = plate("base-white" if white else "base-tomato", size, samples)
        im = matte(plate("dough" if white else "sauce-tomato", size, samples)[0], over, cover, lift=0.05)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    return kit.save_webp(im, path, QUALITY, max_bytes)


def write_manifest(out):
    """parts/manifest.json: the keys that exist as files pizza/base-<key>.webp, layer-<key>.webp, top-<key>.webp."""
    root = os.path.join(out, "parts")
    if not os.path.isdir(os.path.join(root, "pizza")):
        return
    names = sorted(n[:-5] for n in os.listdir(os.path.join(root, "pizza")) if n.endswith(".webp"))
    size = SIZE
    if names:
        with Image.open(os.path.join(root, "pizza", names[0] + ".webp")) as im:
            size = im.size[0]

    def keys(prefix):
        return [n[len(prefix):] for n in names if n.startswith(prefix)]

    steps = ("dough", "cheese", "sauce")  # the build-up layers: the two every pizza has first, then the sauces
    layers = sorted(keys("layer-"), key=lambda k: (steps.index(k.split("-")[0]) if k.split("-")[0] in steps else 9, k))
    data = dict(size=size, pizza=dict(bases=keys("base-"), layers=layers, toppings=keys("top-")))
    try:
        import layers as dish_layers  # the other dishes in layers (layers.py), one entry per folder
        data["dishes"] = dish_layers.manifest(root)
    except ImportError:
        data["dishes"] = {}
    with open(os.path.join(root, "manifest.json"), "w") as fh:
        json.dump(data, fh, indent=1)
        fh.write("\n")
    print("parts manifest: %d bases, %d layers, %d toppings, %d dishes in layers" %
          (tuple(len(v) for v in data["pizza"].values()) + (len(data["dishes"]),)))
