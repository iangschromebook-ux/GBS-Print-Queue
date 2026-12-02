export type PrinterModel = 'A1' | 'H2C';

export type PrinterStatus = 'operational' | 'printing' | 'maintenance';

export type JobStatus = 'queued' | 'printing' | 'completed' | 'cancelled';

export interface FilamentSlot {
  slotIndex: number;
  materialType: string;
  colorHex: string;
  colorName: string;
  usedGrams: number;
  usedMeters: number;
  profileName?: string;
}

export interface ParsedBambuMetadata {
  fileName: string;
  fileFormat: 'gcode.3mf' | '3mf' | 'gcode';
  fileSizeBytes: number;
  primaryMaterial: string;
  primaryColorHex: string;
  primaryColorName: string;
  filaments: FilamentSlot[];
  isMultiColor: boolean;
  estimatedTimeSeconds: number;
  estimatedTimeFormatted: string;
  totalWeightGrams: number;
  totalLengthMeters: number;
  layerHeightMm: number | null;
  nozzleDiameterMm: number | null;
  slicerPrinterModel: string | null;
  bedType: string | null;
  plateCount: number;
  requiresHighTempEnclosure: boolean;
  recommendedPrinterClass: PrinterModel;
  estimationSource: 'slice_info_xml' | 'gcode_header' | 'project_settings' | 'gcode_kinematics' | 'fallback';
  previewImageDataUrl: string | null;
  warnings: string[];
}

export interface AmsSlot {
  slotNumber: 1 | 2 | 3 | 4;
  material: string;
  colorHex: string;
  colorName: string;
}

export interface PrinterUnit {
  id: string;
  name: string;
  model: PrinterModel;
  status: PrinterStatus;
  loadedMaterial: string;
  loadedColorHex: string;
  loadedColorName: string;
  amsSlots: AmsSlot[];
  buildVolumeMm: {
    x: number;
    y: number;
    z: number;
  };
  supportedMaterials: string[];
  notes: string;
}

export interface PrintJobPublic {
  id: string;
  projectTitle: string;
  studentName: string;
  classPeriod: string;
  notes: string;
  originalFilename: string;
  fileFormat: 'gcode.3mf' | '3mf' | 'gcode';
  fileSizeBytes: number;
  primaryMaterial: string;
  primaryColorHex: string;
  primaryColorName: string;
  filaments: FilamentSlot[];
  isMultiColor: boolean;
  estimatedTimeSeconds: number;
  totalWeightGrams: number;
  totalLengthMeters: number;
  layerHeightMm: number | null;
  nozzleDiameterMm: number | null;
  slicerPrinterModel: string | null;
  recommendedPrinterClass: PrinterModel;
  requiresHighTempEnclosure: boolean;
  previewImageDataUrl: string | null;
  status: JobStatus;
  assignedPrinterId: string | null;
  manualPrinterOverride: boolean;
  scheduledStartIso: string | null;
  scheduledEndIso: string | null;
  changeoverMinutes: number;
  assignmentReason: string;
  createdAtIso: string;
}

export interface PrintJobTeacher extends PrintJobPublic {
  storedFilename: string;
  downloadCount: number;
  lastDownloadedAtIso: string | null;
}

export interface ScheduleMetrics {
  totalQueuedJobs: number;
  totalPrintingJobs: number;
  totalCompletedJobs: number;
  totalQueuedMinutes: number;
  makespanMinutes: number;
  estimatedClearTimeIso: string | null;
  changeoversSavedCount: number;
  estimatedMinutesSaved: number;
  fleetUtilizationPct: number;
  a1LoadMinutes: number;
  h2cLoadMinutes: number;
}

export interface FleetPublicPayload {
  printers: PrinterUnit[];
  generatedAtIso: string;
}

export interface SchedulePayload {
  printers: PrinterUnit[];
  jobs: PrintJobPublic[];
  metrics: ScheduleMetrics;
  generatedAtIso: string;
}

export interface TeacherJobsPayload {
  printers: PrinterUnit[];
  jobs: PrintJobTeacher[];
  metrics: ScheduleMetrics;
  generatedAtIso: string;
}
