"""The people of the beach and the board, for the skimboarders and the rider of the four wheeler.

    blender -b --factory-startup --python tools/blender/beachfolk.py -- [--only a,b] [--look out.png] [--export]

Bodies are rounded solids melted together (beachfolk_lib/person.py), nothing from outside. --look draws them, --export writes public/assets/models/beachfolk.glb."""
import os
import sys
import time

import numpy as np

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)

from beachfolk_lib.person import Person  # noqa: E402

FOLK = dict(
    a=dict(w=0.0, tall=1.80, skin_tone="c48d6a", hair_tone="6d4a2a", hair="short", wear="shorts", cloth="1d6f8c", trim="f0ede2", second="16323f"),
    b=dict(w=1.0, tall=1.68, skin_tone="d39c79", hair_tone="8a5a30", hair="tail", wear="guard", cloth="e8e4da", trim="e2694a", second="1c2a44"),
    c=dict(w=0.0, tall=1.76, skin_tone="8a5a3c", hair_tone="1b1412", hair="short", wear="guardshorts", cloth="d8572f", trim="f3efe4", second="1d2430"),
)


# who drives the four wheeler
FOLK["d"] = dict(w=0.0, tall=1.79, skin_tone="b98060", hair_tone="3a2a1e", hair="cap", wear="rider", cloth="274a63", trim="e6e1d2", second="6b6250", grip=True)


def arg(n, d=None):
    a = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    if n not in a:
        return d
    i = a.index(n)
    return a[i + 1] if i + 1 < len(a) and not a[i + 1].startswith("--") else True


if __name__ == "__main__":
    high, low = int(arg("--tris", 10000)), 3600
    made = {}
    for k in [x for x in str(arg("--only", ",".join(FOLK) + ",quad")).split(",") if x]:
        t = time.time()
        if k == "quad":
            from beachfolk_lib import quad
            for n, f in (("machine", quad.machine), ("bars", quad.bars), ("wheel", quad.wheel)):
                made[n] = [f(1.0)] + ([f(0.4)] if arg("--export") else [])
                print("MADE", n, [len(m[4]) for m in made[n]], round(time.time() - t, 1), "s")
            continue
        p = Person(k, **FOLK[k])
        made[k] = [p.build(high if k != "d" else 6500)] + ([p.build(low if k != "d" else 2600)] if arg("--export") else [])
        made[k + "_who"] = p
        print("MADE", k, [len(m[4]) for m in made[k]], round(time.time() - t, 1), "s")
    if arg("--look"):
        from beachfolk_lib.look import look
        look(made, arg("--look"), arg("--view", "all"))
    if arg("--export"):
        from beachfolk_lib.glb import GLB
        g = GLB()
        for k in [k for k in made if not k.endswith("_who")]:
            who = made.get(k + "_who")
            sk = g.skeleton(k, [(n, p, at * who.k) for n, p, at in who.bones]) if who else None
            for m, tail in zip(made[k], ("", "_low")):
                P, N, C, R, T = m[:5]
                g.node(k + tail, mesh=g.mesh(k + tail, P, N, C, R, T, *(m[5:] if who else ())), skin=sk)
        out = os.path.join(ROOT, "public", "assets", "models", "beachfolk.glb")
        g.save(out)
        print("SAVED", out, os.path.getsize(out) // 1024, "KB")
