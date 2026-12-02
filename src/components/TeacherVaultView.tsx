import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Download,
  FileSpreadsheet,
  KeyRound,
  Loader2,
  Lock,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type {
  AmsSlot,
  FleetPublicPayload,
  JobStatus,
  PrintJobTeacher,
  PrinterStatus,
  PrinterUnit,
  TeacherJobsPayload,
} from '../types/printFleet.ts';
import {
  formatBytes,
  formatDateTimeShort,
  formatDuration,
} from '../utils/formatters.ts';
import { ScheduleView } from './ScheduleView.tsx';

interface TeacherVaultViewProps {
  token: string | null;
  onTokenChange: (token: string | null) => void;
  onPublicFleetSync: (fleet: FleetPublicPayload) => void;
}

type VaultSection = 'schedule' | 'files' | 'ams';

const MATERIAL_OPTIONS = [
  'PLA',
  'PLA+',
  'PLA-CF',
  'PETG',
  'TPU',
  'ABS',
  'ASA',
  'PA-CF',
  'PAHT-CF',
  'PC',
];

const QUICK_SWATCHES = [
  { hex: '#00AE42', name: 'Bambu Green' },
  { hex: '#FFFFFF', name: 'Jade White' },
  { hex: '#1E1E1E', name: 'Matte Charcoal' },
  { hex: '#FF6A13', name: 'Bambu Orange' },
  { hex: '#0056B8', name: 'Cobalt Blue' },
  { hex: '#C12E1F', name: 'Bambu Red' },
  { hex: '#FEC600', name: 'Sunflower Yellow' },
];

export const TeacherVaultView: React.FC<TeacherVaultViewProps> = ({
  token,
  onTokenChange,
  onPublicFleetSync,
}) => {
  const [authLoading, setAuthLoading] = useState(true);
  const [needsFirstRunSetup, setNeedsFirstRunSetup] = useState(false);
  const [usesEnvPasscode, setUsesEnvPasscode] = useState(false);

  const [passcodeInput, setPasscodeInput] = useState('');
  const [confirmPasscodeInput, setConfirmPasscodeInput] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [isAuthenticating, setIsAuthenticating] = useState(false);

  const [vaultSection, setVaultSection] = useState<VaultSection>('schedule');
  const [teacherData, setTeacherData] = useState<TeacherJobsPayload | null>(null);
  const [dataLoading, setDataLoading] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | JobStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Editable printer + 4-slot AMS drafts
  const [printerEdits, setPrinterEdits] = useState<
    Record<string, { status: PrinterStatus; amsSlots: AmsSlot[] }>
  >({});
  const [savingPrinterId, setSavingPrinterId] = useState<string | null>(null);

  const syncPublicFleet = useCallback(
    (payload: TeacherJobsPayload) => {
      onPublicFleetSync({
        printers: payload.printers,
        generatedAtIso: payload.generatedAtIso,
      });
    },
    [onPublicFleetSync]
  );

  const hydratePrinterEdits = useCallback((printers: PrinterUnit[]) => {
    const nextEdits: Record<string, { status: PrinterStatus; amsSlots: AmsSlot[] }> = {};
    for (const p of printers) {
      nextEdits[p.id] = {
        status: p.status,
        amsSlots: p.amsSlots.map((s) => ({ ...s })),
      };
    }
    setPrinterEdits(nextEdits);
  }, []);

  const fetchAuthStatus = useCallback(async () => {
    setAuthLoading(true);
    try {
      const headers: HeadersInit = token ? { Authorization: `Bearer ${token}` } : {};
      const res = await fetch('/api/teacher/auth-status', { headers });
      const data = await res.json();
      setNeedsFirstRunSetup(Boolean(data.needsFirstRunSetup));
      setUsesEnvPasscode(Boolean(data.usesEnvPasscode));
      if (token && !data.authenticated) {
        onTokenChange(null);
      }
    } catch {
      setAuthError('Unable to reach authentication service.');
    } finally {
      setAuthLoading(false);
    }
  }, [token, onTokenChange]);

  const fetchTeacherJobs = useCallback(async () => {
    if (!token) return;
    setDataLoading(true);
    setActionError(null);
    try {
      const res = await fetch('/api/teacher/jobs', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        onTokenChange(null);
        return;
      }
      const payload = (await res.json()) as TeacherJobsPayload;
      if (!res.ok) {
        throw new Error((payload as unknown as { error?: string }).error || 'Failed to load jobs.');
      }
      setTeacherData(payload);
      hydratePrinterEdits(payload.printers);
      syncPublicFleet(payload);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to load teacher backend.');
    } finally {
      setDataLoading(false);
    }
  }, [token, onTokenChange, hydratePrinterEdits, syncPublicFleet]);

  useEffect(() => {
    void fetchAuthStatus();
  }, [fetchAuthStatus]);

  useEffect(() => {
    if (token) {
      void fetchTeacherJobs();
    }
  }, [token, fetchTeacherJobs]);

  async function handleSetupSubmit(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    setAuthError(null);
    if (passcodeInput.length < 6) {
      setAuthError('Passcode must be at least 6 characters.');
      return;
    }
    if (passcodeInput !== confirmPasscodeInput) {
      setAuthError('Passcodes do not match.');
      return;
    }

    setIsAuthenticating(true);
    try {
      const res = await fetch('/api/teacher/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: passcodeInput }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not save passcode.');
      }
      setPasscodeInput('');
      setConfirmPasscodeInput('');
      setNeedsFirstRunSetup(false);
      onTokenChange(data.token);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Setup failed.');
    } finally {
      setIsAuthenticating(false);
    }
  }

  async function handleLoginSubmit(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    setAuthError(null);
    if (!passcodeInput) {
      setAuthError('Enter your teacher passcode.');
      return;
    }
    setIsAuthenticating(true);
    try {
      const res = await fetch('/api/teacher/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: passcodeInput }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Invalid passcode.');
      }
      setPasscodeInput('');
      onTokenChange(data.token);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign in failed.');
    } finally {
      setIsAuthenticating(false);
    }
  }

  async function handleDownloadFile(job: PrintJobTeacher): Promise<void> {
    if (!token) return;
    setActionError(null);
    setDownloadingId(job.id);
    try {
      const res = await fetch(`/api/teacher/jobs/${encodeURIComponent(job.id)}/download`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        onTokenChange(null);
        return;
      }
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'File download failed.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = job.originalFilename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      await fetchTeacherJobs();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Download failed.');
    } finally {
      setDownloadingId(null);
    }
  }

  async function handleUpdateJob(
    jobId: string,
    updates: {
      status?: JobStatus;
      assignedPrinterId?: string | null;
      manualPrinterOverride?: boolean;
    }
  ): Promise<void> {
    if (!token) return;
    setActionError(null);
    try {
      const res = await fetch(`/api/teacher/jobs/${encodeURIComponent(jobId)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(updates),
      });
      if (res.status === 401) {
        onTokenChange(null);
        return;
      }
      const payload = (await res.json()) as TeacherJobsPayload;
      if (!res.ok) {
        throw new Error((payload as unknown as { error?: string }).error || 'Update failed.');
      }
      setTeacherData(payload);
      syncPublicFleet(payload);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to update job.');
    }
  }

  async function handleDeleteJob(jobId: string): Promise<void> {
    if (!token) return;
    setActionError(null);
    try {
      const res = await fetch(`/api/teacher/jobs/${encodeURIComponent(jobId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        onTokenChange(null);
        return;
      }
      const payload = (await res.json()) as TeacherJobsPayload;
      if (!res.ok) {
        throw new Error((payload as unknown as { error?: string }).error || 'Delete failed.');
      }
      setConfirmDeleteId(null);
      setTeacherData(payload);
      syncPublicFleet(payload);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to delete job.');
    }
  }

  async function handleOptimize(clearOverrides: boolean): Promise<void> {
    if (!token) return;
    setActionError(null);
    try {
      const res = await fetch('/api/teacher/schedule/optimize', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ clearOverrides }),
      });
      if (res.status === 401) {
        onTokenChange(null);
        return;
      }
      const payload = (await res.json()) as TeacherJobsPayload;
      if (!res.ok) {
        throw new Error((payload as unknown as { error?: string }).error || 'Optimization failed.');
      }
      setTeacherData(payload);
      syncPublicFleet(payload);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to optimize schedule.');
    }
  }

  function updateSlotDraft(
    printerId: string,
    slotIdx: number,
    patch: Partial<AmsSlot>
  ): void {
    setPrinterEdits((prev) => {
      const current = prev[printerId];
      if (!current) return prev;
      const nextSlots = current.amsSlots.map((slot, idx) =>
        idx === slotIdx ? { ...slot, ...patch } : slot
      );
      return {
        ...prev,
        [printerId]: { ...current, amsSlots: nextSlots },
      };
    });
  }

  async function handleSavePrinter(printerId: string): Promise<void> {
    if (!token) return;
    const draft = printerEdits[printerId];
    if (!draft) return;
    setActionError(null);
    setSavingPrinterId(printerId);
    try {
      const res = await fetch(`/api/teacher/printers/${encodeURIComponent(printerId)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(draft),
      });
      if (res.status === 401) {
        onTokenChange(null);
        return;
      }
      const payload = (await res.json()) as TeacherJobsPayload;
      if (!res.ok) {
        throw new Error((payload as unknown as { error?: string }).error || 'Printer update failed.');
      }
      setTeacherData(payload);
      hydratePrinterEdits(payload.printers);
      syncPublicFleet(payload);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to update printer.');
    } finally {
      setSavingPrinterId(null);
    }
  }

  function handleExportCsv(): void {
    if (!teacherData) return;
    const headers = [
      'Job ID',
      'Project Title',
      'Student Name',
      'Class Period',
      'Filename',
      'Material',
      'Color',
      'Est Minutes',
      'Weight (g)',
      'Assigned Printer',
      'Status',
      'Scheduled Start',
      'Scheduled End',
    ];
    const rows = teacherData.jobs.map((j) => [
      j.id,
      j.projectTitle,
      j.studentName,
      j.classPeriod,
      j.originalFilename,
      j.primaryMaterial,
      `${j.primaryColorName} (${j.primaryColorHex})`,
      String(Math.round(j.estimatedTimeSeconds / 60)),
      String(j.totalWeightGrams),
      j.assignedPrinterId || 'Unassigned',
      j.status,
      j.scheduledStartIso || '',
      j.scheduledEndIso || '',
    ]);
    const csv = [headers, ...rows]
      .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bambulab_fleet_schedule_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  }

  const filteredJobs = useMemo(() => {
    if (!teacherData) return [];
    const q = searchQuery.trim().toLowerCase();
    return teacherData.jobs.filter((job) => {
      if (statusFilter !== 'all' && job.status !== statusFilter) return false;
      if (!q) return true;
      return (
        job.projectTitle.toLowerCase().includes(q) ||
        job.studentName.toLowerCase().includes(q) ||
        job.originalFilename.toLowerCase().includes(q) ||
        job.primaryMaterial.toLowerCase().includes(q) ||
        (job.assignedPrinterId || '').toLowerCase().includes(q)
      );
    });
  }, [teacherData, statusFilter, searchQuery]);

  if (authLoading) {
    return (
      <div className="flex min-h-[360px] items-center justify-center rounded-lg border border-slate-200 bg-white">
        <div className="flex items-center gap-2 text-sm text-slate-600">
          <Loader2 className="h-4 w-4 animate-spin text-emerald-600" />
          Checking Teacher Vault session...
        </div>
      </div>
    );
  }

  // Locked State: First-Run Setup or Passcode Login
  if (!token) {
    return (
      <div className="mx-auto max-w-md py-8">
        <div className="rounded-lg border border-slate-200 bg-white p-7">
          <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-slate-50">
              {needsFirstRunSetup ? (
                <KeyRound className="h-5 w-5 text-emerald-700" />
              ) : (
                <Lock className="h-5 w-5 text-slate-800" />
              )}
            </div>
            <div>
              <h1 className="text-lg font-semibold text-slate-900">
                {needsFirstRunSetup ? 'Claim Teacher Vault Passcode' : 'Locked Teacher Vault'}
              </h1>
              <p className="text-xs text-slate-500">
                {needsFirstRunSetup
                  ? 'First-run setup: set the teacher passcode to lock the fleet schedule and file downloads.'
                  : 'Enter the teacher passcode to access the Fleet Schedule, download sliced files, and manage AMS colors.'}
              </p>
            </div>
          </div>

          {authError && (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-800"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <span>{authError}</span>
            </div>
          )}

          {needsFirstRunSetup ? (
            <form onSubmit={(e) => void handleSetupSubmit(e)} className="mt-5 space-y-4">
              <div>
                <label htmlFor="setupPasscode" className="block text-xs font-medium text-slate-700">
                  Create Teacher Passcode (min 6 characters)
                </label>
                <input
                  id="setupPasscode"
                  type="password"
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={passcodeInput}
                  onChange={(e) => setPasscodeInput(e.target.value)}
                  className="mt-1.5 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                />
              </div>
              <div>
                <label htmlFor="confirmPasscode" className="block text-xs font-medium text-slate-700">
                  Confirm Teacher Passcode
                </label>
                <input
                  id="confirmPasscode"
                  type="password"
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={confirmPasscodeInput}
                  onChange={(e) => setConfirmPasscodeInput(e.target.value)}
                  className="mt-1.5 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                />
              </div>
              <button
                type="submit"
                disabled={isAuthenticating}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-500"
              >
                {isAuthenticating ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Securing Vault...
                  </>
                ) : (
                  'Set Passcode & Unlock Vault'
                )}
              </button>
            </form>
          ) : (
            <form onSubmit={(e) => void handleLoginSubmit(e)} className="mt-5 space-y-4">
              <div>
                <label htmlFor="loginPasscode" className="block text-xs font-medium text-slate-700">
                  Teacher Passcode
                </label>
                <input
                  id="loginPasscode"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={passcodeInput}
                  onChange={(e) => setPasscodeInput(e.target.value)}
                  placeholder="Enter teacher passcode"
                  className="mt-1.5 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                />
              </div>
              <button
                type="submit"
                disabled={isAuthenticating}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-500"
              >
                {isAuthenticating ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Verifying...
                  </>
                ) : (
                  'Unlock Teacher Vault'
                )}
              </button>
              <p className="text-center text-[11px] text-slate-500">
                {usesEnvPasscode
                  ? 'Passcode enforced via server TEACHER_PASSCODE secret.'
                  : 'Protected with salted scrypt hash verification and in-memory session tokens.'}
              </p>
            </form>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & Teacher Controls */}
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="flex items-center gap-2 text-xs font-medium text-emerald-700">
            <ShieldCheck className="h-4 w-4" />
            <span>Authenticated Teacher Vault</span>
          </div>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
            Fleet Schedule, File Downloads &amp; AMS Control
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            View the optimized 8-printer timeline, download student Bambu Studio files, and manage
            the 4 AMS color spots on each printer.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleOptimize(false)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Re-Optimize Schedule
          </button>
          <button
            type="button"
            onClick={() => void handleOptimize(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            Reset Pins &amp; Optimize
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={!teacherData || teacherData.jobs.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => onTokenChange(null)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <Lock className="h-3.5 w-3.5" />
            Lock Vault
          </button>
        </div>
      </div>

      {/* Vault Section Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
          {(
            [
              { id: 'schedule', label: 'Fleet Schedule' },
              { id: 'files', label: 'File Downloads & Queue' },
              { id: 'ams', label: '4-Slot AMS & Printers' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setVaultSection(tab.id)}
              className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                vaultSection === tab.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {actionError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
          <span>{actionError}</span>
        </div>
      )}

      {dataLoading && !teacherData ? (
        <div className="flex items-center justify-center rounded-lg border border-slate-200 bg-white py-16 text-sm text-slate-500">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-emerald-600" />
          Loading Fleet Schedule and student files...
        </div>
      ) : (
        <>
          {/* Section 1: Locked Fleet Schedule */}
          {vaultSection === 'schedule' && teacherData && (
            <ScheduleView
              schedule={teacherData}
              onDownloadJob={(job) => void handleDownloadFile(job)}
            />
          )}

          {/* Section 2: Student File Downloads & Job Controls */}
          {vaultSection === 'files' && (
            <div className="space-y-3">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
                  {(['all', 'queued', 'printing', 'completed', 'cancelled'] as const).map(
                    (status) => (
                      <button
                        key={status}
                        type="button"
                        onClick={() => setStatusFilter(status)}
                        className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize transition-colors whitespace-nowrap shrink-0 ${
                          statusFilter === status
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {status}
                      </button>
                    )
                  )}
                </div>

                <div className="relative w-full sm:w-64">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search student, file, material..."
                    className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
                {filteredJobs.length === 0 ? (
                  <div className="px-6 py-12 text-center text-sm text-slate-500">
                    No student print files match this filter yet.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                        <tr>
                          <th className="px-4 py-3 font-medium">Student &amp; Project</th>
                          <th className="px-4 py-3 font-medium">Sliced File</th>
                          <th className="px-4 py-3 font-medium">Material &amp; Time</th>
                          <th className="px-4 py-3 font-medium">Assigned Printer</th>
                          <th className="px-4 py-3 font-medium">Status</th>
                          <th className="px-4 py-3 font-medium text-right">File Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredJobs.map((job) => (
                          <tr key={job.id} className="hover:bg-slate-50/70">
                            <td className="px-4 py-3">
                              <div className="font-semibold text-slate-900">{job.projectTitle}</div>
                              <div className="mt-0.5 text-slate-500">
                                {job.studentName} · {job.classPeriod}
                              </div>
                              <div className="mt-0.5 font-mono text-[11px] text-slate-400">
                                {formatDateTimeShort(job.createdAtIso)}
                              </div>
                            </td>

                            <td className="px-4 py-3">
                              <div className="max-w-[200px] truncate font-mono text-slate-900">
                                {job.originalFilename}
                              </div>
                              <div className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums">
                                {formatBytes(job.fileSizeBytes)} · {job.downloadCount} downloads
                              </div>
                            </td>

                            <td className="px-4 py-3">
                              <div className="flex items-center gap-1.5">
                                <span
                                  className="h-3.5 w-3.5 shrink-0 rounded-xs border border-slate-300"
                                  style={{ backgroundColor: job.primaryColorHex }}
                                />
                                <span className="font-mono font-medium text-slate-900">
                                  {job.primaryMaterial}
                                </span>
                                <span className="text-slate-600">{job.primaryColorName}</span>
                              </div>
                              <div className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums">
                                {formatDuration(job.estimatedTimeSeconds)}
                                {job.totalWeightGrams > 0 ? ` · ${job.totalWeightGrams}g` : ''}
                              </div>
                            </td>

                            <td className="px-4 py-3">
                              <select
                                aria-label={`Assign printer for ${job.projectTitle}`}
                                value={
                                  job.manualPrinterOverride && job.assignedPrinterId
                                    ? job.assignedPrinterId
                                    : '__AUTO__'
                                }
                                onChange={(e) => {
                                  const val = e.target.value;
                                  if (val === '__AUTO__') {
                                    void handleUpdateJob(job.id, {
                                      manualPrinterOverride: false,
                                      assignedPrinterId: null,
                                    });
                                  } else {
                                    void handleUpdateJob(job.id, {
                                      assignedPrinterId: val,
                                      manualPrinterOverride: true,
                                    });
                                  }
                                }}
                                className="rounded-md border border-slate-300 bg-white px-2 py-1 font-mono text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                              >
                                <option value="__AUTO__">
                                  Auto ({job.assignedPrinterId || 'None'})
                                </option>
                                {teacherData?.printers.map((p) => (
                                  <option key={p.id} value={p.id}>
                                    Pin: {p.id}
                                  </option>
                                ))}
                              </select>
                              {job.scheduledStartIso && (
                                <div className="mt-1 font-mono text-[11px] text-slate-500 tabular-nums">
                                  {formatDateTimeShort(job.scheduledStartIso)}
                                </div>
                              )}
                            </td>

                            <td className="px-4 py-3">
                              <select
                                aria-label={`Status for ${job.projectTitle}`}
                                value={job.status}
                                onChange={(e) =>
                                  void handleUpdateJob(job.id, {
                                    status: e.target.value as JobStatus,
                                  })
                                }
                                className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-900 focus:border-emerald-600 focus:outline-none"
                              >
                                <option value="queued">Queued</option>
                                <option value="printing">Printing</option>
                                <option value="completed">Completed</option>
                                <option value="cancelled">Cancelled</option>
                              </select>
                            </td>

                            <td className="px-4 py-3 text-right">
                              <div className="inline-flex items-center justify-end gap-2">
                                <button
                                  type="button"
                                  disabled={downloadingId === job.id}
                                  onClick={() => void handleDownloadFile(job)}
                                  className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-500 whitespace-nowrap shrink-0"
                                >
                                  {downloadingId === job.id ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    <Download className="h-3.5 w-3.5" />
                                  )}
                                  Download
                                </button>

                                {confirmDeleteId === job.id ? (
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => void handleDeleteJob(job.id)}
                                      className="rounded-md bg-red-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-red-700 whitespace-nowrap"
                                    >
                                      Confirm
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteId(null)}
                                      className="rounded-md border border-slate-200 px-2 py-1.5 text-xs text-slate-600 hover:bg-slate-100"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(job.id)}
                                    aria-label={`Delete ${job.projectTitle}`}
                                    className="rounded-md border border-slate-200 p-1.5 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Section 3: 4-Slot AMS & Printer Maintenance Configuration */}
          {vaultSection === 'ams' && teacherData && (
            <div className="space-y-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  4-Slot AMS &amp; Printer Configuration (6 × A1, 2 × H2C)
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Every printer has 1 AMS with 4 color spots. Update each slot&apos;s loaded
                  material and color or toggle maintenance; saving automatically re-optimizes the
                  fleet schedule around your loaded spools.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {teacherData.printers.map((printer: PrinterUnit) => {
                  const draft = printerEdits[printer.id] || {
                    status: printer.status,
                    amsSlots: printer.amsSlots,
                  };

                  return (
                    <div
                      key={printer.id}
                      className="space-y-4 rounded-lg border border-slate-200 bg-white p-5"
                    >
                      <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                        <div>
                          <div className="font-mono text-sm font-semibold text-slate-900">
                            {printer.id}
                          </div>
                          <div className="text-xs text-slate-500">
                            {printer.name} · 4-Slot AMS
                          </div>
                        </div>
                        <select
                          aria-label={`Operational status for ${printer.id}`}
                          value={draft.status}
                          onChange={(e) =>
                            setPrinterEdits((prev) => ({
                              ...prev,
                              [printer.id]: {
                                ...draft,
                                status: e.target.value as PrinterStatus,
                              },
                            }))
                          }
                          className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-emerald-600 focus:outline-none"
                        >
                          <option value="operational">Operational</option>
                          <option value="printing">Printing</option>
                          <option value="maintenance">Maintenance</option>
                        </select>
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        {draft.amsSlots.map((slot, slotIdx) => (
                          <div
                            key={slot.slotNumber}
                            className="space-y-2 rounded-md border border-slate-200 bg-slate-50/50 p-3"
                          >
                            <div className="flex items-center justify-between">
                              <span className="font-mono text-[11px] font-semibold text-slate-700">
                                AMS Spot {slot.slotNumber}
                              </span>
                              <span className="font-mono text-[11px] text-slate-500">
                                {slot.colorHex}
                              </span>
                            </div>

                            <div className="flex items-center gap-2">
                              <select
                                aria-label={`${printer.id} AMS Spot ${slot.slotNumber} material`}
                                value={slot.material}
                                onChange={(e) =>
                                  updateSlotDraft(printer.id, slotIdx, {
                                    material: e.target.value,
                                  })
                                }
                                className="flex-1 rounded-md border border-slate-300 bg-white px-2 py-1 font-mono text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                              >
                                {MATERIAL_OPTIONS.map((mat) => (
                                  <option key={mat} value={mat}>
                                    {mat}
                                  </option>
                                ))}
                              </select>

                              <input
                                type="color"
                                aria-label={`${printer.id} AMS Spot ${slot.slotNumber} color`}
                                value={slot.colorHex}
                                onChange={(e) =>
                                  updateSlotDraft(printer.id, slotIdx, {
                                    colorHex: e.target.value.toUpperCase(),
                                    colorName: '',
                                  })
                                }
                                className="h-7 w-9 cursor-pointer rounded-sm border border-slate-300 bg-white p-0.5"
                              />
                            </div>

                            <div className="flex items-center gap-1">
                              {QUICK_SWATCHES.map((sw) => (
                                <button
                                  key={sw.hex}
                                  type="button"
                                  title={sw.name}
                                  aria-label={`Set ${printer.id} Spot ${slot.slotNumber} to ${sw.name}`}
                                  onClick={() =>
                                    updateSlotDraft(printer.id, slotIdx, {
                                      colorHex: sw.hex,
                                      colorName: sw.name,
                                    })
                                  }
                                  style={{ backgroundColor: sw.hex }}
                                  className={`h-3.5 w-3.5 rounded-xs border ${
                                    slot.colorHex.toUpperCase() === sw.hex
                                      ? 'ring-2 ring-emerald-600 ring-offset-1 border-slate-400'
                                      : 'border-slate-300'
                                  }`}
                                />
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>

                      <button
                        type="button"
                        disabled={savingPrinterId === printer.id}
                        onClick={() => void handleSavePrinter(printer.id)}
                        className="w-full rounded-md border border-slate-300 bg-slate-50 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
                      >
                        {savingPrinterId === printer.id
                          ? 'Saving AMS Spots...'
                          : 'Save 4 AMS Spots & Re-Optimize'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
