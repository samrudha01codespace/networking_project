import pytest
from netguard.engine.differ import SemanticDiffer
from netguard.models.network_state import DeviceConfig, FirewallRule, InterfaceConfig, RouteItem


def test_firewall_semantic_diff_addition():
    differ = SemanticDiffer()
    desired = DeviceConfig(
        device_id="fw-test",
        hostname="FW-Test",
        device_type="firewall",
        management_ip="1.1.1.1",
        firewall_rules=[
            FirewallRule(id="FW-1", name="Allow-Web", source="0.0.0.0/0", destination="10.0.0.1", port_range="443")
        ],
    )
    running = DeviceConfig(
        device_id="fw-test",
        hostname="FW-Test",
        device_type="firewall",
        management_ip="1.1.1.1",
        firewall_rules=[
            FirewallRule(id="FW-1", name="Allow-Web", source="0.0.0.0/0", destination="10.0.0.1", port_range="443"),
            FirewallRule(id="ROGUE-1", name="Rogue-SSH", source="0.0.0.0/0", destination="10.0.0.1", port_range="22"),
        ],
    )
    report = differ.compare(desired, running)
    assert report.status == "DRIFTED"
    assert report.critical_count == 1
    assert report.drifts[0].change_type == "ADDED"


def test_vlan_trunk_drop_diff():
    differ = SemanticDiffer()
    desired = DeviceConfig(
        device_id="sw-test",
        hostname="SW-Test",
        device_type="switch",
        management_ip="1.1.1.2",
        interfaces=[
            InterfaceConfig(name="Gi1/0/1", mode="TRUNK", allowed_vlans=[10, 20, 30])
        ],
    )
    running = DeviceConfig(
        device_id="sw-test",
        hostname="SW-Test",
        device_type="switch",
        management_ip="1.1.1.2",
        interfaces=[
            InterfaceConfig(name="Gi1/0/1", mode="TRUNK", allowed_vlans=[10, 30])  # Missing 20!
        ],
    )
    report = differ.compare(desired, running)
    assert report.status == "DRIFTED"
    assert report.high_count >= 1
    assert any("Dropped on Gi1/0/1" in d.summary for d in report.drifts)


def test_route_divert_diff():
    differ = SemanticDiffer()
    desired = DeviceConfig(
        device_id="rtr-test",
        hostname="RTR-Test",
        device_type="router",
        management_ip="1.1.1.3",
        routes=[
            RouteItem(prefix="10.100.0.0/16", next_hop="10.0.0.2")
        ],
    )
    running = DeviceConfig(
        device_id="rtr-test",
        hostname="RTR-Test",
        device_type="router",
        management_ip="1.1.1.3",
        routes=[
            RouteItem(prefix="10.100.0.0/16", next_hop="192.168.99.1")  # Diverted!
        ],
    )
    report = differ.compare(desired, running)
    assert report.status == "DRIFTED"
    assert report.high_count >= 1
    assert any("Diverted" in d.summary for d in report.drifts)
