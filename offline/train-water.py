"""Teach two small networks how waves, and the bubbles under their crests, change the light that comes out of the
water, from the paths traced by water.mjs.

python offline/train-water.py data/glow           writes web/lib/glow.glsl
python offline/train-water.py data/glow --bubbles only the second one
python offline/train-water.py data/glow --study   tests on seas left out of the training
"""
import json
import sys
from pathlib import Path

import numpy as np
import torch
from torch import nn

device = "cuda" if torch.cuda.is_available() else "cpu"
KINDS = np.log([0.06, 0.4])  # MURKY in mesh.glsl


def level(x, light):
    """The light of a level sea only depends on the angles, and smoothly: fit it, and the grain is gone."""
    g, d = x[:, 4], x[:, 5]
    a = np.stack([g**0, g, g * g, g**3, d, d * d, g * d, g * g * d, g * d * d], 1)
    out = np.empty_like(light)
    for j in range(8):
        mean, w, p = light[:, j].mean(), None, 1
        for _ in range(5):  # what is brighter has more grain
            w = np.linalg.lstsq(a / np.reshape(p, (-1, 1)), light[:, j] / mean / p, rcond=None)[0]
            p = np.clip(a @ w, 0.05, None)
        out[:, j] = mean * p
    return out


def load(file):  # for each network: inputs, kinds of water on the scale of KINDS, the light in two halves of the paths, and how bright the eye finds it
    r, case = np.fromfile(file, np.float32).reshape(-1, 61), json.loads(file.with_suffix(".json").read_text())
    r = torch.tensor(r[np.isfinite(r).all(1)], device=device)
    k = torch.tensor((np.log(case["lost"]) - KINDS[0]) / (KINDS[1] - KINDS[0]), dtype=torch.float32, device=device).expand(len(r), 4)
    even = torch.tensor(level(r.cpu().numpy(), (r[:, 25:33] + r[:, 33:41]).cpu().numpy() / 2), dtype=torch.float32, device=device)
    up = max(np.sin(np.radians(case["sun"])), 0.03)
    share = torch.full((len(r), 1), up / (up + 0.12), device=device)  # of the sun in the light of a clear day
    clear, airy = r[:, :8], torch.cat([r[:, 57:61], r[:, 4:8]], 1)
    a, b, c, d = (r[:, i : i + 8] / even for i in (9, 17, 41, 49))
    bright = 0.5 + estimate(clear, k)[:, :4]
    some = airy[:, :4].amax(1) > 0.01
    return (clear, k, a, b, share, bright), tuple(v[some] for v in (airy, k, c - a, d - b, share, bright + bubbles(None, airy, k)[:, :4]))


def light(w, x, k):
    w, mean, sd = w if len(w) == 3 else (w, 0, 1)
    x = (x - mean) / sd
    for i in (0, 2)[: len(w) // 2 - 1]:
        x = x @ w[i].T + w[i + 1]
        x = x / (1 + x.abs())
    c = x @ w[-2].T + w[-1]
    return torch.cat([c[:, :1] + k * (c[:, 1:2] + k * c[:, 2:3]), c[:, 3:4] + k * c[:, 4:5]], 1).clamp(-4, 3).exp()


def estimate(x, k):  # light scattered once, as mesh.glsl adds it up
    return torch.cat([x[:, i : i + 1] + k * (x[:, i + 1 : i + 2] - x[:, i : i + 1]) for i in (0, 2)], 1).clamp(-3, 2.5).exp()


def bubbles(w, x, k):  # what they add: light scattered once, put right by the network
    return torch.cat([x[:, i : i + 1] + k * (x[:, i + 1 : i + 2] - x[:, i : i + 1]) for i in (0, 2)], 1).clamp(0, 8).expm1() * (1 if w is None else light(w, x, k))


def fit(seas, guess, steps=12000, seed=1, wide=8):
    torch.manual_seed(seed)
    x, k, a, b, share, bright = (torch.cat(v) for v in zip(*seas))
    mean, sd = x.mean(0), x.std(0) + 1e-3
    y, both = (a + b) / 2, torch.cat([share.expand(-1, 4), 1 - share.expand(-1, 4)], 1)
    weight = both / bright.repeat(1, 2)  # the eye sees ratios
    w = [torch.randn(wide, 8) * 0.35, torch.randn(wide), torch.randn(5, wide) * 0.07, torch.zeros(5)]
    w = [v.to(device).requires_grad_() for v in w]
    adam = torch.optim.AdamW(w, lr=0.01, weight_decay=0.02)  # small weights bend softly
    slow = torch.optim.lr_scheduler.OneCycleLR(adam, 0.01, total_steps=steps, pct_start=0.1)
    for _ in range(steps):
        i = torch.randint(len(x), (16384,), device=device)
        loss = ((guess((w, mean, sd), x[i], k[i]) - y[i]) * weight[i]).square().mean()
        adam.zero_grad(set_to_none=True)
        loss.backward()
        nn.utils.clip_grad_norm_(w, 1)
        adam.step()
        slow.step()
    return [v.detach() for v in w], mean, sd


def plain(net):  # the same for inputs as they come
    (a, b, *rest), mean, sd = net
    return [a / sd, b - a / sd @ mean, *rest]


def error(seas, guess, patch=1):  # of sun and sky together, for the four kinds of water. The two halves take out the grain.
    e = []
    for x, k, a, b, share, bright in seas:
        if len(x) < 500:
            continue
        mix = lambda v: share * v[:, :4] + (1 - share) * v[:, 4:]
        p, a, b = mix(guess(x, k)), mix(a), mix(b)
        if patch > 1:  # averages over points that expect about the same light
            i = mix(bubbles(None, x, k)).sum(1).argsort()[: len(x) // patch * patch]
            p, a, b, bright = (v[i].reshape(-1, patch, 4).mean(1) for v in (p, a, b, bright))
        e.append(((p - a) * (p - b) / bright**2).mean(0))
    return [round(v, 3) for v in torch.stack(e).mean(0).clamp(min=0).sqrt().tolist()]


def glsl(w, head, ends):
    pack = lambda name, a: name + "(" + ",".join(f"{v:.5g}" for v in a.flatten().tolist()) + ")"
    out = head.copy()
    for j, n in enumerate("pq"):
        part = slice(4 * j, 4 * j + 4)
        out.append(f"  vec4 {n}={pack('vec4', w[1][part])}\n    +{pack('mat4', w[0][part, :4].T)}*a\n    +{pack('mat4', w[0][part, 4:].T)}*b;")
    out.append("  p/=1.+abs(p);q/=1.+abs(q);")
    for name, kind, rows in (("sun", "3", slice(0, 3)), ("sky", "2", slice(3, 5))):
        m = f"mat4x{kind}"
        out.append(f"  vec{kind} {name}={pack('vec' + kind, w[3][rows])}+{pack(m, w[2][rows, :4].T)}*p+{pack(m, w[2][rows, 4:].T)}*q;")
    out += [
        f"  vec3 k=(lost+{-KINDS[0]:.4f})*{1 / (KINDS[1] - KINDS[0]):.4f};",
        *ends,
        "}",
    ]
    return "\n".join(out) + "\n"


files = sorted(Path(sys.argv[1]).glob("*.bin"))
sets = [list(v) for v in zip(*(load(f) for f in files))]
# The first network is too small for the steep seas as well: with them it gets worse in all the others.
sets[0] = [s for s, f in zip(sets[0], files) if not f.stem.startswith(("steep", "meet"))]
# Waves focus light into lines too fine for the mesh, and bubbles light up along them: judge those by patches.
names, patches = ("waves", "bubbles"), (1, 64)
print(*map(len, sets), "seas. Error for clear to murky water, as a share of how bright the water looks there")
if "--study" in sys.argv:
    for name, patch, seas, guess, once in zip(names, patches, sets, (light, bubbles), (estimate, lambda x, k: bubbles(None, x, k))):
        nothing = lambda x, k: torch.full((len(x), 8), 1.0 if name == "waves" else 0.0, device=device)
        print(name, "| left out", error(seas, nothing, patch), "scattered once", error(seas, once, patch))
        for third in range(3):
            w = fit([s for i, s in enumerate(seas) if i % 3 != third], guess, steps=3000)
            print("  network, unseen seas", error(seas[third::3], lambda x, k: guess(w, x, k), patch), "without it", error(seas[third::3], nothing, patch), flush=True)
else:
    head = [
        "// How waves change the light that comes out of the water, against the same view of a level sea,",
        "// learned from paths traced through this very sea. Written by offline/train-water.py.",
        "// a: behind, see mesh.glsl. b: see glowView. lost: the logarithm of what each colour loses per metre.",
        "void waterLight(vec4 a,vec4 b,vec3 lost,out vec3 bySun,out vec3 bySky){",
    ]
    more = ["// What bubbles under the crests add to it. a: airy, see mesh.glsl.", head[3].replace("waterLight", "airLight")]
    curves = [f"exp(clamp({v},-4.,3.))" for v in ("sun.x+k*(sun.y+k*sun.z)", "sky.x+k*sky.y")]
    added = [f"(exp(clamp(mix(vec3(a.{p}),vec3(a.{q}),k),0.,8.))-1.)*" for p, q in ("xy", "zw")]
    out, text = Path(__file__).parent.parent / "web/lib/glow.glsl", ""
    old = out.read_text()
    for name, patch, seas, guess, start, first in zip(names, patches, sets, (light, bubbles), (head, more), (["", ""], added)):
        if name == "waves" and "--bubbles" in sys.argv:  # keep the other network as it is
            text += old[: old.index(more[0])] if more[0] in old else old[: old.index("void airLight")] if "void airLight" in old else old
            continue
        best = min((fit(seas, guess, seed=s) for s in range(3)), key=lambda w: sum(error(seas, lambda x, k: guess(w, x, k), patch)))
        w = plain(best)
        print(name, sum(v.numel() for v in w), "numbers", error(seas, lambda x, k: guess(best, x, k), patch))
        text += glsl(w, start, [f"  {n}={f}{c};" for n, f, c in zip(("bySun", "bySky"), first, curves)])
    out.write_text(text)
