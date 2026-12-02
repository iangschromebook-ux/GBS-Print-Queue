import fs from 'fs';
import path from 'path';
import type {
  PrintJobPublic,
  PrintJobTeacher,
  PrinterUnit,
} from '../src/types/printFleet.ts';
import { createDefaultFleet } from './scheduler.ts';

export interface FleetStoreData {
  printers: PrinterUnit[];
  jobs: PrintJobTeacher[];
  teacherPasscodeHash: string | null;
}

export const DATA_DIR = path.resolve(process.cwd(), 'data');
export const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');
const STORE_PATH = path.resolve(DATA_DIR, 'fleet-store.json');

function ensureDataDirs(): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

export function loadStore(): FleetStoreData {
  ensureDataDirs();
  if (!fs.existsSync(STORE_PATH)) {
    const initial: FleetStoreData = {
      printers: createDefaultFleet(),
      jobs: [],
      teacherPasscodeHash: null,
    };
    saveStore(initial);
    return initial;
  }

  try {
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<FleetStoreData>;
    const defaults = createDefaultFleet();
    const printers =
      Array.isArray(parsed.printers) && parsed.printers.length === 8
        ? parsed.printers.map((p, idx) => {
            if (Array.isArray(p.amsSlots) && p.amsSlots.length === 4) {
              return p;
            }
            const fallback = defaults[idx] || defaults[0];
            const amsSlots = fallback.amsSlots.map((slot, sIdx) =>
              sIdx === 0
                ? {
                    slotNumber: 1 as const,
                    material: p.loadedMaterial || slot.material,
                    colorHex: p.loadedColorHex || slot.colorHex,
                    colorName: p.loadedColorName || slot.colorName,
                  }
                : slot
            );
            return { ...p, amsSlots };
          })
        : defaults;
    const jobs = Array.isArray(parsed.jobs) ? parsed.jobs : [];
    const teacherPasscodeHash =
      typeof parsed.teacherPasscodeHash === 'string'
        ? parsed.teacherPasscodeHash
        : null;
    return { printers, jobs, teacherPasscodeHash };
  } catch {
    const fallback: FleetStoreData = {
      printers: createDefaultFleet(),
      jobs: [],
      teacherPasscodeHash: null,
    };
    saveStore(fallback);
    return fallback;
  }
}

export function saveStore(data: FleetStoreData): void {
  ensureDataDirs();
  const tmpPath = `${STORE_PATH}.tmp.${process.pid}`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, STORE_PATH);
}

export function toPublicJob(job: PrintJobTeacher): PrintJobPublic {
  const {
    storedFilename: _storedFilename,
    downloadCount: _downloadCount,
    lastDownloadedAtIso: _lastDownloadedAtIso,
    ...publicFields
  } = job;
  return publicFields;
}

export function resolveSafeUploadPath(storedFilename: string): string | null {
  if (!storedFilename || storedFilename.includes('\0')) return null;
  const resolved = path.resolve(UPLOADS_DIR, storedFilename);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
    return null;
  }
  return resolved;
}
