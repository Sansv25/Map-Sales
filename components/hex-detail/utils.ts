import type { PlaceItem } from '@/lib/routing';
import type { VisitStatus } from '@/lib/visitAuth';
import type { ChatMessage } from './types';

export const INITIAL_BOT_MESSAGE: ChatMessage = {
  role: 'assistant',
  content:
    'Halo Rekan Sales! Saya **Bot ICONNET**, AI perencana rute canvassing door-to-door untuk **ICONNET Bali (PLN Icon Plus)**.\n\nSaya siap membantu Anda:\n- 🗺️ **Garis Rute Canvassing:** Menghubungkan titik kunjungan di peta tanpa bolak-balik (algoritma 2-Opt anti-zigzag)\n- ⏱️ **Jadwal Efisien:** Pembagian sesi kunjungan + estimasi jarak antar stop\n- 🎯 **Target Paket per Titik:** Rekomendasi bandwidth 35 Mbps s/d 100 Mbps sesuai jenis tempat usaha\n- ⚡ **Indikator Tiang PLN:** Memanfaatkan informasi kesiapan jalur tiang listrik per hexagon\n\nPilih 1 hingga 5 hexagon di peta, lalu klik tombol **"Buatkan Garis Rute Canvassing"** untuk memulai!',
};

export function formatLastUpdateWita(iso?: string): string {
  if (!iso) return 'Belum tercatat';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Belum tercatat';
  const formatted = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Makassar',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
  return `${formatted} WITA`;
}

export function getCategoryDetails(cat: PlaceItem['category']) {
  switch (cat) {
    case 'hotel':
      return {
        label: 'Hotel / Villa / Kos',
        badge: 'bg-rose-50 text-rose-700 border-rose-200',
        need: 'Paket 50–100 Mbps (WiFi Tamu & CCTV)',
      };
    case 'kuliner':
      return {
        label: 'Kafe / Ruko / Resto',
        badge: 'bg-orange-50 text-orange-700 border-orange-200',
        need: 'Paket 35–50 Mbps (Kasir POS, QRIS & Pengunjung)',
      };
    case 'kantor':
      return {
        label: 'Perkantoran / Usaha',
        badge: 'bg-amber-50 text-amber-800 border-amber-200',
        need: 'Paket 50–100 Mbps (Operasional Kerja & Cloud)',
      };
    case 'kampus':
      return {
        label: 'Kampus / Akademi',
        badge: 'bg-indigo-50 text-indigo-700 border-indigo-200',
        need: 'Paket 100 Mbps (Lab Komputer & Mahasiswa)',
      };
    case 'sekolah':
      return {
        label: 'Sekolah (SD-SMK)',
        badge: 'bg-blue-50 text-blue-700 border-blue-200',
        need: 'Paket 50–100 Mbps (Lab & Tata Usaha)',
      };
  }
}

export const VISIT_STATUS_META: Record<
  VisitStatus,
  { label: string; badgeClass: string }
> = {
  belum: { label: 'Belum', badgeClass: 'bg-slate-100 text-slate-600 border-slate-200' },
  dikunjungi: { label: 'Dikunjungi', badgeClass: 'bg-sky-50 text-sky-700 border-sky-200' },
  tertarik: { label: 'Tertarik', badgeClass: 'bg-amber-50 text-amber-800 border-amber-200' },
  closing: { label: 'Closing', badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-300' },
  ditolak: { label: 'Ditolak', badgeClass: 'bg-rose-50 text-rose-700 border-rose-200' },
};
