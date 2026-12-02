import type {
  AmsSlot,
  PrintJobTeacher,
  PrinterUnit,
  ScheduleMetrics,
} from '../src/types/printFleet.ts';

function makeSlot(
  slotNumber: 1 | 2 | 3 | 4,
  material: string,
  colorHex: string,
  colorName: string
): AmsSlot {
  return { slotNumber, material, colorHex, colorName };
}

export function createDefaultFleet(): PrinterUnit[] {
  const a1Configs: Array<AmsSlot[]> = [
    [
      makeSlot(1, 'PLA', '#00AE42', 'Bambu Green'),
      makeSlot(2, 'PLA', '#FFFFFF', 'Jade White'),
      makeSlot(3, 'PLA', '#1E1E1E', 'Matte Charcoal'),
      makeSlot(4, 'PLA', '#FF6A13', 'Bambu Orange'),
    ],
    [
      makeSlot(1, 'PLA', '#FFFFFF', 'Jade White'),
      makeSlot(2, 'PLA', '#0056B8', 'Cobalt Blue'),
      makeSlot(3, 'PLA', '#FEC600', 'Sunflower Yellow'),
      makeSlot(4, 'PLA', '#1E1E1E', 'Matte Charcoal'),
    ],
    [
      makeSlot(1, 'PLA', '#1E1E1E', 'Matte Charcoal'),
      makeSlot(2, 'PLA', '#C12E1F', 'Bambu Red'),
      makeSlot(3, 'PLA', '#9B9EA0', 'Ash Gray'),
      makeSlot(4, 'PLA', '#FFFFFF', 'Jade White'),
    ],
    [
      makeSlot(1, 'PLA', '#FF6A13', 'Bambu Orange'),
      makeSlot(2, 'PLA', '#00AE42', 'Bambu Green'),
      makeSlot(3, 'PLA', '#FFFFFF', 'Jade White'),
      makeSlot(4, 'TPU', '#1E1E1E', 'Matte Charcoal'),
    ],
    [
      makeSlot(1, 'PETG', '#0056B8', 'Cobalt Blue'),
      makeSlot(2, 'PETG', '#FFFFFF', 'Jade White'),
      makeSlot(3, 'PETG', '#1E1E1E', 'Matte Charcoal'),
      makeSlot(4, 'PETG', '#FF6A13', 'Bambu Orange'),
    ],
    [
      makeSlot(1, 'PLA', '#C12E1F', 'Bambu Red'),
      makeSlot(2, 'PLA', '#FEC600', 'Sunflower Yellow'),
      makeSlot(3, 'PLA', '#0056B8', 'Cobalt Blue'),
      makeSlot(4, 'PLA', '#FFFFFF', 'Jade White'),
    ],
  ];

  const a1Units: PrinterUnit[] = a1Configs.map((amsSlots, idx) => ({
    id: `A1-0${idx + 1}`,
    name: `Bambu Lab A1 #${idx + 1}`,
    model: 'A1',
    status: 'operational',
    loadedMaterial: amsSlots[0].material,
    loadedColorHex: amsSlots[0].colorHex,
    loadedColorName: amsSlots[0].colorName,
    amsSlots,
    buildVolumeMm: { x: 256, y: 256, z: 256 },
    supportedMaterials: ['PLA', 'PLA+', 'PLA-CF', 'PETG', 'TPU', 'PVA'],
    notes: 'Open-frame high-speed bed-slinger with 4-slot AMS.',
  }));

  const h2cConfigs: Array<AmsSlot[]> = [
    [
      makeSlot(1, 'ABS', '#1E1E1E', 'Matte Charcoal'),
      makeSlot(2, 'ABS', '#FFFFFF', 'Jade White'),
      makeSlot(3, 'ASA', '#9B9EA0', 'Ash Gray'),
      makeSlot(4, 'PA-CF', '#1E1E1E', 'Matte Charcoal'),
    ],
    [
      makeSlot(1, 'ASA', '#FFFFFF', 'Jade White'),
      makeSlot(2, 'ABS', '#C12E1F', 'Bambu Red'),
      makeSlot(3, 'ABS', '#0056B8', 'Cobalt Blue'),
      makeSlot(4, 'PC', '#E2E8F0', 'Translucent Clear'),
    ],
  ];

  const h2cUnits: PrinterUnit[] = h2cConfigs.map((amsSlots, idx) => ({
    id: `H2C-0${idx + 1}`,
    name: `Bambu Lab H2C #${idx + 1}`,
    model: 'H2C',
    status: 'operational',
    loadedMaterial: amsSlots[0].material,
    loadedColorHex: amsSlots[0].colorHex,
    loadedColorName: amsSlots[0].colorName,
    amsSlots,
    buildVolumeMm: { x: 325, y: 320, z: 325 },
    supportedMaterials: [
      'ABS',
      'ASA',
      'PA',
      'PA-CF',
      'PAHT-CF',
      'PC',
      'PET-CF',
      'PLA',
      'PETG',
      'TPU',
    ],
    notes: 'Enclosed actively heated chamber with 4-slot AMS for engineering & multi-color parts.',
  }));

  return [...a1Units, ...h2cUnits];
}

interface SimulatedAmsSlot {
  material: string;
  colorHex: string;
  lastUsedOrder: number;
}

function getJobRequiredFilaments(job: PrintJobTeacher): Array<{ material: string; colorHex: string }> {
  if (Array.isArray(job.filaments) && job.filaments.length > 0) {
    const active = job.filaments.filter((f) => f.usedGrams > 0 || job.filaments.length <= 4);
    const seen = new Set<string>();
    const unique: Array<{ material: string; colorHex: string }> = [];
    for (const f of active.slice(0, 4)) {
      const mat = f.materialType.toUpperCase();
      const col = f.colorHex.toUpperCase();
      const key = `${mat}:${col}`;
      if (!seen.has(key)) {
        seen.add(key);
        unique.push({ material: mat, colorHex: col });
      }
    }
    if (unique.length > 0) return unique;
  }
  return [
    {
      material: job.primaryMaterial.toUpperCase(),
      colorHex: job.primaryColorHex.toUpperCase(),
    },
  ];
}

function evaluateAmsChangeover(
  currentSlots: SimulatedAmsSlot[],
  job: PrintJobTeacher,
  useSequenceTick: number,
  mutate: boolean
): { changeoverMinutes: number; matchedSlots: number; totalRequired: number } {
  const required = getJobRequiredFilaments(job);
  const working = mutate ? currentSlots : currentSlots.map((s) => ({ ...s }));
  let changeoverMinutes = 0;
  let matchedSlots = 0;

  for (const req of required) {
    const exact = working.find(
      (s) => s.material === req.material && s.colorHex === req.colorHex
    );
    if (exact) {
      exact.lastUsedOrder = useSequenceTick;
      matchedSlots += 1;
      continue;
    }

    // Need to swap a spool into one of the 4 AMS slots
    // Prefer replacing a slot of the same material family (4m spool swap) over a different material (10m purge/swap)
    const sameMatCandidates = working
      .filter((s) => s.material === req.material)
      .sort((a, b) => a.lastUsedOrder - b.lastUsedOrder);

    if (sameMatCandidates.length > 0) {
      sameMatCandidates[0].colorHex = req.colorHex;
      sameMatCandidates[0].lastUsedOrder = useSequenceTick;
      changeoverMinutes += 4;
    } else {
      const lruSlot = [...working].sort((a, b) => a.lastUsedOrder - b.lastUsedOrder)[0];
      if (lruSlot) {
        lruSlot.material = req.material;
        lruSlot.colorHex = req.colorHex;
        lruSlot.lastUsedOrder = useSequenceTick;
      }
      changeoverMinutes += 10;
    }
  }

  return {
    changeoverMinutes,
    matchedSlots,
    totalRequired: required.length,
  };
}

function isPrinterCompatible(printer: PrinterUnit, job: PrintJobTeacher): boolean {
  if (printer.status === 'maintenance') return false;
  if (job.requiresHighTempEnclosure || job.recommendedPrinterClass === 'H2C') {
    return printer.model === 'H2C';
  }
  return true;
}

export function optimizeFleetSchedule(
  printers: PrinterUnit[],
  jobs: PrintJobTeacher[],
  nowMs: number = Date.now()
): { jobs: PrintJobTeacher[]; metrics: ScheduleMetrics } {
  const updatedJobs = jobs.map((j) => ({ ...j }));

  const printerCursorMs = new Map<string, number>();
  const printerAmsState = new Map<string, SimulatedAmsSlot[]>();
  let tick = 1;

  for (const printer of printers) {
    printerCursorMs.set(printer.id, nowMs);
    const slots =
      Array.isArray(printer.amsSlots) && printer.amsSlots.length === 4
        ? printer.amsSlots.map((s) => ({
            material: s.material.toUpperCase(),
            colorHex: s.colorHex.toUpperCase(),
            lastUsedOrder: 0,
          }))
        : [
            {
              material: printer.loadedMaterial.toUpperCase(),
              colorHex: printer.loadedColorHex.toUpperCase(),
              lastUsedOrder: 0,
            },
            { material: printer.loadedMaterial.toUpperCase(), colorHex: '#FFFFFF', lastUsedOrder: 0 },
            { material: printer.loadedMaterial.toUpperCase(), colorHex: '#1E1E1E', lastUsedOrder: 0 },
            { material: printer.loadedMaterial.toUpperCase(), colorHex: '#9B9EA0', lastUsedOrder: 0 },
          ];
    printerAmsState.set(printer.id, slots);
  }

  // 1. Anchor currently printing jobs on their assigned printers
  const printingJobs = updatedJobs
    .filter((j) => j.status === 'printing')
    .sort((a, b) => a.createdAtIso.localeCompare(b.createdAtIso));

  for (const job of printingJobs) {
    const pid = job.assignedPrinterId;
    if (!pid || !printerCursorMs.has(pid)) continue;
    const startMs = job.scheduledStartIso ? Date.parse(job.scheduledStartIso) : nowMs;
    const durationMs = Math.max(60_000, job.estimatedTimeSeconds * 1000);
    const endMs = Math.max(nowMs + 60_000, startMs + durationMs);

    job.scheduledStartIso = new Date(startMs).toISOString();
    job.scheduledEndIso = new Date(endMs).toISOString();
    job.changeoverMinutes = 0;

    if (endMs > (printerCursorMs.get(pid) ?? nowMs)) {
      printerCursorMs.set(pid, endMs);
      const ams = printerAmsState.get(pid);
      if (ams) evaluateAmsChangeover(ams, job, tick++, true);
    }
  }

  // 2. Schedule teacher-pinned queued jobs first
  const queuedJobs = updatedJobs.filter((j) => j.status === 'queued');
  const pinnedQueued = queuedJobs
    .filter((j) => j.manualPrinterOverride && j.assignedPrinterId)
    .sort((a, b) => a.createdAtIso.localeCompare(b.createdAtIso));

  for (const job of pinnedQueued) {
    const printer = printers.find((p) => p.id === job.assignedPrinterId);
    if (!printer || printer.status === 'maintenance') {
      job.assignedPrinterId = null;
      job.scheduledStartIso = null;
      job.scheduledEndIso = null;
      job.changeoverMinutes = 0;
      job.assignmentReason = 'Pinned printer is in maintenance; awaiting reassignment.';
      continue;
    }

    const cursor = printerCursorMs.get(printer.id) ?? nowMs;
    const ams = printerAmsState.get(printer.id)!;
    const evalRes = evaluateAmsChangeover(ams, job, tick++, true);

    const startMs = cursor + evalRes.changeoverMinutes * 60_000;
    const endMs = startMs + Math.max(60_000, job.estimatedTimeSeconds * 1000);

    job.scheduledStartIso = new Date(startMs).toISOString();
    job.scheduledEndIso = new Date(endMs).toISOString();
    job.changeoverMinutes = evalRes.changeoverMinutes;
    job.assignmentReason = `Teacher-pinned to ${printer.id}${
      evalRes.changeoverMinutes === 0
        ? ` (0m AMS match: ${evalRes.matchedSlots}/${evalRes.totalRequired} slots)`
        : ` (+${evalRes.changeoverMinutes}m AMS swap)`
    }`;

    printerCursorMs.set(printer.id, endMs);
  }

  // 3. Auto-optimize all remaining queued jobs across 4-slot AMS printers
  const autoQueued = queuedJobs
    .filter((j) => !j.manualPrinterOverride || !j.assignedPrinterId)
    .sort((a, b) => {
      const aConstrained = a.requiresHighTempEnclosure || a.recommendedPrinterClass === 'H2C' ? 0 : 1;
      const bConstrained = b.requiresHighTempEnclosure || b.recommendedPrinterClass === 'H2C' ? 0 : 1;
      if (aConstrained !== bConstrained) return aConstrained - bConstrained;

      const matCmp = a.primaryMaterial.localeCompare(b.primaryMaterial);
      if (matCmp !== 0) return matCmp;
      const colCmp = a.primaryColorHex.localeCompare(b.primaryColorHex);
      if (colCmp !== 0) return colCmp;
      return b.estimatedTimeSeconds - a.estimatedTimeSeconds;
    });

  let actualTotalChangeovers = 0;
  let actualChangeoverMinutes = 0;

  for (const job of autoQueued) {
    const eligible = printers.filter((p) => isPrinterCompatible(p, job));

    if (eligible.length === 0) {
      job.assignedPrinterId = null;
      job.scheduledStartIso = null;
      job.scheduledEndIso = null;
      job.changeoverMinutes = 0;
      job.assignmentReason =
        job.requiresHighTempEnclosure || job.recommendedPrinterClass === 'H2C'
          ? 'No operational Bambu H2C available for enclosed/large print.'
          : 'All printers currently in maintenance.';
      continue;
    }

    let bestPrinter = eligible[0];
    let bestScore = Number.POSITIVE_INFINITY;
    let bestEval = { changeoverMinutes: 0, matchedSlots: 0, totalRequired: 1 };
    let bestStartMs = nowMs;

    for (const candidate of eligible) {
      const cursor = printerCursorMs.get(candidate.id) ?? nowMs;
      const ams = printerAmsState.get(candidate.id)!;
      const evalRes = evaluateAmsChangeover(ams, job, tick, false);

      const classReservationBiasMs =
        !job.requiresHighTempEnclosure &&
        job.recommendedPrinterClass === 'A1' &&
        candidate.model === 'H2C'
          ? 45 * 60_000
          : 0;

      const startMs = cursor + evalRes.changeoverMinutes * 60_000;
      const score = startMs + classReservationBiasMs;

      if (score < bestScore) {
        bestScore = score;
        bestPrinter = candidate;
        bestEval = evalRes;
        bestStartMs = startMs;
      }
    }

    // Commit chosen AMS state mutation
    const chosenAms = printerAmsState.get(bestPrinter.id)!;
    evaluateAmsChangeover(chosenAms, job, tick++, true);

    const endMs = bestStartMs + Math.max(60_000, job.estimatedTimeSeconds * 1000);
    job.assignedPrinterId = bestPrinter.id;
    job.scheduledStartIso = new Date(bestStartMs).toISOString();
    job.scheduledEndIso = new Date(endMs).toISOString();
    job.changeoverMinutes = bestEval.changeoverMinutes;

    if (bestEval.changeoverMinutes > 0) {
      actualTotalChangeovers += 1;
      actualChangeoverMinutes += bestEval.changeoverMinutes;
    }

    const isExactMatch = bestEval.changeoverMinutes === 0;
    if (job.requiresHighTempEnclosure) {
      job.assignmentReason = isExactMatch
        ? `Matched ${job.primaryMaterial} in ${bestPrinter.id} AMS (${bestEval.matchedSlots}/${bestEval.totalRequired} slots, 0m swap).`
        : `Routed high-temp ${job.primaryMaterial} to enclosed ${bestPrinter.id} (+${bestEval.changeoverMinutes}m AMS prep).`;
    } else if (bestPrinter.model === 'H2C') {
      job.assignmentReason = `Overflowed to ${bestPrinter.id} to balance fleet wait time (+${bestEval.changeoverMinutes}m AMS prep).`;
    } else if (isExactMatch) {
      job.assignmentReason = `Matched ${job.primaryMaterial} ${job.primaryColorName} inside ${bestPrinter.id} 4-slot AMS (0m swap).`;
    } else if (bestEval.changeoverMinutes === 4) {
      job.assignmentReason = `Same ${job.primaryMaterial} family on ${bestPrinter.id} (+4m AMS slot swap).`;
    } else {
      job.assignmentReason = `Earliest balanced slot on ${bestPrinter.id} (+${bestEval.changeoverMinutes}m AMS changeover).`;
    }

    printerCursorMs.set(bestPrinter.id, endMs);
  }

  // 4. Compute naive round-robin baseline without AMS optimization
  let naiveChangeovers = 0;
  let naiveChangeoverMinutes = 0;
  const naiveSorted = updatedJobs
    .filter((j) => j.status === 'queued')
    .sort((a, b) => a.createdAtIso.localeCompare(b.createdAtIso));

  const naiveAmsState = new Map<string, SimulatedAmsSlot[]>();
  printers.forEach((p) => {
    const slots =
      Array.isArray(p.amsSlots) && p.amsSlots.length === 4
        ? p.amsSlots.map((s) => ({
            material: s.material.toUpperCase(),
            colorHex: s.colorHex.toUpperCase(),
            lastUsedOrder: 0,
          }))
        : [
            {
              material: p.loadedMaterial.toUpperCase(),
              colorHex: p.loadedColorHex.toUpperCase(),
              lastUsedOrder: 0,
            },
            { material: p.loadedMaterial.toUpperCase(), colorHex: '#FFFFFF', lastUsedOrder: 0 },
            { material: p.loadedMaterial.toUpperCase(), colorHex: '#1E1E1E', lastUsedOrder: 0 },
            { material: p.loadedMaterial.toUpperCase(), colorHex: '#9B9EA0', lastUsedOrder: 0 },
          ];
    naiveAmsState.set(p.id, slots);
  });

  naiveSorted.forEach((job, idx) => {
    const eligible = printers.filter((p) => isPrinterCompatible(p, job));
    if (eligible.length === 0) return;
    const rrPrinter = eligible[idx % eligible.length];
    const evalRes = evaluateAmsChangeover(naiveAmsState.get(rrPrinter.id)!, job, idx + 1, true);
    if (evalRes.changeoverMinutes > 0) {
      naiveChangeovers += 1;
      naiveChangeoverMinutes += evalRes.changeoverMinutes;
    }
  });

  // 5. Aggregate Fleet Metrics
  const activeJobs = updatedJobs.filter((j) => j.status === 'queued' || j.status === 'printing');
  const totalQueuedJobs = updatedJobs.filter((j) => j.status === 'queued').length;
  const totalPrintingJobs = updatedJobs.filter((j) => j.status === 'printing').length;
  const totalCompletedJobs = updatedJobs.filter((j) => j.status === 'completed').length;

  let totalQueuedMinutes = 0;
  let a1LoadMinutes = 0;
  let h2cLoadMinutes = 0;
  let maxEndMs = nowMs;

  for (const job of activeJobs) {
    const mins = Math.round(job.estimatedTimeSeconds / 60);
    totalQueuedMinutes += mins;
    if (job.assignedPrinterId?.startsWith('H2C')) {
      h2cLoadMinutes += mins;
    } else if (job.assignedPrinterId?.startsWith('A1')) {
      a1LoadMinutes += mins;
    }
    if (job.scheduledEndIso) {
      const end = Date.parse(job.scheduledEndIso);
      if (end > maxEndMs) maxEndMs = end;
    }
  }

  const makespanMinutes =
    activeJobs.length > 0 ? Math.max(1, Math.round((maxEndMs - nowMs) / 60_000)) : 0;
  const operationalCount = printers.filter((p) => p.status !== 'maintenance').length;
  const fleetUtilizationPct =
    makespanMinutes > 0 && operationalCount > 0
      ? Math.min(100, Math.round((totalQueuedMinutes / (makespanMinutes * operationalCount)) * 100))
      : 0;

  return {
    jobs: updatedJobs,
    metrics: {
      totalQueuedJobs,
      totalPrintingJobs,
      totalCompletedJobs,
      totalQueuedMinutes,
      makespanMinutes,
      estimatedClearTimeIso: activeJobs.length > 0 ? new Date(maxEndMs).toISOString() : null,
      changeoversSavedCount: Math.max(0, naiveChangeovers - actualTotalChangeovers),
      estimatedMinutesSaved: Math.max(0, naiveChangeoverMinutes - actualChangeoverMinutes),
      fleetUtilizationPct,
      a1LoadMinutes,
      h2cLoadMinutes,
    },
  };
}
