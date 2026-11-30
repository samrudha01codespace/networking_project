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
  ArrowRight, 
  Sliders, 
  Activity, 
  Terminal, 
  RotateCcw,
  GitBranch,
  History,
  Radio,
  Flame,
  Check,
  Cpu,
  Layers
} from 'lucide-react';

import SpotlightCard from './components/reactbits/SpotlightCard';
import DecryptedText from './components/reactbits/DecryptedText';
import ShinyText from './components/reactbits/ShinyText';
import CountUp from './components/reactbits/CountUp';
import GridBackground from './components/reactbits/GridBackground';
import BorderBeam from './components/reactbits/BorderBeam';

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
          nextVal ? "Self-Healing (Auto-Reconcile) Activated" : "Safe Mode (1-Click Approval) Activated",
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
        showNotification(`Device ${deviceId} restored to Git baseline`, "success");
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
        showNotification("All devices reconciled to Git Source of Truth", "success");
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
        showNotification(`Human Error Injected: ${data.injection.message}`, "warning");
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

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws/events`;
    let ws;
    try {
      ws = new WebSocket(wsUrl);
      ws.onmessage = () => {
        fetchFleet();
        fetchAudit();
        if (selectedDeviceId) fetchSelectedDrift(selectedDeviceId);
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

  const totalDrifted = devices.filter(d => d.status === 'DRIFTED').length;
  const totalCritical = devices.reduce((sum, d) => sum + (d.critical_count || 0), 0);
  const totalHigh = devices.reduce((sum, d) => sum + (d.high_count || 0), 0);

  return (
    <GridBackground>
      {/* Top Header */}
      <header className="border-b border-zinc-800/80 bg-zinc-950/70 backdrop-blur-md px-6 py-3.5 sticky top-0 z-50">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div className="flex items-center space-x-3.5">
            <div className="relative p-2 bg-gradient-to-br from-cyan-500/10 to-blue-600/20 border border-cyan-500/30 rounded-lg text-cyan-400 shadow-[0_0_15px_rgba(6,182,212,0.15)]">
              <Shield className="w-5 h-5" />
              <div className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-cyan-400 animate-ping" />
            </div>

            <div>
              <div className="flex items-center space-x-2">
                <h1 className="font-bold text-base tracking-wider text-white">
                  <ShinyText text="NETGUARD" speed={3.5} className="font-extrabold tracking-widest text-white text-base" />
                </h1>
                <span className="text-[10px] font-mono tracking-wider px-2 py-0.5 rounded bg-zinc-800/90 text-zinc-300 border border-zinc-700/60 uppercase">
                  NaC GitOps v1.0
                </span>
                <div className="flex items-center space-x-1.5 px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-[11px] font-mono">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  <span>ONLINE</span>
                </div>
              </div>
              <p className="text-[11px] font-mono text-zinc-400 mt-0.5">
                <DecryptedText 
                  text="CONTINUOUS DRIFT GOVERNANCE & CLOSED-LOOP REMEDIATION" 
                  speed={25}
                  maxIterations={12}
                  className="text-zinc-400 tracking-wide text-[11px]" 
                />
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-3">
            {/* Auto-Remediation Toggle */}
            <div className="flex items-center space-x-2.5 bg-zinc-900/90 border border-zinc-800 px-3 py-1.5 rounded-lg text-xs">
              <Sliders className="w-3.5 h-3.5 text-zinc-400" />
              <span className="font-mono text-zinc-300 text-[11px]">
                {autoRemediate ? "SELF-HEALING (ON)" : "SAFE GATE (APPROVAL)"}
              </span>
              <button 
                onClick={toggleAutoRemediate}
                title="Toggle Auto-Remediation Mode"
                className={`relative inline-flex h-4 w-8 shrink-0 cursor-pointer rounded-full border border-transparent transition-colors duration-200 focus:outline-none ${
                  autoRemediate ? 'bg-cyan-500 shadow-[0_0_10px_rgba(6,182,212,0.4)]' : 'bg-zinc-800'
                }`}
              >
                <span 
                  className={`pointer-events-none inline-block h-3 w-3 transform rounded-full bg-white shadow ring-0 transition duration-200 ${
                    autoRemediate ? 'translate-x-4' : 'translate-x-0.5'
                  }`} 
                />
              </button>
            </div>

            <button
              onClick={triggerScan}
              disabled={loading}
              className="flex items-center space-x-1.5 px-3 py-1.5 text-xs font-mono bg-zinc-900 hover:bg-zinc-800 text-zinc-200 rounded-lg border border-zinc-700/80 transition shadow-sm active:scale-95"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-cyan-400' : 'text-zinc-400'}`} />
              <span>SCAN FLEET</span>
            </button>

            <button
              onClick={handleReconcileAll}
              disabled={loading || totalDrifted === 0}
              className={`flex items-center space-x-1.5 px-3.5 py-1.5 text-xs font-mono font-semibold rounded-lg transition active:scale-95 ${
                totalDrifted > 0 
                  ? 'bg-cyan-600 hover:bg-cyan-500 text-white shadow-[0_0_15px_rgba(6,182,212,0.3)] border border-cyan-400/30' 
                  : 'bg-zinc-900 text-zinc-600 cursor-not-allowed border border-zinc-800'
              }`}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>RECONCILE ALL ({totalDrifted})</span>
            </button>
          </div>
        </div>
      </header>

      {/* Floating Notification */}
      {notification && (
        <div className="fixed bottom-6 right-6 z-50 transition-all duration-300">
          <div className={`px-4 py-3 rounded-lg shadow-2xl text-xs font-mono flex items-center space-x-2.5 border backdrop-blur-md ${
            notification.type === 'success' 
              ? 'bg-emerald-950/90 border-emerald-500/60 text-emerald-300 shadow-[0_0_20px_rgba(16,185,129,0.2)]' 
              : notification.type === 'warning'
              ? 'bg-amber-950/90 border-amber-500/60 text-amber-300 shadow-[0_0_20px_rgba(245,158,11,0.2)]'
              : 'bg-cyan-950/90 border-cyan-500/60 text-cyan-300 shadow-[0_0_20px_rgba(6,182,212,0.2)]'
          }`}>
            <span className="w-2 h-2 rounded-full bg-current animate-pulse" />
            <span>{notification.msg}</span>
          </div>
        </div>
      )}

      {/* Main Container */}
      <main className="max-w-7xl mx-auto px-6 py-6 space-y-6 w-full">
        {/* Metric Cards Row with SpotlightCard */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <SpotlightCard
            className="p-4"
            spotlightColor="rgba(6, 182, 212, 0.12)"
            borderColor="rgba(6, 182, 212, 0.4)"
          >
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[11px] font-mono tracking-wider text-zinc-400 uppercase">Fleet Inventory</p>
                <h3 className="text-2xl font-bold text-white mt-1">
                  <CountUp to={devices.length} suffix=" Nodes" />
                </h3>
                <p className="text-[11px] text-zinc-500 mt-1 font-mono">Firewall, Router, Switch</p>
              </div>
              <div className="p-2.5 bg-zinc-900 border border-zinc-800 rounded-lg text-cyan-400">
                <Layers className="w-5 h-5" />
              </div>
            </div>
          </SpotlightCard>

          <SpotlightCard
            className="p-4"
            spotlightColor="rgba(16, 185, 129, 0.12)"
            borderColor="rgba(16, 185, 129, 0.4)"
          >
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[11px] font-mono tracking-wider text-zinc-400 uppercase">GitOps Baseline Sync</p>
                <h3 className="text-2xl font-bold text-emerald-400 mt-1">
                  <CountUp 
                    to={devices.length > 0 ? Math.round(((devices.length - totalDrifted) / devices.length) * 100) : 100} 
                    suffix="%" 
                  />
                </h3>
                <p className="text-[11px] text-emerald-400/80 mt-1 font-mono">
                  {devices.length - totalDrifted} of {devices.length} in strict compliance
                </p>
              </div>
              <div className="p-2.5 bg-emerald-500/10 border border-emerald-500/20 rounded-lg text-emerald-400">
                <CheckCircle2 className="w-5 h-5" />
              </div>
            </div>
          </SpotlightCard>

          <SpotlightCard
            className="p-4"
            spotlightColor="rgba(239, 68, 68, 0.15)"
            borderColor={totalCritical > 0 ? "rgba(239, 68, 68, 0.6)" : "rgba(239, 68, 68, 0.3)"}
          >
            {totalCritical > 0 && <BorderBeam colorFrom="#ef4444" colorTo="#f87171" size={150} duration={6} />}
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[11px] font-mono tracking-wider text-zinc-400 uppercase">Security Gaps</p>
                <h3 className={`text-2xl font-bold mt-1 ${totalCritical > 0 ? 'text-red-400' : 'text-zinc-300'}`}>
                  <CountUp to={totalCritical} suffix=" Vulnerabilities" />
                </h3>
                <p className="text-[11px] text-red-400/80 mt-1 font-mono">Public SSH / Forbidden VLANs</p>
              </div>
              <div className={`p-2.5 rounded-lg border ${
                totalCritical > 0 
                  ? 'bg-red-500/10 border-red-500/30 text-red-400 shadow-[0_0_15px_rgba(239,68,68,0.2)]' 
                  : 'bg-zinc-900 border-zinc-800 text-zinc-400'
              }`}>
                <ShieldAlert className="w-5 h-5" />
              </div>
            </div>
          </SpotlightCard>

          <SpotlightCard
            className="p-4"
            spotlightColor="rgba(245, 158, 11, 0.15)"
            borderColor="rgba(245, 158, 11, 0.3)"
          >
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[11px] font-mono tracking-wider text-zinc-400 uppercase">Outage Risks</p>
                <h3 className={`text-2xl font-bold mt-1 ${totalHigh > 0 ? 'text-amber-400' : 'text-zinc-300'}`}>
                  <CountUp to={totalHigh} suffix=" Critical Paths" />
                </h3>
                <p className="text-[11px] text-amber-400/80 mt-1 font-mono">Dropped VLANs / Broken Routes</p>
              </div>
              <div className={`p-2.5 rounded-lg border ${
                totalHigh > 0 
                  ? 'bg-amber-500/10 border-amber-500/30 text-amber-400' 
                  : 'bg-zinc-900 border-zinc-800 text-zinc-400'
              }`}>
                <AlertTriangle className="w-5 h-5" />
              </div>
            </div>
          </SpotlightCard>
        </div>

        {/* Chaos Engineering Testbed with SpotlightCard */}
        <SpotlightCard
          className="p-5 border-zinc-800/90"
          spotlightColor="rgba(239, 68, 68, 0.08)"
          borderColor="rgba(239, 68, 68, 0.3)"
        >
          <div className="flex items-center justify-between mb-3.5">
            <div className="flex items-center space-x-2.5">
              <div className="p-1.5 bg-red-500/10 border border-red-500/20 text-red-400 rounded-md">
                <Flame className="w-4 h-4" />
              </div>
              <div>
                <h3 className="font-mono font-bold text-xs text-zinc-200 tracking-wider uppercase">
                  FAULT INJECTION DECK — SIMULATE ROGUE HUMAN ERRORS
                </h3>
                <p className="text-[11px] text-zinc-400 mt-0.5">
                  Inject unauthorized manual updates to verify instant drift alerting, policy enforcement, and self-healing.
                </p>
              </div>
            </div>
            <span className="text-[11px] font-mono text-zinc-400 bg-zinc-900 px-2.5 py-1 rounded border border-zinc-800">
              5 LAB SCENARIOS
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
            {chaosScenarios.map((s) => (
              <button
                key={s.key}
                onClick={() => handleInjectChaos(s.key)}
                disabled={loading}
                className="text-left bg-zinc-900/60 hover:bg-zinc-850 border border-zinc-800/80 hover:border-red-500/40 p-3 rounded-lg transition-all duration-150 flex flex-col justify-between group active:scale-[0.98] cursor-pointer"
              >
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-zinc-800 text-cyan-300 uppercase border border-zinc-700/50">
                      {s.device_id}
                    </span>
                    <span className="text-[11px] font-mono text-red-400 opacity-0 group-hover:opacity-100 transition-opacity">
                      INJECT ⚡
                    </span>
                  </div>
                  <h4 className="text-xs font-semibold text-zinc-200 group-hover:text-red-300 transition-colors line-clamp-1">
                    {s.title}
                  </h4>
                  <p className="text-[11px] text-zinc-400 mt-1 line-clamp-2 leading-relaxed">
                    {s.description}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </SpotlightCard>

        {/* Main Fleet & Detailed Inspection Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Column: Device Nodes List (4 Cols) */}
          <div className="lg:col-span-4 space-y-3">
            <div className="flex items-center justify-between px-1">
              <h3 className="text-[11px] font-mono font-bold text-zinc-400 uppercase tracking-widest">
                INFRASTRUCTURE NODES
              </h3>
              <span className="text-[11px] font-mono text-zinc-400">
                {devices.length} MANAGED
              </span>
            </div>

            {devices.map((dev) => {
              const isSelected = dev.device_id === selectedDeviceId;
              const isDrifted = dev.status === 'DRIFTED';

              return (
                <div
                  key={dev.device_id}
                  onClick={() => setSelectedDeviceId(dev.device_id)}
                  className={`p-4 rounded-xl border cursor-pointer transition-all duration-200 relative overflow-hidden ${
                    isSelected
                      ? 'bg-zinc-900/90 border-cyan-500/60 shadow-[0_0_20px_rgba(6,182,212,0.15)] ring-1 ring-cyan-500/30'
                      : 'bg-zinc-950/60 border-zinc-850 hover:bg-zinc-900/40 hover:border-zinc-750'
                  }`}
                >
                  {isSelected && isDrifted && (
                    <BorderBeam colorFrom="#ef4444" colorTo="#f97316" size={120} duration={5} />
                  )}

                  <div className="flex items-start justify-between">
                    <div className="flex items-center space-x-3">
                      <div className={`p-2.5 rounded-lg border ${
                        dev.device_type === 'firewall'
                          ? 'bg-amber-500/10 text-amber-400 border-amber-500/20'
                          : dev.device_type === 'router'
                          ? 'bg-purple-500/10 text-purple-400 border-purple-500/20'
                          : 'bg-cyan-500/10 text-cyan-400 border-cyan-500/20'
                      }`}>
                        {dev.device_type === 'firewall' ? <Lock className="w-4 h-4" /> : dev.device_type === 'router' ? <Activity className="w-4 h-4" /> : <Server className="w-4 h-4" />}
                      </div>
                      <div>
                        <h4 className="font-bold text-sm text-white font-mono">{dev.hostname}</h4>
                        <p className="text-[11px] text-zinc-400 uppercase font-mono">{dev.device_type} • {dev.device_id}</p>
                      </div>
                    </div>

                    <div className="flex flex-col items-end">
                      <span className={`text-[10px] font-mono px-2 py-0.5 rounded-full font-bold border tracking-wider ${
                        isDrifted
                          ? 'bg-red-500/10 text-red-400 border-red-500/30 shadow-[0_0_10px_rgba(239,68,68,0.2)]'
                          : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                      }`}>
                        {isDrifted ? 'DRIFTED' : 'IN_SYNC'}
                      </span>
                    </div>
                  </div>

                  <div className="mt-3 pt-3 border-t border-zinc-800/60 flex items-center justify-between text-xs font-mono">
                    <div className="flex items-center space-x-2 text-zinc-400">
                      {isDrifted ? (
                        <span className="text-red-400 font-semibold text-[11px] flex items-center space-x-1">
                          <AlertTriangle className="w-3 h-3" />
                          <span>{dev.total_drifts} drift{dev.total_drifts > 1 ? 's' : ''} ({dev.critical_count} crit)</span>
                        </span>
                      ) : (
                        <span className="text-emerald-400/90 text-[11px] flex items-center space-x-1">
                          <Check className="w-3 h-3" />
                          <span>GitOps Baseline Match</span>
                        </span>
                      )}
                    </div>
                    <span className="text-zinc-400 text-[10px]">
                      {new Date(dev.scanned_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Right Column: Detailed Discrepancies & Diff Inspection (8 Cols) */}
          <div className="lg:col-span-8 space-y-4">
            {selectedDriftReport ? (
              <div className="bg-zinc-950/80 border border-zinc-800 rounded-xl overflow-hidden shadow-xl">
                {/* Header bar */}
                <div className="px-5 py-3.5 border-b border-zinc-800/90 bg-zinc-900/60 flex items-center justify-between">
                  <div className="flex items-center space-x-3">
                    <span className="font-mono font-bold text-sm text-white">{selectedDriftReport.hostname}</span>
                    <span className={`text-[10px] font-mono px-2 py-0.5 rounded-full font-bold border tracking-wider ${
                      selectedDriftReport.status === 'DRIFTED'
                        ? 'bg-red-500/10 text-red-400 border-red-500/30'
                        : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                    }`}>
                      {selectedDriftReport.status}
                    </span>
                  </div>

                  <div className="flex items-center space-x-2.5">
                    <div className="bg-zinc-900 rounded-lg p-0.5 flex border border-zinc-800">
                      <button
                        onClick={() => setDiffViewMode('semantic')}
                        className={`px-3 py-1 text-xs font-mono rounded-md transition ${
                          diffViewMode === 'semantic' ? 'bg-cyan-600 text-white font-semibold' : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        SEMANTIC RISKS
                      </button>
                      <button
                        onClick={() => setDiffViewMode('yaml')}
                        className={`px-3 py-1 text-xs font-mono rounded-md transition ${
                          diffViewMode === 'yaml' ? 'bg-cyan-600 text-white font-semibold' : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        SIDE-BY-SIDE DIFF
                      </button>
                    </div>

                    {selectedDriftReport.status === 'DRIFTED' && (
                      <button
                        onClick={() => handleReconcile(selectedDriftReport.device_id)}
                        disabled={loading}
                        className="flex items-center space-x-1.5 px-3 py-1 text-xs font-mono font-bold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg transition shadow-[0_0_15px_rgba(16,185,129,0.25)] border border-emerald-400/30 active:scale-95 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>RECONCILE NOW</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Body */}
                <div className="p-5">
                  {diffViewMode === 'semantic' ? (
                    <div>
                      {selectedDriftReport.drifts.length === 0 ? (
                        <div className="text-center py-14 space-y-3">
                          <div className="w-12 h-12 bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 rounded-full flex items-center justify-center mx-auto shadow-[0_0_20px_rgba(16,185,129,0.15)]">
                            <ShieldCheck className="w-6 h-6" />
                          </div>
                          <h4 className="font-mono font-bold text-sm text-zinc-200 uppercase tracking-wide">
                            STATE VERIFIED — ZERO CONFIGURATION DRIFT
                          </h4>
                          <p className="text-xs text-zinc-400 max-w-md mx-auto font-mono leading-relaxed">
                            Running configuration on {selectedDriftReport.hostname} conforms strictly to version-controlled Git baselines.
                          </p>
                        </div>
                      ) : (
                        <div className="space-y-3.5">
                          <div className="flex items-center justify-between text-[11px] font-mono text-zinc-400 px-1">
                            <span>IDENTIFIED DRIFT ANOMALIES ({selectedDriftReport.drifts.length})</span>
                            <span>POLICY ENGINE ANALYSIS</span>
                          </div>

                          {selectedDriftReport.drifts.map((drift) => {
                            const isCritical = drift.severity === 'CRITICAL';
                            const isHigh = drift.severity === 'HIGH';

                            return (
                              <div
                                key={drift.id}
                                className={`p-4 rounded-xl border transition-all ${
                                  isCritical
                                    ? 'bg-red-950/20 border-red-500/40 shadow-[0_0_15px_rgba(239,68,68,0.08)]'
                                    : isHigh
                                    ? 'bg-amber-950/20 border-amber-500/40'
                                    : 'bg-zinc-900/40 border-zinc-800'
                                }`}
                              >
                                <div className="flex items-start justify-between">
                                  <div className="flex items-center space-x-2">
                                    <span className={`text-[9px] font-mono font-bold px-2 py-0.5 rounded border uppercase tracking-wider ${
                                      isCritical
                                        ? 'bg-red-500/20 text-red-300 border-red-500/40'
                                        : isHigh
                                        ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                                        : 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
                                    }`}>
                                      {drift.severity}
                                    </span>
                                    <span className="text-xs font-mono text-zinc-400">{drift.id}</span>
                                    <span className="text-xs font-mono text-zinc-400">• {drift.component} [{drift.change_type}]</span>
                                  </div>
                                </div>

                                <h4 className="font-semibold text-sm text-zinc-100 mt-2 font-mono">
                                  {drift.summary}
                                </h4>

                                <p className="text-xs text-zinc-300 mt-1 font-mono leading-relaxed">
                                  {drift.detail}
                                </p>

                                {drift.security_impact && (
                                  <div className={`mt-2.5 p-2.5 rounded-lg text-xs font-mono flex items-start space-x-2 border ${
                                    isCritical
                                      ? 'bg-red-500/10 text-red-200 border-red-500/30'
                                      : 'bg-amber-500/10 text-amber-200 border-amber-500/30'
                                  }`}>
                                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                                    <span><strong>RISK IMPACT:</strong> {drift.security_impact}</span>
                                  </div>
                                )}

                                {drift.remediation_command && (
                                  <div className="mt-2.5 bg-black/70 border border-zinc-800 rounded-lg p-2.5 font-mono text-xs text-cyan-300 flex items-center justify-between">
                                    <div className="flex items-center space-x-2 truncate">
                                      <Terminal className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                                      <span className="truncate">{drift.remediation_command}</span>
                                    </div>
                                    <span className="text-[9px] text-zinc-400 uppercase font-mono shrink-0 ml-2">AUTO-REMEDIATION CMD</span>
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
                          <span className="text-xs font-mono font-bold text-emerald-400 flex items-center space-x-1.5">
                            <GitBranch className="w-3.5 h-3.5" />
                            <span>GIT SOURCE OF TRUTH (DESIRED)</span>
                          </span>
                        </div>
                        <pre className="p-3 bg-black/80 border border-zinc-800 rounded-lg font-mono text-[11px] text-zinc-300 overflow-auto max-h-[420px] leading-relaxed">
                          {selectedDriftReport.raw_desired_yaml}
                        </pre>
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-xs font-mono font-bold text-red-400 flex items-center space-x-1.5">
                            <Activity className="w-3.5 h-3.5" />
                            <span>RUNNING STATE (OUT-OF-BAND LIVE)</span>
                          </span>
                        </div>
                        <pre className="p-3 bg-black/80 border border-zinc-800 rounded-lg font-mono text-[11px] text-zinc-300 overflow-auto max-h-[420px] leading-relaxed">
                          {selectedDriftReport.raw_running_yaml}
                        </pre>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="bg-zinc-950/80 border border-zinc-800 rounded-xl p-12 text-center text-zinc-400 font-mono text-xs">
                Select an infrastructure node on the left to inspect configuration drift.
              </div>
            )}

            {/* Audit Log & Incident Ledger */}
            <div className="bg-zinc-950/80 border border-zinc-800 rounded-xl p-5 shadow-lg">
              <div className="flex items-center justify-between mb-3.5">
                <div className="flex items-center space-x-2">
                  <History className="w-4 h-4 text-cyan-400" />
                  <h3 className="font-mono font-bold text-xs text-zinc-200 tracking-wider uppercase">
                    AUDIT LEDGER & DRIFT INCIDENT TIMELINE
                  </h3>
                </div>
                <span className="text-[11px] font-mono text-zinc-400">
                  REAL-TIME EVENT STREAM
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-zinc-300">
                  <thead className="bg-zinc-900/80 text-zinc-400 uppercase text-[10px] font-mono tracking-wider border-b border-zinc-800">
                    <tr>
                      <th className="py-2.5 px-3">Timestamp (UTC)</th>
                      <th className="py-2.5 px-3">Event Type</th>
                      <th className="py-2.5 px-3">Target Node</th>
                      <th className="py-2.5 px-3">Severity</th>
                      <th className="py-2.5 px-3">Actor</th>
                      <th className="py-2.5 px-3">Summary</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-850 font-mono text-[11px]">
                    {auditEvents.slice(0, 8).map((evt) => (
                      <tr key={evt.id} className="hover:bg-zinc-900/40 transition">
                        <td className="py-2.5 px-3 text-zinc-400 whitespace-nowrap">
                          {new Date(evt.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span className="px-1.5 py-0.5 rounded bg-zinc-850 text-zinc-300 font-semibold text-[10px] border border-zinc-750">
                            {evt.event_type}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-bold text-zinc-200">{evt.device_id}</td>
                        <td className="py-2.5 px-3">
                          <span className={`font-bold ${
                            evt.severity === 'CRITICAL' ? 'text-red-400' : evt.severity === 'HIGH' ? 'text-amber-400' : 'text-cyan-400'
                          }`}>
                            {evt.severity}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-zinc-400">{evt.actor}</td>
                        <td className="py-2.5 px-3 text-zinc-300 truncate max-w-xs">{evt.summary}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      </main>
    </GridBackground>
  );
}
