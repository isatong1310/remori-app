from pathlib import Path
import runpy
import json
import hashlib
from PIL import Image

config = runpy.run_path(str(Path(__file__).with_name('inspect-premium-assets.py')))
ROOT, MATERIALS, FRAMES, REFERENCE, OUT = (config[key] for key in ('ROOT', 'MATERIALS', 'FRAMES', 'REFERENCE', 'OUT'))
target = ROOT / 'assets/remori/premium'
target.mkdir(parents=True, exist_ok=True)
manifest = []

def export(source, name, size, lossless=False, normalize=False):
    im = Image.open(source)
    if normalize:
        im = im.resize((1024, 1024), Image.Resampling.LANCZOS)
    im.thumbnail(size, Image.Resampling.LANCZOS)
    output = target / (name + '.webp')
    im.save(output, 'WEBP', quality=84, method=6, lossless=lossless)
    manifest.append({'source': source.name, 'source_sha256': hashlib.sha256(source.read_bytes()).hexdigest(), 'output': output.name, 'dimensions': im.size, 'source_bytes': source.stat().st_size, 'bytes': output.stat().st_size, 'lossless': lossless})

for number, name, size in [(2, 'washi', (780, 1690)), (3, 'cover', (512, 700)), (4, 'shelf', (1024, 200)), (5, 'open-book', (1024, 700))]:
    export(next(MATERIALS.glob(f'{number}_*.png')), name, size)
export(REFERENCE, 'normal', (560, 560), lossless=True, normalize=True)
export(ROOT / 'assets/remori/points-down.png', 'points-down', (768, 768), lossless=True, normalize=True)
for number, name, size in [(10, 'smile', 560), (11, 'ear', 560), (12, 'hand', 768), (13, 'speak', 560)]:
    export(next(FRAMES.glob(f'{number}_*.png')), name, (size, size), lossless=True)
(OUT / 'asset-manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding='utf-8')
print(f'{len(manifest)} assets: {sum(item["bytes"] for item in manifest):,} bytes')
