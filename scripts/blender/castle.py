"""castle.py — a charming stylized castle keep on a green hill (still + 360° turntable)."""
import math

import bpy
import numpy as np
from mathutils import Vector

import kit
import pizza
from kit import fbm, hexc, smoothstep, srgb
from pizza import C, colored, mixc, tm

H0 = 0.50          # height of the hill plateau
FRAMES = 36


def _mat(name, fn):
    return pizza.cached(name, fn)


def mat_stone():
    def mk():
        m = kit.material("K_stone", rough=0.62, sheen=0.15)
        N = kit.Nodes(m)
        a = N.attr("Col")
        co = N.coords("Object")
        w = N.n("ShaderNodeTexWave")
        w.wave_type = "BANDS"
        w.bands_direction = "Z"
        w.inputs["Scale"].default_value = 2.1
        w.inputs["Distortion"].default_value = 0.35
        w.inputs["Detail"].default_value = 1.0
        w.inputs["Detail Scale"].default_value = 2.0
        N.link(co, w.inputs["Vector"])
        r = N.ramp(w.outputs["Fac"], [(0.0, (0.80, 0.78, 0.74, 1)), (0.12, (1, 1, 1, 1)), (1.0, (1, 1, 1, 1))])
        nz = N.noise(scale=4.0, detail=3.0, coords=co)
        r2 = N.ramp(nz.outputs["Fac"], [(0.3, (0.90, 0.88, 0.84, 1)), (0.7, (1.04, 1.04, 1.04, 1))])
        c1 = N.mix(1.0, a.outputs["Color"], r.outputs["Color"], "MULTIPLY")
        c2 = N.mix(1.0, c1, r2.outputs["Color"], "MULTIPLY")
        N.link(c2, N.bsdf.inputs["Base Color"])
        N.bump(w.outputs["Fac"], strength=0.25, distance=0.01)
        return m
    return _mat("K_stone", mk)


def mat_plain(name, colr, rough=0.5, coat=0.0, emission=None, es=0.0):
    return _mat(name, lambda: kit.material(name, color=colr, rough=rough, coat=coat, emission=emission,
                                           emission_strength=es))


def mat_roof():
    def mk():
        m = kit.material("K_roof", color=hexc("#7A1E33"), rough=0.45, coat=0.25, coat_rough=0.25)
        N = kit.Nodes(m)
        w = N.n("ShaderNodeTexWave")
        w.wave_type = "BANDS"
        w.bands_direction = "Z"
        w.inputs["Scale"].default_value = 3.4
        w.inputs["Distortion"].default_value = 0.0
        N.link(N.coords("Object"), w.inputs["Vector"])
        r = N.ramp(w.outputs["Fac"], [(0.0, hexc("#5A1425")), (0.35, hexc("#7C1F35")), (1.0, hexc("#8E2940"))])
        N.link(r.outputs["Color"], N.bsdf.inputs["Base Color"])
        N.bump(w.outputs["Fac"], strength=0.5, distance=0.02)
        return m
    return _mat("K_roof", mk)


STONE = C(0.97, 0.92, 0.82)
STONE_D = C(0.90, 0.83, 0.70)
STONE_B = C(0.84, 0.75, 0.60)


def _finish_box(o, bevel=0.02):
    if bevel:
        b = o.modifiers.new("Bevel", "BEVEL")
        b.width = bevel
        b.segments = 3
        b.limit_method = "ANGLE"
        b.angle_limit = math.radians(40)
        wn = o.modifiers.new("WN", "WEIGHTED_NORMAL")
        wn.keep_sharp = False
    return o


def block(name, size, loc, colr, parent, mat=None, bevel=0.02, rotz=0.0):
    v, f = kit.box(*size)
    o = kit.new_mesh_obj(name, v, f, mats=mat or mat_stone(), colors=np.tile(colr, (8, 1)), parent=parent)
    o.location = loc
    o.rotation_euler = (0, 0, rotz)
    return _finish_box(o, bevel)


def lathe_obj(name, prof, colr, parent, mat=None, segs=40, sub=2, loc=(0, 0, 0)):
    v, f = kit.lathe(np.array(prof, dtype=float), segs)
    cols = colr if isinstance(colr, np.ndarray) and colr.ndim == 2 else np.tile(colr, (len(v), 1))
    o = kit.new_mesh_obj(name, v, f, mats=mat or mat_stone(), colors=cols, parent=parent)
    if sub:
        kit.subsurf(o, sub)
    o.location = loc
    return o


def arched_plate(name, w, h, depth, colr, mat, parent, loc, yaw, frame=None):
    """Arched window/door: a thin slab with a round top, facing along local -Y."""
    pts = [(-w / 2, 0.0), (w / 2, 0.0)]
    for a in np.linspace(0, np.pi, 9):
        pts.append((w / 2 * math.cos(a), h - w / 2 + w / 2 * math.sin(a)))
    pts = np.array(pts)
    n = len(pts)
    verts = [(x, -depth, z) for x, z in pts] + [(x, 0.0, z) for x, z in pts]
    faces = [tuple(range(n))[::-1]] + [(i, (i + 1) % n, n + (i + 1) % n, n + i)[::-1] for i in range(n)]
    o = kit.new_mesh_obj(name, np.array(verts), faces, mats=mat, colors=np.tile(colr, (2 * n, 1)), parent=parent,
                         smooth=False)
    o.location = loc
    o.rotation_euler = (0, 0, yaw)
    return o


def window(parent, x, y, z, yaw, w=0.10, h=0.20, glow=False):
    """Stone frame + dark (or softly glowing) arched pane. (x, y) is on the wall surface, yaw = outward direction."""
    out = Vector((math.cos(yaw), math.sin(yaw), 0))
    base = Vector((x, y, z))
    rot = yaw + math.pi / 2
    arched_plate("win_frame", w + 0.05, h + 0.045, 0.03, STONE_B, mat_stone(), parent, base + out * 0.012 - Vector((0, 0, 0.02)),
                 rot)
    pane = mat_plain("K_glow", hexc("#E9A83A"), 0.4, 0.3, hexc("#F6C860"), 1.6) if glow else \
        mat_plain("K_pane", hexc("#35263F"), 0.25, 0.6)
    arched_plate("win_pane", w, h, 0.012, C(0.2, 0.15, 0.25), pane, parent, base + out * 0.036, rot)


def merlons_round(parent, cx, cy, r, z, n, w=0.13, h=0.12, d=0.09):
    for i in range(n):
        a = 2 * np.pi * (i + 0.5) / n
        block("merlon", (w, d, h), (cx + r * math.cos(a), cy + r * math.sin(a), z + h / 2), STONE, parent, bevel=0.016,
              rotz=a + math.pi / 2)


def merlons_line(parent, p0, p1, z, n, w=0.13, h=0.12, d=0.09):
    p0, p1 = np.array(p0, dtype=float), np.array(p1, dtype=float)
    yaw = math.atan2(p1[1] - p0[1], p1[0] - p0[0])
    for i in range(n):
        t = (i + 0.5) / n
        p = p0 + (p1 - p0) * t
        block("merlon", (w, d, h), (p[0], p[1], z + h / 2), STONE, parent, bevel=0.016, rotz=yaw)


def flag(parent, x, y, z, h=0.34, yaw=0.3, s=1.0):
    pole_m = mat_plain("K_pole", hexc("#1A1317"), 0.4, 0.2)
    v, f = kit.tube(np.array([(0, 0, 0), (0, 0, h * 0.5), (0, 0, h)]), 0.011 * s, nseg=8)
    p = kit.new_mesh_obj("pole", v, f, mats=pole_m, parent=parent)
    p.location = (x, y, z)
    bv, bf = kit.sphere(0.022 * s, 10, 6)
    b = kit.new_mesh_obj("finial", bv, bf, mats=mat_plain("K_gold", hexc("#E9A83A"), 0.3, 0.5), parent=parent)
    b.location = (x, y, z + h)
    # pennant
    nu, nv = 9, 4
    L, W = 0.24 * s, 0.13 * s
    verts = []
    for i in range(nu):
        u = i / (nu - 1)
        for j in range(nv):
            vv = j / (nv - 1) - 0.5
            verts.append((u * L, 0.02 * s * math.sin(u * 7.0) * u, vv * W * (1 - 0.92 * u)))
    faces = kit.grid_faces(nu, nv)
    fl = kit.new_mesh_obj("pennant", np.array(verts), faces, mats=mat_plain("K_flag", hexc("#E9A83A"), 0.5, 0.1),
                          parent=parent)
    kit.solidify(fl, 0.008 * s, offset=0.0)
    kit.subsurf(fl, 1)
    fl.location = (x, y, z + h - 0.085 * s)
    fl.rotation_euler = (0, 0, yaw)


def cone_roof(parent, x, y, z, r, h, flag_yaw=0.3, with_flag=True):
    prof = [(0.001, h), (r * 0.10, h * 0.90), (r * 0.30, h * 0.62), (r * 0.58, h * 0.32), (r * 0.90, h * 0.08),
            (r * 1.10, -0.01), (r * 1.14, -0.035), (r * 1.08, -0.055), (r * 0.6, -0.05), (0.001, -0.05)]
    v, f = kit.lathe(np.array(prof), 40)
    o = kit.new_mesh_obj("roof", v, f, mats=mat_roof(), parent=parent)
    kit.subsurf(o, 2)
    o.location = (x, y, z)
    if with_flag:
        flag(parent, x, y, z + h * 0.93, yaw=flag_yaw)


def bricks_round(parent, rs, r, z0, z1, n):
    """A few slightly protruding stones on a round tower (stylized masonry)."""
    for _ in range(n):
        a0 = rs.uniform(0, 2 * np.pi)
        wa = rs.uniform(0.10, 0.16) / r
        zc = rs.uniform(z0, z1)
        hh = rs.uniform(0.045, 0.06)
        segs = 4
        verts = []
        for ro in (r - 0.02, r + 0.014):
            for k in range(segs + 1):
                a = a0 + wa * (k / segs - 0.5)
                for zz in (zc - hh / 2, zc + hh / 2):
                    verts.append((ro * math.cos(a), ro * math.sin(a), zz))
        m = (segs + 1) * 2
        faces = []
        for k in range(segs):
            i = k * 2
            faces.append((m + i, m + i + 2, m + i + 3, m + i + 1))          # outer
            faces.append((i + 1, i + 3, m + i + 3, m + i + 1))              # top
            faces.append((i, m + i, m + i + 2, i + 2)[::-1])                # bottom
        faces.append((0, 1, m + 1, m))
        e = segs * 2
        faces.append((e, m + e, m + e + 1, e + 1))
        colr = STONE_D if rs.uniform() < 0.6 else STONE_B
        o = kit.new_mesh_obj("brick", np.array(verts), faces, mats=mat_stone(), colors=np.tile(colr, (len(verts), 1)),
                             parent=parent, smooth=False)
        _finish_box(o, 0.008)


def bricks_flat(parent, rs, p0, p1, z0, z1, n, out):
    p0, p1 = np.array(p0, dtype=float), np.array(p1, dtype=float)
    yaw = math.atan2(p1[1] - p0[1], p1[0] - p0[0])
    for _ in range(n):
        t = rs.uniform(0.08, 0.92)
        p = p0 + (p1 - p0) * t
        colr = STONE_D if rs.uniform() < 0.6 else STONE_B
        block("brick", (rs.uniform(0.11, 0.17), 0.03, rs.uniform(0.045, 0.06)),
              (p[0] + out[0] * 0.005, p[1] + out[1] * 0.005, rs.uniform(z0, z1)), colr, parent, bevel=0.008, rotz=yaw)


def round_tower(parent, rs, x, y, r, h, roof_h, z0=-0.45, merl=8, flag_yaw=0.3, windows=(), glow=()):
    rt = r * 1.16
    prof = [(0.001, z0), (r * 1.04, z0), (r * 1.03, z0 + 0.2), (r, h * 0.5), (r, h - 0.17), (r * 1.02, h - 0.12),
            (rt, h - 0.05), (rt, h + 0.035), (rt - 0.035, h + 0.04), (rt - 0.06, h + 0.035), (0.001, h + 0.03)]
    lathe_obj("tower", prof, STONE, parent, segs=40, sub=1, loc=(x, y, 0))
    merlons_round(parent, x, y, rt - 0.045, h + 0.03, merl)
    if roof_h:
        cone_roof(parent, x, y, h + 0.05, r * 0.93, roof_h, flag_yaw)
    sub = kit.empty("bricks", parent, (x, y, 0))
    bricks_round(sub, rs, r, 0.1, h - 0.25, int(7 + 6 * h))
    for i, (ang, zz) in enumerate(windows):
        a = math.radians(ang)
        window(parent, x + r * math.cos(a), y + r * math.sin(a), zz, a, glow=(i in glow))


def square_tower(parent, rs, x, y, sx, sy, h, z0=-0.45, n=3):
    block("sq_tower", (sx, sy, h - z0), (x, y, (h + z0) / 2), STONE, parent, bevel=0.03)
    cx, cy = sx * 1.14, sy * 1.14
    block("sq_crown", (cx, cy, 0.11), (x, y, h - 0.02), STONE, parent, bevel=0.02)
    zt = h + 0.035
    hx, hy = cx / 2 - 0.045, cy / 2 - 0.045
    for (a, b) in (((-hx, -hy), (hx, -hy)), ((hx, -hy), (hx, hy)), ((hx, hy), (-hx, hy)), ((-hx, hy), (-hx, -hy))):
        merlons_line(parent, (x + a[0], y + a[1]), (x + b[0], y + b[1]), zt, n, w=0.12)
    for (a, b, out) in (((-sx / 2, -sy / 2), (sx / 2, -sy / 2), (0, -1)), ((sx / 2, -sy / 2), (sx / 2, sy / 2), (1, 0)),
                        ((sx / 2, sy / 2), (-sx / 2, sy / 2), (0, 1)), ((-sx / 2, sy / 2), (-sx / 2, -sy / 2), (-1, 0))):
        bricks_flat(parent, rs, (x + a[0], y + a[1]), (x + b[0], y + b[1]), 0.1, h - 0.2, 3, out)


def wall(parent, rs, p0, p1, h=0.62, t=0.16, z0=-0.4):
    p0, p1 = np.array(p0, dtype=float), np.array(p1, dtype=float)
    d = p1 - p0
    L = float(np.linalg.norm(d))
    yaw = math.atan2(d[1], d[0])
    c = (p0 + p1) / 2
    block("wall", (L, t, h - z0), (c[0], c[1], (h + z0) / 2), STONE, parent, bevel=0.02, rotz=yaw)
    block("wall_top", (L, t * 1.25, 0.06), (c[0], c[1], h), STONE, parent, bevel=0.015, rotz=yaw)
    nrm = np.array([-d[1], d[0]]) / L
    n = max(2, int(L / 0.24))
    for s in (-1, 1):
        q0, q1 = p0 + nrm * s * (t * 0.625 - 0.045), p1 + nrm * s * (t * 0.625 - 0.045)
        merlons_line(parent, q0 + d / L * 0.12, q1 - d / L * 0.12, h + 0.03, n, w=0.11, h=0.10, d=0.07)
        bricks_flat(parent, rs, p0 + nrm * s * t / 2, p1 + nrm * s * t / 2, 0.08, h - 0.12, 3, nrm * s)


def hill(parent, seed=4):
    prof = [(0.001, H0), (0.7, H0), (1.12, H0 - 0.005), (1.36, H0 - 0.05), (1.58, H0 - 0.19), (1.76, H0 - 0.36),
            (1.86, 0.06), (1.88, 0.02), (1.80, 0.0), (1.2, 0.0), (0.001, 0.0)]
    v, f = kit.lathe(np.array(prof), 96)
    rad = np.hypot(v[:, 0], v[:, 1])
    n = fbm(v, seed, 1.3, 3)
    k = 1 + 0.045 * n * smoothstep(1.1, 1.7, rad)
    v[:, 0] *= k
    v[:, 1] *= k
    v[:, 2] += 0.035 * fbm(v, seed + 1, 2.2, 2) * smoothstep(1.2, 1.5, rad) * (v[:, 2] > 0.03)
    g = mixc(C(0.50, 0.70, 0.24), C(0.26, 0.50, 0.18), np.clip(0.5 + 0.9 * fbm(v, seed + 2, 2.6, 3), 0, 1))
    g = g * (1 - 0.25 * smoothstep(H0 - 0.1, 0.0, v[:, 2]))[:, None]
    # sandy path from the gate down the slope
    px = 0.10 * np.sin(v[:, 1] * 3.0)
    path = (1 - smoothstep(0.10, 0.19, np.abs(v[:, 0] - px))) * smoothstep(-0.80, -0.95, v[:, 1])
    g = g * (1 - path[:, None]) + C(0.95, 0.86, 0.66)[None] * path[:, None]
    o = kit.new_mesh_obj("hill", v, f, mats=_mat("K_grass", lambda: kit.mat_vcol("K_grass", rough=0.7, sheen=0.4, grain=0.10,
                                                                                grain_scale=30.0)),
                         colors=g, parent=parent)
    kit.subsurf(o, 2)
    return o


def tree(parent, x, y, z, s=1.0, seed=0):
    v, f = kit.tube(np.array([(0, 0, -0.05), (0, 0, 0.10 * s), (0, 0, 0.2 * s)]), [0.035 * s, 0.03 * s, 0.022 * s], nseg=8)
    t = colored("trunk", v, f, tm("matte"), C(0.36, 0.22, 0.12), sub=1, parent=parent)
    t.location = (x, y, z)
    for j, (dz, r) in enumerate([(0.26, 0.17), (0.40, 0.13), (0.51, 0.085)]):
        bv, bf = kit.blob(r * s, (1, 1, 0.92), noise=0.14, freq=2.4, seed=seed * 7 + j, nu=14, nv=9)
        colr = mixc(hexc("#21402E")[:3] * np.ones(3) * 1.5, C(0.24, 0.50, 0.24), smoothstep(-r * s, r * s, bv[:, 2]))
        b = colored("crown", bv, bf, tm("matte"), colr, sub=1, parent=parent)
        b.location = (x, y, z + dz * s)


def rock(parent, x, y, z, s=1.0, seed=0):
    bv, bf = kit.blob(0.09 * s, (1.2, 1, 0.7), noise=0.28, freq=1.8, seed=900 + seed, nu=10, nv=7)
    o = colored("rock", bv, bf, mat_stone(), STONE_D, sub=1, parent=parent)
    o.location = (x, y, z)


def hill_z(x, y):
    hit, loc, nrm, idx, ob, mat = bpy.context.scene.ray_cast(bpy.context.evaluated_depsgraph_get(), Vector((x, y, 5.0)),
                                                             Vector((0, 0, -1)))
    return loc.z if hit else 0.0


def build():
    rs = np.random.RandomState(7)
    root = kit.empty("Castle")
    hill(root)
    bpy.context.view_layer.update()
    # scenery on the slope (before the castle so ray casts only hit the hill)
    for i, (a, d, s) in enumerate([(200, 1.50, 1.0), (228, 1.62, 0.8), (150, 1.56, 0.9), (20, 1.52, 1.05), (48, 1.64, 0.75),
                                   (318, 1.58, 0.9), (95, 1.56, 0.85)]):
        x, y = d * math.cos(math.radians(a)), d * math.sin(math.radians(a))
        tree(root, x, y, hill_z(x, y) - 0.02, s, seed=i)
    for i, (a, d, s) in enumerate([(250, 1.56, 1.0), (300, 1.46, 0.8), (120, 1.46, 0.9), (0, 1.66, 1.1), (180, 1.68, 0.9)]):
        x, y = d * math.cos(math.radians(a)), d * math.sin(math.radians(a))
        rock(root, x, y, hill_z(x, y) + 0.02, s, seed=i)
    c = kit.empty("Keep", root, (0, 0, H0))
    W = 0.80
    # curtain walls
    for p0, p1 in (((-W, -W), (-0.30, -W)), ((0.30, -W), (W, -W)), ((W, -W), (W, W)), ((W, W), (-W, W)), ((-W, W), (-W, -W))):
        wall(c, rs, p0, p1)
    # corner towers: three round with conical roofs, one square with battlements
    round_tower(c, rs, -W, -W, 0.27, 1.02, 0.56, flag_yaw=0.35, windows=((225, 0.70),), glow=(0,))
    round_tower(c, rs, W, -W, 0.27, 1.14, 0.60, flag_yaw=0.35, windows=((315, 0.80),))
    round_tower(c, rs, -W, W, 0.25, 1.42, 0.66, flag_yaw=0.35, windows=((135, 1.05), (135, 0.62)), glow=(0,))
    square_tower(c, rs, W, W, 0.50, 0.50, 1.20)
    window(c, W + 0.25, W, 0.85, 0.0)
    window(c, W, W + 0.25, 0.85, math.pi / 2, glow=True)
    flag(c, W, W, 1.26, h=0.42, yaw=0.35, s=1.1)
    # gatehouse (square) with the gate
    square_tower(c, rs, 0.0, -W - 0.04, 0.62, 0.40, 0.95, n=3)
    door_m = _mat("K_door", lambda: kit.mat_noise("K_door", [(0.3, srgb(0.26, 0.13, 0.07)), (0.7, srgb(0.42, 0.24, 0.12))],
                                                   scale=3.0, detail=3.0, rough=0.5, coat=0.15))
    arched_plate("gate_frame", 0.36, 0.50, 0.04, STONE_B, mat_stone(), c, (0, -W - 0.245, -0.02), 0.0)
    arched_plate("gate", 0.27, 0.44, 0.02, C(0.3, 0.16, 0.08), door_m, c, (0, -W - 0.275, -0.02), 0.0)
    for zz in (0.10, 0.26):
        block("gate_band", (0.27, 0.012, 0.022), (0, -W - 0.30, zz), C(0.05, 0.04, 0.05), c,
              mat=mat_plain("K_pole", hexc("#1A1317"), 0.4, 0.2), bevel=0.004)
    window(c, -0.16, -W - 0.24, 0.66, -math.pi / 2, w=0.07, h=0.14, glow=True)
    window(c, 0.16, -W - 0.24, 0.66, -math.pi / 2, w=0.07, h=0.14, glow=True)
    # the keep: tall round tower with a big roof
    round_tower(c, rs, 0.05, 0.10, 0.44, 1.78, 0.92, merl=10, flag_yaw=0.35,
                windows=((270, 1.30), (270, 0.82), (20, 1.30), (140, 1.05), (200, 1.36), (80, 0.80)), glow=(0, 3))
    bpy.context.view_layer.update()
    return root


def _fit(root, cam):
    objs = [o for o in bpy.data.objects if o.type == "MESH" and o.name != "Catcher" and o.users_collection]
    pts = []
    for k in range(8):
        root.rotation_euler = (0, 0, 2 * np.pi * k / 8)
        bpy.context.view_layer.update()
        pts.append(kit.world_coords(objs, max_pts=400))
    root.rotation_euler = (0, 0, 0)
    bpy.context.view_layer.update()
    kit.fit_camera(cam, np.concatenate(pts), margin=0.06)


def scene(angle=0.0):
    kit.reset()
    root = build()
    kit.shadow_catcher()
    kit.lights("34", target=(0, 0, 1.2), scale=1.5, key_shadow_only=True)
    kit.SHADOW_FADE = 0.07
    cam = kit.camera_34(elev=20, lens=85, target=(0, 0, 1.3))
    _fit(root, cam)
    root.rotation_euler = (0, 0, math.radians(angle))
    bpy.context.view_layer.update()
    return root


def seq_setup():
    return scene(0.0)


def seq_pose(root, i, n):
    root.rotation_euler = (0, 0, 2 * np.pi * i / n)
    bpy.context.view_layer.update()
