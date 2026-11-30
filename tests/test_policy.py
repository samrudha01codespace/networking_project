import pytest
from netguard.policy.engine import PolicyEngine
from netguard.models.network_state import FirewallRule, InterfaceConfig, RouteItem, DeviceConfig


def test_firewall_public_ssh_violation():
    engine = PolicyEngine()
    rogue_rule = FirewallRule(
        id="ROGUE-1",
        name="Allow-SSH",
        source="0.0.0.0/0",
        destination="10.0.0.5/32",
        protocol="TCP",
        port_range="22",
        action="ALLOW",
        direction="INBOUND",
    )
    violations = engine.validate_firewall_rules([rogue_rule])
    assert len(violations) > 0
    assert any(v.severity == "CRITICAL" for v in violations)


def test_vlan_prohibited_access():
    engine = PolicyEngine()
    iface = InterfaceConfig(name="GigabitEthernet1/0/2", mode="ACCESS", access_vlan=1)
    violations = engine.validate_vlans_and_interfaces([], [iface])
    assert any("forbidden VLAN 1" in v.message for v in violations)


def test_route_blackhole_violation():
    engine = PolicyEngine()
    route = RouteItem(prefix="0.0.0.0/0", next_hop="0.0.0.0")
    violations = engine.validate_routes([route])
    assert any(v.severity == "CRITICAL" for v in violations)
