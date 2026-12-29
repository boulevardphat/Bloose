# Bloose — Đặc tả kỹ thuật toàn diện (Web & Backend -> Android Native)

> Tài liệu này đặc tả toàn bộ kiến trúc, thuật toán DSP, backend API, dữ liệu preset, giao diện người dùng và ánh xạ triển khai native để xây dựng ứng dụng **Bloose** độc lập trên Android (khuyến nghị: **Kotlin + Jetpack Compose + Material 3 tuỳ biến + Media3 / Oboe C++**).

---

## 1. Tổng quan sản phẩm & phạm vi

- **Tên ứng dụng:** Bloose
- **Mô tả:** Trình mô phỏng cảm giác cắm lỏng jack tai nghe 3.5 mm (TRS / TRRS, chuẩn CTIA / OMTP) theo thời gian thực.
- **Triết lý UI/UX:** Sạch, sáng (chỉ Light Mode), thoáng, trực quan cho người dùng phổ thông; không hiển thị biểu đồ sóng âm, sơ đồ mạch điện, bảng so sánh kỹ thuật hay bảng tinh chỉnh ma trận chuyên sâu.
- **Các nguồn âm thanh được hỗ trợ (3 nguồn):**
  1. **Tệp nhạc nội bộ** (`WAV`, `MP3`, `FLAC`, `M4A`, `OGG`, `WebM`).
  2. **YouTube** (dán URL/ID -> trích xuất luồng audio qua backend/native -> fallback trình phát nhúng `youtube-nocookie.com` nếu bị chặn hoặc quá giới hạn dung lượng).
  3. **Live Audio** (trên Web là thu âm thanh Tab trình duyệt qua `getDisplayMedia` có khử vang; trên Android tương ứng là `AudioPlaybackCaptureConfiguration` qua `MediaProjection`).
- **Tính năng đã loại bỏ (KHÔNG đưa vào app Android):**
  - Không có đăng nhập/tích hợp Spotify OAuth.
  - Không có nhạc mẫu dựng sẵn (demo tracks).
  - Không có Dark Mode.
  - Không có oscilloscope, circuit diagram, reference tables, custom DSP matrix editor.
- **Xuất file:** Xuất toàn bộ độ dài tệp nguồn (không cắt 30s) sang định dạng **WAV PCM 16-bit Stereo**, kèm tên file `bloose-<slug>-<presetId>.wav`. Chỉ kích hoạt khi có buffer âm thanh (`file` hoặc `youtube-stream`).

---

## 2. Cấu trúc codebase tham chiếu (Web)

```text
/
├── index.html                  # Tiêu đề Bloose, Google Fonts
├── metadata.json               # Tên & mô tả ứng dụng
├── package.json                # Scripts dev/build/start/lint
├── vercel.json                 # Rewrite SPA (trừ /api/*)
├── server.ts                   # Backend Express (dev + prod Node, giới hạn audio 25 MB)
├── api/
│   ├── tsconfig.json           # Cấu hình TS riêng cho Vercel (types: ["node"])
│   ├── youtube-info.ts         # Vercel Serverless: metadata + kiểm tra luồng audio (giới hạn 4 MB)
│   └── youtube-audio.ts        # Vercel Serverless: proxy/tải luồng audio (giới hạn 4 MB)
└── src/
    ├── index.css               # Theme Tailwind v4, Light Mode tokens, slider, animations
    ├── main.tsx                # Điểm khởi chạy React
    ├── App.tsx                 # State toàn cục, điều phối nguồn âm, phím tắt, xuất WAV
    ├── types/audio.ts          # Kiểu dữ liệu & unions
    ├── components/
    │   ├── JackStage.tsx       # Sân khấu jack 3.5 mm tương tác kéo thả + 7 preset
    │   └── SourceDock.tsx      # 3 tab nguồn + thanh phát + thanh volume không bao giờ khuất
    └── lib/
        ├── presets.ts          # 7 FAULT_PRESETS, JACK_DETENTS, deriveSimulationFromDepth
        ├── jackAudioEngine.ts  # DSP thời gian thực (Web Audio API)
        ├── wavExport.ts        # Render offline & đóng gói WAV 16-bit stereo
        └── youtube.ts          # Kiểm tra & tách videoId, tạo URL embed
```

---

## 3. Hệ thống thiết kế (Design System — Light Mode)

### 3.1. Bảng màu (Hex)

| Token | Hex | Vai trò |
|---|---|---|
| `canvas` | `#F5F6F8` | Nền toàn ứng dụng & header |
| `surface` | `#FFFFFF` | Thẻ nội dung chính (`JackStage`, `SourceDock`) |
| `surfaceMuted` | `#FBFCFD` | Thanh phát (Transport bar) ở đáy `SourceDock` |
| `wellBg` | `#F8F9FB` | Nền vùng mô phỏng jack (kèm lưới chấm mờ `rgba(17,19,24,0.055)` 1px cách 20px) |
| `controlBg` | `#F1F3F7` | Nền segmented control / tab container |
| `controlSubtle` | `#ECEFF4` | Nền toggle phụ (`TRS/TRRS`, `CTIA/OMTP`, `Khớp nấc`) & track loading |
| `chipIdle` | `#F5F6F8` | Nút preset chưa chọn (hover `#EBEEF3`) |
| `borderHairline` | `#E6E8ED` | Đường kẻ mảnh dưới Header |
| `borderTransport` | `#EEF0F4` | Đường kẻ trên thanh phát |
| `borderDropzone` | `#CFD5DF` | Viền nét đứt vùng chọn tệp |
| `inkPrimary` | `#111318` | Chữ chính, nút CTA chính (`Xuất WAV`, nút `Phát`, preset đang chọn) |
| `inkBody` | `#323842` | Chữ nút preset chưa chọn |
| `inkSecondary` | `#5C6470` | Mô tả phụ, icon mặc định, nhãn tab chưa chọn |
| `inkMuted` | `#6B7482` / `#858E9C` | Placeholder, thời lượng, `%` âm lượng |
| `accent` | `#2563EB` | Xanh cobalt thương hiệu (chế độ `Mô phỏng`, focus ring, active detent, vòng nhấn trên tay cầm jack, Live button) |
| `accentHover` | `#1D4ED8` | Hover accent, chữ toast |
| `accentSoft` | `#EFF4FF` | Nền toast thông báo, nền nút `Khớp nấc` bật, nền kéo thả tệp |
| `danger` | `#DC2626` | Nút dừng Live Tab (hover `#B91C1C`) |
| `dangerSoft` / `dangerInk` | `#FEF2F2` / `#B91C1C` | Nền và chữ banner báo lỗi |
| `sliderTrack` | `#E2E5EC` | Rãnh thanh trượt (cao 4dp) |

**Màu trạng thái chân tiếp xúc jack (`CONTACT_COLOR`):**

| `ContactStatus` | Hex | Ý nghĩa |
|---|---|---|
| `contact` | `#10B981` | Tiếp xúc tốt |
| `partial` | `#F59E0B` | Chập chờn / oxy hóa |
| `short` | `#EA580C` | Chập mạch (kèm cung nét đứt nối `L`–`R` khi `tip=short && ring1=short`) |
| `open` | `#CBD5E1` | Hở mạch / mất tiếp xúc |

### 3.2. Typography

- **Display (tiêu đề, tên app `Bloose`, nhãn trạng thái jack):** `Plus Jakarta Sans` (trọng lượng 700, tracking tight).
- **Body/UI:** `DM Sans` (400 / 500).
- **Mono (thời gian `0:00`, phần trăm `85%`, nhãn chân `L`/`R`/`M`/`G`, chữ khắc `3.5`):** `IBM Plex Mono` với `tabular-nums`.
- **Cỡ chữ tham chiếu (Web -> Android sp):**
  - Tên app header: `20px` Bold
  - Tiêu đề trạng thái jack (`H1`): `24px` (mobile) / `28px` (tablet+) Bold
  - Mô tả trạng thái / nội dung nút chính: `14sp`
  - Nhãn phụ / điều khiển nhỏ / timestamp: `12sp`
  - Nhãn `%` âm lượng desktop: `11sp` (mobile `12sp`)
  - Nhãn chân trên jack: `10sp` SemiBold

### 3.3. Bo góc, bóng đổ & khoảng cách

- **Hệ lưới:** Bội số 4dp (`gap: 8, 12, 16, 20, 24dp`). Chiều rộng tối đa nội dung trên tablet/desktop: `1040dp`, căn giữa.
- **Bo góc:** Card lớn `24dp`, vùng jack/dropzone/embed `16dp`, nút CTA & preset & input `12dp`, segmented button `8–10dp`, nút Play tròn `44×44dp`, thumb slider hình tròn.
- **Bóng đổ card:** Rất nhẹ (`0 1px 2px rgba(17,19,24,0.04)` + `0 10px 28px -14px rgba(17,19,24,0.08)`). Trên Android có thể dùng `elevation = 1.dp`–`3.dp` với `ambientColor`/`spotColor` độ mờ thấp.
- **Chuyển động:**
  - Di chuyển đầu cắm jack (khi bật `Khớp nấc` hoặc bấm preset): `220ms`, easing `CubicBezier(0.22, 1f, 0.36, 1f)`. Khi kéo tay ở chế độ `Kéo tự do`: `0ms` (bám theo ngón tay).
  - Thanh EQ 3 cột bên cạnh tiêu đề khi `isPlaying == true`: scaleY từ `0.32` đến `1.0`, chu kỳ lần lượt `720ms`, `560ms` (delay `150ms`), `680ms` (delay `300ms`).
  - Thanh loading indeterminate: cao `3dp`, rộng 1/3 track, chu kỳ `1100ms`.
  - Tôn trọng cài đặt giảm chuyển động hệ thống (`prefers-reduced-motion` / `ANIMATOR_DURATION_SCALE`).

---

## 4. Mô hình dữ liệu & Hằng số chuẩn

### 4.1. Enums / Types

```kotlin
enum class ConnectorType { TRS, TRRS }
enum class WiringStandard { CTIA, OMTP }
enum class BypassMode { A, B } // A = Gốc (Dry), B = Mô phỏng (Wet)
enum class ContactStatus { contact, partial, short, open }

enum class FaultPresetId {
    seated, trrs_mismatch, mono_bridge, ground_open,
    tip_open, ring_open, intermittent, custom
}

enum class AudioSourceKind {
    file, youtube_stream, youtube_embed, live_tab
}

data class PoleContacts(
    val tip: ContactStatus,
    val ring1: ContactStatus,
    val ring2: ContactStatus,
    val sleeve: ContactStatus
)

data class DspMatrixParams(
    val a11: Float,                  // Gain L -> L
    val a12: Float,                  // Gain R -> L
    val a21: Float,                  // Gain L -> R
    val a22: Float,                  // Gain R -> R
    val contactResistanceOhm: Float, // Điện trở tiếp xúc (Ohm)
    val eqFreqHz: Float,             // Tần số Peaking EQ
    val eqGainDb: Float,             // Gain Peaking EQ (dB)
    val phaseDelayMs: Float,         // Trễ pha riêng kênh phải (ms)
    val crackleLevel: Float,         // Mức tiếng lách tách (0..1)
    val dropoutRate: Float           // Tần suất ngắt quãng (0..1, >= 0.99 = ngắt hẳn)
)

data class FaultPreset(
    val id: FaultPresetId,
    val label: String,
    val shortDesc: String,
    val connector: ConnectorType,
    val wiring: WiringStandard,
    val depth: Float,                // 0.0 (cắm kín) .. 1.0 (rút hết cỡ)
    val contacts: PoleContacts,
    val params: DspMatrixParams
)

data class AudioSourceInfo(
    val kind: AudioSourceKind,
    val title: String,
    val subtitle: String,
    val durationSec: Double,
    val sampleRate: Int,
    val channels: Int,
    val videoId: String? = null,
    val embedUrl: String? = null,
    val downloadUrl: String? = null,
    val thumbnailUrl: String? = null,
    val localAudioSuppressed: Boolean = false
)
```

### 4.2. Bảng 7 Preset chuẩn (`FAULT_PRESETS` & `JACK_DETENTS`)

| # | `id` | `label` | `shortDesc` | Loại | Chuẩn | `depth` | `contacts` (T/R1/R2/S) | `a11` | `a12` | `a21` | `a22` | `R (Ω)` | `eqHz` | `eqDb` | `delayMs` | `crackle` | `dropout` |
|---|---|---|---|---|---|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | `seated` | Cắm kín | Âm thanh gốc đầy đủ hai bên | TRS | CTIA | `0.00` | C / C / O / C | 1.00 | 0.00 | 0.00 | 1.00 | 0 | 1800 | 0.0 | 0.00 | 0.00 | 0.00 |
| 2 | `trrs_mismatch` | Sai chuẩn | Giọng chính nhỏ, rỗng âm | TRRS | OMTP | `0.16` | C / C / S / P | 0.72 | -0.72 | -0.70 | 0.70 | 68 | 1450 | -5.0 | 0.65 | 0.06 | 0.00 |
| 3 | `mono_bridge` | Chập mono | Gộp hai bên thành một kênh | TRS | CTIA | `0.32` | S / S / O / C | 0.55 | 0.55 | 0.55 | 0.55 | 8 | 950 | -1.0 | 0.00 | 0.02 | 0.00 |
| 4 | `ground_open` | Mất mass | Triệt giọng hát chính, còn nhạc nền | TRS | CTIA | `0.48` | C / C / O / O | 0.78 | -0.78 | -0.78 | 0.78 | 36 | 2100 | -3.5 | 0.35 | 0.05 | 0.00 |
| 5 | `tip_open` | Mất trái | Chỉ nghe tai bên phải | TRS | CTIA | `0.66` | O / C / O / C | 0.00 | 0.00 | 0.00 | 1.00 | 12 | 1200 | -1.5 | 0.00 | 0.08 | 0.00 |
| 6 | `ring_open` | Mất phải | Chỉ nghe tai bên trái | TRS | CTIA | `0.83` | C / O / O / C | 1.00 | 0.00 | 0.00 | 0.00 | 12 | 1200 | -1.5 | 0.00 | 0.08 | 0.00 |
| 7 | `intermittent` | Chập chờn | Lách tách, ngắt quãng liên tục | TRRS | CTIA | `1.00` | P / P / P / P | 0.68 | -0.24 | 0.22 | 0.52 | 110 | 2800 | -4.5 | 1.40 | 0.42 | 0.36 |

*Chú thích viết tắt `contacts`: `C` = `contact`, `P` = `partial`, `S` = `short`, `O` = `open`.*

**`findNearestDetent(depth)`:** Tìm `detent` trong `JACK_DETENTS` có `|depth - detent.depth|` nhỏ nhất (giữ thứ tự ưu tiên từ đầu nếu bằng nhau).

### 4.3. Hàm nội suy theo độ rút tự do: `deriveSimulationFromDepth(depth, connector, wiring)`

Đầu vào: `d = clamp(depth, 0, 1)`, `isMismatch = (connector == TRRS && wiring == OMTP)`.

1. **`d < 0.06`:**
   - Nếu `isMismatch`: trả về đúng preset `trrs_mismatch`.
   - Ngược lại: trả về preset `seated`, nhưng `ring2 = (connector == TRRS) ? contact : open`.
2. **`0.06 <= d < 0.22` (`t = (d - 0.06) / 0.16`, `baseCancel = isMismatch ? 0.78 : t`):**
   - `presetHint`: `isMismatch ? trrs_mismatch : ground_open`
   - `label`: `"Lỏng mass"`, `shortDesc`: `"Giọng chính mờ dần khi rút nhẹ"`
   - `contacts`: `tip=contact`, `ring1=contact`, `ring2=(TRRS ? (isMismatch ? short : partial) : open)`, `sleeve=(t > 0.35 ? open : partial)`
   - `params`:
     - `a11 = a22 = round2(1 - 0.24 * baseCancel)`
     - `a12 = a21 = round2(-0.78 * baseCancel)`
     - `contactResistanceOhm = round(12 + 42 * baseCancel)`
     - `eqFreqHz = round(1800 + 400 * baseCancel)`
     - `eqGainDb = round1(-4 * baseCancel)`
     - `phaseDelayMs = round2(0.45 * baseCancel)`
     - `crackleLevel = round2(0.08 * t)`
     - `dropoutRate = 0`
3. **`0.22 <= d < 0.36` (`t = (d - 0.22) / 0.14`, `bridge = t > 0.45`):**
   - `presetHint`: `bridge ? mono_bridge : ground_open`
   - `label`: `bridge ? "Chập mono" : "Lỏng mass"`
   - `shortDesc`: `bridge ? "Hai bên gộp thành mono" : "Âm thanh rỗng và chập chờn"`
   - `contacts`: `tip=(bridge ? short : partial)`, `ring1=(bridge ? short : contact)`, `ring2=(TRRS ? partial : open)`, `sleeve=open`
   - `params`:
     - `a11 = a22 = bridge ? 0.58 : 0.72`
     - `a12 = a21 = bridge ? 0.50 : -0.65`
     - `contactResistanceOhm = round(28 + 30 * (1 - t))`
     - `eqFreqHz = bridge ? 1050 : 2100`
     - `eqGainDb = bridge ? -1.8 : -3.5`
     - `phaseDelayMs = bridge ? 0.1 : 0.4`
     - `crackleLevel = round2(0.18 + 0.1 * t)`
     - `dropoutRate = round2(0.1 * t)`
4. **`0.36 <= d < 0.56` (`t = (d - 0.36) / 0.20`):**
   - `presetHint`: `tip_open`
   - `label`: `"Mất trái"`, `shortDesc`: `"Chỉ nghe tai bên phải"`
   - `contacts`: `tip=open`, `ring1=(t > 0.8 ? partial : contact)`, `ring2=open`, `sleeve=open`
   - `params`:
     - `a11 = round2(0.08 * (1 - t))`, `a12 = 0`, `a21 = 0`, `a22 = round2(0.92 - 0.18 * t)`
     - `contactResistanceOhm = round(18 + 55 * t)`
     - `eqFreqHz = 1400`
     - `eqGainDb = round1(-2 - 2 * t)`
     - `phaseDelayMs = round2(0.2 * t)`
     - `crackleLevel = round2(0.14 + 0.14 * t)`
     - `dropoutRate = round2(0.12 * t)`
5. **`0.56 <= d < 0.82` (`t = (d - 0.56) / 0.26`, `gain = max(0.08, 0.72 * (1 - 0.85 * t))`):**
   - `presetHint`: `intermittent`
   - `label`: `"Chập chờn"`, `shortDesc`: `"Sắp tuột hẳn, tiếng bị ngắt quãng"`
   - `contacts`: `tip=open`, `ring1=partial`, `ring2=open`, `sleeve=open`
   - `params`:
     - `a11 = 0`, `a12 = 0`, `a21 = round2(0.18 * (1 - t))`, `a22 = round2(gain)`
     - `contactResistanceOhm = round(75 + 115 * t)`
     - `eqFreqHz = 2600`
     - `eqGainDb = round1(-4 - 5 * t)`
     - `phaseDelayMs = round2(0.8 + 1.2 * t)`
     - `crackleLevel = round2(0.35 + 0.2 * (1 - t))`
     - `dropoutRate = round2(0.25 + 0.45 * t)`
6. **`d >= 0.82`:**
   - `presetHint`: `custom`
   - `label`: `"Rút hẳn"`, `shortDesc`: `"Mất hoàn toàn tín hiệu âm thanh"`
   - `contacts`: tất cả `open`
   - `params`: `a11=a12=a21=a22=0`, `contactResistanceOhm=200`, `eqFreqHz=3200`, `eqGainDb=-12`, `phaseDelayMs=0`, `crackleLevel=0.04`, `dropoutRate=1.0`.

---

## 5. Đặc tả DSP Audio Engine

### 5.1. Sơ đồ luồng tín hiệu

```text
Input Stereo (L_in, R_in)
   ├── [Nhánh Dry / A] ──────────────────────────► dryGain ──┐
   │                                                          ├──► bus ──► Limiter ──► masterGain ──► Output
   └── [Nhánh Wet / B]                                       │
         ├── Ma trận 2×2 × resistAtten                       │
         │     L_mix = (a11 * L_in + a12 * R_in) * r         │
         │     R_mix = (a21 * L_in + a22 * R_in) * r         │
         ├── Peaking Biquad EQ (Q = 1.4, fc = eqFreqHz,      │
         │     gain = eqGainDb) độc lập trên L_mix và R_mix  │
         ├── Delay kênh phải: clamp(phaseDelayMs / 1000,     │
         │     0, 0.05) giây (chỉ áp dụng cho R)             │
         ├── dropoutGain (mô phỏng ngắt quãng)               │
         └── + crackleNoise (bandpass 2600 Hz, Q = 0.8) ──► wetGain ──┘
```

### 5.2. Công thức & hằng số chi tiết

1. **Suy hao điện trở tiếp xúc (`resistAtten`):**
   ```text
   r = 32.0 / (32.0 + max(0.0, contactResistanceOhm) * 0.45)
   ```
   Làm mượt thông số bằng bộ lọc bậc 1 (`setTargetAtTime`, hằng số thời gian `τ = 20 ms`).

2. **Peaking Biquad EQ (Audio EQ Cookbook):**
   - `type = peaking`, `Q = 1.4`, `frequency = eqFreqHz`, `gain = eqGainDb` (dB).
   - Áp dụng đồng nhất cho cả kênh L và R.

3. **Lệch pha kênh phải (Phase Delay):**
   - Bộ đệm vòng (ring buffer) tối đa `50 ms` (`ceil(sampleRate * 0.05)` mẫu).
   - Thời gian trễ thực tế: `clamp(phaseDelayMs / 1000.0, 0.0, 0.05)` giây.

4. **Bộ sinh tiếng lách tách oxy hóa (Crackle — chỉ đưa vào nhánh Wet):**
   - Tạo sẵn buffer stereo lặp vô hạn dài **3 giây** (`sampleRate * 3` mẫu).
   - Với mỗi mẫu, sinh `u = random(0, 1)`:
     - Nếu `u > 0.9985`: `sample = random(-1, 1) * 0.85` (tiếng nổ nhỏ/gai sắc)
     - Ngược lại nếu `u > 0.994`: `sample = random(-1, 1) * 0.14` (tiếng lạo xạo vừa)
     - Ngược lại: `sample = random(-1, 1) * 0.008` (nền nhiễu rất nhỏ)
   - Cho qua bộ lọc **Bandpass**: `fc = 2600 Hz`, `Q = 0.8`.
   - Gain hiệu dụng: `(isPlaying && bypassMode == B) ? crackleLevel * 0.35 : 0.0`, làm mượt với `τ = 30 ms`.

5. **Vòng lặp ngắt quãng (Dropout — chỉ áp dụng trên nhánh Wet):**
   - Nếu `!isPlaying || dropoutRate <= 0.01`: `targetGain = (dropoutRate >= 0.99) ? 0.0 : 1.0`, `τ = 20 ms`.
   - Nếu `dropoutRate >= 0.99`: giữ `targetGain = 0.0`, `τ = 20 ms`.
   - Ngược lại (`0.01 < dropoutRate < 0.99`), chạy hẹn giờ lặp lại (bắt đầu sau `100 ms`):
     - `shouldDrop = random(0, 1) < dropoutRate * 0.65`
     - Nếu `shouldDrop == true`: `targetGain = 0.05 + random(0, 0.25)`, `τ = 8 ms`, hẹn tick kế tiếp sau `45 + random(0, 140) ms`.
     - Nếu `shouldDrop == false`: `targetGain = 0.85 + random(0, 0.15)`, `τ = 25 ms`, hẹn tick kế tiếp sau `90 + random(0, 380 * (1 - dropoutRate * 0.5)) ms`.

6. **Chuyển đổi A/B (Dry/Wet Crossfade):**
   - Chế độ `A` (Gốc): `dryGain = 1`, `wetGain = 0`.
   - Chế độ `B` (Mô phỏng): `dryGain = 0`, `wetGain = 1`.
   - Làm mượt `τ = 15 ms` (không gây tiếng "bụp").

7. **Safety Limiter & Master Volume:**
   - **Real-time:** `threshold = -1.5 dBFS`, `knee = 6 dB`, `ratio = 10:1`, `attack = 3 ms`, `release = 100 ms`.
   - **Master Volume:** `0.0 .. 1.0` (mặc định `0.85`), làm mượt `τ = 20 ms`. Khi `isMuted == true` truyền `0.0`.
   - Phát lại tệp (`file` / `youtube-stream`) có chế độ **lặp lại (loop = true)**.
   - Real-time AudioContext dùng gợi ý độ trễ thấp (`latencyHint: 'interactive'`).

### 5.3. Đặc tả xuất tệp WAV offline

- Render **đủ độ dài gốc** (`sourceBuffer.length` mẫu) — không cắt ngắn.
- Đường xử lý offline dùng chung ma trận `2×2 × resistAtten`, Peaking EQ (`Q = 1.4`), Delay kênh phải (`max 50 ms`), Limiter (`threshold = -1.5 dBFS`, `ratio = 12:1`). *(Lưu ý: bản Web hiện tại chưa trộn crackle/dropout ngẫu nhiên vào file WAV xuất offline; nếu app Android muốn mô phỏng cả crackle/dropout khi xuất file thì có thể cộng thêm tùy chọn nhưng mặc định giữ đồng bộ thuật toán với Web).*
- Định dạng xuất: **RIFF/WAVE, PCM (format = 1), 2 kênh Stereo, 16-bit Signed Little-Endian**, giữ nguyên `sampleRate` nguồn.
- Header chuẩn **44 bytes**:
  - Byte `0..3`: `"RIFF"`
  - Byte `4..7`: `36 + dataSize` (uint32 LE)
  - Byte `8..11`: `"WAVE"`
  - Byte `12..15`: `"fmt "`
  - Byte `16..19`: `16` (uint32 LE)
  - Byte `20..21`: `1` (PCM, uint16 LE)
  - Byte `22..23`: `2` (numChannels, uint16 LE)
  - Byte `24..27`: `sampleRate` (uint32 LE)
  - Byte `28..31`: `sampleRate * 4` (byteRate, uint32 LE)
  - Byte `32..33`: `4` (blockAlign, uint16 LE)
  - Byte `34..35`: `16` (bitsPerSample, uint16 LE)
  - Byte `36..39`: `"data"`
  - Byte `40..43`: `dataSize = length * 4` (uint32 LE)
  - Chuyển float `[-1, 1]` sang int16: kẹp `[-1, 1]`, âm nhân `0x8000`, dương nhân `0x7fff`.
- Quy tắc đặt tên tệp:
  ```text
  slug = bỏ đuôi file -> lowercase -> thay chuỗi không phải [a-z0-9] bằng '-' -> bỏ '-' đầu/cuối -> cắt tối đa 40 ký tự
  filename = "bloose-${slug}-${activePresetId}.wav"   (nếu slug rỗng -> "bloose-${activePresetId}.wav")
  ```

---

## 6. Đặc tả Backend API (Express & Vercel Serverless)

Ứng dụng Android có thể dùng **chung backend Bloose hiện có** (`https://<domain>/api/...`) hoặc tự trích xuất trực tiếp phía client (xem Mục 6.4).

### 6.1. Quy tắc kiểm tra & bảo mật chung

- **Allowlist hostname YouTube:** `youtube.com`, `www.youtube.com`, `m.youtube.com`, `music.youtube.com`, `youtu.be`.
- **Regex videoId:** `/^[a-zA-Z0-9_-]{11}$/` (hỗ trợ cả URL dạng `?v=...`, `/shorts/<id>`, `/embed/<id>`, `/live/<id>`, `youtu.be/<id>`, hoặc chuỗi 11 ký tự ID thuần).
- **Chống SSRF khi proxy media:** Chỉ chấp nhận URL có `protocol == "https:"` và `hostname.endsWith(".googlevideo.com")`.
- **Headers phản hồi an toàn:** `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`.
- **Timeout & giới hạn dung lượng:**
  - `server.ts` (Express, cổng mặc định `3000`): timeout Innertube `8500 ms`, proxy stream `25000 ms`, giới hạn **`25 MB`**. Thử lần lượt 2 client Innertube:
    1. `ANDROID_VR` (`clientVersion: "1.60.19"`, `androidSdkVersion: 32`)
    2. `IOS` (`clientVersion: "20.10.4"`, `deviceMake: "Apple"`, `deviceModel: "iPhone16,2"`)
  - `api/*.ts` (Vercel Serverless): timeout `youtube-info` `8000 ms`, `youtube-audio` `10000 ms`, giới hạn **`4 MB`** (dưới trần payload 4.5 MB của Vercel). Dùng client `ANDROID_VR 1.60.19`.

### 6.2. Danh sách Endpoint

#### `GET /api/health`
- Phản hồi `200 OK`: `{ "ok": true }`

#### `GET /api/youtube-info?url=<url_or_id>`
- **Lỗi `400`** (URL/ID sai):
  ```json
  { "ok": false, "error": "Link YouTube không hợp lệ." }
  ```
- **Thành công `200`**:
  1. Gọi Best-effort YouTube oEmbed (`https://www.youtube.com/oembed?url=...&format=json`, timeout `5000 ms`) lấy `title`, `author_name`, `thumbnail_url` (chỉ nhận `https://`).
  2. Gọi `POST https://www.youtube.com/youtubei/v1/player?prettyPrint=false` lọc `streamingData.adaptiveFormats` có `mimeType` bắt đầu bằng `audio/`, host `*.googlevideo.com` và nằm trong giới hạn dung lượng.
  3. Trả JSON:
  ```json
  {
    "ok": true,
    "videoId": "dQw4w9WgXcQ",
    "title": "Tên video",
    "author": "Tên kênh",
    "thumbnailUrl": "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
    "watchUrl": "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    "embedUrl": "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0&modestbranding=1",
    "audioAvailable": true,
    "audioProxyUrl": "/api/youtube-audio?v=dQw4w9WgXcQ",
    "downloadUrl": "/api/youtube-audio?v=dQw4w9WgXcQ&download=1",
    "availableFormats": [
      { "ext": "webm", "mimeType": "audio/webm", "contentLength": 3120440 },
      { "ext": "m4a", "mimeType": "audio/mp4", "contentLength": 3450112 }
    ],
    "fallbackReason": null
  }
  ```
  *(Lưu ý: Vercel Serverless không trả trường `availableFormats`; khi `audioAvailable == false`, `audioProxyUrl` và `downloadUrl` là `null` và `fallbackReason` chứa lý do tiếng Việt.)*

#### `GET /api/youtube-audio?v=<videoId>&format=<auto|webm|mp4>&download=<0|1>`
- **Tham số:**
  - `v`: bắt buộc, videoId 11 ký tự (hoặc URL hợp lệ trên Express).
  - `format`: `auto` (mặc định, ưu tiên `webm`), `webm`, hoặc `mp4` (ưu tiên `m4a`).
  - `download=1`: thêm header `Content-Disposition: attachment; filename="bloose-<videoId>.<ext>"`.
- **Luồng proxy:** Gửi request `GET` tới URL `googlevideo.com` với header `User-Agent: com.google.android.apps.youtube.vr.oculus/1.60.19` và `Range: bytes=0-<MAX_BYTES - 1>`.
- **Mã lỗi:**
  - `400`: `Mã video YouTube không hợp lệ.`
  - `413` (Express): `Âm thanh vượt giới hạn 25 MB.`
  - `422`: `{ "ok": false, "fallbackToEmbed": true, "embedUrl": "...", "error": "..." }`
  - `502` (Express): nguồn phát không hợp lệ / upstream không có body.
- **Thành công `200`:** Trả raw bytes với đúng `Content-Type` (`audio/webm` hoặc `audio/mp4`) và `Content-Length`.

### 6.3. Quy trình nạp YouTube ở Client

1. Tách `videoId` ngay phía client trước khi gọi mạng; sai -> báo `"Link YouTube chưa hợp lệ."`.
2. Gọi `GET /api/youtube-info?url=...` (kiểm tra `Content-Type` chứa `application/json`).
3. Nếu `audioAvailable == true`: thử tải lần lượt `?format=webm`, nếu lỗi/không giải mã được thì thử `?format=mp4`. Thành công -> nạp vào buffer và tự phát (`youtube-stream`).
4. Nếu backend không trả luồng audio hoặc lỗi mạng: thử gọi oEmbed trực tiếp lấy tên/tác giả, dừng phát buffer cũ và chuyển sang chế độ fallback `youtube-embed` (với nút `Thu âm thanh`, nút `Tải về` nếu có `downloadUrl`, và nút `Đóng video`).

### 6.4. Khuyến nghị riêng cho Android khi xử lý YouTube

- Trên Android, bạn có **2 lựa chọn**:
  1. **Dùng lại backend Bloose** (đơn giản nhất, giữ nguyên hợp đồng JSON trên). Nếu gọi endpoint Express (Node tự host) thay vì Vercel, bạn sẽ không bị giới hạn 4 MB (tối đa 25 MB hoặc nâng tùy ý).
  2. **Trích xuất trực tiếp trên thiết bị (không cần backend):** Gọi oEmbed + Innertube `POST` trực tiếp bằng `OkHttp` (hoặc thư viện mã nguồn mở tương thích JVM như NewPipeExtractor) -> phát thẳng bằng `Media3` / giải mã PCM bằng `MediaCodec` -> không tốn băng thông server và không bị giới hạn 4 MB. Lưu ý xử lý timeout, tuân thủ chính sách cửa hàng ứng dụng nếu phát hành công khai.

---

## 7. Đặc tả Giao diện & Tương tác

### 7.1. Header (Sticky, cao `56dp`, nền `#F5F6F8` mờ 90%)
- Trái: Logo chữ **Bloose** (`Plus Jakarta Sans`, Bold, 20sp, `#111318`), chạm vào cuộn về vùng jack.
- Phải: Nút **Xuất WAV** (nền `#111318`, chữ trắng, icon Download 16dp). Bị vô hiệu hóa (opacity `40%`) khi đang xuất hoặc chưa có buffer (`file` / `youtube-stream`). Khi xuất đổi nhãn thành `"Đang xuất..."`.

### 7.2. Toast trạng thái
- Hiển thị ngay đầu nội dung khi xuất WAV thành công/thất bại hoặc nhắc nạp nguồn nhạc.
- Nền `#EFF4FF`, chữ `#1D4ED8`, căn giữa, tự ẩn sau `3.2 giây`.

### 7.3. Khối `JackStage` (Card trắng bo `24dp`)

1. **Hàng tiêu đề:**
   - Trái: Tên trạng thái hiện tại (`bypassMode == A ? "Âm thanh gốc" : stageLabel`) kèm hoạt ảnh 3 cột EQ khi đang phát; dòng phụ là mô tả ngắn (`"Đang nghe trực tiếp tín hiệu chưa mô phỏng"` hoặc `stageDesc`).
   - Phải: Segmented switch **Gốc** (`A`) | **Mô phỏng** (`B`, nền `#2563EB`, chữ trắng).

2. **Vùng jack 3.5 mm (`jack-well`, bo `16dp`, bắt buộc `clipBounds` / `overflow: hidden`):**
   - Khung tỷ lệ logic **`720 × 198`** (cắt mép chuẩn theo hình chữ nhật bo góc `10` để dây cáp không tràn ra ngoài khi rút 100%).
   - Thanh nấc trên cùng: đường kẻ `x: 128 -> 352`, `y: 16`, gồm **7 chấm nấc** tương ứng `JACK_DETENTS` (`r=5` màu `#2563EB` khi active, `r=3` màu `#B9C2D0` khi idle), có vùng chạm rộng (`r >= 12` logic, trên Android nên ≥ `40dp`).
   - Vỏ ổ cắm nhôm bên trái: `x:24, y:44, w:352, h:118, rx:18`, gradient `#FFFFFF -> #EAEDF2`, viền `#D6DCE6`, khắc chữ `3.5`. Khoang trong: `x:114, y:72, w:262, h:62, rx:8`, màu `#E3E7EE`.
   - Chân tiếp xúc lò xo:
     - `Tip (L)`: `x=166` (trên)
     - `Ring1 (R)`: `x=224` (trên)
     - `Ring2 (M hoặc G)`: `x=278` (trên, **chỉ hiện khi `TRRS`**; `CTIA -> M`, `OMTP -> G`)
     - `Sleeve (G hoặc M)`: `x=336` (dưới; `CTIA/TRS -> G`, `OMTP -> M`)
     - Nếu `tip == short && ring1 == short`: vẽ cung cong nét đứt màu `#EA580C` nối giữa chân `L` và `R`.
   - Đầu cắm di chuyển theo `offsetX = depth * 224` (tối đa `224` đơn vị logic):
     - Thân đồng thau gradient (`#F0DCAA -> #FAF0D4 -> #C9A255 -> #A6823B`), các vòng cách điện đen `#181B22`.
     - Chế độ `TRS`: gộp `Ring2 + Sleeve` thành 1 đoạn dài liên tục (`w=120`). Chế độ `TRRS`: tách riêng 2 đoạn có vòng cách điện thứ 3 ở giữa.
     - Tay cầm màu tối gradient (`#3B4250 -> #0E1014`) kèm **vòng nhấn xanh cobalt** `#2563EB` (sáng lên `#60A5FA` khi đang kéo) và 6 rãnh gờ mờ.
     - Dây cáp liền mạch kéo sang cạnh phải.
   - **Thao tác kéo:** Hỗ trợ kéo ngang trực tiếp trên đầu cắm (`pointer capture`, `touchAction: none`). Khi `snapMode == true`, tự nhảy khớp nấc gần nhất và **khuyến nghị rung nhẹ haptic (`HapticFeedbackType.TextHandleMove`) trên Android mỗi khi đổi nấc**.

3. **Thanh trượt & điều khiển ngay dưới hình jack:**
   - Giá trị `%` (`Math.round(depth * 100)%`, mono) + Slider `0..1` (step `0.01`).
   - Nút bật/tắt **`Khớp nấc`** / **`Kéo tự do`** (mặc định `Khớp nấc = bật`).
   - Nhóm chọn **`TRS` | `TRRS`**.
   - Nhóm chọn **`CTIA` | `OMTP`** *(chỉ hiện khi đang chọn `TRRS`)*.

4. **7 nút chọn nhanh (Presets):**
   - Sắp xếp linh hoạt dạng `FlowRow` (mỗi nút `minWidth = 98dp`, `minHeight = 44dp`, `gap = 8dp`) để **không bị lẻ 1 nút mồ côi** trên màn hình dọc.
   - Nút đang chọn: nền `#111318`, chữ trắng. Nút thường: nền `#F5F6F8`, chữ `#323842`.

### 7.4. Khối `SourceDock` (Card trắng bo `24dp`, KHÔNG đặt `overflow-hidden` lên thẻ ngoài)

1. **3 tab nguồn:** `Tệp nhạc` (mặc định) | `YouTube` | `Live Tab`.
   - **Tab `Tệp nhạc`:** Dropzone nét đứt bo `16dp`, chạm để mở bộ chọn tệp âm thanh.
   - **Tab `YouTube`:** Ô nhập URL + nút `Nạp audio`. Nếu rơi vào fallback `youtube-embed`, hiện card xám `#F6F7F9` gồm tiêu đề video, nút `Thu âm thanh` (chuyển sang đỏ `Dừng Live` khi đang thu), nút `Tải về` (nếu có `downloadUrl`), nút đóng (`X`), và khung video `16:9` (chiều cao tối đa `260dp`).
   - **Tab `Live Tab`:** Card trạng thái ngắn + nút xanh `Bắt đầu thu Tab` / đỏ `Dừng thu`. Thông điệp tự đổi theo trạng thái `localAudioSuppressed` để hướng dẫn người dùng tắt tiếng gốc nếu bị vang.
2. **Thanh loading indeterminate** (`3dp`) và **banner lỗi** (`#FEF2F2`, chữ `#B91C1C`).
3. **Thanh phát (Transport bar — bo góc dưới `24dp`, nền `#FBFCFD`, viền trên `#EEF0F4`):**
   - **Hàng 1:** Nút tròn `44×44dp` (`Phát`/`Tạm dừng`, hoặc đỏ `Dừng thu` khi Live; vô hiệu khi chưa có nguồn hoặc đang ở `youtube-embed`) + Tên & phụ đề bản nhạc (mặc định khi chưa chọn: `"Chưa chọn âm thanh"` / `"Chọn tệp, dán link YouTube hoặc thu Live Tab"`) + *(trên tablet/desktop ngang ≥ 600dp)* **cụm âm lượng inline** rộng `156dp` (nút Mute/Unmute + Slider đầy đủ + số `%`).
   - **Hàng 2:** Thời gian hiện tại (`0:00`) + Thanh tua (`Seek`) + Tổng thời lượng (`0:00`). Khi đang `Live`: thay bằng nhãn xanh `"Live · Đã tắt tiếng gốc"` hoặc `"Live · Tắt tiếng tab gốc nếu bị vang"`.
   - **Hàng 3 (CHỈ trên điện thoại hẹp `< 600dp`):** **Thanh âm lượng full-width** (nút Mute/Unmute `36×36dp` + Slider `weight(1f)` + `%` rộng `36dp`). *Nguyên tắc bắt buộc từ lỗi đã sửa trên Web: slider phải luôn có `width = fillMaxWidth / weight(1f)` và `minWidth = 0`, tuyệt đối KHÔNG bị ẩn hay cắt mép ở mọi kích thước màn hình.*

### 7.5. Phím tắt (khi dùng bàn phím ngoài / Chromebook / Web)
- `Space`: Phát / Tạm dừng (bỏ qua khi đang nhập text).
- `B`: Đổi qua lại giữa `Gốc (A)` và `Mô phỏng (B)`.
- `M`: Tắt / Bật âm thanh (Mute / Unmute).
- `Mũi tên Trái/Phải` hoặc `Lên/Xuống` khi focus đầu cắm jack: tiến/lùi 1 nấc (nếu `Khớp nấc`) hoặc `±0.05` (nếu `Kéo tự do`).

---

## 8. Ánh xạ triển khai Android Native (Kotlin + Jetpack Compose)

### 8.1. Ngăn xếp công nghệ khuyến nghị

| Lớp | Web hiện tại | Android Native khuyến nghị |
|---|---|---|
| UI | React 19 + Tailwind CSS v4 | **Jetpack Compose** + custom light color scheme |
| Kéo jack 3.5 mm | Inline SVG + Pointer Events | **Compose `Canvas`** + `pointerInput { detectHorizontalDragGestures }` + `clipToBounds()` + `LocalHapticFeedback` |
| Font | Google Fonts (`Plus Jakarta Sans`, `DM Sans`, `IBM Plex Mono`) | Đóng gói `.ttf` vào `res/font/` (dùng `FontFamily`) |
| Chọn tệp nội bộ | `<input type="file">` | **Storage Access Framework** (`ActivityResultContracts.OpenDocument` với MIME `audio/*`) |
| Giải mã audio | `AudioContext.decodeAudioData` | **`MediaExtractor` + `MediaCodec`** (giải mã ra PCM float/short stereo) hoặc **ExoPlayer / Media3** |
| DSP thời gian thực | Web Audio API (`AudioContext`) | **C++ Oboe (`AAudio` low-latency)** hoặc **`AudioProcessor` tùy biến trong Media3** |
| Xuất file WAV | `OfflineAudioContext` + `Blob` | Render PCM trên coroutine `Dispatchers.IO` -> ghi vào **`MediaStore.Audio.Media`** (Android 10+) trong `Music/Bloose` |
| Mạng YouTube | `fetch('/api/youtube-*')` | **`OkHttp` + `kotlinx.serialization`** (gọi backend Bloose hoặc extractor nội bộ) |
| Live Audio | `getDisplayMedia` + `suppressLocalAudioPlayback` | **`MediaProjection` Foreground Service + `AudioPlaybackCaptureConfiguration`** (Android 10+, API 29+) |
| Embed fallback | `<iframe> youtube-nocookie.com` | **`WebView`** bật `javaScriptEnabled = true` (hoặc mở intent `ACTION_VIEW` sang app YouTube) |

### 8.2. Lưu ý quan trọng về khử vang Live Audio trên Android

- Khi dùng `AudioPlaybackCaptureConfiguration` trên Android, **hệ thống không tự động tắt tiếng gốc của ứng dụng đang phát** giống cờ `suppressLocalAudioPlayback` của Chrome desktop.
- Khuyến nghị hiển thị hướng dẫn ngắn gọn trong tab Live Audio (đồng bộ tinh thần UI sạch của Bloose):
  - Nếu thiết bị có `AudioManager.setStreamVolume` riêng thì **KHÔNG** tắt `STREAM_MUSIC` toàn cục vì sẽ tắt luôn cả âm mô phỏng của Bloose.
  - Thay vào đó: hướng dẫn người dùng phát từ app hỗ trợ hạ âm lượng riêng (hoặc **ưu tiên nạp link YouTube trực tiếp / chọn tệp nhạc nội bộ** để nghe hoàn toàn sạch tiếng gốc không vang).
- Với `AudioPlaybackCaptureConfiguration`, ứng dụng đích phải cho phép capture (`allowAudioPlaybackCapture="true"`, mặc định từ API 29+ trừ app DRM như Spotify/Netflix).
- **Quản lý vòng đời:** Bắt buộc chạy `Foreground Service` với `foregroundServiceType="mediaProjection"` (Android 14+ yêu cầu gọi `startForeground` sau khi nhận `MediaProjection` token) và giải phóng `AudioRecord`, `MediaProjection`, `Oboe` stream trong `onDestroy()` / nút `Dừng thu`.

### 8.3. Quyền cần khai báo trong `AndroidManifest.xml`

```xml
<uses-permission android:name="android.permission.INTERNET" />
<uses-permission android:name="android.permission.RECORD_AUDIO" />
<uses-permission android:name="android.permission.FOREGROUND_SERVICE" />
<uses-permission android:name="android.permission.FOREGROUND_SERVICE_MEDIA_PROJECTION" />
<!-- Chỉ cần cho Android 9 trở xuống khi lưu file WAV -->
<uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE" android:maxSdkVersion="28" />
```

---

## 9. Trường hợp biên & Thông báo lỗi tiếng Việt

| Tình huống | Thông báo chuẩn |
|---|---|
| Chọn tệp sai định dạng | `"Vui lòng chọn tệp âm thanh (WAV, MP3, FLAC, M4A hoặc OGG)."` |
| Không giải mã được tệp | `"Không giải mã được tệp này. Thử dùng tệp WAV hoặc MP3."` |
| URL YouTube sai định dạng | `"Link YouTube chưa hợp lệ."` |
| Xuất WAV khi chưa nạp nguồn | `"Hãy nạp tệp nhạc hoặc YouTube trước khi xuất WAV."` |
| Xuất WAV thành công | `"Đã xuất tệp WAV thành công."` |
| Xuất WAV thất bại | `"Không thể xuất tệp WAV."` |
| Hủy quyền Live Audio | `"Đã hủy chia sẻ âm thanh."` (Android) / `"Đã hủy chia sẻ âm thanh tab."` (Web) |
| Bấm `Space`/`Play` khi ở `youtube-embed` hoặc chưa có nguồn | Không phát lỗi; nút Play bị disable |

**Các edge case cần kiểm tra khi build Android:**
1. **Tệp nguồn mono (1 kênh):** Nhân đôi kênh trái sang kênh phải (`R = L`) trước khi đưa vào ma trận `2×2` và khi đóng gói WAV stereo.
2. **Đổi loại jack (`TRS` <-> `TRRS`) hoặc chuẩn dây (`CTIA` <-> `OMTP`):** Giữ nguyên `depth` hiện tại và tính lại `deriveSimulationFromDepth(depth, nextConnector, nextWiring)` ngay lập tức.
3. **Kéo thanh `depth` hoặc bấm preset khi đang ở chế độ `Gốc (A)`:** Tự động chuyển `bypassMode` về `Mô phỏng (B)` để người dùng nghe ngay hiệu ứng vừa chọn.
4. **Xoay màn hình / thu nhỏ app:** Giữ trạng thái DSP & playback trong `ViewModel` / `AudioEngineService`, không tạo lại audio graph làm đứt tiếng.
5. **Tệp WAV lớn:** Render theo chunk (`4096` frames/lần) thay vì cấp phát toàn bộ float buffer khổng lồ trên RAM để tránh `OutOfMemoryError` trên điện thoại RAM thấp.

---

## 10. Checklist nghiệm thu bản Android

- [ ] Light Mode đúng toàn bộ mã màu `#F5F6F8`, `#FFFFFF`, `#111318`, `#2563EB`; không có Dark Mode, Spotify, nhạc mẫu hay biểu đồ thừa.
- [ ] Kéo jack 3.5 mm mượt ở 60fps, dây cáp bị cắt gọn trong khung không tràn mép phải ở `100%`, có rung haptic khi nhảy nấc.
- [ ] Đủ 7 preset khớp đúng thông số ma trận `2×2`, `R`, `EQ`, `delay`, `crackle`, `dropout` như Bảng 4.2.
- [ ] Nút **Gốc / Mô phỏng** chuyển đổi tức thời không tiếng bụp (crossfade `15 ms`).
- [ ] Thanh **âm lượng + Mute/Unmute + %** luôn hiển thị đầy đủ, không bị cắt mép ở cả màn hình dọc điện thoại lẫn màn hình ngang/tablet.
- [ ] Nạp tệp nội bộ chạy lặp, tua mượt, xuất WAV đủ 100% thời lượng gốc và mở được bằng trình phát hệ thống.
- [ ] URL YouTube gọi được `/api/youtube-info` & `/api/youtube-audio` (thử `webm` -> `mp4`) và tự fallback về trình phát nhúng khi bị chặn/vượt giới hạn.
- [ ] Chức năng Live Audio (`MediaProjection` + `AudioPlaybackCapture`) xin quyền đúng chuẩn Android 14+ và dừng sạch khi người dùng tắt.
