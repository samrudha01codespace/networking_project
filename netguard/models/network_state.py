from typing import List, Optional, Literal, Dict, Any
from pydantic import BaseModel, Field


class FirewallRule(BaseModel):
    id: str
    name: str
    source: str
    destination: str
    protocol: Literal["TCP", "UDP", "ICMP", "ANY"] = "TCP"
    port_range: str = "ANY"
    action: Literal["ALLOW", "DENY"] = "ALLOW"
    direction: Literal["INBOUND", "OUTBOUND"] = "INBOUND"
    description: Optional[str] = None


class VLANItem(BaseModel):
    id: int
    name: str
    description: Optional[str] = None
    is_active: bool = True


class InterfaceConfig(BaseModel):
    name: str
    mode: Literal["ACCESS", "TRUNK", "ROUTED"]
    access_vlan: Optional[int] = None
    allowed_vlans: Optional[List[int]] = Field(default_factory=list)
    native_vlan: Optional[int] = None
    description: Optional[str] = None


class RouteItem(BaseModel):
    prefix: str
    next_hop: str
    interface: Optional[str] = None
    metric: int = 1
    admin_distance: int = 1
    route_type: Literal["STATIC", "BGP", "OSPF", "CONNECTED"] = "STATIC"
    description: Optional[str] = None


class DeviceConfig(BaseModel):
    device_id: str
    hostname: str
    device_type: Literal["firewall", "router", "switch"]
    vendor: str = "generic"
    management_ip: str
    firewall_rules: List[FirewallRule] = Field(default_factory=list)
    vlans: List[VLANItem] = Field(default_factory=list)
    interfaces: List[InterfaceConfig] = Field(default_factory=list)
    routes: List[RouteItem] = Field(default_factory=list)
