"""Named check renders for the reef kit. Use --views name1,name2 or --views all."""
ORDER = {
    "A": ["jelly_moon", "jelly_cannonball", "jelly_sea_nettle", "jelly_comb", "jelly_moon_small", "salp_chain",
          "portuguese_man_o_war"],
    "B": ["sargassum_frond_a", "sargassum_frond_b", "sargassum_frond_c", "sargassum_mat", "sargassum_fish",
          "sargassum_crab", "sargassum_shrimp"],
    "C": ["seagrass_turtle_a", "seagrass_turtle_b", "seagrass_manatee", "algae_caulerpa", "algae_red", "algae_halimeda",
          "algae_sea_lettuce"],
    "D": ["sea_fan_purple", "sea_whip_a", "sea_whip_b", "sea_plume", "sponge_barrel", "sponge_tube_yellow",
          "sponge_vase_azure", "sponge_rope_red", "sponge_encrusting_orange", "tunicate_cluster", "anemone_giant",
          "christmas_tree_worms", "feather_duster_worm"],
    "E": ["crab_blue", "crab_stone", "crab_spider_decorator", "shrimp_pink", "conch_queen", "conch_fighting",
          "whelk_lightning", "lobster_spiny", "sea_urchin_long_spined", "sea_star_cushion", "sea_cucumber",
          "scallop_bay", "octopus_common", "squid_reef"],
    "F": ["plastic_bag_drifting", "plastic_bag_torn", "balloon_with_ribbon", "six_pack_ring", "bottle_plastic",
          "fishing_line_tangle", "ghost_net_panel", "crab_trap"],
}
COLS = {"A": 4, "B": 4, "C": 4, "D": 4, "E": 4, "F": 4}

def _meadow():
    import random
    r = random.Random(3)
    out = []
    for i in range(90):
        x, y = r.uniform(-0.7, 0.7), r.uniform(-0.15, 1.3)
        if x * x + y * y < 0.004:
            continue
        out.append(("seagrass_turtle_a" if r.random() < 0.6 else "seagrass_turtle_b", x, y, r.uniform(0, 360)))
    return out


MEADOW = _meadow()

# hero close-ups from a turtle's eye, 30 cm away: name -> kwargs for Stage.close
CLOSE = {
    "jelly_cannonball": dict(az=20, z=0.7, target_h=0.5),
    "jelly_moon": dict(az=30, z=0.7, target_h=0.6, height=0.62),
    "jelly_sea_nettle": dict(az=30, z=1.3, target_h=0.93, dist=0.3),
    "jelly_comb": dict(az=30, z=0.6, dist=0.1, lens=35),
    "portuguese_man_o_war": dict(az=30, z=1.5, target_h=0.9, dist=0.35),
    "sargassum_frond_a": dict(az=20, z=0.6, dist=0.25),
    "seagrass_turtle_a": dict(az=20, height=0.14, target_h=0.5, neighbors=MEADOW),
    "sea_fan_purple": dict(az=15, height=0.3, target_h=0.5),
    "sponge_barrel": dict(az=20, height=0.6, target_h=0.6, dist=0.45),
    "conch_queen": dict(az=-55, height=0.06, target_h=0.4),
    "crab_blue": dict(az=15, height=0.09, target_h=0.5),
    "anemone_giant": dict(az=20, height=0.2, target_h=0.6),
    "octopus_common": dict(az=20, height=0.12, target_h=0.5),
    "plastic_bag_drifting": dict(az=20, z=0.7, target_h=0.5),
    "scallop_bay": dict(az=10, height=0.04, target_h=0.5, dist=0.12),
    "lobster_spiny": dict(az=35, height=0.14, target_h=0.5),
}


def mat_below(st):
    """Sargassum raft from directly below against the bright surface."""
    if "sargassum_mat" not in st.items:
        return
    st.clear()
    st.sand.hide_render = True
    st.fog.hide_render = True
    for ix in (-1, 0, 1):
        for iy in (-1, 0, 1):
            if ix == 0 and iy == 0:
                st.put("sargassum_mat", 0, 0, 3.0)
            else:
                st.clone("sargassum_mat", ix * 2.0, iy * 2.0, 3.0)
    st.ramp.color_ramp.elements[2].color = (0.9, 1.0, 1.0, 1)
    st.bg.inputs["Strength"].default_value = 2.2
    st.look((0.15, -0.1, 1.9), (0.0, 0.0, 3.0), 20.0)
    st.render("mat_below", (768, 768))
    st.look((0.3, -2.6, 2.55), (0.0, 0.0, 2.85), 28.0)
    st.render("mat_side", (768, 512))
    st.ramp.color_ramp.elements[2].color = (0.35, 0.80, 0.85, 1)


def group_names(key):
    """'D' is the whole group; 'D1' and 'D2' are its two halves (bigger on screen)."""
    g = key[0]
    names = ORDER[g]
    if len(key) > 1:
        h = (len(names) + 1) // 2
        names = names[:h] if key[1] == "1" else names[h:]
    return g, names


def render_views(st, names):
    if "all" in names:
        names = []
        for g in ("A", "B", "C", "D1", "D2", "E1", "E2", "F"):
            names += ["lineup_" + g, "weights_" + g, "thick_" + g]
        names += ["close_" + n for n in CLOSE] + ["mat_below"]
    for v in names:
        if v.startswith("lineup_"):
            g, nm = group_names(v[7:])
            st.lineup(v, nm, cols=COLS[g])
        elif v.startswith("weights_"):
            g, nm = group_names(v[8:])
            st.lineup(v, nm, cols=COLS[g], weights="rgb")
        elif v.startswith("thick_"):
            g, nm = group_names(v[6:])
            st.lineup(v, nm, cols=COLS[g], weights="a")
        elif v.startswith("close_"):
            n = v[6:]
            st.close(v, n, **CLOSE.get(n, {}))
        elif v.startswith("spin_"):
            st.spin(v, v[5:])
        elif v == "mat_below":
            mat_below(st)
        else:
            print("[views] unknown view", v)
