"""layers.py — the burgers and the stills taken apart into the layers the website pulls apart in the dish sheet.

For a dish `<key>` (the path of its whole render, e.g. burger/wolowy or salad) this writes into parts/<key>/:

    shadow.webp         only the shadow of the whole dish on the table
    <part>.webp         one part alone and complete (bottom bun, patty, cheese … / plate, pasta, sauce …), no shadow
    <part>-front.webp   of a part that holds the others (a bowl, a glass, a paper cone): the bit of it that stands
                        in front of them, drawn last, so they leave it from the inside
    layers.json         the order, the names and the place of the parts (collected into parts/manifest.json)

The scene is built, lit and framed exactly as for the whole render (burger.scene, stills.scene), so every file
is pixel-registered to it; the builders only tell which objects belong to which part (kit.mark). A part is
lit the way it is once the dish has come apart: the other parts are not seen but still stand around it, each
LIFT higher per level than the one below, and throw their soft shadows from there. Laid on top of each other
in the listed order the parts give the dish again, only with those softer shadows instead of the ones the
parts cast when they touch. That is why the sheet shows the whole render (<key>.webp) at rest and changes to
the parts at the moment they leave.

With LAYERS_WHOLE=1 in the environment the dish is also saved as one picture, whole.webp, as the scripts
build it today: a check picture to compare with the committed whole render (the website does not use it).
"""
import json
import os
import tempfile

import bpy
import numpy as np
from mathutils import Matrix
from PIL import Image, ImageFilter

import burger
import kit
import stills

SIZE = 900
QUALITY = 86
LIFT = 1.0  # scene units between two levels while a part is lit: more than the website shows (close neighbours make a part murky)


def P(file, name, marks, level=None, front=False, cut=False):
    """One part: its file, its name on the website (d.menu.apart.parts; None = no name), the kit.mark keys it is
    made of. level: how high it flies when the dish comes apart (0 stays on the table; by default one step
    more than the part before it). front: it holds the parts drawn after it, so what it shows in front of
    them goes to <file>-front. cut: it keeps only what the parts below leave to be seen (ice in a drink)."""
    return dict(file=file, name=name, marks=marks, level=level, front=front, cut=cut)


BUN = P("bun-bottom", "bunBottom", ["bun_bottom"])
TOP = P("bun-top", "bunTop", ["bun_top"])
LETTUCE = P("lettuce", "lettuce", ["lettuce", "lettuce_small"])
GREENS = P("lettuce", "lettuceRocket", ["lettuce", "rocket"])
PATTY = P("patty", "beef", ["patty"])
VEG = P("vegetables", "cucumberTomato", ["cucumber", "tomato"])
ONIONS = P("onion", "onions", ["onion", "fried_onion"])

# key -> view ('side': seen from the side, 'plate': seen from above), scene, parts in the order they are drawn.
# The burgers hold exactly what their descriptions in the menu name (burger.RECIPES); two things that lie
# together share a part, so that a burger has at most nine
DISHES = {
    "burger/wolowy": dict(view="side", scene=lambda: burger.scene("wolowy"), parts=[
        BUN, GREENS, PATTY, P("sauce", "sauce", ["sauce_house"]), P("pickle", "pickle", ["pickle"]),
        P("tomato", "tomato", ["tomato"]), ONIONS, TOP]),
    "burger/chicken": dict(view="side", scene=lambda: burger.scene("chicken"), parts=[
        BUN, LETTUCE, P("chicken", "chicken", ["chicken"]), P("sauce", "sauce", ["sauce_white"]), VEG, ONIONS, TOP]),
    "burger/spicy": dict(view="side", scene=lambda: burger.scene("spicy"), parts=[
        BUN, LETTUCE, PATTY, P("bacon", "baconRashers", ["bacon"]), P("sauce", "sauceBbq", ["sauce_bbq"]), VEG,
        P("jalapeno", "jalapeno", ["jalapeno"]), ONIONS, TOP]),
    "burger/vege": dict(view="side", scene=lambda: burger.scene("vege"), parts=[
        BUN, GREENS, P("camembert", "camembert", ["camembert"]),
        P("cranberry", "sauceCranberry", ["sauce_cranberry_yogurt", "berries"]), P("tomato", "tomato", ["tomato"]),
        P("onion", "friedOnion", ["fried_onion"]), TOP]),
    "burger/zbojnicki": dict(view="side", scene=lambda: burger.scene("zbojnicki"), parts=[
        BUN, LETTUCE, P("pickle", "pickle", ["pickle_low"]), PATTY, P("oscypek", "oscypek", ["oscypek"]),
        P("bacon", "baconOnion", ["bacon", "fried_onion"]), P("sauce", "sauceGarlic", ["sauce_garlic"]),
        P("cranberry", "cranberry", ["sauce_cranberry", "berries"]), TOP]),
    "pasta-krewetki": dict(view="plate", scene=lambda: stills.scene("pasta-krewetki"), parts=[
        P("plate", "plate", ["bowl"], front=True), P("sauce", "sauce", ["sauce"]), P("pasta", "pasta", ["pasta"]),
        P("shrimp", "shrimp", ["shrimp"]), P("herbs", "herbsChilli", ["herbs"])]),
    # the pictures below stand for several dishes of the menu each, so their parts carry names that hold for all
    # of them (the melted cheese of the penne is "sauce", the parmesan and basil of the spaghetti "toppings")
    "pasta-penne": dict(view="plate", scene=lambda: stills.scene("pasta-penne"), parts=[
        P("dish", "dish", ["dish", "sauce"], front=True), P("pasta", "pasta", ["pasta"]),
        P("sauce", "sauce", ["cheese"]), P("toppings", "toppings", ["toppings"])]),
    "pasta-spaghetti": dict(view="plate", scene=lambda: stills.scene("pasta-spaghetti"), parts=[
        P("plate", "plate", ["bowl"], front=True), P("pasta", "pasta", ["pasta"]), P("sauce", "sauce", ["sauce"]),
        P("toppings", "toppings", ["cheese"])]),
    "salad": dict(view="plate", scene=lambda: stills.scene("salad"), parts=[
        P("bowl", "bowl", ["bowl"], front=True), P("leaves", "lettuce", ["leaves"]),
        P("vegetables", "vegetables", ["cucumber", "tomato", "onion", "olives"]), P("cheese", "cheese", ["feta"])]),
    "pita": dict(view="plate", scene=lambda: stills.scene("pita"), parts=[
        P("paper", "paper", ["paper"]), P("bread", "pita", ["bread"], front=True), P("filling", "filling", ["filling"])]),
    "fries": dict(view="side", scene=lambda: stills.scene("fries"), parts=[
        P("cone", "cone", ["cone"], front=True), P("fries", "fries", ["fries"])]),
    # things that lie side by side: what stands furthest back is drawn first and flies highest
    "kids": dict(view="plate", scene=lambda: stills.scene("kids"), parts=[
        P("plate", "plate", ["plate"], level=0), P("fries", "fries", ["cone", "fries"], level=3),
        P("nuggets", "nuggets", ["nuggets"], level=2), P("dip", "dip", ["dip"], level=1)]),
    # a drink leaves its glass from the inside: the glass is drawn first and once more, in front, last
    "lemonade": dict(view="side", scene=lambda: stills.scene("lemonade"), parts=[
        P("glass", "glass", ["glass"], level=0, front=True), P("straw", "straw", ["straw"], level=5),
        P("drink", "drink", ["liquid"], level=1), P("ice", "ice", ["ice"], level=2, cut=True),
        P("mint", "mint", ["mint"], level=4), P("lemon", "lemon", ["lemon"], level=3)]),
    # stands for the cola and for the other bottled soft drinks of the menu, so the drink is just "drink"
    "cola": dict(view="side", scene=lambda: stills.scene("cola"), parts=[
        P("glass", "glass", ["glass"], level=0, front=True), P("straw", "straw", ["straw"], level=4),
        P("drink", "drink", ["liquid"], level=1), P("ice", "ice", ["ice"], level=2, cut=True),
        P("lemon", "lemon", ["lemon"], level=3)]),
    "beer": dict(view="side", scene=lambda: stills.scene("beer"), parts=[
        P("glass", "glass", ["glass"], front=True), P("beer", "beer", ["beer"]), P("foam", "head", ["foam"])]),
    "wine": dict(view="side", scene=lambda: stills.scene("wine"), parts=[
        P("glass", "wineGlass", ["glass"], front=True), P("wine", "wine", ["wine"])]),
    "coffee": dict(view="plate", scene=lambda: stills.scene("coffee"), parts=[
        P("saucer", "saucer", ["saucer"]), P("cup", "cup", ["cup"], front=True), P("drink", "drink", ["drink"])]),
}
ORDER = list(DISHES)


def samples(dish):
    return stills.SAMPLES.get(dish, 24)


# ----------------------------------------------------------------------------
# what the camera sees of an object, and where it stands
# ----------------------------------------------------------------------------
def _set(objs, mode, was, dz=0.0):
    """mode: 'on' (as built), 'off' (not there), 'cut' (a hole in the picture that still shades and shadows),
    'ghost' (unseen, still shades and shadows). dz: moved up by this much (scene units)."""
    for o in objs:
        hide, cam, hold, world = was[o.name]
        o.hide_render = hide or mode == "off"
        o.visible_camera = cam and mode in ("on", "cut")
        o.is_holdout = hold or mode == "cut"
        o.matrix_world = Matrix.Translation((0, 0, dz)) @ world


def _shot(tag, size, spp, quick=False):
    """Render the scene as it stands to a PNG and read it back (RGBA, not graded).
    quick: only the outline matters (no bounces, no denoising)."""
    sc = bpy.context.scene
    c = sc.cycles
    keep = (c.samples, c.use_adaptive_sampling, c.use_denoising, c.max_bounces)
    sc.render.resolution_x = sc.render.resolution_y = size
    c.samples = spp
    if quick:
        c.samples, c.use_adaptive_sampling, c.use_denoising, c.max_bounces = 24, False, False, 0
    sc.render.filepath = os.path.join(tempfile.gettempdir(), "zamkowa-layers-%d-%s.png" % (os.getpid(), tag))
    bpy.ops.render.render(write_still=True)
    c.samples, c.use_adaptive_sampling, c.use_denoising, c.max_bounces = keep
    with Image.open(sc.render.filepath) as im:
        im = im.convert("RGBA")
        im.load()
    os.remove(sc.render.filepath)
    return im


def _alpha(im):
    """The alpha of a raw render as kit.clean_alpha sees it (0..1)."""
    a = im.getchannel("A")
    if kit.ALPHA_DENOISE:
        a = a.filter(ImageFilter.MedianFilter(kit.ALPHA_DENOISE))
    return np.asarray(a, dtype=np.float32) / 255.0


def _part(im, keep=None):
    """Finish a part: the grade of every other render, a tidy alpha (no shadow to look after).
    keep: 0..1 array, where the picture stays (the rest is cleared)."""
    a = np.asarray(kit.grade(im)).copy()
    al = _alpha(im) * 255.0
    if keep is not None:
        al = al * keep
    al = np.where(al < 3, 0, np.where(al < 235, np.round(al / 2) * 2, al))
    a[..., 3] = np.clip(al + 0.5, 0, 255).astype(np.uint8)
    a[a[..., 3] == 0, :3] = 0
    return Image.fromarray(a, "RGBA")


def _soft(im, reach=0.08):
    """A shadow that ends softly before the edge of the picture (in the whole render it runs out of the frame,
    which shows as a straight cut once the dish stands smaller on a light card)."""
    a = np.asarray(im).copy()
    n = a.shape[0]
    ramp = np.clip(np.minimum(np.arange(n), n - 1 - np.arange(n)) / (reach * n), 0, 1)
    ramp = ramp * ramp * (3 - 2 * ramp)
    a[..., 3] = np.round(a[..., 3] * np.minimum.outer(ramp, ramp)).astype(np.uint8)
    a[a[..., 3] == 0, :3] = 0
    return Image.fromarray(a, "RGBA")


def _box(im, thr=128):
    """Where the picture has something: [left, top, right, bottom] as fractions of the side."""
    a = np.asarray(im.getchannel("A")) >= thr
    ys, xs = np.nonzero(a)
    if not len(xs):
        return [0.0, 0.0, 1.0, 1.0]
    h, w = a.shape
    return [round(float(v), 4) for v in (xs.min() / w, ys.min() / h, (xs.max() + 1) / w, (ys.max() + 1) / h)]


# ----------------------------------------------------------------------------
# jobs
# ----------------------------------------------------------------------------
def render(dish, folder, size=SIZE, spp=None):
    """Render every file of one dish into `folder`; returns the path of shadow.webp."""
    spec = DISHES[dish]
    spp = spp or samples(dish)
    spec["scene"]()
    bpy.context.view_layer.update()
    parts = []
    level = -1
    for p in spec["parts"]:
        objs = [o for m in p["marks"] for o in kit.PARTS.get(m, [])]
        if not objs:
            raise RuntimeError("%s: nothing was marked as %s" % (dish, p["marks"]))
        level = level + 1 if p["level"] is None else p["level"]
        parts.append(dict(p, objs=objs, level=level))
    everything = [o for v in kit.PARTS.values() for o in v]
    left = set(o.name for o in everything) - set(o.name for p in parts for o in p["objs"])
    if left:
        raise RuntimeError("%s: in no part: %s" % (dish, sorted(left)))
    catcher = bpy.data.objects["Catcher"]
    was = {o.name: (o.hide_render, o.visible_camera, o.is_holdout, o.matrix_world.copy()) for o in everything + [catcher]}
    os.makedirs(folder, exist_ok=True)

    def save(im, name, kb):
        path = os.path.join(folder, name + ".webp")
        kit.save_webp(im, path, QUALITY, kb * 1024)
        return path

    # the dish as it is, then its shadow alone, faded exactly like the shadow of the whole picture
    raw = _shot("whole", size, spp)
    whole = kit.clean_alpha(kit.grade(raw))
    if os.environ.get("LAYERS_WHOLE"):
        save(whole, "whole", 150)
    _set(everything, "ghost", was)
    shadow = save(_soft(kit.clean_alpha(kit.grade(_shot("shadow", size, spp)), near=_alpha(raw))), "shadow", 40)

    # the parts, each lit as it floats in the dish that is apart: its neighbours unseen but around it,
    # the table as far below as the part has risen (it still bounces its light, the camera does not see it)
    out = []
    fronts = []
    for i, p in enumerate(parts):
        for j, q in enumerate(parts):
            if j == i:
                _set(q["objs"], "on", was)
            elif p["cut"] and j < i and not q["front"]:
                _set(q["objs"], "cut", was)
            else:
                _set(q["objs"], "ghost", was, (q["level"] - p["level"]) * LIFT)
        _set([catcher], "ghost", was, -p["level"] * LIFT)
        im = _part(_shot(p["file"], size, spp))
        save(im, p["file"], 90)
        out.append(dict(file=p["file"], name=p["name"], level=p["level"], box=_box(im)))
        if p["front"] and i + 1 < len(parts):
            # where it stands in front of what it holds: the others cut their outline out of it, in place;
            # kept only inside their outline (a rim of it around them would show on them once they have risen)
            for j, q in enumerate(parts):
                _set(q["objs"], "on" if j == i else "off" if j < i else "cut", was)
            _set([catcher], "ghost", was)
            x = _shot(p["file"] + "-front", size, spp)
            for j, q in enumerate(parts):
                _set(q["objs"], "on" if j > i else "off", was)
            held = _shot("held", size, spp, quick=True).getchannel("A").point(lambda v: 255 if v > 200 else 0)
            held = held.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.8))
            # only the outline comes from this shot: the colours are those of the part's own picture, so the
            # piece lies on it without a seam
            fa = np.asarray(im).copy()
            fa[..., 3] = np.minimum(fa[..., 3], np.asarray(_part(x, np.asarray(held, dtype=np.float32) / 255.0))[..., 3])
            fa[fa[..., 3] == 0, :3] = 0
            fim = Image.fromarray(fa, "RGBA")
            save(fim, p["file"] + "-front", 60)
            fronts.append(dict(file=p["file"] + "-front", name=None, level=p["level"], box=_box(fim)))
    _set(everything + [catcher], "on", was)

    with open(os.path.join(folder, "layers.json"), "w") as fh:
        json.dump(dict(view=spec["view"], size=size, box=_box(whole, 230), layers=out + fronts), fh)
        fh.write("\n")
    return shadow


def manifest(root):
    """What parts/manifest.json says about the dishes: every folder under `root` that holds a layers.json."""
    dishes = {}
    for folder, _dirs, names in sorted(os.walk(root)):
        if "layers.json" not in names:
            continue
        with open(os.path.join(folder, "layers.json")) as fh:
            data = json.load(fh)
        if all(os.path.exists(os.path.join(folder, n + ".webp")) for n in ["shadow"] + [l["file"] for l in data["layers"]]):
            dishes[os.path.relpath(folder, root).replace(os.sep, "/")] = data
    return dishes
