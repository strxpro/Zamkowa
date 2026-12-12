"""scenes.py — pizza scenes: top-down shots, the hero and the exploded-view sequence."""
import math

import bpy
import numpy as np
from mathutils import Vector

import kit
import pizza
from kit import fbm, hexc, smoothstep, srgb

BOARD_R = 1.24
BOARD_H = 0.085
TOP_VIEW = 2.06 / 0.88  # ortho width of the top-down shots (shared with parts.py: the layers must register)


def mat_walnut():
    m = kit.material("Walnut", rough=0.55, coat=0.10, coat_rough=0.35, sheen=0.1)
    N = kit.Nodes(m)
    co = N.coords("Object")
    mp = N.n("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (1.0, 7.0, 7.0)
    N.link(co, mp.inputs["Vector"])
    warp = N.noise(scale=1.6, detail=2.0, coords=co)
    add = N.n("ShaderNodeVectorMath", operation="ADD")
    sc = N.n("ShaderNodeVectorMath", operation="SCALE")
    sc.inputs["Scale"].default_value = 0.9
    N.link(warp.outputs["Color"], sc.inputs[0])
    N.link(mp.outputs[0], add.inputs[0])
    N.link(sc.outputs[0], add.inputs[1])
    grain = N.noise(scale=3.2, detail=5.0, rough=0.62, coords=add.outputs[0])
    r = N.ramp(grain.outputs["Fac"], [
        (0.28, srgb(0.17, 0.085, 0.05)),
        (0.46, srgb(0.31, 0.16, 0.085)),
        (0.60, srgb(0.42, 0.23, 0.12)),
        (0.78, srgb(0.56, 0.33, 0.17)),
    ])
    fine = N.noise(scale=60.0, detail=2.0, coords=add.outputs[0])
    fr = N.ramp(fine.outputs["Fac"], [(0.3, (0.86, 0.86, 0.86, 1)), (0.7, (1.06, 1.06, 1.06, 1))])
    colr = N.mix(1.0, r.outputs["Color"], fr.outputs["Color"], "MULTIPLY")
    N.link(colr, N.bsdf.inputs["Base Color"])
    N.bump(grain.outputs["Fac"], strength=0.12, distance=0.01)
    return m


def make_board(parent=None, R=BOARD_R, H=BOARD_H):
    """Round walnut board: rounded edge and a shallow groove."""
    g0, g1 = R - 0.115, R - 0.07
    prof = [(0.001, H), (R * 0.5, H), (g0 - 0.012, H), (g0, H - 0.004), (g0 + 0.014, H - 0.014), (g1 - 0.014, H - 0.014),
            (g1, H - 0.004), (g1 + 0.012, H), (R - 0.03, H), (R - 0.008, H - 0.008), (R, H - 0.03), (R, 0.03),
            (R - 0.008, 0.008), (R - 0.03, 0.0), (R * 0.5, 0.0), (0.001, 0.0)]
    v, f = kit.lathe(prof, 96)
    o = kit.new_mesh_obj("Board", v, f, mats=mat_walnut(), parent=parent)
    kit.subsurf(o, 2)
    return o


def pizza_top(slug):
    """Top-down pizza (ortho), alone on a transparent background with a contact shadow."""
    kit.reset()
    root, L = pizza.build_pizza(slug)
    kit.shadow_catcher()
    kit.lights("top")
    kit.camera_top(TOP_VIEW)
    return root


def _assembled(slug="prosciutto"):
    kit.reset()
    rig = kit.empty("Rig")
    board = make_board(rig)
    root, L = pizza.build_pizza(slug)
    root.parent = rig
    root.location = (0, 0, BOARD_H)
    kit.shadow_catcher()
    kit.lights("34", target=(0, 0, 0.25))
    bpy.context.view_layer.update()
    return rig, board, root, L


def hero(slug="prosciutto"):
    rig, board, root, L = _assembled(slug)
    cam = kit.camera_34(elev=40, lens=85, target=(0, 0, 0.1))
    objs = [board] + [o for o in bpy.data.objects if o.type == "MESH" and o.name != "Catcher" and o.users_collection]
    kit.fit_camera(cam, kit.world_coords(objs), margin=0.08)
    return rig


SEQ_GAPS = {"dough": 0.50, "sauce": 1.02, "cheese": 1.54, "toppings": 2.10}
SEQ_WINDOWS = {"dough": (0.00, 0.62), "sauce": (0.10, 0.74), "cheese": (0.20, 0.86), "toppings": (0.30, 1.00)}
SEQ_ROT = 160.0


def seq_pose(rig, L, t):
    """t = 0 (exploded) .. 1 (assembled)."""
    for k, layer in L.items():
        a, b = SEQ_WINDOWS[k]
        e = kit.ease((t - a) / (b - a))
        layer.location.z = SEQ_GAPS[k] * (1 - e)
    rig.rotation_euler = (0, 0, -math.radians(SEQ_ROT) * (1 - kit.ease(t)))
    bpy.context.view_layer.update()


def pizza_seq_setup(slug="prosciutto"):
    rig, board, root, L = _assembled(slug)
    cam = kit.camera_34(elev=40, lens=85, target=(0, 0, 0.1))
    objs = [o for o in bpy.data.objects if o.type == "MESH" and o.name != "Catcher" and o.users_collection]
    pts = []
    for t in (0.0, 1.0):
        seq_pose(rig, L, t)
        pts.append(kit.world_coords(objs, max_pts=1500))
    kit.fit_camera(cam, np.concatenate(pts), margin=0.06)
    return rig, L


def pizza_seq_pose(state, i, n):
    rig, L = state
    seq_pose(rig, L, i / (n - 1))
