"""stills.py — single 3/4 stills: pasta, salad, pita, kids, fries and drinks."""
import math

import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

import kit
import pizza
from kit import fbm, hexc, smoothstep, srgb
from pizza import C, colored, mixc, ribbon, slab, tm, wobble

ORDER = ["pasta-krewetki", "pasta-penne", "pasta-spaghetti", "salad", "pita", "kids", "fries", "lemonade", "cola",
         "coffee", "beer", "wine"]
SAMPLES = {"lemonade": 40, "cola": 40, "beer": 40, "wine": 40, "coffee": 24}


def _mat(name, fn):
    return pizza.cached(name, fn)


# ----------------------------------------------------------------------------
# shared materials
# ----------------------------------------------------------------------------
def mat_ceramic(name="S_ceramic", colr=None, emis=0.10):
    colr = hexc("#F6EFE2") if colr is None else colr
    return _mat(name, lambda: kit.material(name, color=colr, rough=0.22, coat=0.6, coat_rough=0.08,
                                           emission=colr, emission_strength=emis))


def mat_ink():
    return _mat("S_ink", lambda: kit.mat_noise("S_ink", [(0.3, hexc("#1A1317")), (0.7, srgb(0.16, 0.13, 0.15))], scale=9.0,
                                               detail=3.0, rough=0.42, coat=0.25, coat_rough=0.3, bump=0.15))


def mat_paper():
    return _mat("S_paper", lambda: kit.mat_vcol("S_paper", rough=0.75, sheen=0.3))


def _glow(m, strength):
    """Feed the vertex colour into emission too, so light colours stay clean instead of greying out."""
    N = kit.Nodes(m)
    a = next(n for n in N.nt.nodes if n.bl_idname == "ShaderNodeAttribute")
    N.link(a.outputs["Color"], N.bsdf.inputs["Emission Color"])
    N.bsdf.inputs["Emission Strength"].default_value = strength
    return m


def mat_pasta():
    return _mat("S_pasta", lambda: _glow(kit.mat_vcol("S_pasta", rough=0.38, coat=0.35, coat_rough=0.2, sheen=0.2), 0.16))


def mat_fry():
    return _mat("S_fry", lambda: kit.mat_vcol("S_fry", rough=0.55, sheen=0.3, grain=0.10, grain_scale=26.0, bump=0.3,
                                              bump_scale=30.0))


def mat_crispy():
    return _mat("S_crispy", lambda: kit.mat_vcol("S_crispy", rough=0.58, grain=0.24, grain_scale=26.0, bump=1.0,
                                                 bump_scale=22.0, sheen=0.3))


def mat_glass():
    """Stylized glass: invisible where it faces the camera, opaque towards the silhouette (an outline)."""
    def mk():
        m = kit.material("S_glass", color=srgb(0.80, 0.89, 0.95), rough=0.04, coat=1.0, coat_rough=0.03, spec=0.8,
                         emission=srgb(0.80, 0.89, 0.95), emission_strength=0.22)
        N = kit.Nodes(m)
        lw = N.n("ShaderNodeLayerWeight")
        lw.inputs["Blend"].default_value = 0.35
        r = N.ramp(lw.outputs["Facing"], [(0.0, (0, 0, 0, 1)), (0.42, (0.02, 0.02, 0.02, 1)), (0.8, (0.40, 0.40, 0.40, 1)),
                                          (1.0, (0.95, 0.95, 0.95, 1))])
        N.link(r.outputs["Color"], N.bsdf.inputs["Alpha"])
        return m
    return _mat("S_glass", mk)


def mat_liquid(name, colr, alpha=1.0, emis=0.14, rough=0.10):
    return _mat(name, lambda: kit.material(name, color=colr, rough=rough, coat=0.5, coat_rough=0.06, alpha=alpha,
                                           emission=colr, emission_strength=emis))


def mat_liquid_v():
    """Opaque glossy liquid coloured by vertex colours (lets a drink fade from deep to light)."""
    return _mat("S_liquid_v", lambda: _glow(kit.mat_vcol("S_liquid_v", rough=0.45, coat=0.12, coat_rough=0.2), 0.14))


# ----------------------------------------------------------------------------
# shared props
# ----------------------------------------------------------------------------
def bowl(parent, R=1.0, H=0.5, foot=0.5, thick=0.055, mat=None, flare=0.0):
    """Open bowl (lathe). Returns (object, inner floor z)."""
    t = thick
    prof = [(0.001, 0.0), (foot * R, 0.0), (foot * R + 0.03, 0.012), (0.72 * R, 0.14 * H), (0.90 * R, 0.42 * H),
            (0.985 * R + flare, 0.80 * H), (R + flare * 1.6, H - 0.012), (R + flare * 1.6 - t * 0.35, H + 0.012),
            (R + flare * 1.6 - t, H - 0.006), (0.985 * R + flare - t, 0.80 * H), (0.90 * R - t, 0.42 * H + t * 0.3),
            (0.72 * R - t, 0.14 * H + t * 0.7), (foot * R * 0.8, t * 1.1), (0.001, t * 1.1)]
    v, f = kit.lathe(np.array(prof), 72)
    o = kit.new_mesh_obj("bowl", v, f, mats=mat or mat_ceramic(), parent=parent)
    kit.subsurf(o, 2)
    return o, t * 1.1


def plate(parent, R=1.0, mat=None, z=0.0):
    prof = [(0.001, 0.0), (0.55 * R, 0.0), (0.60 * R, 0.012), (0.80 * R, 0.035), (0.98 * R, 0.075), (R, 0.092),
            (0.985 * R, 0.105), (0.80 * R, 0.062), (0.62 * R, 0.040), (0.5 * R, 0.036), (0.001, 0.036)]
    v, f = kit.lathe(np.array(prof), 72)
    o = kit.new_mesh_obj("plate", v, f, mats=mat or mat_ceramic(), parent=parent)
    kit.subsurf(o, 2)
    o.location.z = z
    return o


def height(x, y, default=0.0):
    hit, loc, nrm, idx, ob, mat = bpy.context.scene.ray_cast(bpy.context.evaluated_depsgraph_get(), Vector((x, y, 6.0)),
                                                             Vector((0, 0, -1)))
    return (loc.z, nrm) if hit else (default, Vector((0, 0, 1)))


def tpl(name):
    vs = pizza.TOPPINGS[name]["fn"](np.random.RandomState(pizza.slug_seed(name) % 9973))
    bpy.context.view_layer.update()
    vs = [kit.bake(o) for o in vs]
    for o in vs:
        for c in list(o.users_collection):
            c.objects.unlink(o)
    return vs


def scatter_on(parent, rs, vs, n, rmax, scale, sink=0.0, tilt=12, rmin=0.0, mind=0.0, placed=None, follow=0.6, lift=0.0,
               ell=1.0):
    """Drop n instances onto whatever is below (ray cast), loosely following the surface normal."""
    bpy.context.view_layer.update()
    placed = [] if placed is None else placed
    tries = 0
    out = []
    while len(out) < n and tries < n * 60:
        tries += 1
        a = rs.uniform(0, 2 * np.pi)
        r = math.sqrt(rs.uniform((rmin / rmax) ** 2, 1)) * rmax
        x, y = r * math.cos(a) * ell, r * math.sin(a)
        if mind and any((x - px) ** 2 + (y - py) ** 2 < mind ** 2 for px, py in placed):
            continue
        z, nrm = height(x, y)
        placed.append((x, y))
        s = scale * rs.uniform(0.88, 1.12)
        o = kit.instance(vs[rs.randint(len(vs))], (x, y, z - sink + lift), (0, 0, 0), s, parent)
        nn = Vector((nrm.x * follow, nrm.y * follow, 1.0)).normalized()
        q = nn.to_track_quat("Z", "Y")
        o.rotation_euler = (q @ Euler((math.radians(rs.uniform(-tilt, tilt)), math.radians(rs.uniform(-tilt, tilt)),
                                       rs.uniform(0, 6.28))).to_quaternion()).to_euler()
        out.append(o)
    return out


def noodle(parent, pts, r, colr, squash=1.0, nseg=6, mat=None, sub=1, twist=0.0):
    sp = kit.resample_open(np.array(pts), max(8, len(pts) * 3))
    v, f = kit.tube(sp, r, nseg=nseg, squash=squash, twist=twist)
    cols = np.tile(colr, (len(v), 1)) * (1 + 0.05 * fbm(v, 5, 9.0, 1))[:, None]
    return colored("noodle", v, f, mat or mat_pasta(), cols, sub=sub, parent=parent)


def nest(parent, rs, cx, cy, z, R, strands=9, r=0.022, squash=0.35, colr=None, turns=1.6, height=0.16, twist=0.0):
    """A swirled nest of pasta: several strands spiralling around a centre, piling up in the middle."""
    colr = C(1.0, 0.80, 0.34) if colr is None else colr
    for s in range(strands):
        n = 26
        ph = rs.uniform(0, 2 * np.pi)
        tt = np.linspace(0, 1, n)
        ang = ph + tt * turns * 2 * np.pi * rs.choice([-1, 1])
        rad = R * (0.18 + 0.82 * (0.5 + 0.5 * np.sin(tt * np.pi * rs.uniform(1.5, 3.0) + rs.uniform(0, 6)))) * rs.uniform(0.7, 1.0)
        zz = z + height * (1 - (rad / R) ** 1.5) * rs.uniform(0.5, 1.0) + 0.02 * np.sin(tt * 14 + ph) + 0.012 * s / strands
        pts = np.stack([cx + rad * np.cos(ang), cy + rad * np.sin(ang), zz], 1)
        noodle(parent, pts, r, colr * rs.uniform(0.94, 1.04), squash=squash, twist=twist * rs.choice([-1, 1]))


def shadow_proxy(parent, r, z=0.004, density=0.4):
    """Invisible disc that only casts a (partial) shadow: grounds see-through glass on the catcher."""
    v, f, _t = kit.patch(kit.circle(32, r), rings=1)
    v[:, 2] = z
    o = kit.new_mesh_obj("shadow_proxy", v, f, parent=parent,
                         mats=_mat("S_proxy", lambda: kit.material("S_proxy", color=(0, 0, 0, 1), alpha=density)))
    o.visible_camera = False
    o.visible_glossy = False
    return o


def glint(parent, prof_out, a0=-2.25, da=0.13, z0=0.3, z1=0.8, off=0.004):
    """Cartoon highlight: a narrow white streak lying on the outside of a glass."""
    po = np.array(prof_out, dtype=float)
    zlo, zhi = po[:, 1].min(), po[:, 1].max()
    zs = np.linspace(zlo + (zhi - zlo) * z0, zlo + (zhi - zlo) * z1, 12)
    verts = []
    for i, z in enumerate(zs):
        r = np.interp(z, po[:, 1], po[:, 0]) + off
        wdt = da * math.sin(np.pi * (i + 0.6) / (len(zs) + 0.2)) ** 0.5
        for a in (a0 - wdt / 2, a0, a0 + wdt / 2):
            verts.append((r * math.cos(a), r * math.sin(a), z))
    o = kit.new_mesh_obj("glint", np.array(verts), kit.grid_faces(len(zs), 3), parent=parent,
                         mats=_mat("S_glint", lambda: kit.material("S_glint", color=(1, 1, 1, 1), rough=0.3, alpha=0.8,
                                                                    emission=(1, 1, 1, 1), emission_strength=1.0)))
    kit.subsurf(o, 2)
    return o


def frame(elev=24, margin=0.06, target_z=0.4, light_scale=1.0, fade=0.09, power=1.0, alpha_denoise=0):
    kit.shadow_catcher()
    kit.lights("34", target=(0, 0, target_z), scale=light_scale, key_shadow_only=True, power=power)
    kit.SHADOW_FADE = fade
    kit.ALPHA_DENOISE = alpha_denoise
    cam = kit.camera_34(elev=elev, lens=85, target=(0, 0, target_z))
    objs = [o for o in bpy.data.objects if o.type in {"MESH", "CURVE"} and o.name != "Catcher" and o.users_collection]
    kit.fit_camera(cam, kit.world_coords(objs), margin=margin)
    return cam


# ----------------------------------------------------------------------------
# fries / kids
# ----------------------------------------------------------------------------
def fry(rs, L=1.0, w=0.125):
    n = 7
    u = np.linspace(0, 1, n)
    bend = rs.uniform(-0.06, 0.06)
    verts = []
    for i in range(n):
        cz = u[i] * L
        cx = bend * math.sin(u[i] * np.pi) * L
        ww = w * (1 - 0.25 * (2 * u[i] - 1) ** 6)
        for (dx, dy) in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            verts.append((cx + dx * ww / 2, dy * ww / 2, cz))
    verts = np.array(verts)
    faces = kit.grid_faces(n, 4, wrap_v=True)
    faces.append((0, 1, 2, 3))
    faces.append(tuple(range((n - 1) * 4, n * 4))[::-1])
    tipw = smoothstep(0.78, 1.0, np.abs(2 * verts[:, 2] / L - 1))
    col = mixc(C(1.0, 0.85, 0.34), C(0.94, 0.62, 0.16), tipw) * rs.uniform(0.94, 1.05)
    o = kit.new_mesh_obj("fry", verts, faces, mats=mat_fry(), colors=col)
    b = o.modifiers.new("Bevel", "BEVEL")
    b.width = 0.03
    b.segments = 2
    kit.subsurf(o, 1)
    return o


def fries_cone(parent, rs, x=0.0, y=0.0, s=1.0, n=26, yaw=0.0):
    """Striped paper cone (flat-bottomed so it stands) filled with fries."""
    root = kit.empty("FriesCone", parent, (x, y, 0))
    root.scale = (s, s, s)
    root.rotation_euler = (0, 0, yaw)
    segs = 48
    rows = [(0.26, 0.0), (0.30, 0.02), (0.40, 0.45), (0.52, 0.90), (0.60, 1.20)]
    th = np.linspace(0, 2 * np.pi, segs, endpoint=False)
    verts, cols = [], []
    for j in range(segs):
        for (r, z) in rows:
            zz = z
            if z > 1.0:  # the back of the cone is taller than the front (scoop shape)
                zz = z + 0.26 * (0.5 + 0.5 * math.sin(th[j])) ** 1.5
            rr = r * (1 + 0.02 * math.sin(3 * th[j]))
            verts.append((rr * math.cos(th[j]), rr * math.sin(th[j]), zz))
            stripe = (j // 3) % 2 == 0
            cols.append(hexc("#6E1B2E")[:3] if stripe else hexc("#F6EFE2")[:3])
    faces = kit.grid_faces(segs, len(rows), wrap_u=True, flip=True)
    nb = len(verts)
    verts.append((0, 0, 0.0))
    cols.append(hexc("#F6EFE2")[:3])
    for j in range(segs):
        faces.append((nb, ((j + 1) % segs) * len(rows), j * len(rows)))
    cone = kit.new_mesh_obj("cone", np.array(verts), faces, mats=mat_paper(), colors=np.array(cols), parent=root)
    kit.solidify(cone, 0.02, offset=-1.0)
    kit.subsurf(cone, 2)
    kit.mark("cone")
    # fries: a tight bundle fanning out of the opening
    k = 0
    while k < n:
        a = rs.uniform(0, 2 * np.pi)
        r = 0.40 * math.sqrt(rs.uniform(0, 1))
        px, py = r * math.cos(a), r * math.sin(a)
        L = rs.uniform(0.70, 1.05)
        o = fry(rs, L, w=rs.uniform(0.115, 0.14))
        o.parent = root
        o.location = (px * 0.80, py * 0.80, 0.66 + 0.22 * (0.5 + 0.5 * math.sin(a)) + rs.uniform(-0.1, 0.12))
        lean = 0.50 * r / 0.40
        o.rotation_euler = (Euler((0, 0, a)).to_quaternion() @ Euler((0, lean + rs.uniform(-0.06, 0.06), 0)).to_quaternion() @
                            Euler((0, 0, rs.uniform(0, 1.5))).to_quaternion()).to_euler()
        k += 1
    kit.mark("fries")
    return root


def scene_fries():
    kit.reset()
    rs = np.random.RandomState(5)
    fries_cone(None, rs, n=34)
    frame(elev=18, target_z=0.9, fade=0.07)


def nugget(rs, seed):
    ol = wobble(20, rx=0.26 * rs.uniform(0.9, 1.15), ry=0.17 * rs.uniform(0.9, 1.1), amp=0.22, freq=1.8, seed=seed)

    def zf(v, t):
        return 0.07 * (1 - t ** 3.0) ** 0.5 + 0.045 * fbm(v, seed + 1, 7.0, 3)

    def cf(v, t):
        w = np.clip(0.5 + 1.3 * fbm(v, seed + 2, 9.0, 3), 0, 1)
        return mixc(C(0.97, 0.66, 0.20), C(0.70, 0.36, 0.08), w)

    o = slab("nugget", ol, 0.11, mat_crispy(), rings=6, zfun=zf, colfun=cf, power=0.85)
    kit.displace(o, strength=0.035, scale=0.07, depth=2)
    return o


def dip_cup(parent, x, y, z, colr, r=0.26):
    root = kit.empty("Dip", parent, (x, y, z))
    prof = [(0.001, 0.0), (r * 0.78, 0.0), (r * 0.82, 0.01), (r, 0.20), (r * 1.02, 0.215), (r * 0.94, 0.215),
            (r * 0.78, 0.03), (0.001, 0.03)]
    v, f = kit.lathe(np.array(prof), 40)
    cup = kit.new_mesh_obj("dipcup", v, f, mats=mat_ceramic(), parent=root)
    kit.subsurf(cup, 2)
    sp = [(0.001, 0.175), (r * 0.5, 0.172), (r * 0.86, 0.165), (r * 0.92, 0.15), (r * 0.8, 0.05), (0.001, 0.05)]
    v, f = kit.lathe(np.array(sp), 40)
    v[:, 2] += 0.012 * np.sin(np.hypot(v[:, 0], v[:, 1]) * 30) * (v[:, 2] > 0.1)
    kit.subsurf(colored("dip", v, f, tm("gloss"), colr, sub=0, parent=root), 2)
    return root


def scene_kids():
    kit.reset()
    rs = np.random.RandomState(8)
    root = kit.empty("Kids")
    plate(root, R=1.45)
    kit.mark("plate")
    bpy.context.view_layer.update()
    fries_cone(root, rs, x=-0.46, y=0.40, s=0.84, n=26, yaw=0.3).location.z = 0.035
    for i, (x, y, yaw, tz) in enumerate([(0.42, 0.42, 0.4, 0.0), (0.16, -0.20, 1.9, 0.0), (0.74, -0.06, 2.8, 0.0),
                                         (0.46, 0.12, 1.0, 0.12), (0.52, -0.52, 0.2, 0.0), (0.30, -0.28, 2.2, 0.12)]):
        o = nugget(rs, 40 + i * 5)
        o.parent = root
        o.location = (x, y, 0.045 + tz)
        o.rotation_euler = (0.0, 0.22 if tz else 0.0, yaw)
    kit.mark("nuggets")
    dip_cup(root, -0.62, -0.60, 0.04, C(0.80, 0.06, 0.04))
    kit.mark("dip")
    frame(elev=26, target_z=0.4)


# ----------------------------------------------------------------------------
# salad
# ----------------------------------------------------------------------------
def lettuce_leaf(rs, seed, R=0.42):
    ol = wobble(28, rx=R * rs.uniform(0.9, 1.15), ry=R * 0.72 * rs.uniform(0.9, 1.1), amp=0.10, freq=2.5, seed=seed)
    v, f, t = kit.patch(ol, rings=5, power=0.9)
    ang = np.arctan2(v[:, 1], v[:, 0])
    e = smoothstep(0.5, 1.0, t)
    v[:, 2] = 0.07 * e * np.sin(7 * ang + seed) + 0.03 * e * np.sin(15 * ang) + 0.10 * (1 - t ** 2) + 0.05 * np.sin(v[:, 0] * 6 + seed)
    g1 = [C(0.72, 0.86, 0.38), C(0.56, 0.78, 0.26), C(0.80, 0.88, 0.46)][seed % 3]
    col = mixc(g1, C(0.30, 0.62, 0.14), smoothstep(0.35, 1.0, t))
    rib = np.exp(-(v[:, 1] / 0.035) ** 2) * (1 - t)
    col = col * (1 - 0.6 * rib[:, None]) + C(0.93, 0.95, 0.74)[None] * 0.6 * rib[:, None]
    o = kit.new_mesh_obj("leaf", v, f, mats=tm("leaf"), colors=col)
    kit.solidify(o, 0.014, offset=1.0)
    kit.subsurf(o, 2)
    return o


def tomato_wedge(rs, seed):
    """A wedge = sector of a sphere, lying on its side."""
    n, m = 10, 8
    R = 0.24
    span = math.radians(62)
    verts, cols = [], []
    for i in range(n):
        ph = math.pi * (0.06 + 0.88 * i / (n - 1))
        for j in range(m):
            th = -span / 2 + span * j / (m - 1)
            verts.append((R * math.sin(ph) * math.cos(th), R * math.sin(ph) * math.sin(th), R * 1.1 * math.cos(ph)))
            cols.append(C(0.84, 0.10, 0.07))
    faces = kit.grid_faces(n, m)
    skin = kit.new_mesh_obj("wskin", np.array(verts), faces, mats=tm("gloss"), colors=np.array(cols))
    kit.solidify(skin, 0.022, offset=-1.0)
    kit.subsurf(skin, 1)
    parts = [skin]
    for sgn in (-1, 1):  # the two cut faces: flesh + seed gel
        th = sgn * span / 2
        pts = [(R * 0.985 * math.sin(math.pi * k / 12), R * 1.08 * math.cos(math.pi * k / 12)) for k in range(13)]
        ol = np.array(pts)
        pv, pf, pt = kit.patch(ol, rings=4, center=(R * 0.36, 0.0))
        d = np.hypot((pv[:, 0] - R * 0.42) / (R * 0.36), pv[:, 1] / (R * 0.62))
        gel = smoothstep(1.0, 0.7, d) * smoothstep(0.25, 0.45, d)
        col = mixc(C(0.93, 0.26, 0.16), C(0.98, 0.52, 0.16), gel)
        vv = np.stack([pv[:, 0] * math.cos(th), pv[:, 0] * math.sin(th), pv[:, 1]], 1)
        fc = pf if sgn > 0 else [q[::-1] for q in pf]
        parts.append(kit.new_mesh_obj("wface", vv, fc, mats=tm("veg"), colors=col))
    o = kit.join(parts, "wedge")
    # lay the wedge on one of its cut faces
    o.data.transform(Euler((math.pi / 2, 0, 0)).to_matrix().to_4x4() @ Euler((0, 0, span / 2)).to_matrix().to_4x4())
    return o


def feta_cube(rs, seed):
    v, f = kit.box(0.17, 0.17, 0.17)
    o = kit.new_mesh_obj("feta", v, f, mats=tm("white"), colors=np.tile(C(1.0, 0.99, 0.95), (8, 1)))
    b = o.modifiers.new("Bevel", "BEVEL")
    b.width = 0.03
    b.segments = 3
    kit.subsurf(o, 1)
    kit.displace(o, strength=0.02, scale=0.12)
    o.data.transform(Matrix.Translation((0, 0, 0.085)))
    return o


def whole_olive(rs, seed):
    v, f = kit.blob(0.085, (1.25, 1, 1), noise=0.05, seed=seed, nu=14, nv=9)
    v[:, 2] += 0.08
    col = mixc(C(0.05, 0.03, 0.06), C(0.16, 0.10, 0.14), smoothstep(0.0, 0.16, v[:, 2]))
    return colored("olive", v, f, tm("gloss"), col, sub=1)


def _templates(objs):
    bpy.context.view_layer.update()
    out = [kit.bake(o) for o in objs]
    for o in out:
        for c in list(o.users_collection):
            c.objects.unlink(o)
    return out


def scene_salad():
    kit.reset()
    rs = np.random.RandomState(12)
    root = kit.empty("Salad")
    bowl(root, R=1.25, H=0.70, foot=0.42, thick=0.06)
    kit.mark("bowl")
    # green mound that fills the bowl up to the rim
    ol = wobble(40, 1.13, amp=0.02, seed=3)
    mound = slab("mound", ol, 0.05, tm("leaf"), rings=6, power=0.9, base=C(0.20, 0.42, 0.10),
                 zfun=lambda v, t: 0.50 + 0.34 * (1 - t ** 2) + 0.03 * fbm(v, 4, 3.0, 2))
    mound.parent = root
    leaves = _templates([lettuce_leaf(rs, 20 + i, R=0.36) for i in range(4)])
    # a ring of leaves along the rim (outer edge lifted) hides the mound
    for k in range(15):
        a = 2 * np.pi * k / 15 + rs.uniform(-0.1, 0.1)
        r = rs.uniform(0.84, 0.94)
        o = kit.instance(leaves[k % 4], (r * math.cos(a), r * math.sin(a), 0.60 + rs.uniform(0, 0.04)), (0, 0, 0),
                         rs.uniform(1.0, 1.2), root)
        o.rotation_euler = (Euler((0, 0, a)).to_quaternion() @ Euler((rs.uniform(-0.15, 0.15), -rs.uniform(0.25, 0.5), 0)).to_quaternion()
                            @ Euler((0, 0, rs.uniform(0, 6.28))).to_quaternion()).to_euler()
    scatter_on(root, rs, leaves, 22, 0.74, 1.0, sink=0.02, tilt=20, mind=0.20, follow=0.3)
    scatter_on(root, rs, leaves, 10, 0.60, 0.9, sink=0.02, tilt=26, mind=0.25, follow=0.5)
    kit.mark("leaves")
    placed = []
    cuc = tpl("pickle")
    scatter_on(root, rs, cuc, 9, 0.88, 2.6, sink=0.0, tilt=24, mind=0.34, placed=placed)
    kit.mark("cucumber")
    wedges = _templates([tomato_wedge(rs, 30 + i) for i in range(2)])
    scatter_on(root, rs, wedges, 8, 0.86, 1.0, sink=0.02, tilt=30, mind=0.34, placed=placed)
    kit.mark("tomato")
    feta = _templates([feta_cube(rs, 1)])
    scatter_on(root, rs, feta, 10, 0.80, 1.0, sink=0.02, tilt=30, mind=0.26, placed=placed)
    kit.mark("feta")
    onion = tpl("onion_red")
    scatter_on(root, rs, onion, 7, 0.80, 2.4, sink=0.0, tilt=28, mind=0.30, placed=placed, lift=0.01)
    kit.mark("onion")
    olives = _templates([whole_olive(rs, 50), whole_olive(rs, 51)])
    scatter_on(root, rs, olives, 9, 0.84, 1.0, sink=0.02, tilt=40, mind=0.22, placed=placed)
    kit.mark("olives")
    frame(elev=30, target_z=0.5)


# ----------------------------------------------------------------------------
# pasta
# ----------------------------------------------------------------------------
def scene_pasta_krewetki():
    kit.reset()
    rs = np.random.RandomState(21)
    root = kit.empty("Pasta")
    bowl(root, R=1.30, H=0.42, foot=0.45, thick=0.055, flare=0.06)
    kit.mark("bowl")
    # creamy sauce pool
    ol = wobble(40, 1.0, amp=0.02, seed=2)
    pool = slab("sauce", ol, 0.03, tm("soft"), rings=4, base=C(1.0, 0.93, 0.74),
                zfun=lambda v, t: 0.13 + 0.03 * t ** 2)
    pool.parent = root
    kit.mark("sauce")
    for (cx, cy, R, n) in ((-0.36, 0.20, 0.52, 13), (0.42, 0.14, 0.50, 12), (0.02, -0.40, 0.50, 12)):
        nest(root, rs, cx, cy, 0.17, R, strands=n, r=0.052, squash=0.30, height=0.28, turns=2.3, twist=0.045)
    kit.mark("pasta")
    bpy.context.view_layer.update()
    shrimp = tpl("shrimp")
    scatter_on(root, rs, shrimp, 8, 0.80, 2.7, sink=0.02, tilt=14, mind=0.42, follow=0.7)
    kit.mark("shrimp")
    chilli = _templates([slab("chilli", wobble(6, 0.014, amp=0.3, seed=60 + i), 0.005, tm("veg"), rings=1, sub=1,
                              base=C(0.80, 0.07, 0.04)) for i in range(3)])
    scatter_on(root, rs, chilli, 40, 0.92, 1.0, tilt=30, lift=0.004)
    parsley = tpl("parsley")
    scatter_on(root, rs, parsley, 60, 0.92, 2.2, tilt=30, lift=0.004)
    kit.mark("herbs")
    frame(elev=33, target_z=0.3)


def scene_pasta_spaghetti():
    kit.reset()
    rs = np.random.RandomState(31)
    root = kit.empty("Pasta")
    bowl(root, R=1.30, H=0.46, foot=0.45, thick=0.055, flare=0.05)
    kit.mark("bowl")
    colr = C(1.0, 0.79, 0.32)
    for k in range(4):
        nest(root, rs, rs.uniform(-0.12, 0.12), rs.uniform(-0.12, 0.12), 0.14 + 0.05 * k, 0.92 - 0.10 * k, strands=13,
             r=0.027, squash=1.0, height=0.20, turns=2.6, colr=colr)
    kit.mark("pasta")
    bpy.context.view_layer.update()
    # bolognese: a smooth mound of sauce with a few tongues running down the nest
    mb = bpy.data.metaballs.new("SauceMB")
    mb.resolution = 0.03
    mb.render_resolution = 0.03
    ZS = 0.6

    def ball(x, y, r, dz=0.0):
        z, _n = height(x, y)
        el = mb.elements.new(type="BALL")
        el.radius = r
        el.co = (x, y, (z + dz) / ZS)

    for j in range(30):
        a, d = rs.uniform(0, 2 * np.pi), 0.36 * math.sqrt(rs.uniform(0, 1))
        ball(d * math.cos(a) * 1.1, d * math.sin(a), rs.uniform(0.22, 0.30), 0.03 + 0.10 * (1 - (d / 0.36) ** 2))
    for k in range(5):
        a = 2 * np.pi * k / 5 + rs.uniform(-0.4, 0.4)
        ln = rs.uniform(0.10, 0.26)
        for q in np.arange(0.0, ln, 0.05):
            d = 0.40 + q
            ball(d * math.cos(a) * 1.1, d * math.sin(a), 0.17 - 0.16 * q, -0.01)
    mo = bpy.data.objects.new("SauceMB", mb)
    mo.scale = (1, 1, ZS)
    kit.link(mo)
    bpy.context.view_layer.update()
    sauce = kit.bake(mo)
    sauce.parent = root
    sauce.data.shade_smooth()
    sauce.data.materials.append(_mat("S_bolognese", lambda: kit.mat_noise(
        "S_bolognese", [(0.30, srgb(0.56, 0.09, 0.03)), (0.55, srgb(0.74, 0.14, 0.04)), (0.78, srgb(0.86, 0.26, 0.07))],
        scale=6.0, detail=3.0, rough=0.34, coat=0.4, coat_rough=0.14, bump=0.35, bump_scale=16.0)))
    sm = sauce.modifiers.new("Smooth", "SMOOTH")
    sm.factor = 0.5
    sm.iterations = 4
    bpy.context.view_layer.update()
    meat = _templates([colored("meat", *kit.blob(0.05, (1.2, 1, 0.8), noise=0.4, freq=2.2, seed=70 + i, nu=8, nv=6),
                               tm("crumb"), C(0.50, 0.25, 0.13), sub=1) for i in range(3)])
    scatter_on(root, rs, meat, 30, 0.44, 1.0, tilt=40, sink=0.02, mind=0.07)
    kit.mark("sauce")
    parm = _templates([slab("parm", wobble(6, 0.020, amp=0.3, seed=80 + i), 0.008, tm("white"), rings=1, sub=1,
                            base=C(1.0, 0.96, 0.80)) for i in range(3)])
    scatter_on(root, rs, parm, 110, 0.62, 1.0, tilt=30, lift=0.004)
    basil = tpl("basil")
    for (x, y, yaw, sc) in ((0.06, -0.10, 0.5, 2.0), (-0.12, 0.02, 2.5, 1.6)):
        z, nrm = height(x, y)
        kit.instance(basil[0], (x, y, z + 0.03), (0.18, -0.12, yaw), sc, root)
    kit.mark("cheese")
    frame(elev=33, target_z=0.35)


def penne(rs, seed):
    L, r, nseg = 0.50, 0.086, 16
    xs = np.linspace(-L / 2, L / 2, 7)
    spine = np.stack([xs, 0 * xs, 0.012 * np.sin(np.linspace(0, np.pi, 7))], 1)
    v, f = kit.tube(spine, r, nseg=nseg, caps=True)
    ring = np.arange(len(v) - 2) % nseg
    v[:-2, 1:] *= (1 + 0.07 * (ring % 2))[:, None]        # ridges (penne rigate)
    v[-2, 0] += 0.10                                       # hollow ends: push the cap centres inwards
    v[-1, 0] -= 0.10
    v[:, 0] += 0.75 * v[:, 2]                              # slanted cut
    col = mixc(C(1.0, 0.82, 0.36), C(0.96, 0.66, 0.20), np.clip(0.5 + fbm(v, seed, 7.0, 2), 0, 1))
    col[-2:] = C(0.40, 0.20, 0.06)
    o = colored("penne", v, f, mat_pasta(), col, sub=1)
    o.data.transform(Matrix.Translation((0, 0, r)))
    return o


def melt(parent, rs, inside, sp=0.12, rad=(0.20, 0.26), holes=(), zs=0.45, sink=0.03, mat=None, res=0.035):
    """Melted cheese blanket draped over whatever is below: metaballs on a jittered hex grid."""
    mb = bpy.data.metaballs.new("MeltMB")
    mb.resolution = res
    mb.render_resolution = res
    for iy in range(-24, 25):
        for ix in range(-24, 25):
            x = (ix + 0.5 * (iy % 2)) * sp + rs.uniform(-0.4, 0.4) * sp
            y = iy * sp * 0.866 + rs.uniform(-0.4, 0.4) * sp
            if not inside(x, y) or any((x - hx) ** 2 + (y - hy) ** 2 < hr * hr for hx, hy, hr in holes):
                continue
            z, _n = height(x, y)
            el = mb.elements.new(type="BALL")
            el.radius = rs.uniform(*rad)
            el.co = (x, y, (z - sink) / zs)
    mo = bpy.data.objects.new("MeltMB", mb)
    mo.scale = (1, 1, zs)
    kit.link(mo)
    bpy.context.view_layer.update()
    o = kit.bake(mo)
    o.parent = parent
    o.data.shade_smooth()
    o.data.materials.append(mat or pizza.mat_cheese("mozz"))
    sm = o.modifiers.new("Smooth", "SMOOTH")
    sm.factor = 0.5
    sm.iterations = 2
    bpy.context.view_layer.update()
    return o


def scene_pasta_penne():
    kit.reset()
    rs = np.random.RandomState(41)
    root = kit.empty("Penne")
    ell = 1.38
    dish, _ = bowl(root, R=1.0, H=0.40, foot=0.62, thick=0.07, mat=mat_ink())
    dish.scale = (ell, 1, 1)
    for sx in (-1, 1):  # handles
        v, f = kit.blob(0.16, (1.0, 1.5, 0.35), noise=0.0, nu=12, nv=8)
        hnd = kit.new_mesh_obj("handle", v, f, mats=mat_ink(), parent=root)
        kit.subsurf(hnd, 1)
        hnd.location = (sx * (ell + 0.07), 0, 0.35)
    kit.mark("dish")
    # tomato-cream sauce filling the dish
    ol = wobble(44, 0.90, amp=0.02, seed=6)
    ol[:, 0] *= ell
    fill = slab("fill", ol, 0.05, tm("soft"), rings=5, base=C(0.93, 0.42, 0.14),
                zfun=lambda v, t: 0.26 + 0.08 * (1 - t ** 2) + 0.02 * fbm(v, 7, 4.0, 2))
    fill.parent = root
    kit.mark("sauce")
    bpy.context.view_layer.update()
    pen = _templates([penne(rs, 90 + i) for i in range(3)])
    scatter_on(root, rs, pen, 30, 0.76, 1.0, sink=0.035, tilt=16, mind=0.22, ell=ell)
    scatter_on(root, rs, pen, 16, 0.62, 1.0, sink=0.03, tilt=24, mind=0.26, ell=ell)
    kit.mark("pasta")
    # browned cheese on top; the rim and a few gaps keep the penne visible
    holes = [(rs.uniform(-0.7, 0.7) * ell, rs.uniform(-0.5, 0.5), rs.uniform(0.13, 0.20)) for _ in range(6)]
    melt(root, rs, lambda x, y: (x / (ell * 0.66)) ** 2 + (y / 0.60) ** 2 < 1 + 0.25 * math.sin(5 * math.atan2(y, x) + 1),
         holes=holes)
    kit.mark("cheese")
    placed = []
    mush = tpl("mushroom")
    scatter_on(root, rs, mush, 7, 0.56, 2.2, sink=0.012, tilt=14, mind=0.40, ell=ell, placed=placed)
    ham = tpl("ham")
    scatter_on(root, rs, ham, 8, 0.58, 1.6, sink=0.012, tilt=14, mind=0.30, ell=ell, placed=placed)
    parsley = tpl("parsley")
    scatter_on(root, rs, parsley, 50, 0.70, 2.0, tilt=30, lift=0.004, ell=ell)
    kit.mark("toppings")
    frame(elev=32, target_z=0.3)


# ----------------------------------------------------------------------------
# pita
# ----------------------------------------------------------------------------
def pita_half(parent, rs, seed, L=1.25, R=0.40):
    """Half of a rolled pita: a flatbread tube, open (cut) end at +X showing the filling."""
    root = kit.empty("PitaHalf", parent)
    n, m = 12, 28
    verts, cols = [], []
    for i in range(n):
        u = i / (n - 1)
        x = -L / 2 + L * u
        closed = smoothstep(0.22, 0.0, u)       # folded/closed end
        rr = R * (1 - 0.55 * closed ** 1.5) * (1 + 0.03 * math.sin(u * 9 + seed)) * (1 + 0.10 * smoothstep(0.8, 1.0, u))
        for j in range(m):
            a = 2 * np.pi * j / m
            ry = rr * (1 + 0.04 * math.sin(3 * a + seed))
            verts.append((x, ry * math.cos(a), R + 0.86 * ry * math.sin(a)))
    verts = np.array(verts)
    nz = fbm(verts, seed, 4.5, 3)
    col = mixc(C(1.0, 0.84, 0.52), C(0.84, 0.50, 0.16), smoothstep(-0.25, 0.45, nz))
    grill = smoothstep(0.80, 0.97, np.sin(verts[:, 0] * 17 + verts[:, 1] * 5)) * (verts[:, 2] > R * 1.15)
    col = col * (1 - 0.62 * grill[:, None])
    faces = kit.grid_faces(n, m, wrap_v=True)
    nb = len(verts)
    verts = np.concatenate([verts, [[-L / 2 - 0.03, 0, R]]])
    col = np.concatenate([col, [C(0.9, 0.7, 0.4)]])
    for j in range(m):
        faces.append((nb, (j + 1) % m, j))
    bread = kit.new_mesh_obj("pita", verts, faces, mats=_mat("S_bread", lambda: kit.mat_vcol(
        "S_bread", rough=0.62, sheen=0.3, grain=0.08, grain_scale=24.0, bump=0.25, bump_scale=26.0)), colors=col, parent=root)
    kit.solidify(bread, 0.045, offset=-1.0)
    kit.subsurf(bread, 2)
    kit.mark("bread")
    # filling visible at the cut: chicken, lettuce, tomato, red onion, sauce
    x0 = L / 2 - 0.03
    for j in range(7):
        a, d = rs.uniform(0, 2 * np.pi), (R - 0.12) * math.sqrt(rs.uniform(0, 1))
        v, f = kit.blob(0.13 * rs.uniform(0.85, 1.2), (0.8, 1.2, 0.9), noise=0.25, freq=2.0, seed=seed + j, nu=10, nv=7)
        w = np.clip(0.5 + fbm(v, seed + j, 14.0, 2), 0, 1)
        o = colored("chicken", v, f, tm("meat"), mixc(C(1.0, 0.84, 0.56), C(0.86, 0.52, 0.18), w), sub=1, parent=root)
        o.location = (x0 + rs.uniform(0.0, 0.08), d * math.cos(a), R + 0.86 * d * math.sin(a))
        o.rotation_euler = (rs.uniform(0, 6), 0, 0)
    for j in range(5):
        a, d = rs.uniform(0, 2 * np.pi), (R - 0.10) * rs.uniform(0.6, 1.0)
        lf = lettuce_leaf(rs, seed + 20 + j, R=0.24)
        lf.parent = root
        lf.location = (x0 + 0.06, d * math.cos(a), R + 0.86 * d * math.sin(a))
        lf.rotation_euler = (rs.uniform(0, 6), math.radians(80 + rs.uniform(-20, 20)), 0)
    for j in range(3):
        a, d = rs.uniform(0, 2 * np.pi), (R - 0.14) * rs.uniform(0.3, 1.0)
        v, f = kit.blob(0.115, (0.6, 1.2, 1.0), noise=0.1, seed=seed + 40 + j, nu=10, nv=7)
        o = colored("tom", v, f, tm("gloss"), C(0.84, 0.10, 0.07), sub=1, parent=root)
        o.location = (x0 + 0.07, d * math.cos(a), R + 0.86 * d * math.sin(a))
    for j in range(3):
        a, d = rs.uniform(0, 2 * np.pi), (R - 0.14) * rs.uniform(0.3, 1.0)
        v, f, c = pizza._ring(0.10, 0.018, 1.5, C(0.58, 0.10, 0.40), C(0.99, 0.90, 0.95), seed + 50 + j, nmaj=16)
        o = colored("onion", v, f, tm("veg"), c, sub=1, parent=root)
        o.location = (x0 + 0.10, d * math.cos(a), R + 0.86 * d * math.sin(a))
        o.rotation_euler = (rs.uniform(0, 6), math.radians(90 + rs.uniform(-25, 25)), 0)
    for j in range(3):
        a, d = rs.uniform(0, 2 * np.pi), (R - 0.16) * rs.uniform(0.2, 1.0)
        v, f = kit.blob(0.09, (0.6, 1.3, 0.9), noise=0.2, seed=seed + 60 + j, nu=10, nv=7)
        o = colored("sauce", v, f, tm("white"), C(1.0, 0.99, 0.95), sub=1, parent=root)
        o.location = (x0 + 0.09, d * math.cos(a), R + 0.86 * d * math.sin(a))
    kit.mark("filling")
    return root


def scene_pita():
    kit.reset()
    rs = np.random.RandomState(51)
    root = kit.empty("Pita")
    # paper: cream sheet with a saffron check, corners slightly curled
    n = 81
    g = np.linspace(-1.12, 1.12, n)
    X, Y = np.meshgrid(g, g, indexing="ij")
    d = np.maximum(np.abs(X), np.abs(Y))
    Z = 0.006 + 0.10 * smoothstep(0.82, 1.12, d) ** 2 * (0.6 + 0.4 * np.sin(X * 2 + Y * 3)) + 0.004 * np.sin(X * 5) * np.sin(Y * 4)
    v = np.stack([X, Y, Z], -1).reshape(-1, 3)
    chk = ((np.floor((X + 5) / 0.28) + np.floor((Y + 5) / 0.28)) % 2 == 0).reshape(-1)
    col = np.where(chk[:, None], hexc("#F6EFE2")[:3], np.array(hexc("#E9A83A")[:3]) * 1.0)
    paper = kit.new_mesh_obj("paper", v, kit.grid_faces(n, n), mats=mat_paper(), colors=col, parent=root)
    kit.solidify(paper, 0.008, offset=1.0)
    paper.rotation_euler = (0, 0, math.radians(20))
    kit.mark("paper")
    a = pita_half(root, rs, 3)
    a.location = (-0.30, 0.22, 0.02)
    a.rotation_euler = (0, 0, math.radians(-150))
    b = pita_half(root, rs, 9)
    b.location = (0.28, -0.18, 0.02)
    b.rotation_euler = (0, math.radians(-14), math.radians(-52))
    b.location.z = 0.14
    frame(elev=30, target_z=0.35)


# ----------------------------------------------------------------------------
# drinks
# ----------------------------------------------------------------------------
def glass_shell(parent, prof_out, thick=0.03, segs=48):
    """Glass wall from an outer profile [(r, z), ...] going bottom -> rim."""
    po = np.array(prof_out, dtype=float)
    pin = po[::-1].copy()
    pin[:, 0] = np.maximum(pin[:, 0] - thick, 0.001)
    pin[-1] = (0.001, po[0][1] + thick * 2.2)
    pin[-2, 1] = max(pin[-2, 1], po[0][1] + thick * 2.2)
    prof = np.concatenate([[(0.001, po[0][1])], po, pin])
    v, f = kit.lathe(prof, segs)
    o = kit.new_mesh_obj("glass", v, f, mats=mat_glass(), parent=parent)
    kit.subsurf(o, 2)
    return o


def liquid(parent, prof_out, thick, z_top, mat, segs=48, z_bot=None, cols=None):
    """Liquid volume that follows the inside of a glass up to z_top. cols=(bottom, top) -> vertex colours."""
    po = np.array(prof_out, dtype=float)
    zb = (po[0][1] + thick * 2.4) if z_bot is None else z_bot
    zs = np.linspace(zb, z_top, 10)
    rs_ = np.interp(zs, po[:, 1], po[:, 0]) - thick - 0.006
    prof = [(0.001, zb)] + [(max(r, 0.002), z) for r, z in zip(rs_, zs)] + [(rs_[-1] * 0.6, z_top + 0.004), (0.001, z_top + 0.004)]
    v, f = kit.lathe(np.array(prof), segs)
    colors = None
    if cols is not None:
        colors = mixc(np.asarray(cols[0]), np.asarray(cols[1]), smoothstep(zb, z_top, v[:, 2]) ** 1.5)
    o = kit.new_mesh_obj("liquid", v, f, mats=mat, parent=parent, colors=colors)
    kit.subsurf(o, 1)
    return o, float(rs_[-1])


def lemon_slice(rs, r=0.26):
    n = 32
    ol = wobble(n, r, amp=0.01, seed=3)

    def cf(v, t):
        ang = np.arctan2(v[:, 1], v[:, 0])
        seg = np.abs(np.sin(ang * 4.5))
        c = mixc(C(1.0, 0.96, 0.70), C(1.0, 0.84, 0.20), smoothstep(0.12, 0.4, seg) * smoothstep(0.10, 0.22, t) *
                 (1 - smoothstep(0.76, 0.82, t)))
        pith = smoothstep(0.78, 0.84, t) * (1 - smoothstep(0.90, 0.94, t))
        c = c * (1 - pith[:, None]) + C(1.0, 0.97, 0.80)[None] * pith[:, None]
        rind = smoothstep(0.90, 0.95, t)
        return c * (1 - rind[:, None]) + C(1.0, 0.80, 0.06)[None] * rind[:, None]

    return slab("lemon", ol, 0.035, tm("veg"), rings=8, colfun=cf)


def ice_cube(rs, s=0.20):
    v, f = kit.box(s, s, s)
    o = kit.new_mesh_obj("ice", v, f, mats=_mat("S_ice", lambda: kit.material(
        "S_ice", color=srgb(0.90, 0.96, 1.0), rough=0.08, coat=1.0, alpha=0.55, emission=srgb(0.9, 0.96, 1.0),
        emission_strength=0.5)))
    b = o.modifiers.new("Bevel", "BEVEL")
    b.width = s * 0.2
    b.segments = 3
    kit.subsurf(o, 1)
    return o


def straw(parent, p0, p1, r=0.035):
    n = 24
    p0, p1 = np.array(p0, dtype=float), np.array(p1, dtype=float)
    sp = np.array([p0 + (p1 - p0) * t for t in np.linspace(0, 1, n)])
    v, f = kit.tube(sp, r, nseg=10, caps=True)
    idx = np.arange(len(v))
    seg = np.minimum(idx // 10, n - 1)
    stripe = ((seg + (idx % 10) // 2) % 4) < 2
    col = np.where(stripe[:, None], hexc("#6E1B2E")[:3], hexc("#F6EFE2")[:3])
    return colored("straw", v, f, mat_paper(), col, sub=1, parent=parent)


def scene_lemonade():
    kit.reset()
    rs = np.random.RandomState(61)
    sc = bpy.context.scene
    sc.cycles.transparent_max_bounces = 24
    root = kit.empty("Lemonade")
    prof = [(0.36, 0.0), (0.40, 0.03), (0.42, 0.5), (0.45, 1.1), (0.48, 1.62), (0.485, 1.70)]
    th = 0.03
    glass_shell(root, prof, th)
    glint(root, prof)
    kit.mark("glass")
    liq, rtop = liquid(root, prof, th, 1.42, mat_liquid_v(), cols=(C(1.0, 0.93, 0.50), C(1.0, 0.86, 0.26)))
    kit.mark("liquid")
    # lemon slices pressed against the glass + one on the rim
    ls = _templates([lemon_slice(rs)])
    for (a, z, tl) in ((-1.95, 0.52, 1.52), (-0.95, 1.02, 1.54), (-2.5, 1.12, 1.50)):
        rr = np.interp(z, [q[1] for q in prof], [q[0] for q in prof]) - th - 0.02
        o = kit.instance(ls[0], (rr * math.cos(a), rr * math.sin(a), z), (0, 0, 0), 0.85, root)
        o.rotation_euler = (Euler((0, 0, a)).to_quaternion() @ Euler((0, tl, 0)).to_quaternion()).to_euler()
    o = kit.instance(ls[0], (0.47, -0.12, 1.66), (math.radians(90), 0, math.radians(60)), 1.05, root)
    kit.mark("lemon")
    ice = _templates([ice_cube(rs)])
    for (x, y, z) in ((-0.12, -0.14, 1.40), (0.14, -0.02, 1.44), (-0.05, 0.16, 1.38), (0.02, -0.02, 1.56), (-0.2, 0.05, 1.20),
                      (0.16, -0.18, 1.18)):
        kit.instance(ice[0], (x, y, z), (rs.uniform(0, 1), rs.uniform(0, 1), rs.uniform(0, 3)), rs.uniform(0.9, 1.1), root)
    kit.mark("ice")
    basil = tpl("basil")
    for (x, y, yaw, pitch) in ((-0.16, 0.10, 2.2, -0.5), (-0.26, -0.04, 3.4, -0.3), (-0.08, 0.2, 1.2, -0.7), (-0.2, 0.16, 2.8, -0.9)):
        kit.instance(basil[1], (x, y, 1.62), (0.2, pitch, yaw), 1.25, root)
    kit.mark("mint")
    straw(root, (0.05, 0.10, 0.25), (0.30, 0.34, 2.30))
    kit.mark("straw")
    frame(elev=14, target_z=1.1, fade=0.07, alpha_denoise=5)


def mat_cola():
    """Dark glossy liquid coloured by vertex colours: deep brown that glows amber where the vertex colour is lighter."""
    return _mat("S_cola", lambda: _glow(kit.mat_vcol("S_cola", rough=0.16, coat=0.7, coat_rough=0.06), 0.30))


def scene_cola():
    """A glass of cola: a plain tumbler (no brand shape, no lettering), ice, a slice of lemon on the rim, a straw."""
    kit.reset()
    rs = np.random.RandomState(83)
    bpy.context.scene.cycles.transparent_max_bounces = 24
    root = kit.empty("Cola")
    prof = [(0.33, 0.0), (0.37, 0.03), (0.39, 0.45), (0.435, 1.05), (0.495, 1.58), (0.50, 1.66)]
    th = 0.03
    pr, pz = [q[0] for q in prof], [q[1] for q in prof]
    glass_shell(root, prof, th)
    glint(root, prof)
    kit.mark("glass")
    top = 1.34
    liquid(root, prof, th, top, mat_cola(), cols=(C(0.075, 0.018, 0.010), C(0.46, 0.15, 0.035)))
    # the fizz: a pale ring of foam where the drink meets the glass
    rf = float(np.interp(top, pz, pr)) - th - 0.004
    a = np.linspace(0, 2 * np.pi, 56, endpoint=False)
    ring = np.stack([np.cos(a) * (rf - 0.045), np.sin(a) * (rf - 0.045), np.full(56, top + 0.012)], 1)
    ring = np.concatenate([ring, ring[:1]])
    rad = 0.048 * (1 + 0.22 * np.sin(a * 7 + 1.0) * np.sin(a * 3))
    v, f = kit.tube(ring, np.concatenate([rad, rad[:1]]), nseg=8, squash=0.55, caps=False)
    colored("fizz", v, f, tm("white"), C(0.93, 0.78, 0.58), sub=1, parent=root)
    # bubbles climbing the inside of the glass
    bub = _templates([colored("bubble", *kit.sphere(0.017, 8, 5), mat_liquid("S_cola_bubble", srgb(0.90, 0.56, 0.30), 1.0, 0.7),
                              C(1, 1, 1), sub=0)])
    for j in range(44):
        ang = rs.uniform(0, 2 * np.pi)
        z = 0.16 + (top - 0.22) * rs.uniform(0, 1) ** 0.6  # more of them near the top
        r = float(np.interp(z, pz, pr)) - th - 0.003
        kit.instance(bub[0], (r * math.cos(ang), r * math.sin(ang), z), (0, 0, 0), rs.uniform(0.45, 1.2), root)
    kit.mark("liquid")
    ice = _templates([ice_cube(rs, s=0.23)])
    for (x, y, z) in ((-0.16, -0.16, 1.35), (0.15, -0.08, 1.39), (-0.04, 0.17, 1.34), (0.0, -0.05, 1.56), (0.17, 0.12, 1.50),
                      (-0.21, 0.06, 1.14), (0.17, -0.19, 1.12), (0.19, 0.14, 1.20)):
        kit.instance(ice[0], (x, y, z), (rs.uniform(0, 1), rs.uniform(0, 1), rs.uniform(0, 3)), rs.uniform(0.9, 1.1), root)
    kit.mark("ice")
    ls = _templates([lemon_slice(rs)])
    kit.instance(ls[0], (-0.44, -0.21, 1.61), (math.radians(90), 0, math.radians(142)), 1.12, root)
    kit.mark("lemon")
    straw(root, (0.02, 0.08, 0.25), (0.30, 0.36, 2.25))
    kit.mark("straw")
    frame(elev=14, target_z=1.1, fade=0.07, alpha_denoise=5)


def scene_beer():
    kit.reset()
    rs = np.random.RandomState(71)
    bpy.context.scene.cycles.transparent_max_bounces = 24
    root = kit.empty("Beer")
    prof = [(0.34, 0.0), (0.37, 0.03), (0.39, 0.4), (0.44, 1.0), (0.50, 1.32), (0.50, 1.50), (0.485, 1.70), (0.49, 1.76)]
    th = 0.03
    glass_shell(root, prof, th)
    glint(root, prof, z0=0.2, z1=0.7)
    kit.mark("glass")
    liquid(root, prof, th, 1.40, mat_liquid_v(), cols=(C(1.0, 0.85, 0.22), C(0.98, 0.70, 0.06)))
    kit.mark("beer")
    # foam head
    mb = bpy.data.metaballs.new("FoamMB")
    mb.resolution = 0.035
    mb.render_resolution = 0.035
    for j in range(70):
        a, d = rs.uniform(0, 2 * np.pi), 0.40 * math.sqrt(rs.uniform(0, 1))
        el = mb.elements.new(type="BALL")
        el.radius = rs.uniform(0.13, 0.22)
        el.co = (d * math.cos(a), d * math.sin(a), 1.50 + rs.uniform(0, 0.24) + 0.14 * (1 - (d / 0.4) ** 2))
    for j in range(5):  # a little foam running down the side
        el = mb.elements.new(type="BALL")
        el.radius = 0.13 - 0.012 * j
        el.co = (0.47 * math.cos(-1.2), 0.47 * math.sin(-1.2), 1.72 - 0.085 * j)
    mo = bpy.data.objects.new("FoamMB", mb)
    kit.link(mo)
    bpy.context.view_layer.update()
    foam = kit.bake(mo)
    foam.parent = root
    foam.data.shade_smooth()
    kit.set_colors(foam.data, np.tile(C(1.0, 0.98, 0.92), (len(foam.data.vertices), 1)))
    foam.data.materials.append(tm("white"))
    kit.mark("foam")
    # bubbles
    bub = _templates([colored("bubble", *kit.sphere(0.022, 8, 5), mat_liquid("S_bubble", srgb(1.0, 0.93, 0.62), 1.0, 0.8), C(1, 1, 1), sub=0)])
    for j in range(46):
        a = rs.uniform(0, 2 * np.pi)
        z = rs.uniform(0.2, 1.35)
        r = (np.interp(z, [p[1] for p in prof], [p[0] for p in prof]) - th - 0.004)
        kit.instance(bub[0], (r * math.cos(a), r * math.sin(a), z), (0, 0, 0), rs.uniform(0.5, 1.3), root)
    kit.mark("beer")
    frame(elev=14, target_z=1.0, fade=0.07, alpha_denoise=5)


def scene_wine():
    kit.reset()
    bpy.context.scene.cycles.transparent_max_bounces = 24
    root = kit.empty("Wine")
    # foot + stem (solid glass), bowl (shell)
    foot = [(0.001, 0.0), (0.40, 0.0), (0.42, 0.012), (0.40, 0.03), (0.16, 0.055), (0.05, 0.10), (0.035, 0.30),
            (0.035, 0.78), (0.06, 0.90), (0.001, 0.92)]
    v, f = kit.lathe(np.array(foot), 48)
    st = kit.new_mesh_obj("stem", v, f, mats=mat_glass(), parent=root)
    kit.subsurf(st, 2)
    prof = [(0.05, 0.88), (0.22, 0.95), (0.40, 1.12), (0.47, 1.36), (0.46, 1.62), (0.40, 1.88), (0.36, 2.02)]
    th = 0.024
    glass_shell(root, prof, th)
    kit.mark("glass")
    wine, _r = liquid(root, prof, th, 1.44, mat_liquid_v(), z_bot=0.94, cols=(C(0.40, 0.02, 0.09), C(0.62, 0.04, 0.13)))
    wine.visible_shadow = False     # its shadow would land far from the foot; the proxy grounds the glass instead
    kit.mark("wine")
    glint(root, prof, z0=0.12, z1=0.86, da=0.11)
    shadow_proxy(root, 0.40, density=0.55)
    kit.mark("glass")
    frame(elev=12, target_z=1.0, fade=0.07, alpha_denoise=5)


def scene_coffee():
    kit.reset()
    root = kit.empty("Coffee")
    plate(root, R=1.0)
    kit.mark("saucer")
    cup = kit.empty("Cup", root, (0, 0, 0.045))
    prof = [(0.001, 0.0), (0.30, 0.0), (0.34, 0.015), (0.50, 0.20), (0.585, 0.44), (0.60, 0.60), (0.585, 0.615),
            (0.56, 0.60), (0.545, 0.44), (0.46, 0.22), (0.30, 0.07), (0.001, 0.06)]
    v, f = kit.lathe(np.array(prof), 64)
    c = kit.new_mesh_obj("cup", v, f, mats=mat_ceramic(), parent=cup)
    kit.subsurf(c, 2)
    # handle
    a = np.linspace(-1.25, 1.25, 14)
    sp = np.stack([0.57 + 0.17 * np.cos(a), np.zeros_like(a), 0.34 + 0.19 * np.sin(a)], 1)
    hv, hf = kit.tube(sp, 0.056, nseg=10, squash=0.75, up=(0, 1, 0))
    h = kit.new_mesh_obj("handle", hv, hf, mats=mat_ceramic(), parent=cup)
    kit.subsurf(h, 2)
    cup.rotation_euler = (0, 0, math.radians(-28))
    kit.mark("cup")
    # cappuccino surface with a latte-art heart (vertex colours on a fine disc)
    ol = kit.circle(96, 0.552)
    ol = kit.circle(180, 0.552)
    pv, pf, pt = kit.patch(ol, rings=80, power=1.0)
    x, y = pv[:, 0] / 0.40, pv[:, 1] / 0.40 + 0.10
    ca, sa = math.cos(math.radians(28)), math.sin(math.radians(28))
    x, y = x * ca - y * sa, x * sa + y * ca
    heart = (x ** 2 + (1.15 * y) ** 2 - 0.5) ** 3 - x ** 2 * (1.15 * y) ** 3 * 1.6
    hm = smoothstep(0.004, -0.004, heart)
    crema = mixc(C(0.34, 0.15, 0.05), C(0.56, 0.30, 0.10), smoothstep(0.55, 1.0, pt))
    crema = crema * (1 + 0.10 * fbm(pv, 3, 9.0, 2))[:, None]
    milk = np.tile(C(1.0, 0.95, 0.84), (len(pv), 1)) * (1 - 0.06 * smoothstep(0.0, 0.5, np.hypot(x, y - 0.2)))[:, None]
    col = crema * (1 - hm[:, None]) + milk * hm[:, None]
    pv[:, 2] = 0.565 + 0.006 * hm + 0.012 * smoothstep(0.9, 1.0, pt)
    kit.new_mesh_obj("foam", pv, pf, mats=_mat("S_foam", lambda: kit.mat_vcol("S_foam", rough=0.6)), colors=col, parent=cup)
    kit.mark("drink")
    frame(elev=34, target_z=0.3)


SCENES = {
    "fries": scene_fries, "kids": scene_kids, "salad": scene_salad, "pasta-krewetki": scene_pasta_krewetki,
    "pasta-spaghetti": scene_pasta_spaghetti, "pasta-penne": scene_pasta_penne, "pita": scene_pita,
    "lemonade": scene_lemonade, "cola": scene_cola, "beer": scene_beer, "wine": scene_wine, "coffee": scene_coffee,
}


def scene(name):
    return SCENES[name]()
