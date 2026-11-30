import asyncio
import os
from typing import List, Dict, Any, Optional
from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from netguard.engine.reconciler import ReconciliationEngine
from netguard.engine.chaos import ChaosEngine
from netguard.models.drift import DriftReport, AuditEvent

app = FastAPI(
    title="NetGuard — Network Drift & Human Error Remediation Platform",
    version="1.0.0",
    description="Automated GitOps drift detection, policy validation, and closed-loop auto-remediation.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Shared orchestrator instances
reconciler = ReconciliationEngine(auto_remediate=False)
chaos = ChaosEngine(reconciler)


class ConnectionManager:
    def __init__(self):
        self.active_connections: List[WebSocket] = []

    async def connect(self, websocket: WebSocket):
        await websocket.accept()
        self.active_connections.append(websocket)

    def disconnect(self, websocket: WebSocket):
        if websocket in self.active_connections:
            self.active_connections.remove(websocket)

    async def broadcast(self, message: Dict[str, Any]):
        for connection in list(self.active_connections):
            try:
                await connection.send_json(message)
            except Exception:
                self.disconnect(connection)


ws_manager = ConnectionManager()


class AutoRemediatePayload(BaseModel):
    enabled: bool


@app.get("/api/health")
def get_health():
    return {"status": "ok", "service": "NetGuard Engine", "auto_remediate": reconciler.auto_remediate}


@app.get("/api/devices")
def list_devices():
    reports = reconciler.scan_all()
    devices = []
    for r in reports:
        devices.append({
            "device_id": r.device_id,
            "hostname": r.hostname,
            "device_type": r.device_type,
            "status": r.status,
            "total_drifts": r.total_drifts,
            "critical_count": r.critical_count,
            "high_count": r.high_count,
            "medium_count": r.medium_count,
            "low_count": r.low_count,
            "scanned_at": r.scanned_at.isoformat(),
        })
    return devices


@app.get("/api/devices/{device_id}/drift", response_model=DriftReport)
def get_device_drift(device_id: str):
    report = reconciler.scan_device(device_id)
    if report.status == "ERROR":
        raise HTTPException(status_code=404, detail="Device not found")
    return report


@app.post("/api/scan")
async def trigger_scan():
    reports = reconciler.scan_all()
    await ws_manager.broadcast({
        "type": "SCAN_COMPLETED",
        "timestamp": asyncio.get_event_loop().time(),
    })
    return {"scanned_devices": len(reports), "reports": reports}


@app.post("/api/reconcile/{device_id}")
async def reconcile_device(device_id: str):
    result = reconciler.reconcile_device(device_id, actor="Dashboard-User")
    if not result.get("success"):
        raise HTTPException(status_code=400, detail=result.get("message"))
    report = reconciler.scan_device(device_id)
    await ws_manager.broadcast({
        "type": "DEVICE_RECONCILED",
        "device_id": device_id,
    })
    return {"result": result, "new_report": report}


@app.post("/api/reconcile-all")
async def reconcile_all():
    results = {}
    for dev_id in reconciler.adapters.keys():
        results[dev_id] = reconciler.reconcile_device(dev_id, actor="Dashboard-Reconcile-All")
    await ws_manager.broadcast({"type": "ALL_RECONCILED"})
    return {"reconciled": results}


@app.get("/api/settings")
def get_settings():
    return {
        "auto_remediate": reconciler.auto_remediate,
        "mode": "AUTOMATIC SELF-HEALING" if reconciler.auto_remediate else "SAFE GATE (1-CLICK APPROVAL)",
    }


@app.post("/api/settings/auto-remediate")
async def toggle_auto_remediate(payload: AutoRemediatePayload):
    reconciler.auto_remediate = payload.enabled
    await ws_manager.broadcast({
        "type": "SETTINGS_CHANGED",
        "auto_remediate": reconciler.auto_remediate,
    })
    return {"auto_remediate": reconciler.auto_remediate}


@app.get("/api/chaos/scenarios")
def list_chaos_scenarios():
    return chaos.list_scenarios()


@app.post("/api/chaos/inject/{scenario_key}")
async def inject_chaos(scenario_key: str):
    result = chaos.trigger_scenario(scenario_key)
    if not result.get("success"):
        raise HTTPException(status_code=400, detail=result.get("message"))

    # If auto-remediate is ON, it will heal on the next scan!
    device_id = result.get("device_id")
    report = reconciler.scan_device(device_id)

    await ws_manager.broadcast({
        "type": "CHAOS_TRIGGERED",
        "scenario": scenario_key,
        "device_id": device_id,
        "report_status": report.status,
    })
    return {"injection": result, "current_report": report}


@app.get("/api/audit")
def get_audit(limit: int = 50):
    return reconciler.get_audit_events(limit=limit)


@app.websocket("/ws/events")
async def websocket_events(websocket: WebSocket):
    await ws_manager.connect(websocket)
    try:
        while True:
            # Keep connection alive
            await websocket.receive_text()
    except WebSocketDisconnect:
        ws_manager.disconnect(websocket)


# Mount static frontend if dist exists
dist_dir = os.path.join(os.path.dirname(__file__), "..", "..", "frontend", "dist")
if os.path.exists(dist_dir):
    app.mount("/", StaticFiles(directory=dist_dir, html=True), name="static")
