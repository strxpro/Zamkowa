"""pizza.py — parametric pizza generator (dough, sauce, cheese, toppings)."""
import math

import bpy
import numpy as np
from mathutils import Euler, Vector

import kit
from kit import fbm, hexc, smoothstep, srgb

ZC = 0.05  # height of the middle of the dough


# ----------------------------------------------------------------------------
# base: dough, sauce, cheese
# ----------------------------------------------------------------------------
def dough_params(seed, segs=120):
    th = np.linspace(0, 2 * np.pi, segs, endpoint=False)
    P = np.stack([np.cos(th), np.sin(th)], 1)
    rout = 1.0 + 0.022 * fbm(P, seed, 2.0, 2)
    rimw = 0.105 * (1 + 0.20 * fbm(P, seed + 1, 2.6, 2))
    rimh = 0.165 * (1 + 0.22 * fbm(P, seed + 2, 3.2, 2))
    rs = np.random.RandomState(seed + 7)
    for _ in range(7):  # big bubbles
        a0 = rs.uniform(0, 2 * np.pi)
        w = rs.uniform(0.10, 0.2)
        d = np.angle(np.exp(1j * (th - a0)))
        g = np.exp(-(d / w) ** 2)
        rimh *= 1 + rs.uniform(0.10, 0.22) * g
        rimw *= 1 + rs.uniform(0.05, 0.14) * g
    return th, rout, rimw, rimh


def make_dough(seed, parent=None):
    segs = 120
    th, rout, rimw, rimh = dough_params(seed, segs)
    rc = rout - rimw
    rows = []  # every entry: (r(th), z(th), bake)
    for f in (0.0, 0.25, 0.5, 0.72, 0.9):
        r = (rc - rimw * 1.15) * f
        rows.append((r, np.full(segs, ZC), np.zeros(segs)))
    rows[0] = (np.full(segs, 0.0005), np.full(segs, ZC), np.zeros(segs))
    phis = np.radians([188, 165, 140, 115, 90, 65, 40, 15, -10, -35, -62])
    for ph in phis:
        r = rc + rimw * np.cos(ph)
        z = rimh * 0.52 + rimh * 0.50 * np.sin(ph)
        z = np.maximum(z, 0.004)
        bakev = np.clip(0.25 + 0.75 * np.sin(ph), 0, 1) * np.ones(segs)
        if ph > np.radians(150):
            z = np.maximum(z, ZC)
        rows.append((r, z, bakev))
    for f in (0.9, 0.6, 0.3):
        rows.append((rc * f, np.zeros(segs), np.zeros(segs)))
    rows.append((np.full(segs, 0.0005), np.zeros(segs), np.zeros(segs)))
    m = len(rows)
    verts = np.zeros((segs, m, 3))
    bk = np.zeros((segs, m))
    for i, (r, z, b) in enumerate(rows):
        verts[:, i, 0] = r * np.cos(th)
        verts[:, i, 1] = r * np.sin(th)
        verts[:, i, 2] = z
        bk[:, i] = b
    verts = verts.reshape(-1, 3)
    bk = bk.reshape(-1)
    # fine irregularities
    n1 = fbm(verts * np.array([1, 1, 3.0]), seed + 11, 5.0, 3)
    n2 = fbm(verts, seed + 12, 11.0, 2)
    rad = np.hypot(verts[:, 0], verts[:, 1])
    rimmask = smoothstep(0.70, 0.84, rad) * (verts[:, 2] > 0.01)
    verts[:, 2] += rimmask * (0.016 * n1 + 0.007 * n2) + (1 - rimmask) * (verts[:, 2] > 0.01) * 0.004 * n1
    scale = 1 + rimmask * 0.012 * n1
    verts[:, 0] *= scale
    verts[:, 1] *= scale
    bk = np.clip(bk + 0.25 * n1 * rimmask, 0, 1)
    faces = kit.grid_faces(segs, m, wrap_u=True, flip=True)
    cols = np.stack([bk, bk, bk], 1)
    o = kit.new_mesh_obj("Dough", verts, faces, mats=mat_dough(), colors=cols, parent=parent)
    kit.subsurf(o, 2)
    return o


_MATS = {}


def cached(name, fn):
    m = bpy.data.materials.get(name)
    if m is None:
        m = fn()
        m.name = name
    return m


def mat_dough():
    def mk():
        m = kit.material("Dough", rough=0.62, sss=0.12, sss_radius=(1.0, 0.5, 0.25), sss_scale=0.04, sheen=0.15)
        N = kit.Nodes(m)
        a = N.attr("Col")
        big = N.noise(scale=3.2, detail=3.0, rough=0.6)
        spots = N.noise(scale=10.0, detail=2.0, rough=0.5, distortion=0.3)
        # bake = attribute + noise (soft golden browning + faint speckles)
        f = N.math("MULTIPLY", a.outputs["Fac"], 0.50)
        bigr = N.ramp(big.outputs["Fac"], [(0.30, (0, 0, 0, 1)), (0.72, (1, 1, 1, 1))])
        f = N.math("ADD", f, N.math("MULTIPLY", bigr.outputs["Color"], 0.36))
        sp = N.ramp(spots.outputs["Fac"], [(0.52, (0, 0, 0, 1)), (0.78, (1, 1, 1, 1))])
        f = N.math("ADD", f, N.math("MULTIPLY", N.math("MULTIPLY", sp.outputs["Color"], a.outputs["Fac"]), 0.40))
        r = N.ramp(f, [
            (0.00, srgb(1.0, 0.92, 0.70)),
            (0.28, srgb(0.97, 0.80, 0.48)),
            (0.52, srgb(0.88, 0.62, 0.29)),
            (0.78, srgb(0.68, 0.40, 0.16)),
            (1.00, srgb(0.45, 0.23, 0.09)),
        ])
        N.link(r.outputs["Color"], N.bsdf.inputs["Base Color"])
        fine = N.noise(scale=38.0, detail=2.0)
        N.bump(fine.outputs["Fac"], strength=0.26, distance=0.012)
        return m
    return cached("Dough", mk)


SAUCES = {
    "tomato": [(0.30, srgb(0.60, 0.06, 0.04)), (0.62, srgb(0.76, 0.12, 0.06)), (0.82, srgb(0.86, 0.24, 0.10))],
    "pistachio": [(0.30, srgb(0.50, 0.60, 0.20)), (0.60, srgb(0.66, 0.74, 0.32)), (0.82, srgb(0.80, 0.84, 0.46))],
    "pink": [(0.30, srgb(0.96, 0.56, 0.46)), (0.62, srgb(0.99, 0.68, 0.58)), (0.82, srgb(1.0, 0.80, 0.72))],
    "garlic": [(0.30, srgb(0.96, 0.84, 0.50)), (0.62, srgb(1.0, 0.90, 0.62)), (0.82, srgb(1.0, 0.95, 0.76))],
}


def mat_sauce(kind):
    def mk():
        return kit.mat_noise("Sauce_" + kind, SAUCES[kind], scale=9.0, detail=3.0, bump=0.25, bump_scale=30.0,
                             rough=0.34, coat=0.55, coat_rough=0.12, sss=0.05)
    return cached("Sauce_" + kind, mk)


def sauce_outline(seed, n=96, inset=0.0):
    th, rout, rimw, rimh = dough_params(seed, n)
    P = np.stack([np.cos(th), np.sin(th)], 1)
    r = rout - 2 * rimw + 0.035 + 0.018 * fbm(P, seed + 21, 6.0, 2) - inset
    return np.stack([np.cos(th) * r, np.sin(th) * r], 1), r


def make_sauce(seed, kind="tomato", parent=None):
    out, _ = sauce_outline(seed)
    v, f, t = kit.patch(out, rings=6, center=(0, 0), power=0.8)
    v[:, 2] = ZC + 0.004 + 0.012 * smoothstep(0.86, 1.0, t) ** 2 + 0.003 * fbm(v, seed + 22, 7.0, 2)
    o = kit.new_mesh_obj("Sauce", v, f, mats=mat_sauce(kind), parent=parent)
    kit.solidify(o, 0.014, offset=1.0)
    kit.subsurf(o, 2)
    return o


def mat_cheese(tone="mozz"):
    def mk():
        if tone == "mozz":
            stops = [(0.40, srgb(1.0, 0.86, 0.40)), (0.58, srgb(1.0, 0.75, 0.22)), (0.68, srgb(1.0, 0.58, 0.13)),
                     (0.78, srgb(0.86, 0.40, 0.09)), (0.92, srgb(0.60, 0.25, 0.06))]
        else:  # cheese blend: more golden
            stops = [(0.34, srgb(1.0, 0.86, 0.46)), (0.54, srgb(1.0, 0.74, 0.26)), (0.66, srgb(0.95, 0.58, 0.15)),
                     (0.78, srgb(0.78, 0.38, 0.09)), (0.92, srgb(0.52, 0.24, 0.07))]
        m = kit.mat_noise("Cheese_" + tone, stops, scale=6.5, detail=2.0, distortion=0.1, bump=0.25, bump_scale=14.0,
                          rough=0.36, coat=0.25, coat_rough=0.18, sss=0.25, sss_radius=(1.0, 0.7, 0.3), sss_scale=0.03)
        return m
    return cached("Cheese_" + tone, mk)


def make_cheese(seed, coverage=1.0, tone="mozz", parent=None, hole=None, inset=0.115):
    """Melted cheese from metaballs: an uneven, rounded layer with gaps that show the sauce."""
    rs = np.random.RandomState(seed + 31)
    out, rr = sauce_outline(seed, 96)
    mb = bpy.data.metaballs.new("CheeseMB")
    mb.resolution = 0.024
    mb.render_resolution = 0.024
    mb.threshold = 0.6
    sp = 0.088
    pts = []
    ny = int(2.0 / (sp * 0.866)) + 2
    for iy in range(-ny // 2, ny // 2 + 1):
        for ix in range(-14, 15):
            x = (ix + 0.5 * (iy % 2)) * sp
            y = iy * sp * 0.866
            x += rs.uniform(-0.42, 0.42) * sp
            y += rs.uniform(-0.42, 0.42) * sp
            pts.append((x, y))
    pts = np.array(pts)
    rad = np.hypot(pts[:, 0], pts[:, 1])
    ang = np.arctan2(pts[:, 1], pts[:, 0]) % (2 * np.pi)
    rlim = np.interp(ang, np.linspace(0, 2 * np.pi, 97), np.append(rr, rr[0]))
    edge = fbm(np.stack([np.cos(ang), np.sin(ang)], 1), seed + 32, 6.0, 2)
    lim = rlim - inset - 0.034 * edge
    field = fbm(pts, seed + 33, 5.0, 2)
    keep = rad < lim
    # sauce showing through: a few holes of random size
    nh = int(round(5 + (1 - coverage) * 30))
    for _ in range(nh):
        a0, r0 = rs.uniform(0, 2 * np.pi), 0.56 * math.sqrt(rs.uniform(0.03, 1))
        hr = rs.uniform(0.085, 0.125) + (1 - coverage) * 0.05
        keep &= np.hypot(pts[:, 0] - r0 * math.cos(a0), pts[:, 1] - r0 * math.sin(a0)) > hr
    if hole is not None:
        keep &= rad > hole
    for (x, y), k, fv in zip(pts, keep, field):
        if not k:
            continue
        el = mb.elements.new(type="BALL")
        el.radius = 0.128 + 0.034 * rs.uniform(-1, 1) + 0.012 * fv
        el.co = (x, y, 0.0)
        el.stiffness = 2.0
    o = bpy.data.objects.new("CheeseMB", mb)
    kit.link(o)
    bpy.context.view_layer.update()
    o = kit.bake(o)
    o.name = "Cheese"
    me = o.data
    n = len(me.vertices)
    co = np.empty(n * 3, dtype=np.float32)
    me.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)
    co[:, 2] = co[:, 2] * 0.55 + ZC + 0.018
    me.vertices.foreach_set("co", co.reshape(-1))
    me.update()
    o.matrix_world.identity()
    me.shade_smooth()
    me.materials.append(mat_cheese(tone))
    sm = o.modifiers.new("Smooth", "SMOOTH")
    sm.factor = 0.5
    sm.iterations = 2
    kit.displace(o, strength=0.035, scale=0.14, depth=1)
    if parent is not None:
        o.parent = parent
    return o


def build_base(seed, sauce="tomato", coverage=1.0, tone="mozz", hole=None):
    root = kit.empty("Pizza")
    L = {k: kit.empty("L_" + k, root) for k in ("dough", "sauce", "cheese", "toppings")}
    make_dough(seed, L["dough"])
    if sauce is not None:
        make_sauce(seed, sauce, L["sauce"])
    if coverage > 0:
        make_cheese(seed, coverage, tone, L["cheese"], hole=hole, inset=0.098 if sauce is not None else 0.050)
    return root, L


# ----------------------------------------------------------------------------
# topping materials (colour from the "Col" vertex attribute)
# ----------------------------------------------------------------------------
def tm(kind):
    def mk():
        if kind == "meat":
            return kit.mat_vcol("T_meat", rough=0.50, sheen=0.2, grain=0.10, grain_scale=22.0, coat=0.08)
        if kind == "veg":
            return kit.mat_vcol("T_veg", rough=0.32, coat=0.45, coat_rough=0.12)
        if kind == "leaf":
            return kit.mat_vcol("T_leaf", rough=0.42, coat=0.18, sheen=0.25)
        if kind == "soft":
            return kit.mat_vcol("T_soft", rough=0.42, sss=0.18, sss_radius=(1.0, 0.8, 0.5), sss_scale=0.02, coat=0.12,
                                coat_rough=0.25)
        if kind == "white":
            m = kit.mat_vcol("T_white", rough=0.40, sss=0.2, sss_radius=(1.0, 0.9, 0.8), sss_scale=0.02, coat=0.15,
                             coat_rough=0.25)
            N = kit.Nodes(m)
            a = next(n for n in N.nt.nodes if n.bl_idname == "ShaderNodeAttribute")
            N.link(a.outputs["Color"], N.bsdf.inputs["Emission Color"])
            N.bsdf.inputs["Emission Strength"].default_value = 0.22
            return m
        if kind == "gloss":
            return kit.mat_vcol("T_gloss", rough=0.14, coat=1.0, coat_rough=0.05)
        if kind == "cream_gloss":
            m = kit.mat_vcol("T_cream_gloss", rough=0.22, coat=0.6, coat_rough=0.1, sss=0.15, sss_scale=0.02)
            N = kit.Nodes(m)
            a = next(n for n in N.nt.nodes if n.bl_idname == "ShaderNodeAttribute")
            N.link(a.outputs["Color"], N.bsdf.inputs["Emission Color"])
            N.bsdf.inputs["Emission Strength"].default_value = 0.12
            return m
        if kind == "matte":
            return kit.mat_vcol("T_matte", rough=0.72, grain=0.12, grain_scale=40.0)
        if kind == "salami":
            return kit.mat_vcol("T_salami", rough=0.45, coat=0.15, sheen=0.2,
                                speck=(srgb(1.0, 0.80, 0.74), 30.0, 0.60, 0.66))
        if kind == "sausage":
            return kit.mat_vcol("T_sausage", rough=0.5, sheen=0.2, coat=0.1,
                                speck=(srgb(1.0, 0.86, 0.78), 34.0, 0.62, 0.68))
        if kind == "bluecheese":
            return kit.mat_vcol("T_blue", rough=0.55, sss=0.1, sss_scale=0.01,
                                speck=(srgb(0.22, 0.42, 0.50), 26.0, 0.56, 0.62))
        if kind == "crumb":
            return kit.mat_vcol("T_crumb", rough=0.75, grain=0.22, grain_scale=60.0, bump=0.5, bump_scale=70.0)
        if kind == "oscypek":
            m = kit.material("T_oscypek", rough=0.48, sheen=0.25, coat=0.12, coat_rough=0.3)
            N = kit.Nodes(m)
            a = N.attr("Col")
            w = N.n("ShaderNodeTexWave")
            w.wave_type = "BANDS"
            w.bands_direction = "X"
            w.inputs["Scale"].default_value = 7.5
            w.inputs["Distortion"].default_value = 0.6
            w.inputs["Detail"].default_value = 1.0
            N.link(N.coords(), w.inputs["Vector"])
            r = N.ramp(w.outputs["Fac"], [(0.30, (0.62, 0.62, 0.62, 1)), (0.70, (1.12, 1.08, 1.0, 1))])
            colr = N.mix(1.0, a.outputs["Color"], r.outputs["Color"], "MULTIPLY")
            N.link(colr, N.bsdf.inputs["Base Color"])
            N.bump(w.outputs["Fac"], strength=0.55, distance=0.012)
            return m
        raise KeyError(kind)
    return cached("T_" + kind, mk)


def C(r, g, b):
    return np.array(srgb(r, g, b)[:3])


def mixc(a, b, w):
    w = np.clip(np.asarray(w, dtype=float), 0, 1)[:, None]
    return a[None, :] * (1 - w) + b[None, :] * w


def wobble(n, r=1.0, rx=None, ry=None, amp=0.08, freq=2.0, seed=0, lobes=None):
    """Irregular circle / ellipse (N,2)."""
    a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    P = np.stack([np.cos(a), np.sin(a)], 1)
    k = 1 + amp * fbm(P, seed, freq, 2)
    if lobes:
        k = k * (1 + lobes[1] * np.sin(lobes[0] * a))
    return np.stack([np.cos(a) * (rx or r) * k, np.sin(a) * (ry or r) * k], 1)


def slab(name, outline, thick, mat, rings=4, zfun=None, colfun=None, sub=2, power=1.0, center=None,
         base=(0.8, 0.8, 0.8)):
    v, f, t = kit.patch(outline, rings, center, power)
    if zfun is not None:
        v[:, 2] = zfun(v, t)
    cols = colfun(v, t) if colfun is not None else np.tile(np.asarray(base, dtype=float), (len(v), 1))
    o = kit.new_mesh_obj(name, v, f, mats=mat, colors=cols)
    kit.solidify(o, thick, offset=1.0)
    if sub:
        kit.subsurf(o, sub)
    return o


def ribbon(name, spine, widths, mat, nv=5, zfun=None, colfun=None, thick=0.008, sub=2):
    """Ribbon: spine (M,2|3), widths (M,) half-widths. zfun(u,v,x,y)->z, colfun(u,v)->rgb."""
    sp = np.asarray(spine, dtype=float)
    m = len(sp)
    if sp.shape[1] == 2:
        sp = np.concatenate([sp, np.zeros((m, 1))], 1)
    tan = np.gradient(sp[:, :2], axis=0)
    tan /= np.linalg.norm(tan, axis=1, keepdims=True) + 1e-9
    nor = np.stack([-tan[:, 1], tan[:, 0]], 1)
    us = np.linspace(0, 1, m)
    vs = np.linspace(-1, 1, nv)
    U, V = np.meshgrid(us, vs, indexing="ij")
    X = sp[:, 0][:, None] + nor[:, 0][:, None] * widths[:, None] * V
    Y = sp[:, 1][:, None] + nor[:, 1][:, None] * widths[:, None] * V
    Z = sp[:, 2][:, None] + np.zeros_like(V)
    if zfun is not None:
        Z = Z + zfun(U, V, X, Y)
    verts = np.stack([X, Y, Z], -1).reshape(-1, 3)
    faces = kit.grid_faces(m, nv)
    cols = colfun(U.reshape(-1), V.reshape(-1)) if colfun is not None else None
    o = kit.new_mesh_obj(name, verts, faces, mats=mat, colors=cols)
    kit.solidify(o, thick, offset=1.0)
    if sub:
        kit.subsurf(o, sub)
    return o


def colored(name, v, f, mat, col, sub=1, parent=None):
    cols = col if isinstance(col, np.ndarray) and col.ndim == 2 else np.tile(np.asarray(col, dtype=float), (len(v), 1))
    o = kit.new_mesh_obj(name, v, f, mats=mat, colors=cols, parent=parent)
    if sub:
        kit.subsurf(o, sub)
    return o


# ----------------------------------------------------------------------------
# toppings — every function returns a list of variants (template objects)
# ----------------------------------------------------------------------------
def t_basil(rs):
    out = []
    for k in range(3):
        m = 11
        u = np.linspace(0, 1, m)
        L = 0.30 * rs.uniform(0.9, 1.1)
        bend = rs.uniform(-0.25, 0.25)
        x = (u - 0.5) * L
        y = bend * L * (u - 0.5) ** 2
        w = 0.092 * np.sin(np.pi * np.clip(u, 0.02, 0.985) ** 0.85) ** 0.7 * (1 - 0.25 * u)
        ph = rs.uniform(0, 6)

        def zf(U, V, X, Y):
            dome = 0.035 * (1 - V ** 2) * np.sin(np.pi * U) ** 0.8
            rib = -0.012 * np.exp(-(V / 0.22) ** 2) * np.sin(np.pi * U)
            veins = 0.004 * np.sin(U * 26 + np.abs(V) * 5 + ph) * (np.abs(V) > 0.2)
            return dome + rib + veins + 0.012 * np.sin(U * 5 + ph)

        def cf(U, V):
            g1, g2, g3 = C(0.10, 0.36, 0.08), C(0.22, 0.56, 0.12), C(0.42, 0.68, 0.24)
            c = mixc(g1, g2, 1 - np.abs(V) ** 1.5)
            return c * (1 - np.exp(-(V / 0.16) ** 2))[:, None] + g3[None] * np.exp(-(V / 0.16) ** 2)[:, None]

        out.append(ribbon("basil", np.stack([x, y], 1), w, tm("leaf"), nv=7, zfun=zf, colfun=cf, thick=0.007))
    return out


def t_ham(rs):
    out = []
    for k in range(4):
        a = np.linspace(0, 2 * np.pi, 20, endpoint=False)
        rx, ry = 0.115 * rs.uniform(0.85, 1.15), 0.095 * rs.uniform(0.85, 1.15)
        n = 3.2
        ol = np.stack([rx * np.sign(np.cos(a)) * np.abs(np.cos(a)) ** (2 / n),
                       ry * np.sign(np.sin(a)) * np.abs(np.sin(a)) ** (2 / n)], 1)
        ol *= (1 + 0.10 * fbm(ol * 9, 100 + k, 1.0, 2))[:, None]
        sd = 200 + k

        def zf(v, t, sd=sd):
            return 0.012 * fbm(v, sd, 14.0, 2) + 0.01 * t ** 2 * np.sin(np.arctan2(v[:, 1], v[:, 0]) * 3 + sd)

        def cf(v, t, sd=sd):
            c = mixc(C(1.0, 0.66, 0.68), C(0.93, 0.47, 0.52), smoothstep(0.55, 1.0, t))
            return c * (1 + 0.06 * fbm(v, sd + 5, 25.0, 2))[:, None]

        out.append(slab("ham", ol, 0.016, tm("meat"), rings=3, zfun=zf, colfun=cf))
    return out


def _mushroom_outline(stem=0.28, bulb=0.30):
    pts = []
    for a in np.radians(np.linspace(8, 172, 9)):
        pts.append((1.0 * np.cos(a), 0.12 + 0.74 * np.sin(a)))
    pts += [(-1.0, 0.06), (-0.84, -0.16), (-0.46, -0.13), (-stem - 0.02, -0.22), (-stem, -0.55), (-bulb, -0.84),
            (-bulb * 0.55, -0.99), (bulb * 0.55, -0.99), (bulb, -0.84), (stem, -0.55), (stem + 0.02, -0.22),
            (0.46, -0.13), (0.84, -0.16), (1.0, 0.06)]
    return np.array(pts)


def t_mushroom(rs, porcini=False):
    out = []
    for k in range(3):
        sc = (0.155 if porcini else 0.125) * rs.uniform(0.9, 1.1)
        base = _mushroom_outline(0.40, 0.50) if porcini else _mushroom_outline(0.27, 0.31)
        ol = kit.resample_closed(base, 44) * sc
        ol[:, 0] *= rs.uniform(0.9, 1.05)
        capc = C(0.46, 0.23, 0.10) if porcini else C(0.78, 0.60, 0.42)
        flesh = C(0.96, 0.88, 0.70) if porcini else C(0.98, 0.94, 0.84)
        gill = C(0.72, 0.62, 0.30) if porcini else C(0.50, 0.33, 0.24)

        def cf(v, t, sc=sc):
            x, y = v[:, 0] / sc, v[:, 1] / sc
            c = np.tile(flesh, (len(v), 1))
            capm = smoothstep(0.80 if not porcini else 0.50, 0.95 if not porcini else 0.80, t) * smoothstep(-0.10, 0.02, y)
            c = c * (1 - capm[:, None]) + capc[None] * capm[:, None]
            gm = (smoothstep(0.30, 0.42, np.abs(x)) * (1 - smoothstep(0.80, 0.95, np.abs(x))) *
                  smoothstep(-0.26, -0.14, y) * (1 - smoothstep(-0.02, 0.10, y)))
            c = c * (1 - gm[:, None]) + gill[None] * gm[:, None]
            return c

        def zf(v, t):
            return 0.006 * fbm(v, 300 + k, 12.0, 2)

        out.append(slab("mushroom", ol, 0.020, tm("soft"), rings=5, zfun=zf, colfun=cf, center=(0, -0.02 * sc)))
    return out


def t_porcini(rs):
    return t_mushroom(rs, porcini=True)


def t_pineapple(rs):
    out = []
    for k in range(3):
        span = np.radians(rs.uniform(42, 58))
        r0, r1 = 0.42, 1.0
        pts = [(r1 * np.cos(a), r1 * np.sin(a)) for a in np.linspace(-span / 2, span / 2, 6)]
        pts += [(r0 * np.cos(a), r0 * np.sin(a)) for a in np.linspace(span / 2, -span / 2, 3)]
        ol = np.array(pts)
        ol -= ol.mean(0)
        ol *= 0.175 * rs.uniform(0.9, 1.1)
        ol = kit.resample_closed(ol, 22)

        def cf(v, t):
            c = mixc(C(1.0, 0.90, 0.36), C(1.0, 0.74, 0.10), smoothstep(0.2, 1.0, t))
            return c * (1 + 0.08 * np.sin(v[:, 1] * 160))[:, None]

        out.append(slab("pineapple", ol, 0.050, tm("veg"), rings=3, colfun=cf,
                        zfun=lambda v, t: 0.008 * (1 - t ** 2)))
    return out


def t_salami(rs, spicy=False):
    out = []
    for k in range(3):
        ol = wobble(28, 0.135 * rs.uniform(0.94, 1.06), amp=0.03, seed=400 + k)
        c0 = C(0.80, 0.11, 0.06) if spicy else C(0.60, 0.10, 0.10)
        c1 = C(0.52, 0.04, 0.03) if spicy else C(0.38, 0.04, 0.05)

        def cf(v, t):
            return mixc(c0, c1, smoothstep(0.78, 0.98, t))

        def zf(v, t):
            return 0.016 * t ** 3 + 0.004 * fbm(v, 410 + k, 20.0, 1)

        out.append(slab("salami", ol, 0.016, tm("salami"), rings=4, zfun=zf, colfun=cf))
    return out


def t_salami_spicy(rs):
    return t_salami(rs, spicy=True)


def t_pepper(rs, red=False):
    """Small pepperoni pepper (pickled green or hot red)."""
    out = []
    for k in range(3):
        m = 12
        u = np.linspace(0, 1, m)
        L = 0.30 * rs.uniform(0.9, 1.1)
        curv = rs.uniform(0.25, 0.6) * rs.choice([-1, 1])
        x = (u - 0.5) * L
        y = curv * L * ((u - 0.5) ** 2 - 0.08)
        z = np.full(m, 0.024)
        rad = 0.034 * np.interp(u, [0, 0.06, 0.2, 0.5, 0.8, 1.0], [0.35, 0.8, 1.0, 0.92, 0.6, 0.12])
        v, f = kit.tube(np.stack([x, y, z], 1), rad, nseg=8, squash=0.8)
        body = C(0.80, 0.06, 0.05) if red else C(0.66, 0.74, 0.14)
        tipc = C(0.70, 0.03, 0.03) if red else C(0.50, 0.62, 0.10)
        uu = np.clip((v[:, 0] / L) + 0.5, 0, 1)
        col = mixc(body, tipc, smoothstep(0.6, 1.0, uu))
        stem = smoothstep(0.07, 0.0, uu)
        col = col * (1 - stem[:, None]) + C(0.22, 0.42, 0.10)[None] * stem[:, None]
        out.append(colored("pepper", v, f, tm("veg"), col, sub=2))
    return out


def t_pepper_red(rs):
    return t_pepper(rs, red=True)


def _ring(R, r, squash, outer, inner, seed, nmaj=28, arc=2 * np.pi, wob=0.05, z=None):
    v, f, ca = kit.ring_tube(R, r, nmaj=nmaj, nmin=8, squash=squash, arc=arc, wob=wob, seed=seed)
    v[:, 2] += r * squash if z is None else z
    col = mixc(inner, outer, smoothstep(-0.2, 0.5, np.cos(ca)))
    return v, f, col


def t_onion_red(rs):
    out = []
    for k in range(3):
        parts = []
        R = rs.uniform(0.10, 0.135)
        for j in range(rs.randint(1, 3)):
            v, f, col = _ring(R * (1 - 0.34 * j), 0.0125, 1.5, C(0.58, 0.10, 0.40), C(0.99, 0.90, 0.95), 500 + k * 3 + j)
            v[:, :2] += rs.uniform(-0.012, 0.012, 2) * j
            parts.append(colored("onion_red", v, f, tm("veg"), col, sub=1))
        out.append(kit.join(parts, "onion_red"))
    return out


def t_onion(rs):
    out = []
    for k in range(4):
        R = rs.uniform(0.075, 0.125)
        arc = np.radians(rs.uniform(130, 230))
        v, f, col = _ring(R, 0.0115, 1.5, C(1.0, 0.97, 0.84), C(0.99, 0.93, 0.74), 520 + k, nmaj=18, arc=arc, wob=0.08)
        v[:, 0] -= R * 0.6
        out.append(colored("onion", v, f, tm("veg"), col, sub=1))
    return out


def t_chilli(rs):
    out = []
    for k in range(3):
        R = rs.uniform(0.034, 0.045)
        v, f, col = _ring(R, 0.013, 1.2, C(0.82, 0.05, 0.04), C(0.95, 0.36, 0.20), 530 + k, nmaj=16, wob=0.08)
        out.append(colored("chilli", v, f, tm("gloss"), col, sub=1))
    return out


def t_olive(rs):
    out = []
    for k in range(3):
        R = rs.uniform(0.046, 0.056)
        v, f, col = _ring(R, 0.026, 0.9, C(0.05, 0.03, 0.06), C(0.16, 0.10, 0.14), 540 + k, nmaj=18, wob=0.05)
        out.append(colored("olive", v, f, tm("gloss"), col, sub=1))
    return out


def t_bellpepper(rs):
    out = []
    cols = [(C(0.80, 0.07, 0.05), C(0.94, 0.30, 0.2)), (C(1.0, 0.72, 0.06), C(1.0, 0.88, 0.4)),
            (C(0.20, 0.52, 0.10), C(0.45, 0.72, 0.25)), (C(0.80, 0.07, 0.05), C(0.94, 0.30, 0.2))]
    for k, (co, ci) in enumerate(cols):
        R = rs.uniform(0.13, 0.19)
        arc = np.radians(rs.uniform(85, 130))
        v, f, col = _ring(R, 0.019, 0.62, co, ci, 560 + k, nmaj=14, arc=arc, wob=0.05)
        v[:, 0] -= R * 0.85
        out.append(colored("bellpepper", v, f, tm("veg"), col, sub=2))
    return out


def t_oscypek(rs):
    out = []
    for k in range(3):
        ol = wobble(40, rx=0.175 * rs.uniform(0.92, 1.08), ry=0.105 * rs.uniform(0.92, 1.08), amp=0.02, seed=600 + k,
                    lobes=(16, 0.022))

        def cf(v, t):
            return mixc(C(1.0, 0.80, 0.36), C(0.72, 0.38, 0.10), smoothstep(0.74, 0.96, t))

        def zf(v, t):
            return 0.010 * (1 - t ** 2)

        out.append(slab("oscypek", ol, 0.030, tm("oscypek"), rings=4, zfun=zf, colfun=cf))
    return out


def t_bacon(rs):
    out = []
    for k in range(4):
        m = 18
        u = np.linspace(0, 1, m)
        L = 0.36 * rs.uniform(0.85, 1.1)
        curv = rs.uniform(-0.35, 0.35)
        x = (u - 0.5) * L
        y = curv * L * (u - 0.5) ** 2 + 0.012 * np.sin(u * 9 + k)
        w = np.full(m, 0.047) * (1 + 0.10 * np.sin(u * 12 + k * 2))
        ph = rs.uniform(0, 6)
        nw = rs.uniform(3.2, 4.6)

        def zf(U, V, X, Y, ph=ph, nw=nw):
            return 0.016 * np.sin(U * 2 * np.pi * nw + ph + V * 0.6) + 0.016

        def cf(U, V, ph=ph):
            vv = V + 0.16 * np.sin(U * 9 + ph)
            fat = np.exp(-((vv + 0.55) / 0.2) ** 2) + np.exp(-((vv - 0.42) / 0.16) ** 2)
            c = mixc(C(0.74, 0.16, 0.11), C(1.0, 0.84, 0.70), fat)
            edge = smoothstep(0.8, 1.0, np.abs(V))
            return c * (1 - 0.35 * edge)[:, None]

        out.append(ribbon("bacon", np.stack([x, y], 1), w, tm("meat"), nv=9, zfun=zf, colfun=cf, thick=0.012))
    return out


def t_pickle(rs):
    out = []
    for k in range(3):
        n = 32
        ol = wobble(n, 0.088 * rs.uniform(0.92, 1.08), amp=0.02, seed=700 + k, lobes=(16, 0.035))

        def cf(v, t, n=n):
            c = mixc(C(0.86, 0.88, 0.50), C(0.66, 0.76, 0.28), smoothstep(0.25, 0.7, t))
            skin = smoothstep(0.84, 0.96, t)
            c = c * (1 - skin[:, None]) + C(0.22, 0.40, 0.10)[None] * skin[:, None]
            idx = np.arange(len(v)) - 1
            seed_m = (np.abs(t - 0.5) < 0.05) & ((idx % n) % 4 == 0)
            c[seed_m] = C(0.96, 0.95, 0.72)
            return c

        out.append(slab("pickle", ol, 0.022, tm("veg"), rings=6, colfun=cf, zfun=lambda v, t: 0.004 * (1 - t ** 2)))
    return out


def t_pool(rs, colr, colr2, r=0.12, h=0.04, name="pool", seedb=800, matk="white"):
    out = []
    for k in range(3):
        ol = wobble(24, r * rs.uniform(0.85, 1.15), amp=0.16, freq=2.2, seed=seedb + k)

        def zf(v, t):
            return h * (1 - t ** 2.4) ** 0.6 + 0.004 * fbm(v, seedb + 9 + k, 16.0, 2)

        def cf(v, t):
            return mixc(colr, colr2, smoothstep(0.5, 1.0, t))

        out.append(slab(name, ol, 0.012, tm(matk), rings=5, zfun=zf, colfun=cf, power=0.8))
    return out


def t_mozz_blob(rs):
    return t_pool(rs, C(1.0, 0.99, 0.95), C(0.99, 0.95, 0.84), r=0.125, h=0.045, name="mozz", seedb=800)


def t_mozz_round(rs):
    return t_pool(rs, C(1.0, 0.99, 0.96), C(0.99, 0.96, 0.86), r=0.135, h=0.040, name="mozzr", seedb=820)


def t_yellow_pool(rs):
    return t_pool(rs, C(1.0, 0.70, 0.12), C(0.98, 0.56, 0.08), r=0.12, h=0.035, name="yellow", seedb=840, matk="soft")


def t_mascarpone(rs):
    out = []
    for k in range(3):
        r = 0.095 * rs.uniform(0.9, 1.12)
        ol = wobble(22, r, amp=0.10, freq=2.0, seed=860 + k)

        def zf(v, t, r=r, k=k):
            ang = np.arctan2(v[:, 1], v[:, 0])
            swirl = 0.008 * np.sin(ang * 2 + t * 9 + k) * (1 - t)
            return 0.075 * (1 - t ** 2.2) ** 0.55 + swirl + 0.02 * np.exp(-(t / 0.25) ** 2)

        out.append(slab("mascarpone", ol, 0.012, tm("white"), rings=6, zfun=zf, power=0.8, base=C(1.0, 0.995, 0.97)))
    return out


def t_blue(rs):
    out = []
    for k in range(4):
        v, f = kit.blob(0.062 * rs.uniform(0.8, 1.2), (1, rs.uniform(0.7, 1.0), 0.62), noise=0.30, freq=1.8,
                        seed=900 + k, nu=12, nv=8)
        v[:, 2] += 0.028
        out.append(colored("blue", v, f, tm("bluecheese"), C(0.97, 0.95, 0.84), sub=1))
    return out


def t_flake(rs, colr, size=0.014, name="flake", seedb=950):
    out = []
    for k in range(4):
        ol = wobble(7, rx=size * rs.uniform(0.8, 1.4), ry=size * rs.uniform(0.6, 1.0), amp=0.3, freq=3.0, seed=seedb + k)

        def zf(v, t):
            return 0.5 * size * np.sin(v[:, 0] / size * 1.3 + k) * t

        c = colr * rs.uniform(0.8, 1.2)
        out.append(slab(name, ol, size * 0.25, tm("leaf"), rings=1, zfun=zf, sub=1, base=c))
    return out


def t_oregano(rs):
    return t_flake(rs, C(0.30, 0.40, 0.14), 0.013, "oregano", 950)


def t_parsley(rs):
    return t_flake(rs, C(0.20, 0.56, 0.12), 0.020, "parsley", 960)


def t_chives(rs):
    out = []
    for k in range(3):
        L = 0.040 * rs.uniform(0.8, 1.3)
        sp = np.array([(-L / 2, 0, 0.008), (0, 0, 0.008), (L / 2, 0, 0.008)])
        v, f = kit.tube(sp, 0.0085, nseg=6)
        out.append(colored("chive", v, f, tm("leaf"), C(0.26, 0.60, 0.12) * rs.uniform(0.85, 1.15), sub=1))
    return out


def t_pistachio(rs):
    out = []
    for k in range(5):
        v, f = kit.blob(0.027 * rs.uniform(0.7, 1.35), (1.25, rs.uniform(0.6, 0.9), 0.55), noise=0.5, freq=2.6,
                        seed=970 + k, nu=8, nv=6)
        v[:, 2] += 0.014
        c = [C(0.66, 0.80, 0.22), C(0.78, 0.86, 0.36), C(0.54, 0.72, 0.16), C(0.60, 0.36, 0.34), C(0.70, 0.82, 0.26)][k]
        out.append(colored("pistachio", v, f, tm("veg"), c, sub=1))
    return out


def t_corn(rs):
    out = []
    for k in range(3):
        v, f = kit.blob(0.034 * rs.uniform(0.9, 1.15), (1.0, 0.8, 0.62), noise=0.12, freq=1.5, seed=980 + k, nu=10, nv=6)
        v[:, 0] *= 1 + 0.35 * (v[:, 1] / 0.034)  # kernel shape (wedge)
        v[:, 2] += 0.018
        c = mixc(C(1.0, 0.78, 0.08), C(1.0, 0.90, 0.42), smoothstep(-0.01, 0.02, -v[:, 1]))
        out.append(colored("corn", v, f, tm("veg"), c, sub=1))
    return out


def t_cranberry(rs):
    out = []
    for k in range(3):
        v, f = kit.blob(0.040 * rs.uniform(0.9, 1.12), (1, 0.95, 0.85), noise=0.08, freq=1.5, seed=990 + k, nu=12, nv=8)
        v[:, 2] += 0.032
        out.append(colored("cranberry", v, f, tm("gloss"), C(0.52, 0.02, 0.07), sub=1))
    return out


def t_broccoli(rs):
    out = []
    for k in range(3):
        parts = []
        sv, sf = kit.tube(np.array([(0, 0, 0.0), (0, 0, 0.03), (0.0, 0, 0.055)]), [0.035, 0.03, 0.04], nseg=8)
        parts.append(colored("stalk", sv, sf, tm("veg"), C(0.62, 0.76, 0.34), sub=1))
        nb = 11
        for j in range(nb):
            if j == 0:
                px, py, pz, rr = 0, 0, 0.085, 0.052
            else:
                a = 2 * np.pi * j / (nb - 1) + rs.uniform(-0.2, 0.2)
                d = 0.068 * rs.uniform(0.85, 1.1)
                px, py, pz, rr = d * np.cos(a), d * np.sin(a), 0.058 + rs.uniform(-0.006, 0.01), 0.042 * rs.uniform(0.85, 1.15)
            v, f = kit.blob(rr, (1, 1, 0.9), noise=0.22, freq=4.5, seed=1000 + k * 20 + j, nu=12, nv=8)
            v += np.array([px, py, pz])
            g = C(0.13, 0.42, 0.10) * rs.uniform(0.85, 1.25)
            col = mixc(g * 0.7, g * 1.25, smoothstep(pz - rr * 0.3, pz + rr, v[:, 2]))
            parts.append(colored("floret", v, f, tm("crumb"), col, sub=1))
        out.append(kit.join(parts, "broccoli"))
    return out


def t_sausage(rs):
    out = []
    for k in range(3):
        ol = wobble(26, rx=0.105 * rs.uniform(0.95, 1.1), ry=0.095 * rs.uniform(0.92, 1.05), amp=0.02, seed=1100 + k)

        def cf(v, t):
            return mixc(C(0.90, 0.52, 0.44), C(0.52, 0.17, 0.08), smoothstep(0.80, 0.97, t))

        out.append(slab("sausage", ol, 0.036, tm("sausage"), rings=4, colfun=cf,
                        zfun=lambda v, t: 0.012 * (1 - t ** 2)))
    return out


def _tomato_face(v, t, n, chambers, ph, core=0.26):
    ang = np.arctan2(v[:, 1], v[:, 0])
    c = np.tile(C(0.84, 0.11, 0.08), (len(v), 1))
    ch = smoothstep(core, core + 0.12, t) * (1 - smoothstep(0.70, 0.82, t)) * smoothstep(-0.15, 0.35, np.sin(chambers * ang + ph))
    c = c * (1 - ch[:, None]) + C(0.95, 0.36, 0.12)[None] * ch[:, None]
    idx = np.arange(len(v)) - 1
    seeds = (ch > 0.6) & ((idx % n) % 2 == 0) & (np.abs(t - 0.55) < 0.14)
    c[seeds] = C(1.0, 0.86, 0.50)
    skin = smoothstep(0.86, 0.97, t)
    c = c * (1 - skin[:, None]) + C(0.68, 0.04, 0.04)[None] * skin[:, None]
    cc = smoothstep(core, core - 0.14, t)
    c = c * (1 - cc[:, None]) + C(0.93, 0.34, 0.26)[None] * cc[:, None]
    return c


def t_tomato(rs):
    out = []
    for k in range(3):
        n = 36
        ol = wobble(n, 0.145 * rs.uniform(0.92, 1.06), amp=0.03, seed=1200 + k)
        ch = [4, 5, 3][k]
        ph = rs.uniform(0, 6)
        out.append(slab("tomato", ol, 0.022, tm("veg"), rings=7, colfun=lambda v, t, ch=ch, ph=ph: _tomato_face(v, t, n, ch, ph),
                        zfun=lambda v, t: 0.004 * (1 - t ** 2)))
    return out


def t_cherry(rs):
    out = []
    for k in range(4):
        n = 24
        r = 0.082 * rs.uniform(0.92, 1.1)
        ol = wobble(n, r, amp=0.02, seed=1250 + k)
        if k < 3:  # cut side up
            ph = rs.uniform(0, 6)
            o = slab("cherry", ol, 0.040, tm("veg"), rings=6,
                     colfun=lambda v, t, ph=ph: _tomato_face(v, t, n, 2, ph, core=0.16),
                     zfun=lambda v, t: 0.003 * (1 - t ** 2))
        else:      # dome side up
            o = slab("cherry", ol, 0.012, tm("gloss"), rings=6, power=0.75,
                     colfun=lambda v, t: mixc(C(0.92, 0.12, 0.06), C(0.76, 0.05, 0.04), t),
                     zfun=lambda v, t, r=r: 0.80 * r * np.sqrt(np.clip(1 - t ** 2, 0, 1)))
        out.append(o)
    return out


def t_sundried(rs):
    out = []
    for k in range(3):
        ol = wobble(18, rx=0.105 * rs.uniform(0.9, 1.1), ry=0.058 * rs.uniform(0.9, 1.1), amp=0.14, freq=2.5, seed=1280 + k)

        def zf(v, t):
            return 0.016 * (1 - t ** 2) + 0.010 * np.sin(v[:, 0] * 90 + v[:, 1] * 40 + k) * (1 - t)

        def cf(v, t):
            return mixc(C(0.62, 0.07, 0.04), C(0.40, 0.03, 0.03), smoothstep(0.4, 1.0, t)) * \
                (1 + 0.15 * np.sin(v[:, 0] * 90 + v[:, 1] * 40 + k))[:, None]

        out.append(slab("sundried", ol, 0.018, tm("veg"), rings=4, zfun=zf, colfun=cf))
    return out


def t_camembert(rs):
    out = []
    for k in range(3):
        span = np.radians(rs.uniform(52, 66))
        R = 0.25 * rs.uniform(0.92, 1.08)
        pts = [(0.0, 0.0), (0.5 * R * np.cos(-span / 2), 0.5 * R * np.sin(-span / 2))]
        pts += [(R * np.cos(a), R * np.sin(a)) for a in np.linspace(-span / 2, span / 2, 5)]
        pts += [(0.5 * R * np.cos(span / 2), 0.5 * R * np.sin(span / 2))]
        ol = np.array(pts)
        ctr = ol.mean(0)
        ol = kit.resample_closed(ol - ctr, 26)

        def cf(v, t):
            return mixc(C(1.0, 0.88, 0.56), C(1.0, 0.99, 0.95), smoothstep(0.62, 0.80, t))

        def zf(v, t):
            return 0.012 * (1 - t ** 2) + 0.004 * fbm(v, 1300 + k, 14.0, 1)

        out.append(slab("camembert", ol, 0.050, tm("soft"), rings=5, zfun=zf, colfun=cf))
    return out


def t_shrimp(rs):
    out = []
    for k in range(3):
        m = 26
        u = np.linspace(0, 1, m)
        arc = np.radians(rs.uniform(235, 275))
        R = 0.078 * rs.uniform(0.92, 1.1)
        a = u * arc
        Rr = R * (1 + 0.25 * u)  # a slightly opening spiral
        sp = np.stack([Rr * np.cos(a), Rr * np.sin(a), np.full(m, 0.036)], 1)
        seg = np.abs(np.sin(u * np.pi * 7.0))
        rad = 0.040 * np.interp(u, [0, 0.08, 0.45, 0.85, 1.0], [0.55, 1.0, 0.95, 0.55, 0.22]) * (0.90 + 0.14 * seg)
        v, f = kit.tube(sp, rad, nseg=10, squash=0.9)
        uu = np.repeat(u, 10)
        uu = np.concatenate([uu, [0, 1]])
        band = np.abs(np.sin(uu * np.pi * 7.0))
        col = mixc(C(1.0, 0.50, 0.36), C(1.0, 0.78, 0.68), band)
        top = smoothstep(0.036, 0.07, v[:, 2])
        col = col * (1 - 0.0 * top)[:, None]
        body = colored("shrimp", v, f, tm("veg"), col, sub=1)
        # tail fan
        end = sp[-1]
        d = sp[-1] - sp[-3]
        d /= np.linalg.norm(d)
        parts = [body]
        for sgn in (-1, 1):
            ang = np.arctan2(d[1], d[0]) + sgn * 0.45
            ol = wobble(10, rx=0.036, ry=0.016, amp=0.05, seed=1400 + k)
            ol[:, 0] += 0.030
            ca, sa = np.cos(ang), np.sin(ang)
            ol = np.stack([ol[:, 0] * ca - ol[:, 1] * sa, ol[:, 0] * sa + ol[:, 1] * ca], 1) + end[:2]
            t = slab("tail", ol, 0.010, tm("veg"), rings=2, base=C(0.96, 0.30, 0.16), sub=1,
                     zfun=lambda v, t: np.full(len(v), 0.024))
            parts.append(t)
        o = kit.join(parts, "shrimp")
        me = o.data
        co = np.empty(len(me.vertices) * 3, dtype=np.float32)
        me.vertices.foreach_get("co", co)
        co = co.reshape(-1, 3)
        co[:, :2] -= co[:, :2].mean(0)
        me.vertices.foreach_set("co", co.reshape(-1))
        out.append(o)
    return out


def _chunks(rs, n, size, colr, colr2, mat, name, seedb, squash=0.6, noise=0.3, spread=0.05, elong=1.6):
    out = []
    for k in range(3):
        parts = []
        for j in range(n):
            v, f = kit.blob(size * rs.uniform(0.75, 1.25), (elong * rs.uniform(0.8, 1.2), 1, squash), noise=noise,
                            freq=2.0, seed=seedb + k * 10 + j, nu=10, nv=6)
            a = rs.uniform(0, 2 * np.pi)
            ca, sa = np.cos(a), np.sin(a)
            v = np.stack([v[:, 0] * ca - v[:, 1] * sa, v[:, 0] * sa + v[:, 1] * ca, v[:, 2]], 1)
            off = rs.uniform(-spread, spread, 2) if n > 1 else np.zeros(2)
            v[:, :2] += off
            v[:, 2] += size * squash * 0.9 + (0.012 * j if n > 1 else 0)
            w = rs.uniform(0, 1)
            col = mixc(colr, colr2, np.clip(w + 0.5 * fbm(v, seedb + j, 30.0, 1), 0, 1))
            parts.append(colored(name, v, f, mat, col, sub=1))
        out.append(kit.join(parts, name) if len(parts) > 1 else parts[0])
    return out


def t_tuna(rs):
    out = []
    for k in range(3):
        parts = []
        for j in range(4):
            ol = wobble(12, rx=0.060 * rs.uniform(0.7, 1.2), ry=0.036 * rs.uniform(0.7, 1.2), amp=0.25, freq=2.6,
                        seed=1500 + k * 7 + j)
            a = rs.uniform(0, np.pi)
            ca, sa = np.cos(a), np.sin(a)
            off = rs.uniform(-0.04, 0.04, 2)
            ol = np.stack([ol[:, 0] * ca - ol[:, 1] * sa, ol[:, 0] * sa + ol[:, 1] * ca], 1) + off
            zb = 0.012 * j
            base = mixc(C(0.93, 0.74, 0.62), C(0.78, 0.56, 0.46), np.array([rs.uniform(0, 1)]))[0]

            def cf(v, t, base=base, a=a):
                fib = np.sin((v[:, 0] * np.cos(a) + v[:, 1] * np.sin(a)) * 260)
                return base[None] * (1 + 0.10 * fib)[:, None] * (1 - 0.18 * smoothstep(0.6, 1.0, t))[:, None]

            def zf(v, t, zb=zb, j=j):
                return zb + 0.010 * (1 - t ** 2) + 0.006 * fbm(v, 1510 + j, 30.0, 1)

            parts.append(slab("tuna", ol, 0.016, tm("matte"), rings=3, zfun=zf, colfun=cf, sub=1))
        out.append(kit.join(parts, "tuna"))
    return out


def t_chicken(rs, spicy=False):
    out = []
    for k in range(4):
        n = 16
        a = np.linspace(0, 2 * np.pi, n, endpoint=False)
        rx, ry = 0.085 * rs.uniform(0.85, 1.2), 0.052 * rs.uniform(0.85, 1.15)
        e = 2.8
        ol = np.stack([rx * np.sign(np.cos(a)) * np.abs(np.cos(a)) ** (2 / e),
                       ry * np.sign(np.sin(a)) * np.abs(np.sin(a)) ** (2 / e)], 1)
        ol *= (1 + 0.16 * fbm(ol * 12, 1520 + k, 1.0, 2))[:, None]
        if spicy:
            pale, brown, mark = C(0.93, 0.46, 0.20), C(0.78, 0.22, 0.08), C(0.45, 0.10, 0.05)
        else:
            pale, brown, mark = C(1.0, 0.90, 0.70), C(0.93, 0.66, 0.32), C(0.50, 0.28, 0.12)

        def cf(v, t, k=k):
            w = np.clip(0.5 + 0.9 * fbm(v, 1530 + k, 22.0, 2) + 0.5 * smoothstep(0.5, 1.0, t), 0, 1)
            c = mixc(pale, brown, w)
            g = smoothstep(0.55, 0.95, np.sin(v[:, 0] * 95 + k)) * (1 - smoothstep(0.75, 0.95, t))
            return c * (1 - 0.75 * g[:, None]) + mark[None] * 0.75 * g[:, None]

        def zf(v, t, k=k):
            return 0.018 * (1 - t ** 2) + 0.008 * fbm(v, 1535 + k, 18.0, 2)

        out.append(slab("chicken", ol, 0.040, tm("meat"), rings=4, zfun=zf, colfun=cf))
    return out


def t_chicken_spicy(rs):
    return t_chicken(rs, spicy=True)


def t_pear(rs):
    out = []
    for k in range(3):
        pts = [(0.0, 1.0), (0.22, 0.86), (0.30, 0.52), (0.50, 0.10), (0.62, -0.38), (0.48, -0.82), (0.0, -1.0),
               (-0.48, -0.82), (-0.62, -0.38), (-0.50, 0.10), (-0.30, 0.52), (-0.22, 0.86)]
        ol = kit.resample_closed(np.array(pts)[::-1], 30) * 0.13 * rs.uniform(0.9, 1.1)

        def cf(v, t):
            c = mixc(C(1.0, 0.97, 0.80), C(0.98, 0.90, 0.60), smoothstep(0.3, 0.85, t))
            skin = smoothstep(0.86, 0.97, t)
            c = c * (1 - skin[:, None]) + C(0.70, 0.72, 0.22)[None] * skin[:, None]
            core = np.exp(-((v[:, 0] / 0.016) ** 2 + ((v[:, 1] + 0.035) / 0.03) ** 2))
            return c * (1 - core[:, None]) + C(0.86, 0.72, 0.42)[None] * core[:, None]

        out.append(slab("pear", ol, 0.020, tm("veg"), rings=5, colfun=cf, center=(0, -0.02),
                        zfun=lambda v, t: 0.006 * (1 - t ** 2)))
    return out


def t_egg(rs):
    ol = wobble(40, 0.27, amp=0.12, freq=2.0, seed=1600)

    def zf(v, t):
        return 0.018 * (1 - t ** 2.5) + 0.004 * fbm(v, 1601, 9.0, 2)

    def cf(v, t):
        return mixc(C(1.0, 0.99, 0.96), C(0.98, 0.93, 0.80), smoothstep(0.82, 1.0, t))

    white = slab("eggwhite", ol, 0.014, tm("white"), rings=6, zfun=zf, colfun=cf)
    prof = np.array([(0.001, 0.070), (0.05, 0.068), (0.085, 0.056), (0.105, 0.036), (0.11, 0.020), (0.07, 0.012),
                     (0.001, 0.012)])
    v, f = kit.lathe(prof, 24)
    v[:, :2] += np.array([0.02, -0.015])
    yolk = colored("yolk", v, f, tm("gloss"), C(1.0, 0.62, 0.05), sub=2)
    return [kit.join([white, yolk], "egg")]


def t_burrata(rs):
    """Burrata torn open in the middle: a white pouch with a ragged opening and a creamy inside."""
    R = 0.25
    v, f = kit.sphere(1.0, 40, 20)
    ang = np.arctan2(v[:, 1], v[:, 0])
    # polar outline of the tear (an irregular star)
    edge = np.radians(34 + 13 * np.sin(ang * 5 + 0.7) + 7 * np.sin(ang * 9 + 2.0) + 6 * np.sin(ang * 2 + 1.0))
    pol = np.arccos(np.clip(v[:, 2], -1, 1))
    keepv = pol > edge
    vv = v * (1 + 0.05 * fbm(v * 1.6, 1700, 1.0, 2))[:, None]
    vv = vv * np.array([R, R, R * 0.60])
    vv[:, 2] += R * 0.50
    # flaps at the opening curl slightly outwards and up
    lip = smoothstep(np.radians(30), 0.0, pol - edge)
    vv[:, 0] *= 1 + 0.10 * lip
    vv[:, 1] *= 1 + 0.10 * lip
    vv[:, 2] += 0.022 * lip
    idx = -np.ones(len(v), dtype=int)
    idx[keepv] = np.arange(keepv.sum())
    faces = [tuple(idx[i] for i in fc) for fc in f if all(keepv[i] for i in fc)]
    skin = kit.new_mesh_obj("burrata_skin", vv[keepv], faces, mats=tm("white"),
                            colors=np.tile(C(1.0, 0.995, 0.97), (int(keepv.sum()), 1)))
    kit.solidify(skin, 0.014, offset=-1.0)
    kit.subsurf(skin, 2)
    # creamy inside (stracciatella): merging metaball curds
    mb = bpy.data.metaballs.new("CurdMB")
    mb.resolution = 0.012
    mb.render_resolution = 0.012
    rs2 = np.random.RandomState(1701)
    for j in range(22):
        a, d = rs2.uniform(0, 2 * np.pi), 0.118 * np.sqrt(rs2.uniform(0, 1))
        el = mb.elements.new(type="BALL")
        el.radius = rs2.uniform(0.05, 0.075)
        el.co = (d * np.cos(a), d * np.sin(a), R * 0.92 + rs2.uniform(-0.01, 0.014) - 0.22 * d)
    for j in range(7):  # cream running out
        a = 0.5 + j * 0.10 + rs2.uniform(-0.05, 0.05)
        d = 0.12 + 0.028 * j
        el = mb.elements.new(type="BALL")
        el.radius = 0.062 - 0.003 * j
        el.co = (d * np.cos(a), d * np.sin(a), max(0.035, R * 0.86 - 1.05 * (d - 0.10)))
    mo = bpy.data.objects.new("CurdMB", mb)
    kit.link(mo)
    bpy.context.view_layer.update()
    curd = kit.bake(mo)
    curd.data.shade_smooth()
    kit.set_colors(curd.data, np.tile(C(1.0, 0.96, 0.84), (len(curd.data.vertices), 1)))
    curd.data.materials.append(tm("cream_gloss"))
    return [kit.join([skin, curd], "burrata")]


def t_rocket(rs):
    out = []
    for k in range(4):
        m = 20
        u = np.linspace(0, 1, m)
        L = 0.31 * rs.uniform(0.85, 1.12)
        curv = rs.uniform(-0.5, 0.5)
        x = (u - 0.5) * L
        y = curv * L * (u - 0.5) ** 2
        lob = np.abs(np.sin(np.pi * 2.5 * np.clip((u - 0.22) / 0.78, 0, 1) + 0.2)) ** 1.2
        w = 0.062 * (0.25 + 0.75 * lob) * smoothstep(0.14, 0.32, u) * (1 - smoothstep(0.86, 1.0, u)) ** 0.5 * (0.55 + 0.6 * u)
        w = np.maximum(w, 0.0065)
        ph = rs.uniform(0, 6)
        lift = rs.uniform(0.02, 0.05)

        def zf(U, V, X, Y, ph=ph, lift=lift):
            return lift * np.sin(np.pi * U) + 0.012 * np.sin(U * 9 + ph) + 0.010 * V ** 2 * np.sin(U * 12 + ph) + 0.004

        def cf(U, V):
            g = mixc(C(0.13, 0.42, 0.08), C(0.26, 0.60, 0.14), 1 - np.abs(V))
            rib = np.exp(-(V / 0.2) ** 2)
            stem = (U < 0.2)
            g = g * (1 - 0.6 * rib[:, None]) + C(0.50, 0.74, 0.30)[None] * 0.6 * rib[:, None]
            g[stem] = C(0.50, 0.74, 0.30)
            return g

        out.append(ribbon("rocket", np.stack([x, y], 1), w, tm("leaf"), nv=5, zfun=zf, colfun=cf, thick=0.005))
    return out


TOPPINGS = {
    "basil": dict(fn=t_basil, fr=0.13, sink=0.0, tilt=4, lift=0.004),
    "ham": dict(fn=t_ham, fr=0.105, sink=0.006, tilt=5),
    "mushroom": dict(fn=t_mushroom, fr=0.11, sink=0.004, tilt=6),
    "porcini": dict(fn=t_porcini, fr=0.13, sink=0.004, tilt=6),
    "pineapple": dict(fn=t_pineapple, fr=0.085, sink=0.012, tilt=8),
    "salami": dict(fn=t_salami, fr=0.135, sink=0.004, tilt=4),
    "salami_spicy": dict(fn=t_salami_spicy, fr=0.135, sink=0.004, tilt=4),
    "pepper": dict(fn=t_pepper, fr=0.13, sink=0.006, tilt=4),
    "pepper_red": dict(fn=t_pepper_red, fr=0.13, sink=0.006, tilt=4),
    "onion_red": dict(fn=t_onion_red, fr=0.12, sink=0.004, tilt=6),
    "onion": dict(fn=t_onion, fr=0.07, sink=0.004, tilt=6),
    "chilli": dict(fn=t_chilli, fr=0.045, sink=0.004, tilt=10),
    "olive": dict(fn=t_olive, fr=0.07, sink=0.006, tilt=10),
    "bellpepper": dict(fn=t_bellpepper, fr=0.10, sink=0.004, tilt=5),
    "oscypek": dict(fn=t_oscypek, fr=0.15, sink=0.006, tilt=4),
    "bacon": dict(fn=t_bacon, fr=0.14, sink=0.004, tilt=3),
    "pickle": dict(fn=t_pickle, fr=0.085, sink=0.004, tilt=6),
    "mozz_blob": dict(fn=t_mozz_blob, fr=0.125, sink=0.006, tilt=3),
    "mozz_round": dict(fn=t_mozz_round, fr=0.135, sink=0.006, tilt=3),
    "yellow_pool": dict(fn=t_yellow_pool, fr=0.12, sink=0.006, tilt=3),
    "mascarpone": dict(fn=t_mascarpone, fr=0.09, sink=0.004, tilt=4),
    "blue": dict(fn=t_blue, fr=0.06, sink=0.008, tilt=15),
    "oregano": dict(fn=t_oregano, fr=0.012, sink=0.0, tilt=20, garnish=True),
    "parsley": dict(fn=t_parsley, fr=0.018, sink=0.0, tilt=25, garnish=True),
    "chives": dict(fn=t_chives, fr=0.02, sink=0.0, tilt=8, garnish=True),
    "pistachio": dict(fn=t_pistachio, fr=0.03, sink=0.002, tilt=25, garnish=True),
    "corn": dict(fn=t_corn, fr=0.036, sink=0.004, tilt=15, garnish=True),
    "cranberry": dict(fn=t_cranberry, fr=0.045, sink=0.008, tilt=20),
    "broccoli": dict(fn=t_broccoli, fr=0.11, sink=0.012, tilt=10),
    "sausage": dict(fn=t_sausage, fr=0.105, sink=0.006, tilt=5),
    "tomato": dict(fn=t_tomato, fr=0.14, sink=0.004, tilt=3),
    "cherry": dict(fn=t_cherry, fr=0.085, sink=0.010, tilt=6),
    "sundried": dict(fn=t_sundried, fr=0.09, sink=0.004, tilt=6),
    "camembert": dict(fn=t_camembert, fr=0.12, sink=0.008, tilt=4),
    "shrimp": dict(fn=t_shrimp, fr=0.12, sink=0.006, tilt=5),
    "tuna": dict(fn=t_tuna, fr=0.085, sink=0.006, tilt=8),
    "chicken": dict(fn=t_chicken, fr=0.085, sink=0.006, tilt=8),
    "chicken_spicy": dict(fn=t_chicken_spicy, fr=0.085, sink=0.006, tilt=8),
    "pear": dict(fn=t_pear, fr=0.12, sink=0.004, tilt=4),
    "egg": dict(fn=t_egg, fr=0.27, sink=0.004, tilt=0, center=True),
    "burrata": dict(fn=t_burrata, fr=0.27, sink=0.02, tilt=0, center=True),
    "rocket": dict(fn=t_rocket, fr=0.12, sink=0.0, tilt=10, lift=0.004, top=True),
    "parma": dict(fn=None, fr=0.20),
}


# ----------------------------------------------------------------------------
# topping placement
# ----------------------------------------------------------------------------
class Scatter:
    def __init__(self, seed, parent, rmax=0.70):
        self.rs = np.random.RandomState(seed)
        self.parent = parent
        self.placed = []
        self.top_placed = []
        self.rmax = rmax
        self.cache = {}
        self.refresh()

    def refresh(self):
        bpy.context.view_layer.update()
        self.dg = bpy.context.evaluated_depsgraph_get()

    def variants(self, name):
        if name not in self.cache:
            vs = TOPPINGS[name]["fn"](np.random.RandomState(slug_seed(name) % 9973))
            bpy.context.view_layer.update()
            vs = [kit.bake(o) for o in vs]
            for o in vs:
                for c in list(o.users_collection):
                    c.objects.unlink(o)
            self.cache[name] = vs
            self.refresh()
        return self.cache[name]

    def height(self, x, y):
        hit, loc, nrm, idx, obj, mat = bpy.context.scene.ray_cast(self.dg, Vector((x, y, 3.0)), Vector((0, 0, -1)))
        return loc.z if hit else ZC

    def heights(self, x, y, fr, k=6, f=0.6):
        hs = [self.height(x, y)]
        for i in range(k):
            a = 2 * np.pi * i / k
            hs.append(self.height(x + f * fr * math.cos(a), y + f * fr * math.sin(a)))
        return hs

    def pick(self, fr, rmax, rmin=0.0, sep=0.9, cands=30):
        rs = self.rs
        best, bestd = None, -1e9
        for _ in range(cands):
            a = rs.uniform(0, 2 * np.pi)
            r = math.sqrt(rs.uniform((rmin / rmax) ** 2, 1)) * rmax
            x, y = r * math.cos(a), r * math.sin(a)
            d = 1.0 + rs.uniform(0, 0.02)
            for (px, py, pr) in self.placed:
                d = min(d, math.hypot(x - px, y - py) - (fr + pr) * sep)
            if d > bestd:
                best, bestd = (x, y), d
        self.placed.append((best[0], best[1], fr))
        return best

    def put(self, name, n, scale=(0.92, 1.12), rmax=None, rmin=0.0, sep=0.9, **over):
        spec = dict(TOPPINGS[name])
        spec.update(over)
        vs = self.variants(name)
        self.refresh()
        rs = self.rs
        fr = spec["fr"]
        rmax = rmax if rmax is not None else self.rmax - 0.45 * fr
        objs = []
        for i in range(n):
            if spec.get("center"):
                x, y = rs.uniform(-0.03, 0.03, 2)
                self.placed.append((x, y, fr))
            elif spec.get("top"):
                keep = self.placed
                self.placed = self.top_placed
                x, y = self.pick(fr, rmax, rmin, 0.8)
                self.placed = keep
            elif spec.get("garnish"):
                a = rs.uniform(0, 2 * np.pi)
                r = math.sqrt(rs.uniform(0, 1)) * rmax
                x, y = r * math.cos(a), r * math.sin(a)
            else:
                x, y = self.pick(fr, rmax, rmin, sep)
            hs = self.heights(x, y, fr) if not spec.get("garnish") else [self.height(x, y)]
            z = float(np.percentile(hs, 72)) - spec.get("sink", 0.0) + spec.get("lift", 0.0)
            tilt = spec.get("tilt", 5)
            rot = (math.radians(rs.uniform(-tilt, tilt)), math.radians(rs.uniform(-tilt, tilt)), rs.uniform(0, 2 * np.pi))
            o = kit.instance(vs[rs.randint(len(vs))], (x, y, z), rot, rs.uniform(*scale), self.parent, name)
            objs.append(o)
        return objs

    def parma(self, n, rmin=0.0, rmax=0.56):
        """Thin, wavy slices of Parma ham draped over the surface."""
        self.refresh()
        rs = self.rs
        objs = []
        for i in range(n):
            x0, y0 = self.pick(0.19, rmax, rmin, sep=0.8)
            m = 26
            u = np.linspace(0, 1, m)
            L = rs.uniform(0.40, 0.52)
            yaw = rs.uniform(0, 2 * np.pi)
            curv = rs.uniform(0.5, 1.3) * rs.choice([-1, 1])
            ph = rs.uniform(0, 6)
            lx = (u - 0.5) * L
            ly = curv * L * ((u - 0.5) ** 2 - 0.08) + 0.018 * np.sin(u * 11 + ph)
            ca, sa = math.cos(yaw), math.sin(yaw)
            sx = x0 + lx * ca - ly * sa
            sy = y0 + lx * sa + ly * ca
            rr = np.hypot(sx, sy)
            k = np.minimum(1.0, 0.70 / np.maximum(rr, 1e-6))
            sx, sy = sx * k, sy * k
            hz = np.array([max(self.heights(px, py, 0.07, k=4, f=1.0)) for px, py in zip(sx, sy)])
            for _ in range(4):
                hz = np.maximum(hz, np.convolve(np.pad(hz, 1, mode="edge"), [0.25, 0.5, 0.25], mode="valid"))
            w = 0.082 * rs.uniform(0.85, 1.15) * (0.50 + 0.50 * np.sin(np.pi * np.clip(u, 0.04, 0.96)) ** 0.45)
            w = w * (1 + 0.22 * np.sin(u * 17 + ph) * np.sin(u * 7 + 2 * ph))
            ph2, nw = rs.uniform(0, 6), rs.uniform(3.2, 4.6)

            def zf(U, V, X, Y, ph2=ph2, nw=nw):
                ruff = 0.026 * np.sin(U * 2 * np.pi * nw + ph2 + 2.2 * V) * (0.35 + 0.65 * np.abs(V))
                fold = 0.022 * np.cos(U * 2 * np.pi * nw * 0.6 + ph2) * (1 - V ** 2)
                return ruff + fold + 0.034

            def cf(U, V, ph2=ph2):
                vv = V + 0.22 * np.sin(U * 9 + ph2)
                marb = 0.5 + 0.5 * np.sin(U * 13 + V * 3 + 2 * np.sin(V * 2 + ph2))
                meat = mixc(C(0.76, 0.15, 0.20), C(0.90, 0.33, 0.35), marb)
                fat = np.clip(smoothstep(0.56, 0.78, vv), 0, 1)
                return meat * (1 - fat[:, None]) + C(1.0, 0.88, 0.84)[None] * fat[:, None]

            o = ribbon("parma", np.stack([sx, sy, hz], 1), w, tm("meat"), nv=9, zfun=zf, colfun=cf, thick=0.006)
            o.parent = self.parent
            objs.append(o)
        return objs


# ----------------------------------------------------------------------------
# recipes
# ----------------------------------------------------------------------------
# every topping: (name, count[, options]); order = stacking order (bottom first)
PIZZAS = {
    "margherita": dict(top=[("basil", 6, dict(sep=1.3))]),
    "capricciosa": dict(top=[("ham", 13), ("mushroom", 12)]),
    "hawajska": dict(sauce=None, top=[("ham", 13), ("pineapple", 15)]),
    "pepperoni": dict(top=[("salami", 11), ("onion_red", 6), ("pepper", 5)]),
    "zamkowa-1": dict(top=[("oscypek", 7), ("bacon", 7), ("pickle", 10), ("onion", 10)]),
    "roma": dict(top=[("ham", 8), ("salami", 7), ("mushroom", 8), ("bellpepper", 11)]),
    "serowa": dict(tone="gold", coverage=1.0, top=[("yellow_pool", 7), ("camembert", 6), ("mozz_blob", 7), ("blue", 16),
                                                   ("oregano", 110)]),
    "mafia": dict(top=[("bacon", 7), ("salami", 7), ("mushroom", 7), ("broccoli", 8), ("onion", 9)]),
    "zbojnicka": dict(top=[("tomato", 5), ("sausage", 9), ("bacon", 6), ("camembert", 5), ("onion", 9)]),
    "kapitanska": dict(top=[("tomato", 5), ("mushroom", 6), ("tuna", 8), ("shrimp", 8), ("olive", 11)]),
    "zamkowa-2": dict(top=[("ham", 9), ("porcini", 9), ("onion", 9), ("blue", 13), ("parsley", 90)]),
    "prosciutto": dict(top=[("mozz_round", 6), ("cherry", 9), ("parma", 6, dict(rmin=0.22, rmax=0.58)), ("rocket", 14)]),
    "verde": dict(sauce="pistachio", coverage=0.55, hole=0.22,
                  top=[("burrata", 1), ("parma", 6, dict(rmin=0.44, rmax=0.60)), ("pistachio", 60)]),
    "goralska": dict(top=[("oscypek", 7), ("bacon", 7), ("onion", 10), ("cranberry", 16), ("chives", 80)]),
    # --- the rest of the menu
    "fungi": dict(top=[("mushroom", 19)]),
    "wild-chicken": dict(top=[("chicken", 12), ("mushroom", 11), ("onion", 10)]),
    "mozzarella": dict(sauce="pink", top=[("mozz_round", 7), ("cherry", 9), ("rocket", 14)]),
    "mexicana": dict(top=[("tomato", 5), ("chicken_spicy", 12), ("onion", 10), ("chilli", 14)]),
    "vegetarian": dict(top=[("tomato", 5), ("mushroom", 8), ("broccoli", 7), ("onion", 9), ("corn", 34)]),
    "z-tunczykiem": dict(top=[("mushroom", 10), ("tuna", 11), ("onion", 11)]),
    "szefa-1": dict(sauce="garlic", top=[("sausage", 9), ("bacon", 6), ("chicken", 9), ("corn", 30), ("oregano", 90)]),
    "szefa-2": dict(top=[("egg", 1), ("ham", 7, dict(rmin=0.34)), ("chicken", 8, dict(rmin=0.34)),
                         ("broccoli", 6, dict(rmin=0.34)), ("bellpepper", 9, dict(rmin=0.34)),
                         ("onion", 8, dict(rmin=0.34))]),
    "pepperoni-2": dict(top=[("ham", 8), ("salami", 9), ("onion", 9), ("pepper_red", 5)]),
    "house": dict(top=[("ham", 8), ("salami", 8), ("bacon", 6), ("onion", 10)]),
    "z-gruszka": dict(top=[("pear", 8), ("sundried", 9), ("blue", 14), ("basil", 5, dict(top=True))]),
    "imprezka": dict(top=[("ham", 7), ("salami", 7), ("mushroom", 7), ("chicken", 7), ("bellpepper", 9), ("onion", 8),
                          ("corn", 30)]),
    "miesna": dict(top=[("salami", 8), ("ham", 8), ("bacon", 6), ("chicken", 8), ("oregano", 90)]),
    "perwersyjna": dict(top=[("chicken", 11), ("pineapple", 11), ("blue", 13), ("cranberry", 15)]),
    "swojska": dict(sauce="garlic", top=[("sausage", 10), ("bacon", 7), ("mushroom", 9), ("onion", 10)]),
    "kremowa-pikantna": dict(top=[("salami_spicy", 11), ("mascarpone", 8)]),
}
ORDER = list(PIZZAS)


def slug_seed(slug):
    return sum((i + 1) * ord(ch) for i, ch in enumerate(slug)) % 100000


def build_pizza(slug, seed=None):
    """Build a pizza from its recipe. Returns (root, layers)."""
    rec = PIZZAS[slug]
    seed = slug_seed(slug) if seed is None else seed
    sauce = rec.get("sauce", "tomato")
    root, L = build_base(seed, sauce=sauce, coverage=rec.get("coverage", 1.0), tone=rec.get("tone", "mozz"),
                         hole=rec.get("hole"))
    S = Scatter(seed + 5, L["toppings"])
    for item in rec["top"]:
        name, n = item[0], item[1]
        opts = dict(item[2]) if len(item) > 2 else {}
        if name == "parma":
            S.parma(n, **opts)
        else:
            S.put(name, n, **opts)
    bpy.context.view_layer.update()
    return root, L
