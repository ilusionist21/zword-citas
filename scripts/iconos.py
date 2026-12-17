"""Dibuja los iconos del complemento por código (diseño original, sin recursos de terceros).

Una tarjeta azul redondeada con unas comillas y una marca de verificación: "citas comprobadas".
Uso: python scripts/iconos.py  →  src/assets/icon-{16,32,64,80,128}.png
"""

from pathlib import Path

from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / "src" / "assets"
BLUE = (47, 91, 234, 255)
WHITE = (255, 255, 255, 255)
GREEN = (52, 199, 110, 255)


def icon(size: int) -> Image.Image:
    s = 8  # dibujar grande y reducir: bordes suaves
    big = size * s
    img = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    pad = big * 0.06
    d.rounded_rectangle([pad, pad, big - pad, big - pad], radius=big * 0.22, fill=BLUE)
    # Comillas: dos gotas (círculo + cola).
    for cx in (0.33, 0.55):
        r = big * 0.095
        x, y = big * cx, big * 0.32
        d.ellipse([x - r, y - r, x + r, y + r], fill=WHITE)
        # Cola curvada hacia abajo a la izquierda, como una coma: ”
        d.polygon([(x + r, y - r * 0.05), (x + r * 0.75, y + r * 1.25), (x - r * 0.15, y + r * 2.25), (x - r * 0.75, y + r * 2.1), (x + r * 0.05, y + r * 1.15), (x - r * 0.35, y + r * 0.9)], fill=WHITE)
    # Marca de verificación en un círculo verde.
    r = big * 0.2
    cx, cy = big * 0.68, big * 0.68
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=GREEN, outline=BLUE, width=int(big * 0.035))
    w = int(big * 0.05)
    d.line([(cx - r * 0.45, cy + r * 0.02), (cx - r * 0.1, cy + r * 0.38), (cx + r * 0.5, cy - r * 0.35)], fill=WHITE, width=w, joint="curve")
    return img.resize((size, size), Image.LANCZOS)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for size in (16, 32, 64, 80, 128):
        icon(size).save(OUT / f"icon-{size}.png")
        print(OUT / f"icon-{size}.png")


if __name__ == "__main__":
    main()
