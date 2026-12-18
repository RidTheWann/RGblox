<p align="center">
  <img src="docs/evidence/headless/banner.png" alt="RGblox: bangun game Roblox dengan meminta ke AI, dan setujui setiap perubahan sebelum masuk ke place Anda" width="100%">
</p>

<p align="center">
  <a href="https://github.com/RidTheWann/RGblox/actions/workflows/ci.yml"><img src="https://github.com/RidTheWann/RGblox/actions/workflows/ci.yml/badge.svg?branch=main" alt="Status CI"></a>
  <a href="CHANGELOG.md"><img src="https://img.shields.io/badge/version-0.9.0-2dd4bf" alt="Versi 0.9.0"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-2dd4bf" alt="Lisensi MIT"></a>
  <a href="https://github.com/RidTheWann/RGblox/stargazers"><img src="https://img.shields.io/github/stars/RidTheWann/RGblox?style=flat&logo=github&color=fbbf24" alt="Star GitHub"></a>
  <a href="https://github.com/RidTheWann/RGblox/graphs/contributors"><img src="https://img.shields.io/github/contributors/RidTheWann/RGblox?color=2dd4bf" alt="Kontributor"></a>
  <a href="CONTRIBUTING.md"><img src="https://img.shields.io/badge/PRs-welcome-2dd4bf" alt="Pull request dipersilakan"></a>
  <a href="https://github.com/sponsors/RidTheWann"><img src="https://img.shields.io/badge/sponsor-RidTheWann-ea4aaa?logo=githubsponsors&logoColor=white" alt="Sponsori RidTheWann"></a>
  <br>
  <img src="https://img.shields.io/badge/works%20with-Claude%20Code%20%7C%20Google%20Antigravity-2dd4bf" alt="Bekerja dengan Claude Code dan Google Antigravity">
</p>

<p align="center">
  <a href="README.md">English</a> · <b>Bahasa Indonesia</b> ·
  <a href="#mulai-dalam-3-langkah">Pasang</a> ·
  <a href="#lihat-hasilnya">Bukti</a> ·
  <a href="#place-anda-tetap-aman">Keamanan</a> ·
  <a href="#tanya-jawab">Tanya jawab</a> ·
  <a href="#kontribusi">Kontribusi</a> ·
  <a href="#keamanan">Keamanan</a> ·
  <a href="#sponsor">Sponsor</a> ·
  <a href="docs/CAPABILITIES.md">Kapabilitas</a>
</p>

---

## Apa itu RGblox?

**RGblox adalah add-on gratis untuk asisten coding AI ([Claude Code](https://claude.com/claude-code) dan Google Antigravity) yang membuat Anda bisa membangun game Roblox cukup dengan menjelaskan apa yang Anda mau, pakai bahasa sehari-hari.**

Anda bilang *"buatkan HUD penghitung koin"* atau *"tambahkan efek tebasan pedang"*. AI membuatnya di folder game Anda, RGblox memeriksa kualitasnya, lalu menunjukkan dengan tepat apa saja yang akan berubah di Roblox Studio. **Tidak ada yang masuk ke place Anda sebelum rencana itu disetujui**, dan RGblox menyimpan titik undo sebelum setiap perubahan.

```mermaid
flowchart LR
    A["Anda meminta<br/>dengan bahasa biasa"] --> B["AI + RGblox membuatnya<br/>di folder game Anda"]
    B --> C["Cek kualitas dan<br/>rencana untuk Studio"]
    C --> D{"Setujui<br/>rencananya?"}
    D -- "Ya" --> E["Diterapkan ke Roblox Studio,<br/>dicek, titik undo disimpan"]
    D -- "Ubah dulu" --> B
```

**Untuk siapa:** kreator Roblox yang ingin dibantu AI membuat UI, model 3D, world, animasi, efek, dan skrip, tanpa membiarkan AI mengubah game diam-diam. Anda tidak perlu memasang Rojo atau alat lain.

## Lihat hasilnya

### Di game Roblox sungguhan

Screenshot ini diambil dari game milik owner di Roblox Studio dan menunjukkan bagian yang dibuat dengan RGblox ([laporan owner R1, R2, dan R4](docs/VERIFY-ON-DESKTOP.md)).

<table>
  <tr>
    <td width="50%"><img src="docs/evidence/2026-12-03-antigravity-gui-hud.jpg" alt="HUD game dari gui_build: timer badai, penghitung uang, banner peringatan, popup Welcome back, menu samping dan tombol aksi"></td>
    <td width="50%"><img src="docs/evidence/2026-12-03-antigravity-3d-models.jpg" alt="Makhluk voxel, altar dan papan leaderboard dari model_build"></td>
  </tr>
  <tr>
    <td><b>UI game</b> (<code>gui_build</code>): bar HUD, peringatan, popup "Welcome back", menu samping, dan tombol aksi dengan petunjuk tombol keyboard. Google Antigravity, R1.</td>
    <td><b>Model 3D</b> (<code>model_build</code>): makhluk voxel, altar, dan papan leaderboard. Google Antigravity, R1.</td>
  </tr>
  <tr>
    <td><img src="docs/evidence/2026-12-04-claude-code-slash-vfx-variants.jpg" alt="Dua varian gelombang tebasan RGblox dibandingkan di lantai gelap, dengan rig dalam pose tebasan"></td>
    <td><img src="docs/evidence/2026-12-04-claude-code-slash-poses.jpg" alt="Rig dalam pose animasi tebasan pedang dengan bilah bercahaya"></td>
  </tr>
  <tr>
    <td><b>Efek visual</b> (<code>vfx_build</code>): dua versi gelombang tebasan pedang dibandingkan berdampingan. Claude Code, R2.</td>
    <td><b>Animasi karakter</b> (<code>anim_build</code>): rig dalam pose tebasan pedang. Claude Code, R2.</td>
  </tr>
</table>

<p align="center">
  <img src="docs/evidence/2026-12-04-claude-code-game-play.jpg" alt="Game pedang milik owner dalam mode Play" width="77%">
  <img src="docs/evidence/2026-12-04-claude-code-session.jpg" alt="Sesi Claude Code yang membuat efek tebasan, dipantau dari HP" width="20%">
  <br>
  <sub>Game pedang milik owner dalam mode Play. Gelombang tebasan dan animasi tebasannya dibuat dengan RGblox, di sesi Claude Code sebelah kanan (dipantau dari HP). R2.</sub>
</p>

<p align="center">
  <img src="docs/evidence/2026-12-05-voxel-pets-wolf.jpg" alt="Serigala putih voxel berkalung merah di atas podium pajangan, dengan anjing hitam berkepala tiga dan burung emas di belakangnya" width="32%">
  <img src="docs/evidence/2026-12-05-voxel-pets-hound.jpg" alt="Anjing hitam voxel berkepala tiga dengan retakan lava menyala di atas podium pajangan" width="32%">
  <img src="docs/evidence/2026-12-05-voxel-pets-bird.jpg" alt="Burung emas voxel dengan sayap terbentang dan lingkaran cahaya di atas podium pajangan" width="32%">
  <br>
  <sub><b>Model 3D</b> di game milik owner di Studio: pet voxel (serigala putih, anjing lava berkepala tiga, dan burung emas berhalo) di atas podium pajangan, dengan kios di belakangnya. Dibuat dengan RGblox, menurut owner. R4.</sub>
</p>

### Bukti yang bisa Anda jalankan ulang

Gambar di bawah bukan mock-up. [`scripts/readme-evidence.mjs`](scripts/readme-evidence.mjs) menjalankan server RGblox yang sama dengan yang ada di plugin, berbicara dengannya lewat protokol MCP sungguhan, mengarahkannya ke **MockStudio** (pengganti Roblox Studio yang menjalankan kode Luau di [Lune](https://github.com/lune-org/lune)), lalu menyalin setiap jawaban apa adanya. Catatan mentahnya ada di [`docs/evidence/headless/`](docs/evidence/headless/).

**Sinkronisasi aman.** Perubahan hanyalah rencana sampai disetujui. Kode persetujuan yang salah ditolak; kode yang benar menerapkan perubahan, membaca ulang Studio untuk mengeceknya, dan menyimpan snapshot untuk undo.

<p align="center"><img src="docs/evidence/headless/safe-push.png" alt="Lima panggilan tercatat: lihat rencana, dry run, persetujuan salah ditolak, rencana yang disetujui diterapkan dan diverifikasi, Studio sinkron" width="92%"></p>

**Cek kualitas bawaan.** Setiap builder menilai hasilnya sendiri sebelum menulis apa pun, dan menampilkan peringatannya (di sini peringatan z-fighting pada model 3D, dan pengingat untuk meng-upload gambar ikon).

<p align="center"><img src="docs/evidence/headless/builders-qa.png" alt="Lima dry run builder dengan nilai kualitasnya: GUI A 95/100, model 3D 1 peringatan, world A 100/100, animasi 100/100, VFX 100/100" width="92%"></p>

<table>
  <tr>
    <td width="42%" valign="top"><img src="docs/evidence/headless/icon-atlas.png" alt="64 ikon inti game yang dirender gui_build dengan finish pack"></td>
    <td width="58%" valign="top"><img src="docs/evidence/headless/tests.png" alt="npm test: 632 test, 632 lulus, 0 gagal, 0 dilewati, 128 suite"></td>
  </tr>
  <tr>
    <td valign="top"><b>246 ikon orisinal</b> (yang tampil 64 ikon inti), dirender oleh <code>gui_build</code> menjadi satu gambar yang cukup di-upload ke Roblox sekali, di sini dengan finish <code>pack</code>. Ditampilkan persis seperti yang ditulis tool.</td>
    <td valign="top"><b>632 test otomatis</b>, dijalankan dengan toolchain Luau sungguhan dan Blender: semua 632 lulus; tanpa Blender, seperti di CI, empat dilewati. CI menjalankannya di setiap pull request.</td>
  </tr>
</table>

## Mulai dalam 3 langkah

**Yang Anda butuhkan:** Roblox Studio (Windows atau macOS) dan Claude Code: tab **Code** di aplikasi desktop Claude, atau perintah `claude` di terminal. Tidak ada yang perlu diatur.

1. **Pasang Node.js** (gratis; RGblox berjalan di atasnya). Unduh installer **LTS** dari [nodejs.org](https://nodejs.org), lalu klik Next sampai selesai. Lewati langkah ini jika `node --version` sudah menunjukkan 22 atau lebih baru.
2. **Izinkan Studio terhubung ke AI.** Di Roblox Studio, buka place Anda, lalu ke **Assistant > ⋯ > Manage MCP Servers** dan nyalakan **Enable Studio as MCP server**.
3. **Tambahkan RGblox ke Claude Code.** Ketik perintah ini di chat Claude Code, konfirmasi, lalu pilih **User** saat ditanya lokasi pemasangan:

   ```text
   /plugin install rgblox --marketplace RidTheWann/RGblox
   ```

   Jika aplikasi desktop bilang perintah itu tidak tersedia di sana, jalankan ini di terminal (aplikasi desktop ikut memakainya):

   ```bash
   claude plugin install rgblox --marketplace RidTheWann/RGblox
   ```

**Selesai.** Buka sesi Claude Code baru di folder game Anda dan ketik **"check my RGblox setup"**.

> [!IMPORTANT]
> **Memasang RGblox sebelum 7 Desember 2026?** Salinan Anda tidak pernah ter-update: Claude Code hanya mengganti plugin jika versinya berubah, dan versi RGblox tidak pernah berubah. Perbaikan setelahnya tidak ada di salinan itu, misalnya guard yang tidak bertanya lagi di mode bypass permissions. Update sekali di terminal, lalu restart Claude Code ([ADR-017](docs/adr/ADR-017-plugin-version-follows-content.md)):
>
> ```bash
> claude plugin marketplace update rgblox
> claude plugin update rgblox@rgblox
> ```

> [!TIP]
> **Pakai Google Antigravity?** Jalankan `agy plugin install https://github.com/RidTheWann/RGblox`, lalu lakukan langkah 2.

<details>
<summary><b>Cara pasang lain dan tambahan opsional</b></summary>

- **Kebutuhan lengkap:** Node.js 22+, Roblox Studio (sudah login) dengan **Enable Studio as MCP server** menyala, dan **Claude Code 2.1.295 atau lebih baru** (mulai versi itu guard memblokir penulisan Studio jika guard sendiri gagal) atau **Google Antigravity** (App, CLI, atau IDE).
- **Dari menu aplikasi desktop:** **+** > **Add plugins** menampilkan plugin dari marketplace yang sudah Anda tambahkan.
- **Claude Code lebih lama dari 2.1.292** di terminal: tambahkan marketplace dulu.

  ```bash
  claude plugin marketplace add RidTheWann/RGblox
  claude plugin install rgblox@rgblox
  ```

- **Google Antigravity secara manual:** salin `plugins/rgblox` ke `.agents/plugins/rgblox`.
- **Update:** jalankan `claude plugin marketplace update rgblox` dan `claude plugin update rgblox@rgblox`, lalu restart Claude Code. Versi RGblox berubah setiap kali isi plugin berubah, jadi setiap update membawa versi terbaru; `/plugin` juga bisa menyalakan auto-update untuk marketplace RGblox (mati secara default untuk marketplace selain milik Anthropic). "check my RGblox setup" menampilkan versi yang Anda jalankan.
- **Disarankan juga:** plugin/MCP server resmi **Roblox Studio**, untuk playtest dan inspeksi interaktif.
- **Mulai folder game baru:** `/rgblox:init new NamaGame` (Claude Code) atau `/init new NamaGame` (Antigravity). Pakai `adopt` alih-alih `new` untuk proyek yang sudah ada.
- **Cek tambahan (opsional):** pasang [Rokit](https://github.com/rojo-rbx/rokit), lalu jalankan `rokit install` di folder game untuk StyLua, selene, luau-lsp, dan Lune. RGblox tetap jalan tanpa semua itu.

</details>

## Cara memakainya

Cukup minta. RGblox memberi AI alat dan pengetahuan yang tepat untuk tiap jenis permintaan:

| Anda ingin... | Coba katakan | Yang dipakai RGblox |
| --- | --- | --- |
| Mengecek semua sudah terhubung | "check my RGblox setup" | skill `doctor`, `rgblox_status` |
| Membuat HUD, toko, menu, atau popup | "buatkan HUD koin bergaya kartun" | `gui_build` |
| Membuat seluruh antarmuka dalam satu gaya, termasuk asetnya | "buatkan seluruh UI game saya dari gambar referensi ini" | skill `game-ui-pipeline`, `gui_build` |
| Membuat properti atau bangunan 3D | "buatkan kabin pulau yang nyaman" | `model_build` |
| Membuat map dengan terrain dan pencahayaan | "buatkan pulau tropis saat golden hour" | `world_build` |
| Menganimasikan karakter | "tambahkan animasi tebasan pedang" | `anim_build` |
| Menambah efek visual | "tambahkan efek tebasan pedang" | `vfx_build` |
| Menambah suara dan musik | "tambahkan suara langkah, suara koin, dan musik lofi untuk lobby" | `sfx_build` |
| Mengecek skrip dari kesalahan | "cek skrip saya" | `verify_static` |
| Mengirim perubahan ke Studio | "push perubahan saya" atau `/rgblox:push` | `studio_diff`, `studio_push` |
| Menarik suntingan di Studio kembali ke folder | "pull dari Studio" atau `/rgblox:pull` | `studio_pull` |
| Membatalkan sebuah push | "pulihkan snapshot terakhir" | `snapshot_restore` |

**Yang terjadi setelah Anda meminta:**

1. AI membuat yang Anda minta sebagai **pratinjau**, lengkap dengan nilai kualitas (A sampai F).
2. Hasilnya disimpan sebagai file di folder game Anda, yang bisa Anda simpan di Git.
3. RGblox membandingkan folder dengan Studio dan menunjukkan **rencana**: apa yang akan dibuat, diubah, atau dihapus.
4. Rencana disetujui: oleh Anda, atau oleh Claude jika Anda memilih membiarkannya bekerja sendiri (lihat di bawah).
5. RGblox menerapkan rencana, membaca ulang Studio untuk memastikan berhasil, dan menyimpan **snapshot** agar bisa di-undo.

## Place Anda tetap aman

- **Selalu rencana dulu.** Setiap penulisan ke Studio dimulai sebagai dry run. Untuk menerapkannya, persetujuan harus membawa kode yang dihitung dari rencana yang persis sama, jadi persetujuan yang basi atau tebakan tidak berbuat apa-apa.
- **Titik undo.** RGblox mengambil snapshot sebelum setiap push; minta pulihkan kapan saja.
- **Hanya menghapus buatannya sendiri.** RGblox menandai instance yang dibuatnya (`RGbloxManaged`) dan membiarkan yang lain, kecuali Anda (atau Claude, di mode bypass) memutuskan lain.
- **Tidak ada publish tak sengaja.** RGblox tidak pernah menyimpan atau mem-publish place Anda dan tidak pernah meng-upload animasi atau aset. Guard-nya memblokir publish lewat Open Cloud.
- **Tanpa pelacakan.** RGblox tidak mengumpulkan telemetri. Satu-satunya unduhannya adalah definisi tipe Roblox untuk cek kode, yang harus Anda aktifkan sendiri dan dicek dengan checksum tetap. (Prompt Anda tetap dikirim ke penyedia AI yang Anda pakai, seperti asisten AI mana pun.)

**Kapan RGblox bertanya sebelum bertindak?**

| Cara Anda menjalankan AI | Yang dilakukan RGblox |
| --- | --- |
| Mode biasa mana pun: Manual, Accept edits, Plan, Auto | Bertanya sebelum mengubah place Anda, menjalankan kode berisiko, menyimpan, meng-upload, atau menulis ke Open Cloud. Claude menunggu "ya" dari Anda sebelum menerapkan rencana. |
| **Bypass permissions** (desktop: nyalakan di Settings, lalu pilih di menu mode; terminal: `claude --dangerously-skip-permissions`) | Menyerahkan kendali sepenuhnya: Claude menyinkronkan, menjalankan kode, dan menyelesaikan konflik sendiri, lalu melaporkan apa yang diubah beserta id snapshot untuk undo. **Publish tetap diblokir.** Pakai di place yang bisa Anda pulihkan. |

Hanya Anda yang bisa memulai sesi dalam mode bypass; settings proyek tidak bisa. Google Antigravity tidak punya mode seperti itu: set `RGBLOX_GUARD=handoff` di environment yang menjalankannya, jangan di file proyek ([ADR-012](docs/adr/ADR-012-guard-handoff-mode.md)). Detail lengkap: [threat model](docs/threat-model.md).

## Apa saja yang bisa dibuat RGblox

| Bidang | Yang bisa Anda minta | Cek kualitas bawaan |
| --- | --- | --- |
| **UI game** (`gui_build`) | 17 layar siap pakai (HUD, toko, inventori, hadiah harian, battle pass, gacha, menu utama...), 10 tema, 10 gaya, palet dari warna game Anda sendiri, 246 ikon orisinal | 21 aturan, nilai A–F: keterbacaan, ukuran tombol di HP/tablet/desktop, tanpa emoji, tanpa teks pengisi |
| **Model 3D** (`model_build`) | Properti dan bangunan dari 21 balok dasar (termasuk voxel dan mesh), di-weld atau sebagai model prosedural yang bisa diubah, 8 kit genre (koridor horor, kuil anime, stage obby, sasis kendaraan...), MeshPart PBR dengan map 2K (peti harta, kit dungeon modular, serigala) dan skill Blender untuk file mesh milikmu | 22 aturan, nilai A–F: z-fighting, part melayang, skala karakter, lampu atau neon berlebihan, anggaran segitiga, kerapatan texel, topologi, UV dan map |
| **World** (`world_build`) | 10 bioma lengkap, 11 suasana pencahayaan dengan angin (termasuk lookdev dan sinematik), terrain halus otomatis | 11 aturan, nilai A–F: jarak pandang, ruang spawn, atmosfer, anggaran cahaya |
| **Animasi** (`anim_build`) | 38 klip siap pakai (jalan, strafe, jongkok, berenang, roll, tebasan pedang, tendangan, sihir, kombo, emote, pet), 9 paket, keyframe Anda sendiri, state machine dan IK kaki/kepala | 15 aturan, nilai A–F: loop patah, batas sendi, marker hit yang hilang |
| **Efek visual** (`vfx_build`) | 87 preset dari tingkat master sampai basic (combat, sihir, efek status, cuaca, hadiah...) dan 17 varian aura, tekstur partikel dan mesh buatan sendiri, proyektil, pratinjau frame, plus skrip pemutar untuk culling, tingkat kualitas, dan pembersihan | 15 aturan, nilai A–F: anggaran partikel, overdraw, efek yang tidak pernah selesai |
| **Suara dan musik** (`sfx_build`) | 50 efek suara dalam 13 paket, loop musik dalam 6 genre, langkah kaki sesuai material lantai, mixer; semuanya dibuat RGblox dan diupload sebagai satu file | 17 aturan, nilai A–F: kekerasan suara, clipping, sambungan loop, awal yang telat, ekor terpotong, jumlah suara, batas import |
| **Kode** (`verify_static`, `verify_playtest`) | Luau bertipe ketat, format, lint, cek tipe, unit test, playtest berskenario | StyLua, selene, luau-lsp, dan Lune |
| **Sinkronisasi Studio** (`studio_*`, `snapshot_*`) | Kirim ke Studio, tarik suntingan Studio, snapshot dan pemulihan | Kode persetujuan rencana, deteksi konflik, cek baca-ulang |

<details>
<summary><b>Detail fitur lengkap</b></summary>

### 1. Sinkronisasi Studio deterministik dan undo
- **Dry run secara default:** `studio_diff` dan `studio_push` menghitung `plan_hash` deterministik sebelum mengubah apa pun di Studio.
- **Bolak-balik yang aman:** penanda kepemilikan (`RGbloxManaged`), snapshot otomatis sebelum push (`snapshot_create` / `snapshot_restore`), deteksi konflik suntingan di Studio, dan penarikan aman (`studio_pull`).

### 2. Verifikasi headless dan playtest
- **Tangga `verify_static`:** validasi skema, StyLua, selene, `luau-lsp` (dengan `globalTypes.d.luau` Roblox yang di-pin dan `sourcemap_generate` tanpa Rojo), serta unit test Lune.
- **`verify_playtest`:** menjalankan skenario playtest JSON terhadap Studio sungguhan atau tiruan.

### 3. Engine pemodelan 3D (`model_build`)
- **21 jenis node parametrik:** `mesh` (`MeshPart` PBR dari `assets/meshes/manifest.json`, pivot dan kolisi dari manifest), `voxel` (grid warna berlapis yang digabung menjadi sedikit balok), `part`, `group`, `room` (plus `detailPass` pilaster dan cornice interior), `stairs`, `arch`, `stack`, `wheel`, `tube`, `wedge`, `pillar`, `tree`, `fence`, `light_fixture` (beam volumetrik), `catenary`, `boulder`, `dome`, `frame_trim`, `prop_cluster` (`CanCollide=false, CanQuery=false`), dan `hinge_door` (`HingeConstraint` Servo + `ProximityPrompt`).
- **8 kit genre dan 8 palet gaya:** `horror-corridor`, `anime-shrine`, `fps-cover-kit`, `cozy-island-cabin`, `runway-stage`, `obby-stage`, `stylized-weapon`, `vehicle-chassis`.
- **Permukaan, VFX, dan metadata streaming:** PBR `SurfaceAppearance`, `Decal`, `Texture`, `ParticleEmitter`, `Fire`, `SpawnLocation`, dan `ModelStreamingMode: "Atomic"` otomatis (Model 12–120 part).
- **Rakitan weld dan model prosedural:** `assembly: "welded"` me-weld semua part ke satu root sehingga properti bergerak sebagai satu kesatuan; `format: "procedural"` menulis `ProceduralModel` yang atributnya mengganti warna, membuang detail, dan mengubah ukuran di Studio.
- **14 aturan QA spasial:** mendeteksi part lepas di rakitan weld, part kecil yang memberi bayangan, z-fighting, part melayang, kesalahan skala R15, kelebihan lampu bayangan (> 6), kelebihan Neon (> 20), kolisi dekoratif mubazir, dan model tanpa streaming `Atomic`. Aturan tampilan menandai model yang valid tetapi hambar: satu pita kecerahan, satu material, atau sebagian besar abu-abu bawaan. Node mesh menambah 8 aturan (mesh tak dikenal, QA file, anggaran segitiga, kerapatan texel, map hilang, id upload usang, grid kit, kolisi dekoratif), dan hasilnya dinilai A–F; satu peringatan berarti B ([ADR-039](docs/adr/ADR-039-look-qa-previews-and-art-director.md)).
- **Preview offline** (`mode: "preview"`): satu PNG model dari empat sudut (tiga perempat depan, tiga perempat belakang, depan, atas), digambar tanpa Studio supaya kamu, atau agen `model-critic`, bisa menilai tampilannya sebelum push. Ini perkiraan, jadi tampilan di Studio tetap perlu dicek.
- **Aset mesh PBR (`mode: "meshes"`, ADR-035):** `treasure-chest` dengan tutup berengsel, `dungeon-kit` 7 bagian di grid 4 stud dengan satu trim sheet dan ruang demo 31 bagian, serta `wolf` yang dipahat dalam dua bagian, ditulis sebagai OBJ + GLB dengan map warna, normal OpenGL, roughness, dan metalness 2048 px, anggaran dan kerapatan texel dicek (semua nilai A). Kamu yang meng-upload, `record` id-nya, lalu builder Luau `--!strict` membuatnya dengan `AssetService:CreateMeshPartAsync`. Skill `mesh-pipeline` menjalankan skrip Blender headless bawaan pada file `.glb`/`.fbx`/`.obj` milikmu (pembersihan, decimate, stud dan pivot, atlas, bake PBR, ekspor GLB), lalu server menilai hasilnya dengan cara yang sama.

### 4. World building, terrain, dan pencahayaan (`world_build`)
- **10 bioma:** `tropical-island`, `cyber-city-hub`, `japanese-sanctuary`, `haunted-manor-grounds`, `tactical-arena`, `fashion-plaza`, `desert-canyon`, `snowy-peaks`, `volcanic-crater`, `enchanted-forest`.
- **11 suasana pencahayaan dan `Clouds`** (masing-masing mengatur `LightingStyle`, `PrioritizeLightingQuality`, dan `Workspace.GlobalWind`; `Technology` yang sudah deprecated tidak pernah ditulis): `golden-hour`, `cyberpunk-night`, `stylized-day`, `horror-fog`, `cozy-dusk`, `arctic-crisp`, `volcanic-ember`, `glam-pastel`, ditambah `lookdev-stage`, `cinematic-day`, dan `moody-night` untuk menampilkan aset, sebagai tree `LightingRig` Rojo maupun skrip `luauApplier` `--!strict`.
- **Generator `Workspace.Terrain`:** Luau `--!strict` yang menulis voxel halus 4 stud dengan `WriteVoxels` per potongan, material dan warna per bioma, air, dan hanya membersihkan kotaknya sendiri (tidak pernah seluruh map).
- **11 aturan World QA (0–100, nilai A–F):** bayangan lembut pada gaya pencahayaan yang mengabaikannya, upaya mengatur `Technology`, jarak pandang 10–30 detik ke landmark tinggi, ruang aman spawn (`spawn-clutter`), zona tidak tumpang tindih, keberadaan atmosfer, anggaran lampu bayangan, mode streaming, dan tiap zona lolos QA model beserta aturan tampilannya (`zone-model-qa`).

### 5. Engine UI native ala ForgeGUI (`gui_build`)
- **10 tema dasar:** `glam`, `cozy`, `simulator`, `scifi`, `fantasy`, `cyberpunk`, `minimal-dark`, `minimal-light`, `military`, `cartoon`, masing-masing dengan warna, gaya, dan font sendiri. Tidak ada yang memakai aksen indigo atau ungu sebagai bawaan.
- **10 gaya dan 12 palet:** `flat`, `glossy`, `bevel`, `neon`, `sticker`, `chunky` (outline tebal, bayangan keras, shading dua tone), `soft`, `tactical`, `pixel`, dan `ornate`, dengan bayangan dari `UIShadow`. Pakai `palette` kurasi, atau `palette_from` berisi satu sampai tiga warna game Anda sendiri: warna aksen dipakai persis, sisanya dibuat di OKLCH dengan kontras teks yang tetap terbaca. Susun sebagai `{ base, style, palette atau palette_from, tokens }`. Sudut yang bersarang selalu lebih kecil dari induknya.
- **17 screen kit dan 19 komponen:** `hud`, `shop`, `inventory`, `settings`, `dialog`, `quest-log`, `leaderboard`, `daily-reward`, `gacha-summon`, `battle-pass`, `combat-hud`, `character-loadout`, `main-menu`, `pause`, `results`, `codes`, `rebirth`. Judul memakai font display tema dan teks isi font body-nya; bar mengambil warna isi dari warna tema (`variant`).
- **Sentuhan produksi:** kilau opsional, 9-slice `SliceCenter`/`SliceScale`, `UIScale` / `UIAspectRatioConstraint` / `UITextSizeConstraint` responsif, controller `--!strict` `TweenService` + Esc/gamepad, dan **21 aturan QA WCAG dan multi-viewport** (A–F). Emoji dan simbol piktografik di teks atau nama GUI dihitung error, dan `gui_build` menolak menulisnya. Empat aturan menangkap ciri UI hasil generator: teks pengisi (lorem ipsum, "Item 1"), lebih dari tiga font, sudut dalam yang sebulat induknya, dan tombol berisi simbol ketikan alih-alih ikon.
- **246 ikon orisinal** (56 sistem, 190 konten; atlas berisi 64 ikon inti kecuali Anda menyebut yang lain) di grid 24 unit: node ikon, serta ikon di tombol, pil mata uang, bar, toast, dan slot item. Ikon digambar native dari Frame tanpa upload, atau diambil dari satu atlas ikon (`mode: "icons"`: PNG, SVG, dan manifest; dengan finish `pack`: outline navy tebal, bevel faceted hangat, sheen dan kilau, dari script icon pack milik owner) yang di-upload ke Roblox sekali saja. Tombol tutup dan tambah memakai ikon sungguhan, bukan huruf "X" dan "+".
- **Pipeline seluruh antarmuka** (skill `game-ui-pipeline`, ADR-020): untuk sistem HUD dan menu yang lengkap, sering dari gambar referensi. Spesifikasi gaya dan registri aset disimpan di proyek, rencana aset (ikon, panel, tekstur, dan suara offline gratis dari RGblox lebih dulu; generate berbayar hanya setelah Anda menyetujui biayanya), layar native, pemblokir di belakang setiap modal, pengecekan di ponsel, tablet, dan desktop, perbandingan screenshot dengan referensi, dan laporan yang menandai setiap item sebagai Generated, Imported, Implemented, Tested, atau Verified.
- **Dokumen desain** (`mode: "design"`, ADR-037): satu file JSON ala Figma per antarmuka (`rgblox-design/1`) berisi variabel bertingkat dengan mode, gaya teks dan efek, komponen dengan varian dan state, auto layout, constraint dan aksi prototipe. `gui_build` memvalidasinya, mengompilasinya dengan compiler, QA dan controller yang sama (16 aturan desain tambahan dalam nilai A–F yang sama), memeriksa satu node sekali jalan, dan menulis preview HTML offline (sebuah perkiraan). Satu pustaka awal dan tiga demo (HUD aksi, toko dan inventaris, menu utama dan pengaturan) ikut di skill; masing-masing berganti ke tema kedua hanya lewat mode. Runtime-nya (view, mode, state, aksi) diuji di tiruan engine Lune, belum di Studio.

### 6. Engine animasi karakter (`anim_build`)
- **38 klip prosedural R15/R6** dengan timing `smooth`, `snappy`, atau `weighty`: lokomosi (`idle`, `walk`, `run`, `jump`, `fall`, `land`, `climb`, `crouch`, `crouch-walk`, `strafe-left`, `strafe-right`, `walk-back`, `swim`, `sit`), gerakan (`roll`, `dash`), combat (`punch`, `combo-3`, `sword-slash`, `sword-sweep`, `slap`, `throw`, `grab`, `carry`, `block`, `hit-react`, `knockdown`, `kick`, `spin-attack`, `ground-slam`, `cast`, `death`), emote (`wave`, `cheer`, `dance`, `victory`), dan makhluk (`pet-hop`, `pet-float`); 9 paket (`locomotion`, `movement-plus`, `brawler`, `martial`, `sword-fighter`, `mage`, `steal-and-slap`, `emotes`, `pet`).
- **Klip keyframe kustom dan rig kustom** dengan marker gameplay (`Hit`, `TrailOn`, `Release`...), layer tubuh atas, mirror, dan intensitas.
- **AnimGraph** (state machine ala Anim Blueprint dengan blend space kecepatan, strafe terarah untuk kamera shift-lock, state jongkok, berenang, dan duduk, slot aksi, serta VFX dan suara dari marker) serta **IKRig** (foot planting, head look-at, hand reach di `IKControl`), keduanya runtime `--!strict` statis.
- **15 aturan Anim QA** (A–F): loop patah, root drift, batas sendi, pose melompat, antisipasi atau marker hit yang hilang, prioritas, klip yang nyaris tidak bergerak atau hanya menggerakkan satu anggota badan. Publikasi klip tetap langkah manual di Studio.

### 7. Engine VFX ala Niagara (`vfx_build`)
- **Sistem, bukan emitter tunggal:** partikel, beam, trail, dan shell dengan pengaturan spawn/shape/init/update/render, lampu, mesh yang berputar, timeline 11 event (`burst`, `tween`, `flash`, `shake`, `highlight`, `jitter`, `spin`...), dan skalabilitas low/medium/high.
- **87 preset**, diurutkan dari yang paling sulit dibuat manual (`master` sampai `basic`) (combat, efek status, sihir, sci-fi, lingkungan dengan hujan, salju, dan badai yang mengikuti angin, hadiah seperti loot beam dan kembang api, gerakan (`aether-dash`), aura power-up ala anime (`power-aura`: selubung api runcing, petir di badan, cincin di tanah) dan aura transformasi (`aether-transform`), pustaka 20 tebasan pedang (kinetik `razor-crescent` sampai `spiral-slash`, energi `multi-crescent` sampai `rift-slash`, elemen `flame-slash` sampai `cosmic-slash`), dan efek benturan anime (`cross-slash`, `ground-eruption`, `star-burst`, `blade-hit` di mata pedang), dan efek mesh (`swirl`, `lightning-tornado`, `crescent-wave`, `drill-thrust`, `lightning-dash`, `streak-slash`, `ground-vortex`, masing-masing dengan versi `ink`), efek besar (`ultimate-impact`, `sword-storm`, `meteor-strike`, `black-hole`, `earth-spikes`, `revive`), dan loop ambien kecil (`sparkle`, `dust-motes`, `ember-float`, `falling-leaves`, `bubbles`)) plus **17 varian mutation-aura** (`common`…`mythic`, `gold`, `diamond`, `rainbow`, `glitch`, `galaxy`, `sparkle`, `cloud`, `blaze`...). Ganti tema preset apa pun lewat `palette`, `scale`, dan `intensity`; gabungkan beberapa preset dalam satu folder.
- **Runtime `VfxPlayer`:** putar di part, attachment, model, atau posisi, ikuti target, beam ke target bergerak, tier kualitas, culling jarak, anggaran efek aktif, camera shake yang aksesibel, dan pembersihan otomatis.
- **`VfxPlayer.projectile`** menerbangkan fireball (atau efek loop apa pun) ke sebuah titik atau target yang bergerak, melengkung, lalu memutar efek tumbukan saat tiba.
- **Tekstur partikel buatan sendiri** (`mode: "textures"`): dua belas lembar (bintang, tetesan air, pecahan, daun, kepulan asap, api, duri api, busur petir, coretan tinta, bilah sabetan untuk beam...) digambar RGblox, masing-masing diupload sekali.
- **Pratinjau frame** (`mode: "preview"`): frame PNG dari efek apa pun, disimulasikan dari timeline-nya, dilihat dari belakang pemain, depan, samping, atau atas, supaya bisa dinilai dan direvisi sebelum masuk Studio. Ini perkiraan renderer Roblox; tampilannya tetap dipastikan di Play.
- **21 aturan VFX QA** (A–F): anggaran partikel, overdraw, attachment hilang, lampu berlebihan, emitter mati, efek sekali jalan yang tidak pernah selesai, tekstur placeholder. Juga goresan yang terjepit ke arah yang salah dan angin tanpa drag. Enam aturan tampilan menangkap efek yang terlihat seperti satu gumpalan datar: kurang dari tiga lapisan, semua di satu ketukan, partikel yang hilang tiba-tiba, partikel yang tidak pernah berubah, tanpa variasi, dan lapisan dengan kecerahan sama. Satu peringatan berarti B ([ADR-039](docs/adr/ADR-039-look-qa-previews-and-art-director.md)).

### 7b. Engine suara dan musik (`sfx_build`)
- **RGblox membuat suaranya sendiri:** synthesizer offline (osilator, noise, FM, senar petik, lonceng, filter) me-render 50 preset dalam 13 paket (UI, pickup, combat, sihir, sci-fi, gerakan, langkah kaki sesuai material lantai, ambience) dan resep Anda sendiri.
- **Loop musik dalam 6 genre** (`lofi`, `chiptune`, `upbeat`, `epic`, `ambient`, `spooky`), disusun dari teori musik dan seed: sesuai kunci nada, bar utuh, tanpa sambungan terdengar.
- **Sekali upload:** semua suara dan loop masuk ke satu sound atlas yang Anda upload sekali; RGblox tidak pernah mengupload. Sebelum itu, suara yang punya padanan suara bawaan client Roblox sudah berbunyi.
- **`SfxPlayer` di Audio API:** bus dan mixer volume, batas jumlah suara, cooldown, ducking, suara 3D di part, langkah kaki, suara tombol, event dari server ke client, crossfade musik; marker animasi dan timeline VFX juga bisa membunyikan suara.
- **17 aturan SFX QA** (A–F): kekerasan suara, clipping, sambungan loop, DC offset, variasi, anggaran suara, batas import Roblox.

### 8. Mode hemat token (`compact_prompt` dan `skill_load`)
- Skema tool MCP satu baris, `<rgblox_rules>` ringkas, dan `skill_load` sesuai kebutuhan (memuat dokumen skill dan referensi tanpa frontmatter).
- 13 compiler shorthand (`c:`, `3d:`, `ui:`, `w:`, `a:`, `fx:`, `sfx:`, dan lainnya) dan pemangkasan basa-basi di sekitar blok kode, dengan semua gerbang dry-run dan konfirmasi tetap berlaku.
- Diukur, bukan ditebak: `scripts/token-bench.mjs` menghitung konteks tetap dan tiga belas tugas terskrip lewat MCP sungguhan, dan `tests/token-budget.test.ts` gagal bila salah satunya melewati anggaran yang tercatat ([ADR-036](docs/adr/ADR-036-token-budget-and-lean-tool-list.md)). Daftar tool 6,4 % lebih kecil dari sebelumnya, dengan skema yang sama.
- Jalur cepat untuk build rutin ([ADR-038](docs/adr/ADR-038-token-saver-fast-lane.md)): bila permintaan `ui:`, `3d:`, `w:`, `a:` atau `fx:` cocok dengan salah satu resep skill, atau Anda meminta build rutin dengan cepat, panggilan build menjadi yang pertama, tanpa skill builder, rencana, atau dry run. File yang ditulis sama persis byte demi byte, setiap resep bernilai A (teruji) dan setiap gerbang tetap berlaku; secara offline 2 panggilan, bukan 4 atau 5. Plugin tidak bisa menurunkan effort sesi: itu tetap di tangan Anda (`/effort`).

</details>

## Status proyek

RGblox **0.9.0** adalah rilis terbarunya ([changelog](CHANGELOG.md)). Inilah yang sudah terbukti, dan bagaimana caranya:

| Status | Apa | Bukti |
| --- | --- | --- |
| **Dipakai di Roblox Studio sungguhan** | Pengembangan game milik owner dari Google Antigravity dan Claude Code Desktop, termasuk builder GUI, 3D, animasi, dan VFX yang terlihat di atas | Laporan owner R1–R4 di [`docs/VERIFY-ON-DESKTOP.md`](docs/VERIFY-ON-DESKTOP.md), screenshot di [`docs/evidence/`](docs/evidence/) |
| **Terverifikasi otomatis (headless)** | Rencana diff dan push, payload MockStudio/Lune, tangga cek Luau, keenam builder, runtime Luau, dan kontrak plugin | **632 test otomatis**, dijalankan di CI pada setiap pull request |
| **Diukur dengan model** | Apakah Claude memuat skill yang tepat dan mengikutinya, pada game fixture kecil dengan tool tiruan (mock) | **258 trigger + 24 outcome eval**, dijalankan dengan `claude plugin eval` (tidak di CI; hasil di [`evals/README.md`](evals/README.md)) |
| **Belum terverifikasi** | Detail transport push, Undo bawaan Studio untuk sebuah push, konflik, prompt guard dan handoff, beberapa Studio sekaligus, serta ikon, gaya, dan layar GUI terbaru | Tetap `unverified` sampai daftar cek di [`docs/VERIFY-ON-DESKTOP.md`](docs/VERIFY-ON-DESKTOP.md) mencakupnya |

<details>
<summary><b>Laporan lapangan owner</b></summary>

- **R1 (2026-12-03):** owner memakai `gui_build` dan `model_build` dari **Google Antigravity** (Gemini 4 Neon, effort Xhigh) pada game yang sedang dikembangkan, dan HUD serta model voxel hasilnya tampil di Roblox. Laporan ini membuktikan tampilan yang terlihat, bukan seluruh daftar cek.
- **R2 (2026-12-04):** owner memakai RGblox dari **Claude Code Desktop** dengan **Claude Opus 5.5** (effort max) langsung di project game-nya: gelombang tebasan pedang dan animasi tebasan yang dibuat dengan RGblox sudah menjadi bagian dari game. Sesi itu juga menemukan Beam lengkung RGblox tampil sebagai pita vertikal, bukan bulan sabit (sudah diperbaiki: `slash-arc` kini menghadap kamera; cek ulang di Studio ada di langkah VERIFY 14.4). Laporan ini membuktikan pemakaian yang terlihat, bukan seluruh daftar cek.
- **R3 (2026-12-04):** owner menegaskan bahwa RGblox sudah dipakai untuk pengembangan di Roblox Studio.

Tabel kapabilitas lengkap berbasis bukti ada di [`docs/CAPABILITIES.md`](docs/CAPABILITIES.md).

</details>

## Tanya jawab

<details>
<summary><b>Apakah saya harus bisa coding?</b></summary>

Tidak, Anda bisa meminta dengan bahasa biasa. Akan membantu jika Anda mengenal panel Explorer di Roblox Studio, karena rencana yang ditunjukkan RGblox mendaftar objek yang akan dibuat, diubah, atau dihapus. Baca daftar itu sebelum menyetujui.
</details>

<details>
<summary><b>Apakah gratis?</b></summary>

RGblox sendiri gratis dan open source dengan lisensi MIT. Asisten AI yang Anda pakai bersamanya (Claude Code atau Google Antigravity) punya paket dan ketentuannya sendiri.
</details>

<details>
<summary><b>Apakah saya butuh Rojo?</b></summary>

Tidak. Tanpa Rojo, RGblox membuat skrip builder Luau `--!strict` (`format: "auto"`) dan menyinkronkan lewat MCP server bawaan Studio. Proyek Rojo yang sudah ada tetap memakai file `.model.json` dan `rojo_build`.
</details>

<details>
<summary><b>Bisakah RGblox merusak atau mem-publish game saya?</b></summary>

RGblox tidak pernah menyimpan atau mem-publish place Anda dan tidak pernah meng-upload aset. Setiap perubahan adalah rencana yang harus disetujui, RGblox hanya menghapus objek buatannya sendiri kecuali Anda (atau Claude, di mode bypass) memutuskan lain, dan RGblox mengambil snapshot sebelum setiap push agar bisa dipulihkan. Di mode bypass permissions Claude menyetujui rencana sendiri, jadi pakai mode itu di place yang bisa Anda pulihkan.
</details>

<details>
<summary><b>Ada yang tidak jalan. Apa yang harus saya lakukan?</b></summary>

Ketik **"check my RGblox setup"**: RGblox melaporkan apa yang sudah terhubung dan apa yang kurang. Jika Studio tidak ditemukan, pastikan **Enable Studio as MCP server** menyala (langkah 2). Jika RGblox masih bertanya di mode bypass permissions, atau perbaikan yang Anda baca belum ada, update RGblox (lihat "Memasang RGblox sebelum 7 Desember 2026?" di atas). Jika masih belum beres, [buka issue](https://github.com/RidTheWann/RGblox/issues) berisi hasil cek tersebut.
</details>

## Untuk developer

<details>
<summary><b>Arsitektur</b></summary>

Folder proyek Anda (di Git) adalah sumber kebenaran utama; Roblox Studio adalah target live yang disinkronkan lewat MCP server bawaan Studio. Adapter Rojo hanya aktif di proyek Rojo.

```mermaid
flowchart LR
    AI["Claude Code / Google Antigravity<br/>25 skill · 12 agen · hook guard"] <--> MCP["MCP server RGblox (21 tool)<br/>diff/push · verify · 3D · world · GUI<br/>animasi · VFX · suara · runtime Luau"]
    MCP <--> Studio["MCP Roblox Studio<br/>place live"]
    Git[("Folder proyek Git<br/>sumber kebenaran")] <--> MCP
```

</details>

<details>
<summary><b>Tool MCP (20)</b></summary>

| Kategori | Tool |
| --- | --- |
| **Proyek dan status** | `project_inspect`, `project_validate`, `sourcemap_generate`, `rgblox_status`, `rojo_build` *(khusus proyek Rojo)* |
| **Sinkronisasi dan pemulihan Studio** | `studio_diff`, `studio_push`, `studio_pull`, `snapshot_create`, `snapshot_restore`, `studio_selftest` |
| **Verifikasi** | `verify_static`, `verify_playtest` |
| **Builder (`.model.json` / Luau `--!strict`)** | `model_build`, `gui_build`, `world_build`, `anim_build`, `vfx_build`, `sfx_build` |
| **Optimasi token** | `skill_load`, `compact_prompt` |

</details>

<details>
<summary><b>Skill (25) dan agen (5)</b></summary>

- **P0 inti:** `init`, `doctor`, `push`, `verify`, `luau-core`, `studio-safety`
- **P1 alur kerja:** `pull`, `architecture`, `playtest-qa`, `open-cloud`, `rojo-adapter` *(opsional)*, `modeling-3d`, `mesh-pipeline`, `world-lighting`, `game-ui-pipeline`
- **P2 polesan dan pertumbuhan:** `ui`, `animation`, `vfx`, `sfx`, `assets`, `perf`, `monetization`, `release`, `selftest`, `token-saver`
- **Subagen khusus:** `rgblox:reviewer` (review Luau dan keamanan, read-only), `rgblox:playtester`, `rgblox:builder-3d` (artis `model_build` + `world_build`), `rgblox:ui-designer` (arsitek UX `gui_build`), `rgblox:animator` (animator dan artis VFX `anim_build` + `vfx_build`), kritikus read-only untuk tiap builder (`rgblox:model-critic`, `world-critic`, `ui-critic`, `anim-critic`, `vfx-critic`, `sound-critic`: masing-masing menjalankan ulang QA-nya, melihat preview offline atau hasil ukur, lalu memberi PASS, REVISE atau REJECT), dan `rgblox:qa-judge`, yang menjalankan ulang semua QA dan hanya meloloskan hasil grade A yang kritikusnya memberi PASS
- **Perintah:** `/rgblox:init`, `/rgblox:push`, `/rgblox:pull`, `/rgblox:selftest` di Claude Code; `/init`, `/push`, `/pull`, `/selftest` di Antigravity.

</details>

<details>
<summary><b>Shorthand hemat token</b></summary>

| Awalan / perintah | Fungsi | Kontrak output |
| --- | --- | --- |
| `c:` / `/code` | Tulis kode | Satu blok kode lengkap (`--!strict` Luau secara default) |
| `e:` / `/explain` | Penjelasan singkat | Jawaban langsung, maksimal 3 baris |
| `f:` / `/fix` | Perbaikan bug | Hanya diff minimal atau blok kode perbaikan |
| `r:` / `/review` | Review kode | Poin saja: `file:baris tingkat - masalah -> solusi` |
| `v:` / `/verify` | Cek statis | Menjalankan `verify_static`, 1 baris per tahap |
| `p:` / `/push` | Sinkronisasi Studio | Dry-run `studio_push`, tampilkan `plan_hash` dan daftar hapus, tunggu persetujuan (handoff: langsung diterapkan) |
| `d:` / `/doctor` | Diagnostik | Tabel ringkas lewat `rgblox_status` |
| `3d:` / `/model` | Aset 3D | Siluet R15 -> `model_build` (21 jenis) -> bereskan QA sampai nilai A -> output |
| `ui:` / `/ui` | GUI game | Tema + gaya + palet -> `gui_build` (ikon, tanpa emoji) -> QA nilai A -> output + controller |
| `w:` / `/world` | World dan pencahayaan | Bioma + jarak pandang 10–30 detik + gaya pencahayaan dan angin + Terrain -> `world_build` -> QA nilai A |
| `a:` / `/anim` | Animasi karakter | Generator/paket + gaya -> `anim_build` -> Anim QA nilai A -> klip + AnimGraph |
| `fx:` / `/vfx` | VFX | Preset/varian + palet -> `vfx_build` -> VFX QA nilai A -> template + `VfxPlayer` |
| `sfx:` / `/sfx` | Suara | Paket/cue/musik -> `sfx_build` -> SFX QA nilai A -> atlas (sekali upload) + `SfxPlayer` |

Bila permintaan `3d:`, `ui:`, `w:`, `a:` atau `fx:` cocok dengan sebuah resep, ia mengambil jalur cepat: panggilan build lebih dulu, dengan file, nilai A dan gerbang yang sama ([ADR-038](docs/adr/ADR-038-token-saver-fast-lane.md)). Selain itu, `sfx:` dan setiap penulisan ke Studio mengikuti tabel.

</details>

<details>
<summary><b>Jaminan keamanan secara rinci</b></summary>

- **Dry run dan token persetujuan:** `studio_push`, `studio_pull`, `snapshot_restore`, dan `studio_selftest` selalu menampilkan pratinjau dan meminta nilai konfirmasi yang persis (`plan_hash`, `pull_hash` atau `restore_hash` yang dihitung ulang; `"run-selftest"` untuk selftest). Tool builder (`model_build`, `gui_build`, `world_build`, `anim_build`, `vfx_build`) default `write: false`, menjaga path tulis tetap di dalam root proyek, dan tidak menimpa skrip atau runtime yang bukan buatannya.
- **Tidak ada publish atau save tak sengaja:** RGblox tidak pernah memanggil `save_place` atau endpoint publish dan tidak pernah meng-upload animasi atau aset; hook guard PreToolUse menolak POST publish/version Open Cloud dan, pada mode default-nya, bertanya sebelum `execute_luau` yang destruktif, upload permanen, atau penulisan Studio (`onFailure: "block"`).
- **Handoff hanya saat bypass permissions:** di mode Manual, Accept edits, Plan, dan Auto, guard bertanya sebelum penulisan Studio yang dikonfirmasi, Luau berisiko, save, upload, dan penulisan Open Cloud (di `dontAsk` pertanyaan itu menjadi penolakan), dan Claude menunggu "ya" dari Anda sebelum menerapkan rencana. Di bypass permissions RGblox menyerahkan kendali sepenuhnya: tanpa prompt RGblox dan tanpa pertanyaan dari Claude, yang menerapkan rencana, menyelesaikan konflik, menghapus instance yang tidak dikelola, dan melakukan penulisan permanen (upload, generation, Open Cloud) sendiri lalu melaporkannya beserta id snapshot untuk undo. Hanya publish yang tetap diblokir, dan payload RGblox palsu ditolak.
- **Tanpa hapus tak terkelola dan tanpa telemetri:** penghapusan hanya menyasar instance `RGbloxManaged`; isi Studio dan output tool diperlakukan sebagai data tak tepercaya; satu-satunya unduhan adalah `globalTypes.d.luau` yang opt-in dan dicek checksum-nya. Lihat [`docs/threat-model.md`](docs/threat-model.md).

</details>

<details>
<summary><b>Struktur repositori dan dokumentasi</b></summary>

| Path | Fungsi |
| --- | --- |
| [`.claude-plugin/marketplace.json`](.claude-plugin/marketplace.json) | Manifest marketplace Claude Code (`rgblox`) |
| [`plugins/rgblox/`](plugins/rgblox/README.md) | Plugin untuk Claude Code dan Antigravity: skill, agen, rules, hook, konfigurasi, `dist/` yang dibundel, eval |
| [`packages/mcp-server/`](packages/mcp-server/) | Source MCP server TypeScript, hook, MockStudio, test |
| [`docs/CAPABILITIES.md`](docs/CAPABILITIES.md) | Tabel status berbasis bukti (`verified-headless`, `verified-in-studio`, `unverified`) |
| [`docs/PROGRESS.md`](docs/PROGRESS.md) | Daftar cek fase (fase 0–14) dan gerbang kesiapan |
| [`docs/VERIFY-ON-DESKTOP.md`](docs/VERIFY-ON-DESKTOP.md) | Panduan langkah demi langkah verifikasi di Studio dan laporan owner |
| [`docs/evidence/`](docs/evidence/) | Screenshot di balik laporan owner, dan bukti headless yang bisa dijalankan ulang di [`headless/`](docs/evidence/headless/) |
| [`docs/threat-model.md`](docs/threat-model.md) | Threat model STRIDE dan kontrol keamanan (T1–T22) |
| [`docs/adr/`](docs/adr/) | Architecture Decision Records (ADR-001 sampai ADR-039) |
| [`evals/README.md`](evals/README.md) | Harness eval, korpus 282 kasus (258 trigger + 24 outcome) dan hasilnya |
| [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) | Daftar dependensi terbundel (hanya lisensi permisif) dan atribusi prior art |
| [`CONTRIBUTING.md`](CONTRIBUTING.md), [`SECURITY.md`](SECURITY.md), [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) | Cara berkontribusi, cara melaporkan celah keamanan, dan aturan komunitas |

**Architecture Decision Records:**
[001 Bahasa dan packaging](docs/adr/ADR-001-language-and-packaging.md) ·
[002 Tool MCP dan transport](docs/adr/ADR-002-mcp-tools-and-transport.md) ·
[003 Struktur folder proyek](docs/adr/ADR-003-project-folder-layout.md) ·
[004 Permukaan plugin dan keamanan](docs/adr/ADR-004-plugin-surface-and-safety.md) ·
[005 Dukungan Antigravity](docs/adr/ADR-005-antigravity-support.md) ·
[006 Mode hemat token](docs/adr/ADR-006-token-saver-mode.md) ·
[007 Engine pemodelan 3D](docs/adr/ADR-007-3d-modeling-engine.md) ·
[008 Engine GUI ala ForgeGUI](docs/adr/ADR-008-forgegui-inspired-gui-engine.md) ·
[009 Rojo opsional dan kit 3D/GUI trending](docs/adr/ADR-009-rojo-optional-and-trending-3d-gui-kits.md) ·
[010 World building dan 3D detail mikro](docs/adr/ADR-010-world-building-and-micro-detail-3d.md) ·
[011 Animasi karakter dan VFX ala Niagara](docs/adr/ADR-011-character-animation-and-vfx-engine.md) ·
[012 Handoff guard mengikuti bypass permissions](docs/adr/ADR-012-guard-handoff-mode.md) ·
[013 Sistem desain GUI, ikon orisinal, dan aturan tanpa emoji](docs/adr/ADR-013-gui-design-system-icons-no-emoji.md) ·
[014 Engine efek suara](docs/adr/ADR-014-sound-effects-engine.md) ·
[015 Peningkatan builder dan pipeline](docs/adr/ADR-015-builder-and-pipeline-upgrades.md) ·
[016 Pembuatan aset prosedural](docs/adr/ADR-016-procedural-asset-generation.md) ·
[017 Versi plugin mengikuti isinya](docs/adr/ADR-017-plugin-version-follows-content.md) ·
[018 Rilis pertama dan direktori plugin Claude](docs/adr/ADR-018-release-and-plugin-directory.md) ·
[019 Renderer ikon 3D offline](docs/adr/ADR-019-offline-3d-icon-renderer.md) ·
[020 Skill alur kerja seluruh antarmuka](docs/adr/ADR-020-game-interface-pipeline-skill.md) ·
[021 Isolasi input modal](docs/adr/ADR-021-modal-input-isolation.md) ·
[022 Palet ikon](docs/adr/ADR-022-icon-palette.md) ·
[023 Perencanaan atlas ikon dan cache sel](docs/adr/ADR-023-icon-render-planning-and-cell-cache.md) ·
[024 Model potion dan pedang, sel ikon golden](docs/adr/ADR-024-potion-sword-models-and-golden-icon-cells.md) ·
[025 Workspace eval dan deskripsi yang mendahulukan pemicu](docs/adr/ADR-025-eval-workspace-and-trigger-first-descriptions.md) ·
[026 Timing impact VFX dan puncak partikel yang mengikuti timeline](docs/adr/ADR-026-vfx-impact-timing-and-timeline-aware-peak.md) ·
[027 AGENTS.md dan perubahan terkecil yang benar](docs/adr/ADR-027-agents-md-and-smallest-correct-change.md) ·
[028 Mutation aura sebagai selubung api power-up](docs/adr/ADR-028-mutation-aura-power-up-sheath.md) ·
[029 Pratinjau frame VFX sebelum Studio](docs/adr/ADR-029-vfx-preview-frames.md) ·
[030 Aura power-up dengan lembar spike dan bolt](docs/adr/ADR-030-power-aura-spike-and-bolt-sheets.md) ·
[031 Slash pack: tekstur ribbon dan efek benturan anime](docs/adr/ADR-031-slash-pack-ribbon-textures.md) ·
[032 VFX mesh: mesh buatan sendiri dan putaran](docs/adr/ADR-032-mesh-vfx-generated-meshes.md) ·
[033 Pustaka preset dari tingkat master sampai basic](docs/adr/ADR-033-preset-library-craft-ladder.md) ·
[034 Set ikon tambahan](docs/adr/ADR-034-extended-icon-set.md) ·
[035 Aset mesh fidelitas tinggi](docs/adr/ADR-035-high-fidelity-mesh-assets.md) ·
[036 Anggaran token dan daftar tool ramping](docs/adr/ADR-036-token-budget-and-lean-tool-list.md) ·
[037 Dokumen desain](docs/adr/ADR-037-design-documents.md) ·
[038 Jalur cepat token-saver](docs/adr/ADR-038-token-saver-fast-lane.md) ·
[039 QA tampilan, preview, dan art director](docs/adr/ADR-039-look-qa-previews-and-art-director.md)

</details>

<details>
<summary><b>Build, test, dan membuat ulang gambar bukti</b></summary>

```bash
cd packages/mcp-server
npm ci --ignore-scripts
npm run typecheck
npm run build                         # Membuat ulang plugins/rgblox/dist dan men-stamp versi plugin (jalankan terakhir setelah mengubah apa pun di plugins/rgblox; CI mengecek drift)
npm run check-bundle
node scripts/gen-runtime.mjs --check  # Runtime Luau tertanam sama dengan src/luau/runtime/*.luau
npm test                              # Taruh Lune/StyLua/selene/luau-lsp/Rojo di PATH agar ke-632 test jalan

cd ../..
node packages/mcp-server/scripts/dump-tools.mjs
node scripts/gen-evals.mjs --check
node scripts/check-plugin.mjs
agy plugin validate --json plugins/rgblox
node scripts/readme-evidence.mjs      # Merekam ulang docs/evidence/headless (butuh Lune; Playwright untuk merender ulang PNG)
```

`node packages/mcp-server/scripts/install-tools.mjs <dir>` memasang toolchain yang di-pin (dicek sha256) di Linux x86_64. Aturan kontribusi ada di [`AGENTS.md`](AGENTS.md) (Claude Code membacanya lewat `CLAUDE.md`) dan [`CONTRIBUTING.md`](CONTRIBUTING.md).

</details>

## Kontribusi

Kontribusi sangat dipersilakan: laporan bug, hasil uji di Roblox Studio, perbaikan dokumentasi dan terjemahan, preset
baru, maupun kode. Mulai dari **[CONTRIBUTING.md](CONTRIBUTING.md)** (dalam bahasa Inggris), yang menjelaskan setup,
pengecekan yang perlu dijalankan, dan aturan untuk setiap perubahan. Issue dan pull request boleh ditulis dalam bahasa
Indonesia. Semua yang ikut serta mengikuti [Code of Conduct](CODE_OF_CONDUCT.md).

<p align="center">
  <a href="https://github.com/RidTheWann/RGblox/issues/new?template=bug_report.yml"><b>Laporkan bug</b></a> ·
  <a href="https://github.com/RidTheWann/RGblox/issues/new?template=feature_request.yml"><b>Usulkan fitur</b></a> ·
  <a href="https://github.com/RidTheWann/RGblox/issues?q=is%3Aissue%20is%3Aopen%20label%3A%22good%20first%20issue%22"><b>Issue untuk pemula</b></a>
</p>

<p align="center">
  <a href="https://github.com/RidTheWann/RGblox/graphs/contributors"><img src="https://contrib.rocks/image?repo=RidTheWann/RGblox" alt="Kontributor RGblox"></a>
</p>

## Keamanan

Menemukan celah keamanan? **Jangan buka issue publik.** Laporkan secara privat lewat
**[private vulnerability reporting](https://github.com/RidTheWann/RGblox/security/advisories/new)** di GitHub. Cakupan,
versi yang mendapat perbaikan, dan apa saja yang perlu dicantumkan ada di **[SECURITY.md](SECURITY.md)**. Cara RGblox
melindungi place Anda dijelaskan di [Place Anda tetap aman](#place-anda-tetap-aman) dan di
[threat model](docs/threat-model.md).

## Sponsor

RGblox dibuat dan dikelola oleh **Ridwan Gatro** ([@RidTheWann](https://github.com/RidTheWann)). RGblox gratis dan
open source. Jika RGblox menghemat waktu Anda dalam membuat game, Anda bisa mendukung pengembangannya lewat GitHub
Sponsors.

<p align="center">
  <a href="https://github.com/sponsors/RidTheWann"><img src="https://img.shields.io/badge/Sponsor%20Ridwan%20Gatro-GitHub%20Sponsors-ea4aaa?style=for-the-badge&logo=githubsponsors&logoColor=white" alt="Sponsori Ridwan Gatro di GitHub Sponsors"></a>
</p>

## Riwayat star

Jika RGblox membantu Anda, beri star agar kreator Roblox lain ikut menemukannya.

<p align="center">
  <a href="https://www.star-history.com/#RidTheWann/RGblox&Date">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=RidTheWann/RGblox&type=Date&theme=dark">
      <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=RidTheWann/RGblox&type=Date">
      <img alt="Grafik riwayat star RGblox" src="https://api.star-history.com/svg?repos=RidTheWann/RGblox&type=Date" width="80%">
    </picture>
  </a>
</p>

---

<p align="center">
  <b>Lisensi MIT</b> ·
  <a href="CONTRIBUTING.md">Kontribusi</a> ·
  <a href="CODE_OF_CONDUCT.md">Code of Conduct</a> ·
  <a href="SECURITY.md">Keamanan</a> ·
  <a href="https://github.com/sponsors/RidTheWann">Sponsor</a> ·
  <a href="THIRD_PARTY_NOTICES.md">Third-party notices</a><br>
  Dibuat dan dikelola oleh <a href="https://github.com/RidTheWann">Ridwan Gatro</a><br>
  <sub>RGblox adalah proyek independen dan tidak berafiliasi dengan atau didukung oleh Roblox Corporation, Anthropic, maupun Google. Roblox dan Roblox Studio adalah merek dagang Roblox Corporation.</sub>
</p>
