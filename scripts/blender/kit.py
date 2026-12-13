"""kit.py — shared toolkit for the 3D illustrations (Blender bpy + Cycles CPU).

Scene reset, colour management, lights, shadow catcher, cameras, materials,
mesh building (numpy) and PNG -> WebP export with an alpha channel.
"""
import math
import os
import random

import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

# ----------------------------------------------------------------------------
# brand palette
# ----------------------------------------------------------------------------
PALETTE = {
    "cream": "#F6EFE2",
    "wine": "#6E1B2E",
    "saffron": "#E9A83A",
    "forest": "#21402E",
    "tomato": "#CF472B",
    "plum": "#35263F",
    "ink": "#1A1317",
}


def _s2l(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hexc(h, a=1.0):
    """'#RRGGBB' (sRGB) -> linear RGBA for the Principled BSDF."""
    h = PALETTE.get(h, h).lstrip("#")
    return (_s2l(int(h[0:2], 16) / 255), _s2l(int(h[2:4], 16) / 255), _s2l(int(h[4:6], 16) / 255), a)


def srgb(r, g, b, a=1.0):
    """sRGB 0..1 -> linear RGBA."""
    return (_s2l(r), _s2l(g), _s2l(b), a)


def rgb3(c):
    return np.array(c[:3], dtype=float)


# ----------------------------------------------------------------------------
# noise (sum of sines: smooth, deterministic, no dependencies)
# ----------------------------------------------------------------------------
def fbm(p, seed=0, freq=1.0, octaves=3, gain=0.5, lac=2.0):
    p = np.asarray(p, dtype=float)
    rs = np.random.RandomState(seed % (2**31))
    out = np.zeros(p.shape[:-1])
    amp, tot = 1.0, 0.0
    for o in range(octaves):
        k = 5
        d = rs.normal(size=(k, p.shape[-1]))
        d /= np.linalg.norm(d, axis=1, keepdims=True)
        ph = rs.uniform(0, 2 * np.pi, k)
        fr = freq * lac**o * rs.uniform(0.7, 1.3, k)
        v = np.sin(p @ (d * fr[:, None]).T + ph).mean(-1)
        out += amp * v * 1.7
        tot += amp
        amp *= gain
    return out / tot


def smoothstep(a, b, x):
    t = np.clip((np.asarray(x, dtype=float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def ease(t):
    """smooth in/out 0..1 (smootherstep)."""
    t = min(1.0, max(0.0, t))
    return t * t * t * (t * (6 * t - 15) + 10)


# ----------------------------------------------------------------------------
# scene
# ----------------------------------------------------------------------------
def scene():
    return bpy.context.scene


def reset(samples=64, look="AgX - Medium High Contrast", exposure=0.0):
    global SHADOW_FADE, ALPHA_DENOISE
    SHADOW_FADE = 0.0
    ALPHA_DENOISE = 0
    PARTS.clear()
    _MARKED.clear()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    c = sc.cycles
    c.device = "CPU"
    c.samples = samples
    c.use_adaptive_sampling = True
    c.adaptive_threshold = 0.03
    c.adaptive_min_samples = 12
    c.use_denoising = True
    try:
        c.denoiser = "OPENIMAGEDENOISE"
        c.denoising_input_passes = "RGB_ALBEDO_NORMAL"
        c.denoising_prefilter = "FAST"
        c.denoising_quality = "HIGH"
    except Exception:
        pass
    c.max_bounces = 6
    c.diffuse_bounces = 2
    c.glossy_bounces = 3
    c.transmission_bounces = 8
    c.transparent_max_bounces = 8
    c.volume_bounces = 0
    c.caustics_reflective = False
    c.caustics_refractive = False
    c.sample_clamp_indirect = 3.0
    c.sample_clamp_direct = 0.0
    c.blur_glossy = 0.5
    sc.render.film_transparent = True
    sc.render.use_persistent_data = True
    sc.render.threads_mode = "AUTO"
    sc.render.resolution_percentage = 100
    sc.render.resolution_x = 1024  # square frame (fit_camera depends on it)
    sc.render.resolution_y = 1024
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGBA"
    sc.render.image_settings.color_depth = "8"
    sc.render.image_settings.compression = 30
    sc.view_settings.view_transform = "AgX"
    sc.view_settings.look = look
    sc.view_settings.exposure = exposure
    sc.view_settings.gamma = 1.0
    # world: dim and neutral
    w = bpy.data.worlds.new("World")
    sc.world = w
    try:
        w.use_nodes = True
    except Exception:
        pass
    bg = w.node_tree.nodes.get("Background")
    if bg is None:
        nt = w.node_tree
        bg = nt.nodes.new("ShaderNodeBackground")
        out = nt.nodes.new("ShaderNodeOutputWorld")
        nt.links.new(bg.outputs[0], out.inputs[0])
    bg.inputs[0].default_value = (0.92, 0.91, 0.93, 1.0)
    bg.inputs[1].default_value = 0.30
    return sc


def link(obj, parent=None):
    if obj.name not in bpy.context.scene.collection.objects:
        bpy.context.scene.collection.objects.link(obj)
    if parent is not None:
        obj.parent = parent
    return obj


def empty(name, parent=None, loc=(0, 0, 0)):
    e = bpy.data.objects.new(name, None)
    e.location = loc
    return link(e, parent)


PARTS = {}       # part key -> its objects, in the order the scene was built (see mark)
_MARKED = set()  # names of the objects that already belong to a part


def mark(key):
    """Everything put into the scene since the last mark() is the part `key` (calls may share a key).

    The whole renders do not care; layers.py reads PARTS to render a dish part by part."""
    new = [o for o in bpy.context.scene.collection.objects
           if o.type in {"MESH", "CURVE", "META"} and o.name != "Catcher" and o.name not in _MARKED]
    _MARKED.update(o.name for o in new)
    PARTS.setdefault(key, []).extend(new)
    return new


def look_at(obj, target):
    d = Vector(target) - obj.location
    obj.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()


def area_light(name, loc, target, energy, size, color, shape="DISK", shadow=True, spread=None):
    L = bpy.data.lights.new(name, "AREA")
    L.shape = shape
    L.size = size
    L.energy = energy
    L.color = color
    L.use_shadow = shadow
    if spread is not None:
        L.spread = spread
    o = bpy.data.objects.new(name, L)
    o.location = loc
    look_at(o, target)
    return link(o)


def lights(kind="34", target=(0, 0, 0.2), scale=1.0, power=1.0, key_shadow_only=False):
    """One large warm key light from the upper left, a cooler fill from the right
    and a rim light from behind. kind: '34' (3/4 view) or 'top' (top-down)."""
    s = scale
    t = Vector(target)
    warm = (1.0, 0.86, 0.70)
    cool = (0.80, 0.88, 1.0)
    rimc = (1.0, 0.93, 0.84)
    if kind == "top":
        key = area_light("Key", t + Vector((-3.4, 3.0, 4.6)) * s, t, 470 * power * s * s, 3.6 * s, warm)
        fill = area_light("Fill", t + Vector((4.6, -1.6, 3.4)) * s, t, 95 * power * s * s, 6.0 * s, cool)
        rim = area_light("Rim", t + Vector((2.6, 4.6, 1.5)) * s, t, 140 * power * s * s, 3.0 * s, rimc)
    else:
        key = area_light("Key", t + Vector((-4.4, -2.6, 5.4)) * s, t, 560 * power * s * s, 4.0 * s, warm)
        fill = area_light("Fill", t + Vector((5.2, -3.4, 2.2)) * s, t, 60 * power * s * s, 6.0 * s, cool)
        rim = area_light("Rim", t + Vector((1.8, 5.6, 3.4)) * s, t, 380 * power * s * s, 3.2 * s, rimc)
        w = bpy.context.scene.world
        if w and w.node_tree:
            bgn = w.node_tree.nodes.get("Background")
            if bgn:
                bgn.inputs[1].default_value = 0.22
    if key_shadow_only:
        # only the key light (and the world) may darken the shadow catcher:
        # fill and rim are light-linked away from it, so the contact shadow stays compact
        cat = bpy.data.objects.get("Catcher")
        if cat is not None:
            coll = bpy.data.collections.new("CatcherLink")
            coll.objects.link(cat)
            coll.collection_objects[0].light_linking.link_state = "EXCLUDE"
            fill.light_linking.receiver_collection = coll
            rim.light_linking.receiver_collection = coll
    return key, fill, rim


def shadow_catcher(z=0.0, size=40.0):
    me = bpy.data.meshes.new("Catcher")
    h = size / 2
    me.from_pydata([(-h, -h, z), (h, -h, z), (h, h, z), (-h, h, z)], [], [(0, 1, 2, 3)])
    o = bpy.data.objects.new("Catcher", me)
    o.is_shadow_catcher = True
    m = bpy.data.materials.new("CatcherMat")
    o.data.materials.append(m)
    return link(o)


# ----------------------------------------------------------------------------
# cameras
# ----------------------------------------------------------------------------
def camera_top(ortho_scale, center=(0, 0), z=10.0):
    cd = bpy.data.cameras.new("Cam")
    cd.type = "ORTHO"
    cd.ortho_scale = ortho_scale
    cd.clip_start = 0.1
    cd.clip_end = 100
    cam = bpy.data.objects.new("Cam", cd)
    cam.location = (center[0], center[1], z)
    cam.rotation_euler = (0, 0, 0)
    link(cam)
    bpy.context.scene.camera = cam
    return cam


def camera_34(elev=40.0, azim=0.0, lens=85.0, target=(0, 0, 0), dist=12.0):
    """Perspective camera: elev = angle above the horizon, azim = rotation around Z
    (0 = looking from -Y towards +Y)."""
    cd = bpy.data.cameras.new("Cam")
    cd.lens = lens
    cd.sensor_width = 36
    cd.clip_start = 0.1
    cd.clip_end = 200
    cam = bpy.data.objects.new("Cam", cd)
    e, a = math.radians(elev), math.radians(azim)
    t = Vector(target)
    cam.location = t + Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e))) * dist
    look_at(cam, t)
    link(cam)
    bpy.context.scene.camera = cam
    return cam


def world_coords(objs, max_pts=4000):
    """World-space vertex coordinates (modifiers applied) of a list of objects."""
    dg = bpy.context.evaluated_depsgraph_get()
    out = []
    for o in objs:
        if o.type not in {"MESH", "CURVE", "META", "FONT", "SURFACE"}:
            continue
        ev = o.evaluated_get(dg)
        try:
            me = ev.to_mesh()
        except Exception:
            continue
        n = len(me.vertices)
        if n == 0:
            ev.to_mesh_clear()
            continue
        co = np.empty(n * 3, dtype=np.float32)
        me.vertices.foreach_get("co", co)
        co = co.reshape(-1, 3)
        if n > max_pts:
            co = co[:: max(1, n // max_pts)]
        mw = np.array(ev.matrix_world)
        co = co @ mw[:3, :3].T + mw[:3, 3]
        out.append(co)
        ev.to_mesh_clear()
    return np.concatenate(out) if out else np.zeros((0, 3))


def fit_camera(cam, coords, margin=0.06):
    """Move the camera so the points `coords` (N,3) fill the frame, leaving `margin` on each side."""
    dg = bpy.context.evaluated_depsgraph_get()
    flat = [float(v) for v in np.asarray(coords, dtype=float).reshape(-1)]
    k = 1.0 - 2.0 * margin
    cd = cam.data
    if cd.type == "ORTHO":
        loc, scale = cam.camera_fit_coords(dg, flat)
        cam.location = loc
        cd.ortho_scale = scale / k
    else:
        sw = cd.sensor_width
        cd.sensor_width = sw * k
        bpy.context.view_layer.update()
        dg = bpy.context.evaluated_depsgraph_get()
        loc, _ = cam.camera_fit_coords(dg, flat)
        cd.sensor_width = sw
        cam.location = loc
    bpy.context.view_layer.update()


# ----------------------------------------------------------------------------
# materials
# ----------------------------------------------------------------------------
class Nodes:
    """Thin wrapper around a material's node tree."""

    def __init__(self, mat):
        self.mat = mat
        self.nt = mat.node_tree
        self.bsdf = next(n for n in self.nt.nodes if n.bl_idname == "ShaderNodeBsdfPrincipled")
        self.out = next(n for n in self.nt.nodes if n.bl_idname == "ShaderNodeOutputMaterial")

    def n(self, kind, **kw):
        node = self.nt.nodes.new(kind)
        for k, v in kw.items():
            setattr(node, k, v)
        return node

    def link(self, a, b):
        self.nt.links.new(a, b)

    def set(self, **kw):
        for k, v in kw.items():
            self.bsdf.inputs[k.replace("_", " ")].default_value = v

    def coords(self, kind="Object"):
        tc = self.n("ShaderNodeTexCoord")
        return tc.outputs[kind]

    def noise(self, scale=5.0, detail=3.0, rough=0.55, coords=None, distortion=0.0, dim="3D"):
        nz = self.n("ShaderNodeTexNoise")
        nz.noise_dimensions = dim
        nz.inputs["Scale"].default_value = scale
        nz.inputs["Detail"].default_value = detail
        nz.inputs["Roughness"].default_value = rough
        nz.inputs["Distortion"].default_value = distortion
        self.link(coords if coords is not None else self.coords(), nz.inputs["Vector"])
        return nz

    def ramp(self, fac, stops, interp="LINEAR"):
        """stops: [(pos, rgba), ...]"""
        r = self.n("ShaderNodeValToRGB")
        cr = r.color_ramp
        cr.interpolation = interp
        while len(cr.elements) < len(stops):
            cr.elements.new(0.5)
        for el, (pos, colr) in zip(cr.elements, stops):
            el.position = pos
            el.color = colr
        self.link(fac, r.inputs["Fac"])
        return r

    def mix(self, fac, a, b, blend="MIX"):
        m = self.n("ShaderNodeMix")
        m.data_type = "RGBA"
        m.blend_type = blend
        m.clamp_factor = True
        for sock, val in ((m.inputs[0], fac), (m.inputs[6], a), (m.inputs[7], b)):
            if hasattr(val, "is_linked") or isinstance(val, bpy.types.NodeSocket):
                self.link(val, sock)
            else:
                sock.default_value = val
        return m.outputs[2]

    def math(self, op, a, b=None):
        m = self.n("ShaderNodeMath", operation=op)
        for sock, val in ((m.inputs[0], a), (m.inputs[1], b)):
            if val is None:
                continue
            if isinstance(val, bpy.types.NodeSocket):
                self.link(val, sock)
            else:
                sock.default_value = val
        return m.outputs[0]

    def bump(self, height, strength=0.3, distance=0.02):
        b = self.n("ShaderNodeBump")
        b.inputs["Strength"].default_value = strength
        b.inputs["Distance"].default_value = distance
        self.link(height, b.inputs["Height"])
        self.link(b.outputs[0], self.bsdf.inputs["Normal"])
        return b

    def attr(self, name="Col"):
        a = self.n("ShaderNodeAttribute")
        a.attribute_name = name
        return a


USE_SSS = False  # SSS costs ~40% render time for a barely visible gain; switch on for a hero shot if wanted


def material(name, color=(0.8, 0.8, 0.8, 1), rough=0.5, sss=0.0, sss_radius=(1.0, 0.4, 0.2), sss_scale=0.05,
             coat=0.0, coat_rough=0.08, sheen=0.0, spec=0.5, metallic=0.0, transmission=0.0, ior=1.45,
             emission=None, emission_strength=1.0, alpha=1.0):
    m = bpy.data.materials.new(name)
    try:
        if m.node_tree is None:
            m.use_nodes = True
    except Exception:
        pass
    N = Nodes(m)
    b = N.bsdf.inputs
    b["Base Color"].default_value = tuple(color[:3]) + (1.0,)
    b["Roughness"].default_value = rough
    b["Metallic"].default_value = metallic
    b["Specular IOR Level"].default_value = spec
    b["IOR"].default_value = ior
    b["Subsurface Weight"].default_value = sss if USE_SSS else 0.0
    b["Subsurface Radius"].default_value = sss_radius
    b["Subsurface Scale"].default_value = sss_scale
    b["Coat Weight"].default_value = coat
    b["Coat Roughness"].default_value = coat_rough
    b["Sheen Weight"].default_value = sheen
    b["Sheen Roughness"].default_value = 0.5
    b["Transmission Weight"].default_value = transmission
    b["Alpha"].default_value = alpha
    if emission is not None:
        b["Emission Color"].default_value = tuple(emission[:3]) + (1.0,)
        b["Emission Strength"].default_value = emission_strength
    try:
        N.bsdf.subsurface_method = "RANDOM_WALK"
    except Exception:
        pass
    m["_nodes"] = 1
    return m


def mat_vcol(name, attr="Col", grain=0.0, grain_scale=30.0, bump=0.0, bump_scale=40.0, speck=None, **kw):
    """Material coloured by a vertex-colour attribute (+ optional grain and bump)."""
    m = material(name, **kw)
    N = Nodes(m)
    a = N.attr(attr)
    colr = a.outputs["Color"]
    if grain > 0:
        nz = N.noise(scale=grain_scale, detail=2.0)
        r = N.ramp(nz.outputs["Fac"], [(0.25, (1 - grain, 1 - grain, 1 - grain, 1)), (0.75, (1 + grain * 0.4,) * 3 + (1,))])
        colr = N.mix(1.0, colr, r.outputs["Color"], "MULTIPLY")
    if speck is not None:
        # speck = (rgba, scale, lo, hi): specks of another colour (e.g. the fat in salami)
        sc_, sscale, lo, hi = speck
        oi = N.n("ShaderNodeObjectInfo")
        cmb = N.n("ShaderNodeCombineXYZ")
        N.link(N.math("MULTIPLY", oi.outputs["Random"], 9.0), cmb.inputs[0])
        N.link(N.math("MULTIPLY", oi.outputs["Random"], 5.0), cmb.inputs[1])
        add = N.n("ShaderNodeVectorMath", operation="ADD")
        N.link(N.coords(), add.inputs[0])
        N.link(cmb.outputs[0], add.inputs[1])
        nz3 = N.noise(scale=sscale, detail=1.0, coords=add.outputs[0])
        r3 = N.ramp(nz3.outputs["Fac"], [(lo, (0, 0, 0, 1)), (hi, (1, 1, 1, 1))])
        colr = N.mix(r3.outputs["Color"], colr, sc_)
    N.link(colr, N.bsdf.inputs["Base Color"])
    if bump > 0:
        nz2 = N.noise(scale=bump_scale, detail=2.0)
        N.bump(nz2.outputs["Fac"], strength=bump, distance=0.01)
    return m


def mat_noise(name, stops, scale=6.0, detail=3.0, distortion=0.0, bump=0.0, bump_scale=None, coords="Object",
              per_object=0.0, **kw):
    """Material coloured by noise through a ColorRamp. stops = [(pos, rgba), ...]"""
    m = material(name, color=stops[0][1], **kw)
    N = Nodes(m)
    co = N.coords(coords)
    if per_object:
        oi = N.n("ShaderNodeObjectInfo")
        add = N.n("ShaderNodeVectorMath", operation="ADD")
        sc = N.n("ShaderNodeVectorMath", operation="SCALE")
        N.link(oi.outputs["Random"], sc.inputs[0])
        cmb = N.n("ShaderNodeCombineXYZ")
        N.link(oi.outputs["Random"], cmb.inputs[0])
        N.link(N.math("MULTIPLY", oi.outputs["Random"], 7.3), cmb.inputs[1])
        N.link(N.math("MULTIPLY", oi.outputs["Random"], 3.1), cmb.inputs[2])
        sc2 = N.n("ShaderNodeVectorMath", operation="SCALE")
        N.link(cmb.outputs[0], sc2.inputs[0])
        sc2.inputs["Scale"].default_value = per_object
        N.link(co, add.inputs[0])
        N.link(sc2.outputs[0], add.inputs[1])
        co = add.outputs[0]
    nz = N.noise(scale=scale, detail=detail, coords=co, distortion=distortion)
    r = N.ramp(nz.outputs["Fac"], stops)
    N.link(r.outputs["Color"], N.bsdf.inputs["Base Color"])
    if bump > 0:
        nz2 = N.noise(scale=bump_scale or scale * 4, detail=2.0, coords=co)
        N.bump(nz2.outputs["Fac"], strength=bump, distance=0.01)
    return m


# ----------------------------------------------------------------------------
# meshes
# ----------------------------------------------------------------------------
def new_mesh_obj(name, verts, faces, mats=None, smooth=True, colors=None, parent=None, face_mats=None, do_link=True):
    me = bpy.data.meshes.new(name)
    v = np.asarray(verts, dtype=float)
    me.from_pydata(v.tolist(), [], [tuple(int(i) for i in f) for f in faces])
    me.update()
    if smooth:
        me.shade_smooth()
    if colors is not None:
        set_colors(me, colors)
    o = bpy.data.objects.new(name, me)
    if mats is not None:
        if not isinstance(mats, (list, tuple)):
            mats = [mats]
        for m in mats:
            me.materials.append(m)
    if face_mats is not None:
        me.polygons.foreach_set("material_index", np.asarray(face_mats, dtype=np.int32))
    if do_link:
        link(o, parent)
    return o


def set_colors(me, colors, name="Col"):
    colors = np.asarray(colors, dtype=np.float32)
    if colors.shape[1] == 3:
        colors = np.concatenate([colors, np.ones((len(colors), 1), dtype=np.float32)], axis=1)
    a = me.color_attributes.get(name) or me.color_attributes.new(name, "FLOAT_COLOR", "POINT")
    a.data.foreach_set("color", colors.reshape(-1))


def grid_faces(nu, nv, wrap_u=False, wrap_v=False, flip=False):
    """Quad indices of an nu x nv grid (vertex = u*nv + v)."""
    faces = []
    for u in range(nu if wrap_u else nu - 1):
        u2 = (u + 1) % nu
        for v in range(nv if wrap_v else nv - 1):
            v2 = (v + 1) % nv
            f = (u * nv + v, u2 * nv + v, u2 * nv + v2, u * nv + v2)
            faces.append(f[::-1] if flip else f)
    return faces


def resample_closed(pts, n):
    """Smooth (Catmull-Rom) closed curve through pts -> n points."""
    p = np.asarray(pts, dtype=float)
    m = len(p)
    out = []
    for i in range(n):
        t = i / n * m
        k = int(math.floor(t))
        f = t - k
        p0, p1, p2, p3 = p[(k - 1) % m], p[k % m], p[(k + 1) % m], p[(k + 2) % m]
        out.append(0.5 * ((2 * p1) + (-p0 + p2) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f +
                          (-p0 + 3 * p1 - 3 * p2 + p3) * f ** 3))
    return np.array(out)


def resample_open(pts, n):
    p = np.asarray(pts, dtype=float)
    m = len(p)
    out = []
    for i in range(n):
        t = i / (n - 1) * (m - 1)
        k = min(int(math.floor(t)), m - 2)
        f = t - k
        p0, p1, p2, p3 = p[max(k - 1, 0)], p[k], p[k + 1], p[min(k + 2, m - 1)]
        out.append(0.5 * ((2 * p1) + (-p0 + p2) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f +
                          (-p0 + 3 * p1 - 3 * p2 + p3) * f ** 3))
    return np.array(out)


def patch(outline, rings=4, center=None, power=1.0):
    """Polar patch filling an outline (N,2). Returns verts (1+rings*N,3), faces, t (0 centre .. 1 edge)."""
    o = np.asarray(outline, dtype=float)
    n = len(o)
    c = o.mean(0) if center is None else np.asarray(center, dtype=float)
    verts = [np.array([c[0], c[1], 0.0])]
    ts = [0.0]
    for r in range(1, rings + 1):
        t = (r / rings) ** power
        ring = c + (o - c) * t
        for q in ring:
            verts.append(np.array([q[0], q[1], 0.0]))
            ts.append(t)
    faces = []
    for j in range(n):
        faces.append((0, 1 + j, 1 + (j + 1) % n))
    for r in range(rings - 1):
        a = 1 + r * n
        b = 1 + (r + 1) * n
        for j in range(n):
            j2 = (j + 1) % n
            faces.append((a + j, b + j, b + j2, a + j2))
    return np.array(verts), faces, np.array(ts)


def circle(n, r=1.0, rx=None, ry=None):
    a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    return np.stack([np.cos(a) * (rx or r), np.sin(a) * (ry or r)], axis=1)


def lathe(profile, segs=48, name="Lathe", rmod=None, zmod=None, cap_start=True, cap_end=True):
    """Solid of revolution from a profile [(r,z), ...]. rmod/zmod(theta, i, r, z) may modulate it."""
    prof = np.asarray(profile, dtype=float)
    m = len(prof)
    th = np.linspace(0, 2 * np.pi, segs, endpoint=False)
    verts = np.zeros((segs, m, 3))
    for i in range(m):
        r = np.full(segs, prof[i, 0])
        z = np.full(segs, prof[i, 1])
        if rmod is not None:
            r = rmod(th, i, r, z)
        if zmod is not None:
            z = zmod(th, i, r, z)
        verts[:, i, 0] = r * np.cos(th)
        verts[:, i, 1] = r * np.sin(th)
        verts[:, i, 2] = z
    verts = verts.reshape(-1, 3)
    faces = grid_faces(segs, m, wrap_u=True, flip=True)
    return verts, faces


def tube(spine, radii, nseg=10, squash=1.0, up=(0, 0, 1), caps=True, twist=0.0):
    """Tube along the curve spine (M,3) with radii (M,). Returns verts, faces."""
    sp = np.asarray(spine, dtype=float)
    m = len(sp)
    radii = np.broadcast_to(np.asarray(radii, dtype=float), (m,))
    tan = np.gradient(sp, axis=0)
    tan /= np.linalg.norm(tan, axis=1, keepdims=True) + 1e-9
    upv = np.asarray(up, dtype=float)
    verts = []
    for i in range(m):
        t = tan[i]
        side = np.cross(t, upv)
        if np.linalg.norm(side) < 1e-6:
            side = np.cross(t, np.array([1.0, 0, 0]))
        side /= np.linalg.norm(side)
        nrm = np.cross(side, t)
        for j in range(nseg):
            a = 2 * np.pi * j / nseg + twist * i
            verts.append(sp[i] + radii[i] * (np.cos(a) * side + np.sin(a) * nrm * squash))
    verts = np.array(verts)
    faces = grid_faces(m, nseg, wrap_v=True)
    if caps:
        n0 = len(verts)
        verts = np.concatenate([verts, sp[:1], sp[-1:]])
        for j in range(nseg):
            faces.append((n0, (j + 1) % nseg, j))
            b = (m - 1) * nseg
            faces.append((n0 + 1, b + j, b + (j + 1) % nseg))
    return verts, faces


def ring_tube(R, r, nmaj=28, nmin=8, squash=1.0, arc=2 * np.pi, wob=0.0, seed=0):
    """Torus / arc. Returns verts, faces, cross-section angle (per vertex)."""
    closed = abs(arc - 2 * np.pi) < 1e-6
    a = np.linspace(0, arc, nmaj, endpoint=not closed)
    Rv = R * (1 + wob * fbm(np.stack([np.cos(a), np.sin(a), a * 0], 1), seed, 1.5, 2))
    sp = np.stack([np.cos(a) * Rv, np.sin(a) * Rv, np.zeros_like(a)], 1)
    verts, cang = [], []
    for i in range(len(a)):
        rad = np.array([np.cos(a[i]), np.sin(a[i]), 0])
        for j in range(nmin):
            b = 2 * np.pi * j / nmin
            verts.append(sp[i] + r * (np.cos(b) * rad + np.sin(b) * np.array([0, 0, squash])))
            cang.append(b)
    verts = np.array(verts)
    faces = grid_faces(len(a), nmin, wrap_u=closed, wrap_v=True)
    if not closed:
        n0 = len(verts)
        verts = np.concatenate([verts, sp[:1], sp[-1:]])
        cang += [0, 0]
        for j in range(nmin):
            faces.append((n0, (j + 1) % nmin, j))
            b = (len(a) - 1) * nmin
            faces.append((n0 + 1, b + j, b + (j + 1) % nmin))
    return verts, faces, np.array(cang)


def sphere(r=1.0, nu=16, nv=10):
    """UV sphere (with poles). Returns verts, faces."""
    verts = [(0, 0, r)]
    for i in range(1, nv):
        ph = np.pi * i / nv
        for j in range(nu):
            th = 2 * np.pi * j / nu
            verts.append((r * np.sin(ph) * np.cos(th), r * np.sin(ph) * np.sin(th), r * np.cos(ph)))
    verts.append((0, 0, -r))
    faces = []
    for j in range(nu):
        faces.append((0, 1 + j, 1 + (j + 1) % nu))
    for i in range(nv - 2):
        a = 1 + i * nu
        b = a + nu
        for j in range(nu):
            j2 = (j + 1) % nu
            faces.append((a + j, b + j, b + j2, a + j2))
    last = len(verts) - 1
    a = 1 + (nv - 2) * nu
    for j in range(nu):
        faces.append((last, a + (j + 1) % nu, a + j))
    return np.array(verts, dtype=float), faces


def blob(r=1.0, scale=(1, 1, 1), noise=0.15, freq=1.5, seed=0, nu=16, nv=10):
    v, f = sphere(1.0, nu, nv)
    d = 1 + noise * fbm(v * freq, seed, 1.0, 2)
    v = v * d[:, None] * r * np.asarray(scale, dtype=float)
    return v, f


def box(sx, sy, sz):
    x, y, z = sx / 2, sy / 2, sz / 2
    v = np.array([(-x, -y, -z), (x, -y, -z), (x, y, -z), (-x, y, -z), (-x, -y, z), (x, -y, z), (x, y, z), (-x, y, z)])
    f = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    return v, f


# ----------------------------------------------------------------------------
# modifiers / operations
# ----------------------------------------------------------------------------
def subsurf(o, levels=2):
    m = o.modifiers.new("Subsurf", "SUBSURF")
    m.levels = levels
    m.render_levels = levels
    return o


def solidify(o, thickness, offset=1.0, rim_mat=0):
    m = o.modifiers.new("Solid", "SOLIDIFY")
    m.thickness = thickness
    m.offset = offset
    m.use_even_offset = False
    m.material_offset_rim = rim_mat
    return o


def bevel(o, width, segments=3, angle=35):
    m = o.modifiers.new("Bevel", "BEVEL")
    m.width = width
    m.segments = segments
    m.limit_method = "ANGLE"
    m.angle_limit = math.radians(angle)
    return o


def displace(o, strength=0.02, scale=0.3, kind="CLOUDS", depth=2, mid=0.5):
    t = bpy.data.textures.new("Disp", kind)
    if kind == "CLOUDS":
        t.noise_scale = scale
        t.noise_depth = depth
    m = o.modifiers.new("Displace", "DISPLACE")
    m.texture = t
    m.strength = strength
    m.mid_level = mid
    m.texture_coords = "LOCAL"
    return o


def bake(o):
    """Apply the modifiers (replace the mesh data with the evaluated result)."""
    dg = bpy.context.evaluated_depsgraph_get()
    ev = o.evaluated_get(dg)
    me = bpy.data.meshes.new_from_object(ev, preserve_all_data_layers=True, depsgraph=dg)
    old = o.data
    o.modifiers.clear()
    if o.type != "MESH":
        # curves / metaballs -> a new mesh object
        n = bpy.data.objects.new(o.name + "_m", me)
        n.matrix_world = o.matrix_world.copy()
        n.parent = o.parent
        link(n)
        bpy.data.objects.remove(o)
        return n
    o.data = me
    if old.users == 0:
        bpy.data.meshes.remove(old)
    return o


def join(objs, name="Joined"):
    """Join mesh objects into one (after applying their modifiers)."""
    bpy.context.view_layer.update()
    objs = [bake(o) for o in objs]
    bpy.context.view_layer.update()
    a = objs[0]
    if len(objs) > 1:
        with bpy.context.temp_override(active_object=a, object=a, selected_objects=objs,
                                       selected_editable_objects=objs):
            bpy.ops.object.join()
    a.name = name
    return a


def instance(src, loc=(0, 0, 0), rot=(0, 0, 0), scale=1.0, parent=None, name=None):
    o = bpy.data.objects.new(name or src.name, src.data)
    o.location = loc
    o.rotation_euler = rot
    o.scale = (scale, scale, scale) if np.isscalar(scale) else scale
    return link(o, parent)


def hide(o):
    o.hide_render = True
    o.hide_viewport = True
    return o


def remove(o):
    bpy.data.objects.remove(o, do_unlink=True)


def curve_obj(name, splines, bevel=0.01, res=4, mat=None, parent=None, cyclic=False, bevel_res=3, squash=None):
    """Curve object (smoothed poly / NURBS) with a round bevel."""
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth = bevel
    cu.bevel_resolution = bevel_res
    cu.resolution_u = res
    cu.use_fill_caps = True
    for pts in splines:
        sp = cu.splines.new("NURBS")
        sp.points.add(len(pts) - 1)
        for p, q in zip(sp.points, pts):
            p.co = (q[0], q[1], q[2], 1.0)
        sp.use_endpoint_u = True
        sp.use_cyclic_u = cyclic
        sp.order_u = 4 if len(pts) >= 4 else len(pts)
    o = bpy.data.objects.new(name, cu)
    if mat is not None:
        cu.materials.append(mat)
    return link(o, parent)


# ----------------------------------------------------------------------------
# render
# ----------------------------------------------------------------------------
def render(path, size=900, samples=None, max_bytes=None):
    """Render to PNG (RGBA). path may end in .png or .webp
    (then the PNG is converted to WebP and removed)."""
    sc = bpy.context.scene
    sc.render.resolution_x = size
    sc.render.resolution_y = size
    if samples:
        sc.cycles.samples = samples
    base, ext = os.path.splitext(path)
    png = base + ".png"
    os.makedirs(os.path.dirname(png), exist_ok=True)
    sc.render.filepath = png
    bpy.ops.render.render(write_still=True)
    if ext.lower() == ".webp":
        to_webp(png, path, max_bytes=max_bytes)
    else:
        grade_file(png)
    return path


def grade_file(png):
    finish(png).save(png)


GRADE_SAT = 1.28      # saturation boost after AgX (keeps the image from looking grey)
GRADE_CONTRAST = 1.06


def grade(im, sat=None, contrast=None):
    """Gentle post-render grade: saturation + contrast (alpha untouched)."""
    from PIL import Image
    sat = GRADE_SAT if sat is None else sat
    contrast = GRADE_CONTRAST if contrast is None else contrast
    a = np.asarray(im.convert("RGBA")).astype(np.float32) / 255.0
    rgb = a[..., :3]
    lum = (rgb * np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)).sum(-1, keepdims=True)
    rgb = lum + (rgb - lum) * sat
    rgb = (rgb - 0.5) * contrast + 0.5
    a[..., :3] = np.clip(rgb, 0, 1)
    return Image.fromarray((a * 255 + 0.5).astype(np.uint8), "RGBA")


SHADOW_FADE = 0.0   # >0: fade the catcher shadow with distance from the object (fraction of image size)
ALPHA_DENOISE = 0   # odd kernel size >0: median-filter the alpha channel (see-through materials render grainy)


def clean_alpha(im, thr=0.03, edge=0.05, step=2, near=None):
    """Tidy the alpha channel: drop the barely visible shadow haze, fade the shadow out
    near the frame edges (so it never looks cut off) and lightly quantise the
    semi-transparent values (much smaller file, no visible banding).

    near: alpha (0..1 array) of the picture whose objects the shadow belongs to, for a picture that
    holds the shadow alone (layers.py); by default the picture's own alpha says where the object is."""
    from PIL import Image
    im = im.convert("RGBA")
    if ALPHA_DENOISE:
        from PIL import ImageFilter
        im.putalpha(im.getchannel("A").filter(ImageFilter.MedianFilter(ALPHA_DENOISE)))
    a = np.asarray(im).copy()
    al = a[..., 3].astype(np.float32) / 255.0
    # shadow pixels = translucent AND black; translucent but coloured pixels (glass, soft edges) are left alone
    w = 1.0 - np.clip((al - 0.5) / 0.4, 0, 1)
    w = w * (1.0 - np.clip((a[..., :3].max(-1).astype(np.float32) / 255.0 - 0.06) / 0.10, 0, 1))
    al2 = np.clip((al - thr) / (1 - thr), 0, 1)
    h, wd = al.shape
    yy, xx = np.mgrid[0:h, 0:wd]
    d = np.minimum(np.minimum(xx, wd - 1 - xx) / float(wd), np.minimum(yy, h - 1 - yy) / float(h))
    f = np.clip(d / edge, 0, 1)
    f = f * f * (3 - 2 * f)
    if SHADOW_FADE > 0:
        from PIL import ImageFilter
        mask = Image.fromarray((((al if near is None else near) > 0.9) * 255).astype(np.uint8))
        prox = np.asarray(mask.filter(ImageFilter.GaussianBlur(SHADOW_FADE * wd))).astype(np.float32) / 255.0
        pf = np.clip((prox - 0.02) / 0.33, 0, 1)
        f = f * pf * pf * (3 - 2 * pf)
    al = al * (1 - w) + al2 * f * w
    a8 = al * 255.0
    a8 = np.where(a8 < 235, np.round(a8 / step) * step, a8)
    a[..., 3] = np.clip(a8 + 0.5, 0, 255).astype(np.uint8)
    a[a[..., 3] == 0, :3] = 0
    return Image.fromarray(a, "RGBA")


def finish(png):
    """Colour grade + alpha clean-up; returns a PIL RGBA image."""
    from PIL import Image
    return clean_alpha(grade(Image.open(png)))


def save_webp(im, webp, quality=88, max_bytes=None):
    """Save a PIL RGBA image as WebP (lossless alpha); the quality drops in steps until it fits max_bytes."""
    q = quality
    while True:
        im.save(webp, "WEBP", quality=q, method=6, alpha_quality=100)
        if max_bytes is None or os.path.getsize(webp) <= max_bytes or q <= 60:
            break
        q -= 4
    return webp


def to_webp(png, webp, quality=88, max_bytes=None, keep_png=False):
    save_webp(finish(png), webp, quality, max_bytes)
    if not keep_png:
        os.remove(png)
    return webp
