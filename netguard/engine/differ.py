import yaml
from typing import List, Dict, Any, Optional
from netguard.models.network_state import DeviceConfig, FirewallRule, VLANItem, InterfaceConfig, RouteItem
from netguard.models.drift import DriftItem, DriftReport, SeverityLevel, ComponentType, ChangeType
from netguard.policy.engine import PolicyEngine


class SemanticDiffer:
    def __init__(self, policy_engine: Optional[PolicyEngine] = None):
        self.policy_engine = policy_engine or PolicyEngine()

    def compare(self, desired: DeviceConfig, running: DeviceConfig) -> DriftReport:
        drifts: List[DriftItem] = []

        if desired.device_type == "firewall":
            drifts.extend(self._diff_firewall(desired.firewall_rules, running.firewall_rules))
        elif desired.device_type == "switch":
            drifts.extend(self._diff_vlans(desired.vlans, running.vlans))
            drifts.extend(self._diff_interfaces(desired.interfaces, running.interfaces))
        elif desired.device_type == "router":
            drifts.extend(self._diff_routes(desired.routes, running.routes))

        # Check policy violations on running config as well
        violations = self.policy_engine.validate_device(running)
        for v in violations:
            # Check if this violation is already captured in drifts
            already_captured = any(d.detail and v.item_id in d.detail for d in drifts)
            if not already_captured:
                drifts.append(
                    DriftItem(
                        id=f"POL-{v.rule_name}-{v.item_id}",
                        component="FIREWALL" if desired.device_type == "firewall" else ("VLAN" if desired.device_type == "switch" else "ROUTE"),
                        change_type="MODIFIED",
                        severity=v.severity,
                        summary=f"Policy Violation: {v.rule_name}",
                        detail=v.message,
                        security_impact=v.message,
                        remediation_command="Re-apply Source of Truth configuration to purge policy breach.",
                    )
                )

        critical_cnt = sum(1 for d in drifts if d.severity == "CRITICAL")
        high_cnt = sum(1 for d in drifts if d.severity == "HIGH")
        med_cnt = sum(1 for d in drifts if d.severity == "MEDIUM")
        low_cnt = sum(1 for d in drifts if d.severity == "LOW" or d.severity == "INFO")

        status = "DRIFTED" if len(drifts) > 0 else "SYNCED"

        return DriftReport(
            device_id=desired.device_id,
            hostname=desired.hostname,
            device_type=desired.device_type,
            status=status,
            total_drifts=len(drifts),
            critical_count=critical_cnt,
            high_count=high_cnt,
            medium_count=med_cnt,
            low_count=low_cnt,
            drifts=drifts,
            raw_desired_yaml=yaml.dump(desired.model_dump(), sort_keys=False),
            raw_running_yaml=yaml.dump(running.model_dump(), sort_keys=False),
        )

    def _diff_firewall(self, desired_rules: List[FirewallRule], running_rules: List[FirewallRule]) -> List[DriftItem]:
        drifts: List[DriftItem] = []
        desired_map = {r.id: r for r in desired_rules}
        running_map = {r.id: r for r in running_rules}

        # Rules in running but not desired (Unauthorized Additions)
        for r_id, r_rule in running_map.items():
            if r_id not in desired_map:
                is_sensitive_open = (
                    r_rule.action == "ALLOW"
                    and r_rule.source in ["0.0.0.0/0", "ANY"]
                    and any(p in r_rule.port_range for p in ["22", "3389", "445", "1433", "3306", "ANY"])
                )
                severity: SeverityLevel = "CRITICAL" if is_sensitive_open else "HIGH"
                impact = (
                    f"CRITICAL SECURITY GAP: Inbound port {r_rule.port_range} opened to {r_rule.source} without change-management approval!"
                    if is_sensitive_open
                    else f"Unauthorized rule '{r_rule.name}' bypassing GitOps governance."
                )

                drifts.append(
                    DriftItem(
                        id=f"DRIFT-FW-ADD-{r_id}",
                        component="FIREWALL",
                        change_type="ADDED",
                        severity=severity,
                        summary=f"Unauthorized Rule Added: {r_rule.name} ({r_rule.action} {r_rule.port_range})",
                        detail=f"Rule ID '{r_id}' exists on device but is absent from Git Source of Truth.",
                        security_impact=impact,
                        actual_state=r_rule.model_dump(),
                        remediation_command=f"no access-list OUTSIDE-IN rule {r_id}",
                    )
                )

        # Rules in desired but missing from running (Unauthorized Deletions)
        for d_id, d_rule in desired_map.items():
            if d_id not in running_map:
                severity = "HIGH" if "Default-Deny" in d_rule.name else "MEDIUM"
                impact = "Outage or security policy drop: intended legitimate traffic will be dropped or default security posture compromised."
                drifts.append(
                    DriftItem(
                        id=f"DRIFT-FW-DEL-{d_id}",
                        component="FIREWALL",
                        change_type="REMOVED",
                        severity=severity,
                        summary=f"Mandatory Rule Deleted: {d_rule.name}",
                        detail=f"Rule ID '{d_id}' was removed manually from running device.",
                        security_impact=impact,
                        expected_state=d_rule.model_dump(),
                        remediation_command=f"access-list OUTSIDE-IN rule {d_id} {d_rule.action.lower()} {d_rule.protocol} {d_rule.source} {d_rule.destination} eq {d_rule.port_range}",
                    )
                )
            else:
                # Compare modifications
                r_rule = running_map[d_id]
                if d_rule.model_dump() != r_rule.model_dump():
                    drifts.append(
                        DriftItem(
                            id=f"DRIFT-FW-MOD-{d_id}",
                            component="FIREWALL",
                            change_type="MODIFIED",
                            severity="HIGH",
                            summary=f"Rule Modified: {d_rule.name}",
                            detail=f"Parameters altered: Expected action={d_rule.action}, port={d_rule.port_range} vs Running action={r_rule.action}, port={r_rule.port_range}.",
                            security_impact="Traffic policy diverged from corporate baseline.",
                            expected_state=d_rule.model_dump(),
                            actual_state=r_rule.model_dump(),
                            remediation_command=f"Re-synchronize rule {d_id}",
                        )
                    )

        return drifts

    def _diff_vlans(self, desired_vlans: List[VLANItem], running_vlans: List[VLANItem]) -> List[DriftItem]:
        drifts: List[DriftItem] = []
        desired_map = {v.id: v for v in desired_vlans}
        running_map = {v.id: v for v in running_vlans}

        for r_id, r_vlan in running_map.items():
            if r_id not in desired_map:
                drifts.append(
                    DriftItem(
                        id=f"DRIFT-VLAN-ADD-{r_id}",
                        component="VLAN",
                        change_type="ADDED",
                        severity="LOW",
                        summary=f"Undeclared VLAN Created: VLAN {r_id} ({r_vlan.name})",
                        detail=f"VLAN {r_id} created out-of-band.",
                        actual_state=r_vlan.model_dump(),
                        remediation_command=f"no vlan {r_id}",
                    )
                )

        for d_id, d_vlan in desired_map.items():
            if d_id not in running_map:
                drifts.append(
                    DriftItem(
                        id=f"DRIFT-VLAN-DEL-{d_id}",
                        component="VLAN",
                        change_type="REMOVED",
                        severity="HIGH",
                        summary=f"Production VLAN Deleted: VLAN {d_id} ({d_vlan.name})",
                        detail=f"VLAN {d_id} missing on switch.",
                        security_impact="Immediate outage for all endpoints connected to this broadcast domain.",
                        expected_state=d_vlan.model_dump(),
                        remediation_command=f"vlan {d_id} name {d_vlan.name}",
                    )
                )

        return drifts

    def _diff_interfaces(self, desired_ifaces: List[InterfaceConfig], running_ifaces: List[InterfaceConfig]) -> List[DriftItem]:
        drifts: List[DriftItem] = []
        desired_map = {i.name: i for i in desired_ifaces}
        running_map = {i.name: i for i in running_ifaces}

        for name, d_iface in desired_map.items():
            if name not in running_map:
                continue
            r_iface = running_map[name]

            # Check trunk allowed VLANs
            if d_iface.mode == "TRUNK":
                d_allowed = set(d_iface.allowed_vlans or [])
                r_allowed = set(r_iface.allowed_vlans or [])
                dropped_vlans = d_allowed - r_allowed
                added_vlans = r_allowed - d_allowed

                if dropped_vlans:
                    drifts.append(
                        DriftItem(
                            id=f"DRIFT-TRUNK-DROP-{name.replace('/', '_')}",
                            component="INTERFACE",
                            change_type="MODIFIED",
                            severity="HIGH",
                            summary=f"Trunk Allowed VLANs Dropped on {name}: {sorted(list(dropped_vlans))}",
                            detail=f"Critical VLANs {sorted(list(dropped_vlans))} omitted from trunk allowed list.",
                            security_impact="CRITICAL OUTAGE: Uplink trunk will drop frames for these VLANs, disconnecting downstream segments.",
                            expected_state={"allowed_vlans": sorted(list(d_allowed))},
                            actual_state={"allowed_vlans": sorted(list(r_allowed))},
                            remediation_command=f"interface {name}; switchport trunk allowed vlan add {','.join(map(str, dropped_vlans))}",
                        )
                    )

                if added_vlans:
                    drifts.append(
                        DriftItem(
                            id=f"DRIFT-TRUNK-ADD-{name.replace('/', '_')}",
                            component="INTERFACE",
                            change_type="MODIFIED",
                            severity="MEDIUM",
                            summary=f"Undeclared VLANs Tagged on Trunk {name}: {sorted(list(added_vlans))}",
                            detail=f"Trunk carries unapproved VLANs: {sorted(list(added_vlans))}.",
                            expected_state={"allowed_vlans": sorted(list(d_allowed))},
                            actual_state={"allowed_vlans": sorted(list(r_allowed))},
                            remediation_command=f"interface {name}; switchport trunk allowed vlan remove {','.join(map(str, added_vlans))}",
                        )
                    )

            # Check access VLAN
            if d_iface.mode == "ACCESS":
                if d_iface.access_vlan != r_iface.access_vlan:
                    severity: SeverityLevel = "CRITICAL" if r_iface.access_vlan in [1, 99] else "HIGH"
                    drifts.append(
                        DriftItem(
                            id=f"DRIFT-ACCESS-VLAN-{name.replace('/', '_')}",
                            component="INTERFACE",
                            change_type="MODIFIED",
                            severity=severity,
                            summary=f"Access VLAN Changed on {name}: VLAN {d_iface.access_vlan} -> VLAN {r_iface.access_vlan}",
                            detail=f"Port assigned to incorrect VLAN {r_iface.access_vlan}.",
                            security_impact="Traffic misdirected or security perimeter breached (e.g. rogue access to management segment).",
                            expected_state={"access_vlan": d_iface.access_vlan},
                            actual_state={"access_vlan": r_iface.access_vlan},
                            remediation_command=f"interface {name}; switchport access vlan {d_iface.access_vlan}",
                        )
                    )

        return drifts

    def _diff_routes(self, desired_routes: List[RouteItem], running_routes: List[RouteItem]) -> List[DriftItem]:
        drifts: List[DriftItem] = []
        desired_map = {r.prefix: r for r in desired_routes}
        running_map = {r.prefix: r for r in running_routes}

        for prefix, r_route in running_map.items():
            if prefix not in desired_map:
                drifts.append(
                    DriftItem(
                        id=f"DRIFT-ROUTE-ADD-{prefix.replace('/', '_')}",
                        component="ROUTE",
                        change_type="ADDED",
                        severity="MEDIUM",
                        summary=f"Undeclared Route Injected: {prefix} via {r_route.next_hop}",
                        detail=f"Manual static route added outside GitOps Source of Truth.",
                        actual_state=r_route.model_dump(),
                        remediation_command=f"no ip route {prefix} {r_route.next_hop}",
                    )
                )

        for prefix, d_route in desired_map.items():
            if prefix not in running_map:
                drifts.append(
                    DriftItem(
                        id=f"DRIFT-ROUTE-DEL-{prefix.replace('/', '_')}",
                        component="ROUTE",
                        change_type="REMOVED",
                        severity="HIGH",
                        summary=f"Critical Route Missing: {prefix}",
                        detail=f"Route to {prefix} via {d_route.next_hop} removed.",
                        security_impact="Prefix unreachable, leading to traffic loss or timeout.",
                        expected_state=d_route.model_dump(),
                        remediation_command=f"ip route {prefix} {d_route.next_hop}",
                    )
                )
            else:
                r_route = running_map[prefix]
                if d_route.next_hop != r_route.next_hop:
                    is_blackhole = r_route.next_hop in ["0.0.0.0", "127.0.0.1"]
                    severity: SeverityLevel = "CRITICAL" if (prefix in ["0.0.0.0/0", "default"] or is_blackhole) else "HIGH"
                    impact = (
                        "CATASTROPHIC OUTAGE: Default route blackholed or diverted to dead hop!"
                        if is_blackhole
                        else f"Traffic to {prefix} diverted to unauthorized next-hop {r_route.next_hop} (potential routing loop or hijack)."
                    )
                    drifts.append(
                        DriftItem(
                            id=f"DRIFT-ROUTE-HOP-{prefix.replace('/', '_')}",
                            component="ROUTE",
                            change_type="MODIFIED",
                            severity=severity,
                            summary=f"Route Next-Hop Diverted for {prefix}: {d_route.next_hop} -> {r_route.next_hop}",
                            detail=f"Next hop changed from {d_route.next_hop} to {r_route.next_hop}.",
                            security_impact=impact,
                            expected_state=d_route.model_dump(),
                            actual_state=r_route.model_dump(),
                            remediation_command=f"ip route {prefix} {d_route.next_hop}",
                        )
                    )

        return drifts
