import base64
import binascii
import io
import json
import math

from PIL import Image, ImageOps, ImageStat


def _decode_image(image_b64: str) -> Image.Image:
    raw = image_b64.strip()
    if not raw:
        raise ValueError("Nenhuma imagem de selfie foi enviada.")

    if raw.startswith("data:"):
        header, _, encoded = raw.partition(",")
        if not header.startswith("data:image/") or not encoded:
            raise ValueError("Formato de imagem inválido para a selfie.")
        raw = encoded

    try:
        image_bytes = base64.b64decode(raw, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise ValueError("Conteúdo da selfie não está em base64 válido.") from exc

    if len(image_bytes) > 6 * 1024 * 1024:
        raise ValueError("Imagem da selfie excede o limite de 6 MB.")

    try:
        img = Image.open(io.BytesIO(image_bytes))
        img = ImageOps.exif_transpose(img)
        img.load()
    except Exception as exc:
        raise ValueError("Não foi possível decodificar a imagem da selfie.") from exc

    if img.width < 80 or img.height < 80:
        raise ValueError("Resolução da selfie muito baixa (mínimo 80x80 px).")

    return img.convert("RGB")


def _center_square(img: Image.Image) -> Image.Image:
    side = min(img.width, img.height)
    left = (img.width - side) // 2
    top = (img.height - side) // 2
    return img.crop((left, top, left + side, top + side))


def extract_selfie_profile(image_b64: str) -> tuple[str, dict]:
    """Validate selfie image, generate compact thumbnail data URL, and extract descriptor."""
    rgb = _decode_image(image_b64)
    square = _center_square(rgb)
    gray = square.convert("L")

    stat = ImageStat.Stat(gray)
    if stat.stddev[0] < 5.0:
        raise ValueError(
            "Imagem da selfie sem contraste suficiente (tela escura ou uniforme). "
            "Tire uma foto nítida do rosto em local iluminado."
        )

    # Compact 160x160 JPEG thumbnail
    thumb = square.resize((160, 160), Image.Resampling.LANCZOS)
    buf = io.BytesIO()
    thumb.save(buf, format="JPEG", quality=82)
    thumb_b64 = "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode("ascii")

    # 1) 16x16 zero-mean unit-norm grid
    grid_img = gray.resize((16, 16), Image.Resampling.BILINEAR)
    raw_pixels = [float(p) for p in grid_img.getdata()]
    mean_val = sum(raw_pixels) / len(raw_pixels)
    centered = [p - mean_val for p in raw_pixels]
    norm = math.sqrt(sum(v * v for v in centered)) or 1.0
    grid_vec = [round(v / norm, 5) for v in centered]

    # 2) 64-bit difference hash (9x8)
    dhash_img = gray.resize((9, 8), Image.Resampling.BILINEAR)
    dhash_pixels = list(dhash_img.getdata())
    dhash_bits: list[int] = []
    for row in range(8):
        offset = row * 9
        for col in range(8):
            bit = 1 if dhash_pixels[offset + col] > dhash_pixels[offset + col + 1] else 0
            dhash_bits.append(bit)

    # 3) 16-bin normalized luminance histogram
    hist_256 = gray.histogram()
    bins_16 = [sum(hist_256[i * 16 : (i + 1) * 16]) for i in range(16)]
    total_pixels = float(sum(bins_16) or 1)
    hist_norm = [round(b / total_pixels, 5) for b in bins_16]

    descriptor = {
        "grid": grid_vec,
        "dhash": dhash_bits,
        "hist": hist_norm,
    }
    return thumb_b64, descriptor


def serialize_descriptor(descriptor: dict) -> str:
    return json.dumps(descriptor, separators=(",", ":"))


def deserialize_descriptor(raw: str) -> dict:
    return json.loads(raw)


def compare_selfie_descriptors(ref_desc: dict, live_desc: dict) -> float:
    """Compute similarity score in [0.0, 1.0] between reference and live selfie descriptors."""
    ref_grid: list[float] = ref_desc["grid"]
    live_grid: list[float] = live_desc["grid"]
    cosine = sum(a * b for a, b in zip(ref_grid, live_grid, strict=True))
    grid_sim = max(0.0, min(1.0, cosine))

    ref_hash: list[int] = ref_desc["dhash"]
    live_hash: list[int] = live_desc["dhash"]
    matching_bits = sum(1 for a, b in zip(ref_hash, live_hash, strict=True) if a == b)
    dhash_sim = matching_bits / len(ref_hash)

    ref_hist: list[float] = ref_desc["hist"]
    live_hist: list[float] = live_desc["hist"]
    hist_sim = sum(min(a, b) for a, b in zip(ref_hist, live_hist, strict=True))

    score = 0.55 * grid_sim + 0.25 * dhash_sim + 0.20 * hist_sim
    return max(0.0, min(1.0, score))
