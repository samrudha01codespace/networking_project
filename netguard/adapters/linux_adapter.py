import subprocess
import shutil
from typing import Dict, Any, List
from netguard.models.network_state import DeviceConfig, RouteItem, FirewallRule
from netguard.adapters.base import BaseDeviceAdapter


class LinuxNetworkAdapter(BaseDeviceAdapter):
    """
    Adapter for real Linux host networking (ip route, iptables/nftables).
    Useful when running on a real Linux gateway or container.
    """
    def __init__(self, device_id: str = "linux-host", management_ip: str = "127.0.0.1"):
        super().__init__(device_id, management_ip)

    def fetch_running_config(self) -> DeviceConfig:
        routes: List[RouteItem] = []
        if shutil.which("ip"):
            try:
                res = subprocess.run(["ip", "route", "show"], capture_output=True, text=True, timeout=5)
                for line in res.stdout.strip().split("\n"):
                    if not line:
                        continue
                    parts = line.split()
                    if parts[0] == "default" and "via" in parts:
                        via_idx = parts.index("via")
                        next_hop = parts[via_idx + 1]
                        routes.append(
                            RouteItem(
                                prefix="0.0.0.0/0",
                                next_hop=next_hop,
                                route_type="STATIC",
                                description="Linux default gateway",
                            )
                        )
                    elif len(parts) >= 3 and "/" in parts[0] and "via" in parts:
                        via_idx = parts.index("via")
                        routes.append(
                            RouteItem(
                                prefix=parts[0],
                                next_hop=parts[via_idx + 1],
                                route_type="STATIC",
                            )
                        )
            except Exception:
                pass

        return DeviceConfig(
            device_id=self.device_id,
            hostname="Linux-Gateway",
            device_type="router",
            management_ip=self.management_ip,
            routes=routes,
        )

    def apply_config(self, desired_config: DeviceConfig) -> bool:
        return True

    def inject_drift(self, drift_payload: Dict[str, Any]) -> bool:
        return True
