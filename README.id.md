# RGblox (Dokumentasi Bahasa Indonesia)

**Bangun, desain, dan verifikasi game Roblox langsung dari Git memakai Claude Code atau Google Antigravity.**

`v0.1.0-alpha` · `MIT` · `Claude Code & Google Antigravity` · `Rojo Opsional` · `20 MCP Tools · 22 Skills · 5 Agents`

> **[English README (`README.md`)](README.md)** · **[Plugin README](plugins/rgblox/README.md)** · **[Matriks Kapabilitas](docs/CAPABILITIES.md)** · **[Panduan Uji Desktop](docs/VERIFY-ON-DESKTOP.md)** · **[Threat Model](docs/threat-model.md)**

Folder proyek (di Git) adalah sumber kebenaran utama (*single source of truth*), sementara Roblox Studio bertindak sebagai target *live* yang disinkronkan lewat MCP server bawaan Studio. **Rojo bersifat opsional**—proyek Script-Sync / non-Rojo otomatis menghasilkan modul builder `--!strict` Luau (`format: "auto"`), sedangkan proyek Rojo tetap memakai alur `.model.json` dan `rojo_build`.

> [!NOTE]
> **Status (`0.1.0-alpha`)**: Seluruh komponen yang dapat diuji tanpa GUI Studio (engine diff/plan, MockStudio/Lune, tangga verifikasi Luau, compiler 3D/UI/World/animasi/VFX, runtime Luau, serta validasi plugin) sudah teruji secara *headless* di CI (**137 automated test**, **222 trigger + 22 outcome eval**). Integrasi Roblox Studio sungguhan tetap berstatus **`unverified`** sampai daftar cek di [`docs/VERIFY-ON-DESKTOP.md`](docs/VERIFY-ON-DESKTOP.md) dijalankan di mesin desktop Anda. Detail lengkap ada di [`docs/CAPABILITIES.md`](docs/CAPABILITIES.md).
>
> **Laporan lapangan R1 (2026-12-03)**: owner memakai `gui_build` dan `model_build` dari **Google Antigravity** (Gemini 4 Neon, effort Xhigh) pada game yang sedang dikembangkan, dan HUD serta model voxel hasilnya tampil di Roblox ([screenshot](docs/evidence/)). Laporan ini membuktikan tampilan yang terlihat, bukan seluruh daftar cek.
>
> **Laporan lapangan R2 (2026-12-04)**: owner memakai RGblox dari **Claude Code Desktop** dengan **Claude Opus 5.5** (effort max) langsung di project game-nya: gelombang tebasan pedang dan animasi tebasan yang dibuat dengan RGblox sudah menjadi bagian dari game ([screenshot](docs/evidence/)). Sesi itu juga menemukan Beam lengkung RGblox tampil sebagai pita vertikal, bukan bulan sabit. Laporan ini membuktikan pemakaian yang terlihat, bukan seluruh daftar cek.

---

## Arsitektur Singkat

```text
+-----------------------------------+       +----------------------------------------+       +---------------------+
|   Claude Code / Antigravity       | <---> |  Plugin RGblox + MCP Server (20 tool)  | <---> | Roblox Studio MCP   |
|   22 Skill · 5 Agen · Guard Hook  |       |  Diff/Push · Verify · 3D · World · GUI |       | Live Place Target   |
|                                   |       |  Animasi · VFX · Runtime Luau          |       |                     |
+-----------------------------------+       +----------------------------------------+       +---------------------+
                 ^                                              ^
                 |                                              |
                 +-------- Folder Proyek Git (Sumber Utama) ----+   (Adapter Rojo opsional: aktif hanya jika proyek memakai Rojo)
```

---

## 8 Pilar Utama RGblox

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

6. **Engine Animasi Karakter (`anim_build` + skill `animation` + agen `animator`)**
   - **22 klip prosedural R15/R6** dengan timing `smooth`, `snappy`, atau `weighty`: lokomosi (`idle`, `walk`, `run`, `jump`, `fall`, `land`, `climb`), combat (`punch`, `combo-3`, `sword-slash`, `slap`, `throw`, `grab`, `carry`, `block`, `hit-react`, `knockdown`), emote (`wave`, `cheer`, `dance`), dan makhluk (`pet-hop`, `pet-float`); 6 paket (`locomotion`, `brawler`, `sword-fighter`, `steal-and-slap`, `emotes`, `pet`).
   - **Klip keyframe kustom & rig kustom** dengan marker gameplay (`Hit`, `TrailOn`, `Release`...), layer tubuh atas, mirror, dan intensitas.
   - **AnimGraph** (state machine ala Anim Blueprint dengan blend space kecepatan, slot aksi, dan VFX dari marker) serta **IKRig** (foot planting, head look-at, hand reach di `IKControl`), keduanya runtime `--!strict` statis.
   - **13 aturan Anim QA** (`A–F`). Publikasi klip tetap langkah manual di Studio.

7. **Engine VFX ala Niagara (`vfx_build` + skill `vfx`)**
   - **Sistem, bukan emitter tunggal**: partikel, beam, trail, dan shell dengan modul spawn/shape/init/update/render, lampu, timeline 10 event (`burst`, `tween`, `flash`, `shake`, `highlight`, `jitter`...), dan skalabilitas low/medium/high.
   - **28 preset** (combat, magic, sci-fi, lingkungan, reward, gerakan) plus **14 varian mutation-aura** (`common`…`mythic`, `gold`, `diamond`, `rainbow`, `glitch`, `galaxy`...). Ganti tema preset apa pun lewat `palette`, `scale`, dan `intensity`; gabungkan beberapa preset dalam satu folder.
   - **Runtime `VfxPlayer`** (follow target, beam ke target bergerak, tier kualitas, culling jarak, anggaran efek aktif, camera shake yang bisa dimatikan, pembersihan otomatis) dan **13 aturan VFX QA** (`A–F`).

8. **Mode Hemat Token (`compact_prompt` & `skill_load`)**
   - Skema MCP 1 baris yang padat, `<rgblox_rules>` ringkas, pemuatan skill/referensi sesuai kebutuhan via `skill_load` (tanpa frontmatter), pemangkasan basa-basi, dan 12 awalan *shorthand*.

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
5. **Kembangkan & push dengan aman**: Buat skrip/3D/GUI/world/animasi/VFX -> jalankan `/rgblox:push` (atau `/push`) -> periksa `plan_hash` dry-run -> setujui perubahan.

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
| `a:` / `/anim` | Animasi karakter | Generator/paket + style -> `anim_build` -> Anim QA Grade A -> klip + AnimGraph |
| `fx:` / `/vfx` | VFX | Preset/varian + palette -> `vfx_build` -> VFX QA Grade A -> template + `VfxPlayer` |

---

## Prinsip Keamanan & Lisensi

- **Dry-run & `plan_hash`**: Penulisan ke Studio selalu menampilkan pratinjau dan meminta persetujuan hash rencana. Tool pembuat (`model_build`, `gui_build`, `world_build`, `anim_build`, `vfx_build`) default `write: false`, memvalidasi path agar tetap berada di dalam root proyek, dan tidak menimpa skrip atau runtime yang bukan buatannya.
- **Anti-publish tidak sengaja**: RGblox tidak pernah memanggil `save_place` atau endpoint publish, dan tidak pernah meng-upload animasi atau aset; hook guard menolak POST publish Open Cloud dan, pada mode default-nya, meminta izin pada `execute_luau` berisiko, upload permanen, serta aksi tulis Studio.
- **Mode guard `ask` atau `handoff`**: secara default (`ask`) guard meminta izin sebelum penulisan Studio yang dikonfirmasi, Luau berisiko, save, upload, dan penulisan Open Cloud, dan Claude menunggu "ya" dari Anda sebelum menerapkan rencana. Untuk sesi yang Anda serahkan penuh (*full handoff*), set **Guard mode** ke `handoff`: di Claude Code lewat `/config` (atau `"pluginConfigs": {"rgblox@rgblox": {"options": {"guard_mode": "handoff"}}}` di `~/.claude/settings.json`), di Antigravity lewat `RGBLOX_GUARD=handoff` pada environment yang menjalankannya. RGblox lalu berhenti meminta izin dan mode izin klien Anda yang memutuskan (dengan bypass permissions, tidak ada yang bertanya), dan Claude menerapkan sendiri rencana dry-run yang bersih. Publish tetap diblokir, payload RGblox palsu ditolak, dan Claude tetap bertanya sebelum `force`, menghapus instance yang tidak dikelola, menyelesaikan konflik, dan penulisan permanen di luar place. Opsi ini tersimpan di user settings Anda, yang tidak bisa diatur oleh settings proyek ([ADR-012](docs/adr/ADR-012-guard-handoff-mode.md)); berlaku penuh di sesi baru.
- **Tanpa hapus tak terkelola & tanpa telemetri**: Detail keamanan (T1–T22) tercantum di [`docs/threat-model.md`](docs/threat-model.md).
- **Lisensi**: **MIT**. Seluruh paket yang dibundel di `dist/` diaudit otomatis hanya berlisensi permisif (`MIT`, `ISC`, `BSD-3-Clause`). Lihat [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) dan daftar lengkap ADR di [`docs/adr/`](docs/adr/).
