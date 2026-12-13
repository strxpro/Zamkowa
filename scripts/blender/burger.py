"""burger.py — tall burgers with readable layers (3/4 front view)."""
import math

import bpy
import numpy as np
from mathutils import Vector

import kit
import pizza
from kit import fbm, smoothstep, srgb
from pizza import C, colored, mixc, ribbon, slab, tm, wobble

ORDER = ["wolowy", "chicken", "spicy", "vege", "zbojnicki"]


def _mat(name, fn):
    return pizza.cached(name, fn)


def mat_bun():
    return _mat("B_bun", lambda: kit.mat_vcol("B_bun", rough=0.44, coat=0.16, coat_rough=0.3, sheen=0.25, grain=0.07,
                                              grain_scale=16.0))


def mat_patty():
    return _mat("B_patty", lambda: kit.mat_vcol("B_patty", rough=0.62, grain=0.30, grain_scale=34.0, bump=0.9,
                                                bump_scale=30.0, coat=0.10, coat_rough=0.3))


def mat_crispy():
    return _mat("B_crispy", lambda: kit.mat_vcol("B_crispy", rough=0.58, grain=0.24, grain_scale=26.0, bump=1.0,
                                                 bump_scale=22.0, sheen=0.3))


def mat_grilled():
    return _mat("B_grilled", lambda: kit.mat_vcol("B_grilled", rough=0.50, grain=0.12, grain_scale=30.0, bump=0.35,
                                                  bump_scale=26.0, coat=0.12, coat_rough=0.3))


def mat_sauce():
    return _mat("B_sauce", lambda: kit.mat_vcol("B_sauce", rough=0.22, coat=0.8, coat_rough=0.08))


def mat_sauce_white():
    def mk():
        m = kit.mat_vcol("B_sauce_white", rough=0.25, coat=0.6, coat_rough=0.1)
        N = kit.Nodes(m)
        a = next(n for n in N.nt.nodes if n.bl_idname == "ShaderNodeAttribute")
        N.link(a.outputs["Color"], N.bsdf.inputs["Emission Color"])
        N.bsdf.inputs["Emission Strength"].default_value = 0.18
        return m
    return _mat("B_sauce_white", mk)


# ----------------------------------------------------------------------------
# layers — every function: (z, parent, rs, ...) -> new stack height z
# ----------------------------------------------------------------------------
def bun_bottom(z, parent, rs):
    prof = np.array([(0.001, 0.0), (0.55, 0.0), (0.86, 0.008), (0.97, 0.06), (1.01, 0.16), (1.0, 0.28), (0.965, 0.345),
                     (0.90, 0.362), (0.55, 0.365), (0.001, 0.365)])
    v, f = kit.lathe(prof, 56)
    v[:, :2] *= (1 + 0.012 * fbm(v, 11, 2.0, 2))[:, None]
    i = np.tile(np.arange(len(prof)), 56)
    crust = mixc(C(0.78, 0.46, 0.17), C(0.93, 0.66, 0.30), smoothstep(0.0, 0.32, v[:, 2]))
    cut = np.tile(C(0.99, 0.90, 0.68), (len(v), 1))
    wcut = (i >= 7).astype(float)
    col = crust * (1 - wcut[:, None]) + cut * wcut[:, None]
    o = colored("bun_bottom", v, f, mat_bun(), col, sub=2, parent=parent)
    o.location.z = z
    return z + 0.365


def bun_top(z, parent, rs, seeds=85):
    prof = np.array([(0.001, 0.0), (0.55, 0.0), (0.90, 0.004), (0.985, 0.03), (1.03, 0.10), (1.03, 0.20), (0.985, 0.32),
                     (0.88, 0.44), (0.70, 0.54), (0.46, 0.605), (0.22, 0.635), (0.001, 0.645)])
    v, f = kit.lathe(prof, 56)
    n = fbm(v, 12, 1.6, 2)
    v[:, :2] *= (1 + 0.015 * n)[:, None]
    v[:, 2] *= 1 + 0.02 * n
    i = np.tile(np.arange(len(prof)), 56)
    dome = mixc(C(0.96, 0.76, 0.42), C(0.82, 0.50, 0.18), smoothstep(0.03, 0.30, v[:, 2]))
    dome = dome * (1 - smoothstep(0.40, 0.65, v[:, 2])[:, None] * 0.30)
    cut = np.tile(C(0.99, 0.90, 0.68), (len(v), 1))
    wcut = (i <= 2).astype(float)
    col = dome * (1 - wcut[:, None]) + cut * wcut[:, None]
    o = colored("bun_top", v, f, mat_bun(), col, sub=2, parent=parent)
    o.location.z = z
    # sesame seeds
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    sv, sf = kit.blob(1.0, (0.052, 0.030, 0.016), noise=0.0, nu=10, nv=6)
    sv[:, 1] *= 1 - 0.35 * (sv[:, 0] / 0.052)  # teardrop shape
    seed = colored("sesame", sv, sf, tm("soft"), C(1.0, 0.93, 0.74), sub=1)
    bpy.context.view_layer.update()
    seed = kit.bake(seed)
    for c in list(seed.users_collection):
        c.objects.unlink(seed)
    placed = []
    tries = 0
    while len(placed) < seeds and tries < 4000:
        tries += 1
        a = rs.uniform(0, 2 * np.pi)
        r = 0.90 * math.sqrt(rs.uniform(0, 1))
        x, y = r * math.cos(a), r * math.sin(a)
        if any((x - px) ** 2 + (y - py) ** 2 < 0.105 ** 2 for px, py in placed):
            continue
        hit, loc, nrm, idx, ob, mat = bpy.context.scene.ray_cast(dg, Vector((x, y, z + 3.0)), Vector((0, 0, -1)))
        if not hit or ob.name != o.name:
            continue
        placed.append((x, y))
        s = kit.instance(seed, loc + nrm * 0.006, (0, 0, 0), rs.uniform(0.85, 1.15), parent, "sesame")
        q = nrm.to_track_quat("Z", "Y")
        s.rotation_euler = (q @ kit.Euler((0, 0, rs.uniform(0, 6.28))).to_quaternion()).to_euler()
    return z + 0.645


def lettuce(z, parent, rs, R=1.13, seed=3):
    n = 72
    ol = wobble(n, R, amp=0.05, freq=2.0, seed=seed)
    v, f, t = kit.patch(ol, rings=7, center=(0, 0), power=0.9)
    ang = np.arctan2(v[:, 1], v[:, 0])
    ph = fbm(np.stack([np.cos(ang), np.sin(ang)], 1), seed + 1, 2.0, 2) * 2.5
    e = smoothstep(0.62, 1.0, t)
    ruff = 0.075 * e ** 1.3 * (np.sin(11 * ang + ph) + 0.55) + 0.03 * e ** 2 * np.sin(23 * ang + 2 * ph)
    droop = -0.035 * smoothstep(0.86, 1.0, t) ** 1.5
    v[:, 2] = 0.02 + ruff + droop + 0.01 * fbm(v, seed + 2, 5.0, 2)
    col = mixc(C(0.70, 0.86, 0.36), C(0.36, 0.68, 0.15), smoothstep(0.45, 0.95, t))
    col = col * (1 + 0.18 * np.sin(11 * ang + ph) * e)[:, None]
    o = kit.new_mesh_obj("lettuce", v, f, mats=tm("leaf"), colors=col, parent=parent)
    kit.solidify(o, 0.016, offset=1.0)
    kit.subsurf(o, 2)
    o.location.z = z
    return z + 0.10


def patty(z, parent, rs, seed=5):
    prof = np.array([(0.001, 0.0), (0.6, 0.0), (0.88, 0.012), (0.97, 0.07), (1.0, 0.17), (0.985, 0.27), (0.92, 0.335),
                     (0.6, 0.355), (0.001, 0.36)])
    v, f = kit.lathe(prof, 64)
    nz = fbm(v, seed, 7.0, 3)
    rad = np.hypot(v[:, 0], v[:, 1])
    v[:, :2] *= (1 + 0.035 * nz * smoothstep(0.5, 0.9, rad))[:, None]
    v[:, 2] += 0.02 * fbm(v, seed + 1, 9.0, 2) * (v[:, 2] > 0.05)
    col = mixc(C(0.46, 0.23, 0.12), C(0.27, 0.12, 0.06), np.clip(0.5 + 0.9 * fbm(v, seed + 2, 12.0, 2), 0, 1))
    grill = smoothstep(0.6, 0.95, np.sin(v[:, 0] * 16)) * (v[:, 2] > 0.32)
    col = col * (1 - 0.55 * grill[:, None])
    o = colored("patty", v, f, mat_patty(), col, sub=2, parent=parent)
    o.location.z = z
    return z + 0.36


def chicken_fillet(z, parent, rs, seed=7):
    ol = wobble(96, rx=1.10, ry=1.0, amp=0.10, freq=2.4, seed=seed)

    def zf(v, t):
        return 0.15 * (1 - t ** 2.6) ** 0.6 + 0.035 * fbm(v, seed + 1, 6.5, 3)

    def cf(v, t):
        # a grilled fillet, not a breaded one: pale meat, browned at the rim, dark bars from the grill
        w = np.clip(0.5 + 1.0 * fbm(v, seed + 2, 8.0, 3), 0, 1)
        c = mixc(C(0.99, 0.80, 0.50), C(0.86, 0.56, 0.26), w)
        c = c * (1 - 0.14 * smoothstep(0.7, 1.0, t))[:, None]
        bars = smoothstep(0.25, 0.75, np.sin((v[:, 0] * 0.9 + v[:, 1] * 0.45) * 13))
        return c * (1 - 0.72 * bars[:, None]) + C(0.30, 0.13, 0.05)[None] * 0.72 * bars[:, None]

    o = slab("chicken_fillet", ol, 0.20, mat_grilled(), rings=9, zfun=zf, colfun=cf, power=0.85)
    o.parent = parent
    o.location.z = z
    return z + 0.33


def camembert_round(z, parent, rs, seed=9):
    prof = np.array([(0.001, 0.0), (0.55, 0.0), (0.82, 0.01), (0.93, 0.06), (0.96, 0.15), (0.93, 0.25), (0.82, 0.30),
                     (0.55, 0.315), (0.001, 0.32)])
    v, f = kit.lathe(prof, 56)
    v += 0.012 * fbm(v, seed, 9.0, 2)[:, None] * np.array([1, 1, 0.6])
    w = np.clip(0.5 + 1.0 * fbm(v, seed + 2, 9.0, 3), 0, 1)
    col = mixc(C(0.98, 0.76, 0.34), C(0.82, 0.50, 0.14), w)
    o = colored("camembert_breaded", v, f, mat_crispy(), col, sub=2, parent=parent)
    o.location.z = z
    # front part sliced off: the cut shows the creamy white cheese inside the golden breading
    ycut = -0.50
    cv, cf_ = kit.box(3.0, 2.0, 1.0)
    cutter = kit.new_mesh_obj("cutter", cv, cf_, mats=mat_crispy(), colors=np.tile(C(0.98, 0.76, 0.34), (8, 1)), smooth=False)
    cutter.location = (0, ycut - 1.0, z + 0.16)
    bpy.context.view_layer.update()
    bm = o.modifiers.new("Bool", "BOOLEAN")
    bm.operation = "DIFFERENCE"
    bm.object = cutter
    bm.solver = "EXACT"
    bpy.context.view_layer.update()
    kit.bake(o)
    kit.remove(cutter)
    hw = math.sqrt(0.95 ** 2 - ycut ** 2) - 0.045
    a = np.linspace(0, 2 * np.pi, 40, endpoint=False)
    e = 4.0
    ol = np.stack([hw * np.sign(np.cos(a)) * np.abs(np.cos(a)) ** (2 / e),
                   0.118 * np.sign(np.sin(a)) * np.abs(np.sin(a)) ** (2 / e)], 1)
    pv, pf, pt = kit.patch(ol, rings=5, center=(0, 0), power=0.8)
    bulge = 0.045 * (1 - pt ** 2.5) + 0.012 * fbm(pv, seed + 30, 5.0, 2)
    verts = np.stack([pv[:, 0], ycut - bulge, z + 0.16 + pv[:, 1]], 1)
    col = mixc(C(1.0, 0.985, 0.92), C(1.0, 0.93, 0.74), smoothstep(0.75, 1.0, pt))
    face = kit.new_mesh_obj("camembert_face", verts, [fc[::-1] for fc in pf], mats=tm("white"), colors=col, parent=parent)
    kit.subsurf(face, 2)
    # a little melted cheese running out
    for j, (dx, dz, r, sx) in enumerate([(0.18, -0.10, 0.10, 1.5), (0.26, -0.19, 0.075, 1.2), (-0.35, -0.09, 0.07, 1.6)]):
        bv, bf = kit.blob(r, (sx, 0.8, 0.75), noise=0.15, freq=1.6, seed=seed + 20 + j, nu=14, nv=8)
        bv += np.array([dx, ycut - 0.035, z + 0.13 + dz])
        colored("ooze", bv, bf, tm("white"), C(1.0, 0.975, 0.88), sub=1, parent=parent)
    return z + 0.32


def cheese_slice(z, parent, rs, rot=45.0, colr=None, side=2.02):
    n = 15
    g = np.linspace(-side / 2, side / 2, n)
    X, Y = np.meshgrid(g, g, indexing="ij")
    a = math.radians(rot)
    Xr, Yr = X * math.cos(a) - Y * math.sin(a), X * math.sin(a) + Y * math.cos(a)
    d = np.hypot(Xr, Yr)
    over = np.maximum(0, d - 0.95)
    k = np.where(d > 0.95, (0.95 + 0.10 * (1 - np.exp(-over / 0.10)) + over * 0.12) / np.maximum(d, 1e-6), 1.0)
    Z = 0.012 - 0.78 * over ** 1.05 + 0.02 * np.sin(Xr * 7 + 1) * np.cos(Yr * 6) * smoothstep(0.0, 0.2, over)
    v = np.stack([Xr * k, Yr * k, Z], -1).reshape(-1, 3)
    f = kit.grid_faces(n, n)
    c = C(1.0, 0.70, 0.12) if colr is None else colr
    col = mixc(c, c * np.array([1.0, 0.86, 0.7]), smoothstep(0.9, 1.4, d.reshape(-1)))
    o = kit.new_mesh_obj("cheese_slice", v, f, mats=tm("soft"), colors=col, parent=parent)
    kit.solidify(o, 0.040, offset=1.0)
    kit.subsurf(o, 2)
    o.location.z = z
    return z + 0.05


def _tpl(name):
    vs = pizza.TOPPINGS[name]["fn"](np.random.RandomState(pizza.slug_seed(name) % 9973))
    bpy.context.view_layer.update()
    vs = [kit.bake(o) for o in vs]
    for o in vs:
        for c in list(o.users_collection):
            c.objects.unlink(o)
    return vs


def _own(objs):
    """Templates made here (not a pizza topping): baked and taken out of the scene, to be instanced."""
    bpy.context.view_layer.update()
    objs = [kit.bake(o) for o in objs]
    for o in objs:
        for c in list(o.users_collection):
            c.objects.unlink(o)
    return objs


def t_cucumber(rs):
    """Slices of fresh cucumber: pale watery flesh, a thin dark skin, a ring of soft seeds."""
    out = []
    for k in range(3):
        n = 32
        ol = wobble(n, 0.092 * rs.uniform(0.94, 1.06), amp=0.012, seed=730 + k)

        def cf(v, t, n=n):
            c = mixc(C(0.93, 0.98, 0.80), C(0.80, 0.93, 0.62), smoothstep(0.30, 0.80, t))
            ang = np.arctan2(v[:, 1], v[:, 0])
            seeds = smoothstep(0.55, 0.9, np.cos(ang * 9)) * np.exp(-((t - 0.42) / 0.13) ** 2)
            c = c * (1 - 0.5 * seeds[:, None]) + C(0.97, 0.99, 0.88)[None] * 0.5 * seeds[:, None]
            skin = smoothstep(0.88, 0.97, t)
            return c * (1 - skin[:, None]) + C(0.13, 0.40, 0.14)[None] * skin[:, None]

        out.append(slab("cucumber", ol, 0.020, tm("veg"), rings=7, colfun=cf, zfun=lambda v, t: 0.003 * (1 - t ** 2)))
    return _own(out)


def ring_of(z, parent, rs, name, n, scale, radius, start=-90.0, spread=360.0, tilt=5.0, h=0.07, droop=0.0, jitter=0.06,
            vs=None):
    """Place n copies of a topping around the axis so that they stick out of the bun.
    vs: ready templates instead of the pizza topping `name`."""
    vs = _tpl(name) if vs is None else vs
    for i in range(n):
        a = math.radians(start + spread * (i + 0.5) / n - spread / 2 + rs.uniform(-6, 6))
        r = radius * rs.uniform(1 - jitter, 1 + jitter)
        o = kit.instance(vs[i % len(vs)], (r * math.cos(a), r * math.sin(a), z + 0.004 * (i % 3)),
                         (0, 0, 0), scale, parent, name)
        # droop slightly outwards
        tl = math.radians(droop + rs.uniform(-tilt, tilt))
        o.rotation_euler = (kit.Euler((0, 0, a)).to_quaternion() @ kit.Euler((0, tl, 0)).to_quaternion() @
                            kit.Euler((0, 0, rs.uniform(0, 6.28))).to_quaternion()).to_euler()
    return z + h


def sauce(z, parent, rs, colr, colr2=None, white=False, R=0.96, drips=7, seed=21, length=0.34, front=True,
          ycut=None):
    """Sauce disc whose lobes run down the side of the layer below as rounded drips."""
    n = 72
    a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    rs2 = np.random.RandomState(seed)
    lobe = np.zeros(n)
    for i in range(drips):
        # most drips on the camera side (-Y) so they are visible
        a0 = rs2.uniform(np.pi * 1.05, np.pi * 1.95) if (front and i < drips - 2) else rs2.uniform(0, 2 * np.pi)
        w = rs2.uniform(0.10, 0.16)
        dd = np.angle(np.exp(1j * (a - a0)))
        lobe = np.maximum(lobe, rs2.uniform(0.45, 1.0) * np.exp(-(dd / w) ** 4))
    ext = 0.30
    rad = R * (1 + 0.02 * np.sin(5 * a + seed)) + ext * lobe
    ol = np.stack([np.cos(a) * rad, np.sin(a) * rad], 1)
    v, f, t = kit.patch(ol, rings=9, center=(0, 0), power=0.8)
    rr = np.hypot(v[:, 0], v[:, 1])
    over = np.maximum(0, rr - R)
    newr = np.where(rr > R, R + 0.075 * (1 - np.exp(-over / 0.04)) + over * 0.06, rr)
    k = newr / np.maximum(rr, 1e-6)
    v[:, 0] *= k
    v[:, 1] *= k
    v[:, 2] = 0.03 * (1 - t ** 3) - (over / ext) * length - 0.05 * (1 - np.exp(-over / 0.03)) + 0.006 * fbm(v, seed + 1, 6.0, 2)
    if ycut is not None:  # the layer below is sliced at y = ycut: the sauce ends in a small lip at the cut
        cutm = v[:, 1] < ycut
        d = np.minimum(1, (ycut - v[cutm, 1]) / 0.25)
        v[cutm, 2] = np.minimum(v[cutm, 2], 0.03) - 0.05 * d * (1 + np.sin(v[cutm, 0] * 9))
        v[cutm, 1] = ycut - 0.035 * d
    c2 = colr if colr2 is None else colr2
    col = mixc(colr, c2, np.clip(0.5 + fbm(v, seed + 2, 6.0, 2), 0, 1))
    o = kit.new_mesh_obj("sauce", v, f, mats=mat_sauce_white() if white else mat_sauce(), colors=col, parent=parent)
    kit.solidify(o, 0.034, offset=1.0)
    kit.subsurf(o, 2)
    o.location.z = z
    return z + 0.04


def bacon(z, parent, rs, n=3, seed=31):
    for i in range(n):
        m = 30
        u = np.linspace(0, 1, m)
        L = 2.5
        yaw = math.radians(-35 + 70 * i / max(1, n - 1) + rs.uniform(-8, 8))
        x = (u - 0.5) * L
        y = 0.05 * np.sin(u * 7 + i) + (i - (n - 1) / 2) * 0.34
        w = np.full(m, 0.155) * (1 + 0.08 * np.sin(u * 15 + i))
        ph = rs.uniform(0, 6)
        ca, sa = math.cos(yaw), math.sin(yaw)
        sx, sy = x * ca - y * sa, x * sa + y * ca
        rr = np.hypot(sx, sy)
        sz = -0.75 * np.maximum(0, rr - 1.0) ** 1.2
        kk = np.where(rr > 1.0, (1.0 + (rr - 1.0) * 0.7) / np.maximum(rr, 1e-6), 1.0)

        def zf(U, V, X, Y, ph=ph):
            return 0.030 * np.sin(U * 2 * np.pi * 6 + ph + 0.5 * V) + 0.03

        def cf(U, V, ph=ph):
            vv = V + 0.16 * np.sin(U * 16 + ph)
            fat = np.exp(-((vv + 0.55) / 0.2) ** 2) + np.exp(-((vv - 0.42) / 0.16) ** 2)
            c = mixc(C(0.70, 0.15, 0.10), C(1.0, 0.84, 0.70), fat)
            return c * (1 - 0.35 * smoothstep(0.8, 1.0, np.abs(V)))[:, None]

        o = ribbon("bacon", np.stack([sx * kk, sy * kk, sz], 1), w, tm("meat"), nv=9, zfun=zf, colfun=cf, thick=0.028)
        o.parent = parent
        o.location.z = z + 0.012 * i
    return z + 0.085


def jalapenos(z, parent, rs, n=9):
    parts = []
    v, f, col = pizza._ring(0.105, 0.036, 1.0, C(0.20, 0.50, 0.10), C(0.55, 0.76, 0.28), 77, nmaj=20, wob=0.06)
    ringo = colored("jal_ring", v, f, tm("veg"), col, sub=1)
    ol = wobble(14, 0.085, amp=0.05, seed=78)
    mem = slab("jal_in", ol, 0.03, tm("veg"), rings=3, sub=1,
               colfun=lambda v, t: mixc(C(0.86, 0.90, 0.60), C(0.62, 0.80, 0.34), t), zfun=lambda v, t: np.full(len(v), 0.012))
    seeds = []
    for j in range(6):
        a = 2 * np.pi * j / 6
        bv, bf = kit.blob(0.016, (1.2, 0.8, 0.6), noise=0.0, nu=8, nv=5)
        bv += np.array([0.045 * np.cos(a), 0.045 * np.sin(a), 0.045])
        seeds.append(colored("jal_seed", bv, bf, tm("soft"), C(1.0, 0.95, 0.72), sub=0))
    tpl = kit.join([ringo, mem] + seeds, "jalapeno")
    for c in list(tpl.users_collection):
        c.objects.unlink(tpl)
    for i in range(n):
        a = math.radians(-90 + (i - (n - 1) / 2) * 27 + rs.uniform(-5, 5))
        r = 0.80 * rs.uniform(0.9, 1.02)
        o = kit.instance(tpl, (r * math.cos(a), r * math.sin(a), z + 0.01 * (i % 2)), (0, 0, 0), 1.9 * rs.uniform(0.9, 1.1),
                         parent, "jalapeno")
        o.rotation_euler = (kit.Euler((0, 0, a)).to_quaternion() @ kit.Euler((0, math.radians(14 + rs.uniform(-6, 6)), 0)).to_quaternion() @
                            kit.Euler((0, 0, rs.uniform(0, 6.28))).to_quaternion()).to_euler()
    return z + 0.09


def rocket(z, parent, rs, n=11, arcs=((-235.0, 55.0),)):
    """Rocket leaves lying on the layer below, stems to the middle, tips out past the bun.
    arcs: where around the burger they lie, in degrees (-90 is the side the camera looks at)."""
    vs = _tpl("rocket")
    total = sum(a1 - a0 for a0, a1 in arcs)
    for i in range(n):
        at = total * (i + 0.5) / n
        for a0, a1 in arcs:
            if at <= a1 - a0:
                break
            at -= a1 - a0
        a = math.radians(a0 + at + rs.uniform(-7, 7))
        r = 0.64 * rs.uniform(0.92, 1.08)
        o = kit.instance(vs[i % len(vs)], (r * math.cos(a), r * math.sin(a), z + 0.014 + 0.007 * (i % 3)), (0, 0, 0),
                         3.3 * rs.uniform(0.9, 1.12), parent, "rocket")
        o.rotation_euler = (kit.Euler((0, 0, a + rs.uniform(-0.45, 0.45))).to_quaternion() @
                            kit.Euler((rs.uniform(-0.3, 0.3), math.radians(rs.uniform(3, 15)), 0)).to_quaternion()).to_euler()
    return z + 0.03


def fried_onion(z, parent, rs, n=90, R=1.0):
    """Crispy fried onion: small golden curls and crumbs strewn over the layer below, thickest at the rim."""
    tpl = []
    for k in range(6):
        if k < 4:  # a curled sliver
            rr = rs.uniform(0.045, 0.075)
            v, f, ca = kit.ring_tube(rr, rs.uniform(0.013, 0.018), nmaj=10, nmin=6, squash=0.7, arc=math.radians(rs.uniform(110, 230)),
                                     wob=0.25, seed=900 + k)
            v[:, 0] -= rr * 0.5
            v[:, 2] += 0.014 + 0.012 * np.sin(v[:, 0] * 40 + k)
        else:      # a crumb
            v, f = kit.blob(rs.uniform(0.026, 0.036), (1.3, 0.9, 0.6), noise=0.4, freq=2.6, seed=900 + k, nu=8, nv=5)
            v[:, 2] += 0.02
        w = np.clip(0.5 + 1.2 * fbm(v * 9.0, 910 + k, 3.0, 2), 0, 1)
        col = mixc(C(0.99, 0.74, 0.30), C(0.62, 0.30, 0.07), w)
        tpl.append(colored("fried_onion", v, f, mat_crispy(), col, sub=1))
    tpl = _own(tpl)
    for i in range(n):
        a = rs.uniform(0, 2 * np.pi)
        r = R * (0.30 + 0.72 * math.sqrt(rs.uniform(0, 1)))  # most of it near the rim, a few bits just past it
        o = kit.instance(tpl[i % len(tpl)], (r * math.cos(a), r * math.sin(a), z + rs.uniform(0.0, 0.035)), (0, 0, 0),
                         rs.uniform(0.85, 1.35), parent, "fried_onion")
        o.rotation_euler = (rs.uniform(-0.5, 0.5), rs.uniform(-0.5, 0.5), rs.uniform(0, 6.28))
    return z + 0.05


def berries(z, parent, rs, n=9, R=0.86):
    vs = _tpl("cranberry")
    for i in range(n):
        a = math.radians(-90 + (i - (n - 1) / 2) * 24 + rs.uniform(-8, 8))
        r = R * rs.uniform(0.82, 1.04)
        kit.instance(vs[i % len(vs)], (r * math.cos(a), r * math.sin(a), z - 0.02 - 0.5 * max(0, r - 0.86)), (0, 0, rs.uniform(0, 6)),
                     2.3 * rs.uniform(0.9, 1.15), parent, "cranberry")
    return z + 0.03


# what the menu says is in each burger (src/lib/seed/menu.ts), bottom to top: nothing more, nothing less
RECIPES = {
    # bułka, mięso wołowe grillowane, sałata lodowa, ogórek kiszony, rukola, pomidor, cebula świeża, cebulka prażona, sos
    "wolowy": ["bun_bottom", "lettuce", "rocket", "patty", "sauce_house", "pickle", "tomato", "onion", "fried_onion",
               "bun_top"],
    # bułka, filet z kurczaka grillowany, sałata lodowa, ogórek, pomidor, cebula świeża, cebulka prażona, sos
    "chicken": ["bun_bottom", "lettuce", "chicken", "sauce_white", "cucumber", "tomato", "onion", "fried_onion", "bun_top"],
    # bułka, mięso wołowe grillowane, bekon, sałata lodowa, ogórek, jalapeño, pomidor, cebula świeża, cebulka prażona,
    # sos barbecue
    "spicy": ["bun_bottom", "lettuce_small", "patty", "bacon", "sauce_bbq", "cucumber", "tomato", "jalapeno", "onion",
              "fried_onion", "bun_top"],
    # bułka, ser camembert, sałata, pomidor, rukola, sos jogurtowo-żurawinowy, cebulka prażona
    "vege": ["bun_bottom", "lettuce", "rocket", "camembert", "sauce_cranberry_yogurt", "berries", "tomato", "fried_onion",
             "bun_top"],
    # bułka, mięso wołowe, sałata lodowa, ser góralski, boczek, ogórek kiszony, cebulka prażona, żurawina, sos czosnkowy
    "zbojnicki": ["bun_bottom", "lettuce", "pickle_low", "patty", "oscypek", "bacon", "fried_onion", "sauce_garlic",
                  "sauce_cranberry", "berries", "bun_top"],
}


def build(slug):
    rs = np.random.RandomState(sum(ord(c) for c in slug))
    root = kit.empty("Burger")
    z = 0.0
    for layer in RECIPES[slug]:
        if layer == "bun_bottom":
            z = bun_bottom(z, root, rs)
        elif layer == "bun_top":
            z = bun_top(z - 0.01, root, rs)
        elif layer == "lettuce":
            z = lettuce(z, root, rs)
        elif layer == "lettuce_small":
            z = lettuce(z, root, rs, R=1.08, seed=8)
        elif layer == "patty":
            z = patty(z, root, rs)
        elif layer == "chicken":
            z = chicken_fillet(z, root, rs)
        elif layer == "camembert":
            z = camembert_round(z, root, rs)
        elif layer == "cheese":
            z = cheese_slice(z - 0.012, root, rs)
        elif layer == "rocket":
            # under the camembert the front is cut open: there the leaves lie at the two sides only
            z = rocket(z, root, rs, 10, ((-40.0, 60.0), (120.0, 220.0))) if slug == "vege" else rocket(z, root, rs)
        elif layer == "fried_onion":
            z = fried_onion(z, root, rs)
        elif layer == "cucumber":
            z = ring_of(z, root, rs, "cucumber", 5, 3.0, 0.72, start=-90, spread=260, h=0.045, droop=5, vs=t_cucumber(rs))
        elif layer == "tomato":
            z = ring_of(z, root, rs, "tomato", 3, 3.5, 0.50, start=-90, h=0.085, droop=4)
        elif layer == "onion":
            z = ring_of(z, root, rs, "onion_red", 4, 3.3, 0.52, start=-45, h=0.05, droop=3)
        elif layer == "pickle":
            z = ring_of(z, root, rs, "pickle", 5, 3.0, 0.70, start=-90, spread=250, h=0.07, droop=5)
        elif layer == "pickle_low":
            z = ring_of(z, root, rs, "pickle", 6, 3.0, 0.74, start=-90, spread=300, h=0.07, droop=4)
        elif layer == "oscypek":
            z = ring_of(z, root, rs, "oscypek", 3, 4.4, 0.42, start=-90, spread=300, h=0.14, droop=3, tilt=2)
        elif layer == "bacon":
            z = bacon(z, root, rs)
        elif layer == "jalapeno":
            z = jalapenos(z, root, rs)
        elif layer == "berries":
            z = berries(z, root, rs)
        elif layer == "sauce_white":
            z = sauce(z - 0.06, root, rs, C(1.0, 0.99, 0.95), white=True, seed=21, R=1.03, length=0.24, drips=6)
        elif layer == "sauce_house":  # the burger sauce: creamy, a little orange
            z = sauce(z - 0.05, root, rs, C(0.99, 0.60, 0.44), C(0.96, 0.46, 0.30), white=True, seed=29, R=0.97, length=0.36,
                      drips=9)
        elif layer == "sauce_bbq":
            z = sauce(z - 0.04, root, rs, C(0.30, 0.055, 0.02), C(0.46, 0.11, 0.035), seed=23, drips=9, length=0.42, R=1.0)
        elif layer == "sauce_garlic":
            z = sauce(z - 0.03, root, rs, C(1.0, 0.99, 0.94), C(0.98, 0.96, 0.86), white=True, seed=33, R=1.0, length=0.30,
                      drips=8)
        elif layer == "sauce_cranberry_yogurt":
            z = sauce(z - 0.02, root, rs, C(0.99, 0.70, 0.80), C(0.93, 0.48, 0.64), white=True, seed=25, R=0.93, length=0.18, drips=7,
                      front=False, ycut=-0.50)
        elif layer == "sauce_cranberry":
            z = sauce(z - 0.01, root, rs, C(0.50, 0.03, 0.08), C(0.66, 0.06, 0.12), seed=27, drips=7, length=0.30, R=0.93)
        bpy.context.view_layer.update()
        kit.mark(layer)  # what this step made is one part of the burger (layers.py takes it apart)
    return root


def scene(slug):
    kit.reset()
    root = build(slug)
    kit.shadow_catcher()
    kit.lights("34", target=(0, 0, 0.8), scale=1.0, key_shadow_only=True)
    kit.SHADOW_FADE = 0.09
    cam = kit.camera_34(elev=13, lens=85, target=(0, 0, 0.8))
    objs = [o for o in bpy.data.objects if o.type == "MESH" and o.name != "Catcher" and o.users_collection]
    kit.fit_camera(cam, kit.world_coords(objs), margin=0.06)
    return root
