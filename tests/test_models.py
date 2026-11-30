import pytest
from netguard.models.network_state import DeviceConfig, FirewallRule, VLANItem, InterfaceConfig, RouteItem
from netguard.models.drift import DriftItem, DriftReport


def test_firewall_rule_model():
    rule = FirewallRule(
        id="FW-01",
        name="Allow-HTTPS",
        source="0.0.0.0/0",
        destination="10.0.1.5/32",
        protocol="TCP",
        port_range="443",
        action="ALLOW",
        direction="INBOUND",
    )
    assert rule.id == "FW-01"
    assert rule.port_range == "443"


def test_device_config_model():
    cfg = DeviceConfig(
        device_id="edge-fw-01",
        hostname="Edge-FW-01",
        device_type="firewall",
        management_ip="192.168.1.1",
        firewall_rules=[
            FirewallRule(
                id="FW-01",
                name="Allow-HTTPS",
                source="0.0.0.0/0",
                destination="10.0.1.5/32",
            )
        ],
    )
    assert cfg.device_type == "firewall"
    assert len(cfg.firewall_rules) == 1
