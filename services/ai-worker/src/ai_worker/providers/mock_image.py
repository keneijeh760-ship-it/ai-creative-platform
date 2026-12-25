"""Mock image generator. Draws a labelled abstract placeholder with Pillow; it is not AI output.

Output is deterministic for (prompt, seed, size), so retries produce the same bytes. Every image carries a
visible "MOCK OUTPUT" watermark and the activity reports `isMock: true`.
"""

import asyncio
import hashlib
import io
import random
import textwrap

from PIL import Image, ImageDraw, ImageFont

from ai_worker.contracts import GenerateImageInput, ProviderUsage
from ai_worker.providers.base import ImageResult


def _font(size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    for name in ("segoeui.ttf", "arial.ttf", "DejaVuSans.ttf", "Helvetica.ttc"):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    return ImageFont.load_default(size)


def render_mock_image(prompt: str, seed: int, width: int, height: int, variation_index: int) -> bytes:
    digest = hashlib.sha256(f"{prompt}\x00{seed}".encode()).digest()
    rng = random.Random(int.from_bytes(digest[:8], "big"))  # noqa: S311 - deterministic placeholder art, not security

    base = tuple(rng.randint(20, 90) for _ in range(3))
    accent = tuple(rng.randint(120, 255) for _ in range(3))
    image = Image.new("RGB", (width, height), base)
    draw = ImageDraw.Draw(image, "RGBA")

    for y in range(height):
        t = y / max(1, height - 1)
        colour = tuple(int(base[i] * (1 - t) + accent[i] * t * 0.6) for i in range(3))
        draw.line([(0, y), (width, y)], fill=colour)
    for _ in range(14):
        r = rng.randint(min(width, height) // 12, min(width, height) // 3)
        x, y = rng.randint(-r, width), rng.randint(-r, height)
        fill = (*(rng.randint(60, 255) for _ in range(3)), rng.randint(50, 140))
        if rng.random() < 0.5:
            draw.ellipse([x, y, x + r * 2, y + r * 2], fill=fill)
        else:
            draw.rectangle([x, y, x + r * 2, y + int(r * 1.3)], fill=fill)

    band_h = max(80, height // 6)
    draw.rectangle([0, height - band_h, width, height], fill=(0, 0, 0, 170))
    title_font = _font(max(18, width // 28))
    body_font = _font(max(12, width // 56))
    draw.text(
        (24, height - band_h + 14),
        f"MOCK OUTPUT · not AI generated · v{variation_index + 1}",
        font=title_font,
        fill="white",
    )
    snippet = textwrap.shorten(prompt, width=max(40, width // 12), placeholder="…")
    draw.text((24, height - band_h + 20 + title_font.size), snippet, font=body_font, fill=(220, 220, 220))

    buffer = io.BytesIO()
    image.save(buffer, format="PNG", optimize=True)
    return buffer.getvalue()


class MockImageGenerator:
    is_mock = True

    async def generate(self, request: GenerateImageInput) -> ImageResult:
        data = await asyncio.to_thread(
            render_mock_image, request.prompt, request.seed, request.width, request.height, request.variation_index
        )
        return ImageResult(
            data=data, mime_type="image/png", width=request.width, height=request.height, usage=ProviderUsage()
        )
