from typing import List, Dict, Any, Tuple
import yaml
from netguard.models.network_state import DeviceConfig, FirewallRule, VLANItem, InterfaceConfig, RouteItem
from netguard.models.drift import SeverityLevel


class PolicyViolation:
    def __init__(self, rule_name: str, severity: SeverityLevel, message: str, item_id: str):
        self.rule_name = rule_name
        self.severity = severity
        self.message = message
        self.item_id = item_id

    def to_dict(self) -> Dict[str, Any]:
        return {
            "rule_name": self.rule_name,
            "severity": self.severity,
            "message": self.message,
            "item_id": self.item_id,
        }


class PolicyEngine:
    def __init__(self, policy_file: str = "configs/policies/security_rules.yaml"):
        self.policy_file = policy_file
        self.policies = self._load_policies()

    def _load_policies(self) -> Dict[str, Any]:
        try:
            with open(self.policy_file, "r") as f:
                data = yaml.safe_load(f)
                return data.get("policies", {})
        except Exception:
            return {}

    def validate_device(self, config: DeviceConfig) -> List[PolicyViolation]:
        violations: List[PolicyViolation] = []
        if config.device_type == "firewall":
            violations.extend(self.validate_firewall_rules(config.firewall_rules))
        elif config.device_type == "switch":
            violations.extend(self.validate_vlans_and_interfaces(config.vlans, config.interfaces))
        elif config.device_type == "router":
            violations.extend(self.validate_routes(config.routes))
        return violations

    def validate_firewall_rules(self, rules: List[FirewallRule]) -> List[PolicyViolation]:
        violations: List[PolicyViolation] = []
        fw_policies = self.policies.get("firewall", {})
        restricted_ports_cfg = fw_policies.get("restricted_destination_ports", {})
        restricted_ports = restricted_ports_cfg.get("ports", [22, 23, 3389, 445, 1433, 3306])
        disallowed_src = restricted_ports_cfg.get("disallowed_source", "0.0.0.0/0")
        severity = restricted_ports_cfg.get("severity", "CRITICAL")
        remediation_msg = restricted_ports_cfg.get("remediation_message", "Restricted port exposed publicly.")

        has_default_deny = False

        for rule in rules:
            if rule.action == "DENY" and (rule.source in ["0.0.0.0/0", "ANY"]) and (rule.destination in ["0.0.0.0/0", "ANY"]):
                has_default_deny = True

            if rule.action == "ALLOW" and rule.direction == "INBOUND":
                if rule.source in [disallowed_src, "ANY", "any"]:
                    # Check port
                    ports = []
                    if rule.port_range.isdigit():
                        ports.append(int(rule.port_range))
                    elif rule.port_range.upper() == "ANY":
                        ports = restricted_ports

                    for p in ports:
                        if p in restricted_ports:
                            violations.append(
                                PolicyViolation(
                                    rule_name="restricted_destination_ports",
                                    severity=severity,
                                    message=f"{remediation_msg} (Rule '{rule.name}' opens port {p} to {rule.source})",
                                    item_id=rule.id,
                                )
                            )

        # Check default deny requirement
        req_deny = fw_policies.get("require_default_deny", {}).get("enabled", True)
        if req_deny and not has_default_deny and rules:
            violations.append(
                PolicyViolation(
                    rule_name="require_default_deny",
                    severity="HIGH",
                    message="Missing explicit default-deny rule at the end of the ACL.",
                    item_id="ACL-DEFAULT",
                )
            )

        return violations

    def validate_vlans_and_interfaces(self, vlans: List[VLANItem], interfaces: List[InterfaceConfig]) -> List[PolicyViolation]:
        violations: List[PolicyViolation] = []
        vlan_policies = self.policies.get("vlans", {})

        prohibited = vlan_policies.get("prohibited_access_vlans", {}).get("vlans", [1, 99])
        prohibited_sev = vlan_policies.get("prohibited_access_vlans", {}).get("severity", "CRITICAL")
        prohibited_msg = vlan_policies.get("prohibited_access_vlans", {}).get("remediation_message", "Prohibited VLAN on access port.")

        critical_trunk = vlan_policies.get("critical_trunk_vlans", {})
        required_trunk_vlans = critical_trunk.get("required_vlans", [10, 20])
        trunk_interfaces = critical_trunk.get("trunk_interfaces", ["GigabitEthernet1/0/1"])
        trunk_sev = critical_trunk.get("severity", "HIGH")
        trunk_msg = critical_trunk.get("remediation_message", "Critical VLAN missing on trunk port.")

        for iface in interfaces:
            if iface.mode == "ACCESS" and iface.access_vlan in prohibited:
                violations.append(
                    PolicyViolation(
                        rule_name="prohibited_access_vlans",
                        severity=prohibited_sev,
                        message=f"{prohibited_msg} Interface {iface.name} assigned forbidden VLAN {iface.access_vlan}.",
                        item_id=iface.name,
                    )
                )
            elif iface.mode == "TRUNK" and iface.name in trunk_interfaces:
                allowed = iface.allowed_vlans or []
                missing = [v for v in required_trunk_vlans if v not in allowed]
                if missing:
                    violations.append(
                        PolicyViolation(
                            rule_name="critical_trunk_vlans",
                            severity=trunk_sev,
                            message=f"{trunk_msg} Uplink {iface.name} dropped required VLANs: {missing}.",
                            item_id=iface.name,
                        )
                    )

        return violations

    def validate_routes(self, routes: List[RouteItem]) -> List[PolicyViolation]:
        violations: List[PolicyViolation] = []
        routing_policies = self.policies.get("routing", {})

        blackhole_hops = routing_policies.get("prohibited_default_gateways", {}).get("blackhole_next_hops", ["0.0.0.0", "127.0.0.1"])
        blackhole_sev = routing_policies.get("prohibited_default_gateways", {}).get("severity", "CRITICAL")
        blackhole_msg = routing_policies.get("prohibited_default_gateways", {}).get("remediation_message", "Invalid default route next hop.")

        max_metric = routing_policies.get("max_metric_threshold", {}).get("metric_limit", 1000)

        for route in routes:
            if route.prefix in ["0.0.0.0/0", "default"] and route.next_hop in blackhole_hops:
                violations.append(
                    PolicyViolation(
                        rule_name="prohibited_default_gateways",
                        severity=blackhole_sev,
                        message=f"{blackhole_msg} Default route {route.prefix} points to {route.next_hop}.",
                        item_id=route.prefix,
                    )
                )
            if route.metric > max_metric:
                violations.append(
                    PolicyViolation(
                        rule_name="max_metric_threshold",
                        severity="MEDIUM",
                        message=f"Route metric {route.metric} exceeds threshold {max_metric}.",
                        item_id=route.prefix,
                    )
                )

        return violations
