from datetime import datetime, timezone
from typing import List, Optional, Literal, Dict, Any
from pydantic import BaseModel, Field


SeverityLevel = Literal["CRITICAL", "HIGH", "MEDIUM", "LOW", "INFO"]
ComponentType = Literal["FIREWALL", "VLAN", "ROUTE", "INTERFACE"]
ChangeType = Literal["ADDED", "REMOVED", "MODIFIED"]


class DriftItem(BaseModel):
    id: str
    component: ComponentType
    change_type: ChangeType
    severity: SeverityLevel
    summary: str
    detail: str
    security_impact: Optional[str] = None
    expected_state: Optional[Dict[str, Any]] = None
    actual_state: Optional[Dict[str, Any]] = None
    remediation_command: Optional[str] = None


class DriftReport(BaseModel):
    device_id: str
    hostname: str
    device_type: str
    scanned_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    status: Literal["SYNCED", "DRIFTED", "ERROR"]
    total_drifts: int = 0
    critical_count: int = 0
    high_count: int = 0
    medium_count: int = 0
    low_count: int = 0
    drifts: List[DriftItem] = Field(default_factory=list)
    raw_desired_yaml: Optional[str] = None
    raw_running_yaml: Optional[str] = None


class AuditEvent(BaseModel):
    id: str
    timestamp: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    event_type: Literal["DRIFT_DETECTED", "RECONCILED", "CHAOS_INJECTED", "POLICY_VIOLATION"]
    device_id: str
    severity: SeverityLevel
    summary: str
    details: Dict[str, Any] = Field(default_factory=dict)
    actor: str = "NetGuard-Engine"
