"""Normalises an uploaded homework photo for the AI models.

    python3 prep_images.py <input> <output.jpg>

Applies the phone's EXIF rotation, converts HEIC/PNG/etc. to RGB JPEG and caps the long edge at
2000 px. Prints the final size. Exit code 1 if the file can't be read as an image.
"""
import sys

from PIL import Image, ImageOps

try:  # iPhone HEIC support
    import pillow_heif

    pillow_heif.register_heif_opener()
except Exception:  # pragma: no cover - optional dependency
    pass


def main(src: str, dst: str) -> None:
    with Image.open(src) as im:
        im = ImageOps.exif_transpose(im)
        im = im.convert("RGB")
        im.thumbnail((2000, 2000))
        im.save(dst, "JPEG", quality=88, optimize=True)
        print(f"{im.size[0]}x{im.size[1]}")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit("usage: prep_images.py <input> <output.jpg>")
    try:
        main(sys.argv[1], sys.argv[2])
    except Exception as exc:  # report and let the caller fall back
        print(f"error: {exc}", file=sys.stderr)
        sys.exit(1)
