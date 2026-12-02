"""Simple generated icons for the tracker items (no game art): a tile with the item's initials."""
import json
import os
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
icons = json.load(open(os.path.join(HERE, 'icons.json')))
out = os.path.join(HERE, 'pack', 'images', 'items')
os.makedirs(out, exist_ok=True)
try:
    font = ImageFont.truetype('DejaVuSans-Bold.ttf', 22)
    small = ImageFont.truetype('DejaVuSans-Bold.ttf', 15)
except OSError:
    font = small = ImageFont.load_default()
PALETTE = [(120, 86, 160), (60, 120, 170), (60, 150, 110), (170, 120, 50), (160, 70, 70), (90, 110, 130)]
for code, name in icons.items():
    words = [w for w in name.replace("'", '').replace('(', ' ').split() if w[0].isalnum()]
    label = (words[0][0] + (words[1][0] if len(words) > 1 else words[0][1:2])).upper() if not name.startswith('E') or len(name) > 2 else name
    if words and words[-1].isdigit():
        label = words[0][0].upper() + words[-1]
    img = Image.new('RGBA', (64, 64), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    col = PALETTE[sum(map(ord, code)) % len(PALETTE)]
    d.rounded_rectangle([2, 2, 61, 61], radius=12, fill=col + (255,), outline=(230, 230, 230, 255), width=2)
    f = font if len(label) <= 2 else small
    w, h = d.textbbox((0, 0), label, font=f)[2:]
    d.text(((64 - w) / 2, (64 - h) / 2 - 2), label, font=f, fill=(255, 255, 255, 255))
    img.save(os.path.join(out, f'{code}.png'))
ui = os.path.join(HERE, 'pack', 'images', 'ui')
os.makedirs(ui, exist_ok=True)
for name, fill in (('chest', (210, 170, 60)), ('chest_open', (90, 90, 90))):
    img = Image.new('RGBA', (32, 32), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rectangle([4, 10, 27, 26], fill=fill + (255,), outline=(20, 20, 20, 255), width=2)
    d.line([4, 15, 27, 15], fill=(20, 20, 20, 255), width=2)
    img.save(os.path.join(ui, f'{name}.png'))
print(len(icons), 'icons')
