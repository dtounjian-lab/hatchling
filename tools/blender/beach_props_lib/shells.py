"""Group B: shells and beach finds of the Florida Gulf coast. One shared 2048 atlas."""
from . import shells_gastro as sg
from . import shells_bivalve as sb
from . import shells_misc as sm


def define(atlas):
    b = []
    b.append(sg.whelk(atlas))
    b.append(sg.conch(atlas))
    b.append(sb.scallop(atlas))
    b.append(sb.cockle(atlas))
    b.append(sb.coquina(atlas, "shell_coquina_a", 0))
    b.append(sb.coquina(atlas, "shell_coquina_b", 1))
    b.append(sg.olive(atlas))
    b.append(sg.auger(atlas))
    b.append(sb.jingle(atlas))
    b.extend(sb.broken_pieces(atlas))
    b.append(sm.whelk_fragment(atlas, sg.make_whelk_shell("whelk_fragment_parent")))
    b.append(sm.sand_dollar(atlas))
    b.append(sm.shark_tooth(atlas, "shark_tooth_a", dict(
        H=0.024, root_frac=0.33, Wb=0.40, Wr=0.47, Tb=0.085, Tr=0.165, arch=0.13, slant=0.10, pb=0.92, seed=161,
        enamel=((0.050, 0.052, 0.060), (0.20, 0.21, 0.24)), root=((0.24, 0.22, 0.20), (0.40, 0.36, 0.31)),
        serr=1.0, note="2.4 cm, broad serrated triangle (bull or dusky shark), black", rz=160.0)))
    b.append(sm.shark_tooth(atlas, "shark_tooth_b", dict(
        H=0.029, root_frac=0.30, Wb=0.17, Wr=0.34, Tb=0.11, Tr=0.17, arch=0.26, slant=0.03, pb=0.80, seed=171,
        enamel=((0.16, 0.15, 0.14), (0.38, 0.36, 0.33)), root=((0.46, 0.40, 0.32), (0.62, 0.56, 0.46)),
        serr=0.0, note="2.9 cm, narrow dagger with forked root (sand tiger), grey", rz=25.0, tex=(160, 256))))
    b.append(sm.sea_glass(atlas, "sea_glass_a", 0))
    b.append(sm.sea_glass(atlas, "sea_glass_b", 1))
    return b
