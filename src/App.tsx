/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { FleetView } from './components/FleetView.tsx';
import { TeacherVaultView } from './components/TeacherVaultView.tsx';
import { UploadView } from './components/UploadView.tsx';
import type { FleetPublicPayload, PrintJobPublic } from './types/printFleet.ts';

type ActiveTab = 'upload' | 'fleet' | 'teacher';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('upload');
  const [fleet, setFleet] = useState<FleetPublicPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [teacherToken, setTeacherToken] = useState<string | null>(null);

  const fetchFleet = useCallback(async () => {
    try {
      const res = await fetch('/api/fleet');
      if (!res.ok) throw new Error('Could not load printer fleet.');
      const data = (await res.json()) as FleetPublicPayload;
      setFleet(data);
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to reach print queue server.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchFleet();
    const timer = window.setInterval(() => {
      void fetchFleet();
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [fetchFleet]);

  function handleJobSubmitted(_job: PrintJobPublic): void {
    void fetchFleet();
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-[1320px] items-center justify-between gap-8 px-6 py-4">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('upload')}
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 text-left focus-visible:outline-2 focus-visible:outline-emerald-600"
          >
            BambuLab Queue
          </button>

          {/* Zone 2: Clean Single-Line Nav Links */}
          <nav
            aria-label="Primary"
            className="flex items-center gap-6 overflow-x-auto text-sm font-medium"
          >
            {(
              [
                { id: 'upload', label: 'Upload Print' },
                { id: 'fleet', label: 'Printer Fleet' },
                { id: 'teacher', label: 'Teacher Vault' },
              ] as const
            ).map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`border-b-2 py-1 transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'border-emerald-600 text-slate-900'
                      : 'border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 Primary Action */}
          <div className="hidden shrink-0 sm:block">
            {activeTab === 'teacher' && teacherToken ? (
              <button
                type="button"
                onClick={() => setTeacherToken(null)}
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                Lock Vault
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setActiveTab('upload')}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 whitespace-nowrap shrink-0"
              >
                Submit Print
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1320px] px-6 py-8">
        {loading ? (
          <div className="flex min-h-[420px] items-center justify-center rounded-lg border border-slate-200 bg-white">
            <div className="flex items-center gap-2.5 text-sm text-slate-600">
              <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
              Loading 6× Bambu A1 &amp; 2× Bambu H2C fleet...
            </div>
          </div>
        ) : loadError || !fleet ? (
          <div className="rounded-lg border border-red-200 bg-white p-8 text-center">
            <p className="text-sm font-semibold text-red-700">
              {loadError || 'Unable to load printer fleet.'}
            </p>
            <button
              type="button"
              onClick={() => void fetchFleet()}
              className="mt-4 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              Retry Connection
            </button>
          </div>
        ) : (
          <>
            {activeTab === 'upload' && <UploadView onJobSubmitted={handleJobSubmitted} />}
            {activeTab === 'fleet' && <FleetView fleet={fleet} />}
            {activeTab === 'teacher' && (
              <TeacherVaultView
                token={teacherToken}
                onTokenChange={setTeacherToken}
                onPublicFleetSync={setFleet}
              />
            )}
          </>
        )}
      </main>
    </div>
  );
}
