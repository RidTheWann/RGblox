# RGblox (Dokumentasi Bahasa Indonesia)

**Bangun, desain, dan verifikasi game Roblox langsung dari Git memakai Claude Code atau Google Antigravity.**

`v0.1.0-alpha` · `MIT` · `Claude Code & Google Antigravity` · `Rojo Opsional` · `20 MCP Tools · 22 Skills · 5 Agents`

> **[English README (`README.md`)](README.md)** · **[Plugin README](plugins/rgblox/README.md)** · **[Matriks Kapabilitas](docs/CAPABILITIES.md)** · **[Panduan Uji Desktop](docs/VERIFY-ON-DESKTOP.md)** · **[Threat Model](docs/threat-model.md)**

Folder proyek (di Git) adalah sumber kebenaran utama (*single source of truth*), sementara Roblox Studio bertindak sebagai target *live* yang disinkronkan lewat MCP server bawaan Studio. **Rojo bersifat opsional**—proyek Script-Sync / non-Rojo otomatis menghasilkan modul builder `--!strict` Luau (`format: "auto"`), sedangkan proyek Rojo tetap memakai alur `.model.json` dan `rojo_build`.

## Pasang dalam 3 Langkah

Yang Anda butuhkan: **Roblox Studio** dan **Claude Code** (tab **Code** di aplikasi desktop Claude, atau aplikasi `claude` di terminal). Tidak ada yang perlu diatur.

1. **Pasang Node.js** (gratis; RGblox berjalan di atasnya): unduh installer **LTS** dari [nodejs.org](https://nodejs.org), lalu klik Next sampai selesai. Lewati langkah ini jika `node --version` sudah menunjukkan 22 atau lebih baru.
2. **Izinkan Studio terhubung ke AI**: di Roblox Studio, buka place Anda, lalu **Assistant > ⋯ > Manage MCP Servers** dan nyalakan **Enable Studio as MCP server**.
3. **Tambahkan RGblox ke Claude Code**: ketik perintah ini di chat Claude Code, konfirmasi, lalu pilih **User** saat ditanya lokasi pemasangan:
   ```text
   /plugin install rgblox --marketplace RidTheWann/RGblox
   ```
   Jika aplikasi desktop bilang perintah itu tidak tersedia di sana, jalankan ini di terminal (butuh aplikasi `claude` di terminal; aplikasi desktop ikut memakainya):
   ```bash
   claude plugin install rgblox --marketplace RidTheWann/RGblox
   ```

Selesai. Buka sesi Claude Code baru di folder game Anda dan ketik **"check my RGblox setup"**. Setelah itu minta saja yang Anda mau, misalnya "buatkan HUD koin" atau "tambahkan efek tebasan pedang", lalu setujui rencana yang ditunjukkan RGblox sebelum place Anda diubah.

- **Pakai Google Antigravity** alih-alih Claude Code: `agy plugin install https://github.com/RidTheWann/RGblox`, lalu langkah 2.
- **Biarkan Claude bekerja tanpa berhenti bertanya**: jalankan Claude Code dengan **bypass permissions** (aplikasi desktop: nyalakan di Settings, lalu pilih di menu mode; terminal: `claude --dangerously-skip-permissions`). RGblox ikut berhenti bertanya: Claude menyinkronkan, menjalankan kode, dan menyelesaikan konflik sendiri lalu melaporkan apa yang diubah; publish tetap diblokir. Pakai di place yang bisa Anda pulihkan. Di mode lain, termasuk Auto, RGblox tetap bertanya sebelum mengubah place Anda.

> [!NOTE]
> **Status (`0.1.0-alpha`)**: RGblox **sudah dipakai untuk pengembangan game di Roblox Studio sungguhan**, dari Google Antigravity dan Claude Code Desktop (laporan pemilik R1-R3 di [`docs/VERIFY-ON-DESKTOP.md`](docs/VERIFY-ON-DESKTOP.md)). Seluruh komponen yang dapat diuji tanpa GUI Studio (engine diff/plan, MockStudio/Lune, tangga verifikasi Luau, compiler 3D/UI/World/animasi/VFX, runtime Luau, serta validasi plugin) sudah teruji secara *headless* di CI (**291 automated test**, **233 trigger + 22 outcome eval**). Pengecekan Studio yang lebih rinci dan belum terlihat dari pemakaian nyata (transport push, Undo Studio untuk sebuah push, konflik, prompt guard dan handoff, beberapa Studio sekaligus, serta ikon, style dan layar GUI terbaru) tetap `unverified` sampai daftar cek di file itu mencakupnya. Detail lengkap ada di [`docs/CAPABILITIES.md`](docs/CAPABILITIES.md).
>
> **Laporan lapangan R1 (2026-12-03)**: owner memakai `gui_build` dan `model_build` dari **Google Antigravity** (Gemini 4 Neon, effort Xhigh) pada game yang sedang dikembangkan, dan HUD serta model voxel hasilnya tampil di Roblox ([screenshot](docs/evidence/)). Laporan ini membuktikan tampilan yang terlihat, bukan seluruh daftar cek.
>
> **Laporan lapangan R2 (2026-12-04)**: owner memakai RGblox dari **Claude Code Desktop** dengan **Claude Opus 5.5** (effort max) langsung di project game-nya: gelombang tebasan pedang dan animasi tebasan yang dibuat dengan RGblox sudah menjadi bagian dari game ([screenshot](docs/evidence/)). Sesi itu juga menemukan Beam lengkung RGblox tampil sebagai pita vertikal, bukan bulan sabit (sudah diperbaiki: `slash-arc` kini menghadap kamera; cek ulang di Studio ada di langkah VERIFY 14.4). Laporan ini membuktikan pemakaian yang terlihat, bukan seluruh daftar cek.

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
   - **10 tema Base-Frame** (`glam`, `cozy`, `simulator`, `scifi`, `fantasy`, `cyberpunk`, `minimal-dark`, `minimal-light`, `military`, `cartoon`), **17 screen kit** (termasuk `gacha-summon`, `battle-pass`, `combat-hud`, `character-loadout`, `main-menu`, `pause`, `results`, `codes`, `rebirth`), **19 komponen**, *9-slice skinning*, controller `TweenService` + Esc/gamepad, serta **19 aturan QA WCAG & multi-viewport**. Emoji dan simbol piktografik di teks atau nama GUI dihitung sebagai error, dan `gui_build` menolak menulisnya. Empat aturan menangkap ciri UI hasil generator: teks pengisi (lorem ipsum, "Item 1"), lebih dari tiga font, sudut dalam yang sebulat induknya, dan tombol berisi simbol ketikan alih-alih ikon. Judul memakai font display tema, teks isi memakai font body, dan bar mengambil warna isi dari warna tema (`variant`).
   - **10 gaya dan 12 palet**: `flat`, `glossy`, `bevel`, `neon`, `sticker`, `chunky` (outline tebal, bayangan keras, shading dua tone), `soft`, `tactical`, `pixel`, dan `ornate`; bayangan digambar dengan `UIShadow`. Pakai `palette` kurasi atau `palette_from` berisi satu sampai tiga warna game Anda sendiri: warna aksen dipakai persis, sisanya dibuat di OKLCH dengan kontras teks yang tetap terbaca. Susun sebagai `{ base, style, palette atau palette_from, tokens }`. Sudut yang bersarang selalu lebih kecil dari induknya, dan tidak ada tema yang memakai aksen indigo atau ungu sebagai bawaan.
   - **64 ikon orisinal** (27 ikon sistem, 37 ikon konten) di grid 24 unit: node ikon, serta ikon di tombol, pil mata uang, bar, toast dan slot item. Ikon digambar secara native dari Frame tanpa upload, atau diambil dari satu atlas ikon (`mode: "icons"`: PNG, SVG dan manifest; finish bawaan `3d`: ikon tebal yang disinari dari kiri atas dengan kilau putih dan outline navy, plus `chunky`, siluet dan lima finish lain) yang Anda upload ke Roblox sekali saja. Tombol tutup dan tambah memakai ikon sungguhan, bukan huruf "X" dan "+".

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

## Detail Setup

**Kebutuhan**: Node.js 22+, Roblox Studio (sudah login) dengan **Enable Studio as MCP server** menyala, serta **Claude Code** 2.1.295 atau lebih baru (guard baru bisa memblokir penulisan Studio saat guard itu sendiri gagal mulai 2.1.295) atau **Google Antigravity** (App, CLI, atau IDE).

- **Cara pasang lain**: di aplikasi desktop, **+** > **Add plugins** menampilkan plugin dari marketplace yang sudah Anda tambahkan. Di terminal dengan Claude Code lebih lama dari 2.1.292, tambahkan marketplace dulu:
  ```bash
  claude plugin marketplace add RidTheWann/RGblox
  claude plugin install rgblox@rgblox
  ```
  Google Antigravity: `agy plugin install https://github.com/RidTheWann/RGblox` (atau salin `plugins/rgblox` ke `.agents/plugins/rgblox`).
- **Disarankan juga**: plugin/MCP server resmi **Roblox Studio** untuk alat playtest dan inspeksi interaktif.
- **Mulai folder game**: `/rgblox:init new NamaGame` (Claude Code) atau `/init new NamaGame` (Antigravity); gunakan `adopt` untuk proyek lama.
- **Cek tambahan (opsional)**: pasang [Rokit](https://github.com/rojo-rbx/rokit), lalu jalankan `rokit install` di folder game untuk StyLua, selene, luau-lsp, dan Lune. RGblox tetap jalan tanpa semua itu.
- **Cek setup**: minta agen `"check my RGblox setup"` (`doctor`).
- **Sehari-hari**: buat skrip/3D/GUI/world/animasi/VFX -> jalankan `/rgblox:push` (atau `/push`) -> periksa rencana dry-run dan `plan_hash`-nya -> setujui.

---

## Ringkasan Shorthand Hemat Token

| Awalan | Fungsi | Kontrak Output |
| --- | --- | --- |
| `c:` / `/code` | Tulis kode | Satu blok kode lengkap (`--!strict` Luau secara default) |
| `e:` / `/explain` | Penjelasan singkat | Jawaban langsung, maksimal 3 baris |
| `f:` / `/fix` | Perbaikan minimal | Hanya diff minimal atau blok kode perbaikan |
| `r:` / `/review` | Review kode | Format poin `file:baris tingkat - masalah -> solusi` |
| `v:` / `/verify` | Cek statis | Menjalankan `verify_static`, laporan 1 baris per tahap |
| `p:` / `/push` | Dry-run push | Tampilkan `plan_hash` & daftar hapus, tunggu konfirmasi (handoff: langsung diterapkan tanpa bertanya) |
| `d:` / `/doctor` | Diagnostik setup | Tabel status `rgblox_status` + toolchain |
| `3d:` / `/model` | Pemodelan 3D | Siluet R15 -> `model_build` (19 primitif) -> bereskan 12-rule QA |
| `ui:` / `/ui` | Desain GUI | Tema + gaya + palet -> `gui_build` (ikon, tanpa emoji) -> QA Grade A + controller |
| `w:` / `/world` | World & Lighting | Bioma + sightline 10–30 detik + `Future` lighting + Terrain -> QA Grade A |
| `a:` / `/anim` | Animasi karakter | Generator/paket + style -> `anim_build` -> Anim QA Grade A -> klip + AnimGraph |
| `fx:` / `/vfx` | VFX | Preset/varian + palette -> `vfx_build` -> VFX QA Grade A -> template + `VfxPlayer` |

---

## Prinsip Keamanan & Lisensi

- **Dry-run & `plan_hash`**: `studio_push`, `studio_pull`, `snapshot_restore`, dan `studio_selftest` selalu menampilkan pratinjau dan meminta nilai konfirmasi yang persis (`plan_hash`, `pull_hash` atau `restore_hash` yang dihitung ulang; `"run-selftest"` untuk selftest). Tool pembuat (`model_build`, `gui_build`, `world_build`, `anim_build`, `vfx_build`) default `write: false`, memvalidasi path agar tetap berada di dalam root proyek, dan tidak menimpa skrip atau runtime yang bukan buatannya.
- **Anti-publish tidak sengaja**: RGblox tidak pernah memanggil `save_place` atau endpoint publish, dan tidak pernah meng-upload animasi atau aset; hook guard menolak POST publish Open Cloud dan, pada mode default-nya, meminta izin pada `execute_luau` berisiko, upload permanen, serta aksi tulis Studio.
- **Handoff hanya saat bypass permissions**: di mode Manual, Accept edits, Plan, dan Auto, guard meminta izin sebelum penulisan Studio yang dikonfirmasi, Luau berisiko, save, upload, dan penulisan Open Cloud (di `dontAsk` permintaan itu menjadi penolakan), dan Claude menunggu "ya" dari Anda sebelum menerapkan rencana. Jalankan Claude Code dengan **bypass permissions** dan RGblox menyerahkan kendali sepenuhnya (*handoff*): tanpa prompt RGblox dan tanpa pertanyaan dari Claude, yang menerapkan rencana, menyelesaikan konflik, menghapus instance yang tidak dikelola, dan melakukan penulisan permanen (upload, generation, Open Cloud) sendiri lalu melaporkannya beserta id snapshot untuk undo (versi sebelumnya tetap bertanya di sesi bypass). Hanya publish yang tetap diblokir, dan payload RGblox palsu ditolak. Hanya Anda yang bisa memulai sesi dengan bypass permissions (settings proyek tidak bisa), jadi tidak ada yang perlu diatur. Google Antigravity tidak punya mode seperti itu: set `RGBLOX_GUARD=handoff` di environment yang menjalankannya, jangan di file proyek ([ADR-012](docs/adr/ADR-012-guard-handoff-mode.md)).
- **Tanpa hapus tak terkelola & tanpa telemetri**: Detail keamanan (T1–T22) tercantum di [`docs/threat-model.md`](docs/threat-model.md).
- **Lisensi**: **MIT**. Seluruh paket yang dibundel di `dist/` diaudit otomatis hanya berlisensi permisif (`MIT`, `ISC`, `BSD-3-Clause`). Lihat [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) dan daftar lengkap ADR di [`docs/adr/`](docs/adr/).
