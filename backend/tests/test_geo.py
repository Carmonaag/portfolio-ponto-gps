from app.geo import format_distance_ptbr, haversine_distance_meters


def test_haversine_zero_distance():
    assert haversine_distance_meters(-23.5613, -46.6565, -23.5613, -46.6565) == 0.0


def test_haversine_known_distance():
    # ~0.001 degree latitude is roughly 111.19 meters
    dist = haversine_distance_meters(-23.5613, -46.6565, -23.5623, -46.6565)
    assert 110.0 <= dist <= 112.5


def test_haversine_paulista_to_se():
    # Av. Paulista (-23.5613, -46.6565) to Praça da Sé (-23.5505, -46.6333) ~ 2.65 km
    dist = haversine_distance_meters(-23.5613, -46.6565, -23.5505, -46.6333)
    assert 2400.0 <= dist <= 2900.0


def test_format_distance_ptbr():
    assert format_distance_ptbr(0.0) == "0 m"
    assert format_distance_ptbr(42.6) == "43 m"
    assert format_distance_ptbr(999.4) == "999 m"
    assert format_distance_ptbr(1000.0) == "1,0 km"
    assert format_distance_ptbr(1250.0) == "1,25 km"
    assert format_distance_ptbr(2500.0) == "2,5 km"

