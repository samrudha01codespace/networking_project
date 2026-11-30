import os
import copy
import yaml
from pathlib import Path
from typing import Dict, Any, Optional
from netguard.models.network_state import DeviceConfig, FirewallRule, VLANItem, InterfaceConfig, RouteItem
from netguard.adapters.base import BaseDeviceAdapter


class MockNetworkDeviceAdapter(BaseDeviceAdapter):
    """
    Simulates enterprise routers, switches, and firewalls.
    Stores state in .runtime_state/<device_id>.yaml so changes
    persist across runs and can be inspected in real time.
    """
    def __init__(self, device_id: str, management_ip: str, state_dir: str = ".runtime_state"):
        super().__init__(device_id, management_ip)
        self.state_dir = Path(state_dir)
        self.state_file = self.state_dir / f"{device_id}.yaml"
        self._initialize_device_state()

    def _initialize_device_state(self):
        self.state_dir.mkdir(parents=True, exist_ok=True)
        if not self.state_file.exists():
            # Seed from desired config initially
            seed_file = Path("configs/desired") / f"{self.device_id}.yaml"
            if seed_file.exists():
                with open(seed_file, "r") as src, open(self.state_file, "w") as dst:
                    dst.write(src.read())
            else:
                empty = DeviceConfig(
                    device_id=self.device_id,
                    hostname=self.device_id.upper(),
                    device_type="firewall",
                    management_ip=self.management_ip,
                )
                self.save_running_config(empty)

    def fetch_running_config(self) -> DeviceConfig:
        if not self.state_file.exists():
            self._initialize_device_state()
        with open(self.state_file, "r") as f:
            data = yaml.safe_load(f)
            return DeviceConfig(**data)

    def save_running_config(self, config: DeviceConfig):
        self.state_dir.mkdir(parents=True, exist_ok=True)
        with open(self.state_file, "w") as f:
            yaml.dump(config.model_dump(), f, sort_keys=False)

    def apply_config(self, desired_config: DeviceConfig) -> bool:
        """Reconciliation: overwrites running state with desired config."""
        self.save_running_config(desired_config)
        return True

    def inject_drift(self, drift_payload: Dict[str, Any]) -> bool:
        """
        Injects manual human error/out-of-band change into the device.
        """
        current = self.fetch_running_config()
        action = drift_payload.get("action")
        target = drift_payload.get("target")

        if target == "firewall":
            if action == "add_rule":
                rule_data = drift_payload.get("rule")
                rule = FirewallRule(**rule_data)
                # Insert at top or append
                current.firewall_rules.insert(0, rule)
            elif action == "remove_rule":
                rule_id = drift_payload.get("rule_id")
                current.firewall_rules = [r for r in current.firewall_rules if r.id != rule_id]

        elif target == "vlan":
            if action == "drop_trunk_vlan":
                iface_name = drift_payload.get("interface")
                vlan_id = drift_payload.get("vlan_id")
                for iface in current.interfaces:
                    if iface.name == iface_name and iface.allowed_vlans:
                        if vlan_id in iface.allowed_vlans:
                            iface.allowed_vlans.remove(vlan_id)
            elif action == "assign_prohibited_vlan":
                iface_name = drift_payload.get("interface")
                vlan_id = drift_payload.get("vlan_id", 1)
                for iface in current.interfaces:
                    if iface.name == iface_name:
                        iface.access_vlan = vlan_id

        elif target == "route":
            if action == "blackhole_default":
                for r in current.routes:
                    if r.prefix in ["0.0.0.0/0", "default"]:
                        r.next_hop = "0.0.0.0"
            elif action == "divert_prefix":
                prefix = drift_payload.get("prefix", "10.100.0.0/16")
                new_hop = drift_payload.get("next_hop", "192.168.99.1")
                for r in current.routes:
                    if r.prefix == prefix:
                        r.next_hop = new_hop

        self.save_running_config(current)
        return True
