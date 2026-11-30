import React, { useState, useEffect } from 'react';
import { 
  Shield, 
  ShieldAlert, 
  ShieldCheck, 
  RefreshCw, 
  Zap, 
  Server, 
  Network, 
  Lock, 
  AlertTriangle, 
  CheckCircle2, 
  XCircle, 
  ArrowRight, 
  Sliders, 
  Activity, 
  Terminal, 
  RotateCcw,
  Eye,
  GitBranch,
  History,
  FileCode,
  Check
} from 'lucide-react';

const API_BASE = '/api';

export default function App() {
  const [devices, setDevices] = useState([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState(null);
  const [selectedDriftReport, setSelectedDriftReport] = useState(null);
  const [auditEvents, setAuditEvents] = useState([]);
  const [chaosScenarios, setChaosScenarios] = useState([]);
  const [autoRemediate, setAutoRemediate] = useState(false);
  const [loading, setLoading] = useState(false);
  const [diffViewMode, setDiffViewMode] = useState('semantic'); // 'semantic' or 'yaml'
  const [notification, setNotification] = useState(null);

  const showNotification = (msg, type = 'info') => {
    setNotification({ msg, type });
    setTimeout(() => setNotification(null), 4000);
  };

  const fetchFleet = async () => {
    try {
      const res = await fetch(`${API_BASE}/devices`);
      if (res.ok) {
        const data = await res.json();
        setDevices(data);
        if (!selectedDeviceId && data.length > 0) {
          setSelectedDeviceId(data[0].device_id);
        }
      }
    } catch (err) {
      console.error("Failed to fetch devices:", err);
    }
  };

  const fetchSelectedDrift = async (deviceId) => {
    if (!deviceId) return;
    try {
      const res = await fetch(`${API_BASE}/devices/${deviceId}/drift`);
      if (res.ok) {
        const data = await res.json();
        setSelectedDriftReport(data);
      }
    } catch (err) {
      console.error("Failed to fetch drift report:", err);
    }
  };

  const fetchAudit = async () => {
    try {
      const res = await fetch(`${API_BASE}/audit?limit=25`);
      if (res.ok) {
        const data = await res.json();
        setAuditEvents(data);
      }
    } catch (err) {
      console.error("Failed to fetch audit log:", err);
    }
  };

  const fetchChaos = async () => {
    try {
      const res = await fetch(`${API_BASE}/chaos/scenarios`);
      if (res.ok) {
        const data = await res.json();
        setChaosScenarios(data);
      }
    } catch (err) {
      console.error("Failed to fetch chaos scenarios:", err);
    }
  };

  const fetchSettings = async () => {
    try {
      const res = await fetch(`${API_BASE}/settings`);
      if (res.ok) {
        const data = await res.json();
        setAutoRemediate(data.auto_remediate);
      }
    } catch (err) {
      console.error("Failed to fetch settings:", err);
    }
  };

  const triggerScan = async () => {
    setLoading(true);
    try {
      await fetch(`${API_BASE}/scan`, { method: 'POST' });
      await fetchFleet();
      if (selectedDeviceId) await fetchSelectedDrift(selectedDeviceId);
      await fetchAudit();
      showNotification("Fleet-wide drift scan completed", "success");
    } catch (err) {
      showNotification("Scan failed", "error");
    } finally {
      setLoading(false);
    }
  };

  const toggleAutoRemediate = async () => {
    const nextVal = !autoRemediate;
    try {
      const res = await fetch(`${API_BASE}/settings/auto-remediate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: nextVal })
      });
      if (res.ok) {
        setAutoRemediate(nextVal);
        showNotification(
          nextVal ? "Auto-Remediation (Self-Healing) Enabled" : "Safe Mode (1-Click Approval) Enabled",
          "info"
        );
      }
    } catch (err) {
      showNotification("Failed to update auto-remediation setting", "error");
    }
  };

  const handleReconcile = async (deviceId) => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/reconcile/${deviceId}`, { method: 'POST' });
      if (res.ok) {
        showNotification(`Device ${deviceId} successfully reconciled!`, "success");
        await fetchFleet();
        await fetchSelectedDrift(deviceId);
        await fetchAudit();
      }
    } catch (err) {
      showNotification("Reconciliation failed", "error");
    } finally {
      setLoading(false);
    }
  };

  const handleReconcileAll = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/reconcile-all`, { method: 'POST' });
      if (res.ok) {
        showNotification("All devices reconciled to Git Source of Truth!", "success");
        await fetchFleet();
        if (selectedDeviceId) await fetchSelectedDrift(selectedDeviceId);
        await fetchAudit();
      }
    } catch (err) {
      showNotification("Reconcile all failed", "error");
    } finally {
      setLoading(false);
    }
  };

  const handleInjectChaos = async (scenarioKey) => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/chaos/inject/${scenarioKey}`, { method: 'POST' });
      if (res.ok) {
        const data = await res.json();
        showNotification(`Rogue Human Error Injected: ${data.injection.message}`, "warning");
        await fetchFleet();
        if (data.injection.device_id) {
          setSelectedDeviceId(data.injection.device_id);
          await fetchSelectedDrift(data.injection.device_id);
        }
        await fetchAudit();
      }
    } catch (err) {
      showNotification("Chaos injection failed", "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchFleet();
    fetchAudit();
    fetchChaos();
    fetchSettings();

    // WebSocket connection for live events
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws/events`;
    let ws;
    try {
      ws = new WebSocket(wsUrl);
      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          fetchFleet();
          fetchAudit();
          if (selectedDeviceId) fetchSelectedDrift(selectedDeviceId);
        } catch (e) {}
      };
    } catch (e) {}

    return () => {
      if (ws) ws.close();
    };
  }, []);

  useEffect(() => {
    if (selectedDeviceId) {
      fetchSelectedDrift(selectedDeviceId);
    }
  }, [selectedDeviceId]);

  // Derived stats
  const totalDrifted = devices.filter(d => d.status === 'DRIFTED').length;
  const totalCritical = devices.reduce((sum, d) => sum + (d.critical_count || 0), 0);
  const totalHigh = devices.reduce((sum, d) => sum + (d.high_count || 0), 0);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      {/* Top Navigation */}
      <header className="border-b border-slate-800 bg-slate-900/60 backdrop-blur px-6 py-3.5 flex items-center justify-between sticky top-0 z-50">
        <div className="flex items-center space-x-3">
          <div className="p-2 bg-blue-500/10 border border-blue-500/20 rounded-lg text-blue-400">
            <Shield className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <span className="font-bold text-lg tracking-tight bg-gradient-to-r from-blue-400 to-indigo-300 bg-clip-text text-transparent">
                NetGuard
              </span>
              <span className="text-xs px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-400 border border-blue-500/20 font-medium">
                v1.0 NaC Engine
              </span>
            </div>
            <p className="text-xs text-slate-400">Continuous Network Drift Detection & Closed-Loop Remediation</p>
          </div>
        </div>

        <div className="flex items-center space-x-4">
          {/* Auto Remediate Mode Switch */}
          <div className="flex items-center space-x-2 bg-slate-900 border border-slate-800 rounded-lg px-3 py-1.5">
            <Sliders className="w-4 h-4 text-slate-400" />
            <span className="text-xs font-medium text-slate-300">
              {autoRemediate ? "Auto-Remediate (Self-Heal)" : "Safe Gate (Approval Required)"}
            </span>
            <button 
              onClick={toggleAutoRemediate}
              className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                autoRemediate ? 'bg-emerald-500' : 'bg-slate-700'
              }`}
            >
              <span 
                className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                  autoRemediate ? 'translate-x-4' : 'translate-x-0'
                }`} 
              />
            </button>
          </div>

          <button
            onClick={triggerScan}
            disabled={loading}
            className="flex items-center space-x-1.5 px-3 py-1.5 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg border border-slate-700 transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Scan Fleet</span>
          </button>

          <button
            onClick={handleReconcileAll}
            disabled={loading || totalDrifted === 0}
            className={`flex items-center space-x-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition ${
              totalDrifted > 0 
                ? 'bg-blue-600 hover:bg-blue-500 text-white shadow-lg shadow-blue-500/20' 
                : 'bg-slate-800 text-slate-500 cursor-not-allowed border border-slate-800'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reconcile All ({totalDrifted})</span>
          </button>
        </div>
      </header>

      {/* Floating Notification */}
      {notification && (
        <div className="fixed bottom-6 right-6 z-50 animate-bounce">
          <div className={`px-4 py-3 rounded-lg shadow-xl text-sm font-medium flex items-center space-x-2 border ${
            notification.type === 'success' 
              ? 'bg-emerald-950/90 border-emerald-500/50 text-emerald-200' 
              : notification.type === 'warning'
              ? 'bg-amber-950/90 border-amber-500/50 text-amber-200'
              : 'bg-blue-950/90 border-blue-500/50 text-blue-200'
          }`}>
            <span>{notification.msg}</span>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 p-6 space-y-6 max-w-7xl mx-auto w-full">
        {/* Metric Cards Row */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="bg-slate-900/80 border border-slate-800/80 p-4 rounded-xl flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-slate-400">Fleet Coverage</p>
              <h3 className="text-2xl font-bold text-white mt-1">{devices.length} Devices</h3>
              <p className="text-xs text-slate-400 mt-1">Firewall, Router, Switch</p>
            </div>
            <div className="p-3 bg-slate-800 rounded-lg text-slate-300">
              <Network className="w-6 h-6" />
            </div>
          </div>

          <div className="bg-slate-900/80 border border-slate-800/80 p-4 rounded-xl flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-slate-400">GitOps Baseline Sync</p>
              <h3 className="text-2xl font-bold text-emerald-400 mt-1">
                {devices.length > 0 ? Math.round(((devices.length - totalDrifted) / devices.length) * 100) : 100}%
              </h3>
              <p className="text-xs text-emerald-500/80 mt-1">{devices.length - totalDrifted} of {devices.length} in Sync</p>
            </div>
            <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 rounded-lg text-emerald-400">
              <CheckCircle2 className="w-6 h-6" />
            </div>
          </div>

          <div className="bg-slate-900/80 border border-slate-800/80 p-4 rounded-xl flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-slate-400">Critical Security Gaps</p>
              <h3 className={`text-2xl font-bold mt-1 ${totalCritical > 0 ? 'text-red-400' : 'text-slate-300'}`}>
                {totalCritical} Exposed
              </h3>
              <p className="text-xs text-red-400/80 mt-1">Public SSH / Forbidden VLANs</p>
            </div>
            <div className={`p-3 rounded-lg ${totalCritical > 0 ? 'bg-red-500/10 border border-red-500/20 text-red-400' : 'bg-slate-800 text-slate-400'}`}>
              <ShieldAlert className="w-6 h-6" />
            </div>
          </div>

          <div className="bg-slate-900/80 border border-slate-800/80 p-4 rounded-xl flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-slate-400">Outage Risks</p>
              <h3 className={`text-2xl font-bold mt-1 ${totalHigh > 0 ? 'text-amber-400' : 'text-slate-300'}`}>
                {totalHigh} Detected
              </h3>
              <p className="text-xs text-amber-400/80 mt-1">Dropped VLANs / Diverted Routes</p>
            </div>
            <div className={`p-3 rounded-lg ${totalHigh > 0 ? 'bg-amber-500/10 border border-amber-500/20 text-amber-400' : 'bg-slate-800 text-slate-400'}`}>
              <AlertTriangle className="w-6 h-6" />
            </div>
          </div>
        </div>

        {/* Chaos Injection Simulator Panel */}
        <div className="bg-gradient-to-r from-red-950/30 via-slate-900 to-indigo-950/30 border border-red-500/20 rounded-xl p-5 shadow-lg">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center space-x-2.5">
              <div className="p-1.5 bg-red-500/20 text-red-400 rounded-md">
                <Zap className="w-4 h-4" />
              </div>
              <h3 className="font-semibold text-sm text-slate-200">
                Drift Chaos Simulator — Test Human Errors & Rogue Out-of-Band Changes
              </h3>
            </div>
            <span className="text-xs text-slate-400">
              Click any scenario to inject manual CLI changes and watch NetGuard flag & reconcile
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
            {chaosScenarios.map((s) => (
              <button
                key={s.key}
                onClick={() => handleInjectChaos(s.key)}
                disabled={loading}
                className="text-left bg-slate-900/80 hover:bg-slate-800 border border-slate-800 hover:border-red-500/40 p-3 rounded-lg transition duration-150 flex flex-col justify-between group"
              >
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 uppercase">
                      {s.device_id}
                    </span>
                    <span className="text-xs text-red-400 opacity-0 group-hover:opacity-100 transition">Inject →</span>
                  </div>
                  <h4 className="text-xs font-semibold text-slate-200 group-hover:text-red-300 transition line-clamp-1">
                    {s.title}
                  </h4>
                  <p className="text-[11px] text-slate-400 mt-1 line-clamp-2">
                    {s.description}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Device Fleet & Detailed Inspection Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Column: Device Cards (4 Cols) */}
          <div className="lg:col-span-4 space-y-3">
            <div className="flex items-center justify-between px-1">
              <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider">Managed Devices</h3>
              <span className="text-xs text-slate-400">{devices.length} Total</span>
            </div>

            {devices.map((dev) => {
              const isSelected = dev.device_id === selectedDeviceId;
              const isDrifted = dev.status === 'DRIFTED';

              return (
                <div
                  key={dev.device_id}
                  onClick={() => setSelectedDeviceId(dev.device_id)}
                  className={`p-4 rounded-xl border cursor-pointer transition ${
                    isSelected
                      ? 'bg-slate-800/90 border-blue-500 shadow-md ring-1 ring-blue-500/30'
                      : 'bg-slate-900/80 border-slate-800/80 hover:bg-slate-800/50 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-start justify-between">
                    <div className="flex items-center space-x-3">
                      <div className={`p-2.5 rounded-lg ${
                        dev.device_type === 'firewall'
                          ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                          : dev.device_type === 'router'
                          ? 'bg-purple-500/10 text-purple-400 border border-purple-500/20'
                          : 'bg-cyan-500/10 text-cyan-400 border border-cyan-500/20'
                      }`}>
                        {dev.device_type === 'firewall' ? <Lock className="w-5 h-5" /> : dev.device_type === 'router' ? <Activity className="w-5 h-5" /> : <Server className="w-5 h-5" />}
                      </div>
                      <div>
                        <h4 className="font-bold text-sm text-white">{dev.hostname}</h4>
                        <p className="text-xs text-slate-400 capitalize">{dev.device_type} • ID: {dev.device_id}</p>
                      </div>
                    </div>

                    <div className="flex flex-col items-end">
                      <span className={`text-xs px-2.5 py-0.5 rounded-full font-semibold border ${
                        isDrifted
                          ? 'bg-red-500/10 text-red-400 border-red-500/30'
                          : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                      }`}>
                        {isDrifted ? 'DRIFTED' : 'SYNCED'}
                      </span>
                    </div>
                  </div>

                  <div className="mt-3 pt-3 border-t border-slate-800/60 flex items-center justify-between text-xs">
                    <div className="flex items-center space-x-2 text-slate-400">
                      {isDrifted ? (
                        <span className="text-red-400 font-medium">
                          {dev.total_drifts} drift{dev.total_drifts > 1 ? 's' : ''} ({dev.critical_count} critical)
                        </span>
                      ) : (
                        <span className="text-emerald-400 flex items-center space-x-1">
                          <Check className="w-3.5 h-3.5" />
                          <span>Compliant with Git</span>
                        </span>
                      )}
                    </div>
                    <span className="text-slate-400 font-mono text-[11px]">
                      {new Date(dev.scanned_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Right Column: Detailed Drift & Semantic Inspection (8 Cols) */}
          <div className="lg:col-span-8 space-y-4">
            {selectedDriftReport ? (
              <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-lg">
                {/* Inspection Header */}
                <div className="px-5 py-4 border-b border-slate-800 bg-slate-900/90 flex items-center justify-between">
                  <div className="flex items-center space-x-3">
                    <span className="font-bold text-base text-white">{selectedDriftReport.hostname}</span>
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium border ${
                      selectedDriftReport.status === 'DRIFTED'
                        ? 'bg-red-500/10 text-red-400 border-red-500/30'
                        : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                    }`}>
                      {selectedDriftReport.status}
                    </span>
                  </div>

                  <div className="flex items-center space-x-2">
                    <div className="bg-slate-800 rounded-lg p-0.5 flex border border-slate-700">
                      <button
                        onClick={() => setDiffViewMode('semantic')}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md transition ${
                          diffViewMode === 'semantic' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        Semantic Discrepancies
                      </button>
                      <button
                        onClick={() => setDiffViewMode('yaml')}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md transition ${
                          diffViewMode === 'yaml' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        Side-by-Side YAML Diff
                      </button>
                    </div>

                    {selectedDriftReport.status === 'DRIFTED' && (
                      <button
                        onClick={() => handleReconcile(selectedDriftReport.device_id)}
                        disabled={loading}
                        className="flex items-center space-x-1.5 px-3 py-1.5 text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg transition shadow-md shadow-emerald-600/20"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Enforce Git Baseline</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Inspection Body */}
                <div className="p-5">
                  {diffViewMode === 'semantic' ? (
                    <div>
                      {selectedDriftReport.drifts.length === 0 ? (
                        <div className="text-center py-12 space-y-3">
                          <div className="w-12 h-12 bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 rounded-full flex items-center justify-center mx-auto">
                            <ShieldCheck className="w-6 h-6" />
                          </div>
                          <h4 className="font-semibold text-slate-200">Device is 100% In Sync</h4>
                          <p className="text-xs text-slate-400 max-w-md mx-auto">
                            The running configuration on {selectedDriftReport.hostname} matches the GitOps Source of Truth declarations with zero security or outage policy violations.
                          </p>
                        </div>
                      ) : (
                        <div className="space-y-4">
                          <div className="flex items-center justify-between text-xs text-slate-400 px-1">
                            <span>Detected Discrepancies ({selectedDriftReport.drifts.length})</span>
                            <span>Ordered by Severity</span>
                          </div>

                          {selectedDriftReport.drifts.map((drift) => {
                            const isCritical = drift.severity === 'CRITICAL';
                            const isHigh = drift.severity === 'HIGH';

                            return (
                              <div
                                key={drift.id}
                                className={`p-4 rounded-xl border transition ${
                                  isCritical
                                    ? 'bg-red-950/20 border-red-500/40'
                                    : isHigh
                                    ? 'bg-amber-950/20 border-amber-500/40'
                                    : 'bg-slate-800/40 border-slate-700/60'
                                }`}
                              >
                                <div className="flex items-start justify-between">
                                  <div className="flex items-center space-x-2">
                                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded border uppercase ${
                                      isCritical
                                        ? 'bg-red-500/20 text-red-300 border-red-500/30'
                                        : isHigh
                                        ? 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                                        : 'bg-blue-500/20 text-blue-300 border-blue-500/30'
                                    }`}>
                                      {drift.severity}
                                    </span>
                                    <span className="text-xs font-mono text-slate-400">{drift.id}</span>
                                    <span className="text-xs text-slate-400">• {drift.component} ({drift.change_type})</span>
                                  </div>
                                </div>

                                <h4 className="font-semibold text-sm text-slate-100 mt-2">
                                  {drift.summary}
                                </h4>

                                <p className="text-xs text-slate-300 mt-1">
                                  {drift.detail}
                                </p>

                                {drift.security_impact && (
                                  <div className={`mt-2.5 p-2 rounded-lg text-xs flex items-start space-x-2 ${
                                    isCritical
                                      ? 'bg-red-500/10 text-red-200 border border-red-500/20'
                                      : 'bg-amber-500/10 text-amber-200 border border-amber-500/20'
                                  }`}>
                                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                                    <span><strong>Impact:</strong> {drift.security_impact}</span>
                                  </div>
                                )}

                                {drift.remediation_command && (
                                  <div className="mt-2.5 bg-slate-950 border border-slate-800 rounded-lg p-2.5 font-mono text-xs text-emerald-400 flex items-center justify-between">
                                    <div className="flex items-center space-x-2 truncate">
                                      <Terminal className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                      <span className="truncate">{drift.remediation_command}</span>
                                    </div>
                                    <span className="text-[10px] text-slate-400 uppercase font-sans">Suggested Remediation</span>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ) : (
                    /* Side-by-Side YAML Diff View */
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-xs font-bold text-emerald-400 flex items-center space-x-1">
                            <GitBranch className="w-3.5 h-3.5" />
                            <span>Desired State (Git Source of Truth)</span>
                          </span>
                        </div>
                        <pre className="p-3 bg-slate-950 border border-slate-800 rounded-lg font-mono text-[11px] text-slate-300 overflow-auto max-h-[420px] leading-relaxed">
                          {selectedDriftReport.raw_desired_yaml}
                        </pre>
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-xs font-bold text-red-400 flex items-center space-x-1">
                            <Activity className="w-3.5 h-3.5" />
                            <span>Running State (Live Network Device)</span>
                          </span>
                        </div>
                        <pre className="p-3 bg-slate-950 border border-slate-800 rounded-lg font-mono text-[11px] text-slate-300 overflow-auto max-h-[420px] leading-relaxed">
                          {selectedDriftReport.raw_running_yaml}
                        </pre>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-12 text-center text-slate-400">
                Select a device on the left to inspect configuration drift.
              </div>
            )}

            {/* Audit Log & Incident Trail */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center space-x-2">
                  <History className="w-4 h-4 text-blue-400" />
                  <h3 className="font-semibold text-sm text-slate-200">Incident & Audit Trail</h3>
                </div>
                <span className="text-xs text-slate-400">Real-time ledger of drift events & remediations</span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-slate-300">
                  <thead className="bg-slate-950/60 text-slate-400 uppercase text-[10px] tracking-wider border-b border-slate-800">
                    <tr>
                      <th className="py-2 px-3">Timestamp</th>
                      <th className="py-2 px-3">Event Type</th>
                      <th className="py-2 px-3">Device</th>
                      <th className="py-2 px-3">Severity</th>
                      <th className="py-2 px-3">Actor</th>
                      <th className="py-2 px-3">Summary</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 font-mono text-[11px]">
                    {auditEvents.slice(0, 8).map((evt) => (
                      <tr key={evt.id} className="hover:bg-slate-800/30 transition">
                        <td className="py-2 px-3 text-slate-400 whitespace-nowrap">
                          {new Date(evt.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                        </td>
                        <td className="py-2 px-3 whitespace-nowrap">
                          <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 font-semibold text-[10px]">
                            {evt.event_type}
                          </span>
                        </td>
                        <td className="py-2 px-3 font-bold text-slate-200">{evt.device_id}</td>
                        <td className="py-2 px-3">
                          <span className={`font-bold ${
                            evt.severity === 'CRITICAL' ? 'text-red-400' : evt.severity === 'HIGH' ? 'text-amber-400' : 'text-blue-400'
                          }`}>
                            {evt.severity}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-slate-400">{evt.actor}</td>
                        <td className="py-2 px-3 font-sans text-slate-300 truncate max-w-xs">{evt.summary}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
