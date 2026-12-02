import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Download,
  FileCode2,
  Layers,
  Loader2,
  Upload,
} from 'lucide-react';
import type {
  ParsedBambuMetadata,
  PrintJobPublic,
} from '../types/printFleet.ts';
import { formatBytes, formatDateTimeShort, formatDuration } from '../utils/formatters.ts';

interface UploadViewProps {
  onJobSubmitted: (job: PrintJobPublic) => void;
}

const SAMPLE_FILES = [
  { id: 'pla_keychain', label: 'PLA Keychain (A1)' },
  { id: 'petg_bracket', label: 'PETG Bracket (A1)' },
  { id: 'abs_gearbox', label: 'ABS Gearbox (H2C)' },
];

export const UploadView: React.FC<UploadViewProps> = ({
  onJobSubmitted,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [analysis, setAnalysis] = useState<ParsedBambuMetadata | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [studentName, setStudentName] = useState('');
  const [projectTitle, setProjectTitle] = useState('');
  const [classPeriod, setClassPeriod] = useState('');
  const [notes, setNotes] = useState('');

  const [submittedJob, setSubmittedJob] = useState<PrintJobPublic | null>(null);

  async function analyzeFile(file: File): Promise<void> {
    setErrorMsg(null);
    setSubmittedJob(null);
    setSelectedFile(file);
    setIsAnalyzing(true);
    setAnalysis(null);

    if (!projectTitle.trim()) {
      const cleanTitle = file.name
        .replace(/\.gcode\.3mf$/i, '')
        .replace(/\.3mf$/i, '')
        .replace(/\.gcode$/i, '')
        .replace(/[_-]+/g, ' ')
        .trim();
      setProjectTitle(cleanTitle);
    }

    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch('/api/analyze', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not analyze sliced file.');
      }
      setAnalysis(data.metadata as ParsedBambuMetadata);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to parse Bambu Studio file.');
      setSelectedFile(null);
    } finally {
      setIsAnalyzing(false);
    }
  }

  async function loadSampleFile(presetId: string): Promise<void> {
    setErrorMsg(null);
    setIsAnalyzing(true);
    try {
      const res = await fetch(`/api/samples/${encodeURIComponent(presetId)}`);
      if (!res.ok) throw new Error('Could not generate sample file.');
      const blob = await res.blob();
      const disposition = res.headers.get('Content-Disposition') || '';
      const match = disposition.match(/filename="([^"]+)"/);
      const filename = match ? match[1] : `${presetId}.gcode.3mf`;
      const file = new File([blob], filename, { type: blob.type });
      await analyzeFile(file);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load sample file.');
      setIsAnalyzing(false);
    }
  }

  function handleDrop(e: React.DragEvent<HTMLDivElement>): void {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void analyzeFile(file);
    }
  }

  async function handleSubmit(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    if (!selectedFile) {
      setErrorMsg('Select a Bambu Studio sliced file first.');
      return;
    }
    if (!studentName.trim() || !projectTitle.trim()) {
      setErrorMsg('Enter both your name and a project title.');
      return;
    }

    setErrorMsg(null);
    setIsSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('file', selectedFile);
      formData.append('studentName', studentName.trim());
      formData.append('projectTitle', projectTitle.trim());
      formData.append('classPeriod', classPeriod.trim());
      formData.append('notes', notes.trim());

      const res = await fetch('/api/jobs', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to submit print job.');
      }

      const createdJob = data.job as PrintJobPublic;
      setSubmittedJob(createdJob);
      onJobSubmitted(createdJob);

      // Reset file & project fields for next upload while keeping student name handy
      setSelectedFile(null);
      setAnalysis(null);
      setProjectTitle('');
      setNotes('');
      if (fileInputRef.current) fileInputRef.current.value = '';
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Submission failed.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-2 border-b border-slate-200 pb-6 md:flex-row md:items-end md:justify-between">
        <div>
          <h1
            className="text-2xl font-semibold tracking-tight text-slate-900 md:text-3xl"
            style={{ textWrap: 'balance' }}
          >
            Student Sliced Print Intake
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-slate-600">
            Upload your sliced Bambu Studio file (.gcode.3mf, .3mf, or .gcode). Material type,
            filament color, and print time are extracted automatically and scheduled onto our
            6 Bambu A1 and 2 Bambu H2C printers.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <span>Try sample sliced file:</span>
          {SAMPLE_FILES.map((sample) => (
            <button
              key={sample.id}
              type="button"
              onClick={() => void loadSampleFile(sample.id)}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <FileCode2 className="h-3.5 w-3.5 text-slate-500" />
              {sample.label}
            </button>
          ))}
        </div>
      </div>

      {submittedJob && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-5">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Print Submitted to Teacher Queue: {submittedJob.projectTitle}
              </h2>
              <p className="mt-1 text-sm text-slate-700">
                Auto-assigned to{' '}
                <span className="font-mono font-semibold text-slate-900">
                  {submittedJob.assignedPrinterId || 'Pending'}
                </span>
                {' · '}
                <span className="font-mono tabular-nums">
                  {formatDuration(submittedJob.estimatedTimeSeconds)}
                </span>
                {' · '}
                Est. start {formatDateTimeShort(submittedJob.scheduledStartIso)}
              </p>
              <p className="mt-1 text-xs text-slate-600">
                {submittedJob.assignmentReason} Your file is queued in the Teacher Vault.
              </p>
            </div>
          </div>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-stretch">
        {/* Left: Dropzone + Extracted Specs */}
        <div className="flex flex-col gap-6 lg:col-span-7">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            className={`flex min-h-[210px] cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed px-6 py-8 text-center transition-colors ${
              isDragging
                ? 'border-emerald-500 bg-emerald-50/50'
                : 'border-slate-300 bg-white hover:border-slate-400 hover:bg-slate-50/60'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".3mf,.gcode,.gcode.3mf"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void analyzeFile(f);
              }}
            />

            {isAnalyzing ? (
              <div className="flex flex-col items-center gap-3">
                <Loader2 className="h-7 w-7 animate-spin text-emerald-600" />
                <p className="text-sm font-medium text-slate-800">
                  Reading Bambu Studio slice metadata...
                </p>
              </div>
            ) : selectedFile && analysis ? (
              <div className="flex flex-col items-center gap-2">
                <CheckCircle2 className="h-7 w-7 text-emerald-600" />
                <p className="font-mono text-sm font-semibold text-slate-900">
                  {selectedFile.name}
                </p>
                <p className="text-xs text-slate-500 tabular-nums">
                  {formatBytes(selectedFile.size)} · Format {analysis.fileFormat.toUpperCase()} · Click or drop to replace
                </p>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-lg border border-slate-200 bg-slate-50">
                  <Upload className="h-5 w-5 text-slate-700" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    Drop Bambu Studio sliced file here, or click to browse
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Supports <span className="font-mono">.gcode.3mf</span>,{' '}
                    <span className="font-mono">.3mf</span>, and{' '}
                    <span className="font-mono">.gcode</span> up to 100 MB
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Automatic Calculation Panel */}
          <div className="flex-1 rounded-lg border border-slate-200 bg-white p-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Calculated Print Specifications
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Automatically extracted from Bambu Studio slice headers and config XML
                </p>
              </div>
              {analysis && (
                <a
                  href={`/api/samples/${SAMPLE_FILES[0].id}`}
                  className="hidden items-center gap-1 text-xs text-slate-500 hover:text-slate-800"
                >
                  <Download className="h-3.5 w-3.5" />
                  Sample
                </a>
              )}
            </div>

            {!analysis ? (
              <div className="flex flex-col items-center justify-center py-10 text-center">
                <Layers className="h-6 w-6 text-slate-300" />
                <p className="mt-2.5 text-sm font-medium text-slate-600">
                  No file analyzed yet
                </p>
                <p className="mt-1 max-w-sm text-xs text-slate-500">
                  Select a sliced file or test with a sample preset above to inspect material,
                  filament color, weight, and estimated print time.
                </p>
              </div>
            ) : (
              <div className="mt-5 space-y-5">
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                  <div>
                    <div className="text-xs text-slate-500">Material Type</div>
                    <div className="mt-1 font-mono text-base font-semibold text-slate-900">
                      {analysis.primaryMaterial}
                    </div>
                  </div>

                  <div>
                    <div className="text-xs text-slate-500">Filament Color</div>
                    <div className="mt-1 flex items-center gap-2">
                      <span
                        className="h-4 w-4 shrink-0 rounded-xs border border-slate-300"
                        style={{ backgroundColor: analysis.primaryColorHex }}
                        aria-hidden="true"
                      />
                      <span className="truncate text-sm font-semibold text-slate-900">
                        {analysis.primaryColorName}
                      </span>
                    </div>
                    <div className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums">
                      {analysis.primaryColorHex}
                    </div>
                  </div>

                  <div>
                    <div className="text-xs text-slate-500">Estimated Print Time</div>
                    <div className="mt-1 font-mono text-base font-semibold text-emerald-700 tabular-nums">
                      {analysis.estimatedTimeFormatted}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500">
                      Source: {analysis.estimationSource.replace(/_/g, ' ')}
                    </div>
                  </div>

                  <div>
                    <div className="text-xs text-slate-500">Filament Usage</div>
                    <div className="mt-1 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                      {analysis.totalWeightGrams > 0 ? `${analysis.totalWeightGrams} g` : '—'}
                      {analysis.totalLengthMeters > 0 ? ` · ${analysis.totalLengthMeters} m` : ''}
                    </div>
                  </div>

                  <div>
                    <div className="text-xs text-slate-500">Layer / Nozzle</div>
                    <div className="mt-1 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                      {analysis.layerHeightMm ? `${analysis.layerHeightMm} mm` : '—'}
                      {analysis.nozzleDiameterMm ? ` · Ø${analysis.nozzleDiameterMm}` : ''}
                    </div>
                  </div>

                  <div>
                    <div className="text-xs text-slate-500">Recommended Fleet</div>
                    <div className="mt-1 font-mono text-sm font-semibold text-slate-900">
                      Bambu {analysis.recommendedPrinterClass}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500">
                      {analysis.requiresHighTempEnclosure
                        ? 'Enclosed high-temp required'
                        : 'Standard open-frame compatible'}
                    </div>
                  </div>
                </div>

                {analysis.filaments.length > 1 && (
                  <div className="border-t border-slate-100 pt-4">
                    <div className="text-xs font-medium text-slate-600">
                      Multi-Color / AMS Filament Breakdown ({analysis.filaments.length} slots)
                    </div>
                    <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {analysis.filaments.map((slot) => (
                        <div
                          key={slot.slotIndex}
                          className="flex items-center justify-between border border-slate-200 px-3 py-2 text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="h-3.5 w-3.5 shrink-0 rounded-xs border border-slate-300"
                              style={{ backgroundColor: slot.colorHex }}
                            />
                            <span className="font-mono text-slate-500">#{slot.slotIndex}</span>
                            <span className="font-medium text-slate-900 truncate">
                              {slot.materialType} · {slot.colorName}
                            </span>
                          </div>
                          <span className="font-mono text-slate-600 tabular-nums shrink-0 ml-2">
                            {slot.usedGrams > 0 ? `${slot.usedGrams}g` : slot.colorHex}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {analysis.previewImageDataUrl && (
                  <div className="flex items-center gap-4 border-t border-slate-100 pt-4">
                    <img
                      src={analysis.previewImageDataUrl}
                      alt="Sliced build plate preview"
                      referrerPolicy="no-referrer"
                      className="h-20 w-20 rounded-md border border-slate-200 bg-slate-50 object-contain"
                    />
                    <div className="text-xs text-slate-600">
                      <div className="font-medium text-slate-900">Embedded Build Plate Preview</div>
                      <div className="mt-0.5">
                        {analysis.slicerPrinterModel || 'Bambu Studio Profile'}
                        {analysis.bedType ? ` · ${analysis.bedType}` : ''}
                      </div>
                    </div>
                  </div>
                )}

                {analysis.warnings.length > 0 && (
                  <div className="border-t border-slate-100 pt-3 text-xs text-amber-700">
                    {analysis.warnings.map((w, idx) => (
                      <div key={idx} className="flex items-start gap-1.5">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>{w}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right: Student Info Submission Form */}
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="flex flex-col justify-between rounded-lg border border-slate-200 bg-white p-6 lg:col-span-5"
        >
          <div className="space-y-4">
            <div className="border-b border-slate-100 pb-4">
              <h2 className="text-base font-semibold text-slate-900">Student Print Details</h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Your file is locked safely for teacher download and queued automatically.
              </p>
            </div>

            <div>
              <label htmlFor="studentName" className="block text-xs font-medium text-slate-700">
                Student Name *
              </label>
              <input
                id="studentName"
                type="text"
                required
                maxLength={80}
                value={studentName}
                onChange={(e) => setStudentName(e.target.value)}
                placeholder="e.g., Maya Lin"
                className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
              />
            </div>

            <div>
              <label htmlFor="projectTitle" className="block text-xs font-medium text-slate-700">
                Project Title *
              </label>
              <input
                id="projectTitle"
                type="text"
                required
                maxLength={120}
                value={projectTitle}
                onChange={(e) => setProjectTitle(e.target.value)}
                placeholder="e.g., Autonomous Rover Wheel Hub"
                className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
              />
            </div>

            <div>
              <label htmlFor="classPeriod" className="block text-xs font-medium text-slate-700">
                Class / Period
              </label>
              <input
                id="classPeriod"
                type="text"
                maxLength={40}
                value={classPeriod}
                onChange={(e) => setClassPeriod(e.target.value)}
                placeholder="e.g., Period 3 Engineering"
                className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
              />
            </div>

            <div>
              <label htmlFor="printNotes" className="block text-xs font-medium text-slate-700">
                Notes for Teacher
              </label>
              <textarea
                id="printNotes"
                rows={3}
                maxLength={400}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional tolerances, brim/support notes, or deadline..."
                className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
              />
            </div>
          </div>

          <div className="mt-6 border-t border-slate-100 pt-5">
            <button
              type="submit"
              disabled={!selectedFile || isAnalyzing || isSubmitting}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Scheduling onto Fleet...
                </>
              ) : (
                <>
                  Submit &amp; Optimize Schedule
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
            <p className="mt-2.5 text-center text-xs text-slate-500">
              Scheduler automatically clusters matching materials &amp; colors to minimize spool swaps.
            </p>
          </div>
        </form>
      </div>
    </div>
  );
};
