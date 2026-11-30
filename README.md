# NetGuard: Network Drift Detection & Closed-Loop Remediation Platform

[![Tests](https://img.shields.io/badge/tests-12%20passed-brightgreen.svg)]()
[![Python](https://img.shields.io/badge/python-3.10%2B-blue.svg)]()
[![FastAPI](https://img.shields.io/badge/FastAPI-1.0-009688.svg)]()
[![React](https://img.shields.io/badge/React-19.0-61dafb.svg)]()

> **Eliminating Configuration Drift & Human Error**: Manual updates to firewalls, VLANs, and routing tables frequently cause outages or leave security gaps open. **NetGuard** enforces GitOps Source of Truth (SoT), detects semantic drift in real time, classifies security and outage risks, and provides automated or 1-click closed-loop remediation.

---

## 🚀 Key Features

1. **GitOps Source of Truth (NaC)**:
   - Declarative network state declared in version-controlled YAML schemas for Firewalls (ACLs), Switches (802.1Q VLANs/Trunks), and Routers (BGP/OSPF/Static routes).
   - Validated against strict Pydantic schemas.

2. **Pre-flight Policy & Security Engine**:
   - **Firewall Guardrails**: Detects and rejects open sensitive ports (`22/SSH`, `3389/RDP`, `445/SMB`, `3306/MySQL`) with wildcard sources (`0.0.0.0/0`), and enforces explicit default-deny baselines.
   - **VLAN Guardrails**: Prevents default/native VLAN leakage (VLAN 1, 99) on access ports, and ensures critical service VLANs are retained on trunk uplinks.
   - **Routing Guardrails**: Detects default gateway blackholing (`0.0.0.0/0 -> 0.0.0.0`), metric anomalies, and unauthorized subnet prefix diversions.

3. **Semantic AST Differ & Risk Classifier**:
   - Goes beyond raw line diffs to understand network semantics.
   - Flags changes as `CRITICAL: SECURITY GAP` (e.g., unauthorized public SSH access), `HIGH: OUTAGE RISK` (e.g., dropped production VLAN from trunk link or blackholed gateway), or `MEDIUM/LOW`.
   - Generates exact corrective vendor CLI commands for remediation.

4. **Closed-Loop Reconciliation & Self-Healing**:
   - **Safe Gate (Default)**: Visualizes discrepancies and requires 1-click operator confirmation to revert out-of-band changes.
   - **Auto-Remediate (Self-Healing)**: Automatically overwrites unauthorized drift within seconds, enforcing immutable Git state.
   - **Audit Ledger**: Tracks every drift detection, actor, chaos injection, and remediation timestamp.

5. **Drift Chaos Simulator**:
   - Built-in test harness allowing engineers and evaluators to inject 5 realistic human errors with a single click or CLI command to observe instant detection and healing.

6. **Full-Featured Web Console & Rich CLI**:
   - **Web UI**: Modern React + Tailwind + Vite dashboard with live metrics, side-by-side YAML diffing, severity heatmaps, and WebSocket streaming.
   - **CLI Tool (`netguard`)**: Beautiful terminal formatting with `rich` tables, unified diffs, and interactive prompts.

---

## 🏛 Architecture

```mermaid
flowchart TD
    subgraph GitOps_SourceOfTruth["GitOps Source of Truth"]
        GitRepo["Git Repository\n(configs/desired/*.yaml)"] --> Schema["Pydantic Schemas"]
        Schema --> PolicyEngine["Pre-Flight Policy Engine\n(configs/policies/security_rules.yaml)"]
    end

    subgraph NetGuard_Core["NetGuard Core Engine"]
        Scanner["Fleet Scanner & Scheduler"]
        Adapter["Device Adapters (Mock / Linux / SSH)"]
        Differ["Semantic AST Differ & Risk Classifier"]
        Reconciler["Closed-Loop Reconciler & Audit Log"]
    end

    subgraph Network_Fleet["Network Infrastructure"]
        FW["Edge-FW-01 (Firewall)"]
        RTR["Core-RTR-01 (Core Router)"]
        SW["Dist-SW-01 (Distribution Switch)"]
    end

    subgraph Operator_UI["Operator Interfaces"]
        WebConsole["React + Vite Web Dashboard\n(http://localhost:8000)"]
        CLITool["CLI Tool (netguard scan/diff/reconcile)"]
        ChaosSim["Drift Chaos Simulator"]
    end

    Adapter -->|Read Running State| Network_Fleet
    GitRepo -->|Read Desired Baseline| Differ
    Adapter --> Differ
    Differ -->|Drift + Risk Severity| Reconciler
    Reconciler -->|Revert Drift / Self-Heal| Network_Fleet
    ChaosSim -->|Inject Rogue Human Error| Network_Fleet
    WebConsole <--> NetGuard_Core
    CLITool <--> NetGuard_Core
```

---

## ⚡ Quickstart

### 1. Launch Web Dashboard & Backend API
```bash
./start.sh
```
Open **[http://localhost:8000](http://localhost:8000)** in your browser.

### 2. Using the CLI
Activate the virtual environment:
```bash
source .venv/bin/activate
```

#### Scan Fleet
```bash
netguard scan
```

#### Inspect Detailed Drift & Security Impact
```bash
netguard diff edge-fw-01
```

#### Reconcile Device (Revert to Git Baseline)
```bash
netguard reconcile edge-fw-01 --yes
```

#### Inject Human Error via Chaos Simulator
```bash
# List available chaos scenarios
netguard chaos list

# Inject rogue SSH rule on firewall
netguard chaos inject rogue_fw_ssh

# Inject dropped VLAN outage on switch
netguard chaos inject vlan_trunk_drop

# Inject blackholed default route on router
netguard chaos inject route_blackhole
```

#### View Audit Trail
```bash
netguard audit
```

---

## 🧪 Running Automated Tests

Run the full pytest suite (12 tests covering models, policy validation, semantic diffing, reconciliation cycles, and API endpoints):

```bash
source .venv/bin/activate
pytest -v
```

---

## 📁 Project Structure

```
networking/
├── configs/
│   ├── desired/                  # GitOps Desired State (Source of Truth)
│   │   ├── edge-fw-01.yaml       # Production Firewall ACLs
│   │   ├── core-rtr-01.yaml      # Production Routing Policies
│   │   └── dist-sw-01.yaml       # Production VLANs & Trunks
│   └── policies/
│       └── security_rules.yaml   # Security & Outage Guardrail Rules
├── netguard/
│   ├── models/                   # Pydantic Network & Drift Models
│   ├── policy/                   # Pre-flight Policy Validation Engine
│   ├── adapters/                 # Device Adapters (Mock, Linux, SSH)
│   ├── engine/                   # Differ, Reconciler, Chaos Simulator
│   ├── api/                      # FastAPI Backend & WebSocket Hub
│   └── cli/                      # Rich Typer CLI Application
├── frontend/                     # Modern React + Vite + Tailwind Console
│   ├── src/App.jsx               # Dashboard UI with Diff Viewer & Chaos Bar
│   └── dist/                     # Production static build served by FastAPI
├── tests/                        # Pytest Test Suite
├── pytest.ini                    # Test runner configuration
├── pyproject.toml                # Package definition
├── start.sh                      # One-click startup script
└── README.md                     # Project documentation
```
