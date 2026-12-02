import JSZip from 'jszip';
import type { FilamentSlot, ParsedBambuMetadata, PrinterModel } from '../src/types/printFleet.ts';

interface KnownColor {
  name: string;
  hex: string;
}

const BAMBU_FILAMENT_PALETTE: KnownColor[] = [
  { name: 'Jade White', hex: '#FFFFFF' },
  { name: 'Ivory White', hex: '#F4F1EA' },
  { name: 'Matte Charcoal', hex: '#1E1E1E' },
  { name: 'Jet Black', hex: '#000000' },
  { name: 'Bambu Green', hex: '#00AE42' },
  { name: 'Mistletoe Green', hex: '#3F8E43' },
  { name: 'Pine Green', hex: '#1E5631' },
  { name: 'Bambu Orange', hex: '#FF6A13' },
  { name: 'Mandarin Orange', hex: '#F97316' },
  { name: 'Bambu Red', hex: '#C12E1F' },
  { name: 'Scarlet Red', hex: '#DE4343' },
  { name: 'Cobalt Blue', hex: '#0056B8' },
  { name: 'Sky Blue', hex: '#56B7E6' },
  { name: 'Navy Blue', hex: '#042F56' },
  { name: 'Sunflower Yellow', hex: '#FEC600' },
  { name: 'Lemon Yellow', hex: '#F7D959' },
  { name: 'Indigo Purple', hex: '#482960' },
  { name: 'Lilac Purple', hex: '#AE96D4' },
  { name: 'Hot Pink', hex: '#F55A74' },
  { name: 'Magenta', hex: '#EC008C' },
  { name: 'Cyan', hex: '#0086D6' },
  { name: 'Ash Gray', hex: '#9B9EA0' },
  { name: 'Dark Gray', hex: '#545454' },
  { name: 'Silver', hex: '#A6A9AA' },
  { name: 'Gold', hex: '#E4BD68' },
  { name: 'Bronze', hex: '#847D48' },
  { name: 'Desert Tan', hex: '#D3C5A3' },
  { name: 'Cocoa Brown', hex: '#6F5034' },
  { name: 'Translucent Clear', hex: '#E2E8F0' },
];

const HIGH_TEMP_MATERIALS = new Set([
  'ABS',
  'ASA',
  'PA',
  'PA6',
  'PA12',
  'PA-CF',
  'PA6-CF',
  'PA12-CF',
  'PAHT-CF',
  'PC',
  'PC-FR',
  'PET-CF',
  'PPA-CF',
  'PPS',
  'PPS-CF',
]);

const MATERIAL_DENSITY_G_CM3: Record<string, number> = {
  PLA: 1.24,
  'PLA+': 1.24,
  'PLA-CF': 1.29,
  PETG: 1.27,
  'PETG-CF': 1.29,
  ABS: 1.04,
  ASA: 1.07,
  TPU: 1.21,
  PA: 1.14,
  'PA-CF': 1.20,
  'PAHT-CF': 1.24,
  PC: 1.20,
  PVA: 1.23,
};

export function normalizeHexColor(raw: string | undefined | null): string {
  if (!raw) return '#94A3B8';
  const cleaned = raw.trim().replace(/^["']|["']$/g, '').replace(/^#/, '');
  if (/^[0-9A-Fa-f]{8}$/.test(cleaned)) {
    // Bambu occasionally stores RGBA or ARGB; take RRGGBB first 6 chars
    return `#${cleaned.slice(0, 6).toUpperCase()}`;
  }
  if (/^[0-9A-Fa-f]{6}$/.test(cleaned)) {
    return `#${cleaned.toUpperCase()}`;
  }
  if (/^[0-9A-Fa-f]{3}$/.test(cleaned)) {
    return `#${cleaned
      .split('')
      .map((c) => c + c)
      .join('')
      .toUpperCase()}`;
  }
  return '#94A3B8';
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) || 0;
  const g = parseInt(clean.slice(2, 4), 16) || 0;
  const b = parseInt(clean.slice(4, 6), 16) || 0;
  return { r, g, b };
}

export function matchFilamentColorName(hex: string): string {
  const normalized = normalizeHexColor(hex);
  const exact = BAMBU_FILAMENT_PALETTE.find((c) => c.hex === normalized);
  if (exact) return exact.name;

  const target = hexToRgb(normalized);
  let best = BAMBU_FILAMENT_PALETTE[0];
  let bestDist = Number.POSITIVE_INFINITY;

  for (const candidate of BAMBU_FILAMENT_PALETTE) {
    const rgb = hexToRgb(candidate.hex);
    const dr = target.r - rgb.r;
    const dg = target.g - rgb.g;
    const db = target.b - rgb.b;
    // Weighted perceptual Euclidean distance
    const dist = 2 * dr * dr + 4 * dg * dg + 3 * db * db;
    if (dist < bestDist) {
      bestDist = dist;
      best = candidate;
    }
  }
  return best.name;
}

export function formatDurationSeconds(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  const days = Math.floor(safe / 86400);
  const hours = Math.floor((safe % 86400) / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;

  if (days > 0) return `${days}d ${hours}h ${minutes}m`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m ${seconds}s`;
  return `${seconds}s`;
}

export function normalizeMaterialType(raw: string | undefined | null): string {
  if (!raw) return 'PLA';
  const cleaned = raw
    .trim()
    .replace(/^["']|["']$/g, '')
    .toUpperCase();
  if (!cleaned || cleaned === 'UNKNOWN') return 'PLA';
  if (cleaned.startsWith('PLA-CF') || cleaned.includes('PLA CF')) return 'PLA-CF';
  if (cleaned.startsWith('PLA')) return 'PLA';
  if (cleaned.startsWith('PETG-CF') || cleaned.includes('PETG CF')) return 'PETG-CF';
  if (cleaned.startsWith('PETG')) return 'PETG';
  if (cleaned.startsWith('PAHT')) return 'PAHT-CF';
  if (cleaned.startsWith('PA-CF') || cleaned.startsWith('PA6-CF') || cleaned.startsWith('PA12-CF')) return 'PA-CF';
  if (cleaned.startsWith('PA')) return 'PA';
  if (cleaned.startsWith('ABS')) return 'ABS';
  if (cleaned.startsWith('ASA')) return 'ASA';
  if (cleaned.startsWith('TPU')) return 'TPU';
  if (cleaned.startsWith('PC')) return 'PC';
  if (cleaned.startsWith('PVA')) return 'PVA';
  return cleaned.split(/[\s@]/)[0] || 'PLA';
}

export function parseDurationTextToSeconds(text: string): number {
  if (!text) return 0;
  let seconds = 0;
  const dMatch = text.match(/(\d+)\s*d/i);
  const hMatch = text.match(/(\d+)\s*h/i);
  const mMatch = text.match(/(\d+)\s*m(?!m)/i);
  const sMatch = text.match(/(\d+)\s*s/i);
  if (dMatch) seconds += parseInt(dMatch[1], 10) * 86400;
  if (hMatch) seconds += parseInt(hMatch[1], 10) * 3600;
  if (mMatch) seconds += parseInt(mMatch[1], 10) * 60;
  if (sMatch) seconds += parseInt(sMatch[1], 10);
  if (seconds > 0) return seconds;

  // Fallback hh:mm:ss format
  const colonMatch = text.match(/(\d+):(\d{2}):(\d{2})/);
  if (colonMatch) {
    return (
      parseInt(colonMatch[1], 10) * 3600 +
      parseInt(colonMatch[2], 10) * 60 +
      parseInt(colonMatch[3], 10)
    );
  }
  return 0;
}

function splitSemicolonOrCommaList(value: string): string[] {
  const cleaned = value.trim().replace(/^\[|\]$/g, '');
  const delimiter = cleaned.includes(';') ? ';' : ',';
  return cleaned
    .split(delimiter)
    .map((item) => item.trim().replace(/^["']|["']$/g, ''))
    .filter(Boolean);
}

interface GcodeAnalysis {
  estimatedSeconds: number;
  source: 'gcode_header' | 'gcode_kinematics' | 'fallback';
  materials: string[];
  colors: string[];
  usedGramsList: number[];
  totalWeightGrams: number;
  totalLengthMeters: number;
  layerHeightMm: number | null;
  nozzleDiameterMm: number | null;
  printerModel: string | null;
  bedType: string | null;
  profileNames: string[];
}

function parseGcodeContent(gcodeText: string): GcodeAnalysis {
  const lines = gcodeText.split(/\r?\n/);
  const commentLines: string[] = [];

  // Header & footer usually hold all Bambu Studio metadata; sample first 300 and last 300 lines for speed + scan comments
  const headCount = Math.min(lines.length, 400);
  for (let i = 0; i < headCount; i++) {
    if (lines[i].trimStart().startsWith(';')) commentLines.push(lines[i]);
  }
  const tailStart = Math.max(headCount, lines.length - 400);
  for (let i = tailStart; i < lines.length; i++) {
    if (lines[i].trimStart().startsWith(';')) commentLines.push(lines[i]);
  }

  let estimatedSeconds = 0;
  let source: GcodeAnalysis['source'] = 'fallback';
  let materials: string[] = [];
  let colors: string[] = [];
  let usedGramsList: number[] = [];
  let totalWeightGrams = 0;
  let totalLengthMeters = 0;
  let layerHeightMm: number | null = null;
  let nozzleDiameterMm: number | null = null;
  let printerModel: string | null = null;
  let bedType: string | null = null;
  let profileNames: string[] = [];

  for (const rawLine of commentLines) {
    const line = rawLine.trim();

    // Time estimations
    const totalEstMatch = line.match(/total estimated time\s*:\s*([^;]+)/i);
    if (totalEstMatch) {
      const parsed = parseDurationTextToSeconds(totalEstMatch[1]);
      if (parsed > 0) {
        estimatedSeconds = parsed;
        source = 'gcode_header';
      }
    }
    if (estimatedSeconds === 0) {
      const modelTimeMatch = line.match(/model printing time\s*:\s*([^;]+)/i);
      if (modelTimeMatch) {
        const parsed = parseDurationTextToSeconds(modelTimeMatch[1]);
        if (parsed > 0) {
          estimatedSeconds = parsed;
          source = 'gcode_header';
        }
      }
    }
    if (estimatedSeconds === 0) {
      const prusaTimeMatch = line.match(/estimated printing time.*?=\s*(.+)$/i);
      if (prusaTimeMatch) {
        const parsed = parseDurationTextToSeconds(prusaTimeMatch[1]);
        if (parsed > 0) {
          estimatedSeconds = parsed;
          source = 'gcode_header';
        }
      }
    }
    if (estimatedSeconds === 0) {
      const curaTimeMatch = line.match(/^;\s*TIME\s*:\s*(\d+)/i);
      if (curaTimeMatch) {
        estimatedSeconds = parseInt(curaTimeMatch[1], 10);
        source = 'gcode_header';
      }
    }

    // Material type
    const matMatch = line.match(/^;\s*filament_type\s*[=:]\s*(.+)$/i);
    if (matMatch) {
      materials = splitSemicolonOrCommaList(matMatch[1]).map(normalizeMaterialType);
    }

    // Filament color
    const colMatch = line.match(/^;\s*(?:filament_colour|filament_color)\s*[=:]\s*(.+)$/i);
    if (colMatch) {
      colors = splitSemicolonOrCommaList(colMatch[1]).map(normalizeHexColor);
    }

    // Filament profile names
    const profMatch = line.match(/^;\s*filament_settings_id\s*[=:]\s*(.+)$/i);
    if (profMatch) {
      profileNames = splitSemicolonOrCommaList(profMatch[1]);
    }

    // Filament used grams per extruder
    const usedGMatch = line.match(/^;\s*filament used \[g\]\s*[=:]\s*(.+)$/i);
    if (usedGMatch) {
      usedGramsList = splitSemicolonOrCommaList(usedGMatch[1])
        .map((v) => parseFloat(v))
        .filter((n) => Number.isFinite(n) && n >= 0);
    }

    // Total filament weight [g]
    const totalWMatch = line.match(/^;\s*total filament weight \[g\]\s*[=:]\s*([\d.]+)/i);
    if (totalWMatch) {
      const val = parseFloat(totalWMatch[1]);
      if (Number.isFinite(val)) totalWeightGrams = val;
    }

    // Total filament length [mm] or [m]
    const totalLmmMatch = line.match(/^;\s*total filament length \[mm\]\s*[=:]\s*([\d.]+)/i);
    if (totalLmmMatch) {
      const val = parseFloat(totalLmmMatch[1]);
      if (Number.isFinite(val)) totalLengthMeters = val / 1000;
    }
    const usedMmMatch = line.match(/^;\s*filament used \[mm\]\s*[=:]\s*(.+)$/i);
    if (usedMmMatch && totalLengthMeters === 0) {
      const sumMm = splitSemicolonOrCommaList(usedMmMatch[1])
        .map((v) => parseFloat(v))
        .filter((n) => Number.isFinite(n))
        .reduce((a, b) => a + b, 0);
      if (sumMm > 0) totalLengthMeters = sumMm / 1000;
    }

    // Layer height & nozzle
    const lhMatch = line.match(/^;\s*layer_height\s*[=:]\s*([\d.]+)/i);
    if (lhMatch) {
      const val = parseFloat(lhMatch[1]);
      if (Number.isFinite(val)) layerHeightMm = val;
    }
    const nozzleMatch = line.match(/^;\s*nozzle_diameter\s*[=:]\s*([\d.,;]+)/i);
    if (nozzleMatch) {
      const first = splitSemicolonOrCommaList(nozzleMatch[1])[0];
      const val = parseFloat(first);
      if (Number.isFinite(val)) nozzleDiameterMm = val;
    }

    // Printer model & bed type
    const modelMatch = line.match(/^;\s*printer_model\s*[=:]\s*(.+)$/i);
    if (modelMatch) {
      printerModel = modelMatch[1].trim().replace(/^["']|["']$/g, '');
    }
    const bedMatch = line.match(/^;\s*curr_bed_type\s*[=:]\s*(.+)$/i);
    if (bedMatch) {
      bedType = bedMatch[1].trim().replace(/^["']|["']$/g, '');
    }
  }

  // Fallback: Kinematic G0/G1 estimator when headers don't include time or extrusion
  if (estimatedSeconds === 0 || totalWeightGrams === 0) {
    let x = 0;
    let y = 0;
    let z = 0;
    let e = 0;
    let f = 3000; // mm/min
    let relativeExtrusion = true; // Bambu Studio uses M83 by default
    let totalMoveSeconds = 0;
    let totalExtrudedMm = 0;
    let moveLines = 0;

    for (const rawLine of lines) {
      const code = rawLine.split(';')[0].trim();
      if (!code) continue;
      if (code.startsWith('M82')) {
        relativeExtrusion = false;
        continue;
      }
      if (code.startsWith('M83')) {
        relativeExtrusion = true;
        continue;
      }
      if (code.startsWith('G92')) {
        const eVal = code.match(/E([-+]?\d*\.?\d+)/i);
        if (eVal) e = parseFloat(eVal[1]);
        continue;
      }
      if (code.startsWith('G0') || code.startsWith('G1')) {
        moveLines++;
        const xMatch = code.match(/X([-+]?\d*\.?\d+)/i);
        const yMatch = code.match(/Y([-+]?\d*\.?\d+)/i);
        const zMatch = code.match(/Z([-+]?\d*\.?\d+)/i);
        const eMatch = code.match(/E([-+]?\d*\.?\d+)/i);
        const fMatch = code.match(/F([-+]?\d*\.?\d+)/i);

        if (fMatch) {
          const newF = parseFloat(fMatch[1]);
          if (newF > 0) f = newF;
        }

        const nx = xMatch ? parseFloat(xMatch[1]) : x;
        const ny = yMatch ? parseFloat(yMatch[1]) : y;
        const nz = zMatch ? parseFloat(zMatch[1]) : z;
        const dist = Math.hypot(nx - x, ny - y, nz - z);
        x = nx;
        y = ny;
        z = nz;

        if (eMatch) {
          const eVal = parseFloat(eMatch[1]);
          if (relativeExtrusion) {
            if (eVal > 0) totalExtrudedMm += eVal;
          } else {
            if (eVal > e) totalExtrudedMm += eVal - e;
            e = eVal;
          }
        }

        if (dist > 0 && f > 0) {
          totalMoveSeconds += (dist / (f / 60)) * 1.18; // ~18% acceleration/cornering overhead
        }
      }
    }

    if (estimatedSeconds === 0 && moveLines > 0) {
      estimatedSeconds = Math.max(60, Math.round(totalMoveSeconds + 180)); // +3m Bambu calibration/heatup
      source = 'gcode_kinematics';
    }
    if (totalLengthMeters === 0 && totalExtrudedMm > 0) {
      totalLengthMeters = totalExtrudedMm / 1000;
    }
    if (totalWeightGrams === 0 && totalLengthMeters > 0) {
      const mat = materials[0] || 'PLA';
      const density = MATERIAL_DENSITY_G_CM3[mat] || 1.24;
      // 1.75mm filament cross-section = 2.40528 mm^2 -> 2.40528 cm^3 per meter
      totalWeightGrams = Math.round(totalLengthMeters * 2.40528 * density * 10) / 10;
    }
  }

  if (totalWeightGrams === 0 && usedGramsList.length > 0) {
    totalWeightGrams = usedGramsList.reduce((a, b) => a + b, 0);
  }

  return {
    estimatedSeconds,
    source,
    materials,
    colors,
    usedGramsList,
    totalWeightGrams: Math.round(totalWeightGrams * 100) / 100,
    totalLengthMeters: Math.round(totalLengthMeters * 100) / 100,
    layerHeightMm,
    nozzleDiameterMm,
    printerModel,
    bedType,
    profileNames,
  };
}

function parseXmlAttributes(tag: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRegex = /([a-zA-Z0-9_:-]+)\s*=\s*"([^"]*)"/g;
  let match: RegExpExecArray | null;
  while ((match = attrRegex.exec(tag)) !== null) {
    attrs[match[1]] = match[2];
  }
  return attrs;
}

export async function parseBambuStudioFile(
  buffer: Buffer,
  fileName: string
): Promise<ParsedBambuMetadata> {
  const lowerName = fileName.toLowerCase();
  const warnings: string[] = [];

  let fileFormat: ParsedBambuMetadata['fileFormat'] = 'gcode';
  if (lowerName.endsWith('.gcode.3mf')) {
    fileFormat = 'gcode.3mf';
  } else if (lowerName.endsWith('.3mf')) {
    fileFormat = '3mf';
  }

  let estimatedTimeSeconds = 0;
  let estimationSource: ParsedBambuMetadata['estimationSource'] = 'fallback';
  let totalWeightGrams = 0;
  let totalLengthMeters = 0;
  let layerHeightMm: number | null = null;
  let nozzleDiameterMm: number | null = null;
  let slicerPrinterModel: string | null = null;
  let bedType: string | null = null;
  let plateCount = 1;
  let previewImageDataUrl: string | null = null;
  let filaments: FilamentSlot[] = [];
  let maxDimensionMm = 0;

  if (fileFormat === '3mf' || fileFormat === 'gcode.3mf') {
    const zip = await JSZip.loadAsync(buffer);

    // 1. Parse Metadata/slice_info.config (Bambu Studio's authoritative sliced XML)
    const sliceInfoEntry = zip.file('Metadata/slice_info.config');
    if (sliceInfoEntry) {
      const xml = await sliceInfoEntry.async('string');
      const plateBlocks = xml.match(/<plate>[\s\S]*?<\/plate>/g) || [];
      if (plateBlocks.length > 0) {
        plateCount = plateBlocks.length;
      }

      let xmlPredictionSeconds = 0;
      let xmlWeight = 0;
      const filamentMap = new Map<number, FilamentSlot>();

      const metaMatches = xml.match(/<metadata\b[^>]*\/?>/g) || [];
      for (const tag of metaMatches) {
        const attrs = parseXmlAttributes(tag);
        if (attrs.key === 'prediction' && attrs.value) {
          const val = parseFloat(attrs.value);
          if (Number.isFinite(val) && val > 0) xmlPredictionSeconds += val;
        }
        if (attrs.key === 'weight' && attrs.value) {
          const val = parseFloat(attrs.value);
          if (Number.isFinite(val) && val > 0) xmlWeight += val;
        }
      }

      const filamentTags = xml.match(/<filament\b[^>]*\/?>/g) || [];
      filamentTags.forEach((tag, idx) => {
        const attrs = parseXmlAttributes(tag);
        const slotIndex = parseInt(attrs.id || String(idx + 1), 10) || idx + 1;
        const materialType = normalizeMaterialType(attrs.type);
        const colorHex = normalizeHexColor(attrs.color);
        const usedGrams = parseFloat(attrs.used_g || '0') || 0;
        const usedMeters = parseFloat(attrs.used_m || '0') || 0;

        const existing = filamentMap.get(slotIndex);
        if (existing) {
          existing.usedGrams = Math.round((existing.usedGrams + usedGrams) * 100) / 100;
          existing.usedMeters = Math.round((existing.usedMeters + usedMeters) * 100) / 100;
        } else {
          filamentMap.set(slotIndex, {
            slotIndex,
            materialType,
            colorHex,
            colorName: matchFilamentColorName(colorHex),
            usedGrams: Math.round(usedGrams * 100) / 100,
            usedMeters: Math.round(usedMeters * 100) / 100,
          });
        }
      });

      if (xmlPredictionSeconds > 0) {
        estimatedTimeSeconds = Math.round(xmlPredictionSeconds);
        estimationSource = 'slice_info_xml';
      }
      if (xmlWeight > 0) {
        totalWeightGrams = Math.round(xmlWeight * 100) / 100;
      }
      if (filamentMap.size > 0) {
        filaments = Array.from(filamentMap.values()).sort((a, b) => a.slotIndex - b.slotIndex);
        if (totalWeightGrams === 0) {
          totalWeightGrams = Math.round(
            filaments.reduce((sum, f) => sum + f.usedGrams, 0) * 100
          ) / 100;
        }
        totalLengthMeters = Math.round(
          filaments.reduce((sum, f) => sum + f.usedMeters, 0) * 100
        ) / 100;
      }
    }

    // 2. Parse Metadata/project_settings.config (JSON settings)
    const projEntry = zip.file('Metadata/project_settings.config');
    if (projEntry) {
      try {
        const projText = await projEntry.async('string');
        const proj = JSON.parse(projText) as Record<string, unknown>;

        if (typeof proj.printer_model === 'string') {
          slicerPrinterModel = proj.printer_model;
        }
        if (typeof proj.curr_bed_type === 'string') {
          bedType = proj.curr_bed_type;
        }
        if (typeof proj.layer_height === 'string' || typeof proj.layer_height === 'number') {
          const lh = parseFloat(String(proj.layer_height));
          if (Number.isFinite(lh)) layerHeightMm = lh;
        }
        if (Array.isArray(proj.nozzle_diameter) && proj.nozzle_diameter.length > 0) {
          const nz = parseFloat(String(proj.nozzle_diameter[0]));
          if (Number.isFinite(nz)) nozzleDiameterMm = nz;
        }
        if (Array.isArray(proj.printable_area)) {
          const coords = proj.printable_area
            .map((pt) => String(pt).split('x').map(Number))
            .filter((pair) => pair.length === 2 && Number.isFinite(pair[0]) && Number.isFinite(pair[1]));
          if (coords.length > 0) {
            const maxX = Math.max(...coords.map((c) => c[0]));
            const maxY = Math.max(...coords.map((c) => c[1]));
            maxDimensionMm = Math.max(maxX, maxY);
          }
        }

        // Enrich or initialize filaments if slice_info didn't list them
        const types = Array.isArray(proj.filament_type) ? proj.filament_type.map(String) : [];
        const colours = Array.isArray(proj.filament_colour) ? proj.filament_colour.map(String) : [];
        const profiles = Array.isArray(proj.filament_settings_id)
          ? proj.filament_settings_id.map(String)
          : [];

        if (filaments.length === 0 && (types.length > 0 || colours.length > 0)) {
          const count = Math.max(types.length, colours.length);
          for (let i = 0; i < count; i++) {
            const hex = normalizeHexColor(colours[i]);
            filaments.push({
              slotIndex: i + 1,
              materialType: normalizeMaterialType(types[i]),
              colorHex: hex,
              colorName: matchFilamentColorName(hex),
              usedGrams: 0,
              usedMeters: 0,
              profileName: profiles[i],
            });
          }
          if (estimationSource === 'fallback') estimationSource = 'project_settings';
        } else {
          for (const slot of filaments) {
            const idx = slot.slotIndex - 1;
            if (!slot.profileName && profiles[idx]) {
              slot.profileName = profiles[idx];
            }
          }
        }
      } catch {
        warnings.push('Could not parse project_settings.config JSON.');
      }
    }

    // 3. Parse embedded Metadata/plate_*.gcode if present
    const gcodeFiles = Object.keys(zip.files)
      .filter((name) => /^Metadata\/plate_\d+\.gcode$/i.test(name) || name.toLowerCase().endsWith('.gcode'))
      .sort();

    if (gcodeFiles.length > 0) {
      let combinedSeconds = 0;
      let combinedWeight = 0;
      let combinedMeters = 0;
      let gcodeParsedAny = false;

      for (const gcodePath of gcodeFiles) {
        const entry = zip.file(gcodePath);
        if (!entry) continue;
        const gcodeText = await entry.async('string');
        const gAnalysis = parseGcodeContent(gcodeText);
        gcodeParsedAny = true;

        if (gAnalysis.estimatedSeconds > 0) combinedSeconds += gAnalysis.estimatedSeconds;
        if (gAnalysis.totalWeightGrams > 0) combinedWeight += gAnalysis.totalWeightGrams;
        if (gAnalysis.totalLengthMeters > 0) combinedMeters += gAnalysis.totalLengthMeters;
        if (!layerHeightMm && gAnalysis.layerHeightMm) layerHeightMm = gAnalysis.layerHeightMm;
        if (!nozzleDiameterMm && gAnalysis.nozzleDiameterMm) nozzleDiameterMm = gAnalysis.nozzleDiameterMm;
        if (!slicerPrinterModel && gAnalysis.printerModel) slicerPrinterModel = gAnalysis.printerModel;
        if (!bedType && gAnalysis.bedType) bedType = gAnalysis.bedType;

        if (filaments.length === 0 && gAnalysis.materials.length > 0) {
          const count = Math.max(gAnalysis.materials.length, gAnalysis.colors.length);
          for (let i = 0; i < count; i++) {
            const hex = normalizeHexColor(gAnalysis.colors[i]);
            filaments.push({
              slotIndex: i + 1,
              materialType: normalizeMaterialType(gAnalysis.materials[i]),
              colorHex: hex,
              colorName: matchFilamentColorName(hex),
              usedGrams: gAnalysis.usedGramsList[i] || 0,
              usedMeters: 0,
              profileName: gAnalysis.profileNames[i],
            });
          }
        }
      }

      if (gcodeParsedAny) {
        if (estimatedTimeSeconds === 0 && combinedSeconds > 0) {
          estimatedTimeSeconds = combinedSeconds;
          estimationSource = 'gcode_header';
        }
        if (totalWeightGrams === 0 && combinedWeight > 0) {
          totalWeightGrams = Math.round(combinedWeight * 100) / 100;
        }
        if (totalLengthMeters === 0 && combinedMeters > 0) {
          totalLengthMeters = Math.round(combinedMeters * 100) / 100;
        }
      }
    } else if (fileFormat === '3mf' && estimatedTimeSeconds === 0) {
      warnings.push(
        'This .3mf file does not contain sliced G-code (export as "Export plate sliced file" / .gcode.3mf from Bambu Studio for exact time estimates).'
      );
    }

    // 4. Extract embedded plate thumbnail PNG if present
    const thumbCandidates = Object.keys(zip.files)
      .filter((name) => /^Metadata\/plate_\d+\.png$/i.test(name))
      .sort();
    if (thumbCandidates.length > 0) {
      const thumbEntry = zip.file(thumbCandidates[0]);
      if (thumbEntry) {
        const pngBuf = await thumbEntry.async('nodebuffer');
        // Verify PNG magic bytes 89 50 4E 47 and cap at 2MB
        const isPng =
          pngBuf.length > 8 &&
          pngBuf.length < 2 * 1024 * 1024 &&
          pngBuf[0] === 0x89 &&
          pngBuf[1] === 0x50 &&
          pngBuf[2] === 0x4e &&
          pngBuf[3] === 0x47;
        if (isPng) {
          previewImageDataUrl = `data:image/png;base64,${pngBuf.toString('base64')}`;
        }
      }
    }
  } else {
    // Raw .gcode file
    const gcodeText = buffer.toString('utf8');
    const gAnalysis = parseGcodeContent(gcodeText);
    estimatedTimeSeconds = gAnalysis.estimatedSeconds;
    estimationSource = gAnalysis.source;
    totalWeightGrams = gAnalysis.totalWeightGrams;
    totalLengthMeters = gAnalysis.totalLengthMeters;
    layerHeightMm = gAnalysis.layerHeightMm;
    nozzleDiameterMm = gAnalysis.nozzleDiameterMm;
    slicerPrinterModel = gAnalysis.printerModel;
    bedType = gAnalysis.bedType;

    const count = Math.max(gAnalysis.materials.length, gAnalysis.colors.length, 1);
    for (let i = 0; i < count; i++) {
      const hex = normalizeHexColor(gAnalysis.colors[i]);
      filaments.push({
        slotIndex: i + 1,
        materialType: normalizeMaterialType(gAnalysis.materials[i]),
        colorHex: hex,
        colorName: matchFilamentColorName(hex),
        usedGrams: gAnalysis.usedGramsList[i] ?? (i === 0 ? totalWeightGrams : 0),
        usedMeters: i === 0 ? totalLengthMeters : 0,
        profileName: gAnalysis.profileNames[i],
      });
    }
  }

  // Ensure at least one primary filament entry exists
  if (filaments.length === 0) {
    const defaultHex = '#00AE42';
    filaments.push({
      slotIndex: 1,
      materialType: 'PLA',
      colorHex: defaultHex,
      colorName: matchFilamentColorName(defaultHex),
      usedGrams: totalWeightGrams,
      usedMeters: totalLengthMeters,
    });
    warnings.push('No explicit filament metadata found; defaulted to PLA.');
  }

  // Pick primary filament by largest gram usage, falling back to first slot
  const activeFilaments = filaments.filter((f) => f.usedGrams > 0);
  const dominantSlot =
    activeFilaments.length > 0
      ? [...activeFilaments].sort((a, b) => b.usedGrams - a.usedGrams)[0]
      : filaments[0];

  if (estimatedTimeSeconds === 0) {
    // Conservative fallback if an unsliced 3MF project was uploaded without G-code
    estimatedTimeSeconds = 2700; // 45 min placeholder
    estimationSource = 'fallback';
    warnings.push('No sliced time found in file; applied 45m baseline estimate.');
  }

  const requiresHighTempEnclosure = filaments.some((f) =>
    HIGH_TEMP_MATERIALS.has(f.materialType.toUpperCase())
  );

  const modelUpper = (slicerPrinterModel || '').toUpperCase();
  const isExplicitH2C =
    modelUpper.includes('H2C') ||
    modelUpper.includes('H2D') ||
    maxDimensionMm > 260;

  const recommendedPrinterClass: PrinterModel =
    requiresHighTempEnclosure || isExplicitH2C ? 'H2C' : 'A1';

  return {
    fileName,
    fileFormat,
    fileSizeBytes: buffer.length,
    primaryMaterial: dominantSlot.materialType,
    primaryColorHex: dominantSlot.colorHex,
    primaryColorName: dominantSlot.colorName,
    filaments,
    isMultiColor: activeFilaments.length > 1 || filaments.length > 1,
    estimatedTimeSeconds,
    estimatedTimeFormatted: formatDurationSeconds(estimatedTimeSeconds),
    totalWeightGrams,
    totalLengthMeters,
    layerHeightMm,
    nozzleDiameterMm,
    slicerPrinterModel,
    bedType,
    plateCount,
    requiresHighTempEnclosure,
    recommendedPrinterClass,
    estimationSource,
    previewImageDataUrl,
    warnings,
  };
}
