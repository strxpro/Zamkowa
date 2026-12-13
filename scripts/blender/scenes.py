"""scenes.py — the pizza scene: one pizza shot from straight above (the menu pictures and the big ones of the first screen)."""
import kit
import pizza

TOP_VIEW = 2.06 / 0.88  # ortho width of the top-down shots (shared with parts.py: the layers must register)


def pizza_top(slug):
    """Top-down pizza (ortho), alone on a transparent background with a contact shadow."""
    kit.reset()
    root, L = pizza.build_pizza(slug)
    kit.shadow_catcher()
    kit.lights("top")
    kit.camera_top(TOP_VIEW)
    return root
