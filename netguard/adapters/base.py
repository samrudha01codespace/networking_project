from abc import ABC, abstractmethod
from typing import Dict, Any, Optional
from netguard.models.network_state import DeviceConfig


class BaseDeviceAdapter(ABC):
    def __init__(self, device_id: str, management_ip: str):
        self.device_id = device_id
        self.management_ip = management_ip

    @abstractmethod
    def fetch_running_config(self) -> DeviceConfig:
        """Fetch and parse actual running configuration from device."""
        pass

    @abstractmethod
    def apply_config(self, desired_config: DeviceConfig) -> bool:
        """Push and enforce desired configuration to device."""
        pass

    @abstractmethod
    def inject_drift(self, drift_payload: Dict[str, Any]) -> bool:
        """Deliberately modify running state (for testing/chaos)."""
        pass
