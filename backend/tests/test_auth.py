from fastapi.testclient import TestClient

from app.models import User


def test_login_success_and_me(client: TestClient, employee_user: User):
    resp = client.post(
        "/api/auth/login",
        json={"email": "ana.silva@pontocerto.demo", "password": "Ponto@123"},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["token_type"] == "bearer"
    assert data["user"]["email"] == employee_user.email
    assert len(data["user"]["workplaces"]) == 1

    me_resp = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {data['access_token']}"},
    )
    assert me_resp.status_code == 200
    assert me_resp.json()["name"] == "Ana Silva"


def test_login_wrong_password(client: TestClient, employee_user: User):
    resp = client.post(
        "/api/auth/login",
        json={"email": employee_user.email, "password": "wrong-password"},
    )
    assert resp.status_code == 401


def test_protected_routes_require_token(client: TestClient):
    assert client.get("/api/auth/me").status_code == 401
    assert client.get("/api/records/today").status_code == 401
    assert (
        client.get("/api/auth/me", headers={"Authorization": "Bearer invalid-token"}).status_code
        == 401
    )


def test_admin_route_forbidden_for_employee(
    client: TestClient, employee_headers: dict[str, str]
):
    resp = client.get("/api/admin/users", headers=employee_headers)
    assert resp.status_code == 403

