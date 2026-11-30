import pytest
from fastapi.testclient import TestClient
from netguard.api.main import app

client = TestClient(app)


def test_api_health():
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"


def test_api_devices():
    res = client.get("/api/devices")
    assert res.status_code == 200
    devices = res.json()
    assert len(devices) >= 3


def test_api_chaos_and_reconcile():
    # Inject chaos scenario
    res = client.post("/api/chaos/inject/vlan_trunk_drop")
    assert res.status_code == 200

    # Get drift report
    res_drift = client.get("/api/devices/dist-sw-01/drift")
    assert res_drift.status_code == 200
    data = res_drift.json()
    assert data["status"] == "DRIFTED"

    # Reconcile device
    res_rec = client.post("/api/reconcile/dist-sw-01")
    assert res_rec.status_code == 200

    # Verify synced again
    res_drift2 = client.get("/api/devices/dist-sw-01/drift")
    assert res_drift2.json()["status"] == "SYNCED"
