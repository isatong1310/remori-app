"""REMORIの体（組立）の表面を、Claudeと同じ方法で測る（3Dの完成条件C2・C3の一部）。

使い方：python scripts/check_3d_surface.py [hardware/design/model/body-assembled.stl]
- ザラザラ：部位ごとに、各点のまわり半径0.6mmの点に2次曲面を当て、いちばん大きいずれを出す。
  合格＝どの部位も中央値0.001mm以下（頭の上と同じなめらかさ）。手は磁石の栓の円（継ぎ目）を除く。
  まわりの面の向きが25°より大きく変わる所（角・つけ根・溝のふち）は、ここでは測らない
- 縦の切り口：足のまわり（z 4mm以下）に、真横を向いた平らな面（0.5mm²以上）がないこと
座標は組立（model/pose.json の13°）。必要なもの：numpy・scipy・trimesh
"""
import json
import sys
from pathlib import Path

import numpy as np
import trimesh
from scipy.spatial import cKDTree

ROOT = Path(__file__).resolve().parents[1] / 'hardware' / 'design'
path = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / 'model' / 'body-assembled.stl'
m = trimesh.load(path, force='mesh')
V, VN = m.vertices, m.vertex_normals
pose = json.loads((ROOT / 'model' / 'pose.json').read_text(encoding='utf-8'))
att = json.loads((ROOT / 'model' / 'attachment.json').read_text(encoding='utf-8'))
t = np.radians(-pose['backward_tilt_deg'])
R = np.array([[1, 0, 0], [0, np.cos(t), -np.sin(t)], [0, np.sin(t), np.cos(t)]])
shift = np.array(pose['body_translation_mm'])
hand_c = [R @ np.array(h['hand_center_mm']) + shift for h in att['hands']]
axis = R @ np.array([0, 1.0, 0])  # 磁石の軸（手の前後）
tree = cKDTree(V)
x, y, z = V.T


def near_cap(c, r=2.95):
    d = V - c
    radial = np.linalg.norm(d - np.outer(d @ axis, axis), axis=1)
    return (radial < r) & (np.abs(d @ axis) < 6)


regions = {
    '頭の上（基準）': (z > 50) & (np.abs(x) < 8),
    '胴の横（左）': (x < -24) & (z > 12) & (z < 24),
    '胴の背中': (y > 24) & (z > 10) & (z < 25) & (np.abs(x) < 10),
    '足（左）の上面': (np.abs(x + 13.5) < 4) & (y < -6) & (z > 3) & (z < 8),
    '足（右）の上面': (np.abs(x - 13.5) < 4) & (y < -6) & (z > 3) & (z < 8),
    '手（左）の前': (np.linalg.norm(V - hand_c[0], axis=1) < 5.5) & (y < hand_c[0][1] + 1) & ~near_cap(hand_c[0]),
    '手（右）の前': (np.linalg.norm(V - hand_c[1], axis=1) < 5.5) & (y < hand_c[1][1] + 1) & ~near_cap(hand_c[1]),
}


def residual(ids):
    out = np.full(len(ids), np.nan)
    for k, (i, js) in enumerate(zip(ids, tree.query_ball_point(V[ids], 0.6))):
        js = np.asarray(js)
        if len(js) < 12:
            continue
        n = VN[i]
        if (VN[js] @ n).min() < np.cos(np.radians(25)):  # 角・つけ根・溝のふちの近くは、ここでは測らない（角はC2の角度で見る）
            continue
        u = np.cross(n, [1, 0, 0] if abs(n[0]) < .9 else [0, 1, 0]); u /= np.linalg.norm(u); w = np.cross(n, u)
        P = V[js] - V[i]; a, b, h = P @ u, P @ w, P @ n
        keep = h > -0.3  # 向かい合う面を混ぜない
        a, b, h = a[keep], b[keep], h[keep]
        A = np.c_[a * a, a * b, b * b, a, b, np.ones_like(a)]
        c, *_ = np.linalg.lstsq(A, h, rcond=None)
        out[k] = np.abs(h - A @ c).max()
    return out[np.isfinite(out)]


rng = np.random.default_rng(0)
ok = True
print(f'対象：{path}')
for name, sel in regions.items():
    ids = np.where(sel)[0]
    if len(ids) > 1500:
        ids = rng.choice(ids, 1500, replace=False)
    r = residual(ids)
    med = float(np.median(r)) if len(r) else float('nan')
    good = med <= 0.001
    ok &= good
    print(f'{"合格" if good else "不合格"}  {name}: 点{len(r)}  中央値 {med:.4f}mm  95% {np.percentile(r, 95):.4f}mm  最大 {r.max():.4f}mm')

# 足のまわりの、真横を向いた平らな面（縦の切り口）
fc, fn, fa = m.triangles_center, m.face_normals, m.area_faces
side = (np.abs(fn[:, 0]) > .99) & (fc[:, 2] < 4) & (fc[:, 1] < -5) & (np.abs(np.abs(fc[:, 0]) - 10) < 5)
key = np.round(fc[side, 0] / .05).astype(int) * 2 + (fn[side, 0] > 0)
cut = 0.0
for k in np.unique(key):
    s_ = key == k
    area = fa[side][s_].sum()
    if area >= 0.5:
        cut += area
        print(f'不合格  縦の切り口：x={fc[side][s_, 0].mean():+.2f}mm に {area:.2f}mm²（y {fc[side][s_, 1].min():.1f}〜{fc[side][s_, 1].max():.1f}、z {fc[side][s_, 2].min():.1f}〜{fc[side][s_, 2].max():.1f}）')
ok &= cut == 0
if cut == 0:
    print('合格  縦の切り口：なし')
print('全体：', '合格' if ok else '不合格')
sys.exit(0 if ok else 1)
