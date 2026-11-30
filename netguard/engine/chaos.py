from typing import Dict, Any, List
from netguard.engine.reconciler import ReconciliationEngine


class ChaosScenario:
    def __init__(self, key: str, title: str, device_id: str, description: str, payload: Dict[str, Any]):
        self.key = key
        self.title = title
        self.device_id = device_id
        self.description = description
        self.payload = payload


SCENARIOS: List[ChaosScenario] = [
    ChaosScenario(
        key="rogue_fw_ssh",
        title="Firewall: Unauthorized Public SSH (0.0.0.0/0:22)",
        device_id="edge-fw-01",
        description="A tired engineer opened SSH to 0.0.0.0/0 directly on the firewall CLI for troubleshooting and forgot to remove it.",
        payload={
            "target": "firewall",
            "action": "add_rule",
            "rule": {
                "id": "ROGUE-SSH-99",
                "name": "Temp-Debug-SSH-Open",
                "source": "0.0.0.0/0",
                "destination": "10.0.10.50/32",
                "protocol": "TCP",
                "port_range": "22",
                "action": "ALLOW",
                "direction": "INBOUND",
                "description": "Rogue temporary rule left open by engineer",
            },
        },
    ),
    ChaosScenario(
        key="vlan_trunk_drop",
        title="Switch: Trunk Drop (VLAN 20 Outage)",
        device_id="dist-sw-01",
        description="An engineer manually re-tagged an uplink trunk port, accidentally omitting Production VLAN 20 and causing an outage.",
        payload={
            "target": "vlan",
            "action": "drop_trunk_vlan",
            "interface": "GigabitEthernet1/0/1",
            "vlan_id": 20,
        },
    ),
    ChaosScenario(
        key="vlan_prohibited_access",
        title="Switch: Default VLAN 1 Assigned to Access Port",
        device_id="dist-sw-01",
        description="An engineer provisioned an access port with default VLAN 1, violating corporate segmentation and security policy.",
        payload={
            "target": "vlan",
            "action": "assign_prohibited_vlan",
            "interface": "GigabitEthernet1/0/2",
            "vlan_id": 1,
        },
    ),
    ChaosScenario(
        key="route_blackhole",
        title="Router: Default Gateway Blackholed (0.0.0.0)",
        device_id="core-rtr-01",
        description="A manual typo changed the default gateway static route to 0.0.0.0, blackholing all internet-bound traffic.",
        payload={
            "target": "route",
            "action": "blackhole_default",
        },
    ),
    ChaosScenario(
        key="route_divert",
        title="Router: DC Interconnect Prefix Diverted",
        device_id="core-rtr-01",
        description="Traffic for subnet 10.100.0.0/16 was diverted to an unauthorized next-hop (192.168.99.1), creating a potential traffic hijack or loop.",
        payload={
            "target": "route",
            "action": "divert_prefix",
            "prefix": "10.100.0.0/16",
            "next_hop": "192.168.99.1",
        },
    ),
]


class ChaosEngine:
    def __init__(self, reconciler: ReconciliationEngine):
        self.reconciler = reconciler
        self.scenarios_map = {s.key: s for s in SCENARIOS}

    def list_scenarios(self) -> List[Dict[str, Any]]:
        return [
            {
                "key": s.key,
                "title": s.title,
                "device_id": s.device_id,
                "description": s.description,
            }
            for s in SCENARIOS
        ]

    def trigger_scenario(self, scenario_key: str) -> Dict[str, Any]:
        scenario = self.scenarios_map.get(scenario_key)
        if not scenario:
            return {"success": False, "message": f"Scenario '{scenario_key}' not found."}

        adapter = self.reconciler.get_adapter(scenario.device_id)
        if not adapter:
            return {"success": False, "message": f"Device '{scenario.device_id}' adapter not available."}

        # Inject the drift payload
        success = adapter.inject_drift(scenario.payload)
        if success:
            self.reconciler.record_audit_event(
                event_type="CHAOS_INJECTED",
                device_id=scenario.device_id,
                severity="HIGH",
                summary=f"Chaos Injected: {scenario.title}",
                details={"scenario": scenario.key, "description": scenario.description},
                actor="Chaos-Simulator",
            )
            return {
                "success": True,
                "message": f"Injected '{scenario.title}' into {scenario.device_id}.",
                "device_id": scenario.device_id,
            }
        return {"success": False, "message": "Failed to inject chaos drift into device."}
