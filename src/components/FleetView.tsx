import React from 'react';
import type { FleetPublicPayload } from '../types/printFleet.ts';

interface FleetViewProps {
  fleet: FleetPublicPayload;
}

export const FleetView: React.FC<FleetViewProps> = ({ fleet }) => {
  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200 pb-5">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Lab Printer Fleet &amp; Loaded AMS Colors (6 × Bambu A1, 2 × Bambu H2C)
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Each printer has 1 AMS unit with 4 loaded filament spots. Check available materials and
          colors before slicing in Bambu Studio.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
        {fleet.printers.map((printer) => {
          const slots = printer.amsSlots || [];
          return (
            <div
              key={printer.id}
              className="flex flex-col justify-between rounded-lg border border-slate-200 bg-white p-5"
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-base font-semibold text-slate-900">
                    {printer.id}
                  </span>
                  <span
                    className={`text-xs font-medium ${
                      printer.status === 'maintenance'
                        ? 'text-red-600'
                        : printer.status === 'printing'
                          ? 'text-emerald-700'
                          : 'text-slate-600'
                    }`}
                  >
                    {printer.status === 'maintenance'
                      ? 'Maintenance'
                      : printer.status === 'printing'
                        ? 'Printing'
                        : 'Operational'}
                  </span>
                </div>

                <div className="mt-0.5 text-xs text-slate-500">
                  {printer.name} · {printer.buildVolumeMm.x}×{printer.buildVolumeMm.y}×
                  {printer.buildVolumeMm.z} mm
                </div>

                <div className="mt-4 border-t border-slate-100 pt-3">
                  <div className="text-[11px] font-medium text-slate-500">
                    AMS 4 Color Spots
                  </div>
                  <div className="mt-2 space-y-1.5">
                    {slots.map((slot) => (
                      <div
                        key={slot.slotNumber}
                        className="flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-mono text-[11px] text-slate-400">
                            {slot.slotNumber}
                          </span>
                          <span
                            className="h-3.5 w-3.5 shrink-0 rounded-xs border border-slate-300"
                            style={{ backgroundColor: slot.colorHex }}
                            aria-hidden="true"
                          />
                          <span className="truncate text-slate-700">{slot.colorName}</span>
                        </div>
                        <span className="font-mono text-[11px] font-medium text-slate-900 shrink-0">
                          {slot.material}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="mt-4 border-t border-slate-100 pt-3 text-[11px] text-slate-500">
                Supports: {printer.supportedMaterials.slice(0, 6).join(', ')}
                {printer.supportedMaterials.length > 6 ? '…' : ''}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
