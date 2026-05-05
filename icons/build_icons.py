"""Generate the Chrome extension icons (16/32/48/128 px PNG).

Design:
  - Rounded square in LingQ-ish green
  - White rounded "card" in the middle with three text lines (suggests a sentence)
  - Dark circular badge in the bottom-right corner with a white "E"
"""

import os
from PIL import Image, ImageDraw, ImageFont

OUT_DIR = os.path.dirname(os.path.abspath(__file__))
SIZES = [16, 32, 48, 128]

GREEN = (90, 191, 137, 255)        # LingQ-style green
GREEN_DARK = (60, 150, 100, 255)   # accent line color
BADGE_BG = (32, 38, 48, 255)       # near-black badge background
WHITE = (255, 255, 255, 255)


def find_bold_font(px: int) -> ImageFont.ImageFont:
    candidates = [
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
        "/Library/Fonts/Arial Bold.ttf",
        "/System/Library/Fonts/Helvetica.ttc",
    ]
    for p in candidates:
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, px)
            except Exception:
                pass
    return ImageFont.load_default()


def draw_icon(size: int) -> Image.Image:
    # Render at 4x for clean anti-aliasing then downscale.
    s = size * 4
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    # Rounded background.
    radius = int(s * 0.22)
    d.rounded_rectangle((0, 0, s - 1, s - 1), radius=radius, fill=GREEN)

    # White text card.
    card_w = int(s * 0.62)
    card_h = int(s * 0.46)
    cx, cy = s // 2, int(s * 0.46)
    cl = (cx - card_w // 2, cy - card_h // 2)
    cr = (cx + card_w // 2, cy + card_h // 2)
    card_radius = int(s * 0.06)
    d.rounded_rectangle((cl[0], cl[1], cr[0], cr[1]), radius=card_radius, fill=WHITE)

    # Text lines on the card.
    line_h = max(2, int(s * 0.04))
    pad = int(s * 0.06)
    line_y = cl[1] + pad
    line_x_start = cl[0] + pad
    line_x_end = cr[0] - pad
    for i in range(3):
        end = line_x_end - (int((line_x_end - line_x_start) * 0.35) if i == 2 else 0)
        d.rounded_rectangle(
            (line_x_start, line_y, end, line_y + line_h),
            radius=line_h // 2,
            fill=GREEN_DARK,
        )
        line_y += line_h + int(pad * 0.55)

    # Bottom-right "E" badge.
    badge_r = int(s * 0.27)
    bx = s - badge_r - int(s * 0.04)
    by = s - badge_r - int(s * 0.04)
    # White ring around the badge so it pops against the green background.
    ring = max(2, int(s * 0.025))
    d.ellipse(
        (bx - badge_r - ring, by - badge_r - ring, bx + badge_r + ring, by + badge_r + ring),
        fill=WHITE,
    )
    d.ellipse((bx - badge_r, by - badge_r, bx + badge_r, by + badge_r), fill=BADGE_BG)

    # The "E" letter centered in the badge.
    font = find_bold_font(int(badge_r * 1.55))
    bbox = d.textbbox((0, 0), "E", font=font)
    tw = bbox[2] - bbox[0]
    th = bbox[3] - bbox[1]
    d.text(
        (bx - tw / 2 - bbox[0], by - th / 2 - bbox[1]),
        "E",
        fill=WHITE,
        font=font,
    )

    return img.resize((size, size), Image.LANCZOS)


def main() -> None:
    for size in SIZES:
        out = os.path.join(OUT_DIR, f"icon{size}.png")
        draw_icon(size).save(out, "PNG", optimize=True)
        print(f"wrote {out}")


if __name__ == "__main__":
    main()
