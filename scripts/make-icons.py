# Draws the app icons (a white dinner bell on orange). Run: python3 scripts/make-icons.py
from PIL import Image, ImageDraw
import os

OUT = os.path.join(os.path.dirname(__file__), '..', 'public')
ORANGE = (194, 65, 12, 255)
CREAM = (255, 250, 245, 255)

def bell(size, pad_frac, rounded=True):
    S = size * 4  # supersample
    img = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if rounded:
        d.rounded_rectangle([0, 0, S - 1, S - 1], radius=int(S * 0.22), fill=ORANGE)
    else:
        d.rectangle([0, 0, S, S], fill=ORANGE)
    inner = S * (1 - 2 * pad_frac)
    ox = oy = S * pad_frac
    def P(x, y):
        return (ox + x * inner, oy + y * inner)
    # handle knob
    d.ellipse([*P(0.45, 0.12), *P(0.55, 0.22)], fill=CREAM)
    # dome
    d.pieslice([*P(0.18, 0.2), *P(0.82, 0.84)], 180, 360, fill=CREAM)
    d.rectangle([*P(0.18, 0.51), *P(0.82, 0.70)], fill=CREAM)
    # rim
    d.rounded_rectangle([*P(0.08, 0.68), *P(0.92, 0.78)], radius=int(inner * 0.04), fill=CREAM)
    # clapper
    d.ellipse([*P(0.43, 0.78), *P(0.57, 0.90)], fill=CREAM)
    return img.resize((size, size), Image.LANCZOS)

bell(192, 0.14).save(os.path.join(OUT, 'icon-192.png'))
bell(512, 0.14).save(os.path.join(OUT, 'icon-512.png'))
bell(512, 0.24, rounded=False).save(os.path.join(OUT, 'icon-maskable-512.png'))
bell(180, 0.14, rounded=False).save(os.path.join(OUT, 'apple-touch-icon.png'))
print('icons written')
