from fastapi.testclient import TestClient

from app.models import User, Workplace


def test_admin_create_workplace_user_and_link(
    client: TestClient,
    admin_headers: dict[str, str],
    employee_user: User,
    workplace: Workplace,
):
    # Create second workplace
    wp_resp = client.post(
        "/api/admin/workplaces",
        headers=admin_headers,
        json={
            "name": "Filial Campinas",
            "latitude": -22.9056,
            "longitude": -47.0608,
            "radius_meters": 150.0,
        },
    )
    assert wp_resp.status_code == 201
    new_wp = wp_resp.json()

    # Create new employee linked to new_wp
    user_resp = client.post(
        "/api/admin/users",
        headers=admin_headers,
        json={
            "name": "Carlos Pereira",
            "email": "carlos@pontocerto.demo",
            "password": "Password@123",
            "role": "employee",
            "workplace_ids": [new_wp["id"]],
        },
    )
    assert user_resp.status_code == 201
    carlos = user_resp.json()
    assert len(carlos["workplaces"]) == 1
    assert carlos["workplaces"][0]["name"] == "Filial Campinas"

    # Link existing employee_user to new_wp
    link_resp = client.post(
        f"/api/admin/users/{employee_user.id}/workplaces/{new_wp['id']}",
        headers=admin_headers,
    )
    assert link_resp.status_code == 200
    assert len(link_resp.json()["workplaces"]) == 2

    # Unlink
    unlink_resp = client.delete(
        f"/api/admin/users/{employee_user.id}/workplaces/{new_wp['id']}",
        headers=admin_headers,
    )
    assert unlink_resp.status_code == 200
    assert len(unlink_resp.json()["workplaces"]) == 1

    # Employee sees only linked workplaces via /api/workplaces
    login_carlos = client.post(
        "/api/auth/login",
        json={"email": "carlos@pontocerto.demo", "password": "Password@123"},
    )
    carlos_headers = {"Authorization": f"Bearer {login_carlos.json()['access_token']}"}
    wp_list = client.get("/api/workplaces", headers=carlos_headers)
    assert wp_list.status_code == 200
    assert [w["name"] for w in wp_list.json()] == ["Filial Campinas"]

    # Admin deactivates Carlos -> login & protected endpoint blocked (403)
    deact_resp = client.patch(
        f"/api/admin/users/{carlos['id']}/status",
        headers=admin_headers,
        json={"is_active": False},
    )
    assert deact_resp.status_code == 200
    assert deact_resp.json()["is_active"] is False

    blocked_login = client.post(
        "/api/auth/login",
        json={"email": "carlos@pontocerto.demo", "password": "Password@123"},
    )
    assert blocked_login.status_code == 403
    assert client.get("/api/auth/me", headers=carlos_headers).status_code == 403

    # Admin reactivates Carlos -> login works again
    react_resp = client.patch(
        f"/api/admin/users/{carlos['id']}/status",
        headers=admin_headers,
        json={"is_active": True},
    )
    assert react_resp.status_code == 200
    assert react_resp.json()["is_active"] is True
    ok_login = client.post(
        "/api/auth/login",
        json={"email": "carlos@pontocerto.demo", "password": "Password@123"},
    )
    assert ok_login.status_code == 200

    # Admin deletes Carlos -> 204
    del_resp = client.delete(f"/api/admin/users/{carlos['id']}", headers=admin_headers)
    assert del_resp.status_code == 204

