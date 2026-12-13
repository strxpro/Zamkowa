"""render_all.py — renders the whole set of 3D illustrations into public/media/3d.

Examples:
    python render_all.py                         # everything
    python render_all.py --only pizza            # all top-down pizzas
    python render_all.py --only pizza/prosciutto # one pizza
    python render_all.py --only seq/pizza --frames 0,24,47
    python render_all.py --only hero-pizza --samples 96 --size 2000
    python render_all.py --list                  # list the jobs
    python render_all.py --manifest              # only refresh manifest.json
    python render_all.py --only brick            # the brick-wall background tile (public/media/brick, see brick.py)
    python render_all.py --only parts            # the pizza in layers (bases, build-up, one layer per topping)
    python render_all.py --only parts/top-salami # one layer
    python render_all.py --only layers           # every other dish in layers (burgers, pasta, salad, drinks …)
    python render_all.py --only layers/burger    # the five burgers; layers/salad: one dish
"""
import argparse
import json
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import kit  # noqa: E402
import pizza  # noqa: E402
import scenes  # noqa: E402

DEFAULT_OUT = os.path.normpath(os.path.join(HERE, "..", "..", "public", "media", "3d"))

ORIGINAL_14 = ["margherita", "capricciosa", "hawajska", "pepperoni", "zamkowa-1", "roma", "serowa", "mafia",
               "zbojnicka", "kapitanska", "zamkowa-2", "prosciutto", "verde", "goralska"]


def jobs():
    J = []

    def add(key, setup, size=900, samples=24, max_kb=150, frames=None, pose=None, file=None, render=None):
        # file: path of the image when it is not the key; render(path, size, samples, max_bytes): replaces
        # setup() + kit.render for jobs that need more than one render
        J.append(dict(key=key, setup=setup, size=size, samples=samples, max_kb=max_kb, frames=frames, pose=pose,
                      file=file or key, render=render))

    for slug in ORIGINAL_14:
        add("pizza/" + slug, lambda slug=slug: scenes.pizza_top(slug), 900, 20, 150)
    add("hero-pizza", scenes.hero, 1600, 48, 350)
    add("seq/pizza", scenes.pizza_seq_setup, 720, 14, 60, frames=48, pose=scenes.pizza_seq_pose)
    for slug in pizza.ORDER:
        if slug not in ORIGINAL_14:
            add("pizza/" + slug, lambda slug=slug: scenes.pizza_top(slug), 900, 20, 150)
    try:
        import burger
        for slug in burger.ORDER:
            add("burger/" + slug, lambda slug=slug: burger.scene(slug), 900, 24, 150)
    except ImportError:
        pass
    try:
        import stills
        for name in stills.ORDER:
            add(name, lambda name=name: stills.scene(name), 900, stills.SAMPLES.get(name, 24), 150)
    except ImportError:
        pass
    try:
        import parts
        for name in parts.ORDER:
            add("parts/" + name, None, parts.SIZE, parts.SAMPLES, parts.max_kb(name), file="parts/pizza/" + name,
                render=lambda path, size, spp, mb, name=name: parts.render(name, path, size, spp, mb))
    except ImportError:
        pass
    try:
        import layers
        for dish in layers.ORDER:
            # one job writes every file of the dish (its parts, its shadow, the whole it rests as)
            add("layers/" + dish, None, layers.SIZE, layers.samples(dish), 150, file="parts/%s/shadow" % dish,
                render=lambda path, size, spp, mb, dish=dish: layers.render(dish, os.path.dirname(path), size, spp))
    except ImportError:
        pass
    return J


def write_manifest(out):
    from PIL import Image
    files = []
    for root, _, names in os.walk(out):
        for n in sorted(names):
            if not n.lower().endswith(".webp"):
                continue
            p = os.path.join(root, n)
            with Image.open(p) as im:
                w, h = im.size
            files.append(dict(file=os.path.relpath(p, out).replace(os.sep, "/"), width=w, height=h,
                              bytes=os.path.getsize(p)))
    files.sort(key=lambda f: f["file"])
    data = dict(generated=time.strftime("%Y-%m-%dT%H:%M:%S"), count=len(files),
                total_bytes=sum(f["bytes"] for f in files), files=files)
    with open(os.path.join(out, "manifest.json"), "w") as fh:
        json.dump(data, fh, indent=1)
    print("manifest: %d files, %.1f MB" % (len(files), data["total_bytes"] / 1e6))
    try:
        import parts
        parts.write_manifest(out)
    except ImportError:
        pass


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--only", default="", help="comma-separated job keys (exact key or prefix, e.g. pizza)")
    ap.add_argument("--skip", default="", help="keys / prefixes to skip")
    ap.add_argument("--samples", type=int, default=0)
    ap.add_argument("--size", type=int, default=0)
    ap.add_argument("--frames", default="", help="sequences only: comma-separated frame numbers")
    ap.add_argument("--out", default=DEFAULT_OUT)
    ap.add_argument("--skip-existing", action="store_true")
    ap.add_argument("--list", action="store_true")
    ap.add_argument("--manifest", action="store_true")
    args = ap.parse_args()

    J = jobs()
    if args.list:
        for j in J:
            print("%-28s %4dpx %3d spp%s" % (j["key"], j["size"], j["samples"],
                                             "  x%d frames" % j["frames"] if j["frames"] else ""))
        print("%-28s 1040x1050px  40 spp  (only when asked for; writes ../brick, not in the manifest)" % "brick")
        return
    if args.manifest:
        write_manifest(args.out)
        return

    def match(key, pats):
        return any(key == p or key.startswith(p.rstrip("/") + "/") or (p.endswith("*") and key.startswith(p[:-1]))
                   for p in pats)

    only = [s for s in args.only.split(",") if s]
    skip = [s for s in args.skip.split(",") if s]
    if "brick" in only:
        # the background tile lives in its own folder next to the 3D set and is not part of its manifest
        import brick
        brick.render(os.path.join(os.path.dirname(os.path.normpath(args.out)), "brick"), samples=args.samples or 40)
        only.remove("brick")
        if not only:
            return
    if only:
        J = [j for j in J if match(j["key"], only)]
    if skip:
        J = [j for j in J if not match(j["key"], skip)]
    if not J:
        print("no matching jobs; see --list")
        return
    t_all = time.time()
    for j in J:
        size = args.size or j["size"]
        spp = args.samples or j["samples"]
        mb = j["max_kb"] * 1024
        t0 = time.time()
        if j["frames"]:
            n = j["frames"]
            sel = [int(x) for x in args.frames.split(",") if x] or list(range(n))
            todo = [i for i in sel
                    if not (args.skip_existing and os.path.exists(os.path.join(args.out, j["key"], "%03d.webp" % i)))]
            if not todo:
                continue
            state = j["setup"]()
            for i in todo:
                j["pose"](state, i, n)
                kit.render(os.path.join(args.out, j["key"], "%03d.webp" % i), size, spp, max_bytes=mb)
            print("DONE %-24s %d frames  %.1fs" % (j["key"], len(todo), time.time() - t0), flush=True)
        else:
            path = os.path.join(args.out, j["file"] + ".webp")
            if args.skip_existing and os.path.exists(path):
                continue
            if j["render"]:
                j["render"](path, size, spp, mb)
            else:
                j["setup"]()
                kit.render(path, size, spp, max_bytes=mb)
            print("DONE %-24s %.1fs  %d KB" % (j["key"], time.time() - t0, os.path.getsize(path) // 1024), flush=True)
    print("TOTAL %.1fs" % (time.time() - t_all), flush=True)
    write_manifest(args.out)


if __name__ == "__main__":
    main()
