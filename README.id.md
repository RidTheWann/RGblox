# RGblox (Dokumentasi Bahasa Indonesia)

**Bangun, desain, dan verifikasi game Roblox langsung dari Git memakai Claude Code atau Google Antigravity.**

`v0.1.0-alpha` · `MIT` · `Claude Code & Google Antigravity` · `Rojo Opsional` · `18 MCP Tools · 20 Skills · 4 Agents`

> **[English README (`README.md`)](README.md)** · **[Plugin README](plugins/rgblox/README.md)** · **[Matriks Kapabilitas](docs/CAPABILITIES.md)** · **[Panduan Uji Desktop](docs/VERIFY-ON-DESKTOP.md)** · **[Threat Model](docs/threat-model.md)**

Folder proyek (di Git) adalah sumber kebenaran utama (*single source of truth*), sementara Roblox Studio bertindak sebagai target *live* yang disinkronkan lewat MCP server bawaan Studio. **Rojo bersifat opsional**—proyek Script-Sync / non-Rojo otomatis menghasilkan modul builder `--!strict` Luau (`format: "auto"`), sedangkan proyek Rojo tetap memakai alur `.model.json` dan `rojo_build`.

> [!NOTE]
> **Status (`0.1.0-alpha`)**: Seluruh komponen yang dapat diuji tanpa GUI Studio (engine diff/plan, MockStudio/Lune, tangga verifikasi Luau, compiler 3D/UI/World, serta validasi plugin) sudah teruji secara *headless* di CI (**79 automated test**, **200 trigger + 20 outcome eval**). Integrasi Roblox Studio sungguhan tetap berstatus **`unverified`** sampai daftar cek di [`docs/VERIFY-ON-DESKTOP.md`](docs/VERIFY-ON-DESKTOP.md) dijalankan di mesin desktop Anda. Detail lengkap ada di [`docs/CAPABILITIES.md`](docs/CAPABILITIES.md).

---

## Arsitektur Singkat

```text
+-----------------------------------+       +----------------------------------------+       +---------------------+
|   Claude Code / Antigravity       | <---> |  Plugin RGblox + MCP Server (18 tool)  | <---> | Roblox Studio MCP   |
|   20 Skill · 4 Agen · Guard Hook  |       |  Diff/Push · Verify · 3D · World · GUI |       | Live Place Target   |
+-----------------------------------+       +----------------------------------------+       +---------------------+
                 ^                                              ^
                 |                                              |
                 +-------- Folder Proyek Git (Sumber Utama) ----+   (Adapter Rojo opsional: aktif hanya jika proyek memakai Rojo)
```

---

## 6 Pilar Utama RGblox

1. **Sinkronisasi Studio Deterministik & Undo (`studio_diff`, `studio_push`, `studio_pull`, `snapshot_restore`)**
   - Selalu **dry-run terlebih dahulu**: menghasilkan `plan_hash` persis sebelum menulis ke Studio.
   - Mendukung penanda kepemilikan (`RGbloxManaged`), snapshot otomatis sebelum push, deteksi konflik suntingan manual di Studio, dan penarikan skrip/objek kembali ke folder.

2. **Tangga Verifikasi Headless & Playtest (`verify_static`, `verify_playtest`)**
   - Validasi skema proyek, **StyLua**, **selene**, **luau-lsp** (dengan `globalTypes.d.luau` + `sourcemap_generate` tanpa butuh biner Rojo), unit test **Lune**, serta skenario playtest JSON.

3. **Engine 3D Micro-Detailing & QA Spasial (`model_build` + skill `modeling-3d` + agen `builder-3d`)**
   - **19 primitif parametrik**: `part`, `group`, `room` (plus `detailPass` pilaster & cornice interior), `stairs`, `arch`, `stack`, `wheel`, `tube`, `wedge`, `pillar`, `tree`, `fence`, `light_fixture` (beam volumetrik), `catenary`, `boulder`, `dome`, `frame_trim`, `prop_cluster` (`CanCollide=false, CanQuery=false`), dan `hinge_door` (`HingeConstraint` Servo + `ProximityPrompt`).
   - **8 genre kit trending** (`horror-corridor`, `anime-shrine`, `fps-cover-kit`, `cozy-island-cabin`, `runway-stage`, `obby-stage`, `stylized-weapon`, `vehicle-chassis`), **8 palet style**, PBR `SurfaceAppearance`, `Decal`/`Texture`/`ParticleEmitter`/`Fire`, `SpawnLocation`, dan `ModelStreamingMode: "Atomic"` otomatis.
   - **12 Aturan QA Spasial**: mendeteksi *z-fighting*, part melayang, skala avatar R15, kelebihan lampu bayangan (`> 6`), kelebihan `Neon` (`> 20`), kolisi dekoratif mubazir, dan model tanpa streaming `Atomic`.

4. **Engine AAA World Building, Terrain & Future Lighting (`world_build` + skill `world-lighting`)**
   - **6 Bioma Grade-A**: `tropical-island`, `cyber-city-hub`, `japanese-sanctuary`, `haunted-manor-grounds`, `tactical-arena`, `fashion-plaza`.
   - **8 Mood `Future` Lighting & `Clouds`**: `golden-hour`, `cyberpunk-night`, `stylized-day`, `horror-fog`, `cozy-dusk`, `arctic-crisp`, `volcanic-ember`, `glam-pastel` lengkap dengan `Atmosphere`, `Sky`, PostFX, dan skrip applier `--!strict`.
   - **Generator `Workspace.Terrain`**: skrip Luau `--!strict` berbasis `math.noise`, perataan area spawn, air pantai, dan jeda `task.wait()` tiap 160 kolom agar Studio tidak macet.
   - **8 Aturan World QA (`0–100`, Grade `A–F`)**: aturan jarak pandang (*sightline* 10–30 detik ke landmark tinggi), ruang aman spawn, tumpang tindih zona, anggaran part/cahaya, dan streaming.

5. **Engine UI Native ala ForgeGUI (`gui_build` + skill `ui` + agen `ui-designer`)**
   - **10 tema Base-Frame** (`glam`, `cozy`, `simulator`, `scifi`, `fantasy`, `cyberpunk`, `minimal-dark`, `minimal-light`, `military`, `cartoon`), **12 screen kit viral** (termasuk `gacha-summon`, `battle-pass`, `combat-hud`, `character-loadout`), **18 komponen**, *9-slice skinning*, controller `TweenService` + Esc/gamepad, serta **12 aturan QA WCAG & multi-viewport**.

6. **Mode Hemat Token (`compact_prompt` & `skill_load`)**
   - Skema MCP 1 baris yang padat, `<rgblox_rules>` ringkas, pemuatan skill/referensi sesuai kebutuhan via `skill_load` (tanpa frontmatter), pemangkasan basa-basi, dan 10 awalan *shorthand*.

---

## Mulai Cepat (Sekitar 5 Menit)

**Prasyarat**: Node.js 22+, Roblox Studio sudah login, serta **Claude Code** (>= `2.1.281`) atau **Google Antigravity** (App, CLI, atau IDE).

1. **Aktifkan Studio MCP**: Buka place di Studio -> **Assistant > ... > Manage MCP Servers > Enable Studio as MCP server**.
2. **Pasang plugin RGblox**:
   - **Claude Code**:
     ```text
     /plugin marketplace add RidTheWann/RGblox
     /plugin install rgblox@rgblox
     ```
   - **Google Antigravity**:
     ```bash
     agy plugin install https://github.com/RidTheWann/RGblox
     ```
   > Disarankan juga memasang plugin resmi **Roblox Studio** untuk alat playtest dan inspeksi interaktif.
3. **Inisialisasi folder game**: Jalankan `/rgblox:init new NamaGame` (Claude Code) atau `/init new NamaGame` (Antigravity); gunakan `adopt` untuk proyek lama. *(Opsional: pasang [Rokit](https://github.com/rojo-rbx/rokit), lalu `rokit install`.)*
4. **Cek setup**: Minta agen `"check my RGblox setup"` (`doctor`).
5. **Kembangkan & push dengan aman**: Buat skrip/3D/GUI/world -> jalankan `/rgblox:push` (atau `/push`) -> periksa `plan_hash` dry-run -> setujui perubahan.

---

## Ringkasan Shorthand Hemat Token

| Awalan | Fungsi | Kontrak Output |
| --- | --- | --- |
| `c:` / `/code` | Tulis kode | Satu blok kode lengkap (`--!strict` Luau secara default) |
| `e:` / `/explain` | Penjelasan singkat | Jawaban langsung, maksimal 3 baris |
| `f:` / `/fix` | Perbaikan minimal | Hanya diff minimal atau blok kode perbaikan |
| `r:` / `/review` | Review kode | Format poin `file:baris tingkat - masalah -> solusi` |
| `v:` / `/verify` | Cek statis | Menjalankan `verify_static`, laporan 1 baris per tahap |
| `p:` / `/push` | Dry-run push | Tampilkan `plan_hash` & daftar hapus, tunggu konfirmasi |
| `d:` / `/doctor` | Diagnostik setup | Tabel status `rgblox_status` + toolchain |
| `3d:` / `/model` | Pemodelan 3D | Siluet R15 -> `model_build` (19 primitif) -> bereskan 12-rule QA |
| `ui:` / `/ui` | Desain GUI | Tema Base-Frame -> `gui_build` -> QA Grade A + controller |
| `w:` / `/world` | World & Lighting | Bioma + sightline 10–30 detik + `Future` lighting + Terrain -> QA Grade A |

---

## Prinsip Keamanan & Lisensi

- **Dry-run & `plan_hash`**: Penulisan ke Studio selalu menampilkan pratinjau dan meminta persetujuan hash rencana. Tool pembuat (`model_build`, `gui_build`, `world_build`) default `write: false` dan memvalidasi path agar tetap berada di dalam root proyek.
- **Anti-publish tidak sengaja**: RGblox tidak pernah memanggil `save_place` atau endpoint publish; hook guard menolak POST publish Open Cloud dan meminta izin pada `execute_luau` berisiko, upload permanen, serta aksi tulis Studio.
- **Tanpa hapus tak terkelola & tanpa telemetri**: Detail keamanan (T1–T20) tercantum di [`docs/threat-model.md`](docs/threat-model.md).
- **Lisensi**: **MIT**. Seluruh paket yang dibundel di `dist/` diaudit otomatis hanya berlisensi permisif (`MIT`, `ISC`, `BSD-3-Clause`). Lihat [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) dan daftar lengkap ADR di [`docs/adr/`](docs/adr/).
