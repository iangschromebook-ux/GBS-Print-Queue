import React, { useMemo, useState } from 'react';
import { CalendarClock, Download, Search, X } from 'lucide-react';
import type {
  PrintJobTeacher,
  PrinterUnit,
  TeacherJobsPayload,
} from '../types/printFleet.ts';
import {
  formatDateTimeShort,
  formatDuration,
  formatMinutesCompact,
  formatTimeClock,
  getReadableInkForHex,
} from '../utils/formatters.ts';

interface ScheduleViewProps {
  schedule: TeacherJobsPayload;
  onDownloadJob: (job: PrintJobTeacher) => void;
}

type FleetFilter = 'all' | 'A1' | 'H2C';
type HorizonHours = 4 | 8 | 24 | 0; // 0 = fit all

const STATUS_LABELS: Record<PrintJobTeacher['status'], string> = {
  queued: 'Queued',
  printing: 'Printing',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

export const ScheduleView: React.FC<ScheduleViewProps> = ({ schedule, onDownloadJob }) => {
  const [fleetFilter, setFleetFilter] = useState<FleetFilter>('all');
  const [horizonHours, setHorizonHours] = useState<HorizonHours>(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedJob, setSelectedJob] = useState<PrintJobTeacher | null>(null);

  const visiblePrinters = useMemo(() => {
    return schedule.printers.filter((p) => {
      if (fleetFilter === 'all') return true;
      return p.model === fleetFilter;
    });
  }, [schedule.printers, fleetFilter]);

  const activeJobs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return schedule.jobs.filter((job) => {
      if (job.status === 'cancelled' || job.status === 'completed') return false;
      if (!q) return true;
      return (
        job.projectTitle.toLowerCase().includes(q) ||
        job.studentName.toLowerCase().includes(q) ||
        job.primaryMaterial.toLowerCase().includes(q) ||
        job.primaryColorName.toLowerCase().includes(q) ||
        (job.assignedPrinterId || '').toLowerCase().includes(q)
      );
    });
  }, [schedule.jobs, searchQuery]);

  const timelineWindow = useMemo(() => {
    const now = Date.now();
    let maxEnd = now + 4 * 3600 * 1000;
    for (const job of activeJobs) {
      if (job.scheduledEndIso) {
        const end = Date.parse(job.scheduledEndIso);
        if (end > maxEnd) maxEnd = end;
      }
    }
    const spanMs =
      horizonHours > 0
        ? horizonHours * 3600 * 1000
        : Math.max(2 * 3600 * 1000, maxEnd - now + 15 * 60 * 1000);
    return { startMs: now, endMs: now + spanMs, spanMs };
  }, [activeJobs, horizonHours]);

  const tickMarks = useMemo(() => {
    const count = 4;
    const ticks: Array<{ pct: number; label: string }> = [];
    for (let i = 0; i <= count; i++) {
      const pct = (i / count) * 100;
      const ms = timelineWindow.startMs + (timelineWindow.spanMs * i) / count;
      const label =
        i === 0
          ? 'Now'
          : new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      ticks.push({ pct, label });
    }
    return ticks;
  }, [timelineWindow]);

  const jobsByPrinter = useMemo(() => {
    const map = new Map<string, PrintJobTeacher[]>();
    for (const p of schedule.printers) {
      map.set(p.id, []);
    }
    for (const job of activeJobs) {
      if (job.assignedPrinterId && map.has(job.assignedPrinterId)) {
        map.get(job.assignedPrinterId)!.push(job);
      }
    }
    for (const [, list] of map) {
      list.sort((a, b) =>
        (a.scheduledStartIso || a.createdAtIso).localeCompare(
          b.scheduledStartIso || b.createdAtIso
        )
      );
    }
    return map;
  }, [schedule.printers, activeJobs]);

  const { metrics } = schedule;

  return (
    <div className="space-y-6">
      {/* 4-Column Efficiency KPI Strip */}
      <div className="grid grid-cols-2 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white lg:grid-cols-4 lg:divide-x lg:divide-y-0">
        <div className="p-4">
          <div className="text-xs text-slate-500">Active Queue</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {metrics.totalQueuedJobs + metrics.totalPrintingJobs}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {metrics.totalPrintingJobs} printing · {metrics.totalQueuedJobs} queued
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs text-slate-500">Total Print Load</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {formatMinutesCompact(metrics.totalQueuedMinutes)}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            A1: {formatMinutesCompact(metrics.a1LoadMinutes)} · H2C:{' '}
            {formatMinutesCompact(metrics.h2cLoadMinutes)}
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs text-slate-500">Queue Clear Horizon</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {metrics.makespanMinutes > 0 ? formatMinutesCompact(metrics.makespanMinutes) : 'Idle'}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {metrics.estimatedClearTimeIso
              ? `Clears ${formatDateTimeShort(metrics.estimatedClearTimeIso)}`
              : 'All 8 printers available'}
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs text-slate-500">AMS Efficiency Gain</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-emerald-700 tabular-nums">
            {metrics.fleetUtilizationPct}% util
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {metrics.changeoversSavedCount} swaps saved ({metrics.estimatedMinutesSaved}m)
          </div>
        </div>
      </div>

      {/* Controls Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            {(
              [
                { id: 'all', label: 'All Fleet (8)' },
                { id: 'A1', label: 'Bambu A1 (6)' },
                { id: 'H2C', label: 'Bambu H2C (2)' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFleetFilter(tab.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  fleetFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            {(
              [
                { val: 0, label: 'Fit Queue' },
                { val: 4, label: '4h' },
                { val: 8, label: '8h' },
                { val: 24, label: '24h' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.val}
                type="button"
                onClick={() => setHorizonHours(opt.val)}
                className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  horizonHours === opt.val
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter student, material, printer..."
            className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
          />
        </div>
      </div>

      {/* 8-Printer Gantt Timeline */}
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="grid grid-cols-12 border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-500">
          <div className="col-span-4 px-4 py-2.5 md:col-span-3">Printer &amp; 4-Slot AMS</div>
          <div className="relative col-span-8 px-4 py-2.5 md:col-span-9">
            <div className="flex items-center justify-between font-mono text-[11px] tabular-nums">
              {tickMarks.map((tick, idx) => (
                <span key={idx}>{tick.label}</span>
              ))}
            </div>
          </div>
        </div>

        <div className="divide-y divide-slate-200">
          {visiblePrinters.map((printer: PrinterUnit) => {
            const jobs = jobsByPrinter.get(printer.id) || [];
            const slots = printer.amsSlots || [];
            return (
              <div key={printer.id} className="grid grid-cols-12 items-stretch">
                {/* Printer + 4 AMS Color Spots */}
                <div className="col-span-4 flex flex-col justify-center border-r border-slate-100 px-4 py-3 md:col-span-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-sm font-semibold text-slate-900">
                      {printer.id}
                    </span>
                    <span
                      className={`text-[11px] font-medium ${
                        printer.status === 'maintenance'
                          ? 'text-red-600'
                          : jobs.some((j) => j.status === 'printing')
                            ? 'text-emerald-700'
                            : 'text-slate-500'
                      }`}
                    >
                      {printer.status === 'maintenance'
                        ? 'Maintenance'
                        : jobs.some((j) => j.status === 'printing')
                          ? 'Printing'
                          : 'Operational'}
                    </span>
                  </div>

                  {/* 4 AMS Color Spots */}
                  <div className="mt-1.5 grid grid-cols-4 gap-1.5">
                    {slots.map((slot) => (
                      <div
                        key={slot.slotNumber}
                        title={`Slot ${slot.slotNumber}: ${slot.material} · ${slot.colorName} (${slot.colorHex})`}
                        className="flex items-center gap-1 text-[10px] text-slate-600"
                      >
                        <span
                          className="h-3 w-3 shrink-0 rounded-xs border border-slate-300"
                          style={{ backgroundColor: slot.colorHex }}
                          aria-hidden="true"
                        />
                        <span className="truncate font-mono">{slot.material}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Timeline Lane */}
                <div className="relative col-span-8 flex min-h-[64px] items-center px-2 py-2 md:col-span-9">
                  {printer.status === 'maintenance' ? (
                    <div className="px-3 text-xs text-red-600">
                      Printer paused for maintenance — jobs routed to remaining fleet
                    </div>
                  ) : jobs.length === 0 ? (
                    <div className="px-3 text-xs text-slate-400">
                      Idle — ready for immediate assignment
                    </div>
                  ) : (
                    <div className="relative h-10 w-full">
                      {jobs.map((job) => {
                        const startMs = job.scheduledStartIso
                          ? Date.parse(job.scheduledStartIso)
                          : timelineWindow.startMs;
                        const endMs = job.scheduledEndIso
                          ? Date.parse(job.scheduledEndIso)
                          : startMs + job.estimatedTimeSeconds * 1000;

                        const clampedStart = Math.max(startMs, timelineWindow.startMs);
                        const clampedEnd = Math.min(endMs, timelineWindow.endMs);
                        if (
                          clampedEnd <= timelineWindow.startMs ||
                          clampedStart >= timelineWindow.endMs
                        ) {
                          return null;
                        }

                        const leftPct =
                          ((clampedStart - timelineWindow.startMs) / timelineWindow.spanMs) * 100;
                        const widthPct = Math.max(
                          2.2,
                          ((clampedEnd - clampedStart) / timelineWindow.spanMs) * 100
                        );
                        const ink = getReadableInkForHex(job.primaryColorHex);

                        return (
                          <button
                            key={job.id}
                            type="button"
                            onClick={() => setSelectedJob(job)}
                            style={{
                              left: `${leftPct}%`,
                              width: `${Math.min(100 - leftPct, widthPct)}%`,
                              backgroundColor: job.primaryColorHex,
                              color: ink,
                            }}
                            title={`${job.projectTitle} (${job.studentName}) · ${job.primaryMaterial} · ${formatDuration(job.estimatedTimeSeconds)}`}
                            className="absolute top-0.5 flex h-9 items-center overflow-hidden rounded-md border border-slate-900/15 px-2 text-left text-xs font-medium shadow-xs transition-transform hover:z-10 hover:scale-[1.01] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-emerald-600"
                          >
                            <span className="truncate">
                              {job.projectTitle} · {job.primaryMaterial}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Detailed Queue Table */}
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <h2 className="text-sm font-semibold text-slate-900">Scheduled Queue Order</h2>
          <span className="font-mono text-xs text-slate-500 tabular-nums">
            {activeJobs.length} active {activeJobs.length === 1 ? 'job' : 'jobs'}
          </span>
        </div>

        {activeJobs.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
            <CalendarClock className="h-7 w-7 text-slate-300" />
            <p className="mt-3 text-sm font-medium text-slate-700">
              No active print jobs in the queue
            </p>
            <p className="mt-1 max-w-md text-xs text-slate-500">
              Uploaded student prints automatically appear here scheduled across the 6 Bambu A1
              and 2 Bambu H2C printers.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Project &amp; Student</th>
                  <th className="px-4 py-2.5 font-medium">Material &amp; Color</th>
                  <th className="px-4 py-2.5 font-medium text-right">Est. Time</th>
                  <th className="px-4 py-2.5 font-medium">Printer</th>
                  <th className="px-4 py-2.5 font-medium">Window</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {activeJobs.map((job) => (
                  <tr
                    key={job.id}
                    onClick={() => setSelectedJob(job)}
                    className="cursor-pointer transition-colors hover:bg-slate-50"
                  >
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{job.projectTitle}</div>
                      <div className="mt-0.5 text-slate-500">
                        {job.studentName} · {job.classPeriod}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span
                          className="h-3.5 w-3.5 shrink-0 rounded-xs border border-slate-300"
                          style={{ backgroundColor: job.primaryColorHex }}
                          aria-hidden="true"
                        />
                        <span className="font-mono font-medium text-slate-900">
                          {job.primaryMaterial}
                        </span>
                        <span className="text-slate-600">{job.primaryColorName}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-medium text-slate-900 tabular-nums">
                      {formatDuration(job.estimatedTimeSeconds)}
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-mono font-semibold text-slate-900">
                        {job.assignedPrinterId || 'Unassigned'}
                      </span>
                      {job.changeoverMinutes > 0 && (
                        <span className="ml-1.5 font-mono text-[11px] text-amber-700">
                          +{job.changeoverMinutes}m swap
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-600 tabular-nums">
                      {formatTimeClock(job.scheduledStartIso)} –{' '}
                      {formatTimeClock(job.scheduledEndIso)}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`font-medium ${
                          job.status === 'printing' ? 'text-emerald-700' : 'text-slate-700'
                        }`}
                      >
                        {STATUS_LABELS[job.status]}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Selected Job Inspector Modal (with direct Teacher Download) */}
      {selectedJob && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
          onClick={() => setSelectedJob(null)}
        >
          <div
            className="w-full max-w-lg rounded-lg border border-slate-200 bg-white p-6 shadow-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <h3 className="text-lg font-semibold text-slate-900">
                  {selectedJob.projectTitle}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Submitted by {selectedJob.studentName} · {selectedJob.classPeriod}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedJob(null)}
                className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Close job details"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-4 text-xs">
              <div>
                <div className="text-slate-500">Assigned Printer</div>
                <div className="mt-1 font-mono text-sm font-semibold text-slate-900">
                  {selectedJob.assignedPrinterId || 'Pending'}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Print Time Estimate</div>
                <div className="mt-1 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                  {formatDuration(selectedJob.estimatedTimeSeconds)}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Material &amp; Color</div>
                <div className="mt-1 flex items-center gap-2 font-medium text-slate-900">
                  <span
                    className="h-3.5 w-3.5 rounded-xs border border-slate-300"
                    style={{ backgroundColor: selectedJob.primaryColorHex }}
                  />
                  <span>
                    {selectedJob.primaryMaterial} · {selectedJob.primaryColorName}
                  </span>
                </div>
              </div>
              <div>
                <div className="text-slate-500">Filament Mass &amp; Layer</div>
                <div className="mt-1 font-mono text-slate-900 tabular-nums">
                  {selectedJob.totalWeightGrams > 0 ? `${selectedJob.totalWeightGrams} g` : '—'}
                  {selectedJob.layerHeightMm ? ` · ${selectedJob.layerHeightMm} mm` : ''}
                </div>
              </div>
              <div className="col-span-2">
                <div className="text-slate-500">Scheduled Window</div>
                <div className="mt-1 font-mono text-slate-900 tabular-nums">
                  {formatDateTimeShort(selectedJob.scheduledStartIso)} →{' '}
                  {formatDateTimeShort(selectedJob.scheduledEndIso)}
                </div>
              </div>
              <div className="col-span-2">
                <div className="text-slate-500">AMS Optimization Rationale</div>
                <div className="mt-1 text-slate-700">{selectedJob.assignmentReason}</div>
              </div>
              {selectedJob.notes && (
                <div className="col-span-2">
                  <div className="text-slate-500">Student Notes</div>
                  <div className="mt-1 text-slate-700">{selectedJob.notes}</div>
                </div>
              )}
            </div>

            <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-4 text-xs">
              <button
                type="button"
                onClick={() => onDownloadJob(selectedJob)}
                className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3.5 py-2 font-semibold text-white hover:bg-emerald-700"
              >
                <Download className="h-3.5 w-3.5" />
                Download {selectedJob.originalFilename}
              </button>
              <button
                type="button"
                onClick={() => setSelectedJob(null)}
                className="rounded-md border border-slate-200 px-3 py-2 font-medium text-slate-700 hover:bg-slate-50"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
