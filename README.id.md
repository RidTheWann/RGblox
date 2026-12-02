# RGblox (ringkasan Bahasa Indonesia)

RGblox adalah toolkit untuk **Claude Code** dan **Google Antigravity** (App, CLI, IDE) untuk membangun game Roblox dari folder proyek. Folder (di git) adalah sumber kebenaran; Roblox Studio hanya target live yang di-diff, di-push, di-pull, dan di-playtest lewat MCP server bawaan Studio. Rojo opsional.

Status: **0.1.0-alpha**. Semua yang bisa diuji tanpa Studio sudah diuji di CI (MockStudio menjalankan payload Luau
RGblox yang asli di Lune). Bagian yang menyentuh Studio sungguhan masih **unverified** sampai
`docs/VERIFY-ON-DESKTOP.md` dijalankan di Desktop.

## Mulai cepat (sekitar 5 menit)

Prasyarat: Node.js 22+, Roblox Studio sudah login, serta Claude Code (>= 2.1.281) atau Google Antigravity (App, CLI, atau IDE).

1. Di Studio: buka place, lalu **Assistant > ... > Manage MCP Servers > Enable Studio as MCP server**.
2. Pasang plugin:
   - **Claude Code**:
     ```
     /plugin marketplace add RidTheWann/RGblox
     /plugin install rgblox@rgblox
     ```
   - **Google Antigravity**:
     ```bash
     agy plugin install https://github.com/RidTheWann/RGblox
     ```
   Disarankan juga memasang server/plugin resmi **Roblox Studio** (untuk playtest dan inspeksi).
3. Di folder kosong untuk game: `/rgblox:init new NamaGame` di Claude Code atau `/init new NamaGame` di Antigravity (pakai `adopt` untuk game lama).
   Toolchain opsional: pasang Rokit, lalu `rokit install`.
4. Cek setup: minta "check my RGblox setup".
5. Tulis kode bersama agen, lalu `/rgblox:push` (atau `/push` di Antigravity): verifikasi, tampilkan rencana, dan hanya menerapkan yang Anda setujui.

## Mode Hemat Token (Token-Saver)

- **Schema & instruksi ringkas**: 18 tool MCP memakai deskripsi 1 baris yang padat dan blok aturan `<rgblox>` yang singkat.
- **Rojo Opsional & Adaptif (`luau-emit.ts`)**: `model_build`, `gui_build` & `world_build` otomatis menyesuaikan struktur proyek (`format: "auto" | "luau" | "model.json"`). Proyek Script-Sync / non-Rojo langsung menghasilkan module `--!strict` Luau builder tanpa butuh Rojo; alur Rojo hanya aktif jika proyek user memang memakai Rojo.
- **Engine 3D Micro-Detailing & QA Spasial (`model_build` + skill `modeling-3d` + agen `builder-3d`)**: 19 primitif (termasuk `catenary`, `boulder`, `dome`, `frame_trim`, `prop_cluster`, `hinge_door`, `room.detailPass`, `Decal`/`Texture`/`ParticleEmitter`/`Fire`, `ModelStreamingMode: "Atomic"`), 8 genre kit trending, 8 palet style, PBR `SurfaceAppearance`, serta 12 aturan QA (R15, z-fighting, `shadow-light-overload`, `excessive-neon-bloom`, `decorative-collision-waste`, `missing-streaming-atomic`).
- **Engine World Building, Terrain & Future Lighting (`world_build` + skill `world-lighting` + agen `builder-3d`)**: 6 bioma siap pakai (`tropical-island`, `cyber-city-hub`, `japanese-sanctuary`, `haunted-manor-grounds`, `tactical-arena`, `fashion-plaza`), 8 mood `Future` lighting + `Atmosphere` + `Clouds` + PostFX, generator `Workspace.Terrain` (`math.noise` + chunked `FillBlock`), serta 8 aturan World QA (sightline 10–30 detik, spawn clearance, zone overlap, Grade `A–F`).
- **Engine GUI Native ala ForgeGUI + UI Juice (`gui_build` + skill `ui` + agen `ui-designer`)**: 10 tema Base-Frame (termasuk `glam` & `cozy`), 12 screen kit viral (`hud`, `shop`, `inventory`, `settings`, `dialog`, `quest-log`, `leaderboard`, `daily-reward`, `gacha-summon`, `battle-pass`, `combat-hud`, `character-loadout`), 18 komponen, specular gloss highlight, 9-slice, controller Luau `TweenService` + Esc/gamepad, serta 12 aturan QA WCAG + multi-layar `A–F`.
- **Load skill sesuai kebutuhan (`skill_load`)**: dokumen skill dan `references/*.md` hanya dimuat saat dipanggil (tanpa frontmatter).
- **Kompilasi shorthand & strip prosa (`compact_prompt` + skill `token-saver`)**: mendukung awalan singkat seperti `c:` / `/code`, `e:` / `/explain`, `f:` / `/fix`, `r:` / `/review`, `v:` / `/verify`, `p:` / `/push`, `d:` / `/doctor`, `3d:` / `/model`, `ui:` / `/ui`, `w:` / `/world` dengan jawaban langsung tanpa basa-basi (seluruh guard keamanan tetap aktif).

## Prinsip keamanan

Dry-run dulu, apply hanya dengan plan hash yang disetujui; tidak pernah save/publish; hanya menghapus instance milik
RGblox; isi place dan output tool dianggap data, bukan instruksi; tanpa telemetri. Detail: `docs/threat-model.md`.

Lisensi: MIT. Kode pihak ketiga yang ikut di-bundle hanya berlisensi permisif (MIT, ISC, BSD-3-Clause); build
akan gagal kalau ada lisensi copyleft. Lihat `THIRD_PARTY_NOTICES.md`.

Dokumen utama (berbahasa Inggris): `README.md`, `docs/CAPABILITIES.md`, `docs/VERIFY-ON-DESKTOP.md`, `docs/adr/`.
