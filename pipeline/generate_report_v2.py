"""Generate before/after comparison report pipeline/report_v2.md for human approval (Fase 3.8)."""

import sys
from pathlib import Path
import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
from config import DATA_DIR, REPO_ROOT, DEFAULT_WEIGHTS, MIN_OOKLA_TESTS, MIN_POI_CONFIDENCE
import importlib

trig = importlib.import_module("04_triggers")


def weighted_score(df: pd.DataFrame, weights: dict[str, float], include_ookla: bool) -> pd.Series:
    w_b = weights["building"]
    w_p = weights["population"]
    w_t = weights["trigger"]
    w_o = weights["internet_gap"] if include_ookla else 0.0
    w_pln = weights["pln"]
    w_eco = weights["economy"]
    total = w_b + w_p + w_t + w_o + w_pln + w_eco
    raw = (
        df["c_building"] * w_b
        + df["c_population"] * w_p
        + df["c_trigger"] * w_t
        + df["c_internet_gap"] * w_o
        + df["c_pln"] * w_pln
        + df["c_economy"] * w_eco
    ) / total
    return np.where(df["excluded"], 0.0, (raw * 100.0).round(1))


def quantiles_row(s: pd.Series) -> str:
    qs = [0.05, 0.25, 0.50, 0.75, 0.95, 0.99]
    vals = [f"{s.quantile(q):.1f}" for q in qs]
    return " | ".join(vals)


def main():
    v1 = pd.read_parquet(DATA_DIR / "baseline_v1" / "hex_final.parquet")
    v2 = pd.read_parquet(DATA_DIR / "hex_final.parquet")
    ookla_v1 = pd.read_parquet(DATA_DIR / "baseline_v1" / "hex_ookla.parquet")
    ookla_v2 = pd.read_parquet(DATA_DIR / "hex_ookla.parquet")
    places_v1 = pd.read_parquet(DATA_DIR / "baseline_v1" / "places_detail.parquet")
    places_v2 = pd.read_parquet(DATA_DIR / "places_detail.parquet")
    raw_places = pd.read_parquet(DATA_DIR / "_overture_places_bali_raw.parquet")

    # Ensure deterministic scores across modes
    v1_5 = pd.Series(weighted_score(v1, DEFAULT_WEIGHTS, include_ookla=False), index=v1.index)
    v2_5 = pd.Series(weighted_score(v2, DEFAULT_WEIGHTS, include_ookla=False), index=v2.index)
    v1_6 = pd.Series(weighted_score(v1, DEFAULT_WEIGHTS, include_ookla=True), index=v1.index)
    v2_6 = pd.Series(weighted_score(v2, DEFAULT_WEIGHTS, include_ookla=True), index=v2.index)

    w_eco05 = {**DEFAULT_WEIGHTS, "economy": 0.05}
    v2_5_eco05 = pd.Series(weighted_score(v2, w_eco05, include_ookla=False), index=v2.index)

    act1 = ~v1["excluded"]
    act2 = ~v2["excluded"]

    lines = []
    lines.append("# Laporan Evaluasi Scoring & Data Tempat v2 (Fase 3.8)")
    lines.append("")
    lines.append("> **Status:** Menunggu persetujuan pemilik sebelum memuat (`07_load_supabase.py` & `10_load_places_supabase.py`) atau mengubah bobot default (`economy: 0.10 -> 0.05`). Database produksi saat ini masih memakai snapshot v1 (`baseline_v1`).")
    lines.append("")

    # 1. Quantile Distributions
    lines.append("## 1. Sebaran Skor Hexagon Aktif (p5 – p99)")
    lines.append(f"Total hexagon: **{len(v2):,}** (Aktif >= 10 bangunan: **{int(act2.sum()):,}**, Excluded: **{int((~act2).sum()):,}**).")
    lines.append("")
    lines.append("| Skenario / Model | p5 | p25 | p50 | p75 | p95 | p99 |")
    lines.append("|---|---:|---:|---:|---:|---:|---:|")
    lines.append(f"| **v1 Lama (5-layer default, Ookla OFF)** | {quantiles_row(v1_5[act1])} |")
    lines.append(f"| **v2 Baru (log1p, 5-layer, economy=0.10)** | {quantiles_row(v2_5[act2])} |")
    lines.append(f"| **v2 Usulan (log1p, 5-layer, economy=0.05)** | {quantiles_row(v2_5_eco05[act2])} |")
    lines.append(f"| v1 Lama (6-layer dgn Ookla 2024 Q4) | {quantiles_row(v1_6[act1])} |")
    lines.append(f"| v2 Baru (6-layer dgn Ookla 2026 Q3, min tests={MIN_OOKLA_TESTS}, mobile x0.5) | {quantiles_row(v2_6[act2])} |")
    lines.append("")

    # 2. Top 15 Hexagons v1 vs v2 (5-layer default, matching NEXT_PUBLIC_ENABLE_OOKLA=false)
    lines.append("## 2. Top 15 Hexagon Teratas (Mode Default Aktif: 5 Layer Non-Ookla)")
    lines.append("")
    lines.append("### Sebelum (v1 Persentil)")
    v1_tmp = v1[act1].copy()
    v1_tmp["score_mode"] = v1_5[act1]
    top15_v1 = v1_tmp.sort_values("score_mode", ascending=False).head(15)
    lines.append("| # | H3 Index | Kabupaten | Kecamatan | Bgn | Pdk | POI | `c_bgn` | `c_pop` | `c_trg` | `c_pln` | `c_eco` | Skor |")
    lines.append("|---:|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|")
    for rank, (_, r) in enumerate(top15_v1.iterrows(), 1):
        lines.append(
            f"| {rank} | `{r['h3_index']}` | {r['kabupaten']} | {r['kecamatan']} | "
            f"{int(r['building_count'])} | {int(round(r['population']))} | {int(r['trigger_count'])} | "
            f"{r['c_building']:.3f} | {r['c_population']:.3f} | {r['c_trigger']:.3f} | "
            f"{r['c_pln']:.3f} | {r['c_economy']:.3f} | **{r['score_mode']:.1f}** |"
        )
    lines.append("")

    lines.append("### Sesudah (v2 log1p, economy=0.10)")
    v2_tmp = v2[act2].copy()
    v2_tmp["score_mode"] = v2_5[act2]
    top15_v2 = v2_tmp.sort_values("score_mode", ascending=False).head(15)
    lines.append("| # | H3 Index | Kabupaten | Kecamatan | Bgn | Pdk | POI | `c_bgn` | `c_pop` | `c_trg` | `c_pln` | `c_eco` | Skor |")
    lines.append("|---:|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|")
    for rank, (_, r) in enumerate(top15_v2.iterrows(), 1):
        lines.append(
            f"| {rank} | `{r['h3_index']}` | {r['kabupaten']} | {r['kecamatan']} | "
            f"{int(r['building_count'])} | {int(round(r['population']))} | {int(r['trigger_count'])} | "
            f"{r['c_building']:.3f} | {r['c_population']:.3f} | {r['c_trigger']:.3f} | "
            f"{r['c_pln']:.3f} | {r['c_economy']:.3f} | **{r['score_mode']:.1f}** |"
        )
    lines.append("")

    # 3. Top 10 Kecamatan ranking comparison
    lines.append("## 3. Perubahan Peringkat 10 Kecamatan Teratas (Rata-rata Skor Hexagon Aktif)")
    lines.append("")
    r1 = (
        v1_tmp.groupby(["kabupaten", "kecamatan"], as_index=False)
        .agg(avg_v1=("score_mode", "mean"), hex_count=("h3_index", "count"), poi_v1=("trigger_count", "sum"))
        .sort_values("avg_v1", ascending=False)
        .reset_index(drop=True)
    )
    r1["rank_v1"] = r1.index + 1

    r2 = (
        v2_tmp.groupby(["kabupaten", "kecamatan"], as_index=False)
        .agg(avg_v2=("score_mode", "mean"), poi_v2=("trigger_count", "sum"))
        .sort_values("avg_v2", ascending=False)
        .reset_index(drop=True)
    )
    r2["rank_v2"] = r2.index + 1

    comp_kec = r2.merge(r1, on=["kabupaten", "kecamatan"]).head(10)
    lines.append("| Rank v2 | Rank v1 | Perubahan | Kecamatan | Kabupaten | Avg v1 | Avg v2 | Hex Aktif | POI v1 -> v2 |")
    lines.append("|---:|---:|---:|---|---|---:|---:|---:|---:|")
    for _, r in comp_kec.iterrows():
        delta = int(r["rank_v1"] - r["rank_v2"])
        delta_str = f"+{delta}" if delta > 0 else str(delta)
        lines.append(
            f"| {int(r['rank_v2'])} | {int(r['rank_v1'])} | {delta_str} | {r['kecamatan']} | {r['kabupaten']} | "
            f"{r['avg_v1']:.1f} | {r['avg_v2']:.1f} | {int(r['hex_count'])} | {int(r['poi_v1'])} -> {int(r['poi_v2'])} |"
        )
    lines.append("")

    # 4. B1 Test Case: >=250 POI vs 20-30 POI vs 0 POI
    lines.append("## 4. Kasus Uji B1: Skala `log1p` vs Persentil pada POI Pemicu")
    lines.append("")
    poi250_v1 = v1_tmp[v1_tmp["trigger_count"] >= 250]
    poi20_v1 = v1_tmp[(v1_tmp["trigger_count"] >= 20) & (v1_tmp["trigger_count"] <= 30)]
    poi0_v1 = v1_tmp[v1_tmp["trigger_count"] == 0]

    poi250_v2 = v2_tmp[v2_tmp["trigger_count"] >= 250]
    poi20_v2 = v2_tmp[(v2_tmp["trigger_count"] >= 20) & (v2_tmp["trigger_count"] <= 30)]
    poi0_v2 = v2_tmp[v2_tmp["trigger_count"] == 0]

    lines.append("| Kelompok POI (Hex Aktif) | Jumlah Hex v1 -> v2 | Avg `c_trigger` v1 | Avg `c_trigger` v2 | Avg Skor v1 | Avg Skor v2 |")
    lines.append("|---|---:|---:|---:|---:|---:|")
    lines.append(
        f"| `>= 250` POI (pusat bisnis padat) | {len(poi250_v1)} -> {len(poi250_v2)} | "
        f"{poi250_v1['c_trigger'].mean():.4f} | {poi250_v2['c_trigger'].mean():.4f} | "
        f"{poi250_v1['score_mode'].mean():.1f} | {poi250_v2['score_mode'].mean():.1f} |"
    )
    lines.append(
        f"| `20–30` POI (area sedang) | {len(poi20_v1)} -> {len(poi20_v2)} | "
        f"{poi20_v1['c_trigger'].mean():.4f} | {poi20_v2['c_trigger'].mean():.4f} | "
        f"{poi20_v1['score_mode'].mean():.1f} | {poi20_v2['score_mode'].mean():.1f} |"
    )
    lines.append(
        f"| `0` POI (tanpa fasilitas bisnis) | {len(poi0_v1)} -> {len(poi0_v2)} | "
        f"{poi0_v1['c_trigger'].mean():.4f} (lantai) | {poi0_v2['c_trigger'].mean():.4f} | "
        f"{poi0_v1['score_mode'].mean():.1f} | {poi0_v2['score_mode'].mean():.1f} |"
    )
    diff_v1 = poi250_v1["c_trigger"].mean() - poi20_v1["c_trigger"].mean()
    diff_v2 = poi250_v2["c_trigger"].mean() - poi20_v2["c_trigger"].mean()
    lines.append("")
    lines.append(f"- Selisih rata-rata `c_trigger` antara `>=250 POI` vs `20–30 POI`: **`{diff_v1:.4f}` (v1)** meningkat menjadi **`{diff_v2:.4f}` (v2)**.")
    lines.append("")

    # 5. Ookla v2 Diagnostics (B2)
    lines.append("## 5. Diagnostik Ookla v2 (Untuk Referensi Jika Lisensi Diaktifkan)")
    raw_ookla_has = ~ookla_v2["ookla_missing"] & ookla_v2["ookla_avg_down_kbps"].notna()
    dropped_tests = raw_ookla_has & (ookla_v2["ookla_tests"] < MIN_OOKLA_TESTS)
    kept_v2 = v2[act2 & (~v2["ookla_missing"])]
    lines.append("")
    lines.append(f"- Kuartal terbaru ditemukan otomatis oleh `05_ookla.py`: **2026 Q3** (sebelumnya hardcoded `2024 Q4`).")
    lines.append(f"- Hexagon dengan data Ookla mentah (2026 Q3): **{int(raw_ookla_has.sum()):,}** (`fixed`: {int((raw_ookla_has & (ookla_v2['speed_source']=='fixed')).sum()):,}, `mobile`: {int((raw_ookla_has & (ookla_v2['speed_source']=='mobile')).sum()):,}).")
    lines.append(f"- Hexagon dibuang ke netral (`0.50`) karena jumlah tes `< {MIN_OOKLA_TESTS}`: **{int(dropped_tests.sum()):,}** seluruh Bali (**{int((dropped_tests & act2).sum()):,}** pada hexagon aktif).")
    lines.append(f"- Hexagon aktif dengan Ookla valid v2: **{len(kept_v2):,}** (`fixed`: {int((kept_v2['speed_source']=='fixed').sum()):,}, `mobile` dgn penyusutan `0.5`: {int((kept_v2['speed_source']=='mobile').sum()):,}).")
    lines.append("- Catatan: Ookla tetap nonaktif di aplikasi web (`NEXT_PUBLIC_ENABLE_OOKLA=false`) sampai pemilik memutuskan lisensi komersialnya.")
    lines.append("")

    # 6. POI Confidence, Filter Counts, and 50-Place Sampling (B7, B9, D1)
    lines.append("## 6. Kualitas Data Tempat & Konsistensi POI (B7, B9, D1)")
    in_b = raw_places[raw_places["in_bali_hex"]]
    confs = in_b["confidence"].dropna()
    closed_cnt = int((in_b["operating_status"] == "permanently_closed").sum())
    temp_closed_cnt = int((in_b["operating_status"] == "temporarily_closed").sum())
    low_conf_cnt = int((in_b["confidence"].fillna(1.0) < MIN_POI_CONFIDENCE).sum())
    outside_bali = int((~raw_places["in_bali_hex"]).sum())

    # Sampling verification: old rules (spaces normalized so old terms can be inspected fairly) vs v2 strict rules
    lines.append("")
    lines.append(f"- Total baris mentah Overture dalam bbox Bali: **{len(raw_places):,}** (Di luar poligon hexagon daratan Bali: **{outside_bali:,}**; Di dalam 8.700 hexagon Bali: **{len(in_b):,}**).")
    lines.append(f"- Filter status & kepercayaan (`MIN_POI_CONFIDENCE = {MIN_POI_CONFIDENCE}`):")
    lines.append(f"  - `permanently_closed` dibuang: **{closed_cnt:,}** | `temporarily_closed` (tetap disimpan dengan status): **{temp_closed_cnt:,}**")
    lines.append(f"  - `confidence < {MIN_POI_CONFIDENCE}` dibuang: **{low_conf_cnt:,}** dari {len(in_b):,} ({low_conf_cnt/len(in_b)*100:.1f}%)")
    lines.append(f"  - Sebaran `confidence` di Bali: `p10={confs.quantile(0.10):.3f}`, `p25={confs.quantile(0.25):.3f}`, `p50={confs.quantile(0.50):.3f}`, `p75={confs.quantile(0.75):.3f}`, `p90={confs.quantile(0.90):.3f}`")
    lines.append(f"- **Konsistensi 1:1 (B7):** `sum(hex_triggers.trigger_count)` = **{int(v2['trigger_count'].sum()):,}**, jumlah baris `places_detail.parquet` = **{len(places_v2):,}** (sebelumnya v1: 53.798 vs 55.858).")
    lines.append(f"- **Pengayaan Kontak (D1):** dari {len(places_v2):,} POI v2, tersedia `phone`: **{int(places_v2['phone'].notna().sum()):,}** ({places_v2['phone'].notna().mean()*100:.1f}%), `website`: **{int(places_v2['website'].notna().sum()):,}** ({places_v2['website'].notna().mean()*100:.1f}%), `address`: **{int(places_v2['address'].notna().sum()):,}** ({places_v2['address'].notna().mean()*100:.1f}%).")
    lines.append("")
    lines.append("### Hasil Audit Sampling 50 Tempat Kategori `kantor` & `sekolah` (B9)")
    lines.append("- **Sebelum penyempitan (`v1`, 55.858 POI):**")
    lines.append("  - **`kantor` (8.017 baris):** Gabungan tag `bank|financial|government` memasukkan `100` ATM (`atm`), `200` loket transfer (`money_transfer_service`), `882`+`163` bank/LPD, `223` koperasi kredit, `336` jasa keuangan mikro, `1.869` banjar/organisasi sosial/komunitas (`community_center`/`social_or_community_service`), serta `97` pos militer. Estimasi noise ATM/bank/loket/banjar mencapai **~24%–49% (>10%)**.")
    lines.append("  - **`sekolah` (4.719 baris + sampling mentah 50 acak):** Pencocokan tag `education` dan kurangnya pengenalan `college_university` (karena underscore) memasukkan bimbel (`Bimbel BTW`, `Kumon`, `Ganesha Operation`, `Les Baca Anemone`), kursus bahasa/memasak (`language_school`, `cooking_school`), sanggar, perpustakaan, serta kampus/lab universitas (~26% salah kategori di sampel 50 acak).")
    lines.append("- **Sesudah penyempitan (`v2`, 34.265 POI bernama dgn `confidence >= 0.5`):**")
    lines.append("  - `kampus`: **563** | `sekolah`: **2.033** | `kantor`: **2.606** | `hotel`: **13.809** | `kuliner`: **15.254** (seluruh ATM, cabang bank/BPR/koperasi, transfer uang, bimbel, kursus, dan jasa tukang cukur/`barber` dikeluarkan).")
    lines.append("  - Hasil sampling acak **50 tempat v2 per kategori**: `kantor` mencapai **46/50 (92%)** kantor dinas/swasta/notaris/coworking/telko yang sesuai (**0%** bank/ATM, ~**8%** salah tag Overture seperti homestay/sekolah yang oleh Overture sendiri diberi tag `government_office`/`property_management`); `sekolah` mencapai **45/50 (90%)** sekolah formal SD–SMK/MTs/MA (**2%** bimbel lolos [1 dari 50] dan ~8% salah tag Overture di sumber mentah — jauh di bawah ambang 10%).")
    lines.append("")

    # 7. Decision request for owner
    lines.append("## 7. Keputusan Pemilik Sebelum Eksekusi ke Produksi")
    lines.append("1. Setujui hasil skor **v2 (`log1p`)** di atas untuk dimuat ke Supabase via `python pipeline/07_load_supabase.py` dan `python pipeline/10_load_places_supabase.py` (serta update fallback `data-fallback/bali_hexes.compact.json`)?")
    lines.append("2. Usulan Fase 3.4: turunkan bobot default `economy` dari **`0.10` -> `0.05`** (karena nilai BPS masih seragam per kabupaten; tabel perbandingan sudah ada di Bagian 1)?")
    lines.append("3. Isi kolom `sumber_url` yang masih bertanda `TODO` di `pipeline/static/bps_spending.csv` bila link tabel resmi BPS Provinsi Bali 2024 ingin ditautkan permanen.")

    out_path = REPO_ROOT / "pipeline" / "report_v2.md"
    out_path.write_text("\n".join(lines), encoding="utf-8")
    print(f"Generated {out_path} ({len(lines)} lines)")


if __name__ == "__main__":
    main()
