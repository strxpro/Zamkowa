"""brick.py — seamless brick-wall tile with real depth, for the site backgrounds.

One tile = 4 bricks x 14 rows of running bond (1040 x 1050 mm, 1 px = 1 mm). The wall is real geometry:
a height field (bricks ~8 mm proud of the mortar, bevelled, chipped, slightly rotated and tilted) is built
with numpy and turned into a mesh, lit by one raking sun from the upper left plus a uniform world.
Everything is periodic over the tile, so the result repeats without a seam.

Writes into public/media/brick/:
    red.webp     beauty render of the red wall
    relief.webp  the same wall painted matte white (greyscale lighting map, multiply it over any colour)
    normal.webp  tangent-space normal map (R = x right, G = y up, B = z towards the viewer; n * 0.5 + 0.5)
    height.webp  greyscale height (lowest mortar = black, highest brick face = white)

    python brick.py                      # all four files
    python brick.py --samples 24 --scale 1 --out /some/scratch/dir   # quick preview
"""
import argparse
import math
import os
import sys
import tempfile
import time

import bpy
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import kit  # noqa: E402
from kit import fbm, hexc  # noqa: E402

DEFAULT_OUT = os.path.normpath(os.path.join(HERE, "..", "..", "public", "media", "brick"))

# all lengths in millimetres
BRICK_W, BRICK_H, JOINT = 250.0, 65.0, 10.0
PX, PY = BRICK_W + JOINT, BRICK_H + JOINT          # period of the bond: 260 x 75
COLS, ROWS = 4, 14
TILE_W, TILE_H = COLS * PX, ROWS * PY              # 1040 x 1050
PROUD = 8.0                                        # brick face above the mortar

SUN_ELEV = 32.0     # degrees above the wall plane (raking)
SUN_AZIM = 135.0    # direction the light comes from, counter-clockwise from +X: 135 = upper left
SUN_ANGLE = 5.0     # angular size: slightly soft shadow edges
# calibrated so that a flat, unoccluded face is lit with a factor of ~1.0 (output colour = albedo)
FILL = 0.30                                                     # uniform world radiance
SUN = 0.70 * math.pi / math.sin(math.radians(SUN_ELEV))         # sun irradiance, W/m2
WHITE = 0.90        # albedo of the relief pass: flat faces land at sRGB ~243

# face colours as they should read in the final image (the lighting factor on a flat face is ~1)
RED_LO, RED_HI, BURNT, LIGHT = "#A3261F", "#B52A22", "#7A1F1B", "#C8463A"
MORTAR, DUST = "#8A7B70", "#C4A99C"


def lin(h):
    return np.array(hexc(h)[:3], dtype=np.float32)


def pnoise(rs, ny, nx, step, lam_lo, lam_hi, aniso=(1.0, 1.0)):
    """Periodic band-limited noise with unit std: white noise filtered in the FFT domain to wavelengths
    lam_lo..lam_hi (mm). Periodic over the tile by construction."""
    spec = np.fft.rfft2(rs.standard_normal((ny, nx)).astype(np.float32))
    fy = np.fft.fftfreq(ny, d=step)[:, None]
    fx = np.fft.rfftfreq(nx, d=step)[None, :]
    f = np.maximum(np.sqrt((fx * aniso[0]) ** 2 + (fy * aniso[1]) ** 2), 1e-9)
    lo, hi = 1.0 / lam_hi, 1.0 / lam_lo
    band = np.exp(-0.5 * (np.log(f / math.sqrt(lo * hi)) / (0.5 * math.log(hi / lo))) ** 2)
    band[0, 0] = 0.0
    out = np.fft.irfft2(spec * band, s=(ny, nx))
    return (out / out.std()).astype(np.float32)


def maps(scale=2, seed=11):
    """Height (mm) and albedo (linear RGB) of one tile at `scale` px per mm; row 0 is the top of the image.
    Every per-brick value is looked up by (row, col) of the 14 x 4 bond and every noise is either periodic
    over the tile or a function of brick-local coordinates, so the maps wrap exactly."""
    rs = np.random.RandomState(seed)
    nx, ny = int(round(TILE_W * scale)), int(round(TILE_H * scale))
    step = 1.0 / scale
    x = (np.arange(nx, dtype=np.float32) + 0.5) * step
    y = TILE_H - (np.arange(ny, dtype=np.float32) + 0.5) * step
    X, Y = np.meshgrid(x, y)
    row = np.clip(np.floor(Y / PY).astype(np.int32), 0, ROWS - 1)
    xo = np.mod(X - np.where(row % 2 == 1, PX / 2, 0.0), TILE_W)       # odd rows shifted by half a brick
    col = np.clip(np.floor(xo / PX).astype(np.int32), 0, COLS - 1)
    lx = xo - (col + 0.5) * PX
    ly = Y - (row + 0.5) * PY

    def tab(lo, hi):
        return rs.uniform(lo, hi, (ROWS, COLS)).astype(np.float32)

    def g(table):
        return table[row, col]

    dz = tab(-2.5, 2.5)                                   # depth offset: some bricks visibly stand proud
    th = np.radians(tab(-0.4, 0.4))                       # rotation in the wall plane
    tilt_x = np.tan(np.radians(tab(-0.3, 0.3)))
    tilt_y = np.tan(np.radians(tab(-0.4, 0.4)))
    jx, jy = tab(-0.8, 0.8), tab(-0.6, 0.6)
    half_l = BRICK_W / 2 + tab(-1.0, 0.5)
    half_h = BRICK_H / 2 + tab(-0.7, 0.4)
    bevel = tab(2.0, 3.8)
    ox, oy = tab(0, 4000), tab(0, 4000)                   # where each brick samples the local noises

    # brick-local coordinates (mm), origin in the middle of the brick
    u0, v0 = lx - g(jx), ly - g(jy)
    ct, st = np.cos(g(th)), np.sin(g(th))
    u, v = ct * u0 + st * v0, -st * u0 + ct * v0
    P = np.stack([u + g(ox), v + g(oy)], -1).reshape(-1, 2)

    def local(noise_seed, wavelength, octaves=2):
        return fbm(P, noise_seed, 2 * np.pi / wavelength, octaves).reshape(ny, nx).astype(np.float32)

    # signed distance to the rounded outline (positive inside), then wavy and chipped edges
    rc = 2.5
    qx, qy = np.abs(u) - (g(half_l) - rc), np.abs(v) - (g(half_h) - rc)
    d = -(np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - rc)
    d = d - 0.5 - 0.9 * local(101, 34.0) - 4.0 * np.clip(local(102, 9.0) - 0.42, 0, None)

    # a few bricks with a broken corner
    size = np.zeros((ROWS, COLS), np.float32)
    size.flat[rs.choice(ROWS * COLS, 9, replace=False)] = rs.uniform(10, 22, 9)
    sx = rs.choice([-1.0, 1.0], (ROWS, COLS)).astype(np.float32)
    sy = rs.choice([-1.0, 1.0], (ROWS, COLS)).astype(np.float32)
    a = g(size)
    broken = a > 0
    aa = np.where(broken, a, 1.0)
    tc = (g(sx) * u - (g(half_l) - aa)) / aa + (g(sy) * v - (g(half_h) - 0.6 * aa)) / (0.6 * aa)
    tc = np.where(broken, tc + 0.18 * local(103, 6.0), 0.0)
    chip = np.clip(tc - 1.0, 0, 1)                         # 0 = intact .. 1 = at the corner
    d = np.where(broken, np.minimum(d, (1.75 - tc) * aa * 0.5), d)

    # top face: offset, tilt, slow undulation; rounded arris; near-vertical side
    top = PROUD + g(dz) + g(tilt_x) * u + g(tilt_y) * v + 0.15 * local(104, 80.0)
    top = top * (1 - 0.8 * chip ** 0.8)
    b = g(bevel)
    t = np.clip(d / b, 0, 1)
    rnd = np.sqrt(1 - (1 - t) ** 2)
    wall = np.clip(d / 0.9 + 0.5, 0, 1)                    # 0 = mortar, 1 = brick
    grain = pnoise(rs, ny, nx, step, 1.4, 4.5)
    streak = pnoise(rs, ny, nx, step, 1.5, 5.0, aniso=(14.0, 1.0))
    pit = np.clip(pnoise(rs, ny, nx, step, 3.0, 9.0) - 1.75, 0, 1.2)
    # the face itself stays calm: fine grain and a few small pits only
    face = top - 0.75 * b * (1 - rnd) + 0.018 * grain + 0.012 * streak - 0.8 * pit

    # mortar: sandy, slightly uneven, creeping up the brick sides
    mlow = pnoise(rs, ny, nx, step, 14.0, 50.0)
    sand = pnoise(rs, ny, nx, step, 1.2, 3.5)
    mortar = -0.3 + 0.45 * mlow + 0.16 * sand + 1.2 * np.exp(np.minimum(d, 0) / 1.6)
    height = mortar + wall * (face - mortar)

    # ---- albedo (linear RGB)
    red_lo, red_hi, burnt, light = lin(RED_LO), lin(RED_HI), lin(BURNT), lin(LIGHT)
    kind = rs.choice(3, (ROWS, COLS), p=[0.74, 0.15, 0.11])
    mixv = rs.uniform(0, 1, (ROWS, COLS, 1)).astype(np.float32)
    base = np.where(kind[..., None] == 0, red_lo + (red_hi - red_lo) * mixv,
                    np.where(kind[..., None] == 1, burnt + (red_lo - burnt) * mixv * 0.5,
                             red_hi + (light - red_hi) * (0.45 + 0.55 * mixv))).astype(np.float32)
    cb = base[row, col]
    # nearly uniform face per brick: a very soft large-scale drift, sand-like grain (about +-5%) and a
    # slightly darker worn rim towards the edges; no mottling
    pitw = np.clip(pit * 2, 0, 1)
    speck = pnoise(rs, ny, nx, step, 1.0, 2.6)
    rim = np.exp(-np.maximum(d, 0) / 7.0)
    cb = cb * (1 + 0.025 * local(105, 160.0, 1) + 0.05 * grain + 0.012 * streak - 0.25 * pitw
               - 0.10 * np.clip(speck - 1.8, 0, 1) + 0.07 * np.clip(-speck - 2.0, 0, 1) - 0.15 * rim)[..., None]
    cb += (light - cb) * (0.30 * chip)[..., None]                                        # raw clay in the breaks
    cb += (lin(DUST) - cb) * (0.10 * pitw)[..., None]                                    # a little dust in the pits
    cm = lin(MORTAR) * (1 + 0.05 * mlow + 0.07 * sand - 0.12 * np.clip(grain - 1.5, 0, 1))[..., None]
    albedo = np.clip(cm + wall[..., None] * (cb - cm), 0, 1).astype(np.float32)

    flat = (d > 12.0) & (pit == 0) & (chip == 0)           # undisturbed face pixels, for statistics
    return dict(height=height.astype(np.float32), albedo=albedo, flat=flat, kind=kind[row, col], scale=scale,
                nx=nx, ny=ny)


def pool(arr, k):
    """Average k x k blocks (exact 2:1 style downsampling that never mixes pixels across the tile border)."""
    if k == 1:
        return arr
    ny, nx = arr.shape[:2]
    return arr.reshape(ny // k, k, nx // k, k, *arr.shape[2:]).mean(axis=(1, 3))


def normal_map(height, step):
    """Tangent-space normals of the height field (periodic central differences): x right, y up, z out."""
    gx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) / (2 * step)
    gy = (np.roll(height, 1, axis=0) - np.roll(height, -1, axis=0)) / (2 * step)      # row 0 is the top
    n = np.stack([-gx, -gy, np.ones_like(gx)], -1)
    return n / np.linalg.norm(n, axis=-1, keepdims=True)


def wall_mesh(M, pad_mm):
    """The tile (plus a periodic margin of pad_mm on every side) as a grid mesh in metres; z = height."""
    scale = M["scale"]
    mp = int(round(pad_mm * scale))
    Z = np.pad(M["height"][::-1], mp, mode="wrap")                       # row 0 = bottom (y up)
    C = np.pad(M["albedo"][::-1], ((mp, mp), (mp, mp), (0, 0)), mode="wrap")
    nvy, nvx = Z.shape
    co = np.empty((nvy, nvx, 3), np.float32)
    co[..., 0] = ((np.arange(nvx) - mp + 0.5) / scale * 0.001)[None, :]
    co[..., 1] = ((np.arange(nvy) - mp + 0.5) / scale * 0.001)[:, None]
    co[..., 2] = Z * 0.001
    idx = np.arange(nvx * nvy, dtype=np.int32).reshape(nvy, nvx)
    quads = np.stack([idx[:-1, :-1], idx[:-1, 1:], idx[1:, 1:], idx[1:, :-1]], -1).reshape(-1, 4)
    me = bpy.data.meshes.new("Wall")
    me.vertices.add(nvx * nvy)
    me.vertices.foreach_set("co", co.reshape(-1))
    me.loops.add(quads.size)
    me.loops.foreach_set("vertex_index", quads.reshape(-1))
    me.polygons.add(len(quads))
    me.polygons.foreach_set("loop_start", np.arange(0, quads.size, 4, dtype=np.int32))
    try:
        me.polygons.foreach_set("loop_total", np.full(len(quads), 4, dtype=np.int32))
    except Exception:
        pass                                    # newer Blender derives it from loop_start
    me.update(calc_edges=True)
    me.shade_smooth()
    kit.set_colors(me, C.reshape(-1, 3))
    return kit.link(bpy.data.objects.new("Wall", me))


def scene(M, samples=40, margin=24.0):
    """Wall mesh, sun, uniform world and an orthographic camera that sees the tile plus `margin` mm around it
    (the margin is cropped after rendering, so neither the denoiser nor the pixel filter can leave a seam)."""
    kit.reset(samples=samples)
    sc = bpy.context.scene
    sc.render.film_transparent = False
    sc.view_settings.view_transform = "Standard"          # output colour = albedo x light, no tone curve
    try:
        sc.view_settings.look = "None"
    except Exception:
        pass
    sc.render.image_settings.color_mode = "RGB"
    sc.render.dither_intensity = 0.0
    bg = sc.world.node_tree.nodes.get("Background")
    bg.inputs[0].default_value = (1.0, 1.0, 1.0, 1.0)
    bg.inputs[1].default_value = FILL

    wall = wall_mesh(M, margin + 24.0)                    # extra 24 mm: bricks outside the frame cast shadows in
    red = kit.mat_vcol("BrickRed", rough=0.9, spec=0.0)            # pure diffuse: a sheen would turn the red pink
    white = kit.material("ReliefWhite", color=(WHITE, WHITE, WHITE, 1), rough=0.95, spec=0.0)
    wall.data.materials.append(red)

    centre = Vector((TILE_W / 2000.0, TILE_H / 2000.0, 0.0))
    el, az = math.radians(SUN_ELEV), math.radians(SUN_AZIM)
    L = bpy.data.lights.new("Sun", "SUN")
    L.energy = SUN
    L.angle = math.radians(SUN_ANGLE)
    sun = bpy.data.objects.new("Sun", L)
    sun.location = centre + Vector((math.cos(el) * math.cos(az), math.cos(el) * math.sin(az), math.sin(el))) * 5.0
    kit.look_at(sun, centre)
    kit.link(sun)

    scale = M["scale"]
    sc.render.resolution_x = int(round((TILE_W + 2 * margin) * scale))
    sc.render.resolution_y = int(round((TILE_H + 2 * margin) * scale))
    kit.camera_top(max(TILE_W, TILE_H) / 1000.0 + 2 * margin / 1000.0, (centre.x, centre.y), z=2.0)
    return dict(wall=wall, red=red, white=white, crop=int(round(margin * scale)))


def shot(S, M, tmp, name):
    """Render the current scene and return the tile as a PIL RGB image at 1 px per mm."""
    from PIL import Image
    png = os.path.join(tmp, name + ".png")
    bpy.context.scene.render.filepath = png
    bpy.ops.render.render(write_still=True)
    c = S["crop"]
    im = Image.open(png).convert("RGB").crop((c, c, c + M["nx"], c + M["ny"]))
    return im.reduce(M["scale"]) if M["scale"] > 1 else im


def save_webp(im, path, max_kb, quality=90, qmin=60, **kw):
    q = quality
    while True:
        im.save(path, "WEBP", quality=q, method=6, **kw)
        if os.path.getsize(path) <= max_kb * 1024 or q <= qmin:
            return q
        q -= 2


def to_u8(a):
    return np.clip(a * 255.0 + 0.5, 0, 255).astype(np.uint8)


def render(out=DEFAULT_OUT, samples=40, scale=2, seed=11):
    from PIL import Image
    os.makedirs(out, exist_ok=True)
    t0 = time.time()
    M = maps(scale, seed)
    S = scene(M, samples)
    info = {}
    with tempfile.TemporaryDirectory() as tmp:
        red = shot(S, M, tmp, "red")
        info["red_q"] = save_webp(red, os.path.join(out, "red.webp"), 230, quality=88)
        S["wall"].data.materials[0] = S["white"]
        relief = shot(S, M, tmp, "relief").convert("L")                   # one channel: no colour cast possible
        info["relief_q"] = save_webp(relief.convert("RGB"), os.path.join(out, "relief.webp"), 140, quality=88)

    k = M["scale"]
    n = pool(normal_map(M["height"], 1.0 / k), k)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    info["normal_q"] = save_webp(Image.fromarray(to_u8(n * 0.5 + 0.5), "RGB"), os.path.join(out, "normal.webp"), 350,
                                 quality=96, qmin=90, use_sharp_yuv=True)
    h = pool(M["height"], k)
    lo, hi = float(h.min()), float(h.max())
    g8 = to_u8((h - lo) / (hi - lo))
    save_webp(Image.fromarray(np.stack([g8] * 3, -1), "RGB"), os.path.join(out, "height.webp"), 120, quality=90)

    flat = pool(M["flat"].astype(np.float32), k) > 0.99
    kinds = M["kind"][::k, ::k]
    info.update(height_mm=(round(lo, 2), round(hi, 2)),
                red_mean=tuple(int(round(c)) for c in np.asarray(red, dtype=np.float32).reshape(-1, 3).mean(0)),
                red_face={name: "#%02X%02X%02X" % tuple(
                    int(round(c)) for c in np.asarray(red, dtype=np.float32)[flat & (kinds == i)].mean(0))
                    for i, name in enumerate(("regular", "burnt", "light"))},
                relief_face=tuple(int(c) for c in np.percentile(np.asarray(relief)[flat], [5, 50, 95])),
                normal_face=tuple(int(round(c)) for c in to_u8(n * 0.5 + 0.5)[flat].mean(0)),
                seconds=round(time.time() - t0, 1))
    for f in ("red", "relief", "normal", "height"):
        p = os.path.join(out, f + ".webp")
        print("DONE brick/%-8s %4d KB" % (f, os.path.getsize(p) // 1024), flush=True)
    print("INFO", info, flush=True)
    return info


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--out", default=DEFAULT_OUT)
    ap.add_argument("--samples", type=int, default=40)
    ap.add_argument("--scale", type=int, default=2, help="render pixels per mm (the files are always 1 px per mm)")
    ap.add_argument("--seed", type=int, default=11)
    args = ap.parse_args()
    render(args.out, args.samples, args.scale, args.seed)
