import crypto from 'crypto';
import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import type {
  AmsSlot,
  FleetPublicPayload,
  JobStatus,
  PrintJobTeacher,
  PrinterStatus,
  TeacherJobsPayload,
} from './src/types/printFleet.ts';
import {
  claimFirstRunPasscode,
  extractBearerToken,
  getAuthConfigurationStatus,
  issueTeacherToken,
  requireTeacherAuth,
  verifyTeacherPasscode,
  verifyTeacherToken,
} from './server/auth.ts';
import {
  matchFilamentColorName,
  normalizeHexColor,
  normalizeMaterialType,
  parseBambuStudioFile,
} from './server/bambuParser.ts';
import { SAMPLE_PRESETS, generateSampleBambu3mfBuffer } from './server/sampleGenerator.ts';
import { optimizeFleetSchedule } from './server/scheduler.ts';
import {
  UPLOADS_DIR,
  loadStore,
  resolveSafeUploadPath,
  saveStore,
  toPublicJob,
} from './server/store.ts';

dotenv.config();

const PORT = 3000;
const MAX_UPLOAD_BYTES = 100 * 1024 * 1024; // 100 MB

function getValidatedExtension(filename: string): '.gcode.3mf' | '.3mf' | '.gcode' | null {
  const lower = filename.toLowerCase().trim();
  if (lower.endsWith('.gcode.3mf')) return '.gcode.3mf';
  if (lower.endsWith('.3mf')) return '.3mf';
  if (lower.endsWith('.gcode')) return '.gcode';
  return null;
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_UPLOAD_BYTES,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    if (!getValidatedExtension(file.originalname)) {
      cb(new Error('Only .gcode.3mf, .3mf, or .gcode files from Bambu Studio are supported.'));
      return;
    }
    cb(null, true);
  },
});

function sanitizeDownloadFilename(name: string): string {
  const base = path.basename(name).replace(/[^\w.\-() ]+/g, '_').trim();
  return base || 'sliced_print.gcode.3mf';
}

function buildPublicFleet(): FleetPublicPayload {
  const store = loadStore();
  return {
    printers: store.printers,
    generatedAtIso: new Date().toISOString(),
  };
}

function buildTeacherPayload(): TeacherJobsPayload {
  const store = loadStore();
  const { jobs, metrics } = optimizeFleetSchedule(store.printers, store.jobs);
  store.jobs = jobs;
  saveStore(store);

  return {
    printers: store.printers,
    jobs,
    metrics,
    generatedAtIso: new Date().toISOString(),
  };
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  // Health endpoint
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Public hardware & 4-slot AMS status (no student job schedule exposed)
  app.get('/api/fleet', (_req, res) => {
    try {
      res.json(buildPublicFleet());
    } catch {
      res.status(500).json({ error: 'Failed to load printer fleet.' });
    }
  });

  // Sample Bambu Studio .gcode.3mf presets for testing
  app.get('/api/samples', (_req, res) => {
    res.json({ presets: SAMPLE_PRESETS });
  });

  app.get('/api/samples/:presetId', async (req, res) => {
    try {
      const { buffer, filename } = await generateSampleBambu3mfBuffer(req.params.presetId);
      res.setHeader('Content-Type', 'application/vnd.ms-package.3dmanufacturing-3dmodel+xml');
      res.setHeader('Content-Disposition', `attachment; filename="${sanitizeDownloadFilename(filename)}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(buffer);
    } catch {
      res.status(500).json({ error: 'Could not generate sample sliced file.' });
    }
  });

  // Public file analyzer (previews extracted material, color, and print time before submit)
  app.post('/api/analyze', upload.single('file'), async (req, res) => {
    try {
      if (!req.file) {
        res.status(400).json({ error: 'No print file uploaded.' });
        return;
      }
      const metadata = await parseBambuStudioFile(req.file.buffer, req.file.originalname);
      res.json({ metadata });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to parse Bambu Studio file.';
      res.status(400).json({ error: message });
    }
  });

  // Public student print job submission
  app.post('/api/jobs', upload.single('file'), async (req, res) => {
    try {
      if (!req.file) {
        res.status(400).json({ error: 'Please attach a sliced .gcode.3mf, .3mf, or .gcode file.' });
        return;
      }

      const ext = getValidatedExtension(req.file.originalname);
      if (!ext) {
        res.status(400).json({ error: 'Unsupported file extension.' });
        return;
      }

      const studentName = String(req.body.studentName || '').trim().slice(0, 80);
      const projectTitle = String(req.body.projectTitle || '').trim().slice(0, 120);
      const classPeriod = String(req.body.classPeriod || '').trim().slice(0, 40);
      const notes = String(req.body.notes || '').trim().slice(0, 400);

      if (!studentName) {
        res.status(400).json({ error: 'Student name is required.' });
        return;
      }
      if (!projectTitle) {
        res.status(400).json({ error: 'Project title is required.' });
        return;
      }

      const parsed = await parseBambuStudioFile(req.file.buffer, req.file.originalname);

      const jobId = `job_${crypto.randomUUID().slice(0, 8)}`;
      const storedFilename = `${jobId}_${crypto.randomBytes(6).toString('hex')}${ext}`;
      const targetPath = resolveSafeUploadPath(storedFilename);
      if (!targetPath) {
        res.status(500).json({ error: 'Storage path validation failed.' });
        return;
      }

      fs.writeFileSync(targetPath, req.file.buffer);

      const newJob: PrintJobTeacher = {
        id: jobId,
        projectTitle,
        studentName,
        classPeriod: classPeriod || 'General Lab',
        notes,
        originalFilename: sanitizeDownloadFilename(req.file.originalname),
        storedFilename,
        fileFormat: parsed.fileFormat,
        fileSizeBytes: parsed.fileSizeBytes,
        primaryMaterial: parsed.primaryMaterial,
        primaryColorHex: parsed.primaryColorHex,
        primaryColorName: parsed.primaryColorName,
        filaments: parsed.filaments,
        isMultiColor: parsed.isMultiColor,
        estimatedTimeSeconds: parsed.estimatedTimeSeconds,
        totalWeightGrams: parsed.totalWeightGrams,
        totalLengthMeters: parsed.totalLengthMeters,
        layerHeightMm: parsed.layerHeightMm,
        nozzleDiameterMm: parsed.nozzleDiameterMm,
        slicerPrinterModel: parsed.slicerPrinterModel,
        recommendedPrinterClass: parsed.recommendedPrinterClass,
        requiresHighTempEnclosure: parsed.requiresHighTempEnclosure,
        previewImageDataUrl: parsed.previewImageDataUrl,
        status: 'queued',
        assignedPrinterId: null,
        manualPrinterOverride: false,
        scheduledStartIso: null,
        scheduledEndIso: null,
        changeoverMinutes: 0,
        assignmentReason: 'Pending optimization',
        createdAtIso: new Date().toISOString(),
        downloadCount: 0,
        lastDownloadedAtIso: null,
      };

      const store = loadStore();
      store.jobs.push(newJob);
      const { jobs } = optimizeFleetSchedule(store.printers, store.jobs);
      store.jobs = jobs;
      saveStore(store);

      const scheduledJob = jobs.find((j) => j.id === jobId) || newJob;

      res.status(201).json({
        job: toPublicJob(scheduledJob),
        parsed,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Upload failed.';
      res.status(400).json({ error: message });
    }
  });

  // Teacher Auth Status
  app.get('/api/teacher/auth-status', (req, res) => {
    const config = getAuthConfigurationStatus();
    const token = extractBearerToken(req);
    const authenticated = verifyTeacherToken(token);
    res.json({
      authenticated,
      usesEnvPasscode: config.usesEnvPasscode,
      needsFirstRunSetup: config.needsFirstRunSetup,
    });
  });

  // First-Run Teacher Passcode Claim (only available when TEACHER_PASSCODE env is unset & no hash exists)
  app.post('/api/teacher/setup', (req, res) => {
    const passcode = String(req.body?.passcode || '').trim();
    if (passcode.length < 6) {
      res.status(400).json({ error: 'Choose a teacher passcode of at least 6 characters.' });
      return;
    }

    const result = claimFirstRunPasscode(passcode);
    if (!result.ok) {
      res.status(409).json({ error: result.error });
      return;
    }

    const { token, expiresAtIso } = issueTeacherToken();
    res.status(201).json({ token, expiresAtIso });
  });

  // Teacher Sign-In
  app.post('/api/teacher/login', (req, res) => {
    const config = getAuthConfigurationStatus();
    if (config.needsFirstRunSetup) {
      res.status(400).json({ error: 'Set up the initial teacher passcode first.' });
      return;
    }
    const passcode = String(req.body?.passcode || '');
    if (!passcode || !verifyTeacherPasscode(passcode)) {
      res.status(401).json({ error: 'Invalid teacher passcode.' });
      return;
    }
    const { token, expiresAtIso } = issueTeacherToken();
    res.json({ token, expiresAtIso });
  });

  // Locked Teacher Routes
  app.get('/api/teacher/jobs', requireTeacherAuth, (_req, res) => {
    res.json(buildTeacherPayload());
  });

  app.get('/api/teacher/jobs/:id/download', requireTeacherAuth, (req, res) => {
    const store = loadStore();
    const job = store.jobs.find((j) => j.id === req.params.id);
    if (!job) {
      res.status(404).json({ error: 'Print job not found.' });
      return;
    }

    const filePath = resolveSafeUploadPath(job.storedFilename);
    if (!filePath || !fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Stored sliced file is missing on server.' });
      return;
    }

    job.downloadCount += 1;
    job.lastDownloadedAtIso = new Date().toISOString();
    saveStore(store);

    const safeName = sanitizeDownloadFilename(job.originalFilename);
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(filePath);
  });

  app.patch('/api/teacher/jobs/:id', requireTeacherAuth, (req, res) => {
    const store = loadStore();
    const job = store.jobs.find((j) => j.id === req.params.id);
    if (!job) {
      res.status(404).json({ error: 'Print job not found.' });
      return;
    }

    const allowedStatuses = new Set<JobStatus>(['queued', 'printing', 'completed', 'cancelled']);
    if (req.body?.status !== undefined) {
      const nextStatus = String(req.body.status) as JobStatus;
      if (!allowedStatuses.has(nextStatus)) {
        res.status(400).json({ error: 'Invalid job status.' });
        return;
      }
      job.status = nextStatus;
      if (nextStatus === 'printing' && !job.scheduledStartIso) {
        job.scheduledStartIso = new Date().toISOString();
      }
    }

    if (req.body?.assignedPrinterId !== undefined) {
      const pid = req.body.assignedPrinterId === null ? null : String(req.body.assignedPrinterId);
      if (pid !== null && !store.printers.some((p) => p.id === pid)) {
        res.status(400).json({ error: 'Target printer not found.' });
        return;
      }
      job.assignedPrinterId = pid;
      job.manualPrinterOverride = pid !== null;
    }

    if (typeof req.body?.manualPrinterOverride === 'boolean') {
      job.manualPrinterOverride = req.body.manualPrinterOverride;
    }

    if (typeof req.body?.notes === 'string') {
      job.notes = req.body.notes.trim().slice(0, 400);
    }

    const { jobs, metrics } = optimizeFleetSchedule(store.printers, store.jobs);
    store.jobs = jobs;
    saveStore(store);

    res.json({
      printers: store.printers,
      jobs,
      metrics,
      generatedAtIso: new Date().toISOString(),
    });
  });

  app.delete('/api/teacher/jobs/:id', requireTeacherAuth, (req, res) => {
    const store = loadStore();
    const idx = store.jobs.findIndex((j) => j.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Print job not found.' });
      return;
    }

    const [removed] = store.jobs.splice(idx, 1);
    const filePath = resolveSafeUploadPath(removed.storedFilename);
    if (filePath && fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }

    const { jobs, metrics } = optimizeFleetSchedule(store.printers, store.jobs);
    store.jobs = jobs;
    saveStore(store);

    res.json({
      printers: store.printers,
      jobs,
      metrics,
      generatedAtIso: new Date().toISOString(),
    });
  });

  app.post('/api/teacher/schedule/optimize', requireTeacherAuth, (req, res) => {
    const store = loadStore();
    const clearOverrides = Boolean(req.body?.clearOverrides);
    if (clearOverrides) {
      for (const job of store.jobs) {
        if (job.status === 'queued') {
          job.manualPrinterOverride = false;
        }
      }
    }
    const { jobs, metrics } = optimizeFleetSchedule(store.printers, store.jobs);
    store.jobs = jobs;
    saveStore(store);

    res.json({
      printers: store.printers,
      jobs,
      metrics,
      generatedAtIso: new Date().toISOString(),
    });
  });

  app.patch('/api/teacher/printers/:id', requireTeacherAuth, (req, res) => {
    const store = loadStore();
    const printer = store.printers.find((p) => p.id === req.params.id);
    if (!printer) {
      res.status(404).json({ error: 'Printer not found.' });
      return;
    }

    const allowedPrinterStatuses = new Set<PrinterStatus>(['operational', 'printing', 'maintenance']);
    if (req.body?.status !== undefined) {
      const nextStatus = String(req.body.status) as PrinterStatus;
      if (!allowedPrinterStatuses.has(nextStatus)) {
        res.status(400).json({ error: 'Invalid printer status.' });
        return;
      }
      printer.status = nextStatus;
    }

    if (Array.isArray(req.body?.amsSlots) && req.body.amsSlots.length === 4) {
      const updatedSlots: AmsSlot[] = req.body.amsSlots.map((rawSlot: Record<string, unknown>, idx: number) => {
        const mat =
          typeof rawSlot?.material === 'string' && rawSlot.material.trim()
            ? normalizeMaterialType(rawSlot.material)
            : printer.amsSlots[idx]?.material || 'PLA';
        const hex =
          typeof rawSlot?.colorHex === 'string' && rawSlot.colorHex.trim()
            ? normalizeHexColor(rawSlot.colorHex)
            : printer.amsSlots[idx]?.colorHex || '#00AE42';
        const colorName =
          typeof rawSlot?.colorName === 'string' && rawSlot.colorName.trim()
            ? rawSlot.colorName.trim().slice(0, 40)
            : matchFilamentColorName(hex);
        return {
          slotNumber: (idx + 1) as 1 | 2 | 3 | 4,
          material: mat,
          colorHex: hex,
          colorName,
        };
      });
      printer.amsSlots = updatedSlots;
      printer.loadedMaterial = updatedSlots[0].material;
      printer.loadedColorHex = updatedSlots[0].colorHex;
      printer.loadedColorName = updatedSlots[0].colorName;
    } else {
      if (typeof req.body?.loadedMaterial === 'string' && req.body.loadedMaterial.trim()) {
        printer.loadedMaterial = normalizeMaterialType(req.body.loadedMaterial);
        if (printer.amsSlots[0]) {
          printer.amsSlots[0].material = printer.loadedMaterial;
        }
      }

      if (typeof req.body?.loadedColorHex === 'string' && req.body.loadedColorHex.trim()) {
        const hex = normalizeHexColor(req.body.loadedColorHex);
        printer.loadedColorHex = hex;
        printer.loadedColorName =
          typeof req.body?.loadedColorName === 'string' && req.body.loadedColorName.trim()
            ? req.body.loadedColorName.trim().slice(0, 40)
            : matchFilamentColorName(hex);
        if (printer.amsSlots[0]) {
          printer.amsSlots[0].colorHex = hex;
          printer.amsSlots[0].colorName = printer.loadedColorName;
        }
      }
    }

    if (typeof req.body?.notes === 'string') {
      printer.notes = req.body.notes.trim().slice(0, 200);
    }

    const { jobs, metrics } = optimizeFleetSchedule(store.printers, store.jobs);
    store.jobs = jobs;
    saveStore(store);

    res.json({
      printers: store.printers,
      jobs,
      metrics,
      generatedAtIso: new Date().toISOString(),
    });
  });

  // Multer & upload error handler
  app.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        res.status(413).json({ error: 'File exceeds the 100 MB upload limit.' });
        return;
      }
      res.status(400).json({ error: err.message });
      return;
    }
    if (err instanceof Error) {
      res.status(400).json({ error: err.message });
      return;
    }
    next(err);
  });

  // Vite dev middleware or static dist serving
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`BambuLab Fleet Queue server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
