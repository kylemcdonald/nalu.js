"""Teach a small network how waves change the light that comes out of the water, from the paths traced by water.mjs.

python offline/train-water.py data/glow           writes web/lib/glow.glsl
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


def load(file):  # inputs, kinds of water on the scale of KINDS, and the light against a level sea in two halves of the paths
    r, case = np.fromfile(file, np.float32).reshape(-1, 41), json.loads(file.with_suffix(".json").read_text())
    r = r[np.isfinite(r).all(1)]
    k = (np.log(case["lost"]) - KINDS[0]) / (KINDS[1] - KINDS[0])
    even = level(r, (r[:, 25:33] + r[:, 33:41]) / 2)
    up = max(np.sin(np.radians(case["sun"])), 0.03)
    share = np.full((len(r), 1), up / (up + 0.12))  # of the sun in the light of a clear day
    return [torch.tensor(v, dtype=torch.float32, device=device) for v in (r[:, :8], np.tile(k, (len(r), 1)), r[:, 9:17] / even, r[:, 17:25] / even, share)]


def light(w, x, k):
    for i in (0, 2)[: len(w) // 2 - 1]:
        x = x @ w[i].T + w[i + 1]
        x = x / (1 + x.abs())
    c = x @ w[-2].T + w[-1]
    return torch.cat([c[:, :1] + k * (c[:, 1:2] + k * c[:, 2:3]), c[:, 3:4] + k * c[:, 4:5]], 1).clamp(-4, 3).exp()


def estimate(x, k):  # light scattered once, as mesh.glsl adds it up
    return torch.cat([x[:, i : i + 1] + k * (x[:, i + 1 : i + 2] - x[:, i : i + 1]) for i in (0, 2)], 1).clamp(-3, 2.5).exp()


def fit(seas, steps=12000, seed=1, wide=8):
    torch.manual_seed(seed)
    x, k, a, b, share = (torch.cat(v) for v in zip(*seas))
    mean, sd = x.mean(0), x.std(0) + 1e-3
    y, both = (a + b) / 2, torch.cat([share.expand(-1, 4), 1 - share.expand(-1, 4)], 1)
    weight = both / (0.5 + estimate(x, k)[:, :4].repeat(1, 2))  # the eye sees ratios
    w = [torch.randn(wide, 8) * 0.35, torch.randn(wide), torch.randn(5, wide) * 0.07, torch.zeros(5)]
    w = [v.to(device).requires_grad_() for v in w]
    adam = torch.optim.AdamW(w, lr=0.01, weight_decay=0.02)  # small weights bend softly
    slow = torch.optim.lr_scheduler.OneCycleLR(adam, 0.01, total_steps=steps, pct_start=0.1)
    for _ in range(steps):
        i = torch.randint(len(x), (16384,), device=device)
        loss = ((light(w, (x[i] - mean) / sd, k[i]) - y[i]) * weight[i]).square().mean()
        adam.zero_grad(set_to_none=True)
        loss.backward()
        nn.utils.clip_grad_norm_(w, 1)
        adam.step()
        slow.step()
    w = [v.detach() for v in w]
    w[0] = w[0] / sd  # take the inputs as they come
    w[1] = w[1] - w[0] @ mean
    return w


def error(seas, guess):  # of sun and sky together, for the four kinds of water. The two halves take out the grain.
    e = []
    for x, k, a, b, share in seas:
        mix = lambda v: share * v[:, :4] + (1 - share) * v[:, 4:]
        p = mix(guess(x, k))
        e.append(((p - mix(a)) * (p - mix(b))).mean(0))
    return [round(v, 3) for v in torch.stack(e).mean(0).clamp(min=0).sqrt().tolist()]


def glsl(w):
    pack = lambda name, a: name + "(" + ",".join(f"{v:.5g}" for v in a.flatten().tolist()) + ")"
    out = [
        "// How waves change the light that comes out of the water, against the same view of a level sea,",
        "// learned from paths traced through this very sea. Written by offline/train-water.py.",
        "// a: behind, see mesh.glsl. b: see glowView. lost: the logarithm of what each colour loses per metre.",
        "void waterLight(vec4 a,vec4 b,vec3 lost,out vec3 bySun,out vec3 bySky){",
    ]
    for j, n in enumerate("pq"):
        part = slice(4 * j, 4 * j + 4)
        out.append(f"  vec4 {n}={pack('vec4', w[1][part])}\n    +{pack('mat4', w[0][part, :4].T)}*a\n    +{pack('mat4', w[0][part, 4:].T)}*b;")
    out.append("  p/=1.+abs(p);q/=1.+abs(q);")
    for name, kind, rows in (("sun", "3", slice(0, 3)), ("sky", "2", slice(3, 5))):
        m = f"mat4x{kind}"
        out.append(f"  vec{kind} {name}={pack('vec' + kind, w[3][rows])}+{pack(m, w[2][rows, :4].T)}*p+{pack(m, w[2][rows, 4:].T)}*q;")
    out += [
        f"  vec3 k=(lost+{-KINDS[0]:.4f})*{1 / (KINDS[1] - KINDS[0]):.4f};",
        "  bySun=exp(clamp(sun.x+k*(sun.y+k*sun.z),-4.,3.));",
        "  bySky=exp(clamp(sky.x+k*sky.y,-4.,3.));",
        "}",
    ]
    return "\n".join(out) + "\n"


seas = [load(f) for f in sorted(Path(sys.argv[1]).glob("*.bin"))]
print(len(seas), "seas. Error for clear to murky water, 1 is the light of a level sea")
if "--study" in sys.argv:
    print("level sea", error(seas, lambda x, k: torch.ones(len(x), 8, device=device)), "scattered once", error(seas, estimate))
    for third in range(3):
        w = fit([s for i, s in enumerate(seas) if i % 3 != third], steps=3000)
        print("network, unseen seas", error(seas[third::3], lambda x, k: light(w, x, k)), flush=True)
else:
    best = min((fit(seas, seed=s) for s in range(3)), key=lambda w: sum(error(seas, lambda x, k: light(w, x, k))))
    print("network", sum(v.numel() for v in best), "numbers", error(seas, lambda x, k: light(best, x, k)))
    (Path(__file__).parent.parent / "web/lib/glow.glsl").write_text(glsl(best))
