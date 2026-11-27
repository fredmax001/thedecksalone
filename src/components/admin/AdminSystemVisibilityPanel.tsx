import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Database,
  Mail,
  Pause,
  Play,
  RefreshCw,
  Send,
  Server,
  ShieldAlert,
} from 'lucide-react';
import { api } from '@/lib/api';
import { toast } from 'sonner';

type SubTab = 'api' | 'diagnostics' | 'trials';

export default function AdminSystemVisibilityPanel() {
  const [subTab, setSubTab] = useState<SubTab>('api');
  const [loading, setLoading] = useState(false);

  // API Monitoring state
  const [monitoring, setMonitoring] = useState<any>(null);
  const [expandedModule, setExpandedModule] = useState<string | null>('Authentication');

  // Automated Diagnostics / Error Logs state
  const [errors, setErrors] = useState<any[]>([]);
  const [errorSummary, setErrorSummary] = useState<any>(null);
  const [errorStatusFilter, setErrorStatusFilter] = useState<string>('ALL');
  const [errorLevelFilter, setErrorLevelFilter] = useState<string>('ALL');
  const [expandedErrorId, setExpandedErrorId] = useState<string | null>(null);
  const [noteDrafts, setNoteDrafts] = useState<Record<string, { assignedTo: string; resolutionNotes: string }>>({});
  const [digestSending, setDigestSending] = useState(false);

  // Free Trial Campaign state
  const [campaign, setCampaign] = useState<any>(null);
  const [campaignBusy, setCampaignBusy] = useState(false);

  const loadMonitoring = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/admin/api-monitoring');
      setMonitoring(res.data?.data || null);
    } catch {
      toast.error('Failed to load API monitoring data');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadDiagnostics = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, string> = { limit: '50' };
      if (errorLevelFilter !== 'ALL') params.level = errorLevelFilter;
      if (errorStatusFilter !== 'ALL') params.resolutionStatus = errorStatusFilter;
      const res = await api.get('/admin/system-errors', { params });
      setErrors(res.data?.data || []);
      setErrorSummary(res.data?.summary || null);
    } catch {
      toast.error('Failed to load system diagnostics');
    } finally {
      setLoading(false);
    }
  }, [errorLevelFilter, errorStatusFilter]);

  const loadCampaign = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/admin/trial-campaign');
      setCampaign(res.data?.data || null);
    } catch {
      toast.error('Failed to load free trial campaign metrics');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (subTab === 'api') loadMonitoring();
    else if (subTab === 'diagnostics') loadDiagnostics();
    else if (subTab === 'trials') loadCampaign();
  }, [subTab, loadMonitoring, loadDiagnostics, loadCampaign]);

  const handleUpdateError = async (
    id: string,
    payload: { resolutionStatus?: string; assignedTo?: string; resolutionNotes?: string }
  ) => {
    try {
      await api.patch(`/admin/system-errors/${id}`, payload);
      toast.success('Diagnostic record updated');
      loadDiagnostics();
    } catch {
      toast.error('Could not update error record');
    }
  };

  const handleSendDigest = async () => {
    setDigestSending(true);
    try {
      const res = await api.post('/admin/system-errors/digest');
      toast.success(res.data?.message || 'Daily bug digest triggered');
    } catch {
      toast.error('Failed to trigger bug digest');
    } finally {
      setDigestSending(false);
    }
  };

  const handleToggleCampaign = async () => {
    if (!campaign) return;
    setCampaignBusy(true);
    try {
      const nextEnabled = !campaign.enabled;
      await api.patch('/admin/trial-campaign/status', { enabled: nextEnabled });
      toast.success(nextEnabled ? 'Campaign enabled' : 'Campaign paused');
      loadCampaign();
    } catch {
      toast.error('Failed to update campaign status');
    } finally {
      setCampaignBusy(false);
    }
  };

  const handleSendCampaign = async () => {
    setCampaignBusy(true);
    try {
      const res = await api.post('/admin/trial-campaign/send');
      const sent = res.data?.data?.sent ?? 0;
      toast.success(`Sent free access offer to ${sent} eligible account(s)`);
      loadCampaign();
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Failed to send campaign notifications');
    } finally {
      setCampaignBusy(false);
    }
  };

  return (
    <div className="space-y-6 text-white">
      {/* Header & Sub-navigation */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-white/[0.08] pb-4">
        <div>
          <h2 className="text-xl font-bold text-white">System Visibility & Campaigns</h2>
          <p className="text-xs text-[#999999] mt-0.5">
            Live API telemetry across all 17 modules, automated diagnostics, and free-trial campaign controls.
          </p>
        </div>
        <div className="flex items-center gap-6 border-b sm:border-b-0 border-white/[0.08]">
          {[
            { id: 'api', label: 'API Monitoring' },
            { id: 'diagnostics', label: 'Diagnostics & Errors' },
            { id: 'trials', label: 'Free Trial Campaign' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id as SubTab)}
              className={`pb-2 text-sm font-medium border-b-2 transition-colors cursor-pointer ${
                subTab === t.id
                  ? 'border-[#FFF559] text-[#FFF559]'
                  : 'border-transparent text-[#999999] hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* ════════ 1. API MONITORING ════════ */}
      {subTab === 'api' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#FFF559]">
              Platform API Overview
            </h3>
            <button
              type="button"
              onClick={loadMonitoring}
              disabled={loading}
              className="inline-flex items-center gap-1.5 text-xs text-[#CCCCCC] hover:text-[#FFF559] cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>

          {monitoring && (
            <>
              <div className="grid grid-cols-2 md:grid-cols-5 gap-4 border-t border-b border-white/[0.08] py-4">
                <div>
                  <p className="text-xs text-[#999999]">Total Endpoints</p>
                  <p className="text-2xl font-bold text-white mt-1">{monitoring.summary?.totalEndpoints ?? 0}</p>
                </div>
                <div>
                  <p className="text-xs text-[#999999]">Operational</p>
                  <p className="text-2xl font-bold text-emerald-400 mt-1">
                    {monitoring.summary?.operationalEndpoints ?? 0}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#999999]">Failed</p>
                  <p className="text-2xl font-bold text-red-400 mt-1">
                    {monitoring.summary?.failedEndpoints ?? 0}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#999999]">Avg Response</p>
                  <p className="text-2xl font-bold text-white mt-1">
                    {monitoring.summary?.avgResponseTimeMs ?? 0}ms
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#999999]">Error Rate / Auth 401-403</p>
                  <p className="text-2xl font-bold text-[#FFF559] mt-1">
                    {monitoring.summary?.errorRatePercent ?? 0}%{' '}
                    <span className="text-xs font-normal text-[#999999]">
                      ({monitoring.summary?.totalAuthFailures ?? 0} auth)
                    </span>
                  </p>
                </div>
              </div>

              {/* Infrastructure & Background Jobs */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="space-y-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-[#FFF559] flex items-center gap-1.5">
                    <Database className="w-3.5 h-3.5" />
                    Database & External Services
                  </h4>
                  <div className="divide-y divide-white/[0.08] border-t border-b border-white/[0.08]">
                    {(monitoring.externalServices || []).map((svc: any) => (
                      <div key={svc.name} className="flex items-center justify-between py-2.5 text-sm">
                        <span className="text-white">{svc.name}</span>
                        <div className="flex items-center gap-2 text-xs">
                          {svc.latencyMs !== undefined && (
                            <span className="text-[#999999]">{svc.latencyMs}ms</span>
                          )}
                          {svc.detail && <span className="text-[#999999]">{svc.detail}</span>}
                          <span
                            className={
                              svc.status === 'operational'
                                ? 'text-emerald-400 font-medium'
                                : svc.status === 'degraded'
                                ? 'text-[#FFF559] font-medium'
                                : 'text-red-400 font-medium'
                            }
                          >
                            {svc.status}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-[#FFF559] flex items-center gap-1.5">
                    <Server className="w-3.5 h-3.5" />
                    Background Jobs
                  </h4>
                  <div className="divide-y divide-white/[0.08] border-t border-b border-white/[0.08]">
                    {(monitoring.backgroundJobs || []).map((job: any) => (
                      <div key={job.name} className="flex items-center justify-between py-2.5 text-sm">
                        <span className="text-white truncate pr-3">{job.name}</span>
                        <div className="flex items-center gap-3 text-xs shrink-0">
                          <span className="font-mono text-[#999999]">{job.schedule}</span>
                          <span className="text-emerald-400 font-medium">{job.status}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* 17 API Modules Accordion */}
              <div className="space-y-2">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-[#FFF559] flex items-center gap-1.5">
                  <Activity className="w-3.5 h-3.5" />
                  API Modules (17)
                </h4>
                <div className="divide-y divide-white/[0.08] border-t border-b border-white/[0.08]">
                  {(monitoring.modules || []).map((mod: any) => {
                    const isOpen = expandedModule === mod.module;
                    return (
                      <div key={mod.module}>
                        <button
                          type="button"
                          onClick={() => setExpandedModule(isOpen ? null : mod.module)}
                          className="w-full flex items-center justify-between py-3 text-left hover:bg-white/[0.02] cursor-pointer"
                        >
                          <div className="flex items-center gap-2">
                            {isOpen ? (
                              <ChevronDown className="w-4 h-4 text-[#FFF559]" />
                            ) : (
                              <ChevronRight className="w-4 h-4 text-[#999999]" />
                            )}
                            <span className="text-sm font-medium text-white">{mod.module}</span>
                            <span className="text-xs text-[#999999]">({mod.totalEndpoints})</span>
                          </div>
                          <div className="flex items-center gap-4 text-xs">
                            <span className="text-[#999999]">{mod.totalRequests} req</span>
                            <span className="text-emerald-400">{mod.operational} ok</span>
                            {mod.failed > 0 && <span className="text-red-400">{mod.failed} failed</span>}
                          </div>
                        </button>
                        {isOpen && (
                          <div className="pl-6 pb-3 overflow-x-auto">
                            <table className="w-full text-left text-xs">
                              <thead>
                                <tr className="text-[#999999] border-b border-white/[0.08]">
                                  <th className="py-1.5 pr-3">Method</th>
                                  <th className="py-1.5 pr-3">Route</th>
                                  <th className="py-1.5 pr-3">Health</th>
                                  <th className="py-1.5 pr-3">Requests</th>
                                  <th className="py-1.5 pr-3">Avg / Max</th>
                                  <th className="py-1.5 pr-3">Last Status</th>
                                  <th className="py-1.5">Error Rate</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-white/[0.05]">
                                {(mod.endpoints || []).map((ep: any) => (
                                  <tr key={ep.key}>
                                    <td className="py-2 pr-3 font-mono text-[#FFF559]">{ep.method}</td>
                                    <td className="py-2 pr-3 font-mono text-white">{ep.route}</td>
                                    <td className="py-2 pr-3">
                                      <span
                                        className={
                                          ep.health === 'operational'
                                            ? 'text-emerald-400'
                                            : ep.health === 'degraded'
                                            ? 'text-[#FFF559]'
                                            : 'text-red-400'
                                        }
                                      >
                                        {ep.health}
                                      </span>
                                    </td>
                                    <td className="py-2 pr-3 text-[#CCCCCC]">{ep.totalRequests}</td>
                                    <td className="py-2 pr-3 text-[#CCCCCC]">
                                      {ep.avgResponseTimeMs}ms / {ep.maxResponseTimeMs}ms
                                    </td>
                                    <td className="py-2 pr-3 font-mono text-[#CCCCCC]">
                                      {ep.lastStatusCode ?? '—'}
                                    </td>
                                    <td className="py-2 text-[#CCCCCC]">{ep.errorRatePercent}%</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* ════════ 2. AUTOMATED DIAGNOSTICS & BUG REPORTS ════════ */}
      {subTab === 'diagnostics' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <select
                value={errorLevelFilter}
                onChange={(e) => setErrorLevelFilter(e.target.value)}
                className="bg-[#111111] border border-white/15 rounded-lg px-3 py-1.5 text-xs text-white"
              >
                <option value="ALL">All Levels</option>
                <option value="CRITICAL">Critical</option>
                <option value="ERROR">Error</option>
                <option value="WARN">Warning</option>
              </select>
              <select
                value={errorStatusFilter}
                onChange={(e) => setErrorStatusFilter(e.target.value)}
                className="bg-[#111111] border border-white/15 rounded-lg px-3 py-1.5 text-xs text-white"
              >
                <option value="ALL">All Statuses</option>
                <option value="OPEN">Open</option>
                <option value="ACKNOWLEDGED">Acknowledged</option>
                <option value="IN_PROGRESS">In Progress</option>
                <option value="RESOLVED">Resolved</option>
              </select>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleSendDigest}
                disabled={digestSending}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-white/15 text-xs text-white hover:border-[#FFF559] cursor-pointer"
              >
                <Mail className="w-3.5 h-3.5" />
                {digestSending ? 'Sending...' : 'Send Bug Digest Email'}
              </button>
              <button
                type="button"
                onClick={loadDiagnostics}
                className="inline-flex items-center gap-1.5 text-xs text-[#CCCCCC] hover:text-[#FFF559] cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>
          </div>

          {errorSummary && (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 border-t border-b border-white/[0.08] py-4">
              <div>
                <p className="text-xs text-[#999999]">New (24h)</p>
                <p className="text-xl font-bold text-white mt-1">{errorSummary.new24h}</p>
              </div>
              <div>
                <p className="text-xs text-[#999999]">Critical Open</p>
                <p className="text-xl font-bold text-red-400 mt-1">{errorSummary.critical}</p>
              </div>
              <div>
                <p className="text-xs text-[#999999]">Warnings</p>
                <p className="text-xl font-bold text-[#FFF559] mt-1">{errorSummary.warnings}</p>
              </div>
              <div>
                <p className="text-xs text-[#999999]">Open Issues</p>
                <p className="text-xl font-bold text-white mt-1">{errorSummary.open}</p>
              </div>
              <div>
                <p className="text-xs text-[#999999]">Resolved</p>
                <p className="text-xl font-bold text-emerald-400 mt-1">{errorSummary.resolved}</p>
              </div>
            </div>
          )}

          {errors.length === 0 ? (
            <p className="text-sm text-[#999999] py-8 text-center">No diagnostic error entries match your filters.</p>
          ) : (
            <div className="divide-y divide-white/[0.08] border-t border-b border-white/[0.08]">
              {errors.map((err) => {
                const isOpen = expandedErrorId === err.id;
                const draft = noteDrafts[err.id] || {
                  assignedTo: err.assignedTo || '',
                  resolutionNotes: err.resolutionNotes || '',
                };
                return (
                  <div key={err.id} className="py-3.5 space-y-2">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setExpandedErrorId(isOpen ? null : err.id)}
                        className="flex items-start gap-2.5 text-left cursor-pointer min-w-0 flex-1"
                      >
                        {err.level === 'CRITICAL' ? (
                          <ShieldAlert className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                        ) : (
                          <AlertTriangle className="w-4 h-4 text-[#FFF559] shrink-0 mt-0.5" />
                        )}
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-white font-mono truncate">
                            {err.method ? `${err.method} ` : ''}
                            {err.path || err.source}
                          </p>
                          <p className="text-xs text-[#CCCCCC] mt-0.5 break-all">{err.message}</p>
                          <p className="text-[11px] text-[#999999] mt-1">
                            Frequency: {err.frequency || 1} · First:{' '}
                            {new Date(err.firstOccurrence || err.createdAt).toLocaleString()} · Last:{' '}
                            {new Date(err.lastOccurrence || err.createdAt).toLocaleString()}
                          </p>
                        </div>
                      </button>

                      <div className="flex items-center gap-2 shrink-0 text-xs">
                        <span
                          className={
                            err.resolutionStatus === 'RESOLVED'
                              ? 'text-emerald-400 font-medium'
                              : err.resolutionStatus === 'ACKNOWLEDGED' || err.resolutionStatus === 'IN_PROGRESS'
                              ? 'text-[#FFF559] font-medium'
                              : 'text-red-400 font-medium'
                          }
                        >
                          {err.resolutionStatus || 'OPEN'}
                        </span>
                        {err.resolutionStatus !== 'ACKNOWLEDGED' && err.resolutionStatus !== 'RESOLVED' && (
                          <button
                            type="button"
                            onClick={() => handleUpdateError(err.id, { resolutionStatus: 'ACKNOWLEDGED' })}
                            className="px-2.5 py-1 rounded-full border border-white/15 hover:border-[#FFF559] text-white cursor-pointer"
                          >
                            Acknowledge
                          </button>
                        )}
                        {err.resolutionStatus !== 'RESOLVED' && (
                          <button
                            type="button"
                            onClick={() => handleUpdateError(err.id, { resolutionStatus: 'RESOLVED' })}
                            className="px-2.5 py-1 rounded-full bg-[#FFF559] text-black font-semibold cursor-pointer"
                          >
                            Resolve
                          </button>
                        )}
                      </div>
                    </div>

                    {isOpen && (
                      <div className="pl-6 pt-2 space-y-3">
                        {err.stackTrace && (
                          <pre className="p-3 bg-[#0A0A0A] border border-white/[0.08] rounded-lg text-[11px] text-[#CCCCCC] overflow-x-auto whitespace-pre-wrap font-mono">
                            {err.stackTrace}
                          </pre>
                        )}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <input
                            type="text"
                            placeholder="Assigned developer (name or email)"
                            value={draft.assignedTo}
                            onChange={(e) =>
                              setNoteDrafts((prev) => ({
                                ...prev,
                                [err.id]: { ...draft, assignedTo: e.target.value },
                              }))
                            }
                            className="bg-[#111111] border border-white/15 rounded-lg px-3 py-2 text-xs text-white"
                          />
                          <input
                            type="text"
                            placeholder="Resolution notes"
                            value={draft.resolutionNotes}
                            onChange={(e) =>
                              setNoteDrafts((prev) => ({
                                ...prev,
                                [err.id]: { ...draft, resolutionNotes: e.target.value },
                              }))
                            }
                            className="bg-[#111111] border border-white/15 rounded-lg px-3 py-2 text-xs text-white"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateError(err.id, {
                              assignedTo: draft.assignedTo || undefined,
                              resolutionNotes: draft.resolutionNotes || undefined,
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-white/20 text-xs text-white hover:border-[#FFF559] cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Save Assignment & Notes
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ════════ 3. EXISTING USERS FREE TRIAL CAMPAIGN ════════ */}
      {subTab === 'trials' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-white">Existing Users Free Trial Campaign</h3>
              <p className="text-xs text-[#999999]">
                Listeners & Event Organizers receive 1 calendar month; existing DJ 14-day policy is preserved unchanged.
              </p>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                disabled={campaignBusy || !campaign}
                onClick={handleToggleCampaign}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-white/20 text-xs font-medium text-white hover:border-[#FFF559] cursor-pointer"
              >
                {campaign?.enabled ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                {campaign?.enabled ? 'Pause Campaign' : 'Resume Campaign'}
              </button>
              <button
                type="button"
                disabled={campaignBusy || !campaign?.enabled}
                onClick={handleSendCampaign}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#FFF559] text-black text-xs font-bold disabled:opacity-50 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                Send Offer to Eligible Users
              </button>
            </div>
          </div>

          {campaign && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-6 gap-4 border-t border-b border-white/[0.08] py-4">
                <div>
                  <p className="text-xs text-[#999999]">Status</p>
                  <p className={`text-lg font-bold mt-1 ${campaign.enabled ? 'text-emerald-400' : 'text-[#FFF559]'}`}>
                    {campaign.enabled ? 'Active' : 'Paused'}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#999999]">Eligible Users</p>
                  <p className="text-lg font-bold text-white mt-1">{campaign.metrics?.eligibleCount ?? 0}</p>
                </div>
                <div>
                  <p className="text-xs text-[#999999]">Notified</p>
                  <p className="text-lg font-bold text-white mt-1">{campaign.metrics?.notifiedCount ?? 0}</p>
                </div>
                <div>
                  <p className="text-xs text-[#999999]">Activated</p>
                  <p className="text-lg font-bold text-[#FFF559] mt-1">{campaign.metrics?.activatedCount ?? 0}</p>
                </div>
                <div>
                  <p className="text-xs text-[#999999]">Unclaimed</p>
                  <p className="text-lg font-bold text-white mt-1">{campaign.metrics?.unclaimedCount ?? 0}</p>
                </div>
                <div>
                  <p className="text-xs text-[#999999]">Active Trials</p>
                  <p className="text-lg font-bold text-emerald-400 mt-1">{campaign.metrics?.activeTrialsCount ?? 0}</p>
                </div>
              </div>

              <div className="space-y-2">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-[#FFF559]">
                  Eligible Existing Accounts ({campaign.eligibleUsers?.length || 0})
                </h4>
                <div className="overflow-x-auto border-t border-b border-white/[0.08]">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="text-[#999999] border-b border-white/[0.08]">
                        <th className="py-2 pr-3">Account</th>
                        <th className="py-2 pr-3">Category</th>
                        <th className="py-2 pr-3">Offer</th>
                        <th className="py-2 pr-3">Promo Sent</th>
                        <th className="py-2">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.05]">
                      {(campaign.eligibleUsers || []).slice(0, 25).map((u: any) => (
                        <tr key={u.id}>
                          <td className="py-2 pr-3 text-white">
                            {u.name} <span className="text-[#999999]">({u.email})</span>
                          </td>
                          <td className="py-2 pr-3 text-[#CCCCCC]">{u.category}</td>
                          <td className="py-2 pr-3 text-[#FFF559]">{u.offerDuration}</td>
                          <td className="py-2 pr-3 text-[#999999]">
                            {u.trialPromoNotifiedAt ? new Date(u.trialPromoNotifiedAt).toLocaleDateString() : 'Not sent'}
                          </td>
                          <td className="py-2 text-[#CCCCCC]">{u.trialStatus}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
