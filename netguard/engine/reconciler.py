import os
import yaml
import uuid
from pathlib import Path
from datetime import datetime, timezone
from typing import Dict, List, Optional, Any
from netguard.models.network_state import DeviceConfig
from netguard.models.drift import DriftReport, AuditEvent, SeverityLevel
from netguard.adapters.mock_device import MockNetworkDeviceAdapter
from netguard.adapters.base import BaseDeviceAdapter
from netguard.engine.differ import SemanticDiffer
from netguard.policy.engine import PolicyEngine


class ReconciliationEngine:
    def __init__(
        self,
        desired_dir: str = "configs/desired",
        state_dir: str = ".runtime_state",
        audit_file: str = ".runtime_state/audit_log.json",
        auto_remediate: bool = False,
    ):
        self.desired_dir = Path(desired_dir)
        self.state_dir = Path(state_dir)
        self.audit_file = Path(audit_file)
        self.auto_remediate = auto_remediate
        self.differ = SemanticDiffer()
        self.adapters: Dict[str, BaseDeviceAdapter] = {}
        self.audit_log: List[AuditEvent] = []
        self._load_audit_log()
        self._init_adapters()

    def _init_adapters(self):
        # Discover all devices in desired_dir
        if not self.desired_dir.exists():
            return
        for file in self.desired_dir.glob("*.yaml"):
            try:
                with open(file, "r") as f:
                    data = yaml.safe_load(f)
                    dev_id = data.get("device_id")
                    ip = data.get("management_ip", "127.0.0.1")
                    if dev_id:
                        self.adapters[dev_id] = MockNetworkDeviceAdapter(
                            device_id=dev_id,
                            management_ip=ip,
                            state_dir=str(self.state_dir),
                        )
            except Exception:
                pass

    def get_adapter(self, device_id: str) -> Optional[BaseDeviceAdapter]:
        if device_id not in self.adapters:
            desired_file = self.desired_dir / f"{device_id}.yaml"
            if desired_file.exists():
                with open(desired_file, "r") as f:
                    data = yaml.safe_load(f)
                    ip = data.get("management_ip", "127.0.0.1")
                    self.adapters[device_id] = MockNetworkDeviceAdapter(
                        device_id=device_id,
                        management_ip=ip,
                        state_dir=str(self.state_dir),
                    )
        return self.adapters.get(device_id)

    def get_desired_config(self, device_id: str) -> Optional[DeviceConfig]:
        desired_file = self.desired_dir / f"{device_id}.yaml"
        if not desired_file.exists():
            return None
        with open(desired_file, "r") as f:
            data = yaml.safe_load(f)
            return DeviceConfig(**data)

    def scan_device(self, device_id: str) -> DriftReport:
        adapter = self.get_adapter(device_id)
        desired = self.get_desired_config(device_id)
        if not adapter or not desired:
            return DriftReport(
                device_id=device_id,
                hostname=device_id,
                device_type="unknown",
                status="ERROR",
                total_drifts=0,
            )

        running = adapter.fetch_running_config()
        report = self.differ.compare(desired, running)

        if report.status == "DRIFTED":
            highest_sev: SeverityLevel = "MEDIUM"
            if report.critical_count > 0:
                highest_sev = "CRITICAL"
            elif report.high_count > 0:
                highest_sev = "HIGH"

            self.record_audit_event(
                event_type="DRIFT_DETECTED",
                device_id=device_id,
                severity=highest_sev,
                summary=f"Detected {report.total_drifts} configuration drift item(s) on {desired.hostname}",
                details={"drifts": [d.summary for d in report.drifts]},
                actor="NetGuard-Scanner",
            )

            # Check if auto_remediate is turned on
            if self.auto_remediate:
                self.reconcile_device(device_id, actor="Auto-Remediate-Bot")
                # Re-scan to update status
                return self.scan_device(device_id)

        return report

    def scan_all(self) -> List[DriftReport]:
        reports = []
        for dev_id in self.adapters.keys():
            reports.append(self.scan_device(dev_id))
        return reports

    def reconcile_device(self, device_id: str, actor: str = "Operator") -> Dict[str, Any]:
        adapter = self.get_adapter(device_id)
        desired = self.get_desired_config(device_id)
        if not adapter or not desired:
            return {"success": False, "message": f"Device {device_id} not found."}

        # Apply desired state to device
        success = adapter.apply_config(desired)
        if success:
            self.record_audit_event(
                event_type="RECONCILED",
                device_id=device_id,
                severity="INFO",
                summary=f"Successfully reconciled {desired.hostname} with Git Source of Truth",
                details={"status": "Restored to baseline", "desired_config": desired.hostname},
                actor=actor,
            )
            return {"success": True, "message": f"Device {device_id} reconciled successfully."}
        return {"success": False, "message": "Failed to push configuration to device."}

    def record_audit_event(
        self,
        event_type: str,
        device_id: str,
        severity: SeverityLevel,
        summary: str,
        details: Dict[str, Any],
        actor: str = "NetGuard-Engine",
    ):
        event = AuditEvent(
            id=f"EVT-{uuid.uuid4().hex[:8].upper()}",
            timestamp=datetime.now(timezone.utc),
            event_type=event_type, # type: ignore
            device_id=device_id,
            severity=severity,
            summary=summary,
            details=details,
            actor=actor,
        )
        self.audit_log.insert(0, event)
        self._save_audit_log()

    def get_audit_events(self, limit: int = 50) -> List[AuditEvent]:
        return self.audit_log[:limit]

    def _save_audit_log(self):
        import json
        self.state_dir.mkdir(parents=True, exist_ok=True)
        try:
            with open(self.audit_file, "w") as f:
                json.dump([e.model_dump(mode="json") for e in self.audit_log], f, indent=2)
        except Exception:
            pass

    def _load_audit_log(self):
        import json
        if self.audit_file.exists():
            try:
                with open(self.audit_file, "r") as f:
                    data = json.load(f)
                    self.audit_log = [AuditEvent(**d) for d in data]
            except Exception:
                self.audit_log = []
