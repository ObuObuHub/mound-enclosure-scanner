"""The networks of both searches in PyTorch, and what else is worked out on the graphics card. Heights come in as N x 1 x rows x columns."""
import math
import os

import numpy as np
import torch
import torch.nn.functional as F
from torch import nn

from .enclosures import APART, RADII, WAYS, WIDTHS, Enclosures
from .mounds import Mounds

_HERE = os.path.dirname(os.path.abspath(__file__))


def device():
    if torch.cuda.is_available():
        return "cuda"
    return "mps" if torch.backends.mps.is_available() else "cpu"


def _mean(z, k):
    """Mean over k x k cells; the picture loses k - 1 cells across."""
    return F.avg_pool2d(F.avg_pool2d(z, (k, 1), 1), (1, k), 1)


def _inner(x, k):
    return x[:, :, k:x.shape[2] - k, k:x.shape[3] - k]


def raised(z):
    """N x 1 x H x W heights -> N x 3 x (H - 62) x (W - 62): how far each cell stands above the mean of the 11, 21 and 31 cells
    around it, divided by how uneven the ground is there, so that a bank of 20 cm in a field looks like one of 2 m on a hill."""
    z = _mean(z, 3)
    above = torch.cat([_inner(z, 15) - _inner(_mean(z, 2 * r + 1), 15 - r) for r in (5, 10, 15)], 1)
    return (_inner(above, 15) / (_mean(above * above, 31) + 0.03 ** 2).sqrt()).clamp(-4, 4) * 0.5


def coloured(z):
    """N x 1 x H x W heights -> N x 3 x (H - 94) x (W - 94): the relief in colours, 0-1. Orange stands above the ground around,
    blue lies below it; the light comes from the north-west."""
    z = _mean(z, 3)
    above = _inner(z, 15) - _mean(z, 31)
    east, south = _inner((z[:, :, 1:-1, 2:] - z[:, :, 1:-1, :-2]) / 2, 14), _inner((z[:, :, 2:, 1:-1] - z[:, :, :-2, 1:-1]) / 2, 14)
    usual = (_mean(above * above, 63) + 0.03 ** 2).sqrt() * 2.2
    steep = (_mean(east * east + south * south, 63) + 0.03 ** 2).sqrt() * 2.2
    c = (_inner(above, 31) / usual).clamp(-1, 1)
    light = (0.62 + (_inner(east, 31) + _inner(south, 31)) * 0.7 * 1.6 * 0.45 / steep).clamp(0.15, 1)
    up, down = c.clamp(0, 1), (-c).clamp(0, 1)
    return torch.cat([(200 * (1 - up - down) + a * up + b * down) * light * 1.25 / 255 for a, b in ((235, 80), (110, 120), (70, 215))], 1).clamp(0, 1)


class FirstNet(nn.Module):
    """Five layers, 191 thousand numbers. Three answers, one for each shape; the fourth, a piece of rampart, only helped to train."""

    def __init__(self, answers=4):
        super().__init__()
        layers, a = [], 3
        for b in (16, 32, 64, 96, 128):
            layers += [nn.Conv2d(a, b, 3, 2, 0, bias=False), nn.BatchNorm2d(b), nn.ReLU()]
            a = b
        self.c, self.f = nn.Sequential(*layers), nn.Linear(a, answers)

    def forward(self, x):
        return self.f(self.c(x).mean((2, 3)))[:, :3]

    def everywhere(self, x):
        """The answers for every window of 96 x 96 cells, 8 cells apart. The first three layers step 8 cells together, so they are worked
        out once; after them the steps become gaps between the cells that are read, which gives the same as moving the picture 16 times."""
        x = self.c[:9](x)
        for i, gap in ((9, 1), (12, 2)):
            x = self.c[i + 1:i + 3](F.conv2d(x, self.c[i].weight, dilation=gap))
        return F.conv2d(x, self.f.weight[:3, :, None, None].expand(-1, -1, 2, 2) / 4, self.f.bias[:3], dilation=4)


class SecondNet(nn.Module):
    """ResNet18, with an answer for each shape."""

    def __init__(self):
        from torchvision.models import resnet18
        super().__init__()
        self.n, self.f = resnet18(), nn.Linear(512, 3)
        self.n.fc = nn.Identity()
        self.register_buffer("m", torch.tensor([0.485, 0.456, 0.406])[None, :, None, None], persistent=False)
        self.register_buffer("s", torch.tensor([0.229, 0.224, 0.225])[None, :, None, None], persistent=False)

    def forward(self, x):
        return self.f(self.n((x - self.m) / self.s))


class DitchNet(nn.Module):
    """Looks at the ground around a circle, unrolled: 64 directions by 32 distances from the middle."""

    def __init__(self, a=16, b=32):
        super().__init__()
        self.c = nn.ModuleList([nn.Conv2d(3, a, (5, 3), padding=(0, 1), bias=False), nn.Conv2d(a, b, (5, 3), stride=(2, 1), padding=(0, 1), bias=False),
                                nn.Conv2d(b, b, (5, 3), stride=(2, 1), padding=(0, 1), bias=False)])
        self.n, self.f = nn.ModuleList([nn.BatchNorm2d(a), nn.BatchNorm2d(b), nn.BatchNorm2d(b)]), nn.Linear(3 * b * 8, 1)

    def forward(self, x):
        for i, (conv, norm) in enumerate(zip(self.c, self.n)):
            x = F.relu(norm(conv(F.pad(x, (0, 0, 2, 2), mode="circular"))))
            if i < 2:
                x = F.max_pool2d(x, (1, 2))
        order = x.sort(2)[0]           # all directions, the weakest quarter of them and the strongest
        return self.f(torch.cat([x.mean(2), order[:, :, :4].mean(2), order[:, :, -4:].mean(2)], 1).flatten(1)).squeeze(1)


# ── mounds ───────────────────────────────────────────────────────────────────────────────────────────────────────────
def above(z):
    """N x 1 x H x W heights -> N x 3 x (H - 32) x (W - 32): how far each cell stands above the mean of the 11, 21 and 31 cells around it."""
    z = _mean(z, 3)
    return torch.cat([((_inner(z, 15) - _inner(_mean(z, 2 * r + 1), 15 - r)) / limit).clamp(-1, 1) for r, limit in ((5, 0.5), (10, 0.5), (15, 1.0))], 1)


class SweepNet(nn.Module):
    """Five layers, 190 thousand numbers. Looks at 96 x 96 cells and says how much their middle resembles a mound."""

    def __init__(self):
        super().__init__()
        layers, a = [], 3
        for b in (16, 32, 64, 96, 128):
            layers += [nn.Conv2d(a, b, 3, 2, 1, bias=False), nn.BatchNorm2d(b), nn.ReLU()]
            a = b
        self.c, self.f = nn.Sequential(*layers), nn.Linear(a, 1)

    def forward(self, x):
        return self.f(self.c(x).mean((2, 3)))[:, 0]

    def folded(self):
        """The layers with their normalisation worked into the numbers."""
        for conv, norm in zip(self.c[::3], self.c[1::3]):
            k = norm.weight / (norm.running_var + norm.eps).sqrt()
            yield conv.weight * k[:, None, None, None], (norm.bias - norm.running_mean * k)[None, :, None, None]

    def everywhere(self, x):
        """The answers for every window of 96 x 96 cells, 8 cells apart, in one go. A window has nothing beyond its edge, and of the cells that
        are read only the first row and the first column of a layer touch the edge: these are worked out apart, once for the top edge, once
        for the left one and once for the corner; all the rest is the same for every window."""
        rows, cols = (x.shape[2] - 96) // 8 + 1, (x.shape[3] - 96) // 8 + 1
        top, left, corner = x[:, :, ::8][:, :, :rows], x[:, :, :, ::8][..., :cols], x[:, :, ::8, ::8][:, :, :rows, :cols]
        for (k, b), (step, per, gap) in zip(self.folded(), ((2, 8, 1), (2, 4, 1), (2, 2, 1), (1, 1, 1), (1, 1, 2))):
            below, right = lambda a: a[:, :, gap::per][:, :, :rows], lambda a: a[:, :, :, gap::per][..., :cols]
            across, down = {"stride": (1, step), "padding": (0, gap), "dilation": (1, gap)}, {"stride": (step, 1), "padding": (gap, 0), "dilation": (gap, 1)}
            under = below(x)
            corner = F.relu(F.conv2d(corner, k[:, :, 1:2, 1:2]) + F.conv2d(right(top), k[:, :, 1:2, 2:]) + F.conv2d(below(left), k[:, :, 2:, 1:2]) + F.conv2d(right(under), k[:, :, 2:, 2:]) + b)
            top = F.relu(F.conv2d(top, k[:, :, 1:2], **across) + F.conv2d(under, k[:, :, 2:], **across) + b)
            left = F.relu(F.conv2d(left, k[:, :, :, 1:2], **down) + F.conv2d(right(x), k[:, :, :, 2:], **down) + b)
            x = F.relu(F.conv2d(x, k, stride=step, padding=gap, dilation=gap) + b)
        total = corner + sum(top[:, :, :, d:d + cols] + left[:, :, d:d + rows] for d in (4, 8)) + sum(x[:, :, a:a + rows, b:b + cols] for a in (4, 8) for b in (4, 8))
        return F.conv2d(total / 9, self.f.weight[:, :, None, None], self.f.bias)


class ShapeNet(nn.Module):
    """Looks at 80 x 80 m around a place, in four views of the ground."""

    def __init__(self):
        super().__init__()
        self.c = nn.Sequential(nn.Conv2d(4, 16, 3, 2, 1), nn.ReLU(), nn.Conv2d(16, 32, 3, 2, 1), nn.ReLU(), nn.Conv2d(32, 64, 3, 2, 1), nn.ReLU())
        self.f = nn.Linear(64, 1)

    def forward(self, x):
        return self.f(self.c(x).mean((2, 3)))[:, 0]


def _ready(net, numbers, where):
    net.load_state_dict({k: v.float() if v.is_floating_point() else v for k, v in numbers.items()})
    return net.to(where).eval()


class Networks:
    """Answers the two searches. `enclosures` and `mounds` hold the numbers of their networks; either may be missing."""

    def __init__(self, enclosures=None, mounds=None, where=None):
        self.device = where or device()
        if enclosures:
            self.first = [_ready(FirstNet(), s, self.device) for s in enclosures["first"]]
            self.second = [_ready(SecondNet(), s, self.device) for s in enclosures["second"]]
            self.third = [_ready(DitchNet(), s, "cpu") for s in enclosures["third"]]
        if mounds:
            self.sweeps, self.shape = [[_ready(SweepNet(), s, self.device) for s in version] for version in mounds["search"]], _ready(ShapeNet(), mounds["shape"], self.device)

    @torch.inference_mode()
    def __call__(self, name, x, *more):
        name, _, version = name.partition("-")
        x = torch.from_numpy(np.ascontiguousarray(x)).to("cpu" if name in ("raised", "ditch") else self.device)
        return getattr(self, "_" + name)(x, *([int(version)] if version else more)).cpu().numpy()

    def _search(self, z):
        x = raised(z)
        return sum(net.everywhere(x) for net in self.first) / len(self.first)

    def _judge(self, z):
        x = raised(z)
        return sum(net(x) for net in self.first) / len(self.first)

    def _look(self, z):
        x = coloured(z)
        return sum(net(x) for net in self.second) / len(self.second)

    def _raised(self, z):
        return raised(z)

    def _ditch(self, x):
        return sum(net(x) for net in self.third) / len(self.third)

    def _circles(self, z, report):
        return _circles(z[None, None], report)

    def _sweep(self, z, version):
        x = above(z)
        return sum(net.everywhere(x) for net in self.sweeps[version]) / len(self.sweeps[version])

    def _centre(self, z, version):
        x = above(z)
        return sum(net(x) for net in self.sweeps[version]) / len(self.sweeps[version])

    def _shape(self, x):
        return torch.sigmoid(self.shape(x / 255))


# ── the search for circles: for every middle and radius, in how many directions a ditch runs across the radius at that distance ──
def _curvature(z, width):
    """For a width of ditch, the curvature of the ground (xx, xy, yy), divided by what is usual around."""
    s = width / 2
    h = int(math.ceil(3.5 * s))
    x = torch.arange(-h, h + 1, dtype=torch.float32)
    g = torch.exp(-x * x / 2 / s / s)
    g /= g.sum()
    once, twice = -x / s / s * g, (x * x / s ** 4 - 1 / s / s) * g
    twice -= twice.sum() * g                    # level ground has no curvature, however high it lies
    blur = lambda a, b: s * s * F.conv2d(F.conv2d(F.pad(z, (h,) * 4, mode="replicate"), a.view(1, 1, 1, -1).to(z.device)), b.view(1, 1, -1, 1).to(z.device))
    a, b, c = blur(twice, g), blur(once, once), blur(g, twice)
    e, w = (3 * a * a + 3 * c * c + 2 * a * c + 4 * b * b) / 8, int(min(121, 8 * 2 * s * 2 + 1)) // 2 * 2 + 1
    e = F.avg_pool2d(F.avg_pool2d(F.pad(e, (w // 2,) * 4, mode="replicate"), (w, 1), 1), (1, w), 1)
    return torch.cat([a, b, c], 1)[0] / (e[0].sqrt() + 0.012)


def _circles(z, report):
    h, w = z.shape[2:]
    reach = int(max(RADII) * 1.07 / 2 + 2.3 * max(WIDTHS) / 2) + 2
    nh, nw = len(range(APART // 2, h, APART)), len(range(APART // 2, w, APART))
    ph, pw = -(h + 2 * reach) % APART + APART, -(w + 2 * reach) % APART + APART
    best = torch.full((len(RADII), nh, nw), -math.inf, device=z.device)
    for i, width in enumerate(WIDTHS):
        xx, xy, yy = _curvature(z, width)
        radii = [j for j, r in enumerate(RADII) if width <= r / 5]
        total = torch.zeros((len(radii), nh, nw), device=z.device)
        for n, u in enumerate(np.arange(WAYS) * 2 * math.pi / WAYS):
            report((sum(WIDTHS[:i]) + width * (0.3 + 0.7 * n / WAYS)) / sum(WIDTHS))
            cos, sin = math.cos(u), math.sin(u)
            along = -(cos * cos * xx - 2 * cos * sin * xy + sin * sin * yy)
            along = F.pixel_unshuffle(F.pad(along[None, None], (reach, reach + pw, reach, reach + ph), mode="replicate"), APART)[0]

            def at(d):
                y, x = reach + APART // 2 - round(d * sin / 2), reach + APART // 2 + round(d * cos / 2)
                return along[(y % APART) * APART + x % APART, y // APART:y // APART + nh, x // APART:x // APART + nw]
            for j, r in enumerate(RADII[radii]):
                lowest = -torch.minimum(torch.minimum(at(r * 0.93), at(r)), at(r * 1.07))
                foot = (-at(max(0.0, r - 2.3 * width))).clamp(0, 1) + (-at(r + 2.3 * width)).clamp(0, 1)      # the ground has to turn back on both sides
                total[j] += lowest.clamp(-0.5, 1.5) - 0.5 * foot
        best[radii] = torch.maximum(best[radii], total / WAYS)
    return best


def searches(kinds=("mounds", "enclosures"), where=None):
    """The searches for these kinds of places, with their networks behind them."""
    data = {kind: torch.load(os.path.join(_HERE, kind + ".pt"), map_location="cpu", weights_only=True) for kind in kinds}
    answer = Networks(**data, where=where)
    return {kind: {"mounds": Mounds, "enclosures": Enclosures}[kind](data[kind], answer) for kind in kinds}
