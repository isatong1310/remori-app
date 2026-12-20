import hashlib
import json
import numpy as np
from PIL import Image, ImageDraw
from pathlib import Path
import runpy

globals().update({k: v for k, v in runpy.run_path(str(Path(__file__).with_name('inspect-premium-assets.py'))).items() if k in ('ROOT', 'REFERENCE', 'FRAMES', 'OUT')})

# 画像の拡大のみを補正する。位置合わせ・局所修復はしない。
REGIONS = {
    8: [(270, 340, 450, 475), (550, 355, 715, 495)],
    9: [(270, 340, 450, 475), (550, 355, 715, 495)],
    10: [(270, 340, 450, 475), (550, 355, 715, 495)],
    11: [(640, 80, 850, 335)],
    12: [(30, 490, 375, 800)],
    13: [(420, 440, 565, 530)],
}

def pixels(im):
    a = np.asarray(im.convert('RGBA')).astype(float)
    return np.dstack((a[:, :, :3] * a[:, :, 3:4] / 255, a[:, :, 3]))

results = []
contact = Image.new('RGB', (1024, 6 * 350), '#F6F1E7')
draw = ImageDraw.Draw(contact)
for row, path in enumerate(sorted(FRAMES.glob('*.png'), key=lambda p: int(p.name.split('_')[0]))):
    number = int(path.name.split('_')[0])
    base_path = ROOT / 'assets/remori/points-down.png' if number == 12 else REFERENCE
    original, frame = Image.open(base_path).convert('RGBA'), Image.open(path).convert('RGBA')
    outside = np.ones((1024, 1024), dtype=bool)
    for x1, y1, x2, y2 in REGIONS[number]:
        outside[y1:y2, x1:x2] = False
    candidates = []
    for kernel in [Image.Resampling.NEAREST, Image.Resampling.BILINEAR, Image.Resampling.BICUBIC, Image.Resampling.LANCZOS]:
        base = original.resize(frame.size, kernel)
        diff = np.abs(pixels(base) - pixels(frame))
        candidates.append((float(diff[outside].mean()), kernel, base, diff))
    mean, kernel, base, diff = min(candidates, key=lambda item: item[0])
    visible = np.maximum(np.asarray(base)[:, :, 3], np.asarray(frame)[:, :, 3]) > 8
    changed = diff.max(axis=2) > 8
    exterior = outside & visible
    alpha_diff = np.abs(np.asarray(base)[:, :, 3].astype(int) - np.asarray(frame)[:, :, 3].astype(int))
    exterior_count = int((changed & exterior).sum())
    results.append({
        'number': number, 'source': path.name, 'sha256': hashlib.sha256(path.read_bytes()).hexdigest(),
        'reference': base_path.name, 'reference_sha256': hashlib.sha256(base_path.read_bytes()).hexdigest(),
        'source_size': original.size, 'comparison_size': frame.size, 'resampling': kernel.name,
        'allowed_regions': REGIONS[number], 'outside_mean_rgba_difference_0_255': round(mean, 5),
        'outside_any_rgba_difference': int((diff.max(axis=2)[outside] > 0).sum()),
        'outside_changed_over_8': exterior_count, 'outside_visible_pixels': int(exterior.sum()),
        'outside_changed_percent': round(exterior_count / exterior.sum() * 100, 5),
        'outside_alpha_changed_over_8': int(((alpha_diff > 8) & outside).sum()),
        'inside_changed_over_8': int((changed & ~outside).sum()),
        'frame_alpha_bbox': frame.getchannel('A').getbbox(), 'reference_alpha_bbox': base.getchannel('A').getbbox(),
        'accepted': exterior_count == 0 and number not in (8, 9),
    })
    heat = np.zeros((1024, 1024, 4), dtype=np.uint8)
    heat[changed & outside] = [184, 50, 42, 255]
    heat[changed & ~outside] = [179, 146, 87, 255]
    for col, im in enumerate([base, frame, Image.fromarray(heat)]):
        thumb = im.resize((320, 320))
        contact.paste(thumb, (col * 342, row * 350 + 26), thumb)
    draw.text((12, row * 350 + 8), f'{number}: reference | frame | difference; outside={exterior_count}px', fill='#2B2622')
OUT.mkdir(exist_ok=True, parents=True)
(OUT / 'frame-measurements.json').write_text(json.dumps(results, ensure_ascii=False, indent=2), encoding='utf-8')
contact.save(OUT / 'frame-differences.png')
print(json.dumps(results, ensure_ascii=True, indent=2))
