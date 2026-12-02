import JSZip from 'jszip';

export interface SamplePreset {
  id: 'pla_keychain' | 'petg_bracket' | 'abs_gearbox';
  label: string;
  filename: string;
  material: string;
  colorHex: string;
  predictionSeconds: number;
  weightGrams: number;
  lengthMeters: number;
  printerModel: string;
  layerHeight: string;
}

export const SAMPLE_PRESETS: SamplePreset[] = [
  {
    id: 'pla_keychain',
    label: 'PLA Engineering Keychain (Bambu A1)',
    filename: 'engineering_keychain_PLA.gcode.3mf',
    material: 'PLA',
    colorHex: '#00AE42',
    predictionSeconds: 2520, // 42m
    weightGrams: 18.4,
    lengthMeters: 6.17,
    printerModel: 'Bambu Lab A1',
    layerHeight: '0.2',
  },
  {
    id: 'petg_bracket',
    label: 'PETG Robotics Sensor Mount (Bambu A1)',
    filename: 'robotics_sensor_mount_PETG.gcode.3mf',
    material: 'PETG',
    colorHex: '#0056B8',
    predictionSeconds: 4980, // 1h 23m
    weightGrams: 46.2,
    lengthMeters: 15.1,
    printerModel: 'Bambu Lab A1',
    layerHeight: '0.2',
  },
  {
    id: 'abs_gearbox',
    label: 'ABS High-Temp Gearbox Housing (Bambu H2C)',
    filename: 'gearbox_housing_ABS.gcode.3mf',
    material: 'ABS',
    colorHex: '#1E1E1E',
    predictionSeconds: 7680, // 2h 8m
    weightGrams: 84.5,
    lengthMeters: 33.8,
    printerModel: 'Bambu Lab H2C',
    layerHeight: '0.16',
  },
];

export async function generateSampleBambu3mfBuffer(presetId: string): Promise<{
  buffer: Buffer;
  filename: string;
}> {
  const preset = SAMPLE_PRESETS.find((p) => p.id === presetId) ?? SAMPLE_PRESETS[0];
  const zip = new JSZip();

  const hours = Math.floor(preset.predictionSeconds / 3600);
  const mins = Math.floor((preset.predictionSeconds % 3600) / 60);
  const secs = preset.predictionSeconds % 60;
  const formattedTime =
    hours > 0 ? `${hours}h ${mins}m ${secs}s` : `${mins}m ${secs}s`;

  const sliceInfoXml = `<?xml version="1.0" encoding="UTF-8"?>
<config>
  <header>
    <header_item key="X-BBL-Client-Type" value="slicer"/>
    <header_item key="X-BBL-Client-Version" value="01.10.01.50"/>
  </header>
  <plate>
    <metadata key="index" value="1"/>
    <metadata key="printer_model_id" value="${preset.printerModel.includes('H2C') ? 'H2C' : 'N2S'}"/>
    <metadata key="nozzle_diameters" value="0.4"/>
    <metadata key="prediction" value="${preset.predictionSeconds}"/>
    <metadata key="weight" value="${preset.weightGrams}"/>
    <object identify_id="1" name="${preset.label}" skipped="false"/>
    <filament id="1" tray_info_idx="GFL99" type="${preset.material}" color="${preset.colorHex}" used_m="${preset.lengthMeters}" used_g="${preset.weightGrams}"/>
  </plate>
</config>`;

  const projectSettingsJson = JSON.stringify(
    {
      printer_model: preset.printerModel,
      curr_bed_type: 'Textured PEI Plate',
      layer_height: preset.layerHeight,
      nozzle_diameter: ['0.4'],
      filament_type: [preset.material],
      filament_colour: [preset.colorHex],
      filament_settings_id: [`Bambu ${preset.material} Basic @BBL`],
      printable_area: ['0x0', '256x0', '256x256', '0x256'],
    },
    null,
    2
  );

  const gcodeContent = `; BambuStudio Sample Sliced File
; HEADER_BLOCK_START
; total estimated time: ${formattedTime}
; model printing time: ${formattedTime}
; printer_model = ${preset.printerModel}
; nozzle_diameter = 0.4
; layer_height = ${preset.layerHeight}
; filament_type = ${preset.material}
; filament_colour = ${preset.colorHex}
; total filament weight [g] : ${preset.weightGrams}
; total filament length [mm] : ${Math.round(preset.lengthMeters * 1000)}
; HEADER_BLOCK_END
G90
M83
G28
G1 Z5 F3000
G1 X50 Y50 F6000
G1 X120 Y50 E4.2 F2400
G1 X120 Y120 E4.2 F2400
G1 X50 Y120 E4.2 F2400
G1 X50 Y50 E4.2 F2400
M104 S0
M140 S0
M84
`;

  zip.file('Metadata/slice_info.config', sliceInfoXml);
  zip.file('Metadata/project_settings.config', projectSettingsJson);
  zip.file('Metadata/plate_1.gcode', gcodeContent);

  const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
  return { buffer, filename: preset.filename };
}
