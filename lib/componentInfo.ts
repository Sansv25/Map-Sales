// lib/componentInfo.ts
// Metadata, data sources, explanations, and sales tactics for each scoring component

export interface ComponentInfoItem {
  id: 'building' | 'population' | 'trigger' | 'internet_gap' | 'pln' | 'economy';
  title: string;
  source: string;
  sourceShort: string;
  license: string;
  themeColor: 'blue' | 'emerald' | 'orange' | 'purple' | 'cyan' | 'amber';
  description: string;
  calculation: string;
  salesRelevance: string;
}

export const COMPONENT_INFO: Record<ComponentInfoItem['id'], ComponentInfoItem> = {
  building: {
    id: 'building',
    title: 'Kepadatan Bangunan',
    source: 'Overture Maps Foundation (Katalog Buildings)',
    sourceShort: 'Overture Maps',
    license: 'CDLA Permissive v2.0 & ODbL',
    themeColor: 'blue',
    description:
      'Jumlah poligon tapak bangunan fisik riil (rumah tapak, ruko bisnis, gedung kantor, villa, perumahan, dsb) yang terdeteksi di dalam poligon hexagon H3 resolusi 8 (~0,74 km²).',
    calculation:
      'Dinormalisasi menggunakan Percentile Rank (c_building, rentang 0.00 hingga 1.00) relatif terhadap seluruh 8.700 hexagon di Bali. Nilai c=0.94 berarti area ini memiliki jumlah bangunan lebih banyak dari 94% wilayah Bali lainnya. Hexagon dengan < 10 bangunan otomatis dikecualikan agar tidak membiaskan ranking.',
    salesRelevance:
      'Mengukur konsentrasi potensi calon pelanggan fisik (Home Passed). Semakin padat bangunan, semakin hemat biaya penarikan kabel fiber optik di tiang PLN dan semakin tinggi efisiensi sales door-to-door (banyak pintu yang bisa dikunjungi dalam waktu singkat).',
  },
  population: {
    id: 'population',
    title: 'Estimasi Penduduk',
    source: 'WorldPop 100m Resolution Global Population Raster (2020/2026)',
    sourceShort: 'WorldPop 100m',
    license: 'Creative Commons Attribution 4.0 (CC-BY 4.0)',
    themeColor: 'emerald',
    description:
      'Estimasi jumlah penduduk tetap yang mendiami area hexagon berdasarkan pemodelan spasial kepadatan demografi resolusi tinggi 100x100 meter.',
    calculation:
      'Diakumulasikan dari seluruh sel piksel raster populasi yang jatuh ke dalam batas hexagon H3, lalu dinormalisasi dengan Percentile Rank (c_population, rentang 0.00 hingga 1.00).',
    salesRelevance:
      'Menandai kantong pemukiman padat warga dan keluarga. Area berpopulasi tinggi memiliki tingkat konsumsi data keluarga yang sangat besar (anak sekolah, streaming YouTube/TikTok, kerja WFH), menjadikannya target utama paket internet rumah tangga ICONNET.',
  },
  trigger: {
    id: 'trigger',
    title: 'Fasilitas Pemicu Kos & Bisnis (POI)',
    source: 'Overture Maps Foundation (Places Layer) & OpenStreetMap (OSM)',
    sourceShort: 'Overture & OSM POI',
    license: 'CDLA Permissive v2.0 / ODbL',
    themeColor: 'orange',
    description:
      'Total tempat menarik (Points of Interest / POI) yang menjadi magnet keramaian dan kebutuhan sewa internet: Kampus & Universitas, Sekolah (SD-SMK), Perkantoran, Hotel/Villa/Homestay, dan Kafe/Kuliner.',
    calculation:
      'Akumulasi seluruh POI dari 5 kategori tersebut dihitung dan dikonversi ke Percentile Rank (c_trigger, rentang 0.00 hingga 1.00) di seluruh Bali.',
    salesRelevance:
      'Sekitar kampus dan perkantoran selalu dipenuhi kos-kosan mahasiswa atau pekerja yang sangat membutuhkan WiFi stabil. Hotel, villa, dan kafe wajib menyediakan internet cepat untuk operasional dan tamu. Ini adalah target dengan nilai penjualan (ARPU) tinggi!',
  },
  internet_gap: {
    id: 'internet_gap',
    title: 'Celah Kualitas Internet',
    source: 'Ookla Speedtest® Open Data Network Performance',
    sourceShort: 'Ookla Speedtest®',
    license: 'Creative Commons BY-NC-SA 4.0',
    themeColor: 'purple',
    description:
      'Kecepatan download rata-rata jaringan internet eksisting (seluler & fixed broadband) yang diuji oleh ribuan pengguna di area tersebut.',
    calculation:
      'Celah (Gap) berbanding terbalik dengan kecepatan eksisting: gap = 1.0 - Percentile(speed). Semakin lambat internet eksisting di suatu area, semakin tinggi nilai celahnya (c_internet_gap mendekati 1.00). Jika tidak ada pengujian di area tersebut, diberikan skor netral 0.50.',
    salesRelevance:
      'Semakin lambat internet eksisting di suatu area, semakin tinggi peluang penjualan WiFi! Calon pelanggan yang sering mengalami buffering sinyal seluler atau kuota boros akan sangat antusias ketika ditawari jaringan fiber optik tiang PLN yang 100% Unlimited tanpa batasan kuota (No FUP).',
  },
  pln: {
    id: 'pln',
    title: 'Kesiapan Jaringan Tiang PLN',
    source: 'Overture Maps Foundation (Infrastructure Theme - Power Assets)',
    sourceShort: 'Overture PLN Infra',
    license: 'CDLA Permissive v2.0',
    themeColor: 'cyan',
    description:
      'Infrastruktur tiang transmisi/distribusi listrik, gardu induk/distribusi, trafo listrik, dan kabel tiang PLN yang terdeteksi di dalam area hexagon.',
    calculation:
      'Dinormalisasi menggunakan Percentile Rank (c_pln, rentang 0.00 hingga 1.00). Nilai c_pln tinggi menandakan koridor tiang listrik PLN yang rapat dan siap ditumpangi kabel fiber optik.',
    salesRelevance:
      'Sangat krusial untuk ICONNET (PLN Icon Plus)! Kabel fiber optik ICONNET dipasang langsung menumpang pada tiang listrik PLN. Area dengan tiang PLN padat menjamin proses pasang baru cepat dan biaya penarikan kabel lebih hemat tanpa perlu menunggu penanaman tiang baru.',
  },
  economy: {
    id: 'economy',
    title: 'Daya Beli Warga (BPS Bali)',
    source: 'Badan Pusat Statistik (BPS) Provinsi Bali - Publikasi Resmi 2024',
    sourceShort: 'BPS Bali 2024',
    license: 'Data Terbuka Pemerintah RI (BPS)',
    themeColor: 'amber',
    description:
      'Rata-rata pengeluaran konsumsi per kapita sebulan menurut kabupaten/kota resmi yang dirilis oleh Badan Pusat Statistik (BPS) Provinsi Bali.',
    calculation:
      'Dikonversi ke skala Percentile Rank (c_economy, rentang 0.00 hingga 1.00). Badung (Rp 2,45 jt/bln) dan Denpasar (Rp 2,28 jt/bln) berada di Tier 1, disusul Gianyar & Tabanan di Tier 2.',
    salesRelevance:
      'Memandu sales dalam menentukan paket penawaran yang tepat: Di wilayah berdaya beli tinggi (Badung & Denpasar), tawarkan paket kecepatan tinggi 50–100 Mbps (untuk villa, kantor, & kos ber-AC). Di wilayah berkembang, prioritaskan paket ekonomis 20–35 Mbps yang sangat terjangkau.',
  },
};
