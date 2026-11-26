import type { MutableRefObject } from 'react';
import * as maplibregl from 'maplibre-gl';
import { PlaceItem, escapeHtml, sanitizeTelHref, getSafeHttpUrl } from '@/lib/routing';

export const CATEGORY_MAP: Record<string, { label: string; badge: string; need: string }> = {
  hotel: { label: 'Hotel / Villa / Resort', badge: '#e11d48', need: 'Paket 50–100 Mbps (WiFi Tamu & CCTV)' },
  kuliner: { label: 'Kafe / Ruko / Resto', badge: '#ea580c', need: 'Paket 35–50 Mbps (Kasir POS, QRIS & Tamu)' },
  kantor: { label: 'Perkantoran / Bisnis', badge: '#d97706', need: 'Paket 50–100 Mbps (Operasional & WFH)' },
  kampus: { label: 'Kampus / Akademi', badge: '#4f46e5', need: 'Paket 100 Mbps (Lab Komputer & Mahasiswa)' },
  sekolah: { label: 'Sekolah (SD–SMK)', badge: '#2563eb', need: 'Paket 50–100 Mbps (Lab & Tata Usaha)' },
};

export function showPlacePopup(
  map: maplibregl.Map,
  p: PlaceItem,
  activePopupRef: MutableRefObject<maplibregl.Popup | null>
): void {
  if (activePopupRef.current) {
    activePopupRef.current.remove();
  }

  const catInfo = CATEGORY_MAP[p.category] || {
    label: 'Usaha / Komersial',
    badge: '#64748b',
    need: 'Paket Broadband ICONNET',
  };
  const safeName = escapeHtml(p.name);
  const safeLat = Number(p.lat);
  const safeLon = Number(p.lon);
  const gmapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${safeLat},${safeLon}`)}`;
  const telHref = sanitizeTelHref(p.phone);
  const safeWeb = getSafeHttpUrl(p.website);
  const safePhoneDisplay = p.phone ? escapeHtml(p.phone) : null;
  const safeAddr = p.address ? escapeHtml(p.address) : null;
  const isTempClosed = p.operating_status === 'temporarily_closed';

  const tempClosedBadge = isTempClosed
    ? `<span style="display:inline-block; font-size:10px; font-weight:bold; color:#92400e; background:#fef3c7; border:1px solid #fcd34d; padding:2px 6px; border-radius:5px; margin-left:4px; margin-bottom:5px;">Tutup sementara</span>`
    : '';

  const addrHtml = safeAddr
    ? `<div style="font-size:10px; color:#475569; margin-bottom:5px; line-height:1.3;">📍 ${safeAddr}</div>`
    : '';

  const contactParts: string[] = [];
  if (safePhoneDisplay && telHref) {
    contactParts.push(
      `<a href="${escapeHtml(telHref)}" style="display:inline-flex; align-items:center; gap:3px; font-size:10px; font-weight:600; color:#0f766e; background:#f0fdfa; border:1px solid #99f6e4; padding:3px 6px; border-radius:5px; text-decoration:none;">📞 ${safePhoneDisplay}</a>`
    );
  } else if (safePhoneDisplay) {
    contactParts.push(
      `<span style="display:inline-block; font-size:10px; color:#334155;">📞 ${safePhoneDisplay}</span>`
    );
  }
  if (safeWeb) {
    contactParts.push(
      `<a href="${escapeHtml(safeWeb)}" target="_blank" rel="noopener noreferrer" style="display:inline-flex; align-items:center; gap:3px; font-size:10px; font-weight:600; color:#1d4ed8; background:#eff6ff; border:1px solid #bfdbfe; padding:3px 6px; border-radius:5px; text-decoration:none;">🌐 Situs Web</a>`
    );
  }
  const contactHtml =
    contactParts.length > 0
      ? `<div style="display:flex; flex-wrap:wrap; gap:4px; margin-bottom:7px;">${contactParts.join('')}</div>`
      : '';

  const popup = new maplibregl.Popup({ offset: 14, maxWidth: '295px', closeButton: true })
    .setLngLat([safeLon, safeLat])
    .setHTML(`
      <div style="font-family: system-ui, sans-serif; padding: 4px;">
        <div>
          <span style="display:inline-block; font-size:10px; font-weight:bold; color:white; background:${catInfo.badge}; padding:2px 7px; border-radius:5px; margin-bottom:5px;">
            ${escapeHtml(catInfo.label)}
          </span>
          ${tempClosedBadge}
        </div>
        <h4 style="margin:2px 0 6px 0; font-size:13px; font-weight:800; color:#0f172a; line-height:1.25;">
          ${safeName}
        </h4>
        ${addrHtml}
        ${contactHtml}
        <div style="font-size:11px; color:#334155; background:#f8fafc; border:1px solid #e2e8f0; border-radius:7px; padding:6px; margin-bottom:9px; line-height:1.35;">
          <strong style="color:#0f172a;">Rekomendasi Paket:</strong><br/>
          ${escapeHtml(catInfo.need)}
        </div>
        <div>
          <a href="${gmapsUrl}" target="_blank" rel="noopener noreferrer" style="width:100%; box-sizing:border-box; display:inline-flex; align-items:center; justify-content:center; gap:5px; font-size:11px; font-weight:bold; color:white; background:#2563eb; padding:7px 10px; border-radius:8px; text-decoration:none; text-align:center;">
            📍 Rute Google Maps
          </a>
        </div>
      </div>
    `)
    .addTo(map);

  activePopupRef.current = popup;
}
