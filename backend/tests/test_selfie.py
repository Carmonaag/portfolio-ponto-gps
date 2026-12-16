import base64
import io

from fastapi.testclient import TestClient
from PIL import Image

from app.models import Workplace
from tests.conftest import make_test_selfie_b64


def _make_blank_image_b64() -> str:
    img = Image.new("RGB", (160, 160), (120, 120, 120))
    buf = io.BytesIO()
    img.save(buf, format="JPEG")
    return "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode("ascii")


def test_enroll_first_selfie_then_verify_and_block_mismatch(
    client: TestClient,
    unenrolled_headers: dict[str, str],
    workplace: Workplace,
):
    selfie_person_a = make_test_selfie_b64(seed=1)
    selfie_person_b = make_test_selfie_b64(seed=2)

    # 1. Punch without enrolled selfie fails with 428
    r_before = client.post(
        "/api/records",
        headers=unenrolled_headers,
        json={
            "record_type": "entrada",
            "latitude": workplace.latitude,
            "longitude": workplace.longitude,
            "gps_accuracy_meters": 10.0,
            "selfie_image_base64": selfie_person_a,
        },
    )
    assert r_before.status_code == 428
    assert "primeira selfie" in r_before.json()["detail"]

    # 2. Blank/uniform image rejected on enroll
    r_blank = client.post(
        "/api/auth/selfie/enroll",
        headers=unenrolled_headers,
        json={"image_base64": _make_blank_image_b64()},
    )
    assert r_blank.status_code == 422

    # 3. Enroll first valid selfie
    r_enroll = client.post(
        "/api/auth/selfie/enroll",
        headers=unenrolled_headers,
        json={"image_base64": selfie_person_a},
    )
    assert r_enroll.status_code == 200
    assert r_enroll.json()["user"]["has_selfie_enrolled"] is True

    # 4. Mismatched selfie is blocked with 403
    r_mismatch = client.post(
        "/api/records",
        headers=unenrolled_headers,
        json={
            "record_type": "entrada",
            "latitude": workplace.latitude,
            "longitude": workplace.longitude,
            "gps_accuracy_meters": 10.0,
            "selfie_image_base64": selfie_person_b,
        },
    )
    assert r_mismatch.status_code == 403
    assert "Validação por selfie recusada" in r_mismatch.json()["detail"]

    # 5. Matching selfie + valid GPS succeeds with 201
    r_ok = client.post(
        "/api/records",
        headers=unenrolled_headers,
        json={
            "record_type": "entrada",
            "latitude": workplace.latitude,
            "longitude": workplace.longitude,
            "gps_accuracy_meters": 10.0,
            "selfie_image_base64": selfie_person_a,
        },
    )
    assert r_ok.status_code == 201
    assert r_ok.json()["record"]["selfie_verified"] is True
    assert r_ok.json()["record"]["selfie_similarity"] >= 0.72
