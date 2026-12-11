#!/usr/bin/env python3
"""Эффект «фото как светящийся экран» — одинаково для любого количества фото.

Использование:
    python3 scripts/glow_screen.py вход.jpg [вход2.jpg ...] -o папка_вывода
    python3 scripts/glow_screen.py папка_с_фото/ -o out/

Нужен только Pillow (pip install pillow). Все настройки — флаги ниже (python3 scripts/glow_screen.py -h);
по умолчанию стоит утверждённый вариант, им обработаны все плитки прототипа.

Как сделать картинку для плиток (/tilesv1/–/tilesv4/):
    1. Исходник положить в src/tiles/raw/ (в репозиторий не попадает, см. .gitignore).
    2. python3 scripts/glow_screen.py src/tiles/raw/имя.jpg -o /tmp/glow
       На выходе PNG с чёрным полем 15% под свечение (имя_glow.png).
    3. Уменьшить до 900 px по длинной стороне и сохранить JPEG качества 85
       в src/assets/tiles/имя.jpg; размер (ширина, высота) дописать в src/tiles/sizes.json.
    4. Откуда взят исходник — строкой в «Плитки — источники картинок.md».
"""
import argparse
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageEnhance, ImageFilter

EXTS = {".jpg", ".jpeg", ".png", ".webp", ".tif", ".tiff"}


def pixelate(img, px):
    """Мягкий пикселейт: блоки px×px, края блоков чёткие."""
    if px <= 1:
        return img
    w, h = img.size
    small = img.resize((max(1, w // px), max(1, h // px)), Image.BOX)
    return small.resize((w, h), Image.NEAREST)


def lcd_grid(img, px, strength):
    """Тонкие тёмные зазоры между «пикселями» экрана."""
    if px < 3 or strength <= 0:
        return img
    w, h = img.size
    mask = Image.new("L", (w, h), 255)
    d = ImageDraw.Draw(mask)
    v = int(255 * (1 - strength))
    for x in range(0, w, px):
        d.line([(x, 0), (x, h)], fill=v)
    for y in range(0, h, px):
        d.line([(0, y), (w, y)], fill=v)
    return ImageChops.multiply(img, Image.merge("RGB", [mask] * 3))


def chroma_shift(img, shift):
    """Лёгкая хроматическая аберрация: красный влево, синий вправо."""
    if shift <= 0:
        return img
    r, g, b = img.split()
    r = ImageChops.offset(r, -shift, 0)
    b = ImageChops.offset(b, shift, 0)
    return Image.merge("RGB", (r, g, b))


def rounded_mask(size, radius, feather):
    w, h = size
    m = Image.new("L", size, 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, w - 1, h - 1], radius=radius, fill=255)
    if feather > 0:
        m = m.filter(ImageFilter.GaussianBlur(feather))
    return m


def process(src, a):
    img = Image.open(src).convert("RGB")
    w, h = img.size
    base = min(w, h)

    # 1. Экран: яркость, контраст, насыщенность — «излучающая» картинка
    img = ImageEnhance.Brightness(img).enhance(a.brightness)
    img = ImageEnhance.Contrast(img).enhance(a.contrast)
    img = ImageEnhance.Color(img).enhance(a.saturation)

    # 2. Пиксельная структура экрана
    px = max(1, round(base * a.pixel / 1000))
    img = pixelate(img, px)
    img = lcd_grid(img, px, a.grid)
    img = chroma_shift(img, a.chroma)

    # 3. Чёрный холст с полями под свечение
    pad = round(base * a.pad)
    W, H = w + 2 * pad, h + 2 * pad
    canvas = Image.new("RGB", (W, H), (0, 0, 0))
    mask = rounded_mask((w, h), round(base * a.radius), a.feather)
    canvas.paste(img, (pad, pad), mask)

    # 4a. Ореол вокруг экрана: размытия разного радиуса, внутри кадра ослаблены,
    #     чтобы не съедать детали фото
    full_mask = Image.new("L", (W, H), 0)
    full_mask.paste(mask, (pad, pad))
    inner = full_mask.point(lambda v: int(v * (1 - a.inner_glow)))
    black = Image.new("RGB", (W, H), (0, 0, 0))
    halo = black.copy()
    for radius_k, amount in ((0.006, 0.6), (0.025, 0.5), (0.08, 0.45)):
        layer = canvas.filter(ImageFilter.GaussianBlur(base * radius_k))
        layer = ImageEnhance.Brightness(layer).enhance(amount * a.glow)
        halo = ImageChops.add(halo, layer)
    halo = Image.composite(black, halo, inner)
    out = ImageChops.screen(canvas, halo)

    # 4b. Bloom только от ярких мест внутри кадра (блики «светятся»)
    thr = a.threshold
    hi = canvas.point(lambda v: 0 if v < thr else int((v - thr) * 255 / (255 - thr)))
    # два слоя: плотное ядро + широкий мягкий шлейф
    core = hi.filter(ImageFilter.GaussianBlur(base * a.bloom_blur * 0.4))
    wide = hi.filter(ImageFilter.GaussianBlur(base * a.bloom_blur))
    core = ImageEnhance.Brightness(core).enhance(a.bloom * 0.6)
    wide = ImageEnhance.Brightness(wide).enhance(a.bloom)
    out = ImageChops.screen(ImageChops.screen(out, core), wide)

    # 5. Лёгкое смягчение всего кадра — свет «расползается» по контурам
    if a.soften > 0:
        out = out.filter(ImageFilter.GaussianBlur(a.soften))
    return out


def main():
    p = argparse.ArgumentParser()
    p.add_argument("inputs", nargs="+")
    p.add_argument("-o", "--out", default="glow_out")
    p.add_argument("--pixel", type=float, default=4, help="размер пикселя, ‰ от короткой стороны (0 — выкл)")
    p.add_argument("--grid", type=float, default=0.35, help="сила сетки между пикселями 0..1")
    p.add_argument("--chroma", type=int, default=1, help="сдвиг R/B в пикселях")
    p.add_argument("--glow", type=float, default=1.0, help="сила свечения")
    p.add_argument("--inner-glow", type=float, default=0.15, help="сколько ореола попадает внутрь кадра 0..1")
    p.add_argument("--bloom", type=float, default=1.3, help="свечение бликов внутри кадра")
    p.add_argument("--bloom-blur", type=float, default=0.025, help="радиус размытия бликов, доля короткой стороны")
    p.add_argument("--threshold", type=int, default=160, help="с какой яркости 0..255 блик начинает светиться")
    p.add_argument("--brightness", type=float, default=1.08)
    p.add_argument("--contrast", type=float, default=1.12)
    p.add_argument("--saturation", type=float, default=1.15)
    p.add_argument("--radius", type=float, default=0.04, help="скругление углов, доля короткой стороны")
    p.add_argument("--feather", type=float, default=1.5, help="растушёвка края, px")
    p.add_argument("--pad", type=float, default=0.15, help="поле вокруг под свечение, доля")
    p.add_argument("--soften", type=float, default=0.6, help="общее смягчение, px")
    a = p.parse_args()

    files = []
    for s in a.inputs:
        path = Path(s)
        files += sorted(f for f in path.iterdir() if f.suffix.lower() in EXTS) if path.is_dir() else [path]

    out_dir = Path(a.out)
    out_dir.mkdir(parents=True, exist_ok=True)
    for f in files:
        dst = out_dir / (f.stem + "_glow.png")
        process(f, a).save(dst)
        print("→", dst)


if __name__ == "__main__":
    main()
