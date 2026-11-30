import pytest
import shutil
from pathlib import Path
from netguard.engine.reconciler import ReconciliationEngine
from netguard.engine.chaos import ChaosEngine


@pytest.fixture
def clean_engine(tmp_path):
    test_state_dir = tmp_path / "runtime"
    test_audit_file = tmp_path / "audit.json"
    engine = ReconciliationEngine(
        desired_dir="configs/desired",
        state_dir=str(test_state_dir),
        audit_file=str(test_audit_file),
    )
    return engine


def test_reconciliation_cycle(clean_engine):
    chaos = ChaosEngine(clean_engine)
    # 1. Initially in sync
    report = clean_engine.scan_device("edge-fw-01")
    assert report.status == "SYNCED"

    # 2. Inject chaos
    chaos.trigger_scenario("rogue_fw_ssh")
    report_drifted = clean_engine.scan_device("edge-fw-01")
    assert report_drifted.status == "DRIFTED"

    # 3. Reconcile
    res = clean_engine.reconcile_device("edge-fw-01")
    assert res["success"] is True

    # 4. Verify in sync again
    report_fixed = clean_engine.scan_device("edge-fw-01")
    assert report_fixed.status == "SYNCED"
