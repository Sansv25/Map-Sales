'use client';

import { useState } from 'react';
import {
  PlaceItem,
  OrderedStop,
  buildGoogleMapsMultiStopUrl,
  formatRouteWhatsAppSummary,
  sanitizeTelHref,
  getSafeHttpUrl,
} from '@/lib/routing';
import { VALID_VISIT_STATUSES, type VisitStatus } from '@/lib/visitAuth';
import { getCategoryDetails, VISIT_STATUS_META } from './utils';
import type { VisitRecord, VisitAuthState } from './types';
import {
  Search,
  ExternalLink,
  Loader2,
  Route,
  Clock,
  Navigation,
  Car,
  Copy,
  Check,
  MapPin,
  Phone,
  Globe,
  Hotel,
  Utensils,
  Briefcase,
  GraduationCap,
  School,
  Lock,
  Unlock,
} from 'lucide-react';

interface HexPlacesTabProps {
  places: PlaceItem[];
  filteredBasePlaces: PlaceItem[];
  displayPlaces: PlaceItem[];
  totalInArea: number;
  loadingPlaces: boolean;
  searchPlace: string;
  onChangeSearchPlace: (val: string) => void;
  categoryFilter: string;
  onChangeCategoryFilter: (cat: string) => void;
  routeError: string | null;
  activeRouteStops: OrderedStop[];
  routeInfo: { totalDistanceKm: number; estimatedDurationMin: number } | null;
  listMode: 'route' | 'all';
  onChangeListMode: (mode: 'route' | 'all') => void;
  generatingRoute: boolean;
  onGenerateRoute: () => void;
  onClearRoute?: () => void;
  routeTargetCount: number;
  userLocation: { lat: number; lon: number } | null;
  uniqueKecamatans: string[];
  sitacWarningCount?: number;
  visits: Record<string, VisitRecord>;
  visitAuth: VisitAuthState;
  onPinLogin: (pin: string, repLabel: string) => Promise<string | null>;
  onPinLogout: () => Promise<void>;
  onSaveVisit: (place: PlaceItem, status: VisitStatus, note?: string) => Promise<string | null>;
}

function CategoryIcon({ cat }: { cat: PlaceItem['category'] }) {
  switch (cat) {
    case 'hotel':
      return <Hotel className="w-3.5 h-3.5 text-rose-600" />;
    case 'kuliner':
      return <Utensils className="w-3.5 h-3.5 text-orange-600" />;
    case 'kantor':
      return <Briefcase className="w-3.5 h-3.5 text-amber-600" />;
    case 'kampus':
      return <GraduationCap className="w-3.5 h-3.5 text-indigo-600" />;
    case 'sekolah':
      return <School className="w-3.5 h-3.5 text-blue-600" />;
  }
}

export default function HexPlacesTab({
  places,
  filteredBasePlaces,
  displayPlaces,
  totalInArea,
  loadingPlaces,
  searchPlace,
  onChangeSearchPlace,
  categoryFilter,
  onChangeCategoryFilter,
  routeError,
  activeRouteStops,
  routeInfo,
  listMode,
  onChangeListMode,
  generatingRoute,
  onGenerateRoute,
  onClearRoute,
  routeTargetCount,
  userLocation,
  uniqueKecamatans,
  sitacWarningCount = 0,
  visits,
  visitAuth,
  onPinLogin,
  onPinLogout,
  onSaveVisit,
}: HexPlacesTabProps) {
  const [copiedWa, setCopiedWa] = useState(false);
  const [showPinForm, setShowPinForm] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [repInput, setRepInput] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [savingPoiId, setSavingPoiId] = useState<string | null>(null);

  const showRouteStops = activeRouteStops.length > 0 && listMode === 'route';

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError(null);
    const err = await onPinLogin(pinInput, repInput);
    if (err) {
      setPinError(err);
    } else {
      setPinInput('');
      setShowPinForm(false);
    }
  };

  return (
    <div className="p-3.5 space-y-3">
      {sitacWarningCount > 0 && (
        <div className="p-2.5 rounded-xl bg-purple-50 border border-purple-200 text-purple-900 text-[11px] leading-snug">
          <strong className="font-bold">⚠️ Perhatian Kendala Izin / SITAC ({sitacWarningCount} zona):</strong> Wilayah ini tercatat ada kendala izin desa, perumahan, atau jalur kabel. Pastikan status izin lapangan aman ke koordinator sebelum menjanjikan jadwal pasang.
        </div>
      )}

      {routeError && (
        <div className="p-2 rounded-xl bg-red-50 border border-red-200 text-red-700 text-[11px]">
          {routeError}
        </div>
      )}

      {activeRouteStops.length > 0 && routeInfo ? (
        <div className="p-2.5 bg-gradient-to-r from-blue-900 via-blue-950 to-indigo-950 text-white rounded-xl shadow-md border border-cyan-400/40 space-y-2 animate-in fade-in duration-150">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1 text-xs font-extrabold text-cyan-300">
              <Route className="w-3.5 h-3.5 text-cyan-400" />
              <span>Garis Rute Aktif di Peta</span>
            </span>
            {onClearRoute && (
              <button
                onClick={onClearRoute}
                className="text-[10px] text-cyan-200/80 hover:text-white underline"
              >
                Sembunyikan Garis
              </button>
            )}
          </div>
          <div className="text-[11px] text-slate-200 flex items-center justify-between">
            <span>{activeRouteStops.length} Titik Stop Optimal</span>
            <span className="font-mono text-cyan-300 font-bold">
              {routeInfo.totalDistanceKm} km • ~{routeInfo.estimatedDurationMin} mnt
            </span>
          </div>

          {(() => {
            const { url: multiMapsUrl, includedCount } = buildGoogleMapsMultiStopUrl(
              activeRouteStops,
              userLocation
            );
            const areaText = uniqueKecamatans.join(', ') || 'Bali';
            const handleCopyWa = async () => {
              const summary = formatRouteWhatsAppSummary(activeRouteStops, routeInfo, areaText);
              try {
                await navigator.clipboard.writeText(summary);
              } catch {
                const ta = document.createElement('textarea');
                ta.value = summary;
                document.body.appendChild(ta);
                ta.select();
                document.execCommand('copy');
                document.body.removeChild(ta);
              }
              setCopiedWa(true);
              setTimeout(() => setCopiedWa(false), 2500);
            };

            return (
              <div className="flex items-center gap-1.5 pt-0.5">
                <a
                  href={multiMapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[10px] font-bold transition-colors shadow-xs"
                  title="Buka navigasi seluruh titik rute di aplikasi Google Maps"
                >
                  <Navigation className="w-3 h-3" />
                  <span>Google Maps ({includedCount} Stop)</span>
                  <ExternalLink className="w-2.5 h-2.5 opacity-80" />
                </a>
                <button
                  type="button"
                  onClick={() => void handleCopyWa()}
                  className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold transition-colors shadow-xs shrink-0"
                  title="Salin checklist rute lengkap untuk WhatsApp"
                >
                  {copiedWa ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedWa ? 'Tersalin!' : 'Salin WA'}</span>
                </button>
              </div>
            );
          })()}

          <div className="flex items-center gap-1 bg-slate-900/60 p-0.5 rounded-lg text-[10px] font-bold">
            <button
              type="button"
              onClick={() => onChangeListMode('route')}
              className={`flex-1 py-1 rounded-md transition-colors ${
                listMode === 'route' ? 'bg-cyan-500 text-slate-950' : 'text-slate-300 hover:text-white'
              }`}
            >
              Urutan Rute ({activeRouteStops.length})
            </button>
            <button
              type="button"
              onClick={() => onChangeListMode('all')}
              className={`flex-1 py-1 rounded-md transition-colors ${
                listMode === 'all' ? 'bg-cyan-500 text-slate-950' : 'text-slate-300 hover:text-white'
              }`}
            >
              Semua Prospek ({places.length})
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={onGenerateRoute}
          disabled={generatingRoute || (filteredBasePlaces.length === 0 && places.length === 0)}
          className="w-full py-2.5 px-3 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-600 hover:from-blue-700 hover:to-cyan-700 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-sm transition-all active:scale-[0.98]"
        >
          {generatingRoute ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin text-cyan-200" />
              <span>Menghubungkan Garis Rute Jalan...</span>
            </>
          ) : (
            <>
              <Route className="w-4 h-4 text-cyan-200" />
              <span>
                🗺️ Buatkan Garis Rute Canvassing ({routeTargetCount} Stop{userLocation ? ' dari GPS' : ''})
              </span>
            </>
          )}
        </button>
      )}

      {/* Visit Logging PIN Status Bar (D2) */}
      <div className="px-2.5 py-1.5 rounded-xl bg-slate-50 border border-slate-200/80 text-[10px] space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1 font-semibold text-slate-700">
            {visitAuth.authenticated ? (
              <>
                <Unlock className="w-3 h-3 text-emerald-600" />
                <span>Log Kunjungan Aktif{visitAuth.repLabel ? ` (${visitAuth.repLabel})` : ''}</span>
              </>
            ) : (
              <>
                <Lock className="w-3 h-3 text-slate-500" />
                <span>
                  {visitAuth.configured
                    ? 'Mode Baca — masukkan PIN untuk catat status'
                    : 'Mode Baca (set SALES_PIN di server untuk catat)'}
                </span>
              </>
            )}
          </span>
          {visitAuth.configured && (
            visitAuth.authenticated ? (
              <button
                type="button"
                onClick={() => void onPinLogout()}
                className="text-rose-600 hover:underline font-bold shrink-0"
              >
                Kunci
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowPinForm((v) => !v)}
                className="px-2 py-0.5 rounded bg-slate-900 text-white font-bold shrink-0"
              >
                {showPinForm ? 'Tutup' : 'Buka PIN'}
              </button>
            )
          )}
        </div>

        {showPinForm && !visitAuth.authenticated && (
          <form onSubmit={(e) => void handlePinSubmit(e)} className="flex items-center gap-1.5 pt-0.5">
            <input
              type="text"
              placeholder="Nama sales"
              value={repInput}
              onChange={(e) => setRepInput(e.target.value)}
              className="w-24 px-2 py-1 rounded-lg bg-white border border-slate-200 text-[10px] text-slate-800 outline-none focus:border-cyan-500"
            />
            <input
              type="password"
              placeholder="PIN sales"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              className="flex-1 px-2 py-1 rounded-lg bg-white border border-slate-200 text-[10px] text-slate-800 outline-none focus:border-cyan-500"
            />
            <button
              type="submit"
              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold shrink-0"
            >
              Masuk
            </button>
          </form>
        )}
        {pinError && <p className="text-rose-600 font-medium">{pinError}</p>}
      </div>

      {/* Search and Category Filter */}
      <div className="space-y-1.5">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Cari hotel, villa, kafe, kantor, sekolah..."
            value={searchPlace}
            onChange={(e) => onChangeSearchPlace(e.target.value)}
            className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl outline-none focus:border-cyan-500 focus:bg-white text-slate-800 transition-all"
          />
        </div>

        <div className="flex items-center gap-1 overflow-x-auto pb-1 text-[10px] font-semibold">
          <button
            onClick={() => onChangeCategoryFilter('ALL')}
            className={`px-2 py-0.5 rounded-lg transition-colors shrink-0 ${
              categoryFilter === 'ALL' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Semua ({places.length})
          </button>
          <button
            onClick={() => onChangeCategoryFilter('hotel')}
            className={`px-2 py-0.5 rounded-lg transition-colors shrink-0 ${
              categoryFilter === 'hotel' ? 'bg-rose-600 text-white' : 'bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200'
            }`}
          >
            Hotel/Villa ({places.filter((p) => p.category === 'hotel').length})
          </button>
          <button
            onClick={() => onChangeCategoryFilter('kuliner')}
            className={`px-2 py-0.5 rounded-lg transition-colors shrink-0 ${
              categoryFilter === 'kuliner' ? 'bg-orange-600 text-white' : 'bg-orange-50 text-orange-700 hover:bg-orange-100 border border-orange-200'
            }`}
          >
            Kafe ({places.filter((p) => p.category === 'kuliner').length})
          </button>
          <button
            onClick={() => onChangeCategoryFilter('kantor')}
            className={`px-2 py-0.5 rounded-lg transition-colors shrink-0 ${
              categoryFilter === 'kantor' ? 'bg-amber-600 text-white' : 'bg-amber-50 text-amber-800 hover:bg-amber-100 border border-amber-200'
            }`}
          >
            Kantor ({places.filter((p) => p.category === 'kantor').length})
          </button>
          <button
            onClick={() => onChangeCategoryFilter('edu')}
            className={`px-2 py-0.5 rounded-lg transition-colors shrink-0 ${
              categoryFilter === 'edu' ? 'bg-indigo-600 text-white' : 'bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200'
            }`}
          >
            Sekolah/Kampus ({places.filter((p) => p.category === 'sekolah' || p.category === 'kampus').length})
          </button>
        </div>
      </div>

      {loadingPlaces && (
        <div className="p-6 flex flex-col items-center justify-center gap-2 text-slate-500 text-xs">
          <Loader2 className="w-5 h-5 animate-spin text-cyan-600" />
          <span>Memuat data tempat...</span>
        </div>
      )}

      {!loadingPlaces && displayPlaces.length === 0 && (
        <div className="p-6 text-center text-slate-500 text-xs border border-dashed border-slate-200 rounded-xl bg-slate-50/50">
          <p className="font-semibold text-slate-700">Tidak ada tempat ditemukan</p>
          <p className="text-[11px] text-slate-400 mt-0.5">
            {places.length > 0
              ? 'Coba ubah kata kunci atau pilih tab "Semua" kategori.'
              : 'Area ini didominasi perumahan tapak / lahan kosong.'}
          </p>
        </div>
      )}

      {!loadingPlaces && displayPlaces.length > 0 && (
        <div className="space-y-2">
          <p className="text-[10px] text-slate-500 font-medium">
            {showRouteStops
              ? `Urutan Kunjungan Rute Canvassing (${displayPlaces.length} Stop Optimal):`
              : `Menampilkan ${displayPlaces.length}${totalInArea > places.length ? ` dari ${totalInArea}` : ''} target prospek:`}
          </p>
          {displayPlaces.map((place, idx) => {
            const details = getCategoryDetails(place.category);
            const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${place.lat},${place.lon}`)}`;
            const orderedPlace = showRouteStops ? (place as OrderedStop) : null;
            const stopNumber = orderedPlace?.stopNumber || idx + 1;
            const timeWindow = orderedPlace?.timeWindow;
            const legKm = orderedPlace?.legDistanceKm;
            const legMin = orderedPlace?.legDurationMin;
            const visit = visits[place.id];
            const currentStatus: VisitStatus = visit?.status || 'belum';
            const statusMeta = VISIT_STATUS_META[currentStatus];

            return (
              <div
                key={place.id}
                className="p-2.5 bg-white border border-slate-200/90 rounded-xl shadow-xs space-y-1.5 hover:border-cyan-400 transition-all"
              >
                <div className="flex items-start justify-between gap-1.5">
                  <div className="flex items-start gap-2">
                    {showRouteStops && (
                      <span
                        className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-black text-white shrink-0 mt-0.5 ${
                          stopNumber === 1 ? 'bg-emerald-600' : 'bg-blue-600'
                        }`}
                      >
                        {stopNumber}
                      </span>
                    )}
                    <div className="space-y-0.5">
                      <h4 className="text-xs font-bold text-slate-900 leading-snug">{place.name}</h4>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={`inline-flex items-center gap-1 px-1.5 py-0.2 rounded text-[10px] font-semibold border ${details.badge}`}>
                          <CategoryIcon cat={place.category} />
                          <span>{details.label}</span>
                        </span>
                        {currentStatus !== 'belum' && (
                          <span className={`inline-flex items-center px-1.5 py-0.2 rounded text-[10px] font-bold border ${statusMeta.badgeClass}`}>
                            {statusMeta.label}
                          </span>
                        )}
                        {place.operating_status === 'temporarily_closed' && (
                          <span className="inline-flex items-center px-1.5 py-0.2 rounded text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300">
                            Tutup sementara
                          </span>
                        )}
                        {timeWindow && (
                          <span className="text-[10px] text-slate-500 flex items-center gap-0.5 font-mono">
                            <Clock className="w-2.5 h-2.5" />
                            <span>{timeWindow}</span>
                          </span>
                        )}
                        {legKm !== undefined && legMin !== undefined && (
                          <span className="text-[10px] text-blue-700 bg-blue-50 px-1.5 py-0.2 rounded flex items-center gap-0.5 font-mono">
                            <Car className="w-2.5 h-2.5" />
                            <span>+{legKm} km ({legMin}m)</span>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {(place.address || place.phone || getSafeHttpUrl(place.website)) && (
                  <div className="space-y-1 text-[10px] text-slate-600">
                    {place.address && (
                      <p className="text-slate-500 leading-snug truncate" title={place.address}>
                        📍 {place.address}
                      </p>
                    )}
                    {(place.phone || getSafeHttpUrl(place.website)) && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(() => {
                          const telHref = sanitizeTelHref(place.phone);
                          if (!place.phone) return null;
                          return telHref ? (
                            <a
                              href={telHref}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-semibold transition-colors"
                            >
                              <Phone className="w-2.5 h-2.5" />
                              <span>{place.phone}</span>
                            </a>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-slate-600">
                              <Phone className="w-2.5 h-2.5" />
                              <span>{place.phone}</span>
                            </span>
                          );
                        })()}
                        {(() => {
                          const safeWeb = getSafeHttpUrl(place.website);
                          if (!safeWeb) return null;
                          return (
                            <a
                              href={safeWeb}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 font-semibold transition-colors"
                            >
                              <Globe className="w-2.5 h-2.5" />
                              <span>Situs Web</span>
                              <ExternalLink className="w-2 h-2 opacity-70" />
                            </a>
                          );
                        })()}
                      </div>
                    )}
                  </div>
                )}

                {visitAuth.authenticated && (
                  <div className="flex flex-wrap items-center gap-1 pt-0.5">
                    {VALID_VISIT_STATUSES.map((st) => (
                      <button
                        key={st}
                        type="button"
                        disabled={savingPoiId === place.id}
                        onClick={async () => {
                          setSavingPoiId(place.id);
                          await onSaveVisit(place, st, visit?.note);
                          setSavingPoiId(null);
                        }}
                        className={`px-1.5 py-0.5 rounded text-[9px] font-bold border transition-colors ${
                          currentStatus === st
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {VISIT_STATUS_META[st].label}
                      </button>
                    ))}
                  </div>
                )}

                <div className="p-1 bg-slate-50 rounded-lg border border-slate-100 text-[10px] text-slate-600">
                  <span className="font-bold text-slate-700">💡 Kebutuhan:</span> {details.need}
                </div>

                <div className="flex items-center gap-1.5 pt-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (typeof window !== 'undefined') {
                        (window as unknown as {
                          __highlightPlace?: (
                            lat: number,
                            lon: number,
                            name: string,
                            cat: string,
                            meta?: Partial<PlaceItem>
                          ) => void;
                        }).__highlightPlace?.(place.lat, place.lon, place.name, place.category, {
                          phone: place.phone,
                          website: place.website,
                          address: place.address,
                          operating_status: place.operating_status,
                          confidence: place.confidence,
                        });
                      }
                    }}
                    className="inline-flex items-center justify-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-bold transition-colors"
                    title="Sorot titik ini di peta"
                  >
                    <MapPin className="w-3 h-3 text-cyan-600" />
                    <span>Sorot Peta</span>
                  </button>

                  <a
                    href={mapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-700 text-[10px] font-bold transition-colors"
                  >
                    <Navigation className="w-3 h-3 text-blue-600" />
                    <span>Rute Google Maps</span>
                    <ExternalLink className="w-2.5 h-2.5 opacity-60 ml-0.5" />
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
