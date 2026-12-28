"""Teach a small network how low clouds scatter light, from the paths traced by scatter.mjs.

python offline/train.py data/scatter           writes web/lib/sky-scatter.glsl
python offline/train.py data/scatter --study   tests on kinds of cloud left out of the training
"""
import re
import sys
from pathlib import Path

import numpy as np
import torch
from torch import nn

device = "cuda" if torch.cuda.is_available() else "cpu"
files = sorted(Path(sys.argv[1]).glob("*.bin"))
runs = {f.stem: torch.tensor(np.fromfile(f, np.float32).reshape(-1, 13), device=device) for f in files}
kinds = sorted({re.sub(r"^\d+-", "", k) for k in runs})
kind = lambda names: torch.cat([v for k, v in runs.items() if re.sub(r"^\d+-", "", k) in names])
goal = lambda r: (r[:, 9:11] + r[:, 11:13]) / 2
WEIGHT = torch.tensor([8.0, 1.0], device=device)  # full sun outshines the sky


def fit(rows, epochs=60, seed=1):
    torch.manual_seed(seed)
    x, y = rows[:, :8], goal(rows).clamp(min=0).sqrt()
    mean, sd = x.mean(0), x.std(0) + 1e-3
    x = (x - mean) / sd
    net = nn.Sequential(nn.Linear(8, 8), nn.ReLU(), nn.Linear(8, 8), nn.ReLU(), nn.Linear(8, 2)).to(device)
    batch = 4096
    steps = epochs * (len(x) // batch + 1)
    adam = torch.optim.AdamW(net.parameters(), lr=0.01, weight_decay=1e-5)
    slow = torch.optim.lr_scheduler.OneCycleLR(adam, 0.012, total_steps=steps, pct_start=0.1)
    for _ in range(steps):
        i = torch.randint(len(x), (batch,), device=device)
        loss = ((net(x[i]) - y[i]).square() * WEIGHT).mean()
        adam.zero_grad(set_to_none=True)
        loss.backward()
        adam.step()
        slow.step()
    w = [p.detach().clone() for p in net.parameters()]
    w[0] = w[0] / sd  # take the inputs as they come
    w[1] = w[1] - w[0] @ mean
    return w


def scattered(w, x):
    for i in (0, 2):
        x = (x @ w[i].T + w[i + 1]).clamp(min=0)
    s = (x @ w[4].T + w[5]).clamp(min=0).square()
    return torch.stack([s[:, 0], s[:, 1].clamp(max=1)], 1)


def error(p, rows):  # mean absolute error as a share of the mean, sun then sky
    y = goal(rows)
    return [round(100 * v, 1) for v in ((p - y).abs().mean(0) / y.mean(0)).tolist()]


def formula(rows):  # what the sky drew before: diffusion in a slab
    hg = lambda g, c: (1 - g * g) / (4 * np.pi * (1 + g * g - 2 * g * c) ** 1.5)
    depth = lambda v, k: (1 / v.clamp(min=1e-6) - 1) / k
    front, back, roof, ground = rows[:, 8], *(depth(rows[:, i], 0.15) for i in (2, 3, 4))
    c, sun, deep, k = 1 - 2 * rows[:, 6] ** 2, rows[:, 7].clamp(min=0), rows[:, 5], 6
    both = front + back
    even = (back + k) / (both + 2 * k) * both / (both + 5)
    even = even * (1 - 0.34 * torch.exp(-0.5 * front) * (0.7 - 0.6 * c).clamp(0, 1)) * (0.42 + 0.58 * torch.exp(-0.07 * front))
    sunlight = 0.8 * (0.6 * hg(0.42, c) + 0.4 * hg(-0.12, c)) * torch.exp(-0.2 * front) + (0.30 + 0.14 * sun) * even
    sky = (ground + k) / (roof + ground + 2 * k)
    sky = (sky + (0.62 - sky) * 0.45 * (1 - deep) ** 2) * torch.exp(-0.012 * roof)
    return torch.stack([sunlight, sky], 1)


def glsl(w):
    pack = lambda name, a: name + "(" + ",".join(f"{v:.5g}" for v in a.flatten().tolist()) + ")"
    out = [
        "// Light scattered more than once inside a low cloud, learned from paths traced through this",
        "// very model. Written by offline/train.py. a, b: see settingAt. x: sunlight, for one unit",
        "// of sun. y: how much of the light from outside comes from the sky, and not from the sea.",
        "vec2 scattered(vec4 a,vec4 b){",
    ]
    names = ["a", "b"]
    for i, new in ((0, "pq"), (2, "uv")):
        for j, n in enumerate(new):
            part = slice(4 * j, 4 * j + 4)
            terms = "".join(f"\n    +{pack('mat4', w[i][part, 4 * k : 4 * k + 4].T)}*{m}" for k, m in enumerate(names))
            out.append(f"  vec4 {n}=max(vec4(0.),{pack('vec4', w[i + 1][part])}{terms});")
        names = list(new)
    terms = "".join(f"+{pack('mat4x2', w[4][:, 4 * k : 4 * k + 4].T)}*{m}" for k, m in enumerate(names))
    out += [f"  vec2 s=max(vec2(0.),{pack('vec2', w[5])}{terms});", "  return vec2(s.x*s.x,min(1.,s.y*s.y));", "}"]
    return "\n".join(out) + "\n"


if "--study" in sys.argv:
    presets = [k for k in kinds if not k.startswith("random")]
    groups = {k: [k] for k in presets} | {"random": [k for k in kinds if k.startswith("random")][::5]}
    print("error on clouds left out of the training, % of the mean: [sun, sky]")
    for name, out in groups.items():
        test, train = kind(out), kind([k for k in kinds if k not in out])
        old, y = formula(test), goal(test)
        gain = (y[:, 0].mean() / old[:, 0].mean()).item()
        noise = ((test[:, 9:11] - test[:, 11:13]).abs().mean(0) / 2 / y.mean(0) * 100).tolist()
        row = {"formula": error(old, test), f"formula x{gain:.2f}": error(old * torch.tensor([gain, 1], device=device), test)}
        row["network"] = error(scattered(fit(train, epochs=25), test[:, :8]), test)
        print(f"{name:9s}", row, "noise", [round(v, 1) for v in noise], flush=True)
else:
    rows = kind(kinds)
    best = min((fit(rows, seed=s) for s in range(4)), key=lambda w: sum(error(scattered(w, rows[:, :8]), rows)))
    p, y, old = scattered(best, rows[:, :8]), goal(rows), formula(rows)
    print(len(rows), "points", sum(v.numel() for v in best), "numbers. Error, % of the mean [sun, sky]:", error(p, rows), "formula:", error(old, rows))
    presets = kind([k for k in kinds if not k.startswith("random")])
    print("the formula is brighter by", round((formula(presets)[:, 0].mean() / goal(presets)[:, 0].mean()).item(), 2))
    (Path(__file__).parent.parent / "web/lib/sky-scatter.glsl").write_text(glsl(best))
