// Mengimpor konfigurasi umum aplikasi.
import { CFG } from "./config.js";

// Mengimpor modul untuk mengakses dan mengelola webcam.
import { Webcam } from "./camera.js";

// Mengimpor modul tracking menggunakan MediaPipe Pose Landmarker.
import { PoseTracker } from "./pose-tracker.js";

// Mengimpor modul tracking klasik menggunakan Template Matching.
import { TemplateShoulderTracker } from "./classical-tracker.js";

// Mengimpor fungsi untuk melakukan pemrosesan sinyal pernapasan.
import { processSignal } from "./signal-processing.js";

// Mengimpor fungsi untuk menghitung estimasi laju pernapasan.
import { estimateRate } from "./rate-estimator.js";

// Mengimpor fungsi untuk menggambar grafik sinyal.
import { drawChart } from "./chart.js";

// Fungsi singkat untuk mengambil elemen HTML berdasarkan ID.
const $ = id => document.getElementById(id);

// Menghubungkan elemen video dan canvas untuk menampilkan hasil tracking.
const video = $("video"), overlay = $("overlay"), overlayCtx = overlay.getContext("2d");

// Membuat canvas sementara untuk mengambil dan mengolah frame video.
const workCanvas = document.createElement("canvas");
const workCtx = workCanvas.getContext("2d", { willReadFrequently: true });

// Mengambil pilihan metode tracking dan membuat objek pengelola webcam.
const method = $("methodSelect"), webcam = new Webcam(video);

// Membuat objek untuk kedua metode tracking.
const pose = new PoseTracker(), classic = new TemplateShoulderTracker();

// Menyimpan status kamera, tracking, dan proses animasi.
let cameraOn = false, trackingOn = false, animationId = 0;

// Menyimpan waktu pembacaan frame, waktu pengambilan sampel, dan kumpulan data sinyal.
let lastFrameAt = 0, lastSampleAt = 0, rawSamples = [];

// Menyimpan informasi pemilihan area bahu untuk metode Template Matching.
let selectingSide = null, dragStart = null, dragRect = null, latestGray = null;

// Menandai apakah model Pose sedang dalam proses pemuatan.
let modelLoading = false;

// Menampilkan pesan informasi atau instruksi kepada pengguna.
function status(message) { $("statusBox").textContent = message; }

// Memperbarui teks status kamera dan indikator kamera pada antarmuka.
function cameraStatus(message, on = false) {
  $("cameraStatus").textContent = message;
  $("cameraDot").classList.toggle("on", on);
}

// Memperbarui informasi status model Pose dan tombol untuk memuat ulang model.
function modelStatus(message, on = false, failed = false) {
  $("modelStatus").textContent = message;
  $("modelDot").classList.toggle("on", on);
  $("retryPose").classList.toggle("hidden", !failed);
}

// Menghapus seluruh data sinyal dan mengembalikan tampilan hasil ke kondisi awal.
function clearSignal() {
  rawSamples = [];
  $("bpmValue").textContent = "—";
  $("bpmStatus").textContent = "Menunggu data tracking";
  $("cycleCount").textContent = "0";
  $("durationValue").textContent = "0 dtk";
  $("qualityValue").textContent = "Belum tersedia";
  $("sampleCount").textContent = "0";
  $("signalInfo").textContent = "Sinyal muncul ketika tracking berjalan.";
  $("clearData").disabled = true;
  drawChart($("signalChart"), [], [], []);
}

// Mengatur kondisi tombol dan panel berdasarkan status kamera serta metode tracking.
function updateButtons() {
  const isPose = method.value === "pose";
  $("cameraStart").disabled = cameraOn;
  $("cameraStop").disabled = !cameraOn;
  $("trackingStart").disabled = !cameraOn || trackingOn || (isPose ? !pose.ready : !classic.ready);
  $("trackingStop").disabled = !trackingOn;
  $("clearData").disabled = rawSamples.length === 0;
  $("selectLeft").disabled = !cameraOn || trackingOn;
  $("selectRight").disabled = !cameraOn || trackingOn;
  $("classicSetup").classList.toggle("hidden", isPose);
  $("poseTools").classList.toggle("hidden", !isPose);
  $("trackingMethodLabel").textContent = isPose ? "Metode: MediaPipe Pose Landmarker" : "Metode: Template Matching";
}

// Menyamakan ukuran canvas dengan resolusi video webcam.
function sizeCanvas() {
  if (!video.videoWidth || !video.videoHeight) return;
  if (overlay.width !== video.videoWidth || overlay.height !== video.videoHeight) {
    overlay.width = workCanvas.width = video.videoWidth;
    overlay.height = workCanvas.height = video.videoHeight;
  }
}

// Mengambil frame video dan mengubah citra RGB menjadi grayscale.
// Hasil grayscale digunakan sebagai masukan untuk metode Template Matching.
function getGrayFrame() {
  sizeCanvas();
  workCtx.drawImage(video, 0, 0, workCanvas.width, workCanvas.height);
  const pixels = workCtx.getImageData(0, 0, workCanvas.width, workCanvas.height).data;
  const gray = new Uint8Array(workCanvas.width * workCanvas.height);

  // Menghitung nilai grayscale menggunakan komponen merah, hijau, dan biru.
  for (let i = 0, j = 0; i < pixels.length; i += 4, j++) {
    gray[j] = (0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2]) | 0;
  }

  // Menyimpan frame grayscale terbaru untuk proses pemilihan dan tracking patch.
  latestGray = gray;
  return gray;
}

// Menggambar hasil deteksi atau tracking pada canvas yang berada di atas video.
function drawOverlay(result = null) {
  overlayCtx.clearRect(0, 0, overlay.width, overlay.height);

  // Menampilkan titik bahu kiri dan kanan ketika menggunakan Pose Landmarker.
  if (method.value === "pose" && result?.points) {
    const [left, right] = result.points;
    overlayCtx.strokeStyle = "#C9A46B"; overlayCtx.lineWidth = 3;
    overlayCtx.beginPath();
    overlayCtx.moveTo(left.x * overlay.width, left.y * overlay.height);
    overlayCtx.lineTo(right.x * overlay.width, right.y * overlay.height);
    overlayCtx.stroke();

    // Menggambar penanda pada masing-masing titik bahu.
    for (const point of result.points) {
      overlayCtx.beginPath();
      overlayCtx.arc(point.x * overlay.width, point.y * overlay.height, 7, 0, Math.PI * 2);
      overlayCtx.fillStyle = "#C9A46B"; overlayCtx.fill();
    }
  }

  // Menampilkan kotak area patch bahu ketika menggunakan Template Matching.
  if (method.value === "classic") {
    for (const side of ["left", "right"]) {
      const patch = classic.templates[side];
      if (!patch) continue;
      overlayCtx.strokeStyle = side === "left" ? "#C9A46B" : "#B9C1D0";
      overlayCtx.lineWidth = 2;
      overlayCtx.strokeRect(patch.x, patch.y, patch.w, patch.h);
    }

    // Menampilkan kotak sementara ketika pengguna sedang memilih area patch.
    if (dragRect) {
      overlayCtx.strokeStyle = "#C9A46B"; overlayCtx.lineWidth = 2;
      overlayCtx.setLineDash([6, 4]);
      overlayCtx.strokeRect(dragRect.x, dragRect.y, dragRect.w, dragRect.h);
      overlayCtx.setLineDash([]);
    }
  }
}

// Mengubah posisi pointer pada halaman menjadi koordinat sesuai ukuran canvas.
function pointerPosition(event) {
  const rect = overlay.getBoundingClientRect();
  return {
    x: overlay.width - (event.clientX - rect.left) / rect.width * overlay.width,
    y: (event.clientY - rect.top) / rect.height * overlay.height
  };
}

// Menampilkan informasi apakah patch bahu kiri dan kanan sudah dipilih.
function selectionText() {
  $("classicSelectionState").textContent =
    `Patch kiri: ${classic.templates.left ? "tersimpan ✓" : "belum dipilih"} · Patch kanan: ${classic.templates.right ? "tersimpan ✓" : "belum dipilih"}`;
}

// Memulai proses pemilihan area bahu kiri atau kanan untuk Template Matching.
function beginPatchSelection(side) {
  if (!cameraOn || trackingOn) return;
  selectingSide = side; dragStart = null; dragRect = null;
  $("selectionHint").classList.remove("hidden");
  status(`Pilih patch bahu ${side === "left" ? "kiri" : "kanan"} pada video. Klik dan seret kotak kecil dengan tekstur yang jelas.`);
}

// Mencatat posisi awal ketika pengguna mulai memilih area patch.
function onPointerDown(event) {
  if (!selectingSide) return;
  dragStart = pointerPosition(event);
  dragRect = { x: dragStart.x, y: dragStart.y, w: 0, h: 0 };
  overlay.setPointerCapture(event.pointerId);
}

// Memperbarui posisi dan ukuran kotak pemilihan ketika pointer digerakkan.
function onPointerMove(event) {
  if (!selectingSide || !dragStart) return;
  const point = pointerPosition(event);
  dragRect = { x: Math.min(point.x, dragStart.x), y: Math.min(point.y, dragStart.y),
    w: Math.abs(point.x - dragStart.x), h: Math.abs(point.y - dragStart.y) };
  drawOverlay();
}

// Menyimpan area bahu yang sudah dipilih sebagai template tracking.
function onPointerUp() {
  if (!selectingSide || !dragStart || !latestGray) return;
  const side = selectingSide;
  try {
    classic.setTemplate(latestGray, overlay.width, overlay.height, dragRect, side);
    status(`Patch bahu ${side === "left" ? "kiri" : "kanan"} berhasil disimpan.`);
  } catch (error) {
    status(error.message);
  }

  // Mengakhiri proses pemilihan dan memperbarui tampilan antarmuka.
  selectingSide = null; dragStart = null; dragRect = null;
  $("selectionHint").classList.add("hidden");
  selectionText(); drawOverlay(); updateButtons();
  if (classic.ready) status("Kedua patch siap. Tekan “Mulai tracking”.");
}

// Menambahkan data sinyal beserta waktu pengambilannya ke dalam kumpulan sampel.
function appendSample(timestamp, signal) {
  rawSamples.push({ t: timestamp, v: signal });

  // Mempertahankan data hanya dalam rentang waktu sesuai konfigurasi aplikasi.
  const cutoff = timestamp - CFG.WINDOW_SECONDS * 1000;
  while (rawSamples.length && rawSamples[0].t < cutoff) rawSamples.shift();
  $("clearData").disabled = false;
}

// Memproses sinyal, memperbarui grafik, dan menampilkan hasil estimasi pernapasan.
function updateMeasurements() {
  const result = processSignal(rawSamples);
  const times = result.uniform.map(item => item.t);

  // Menggambar sinyal hasil detrending dan sinyal setelah filtering.
  drawChart($("signalChart"), times, result.detrended, result.filtered);

  // Memperbarui informasi durasi, kualitas sinyal, dan jumlah sampel.
  $("durationValue").textContent = times.length ? `${Math.round((times.at(-1) - times[0]) / 1000)} dtk` : "0 dtk";
  $("qualityValue").textContent = result.quality;
  $("sampleCount").textContent = String(rawSamples.length);
  $("signalInfo").textContent = `${times.length} titik hasil resampling · 10 Hz`;

  // Menghitung laju pernapasan berdasarkan sinyal yang telah diproses.
  if (result.filtered.length) {
    const rate = estimateRate(times, result.filtered);
    $("bpmValue").textContent = rate.bpm ?? "—";
    $("bpmStatus").textContent = rate.status;
    $("cycleCount").textContent = String(rate.cycles);
  }
}

// Loop utama untuk membaca frame webcam dan menjalankan proses tracking secara berkala.
function frameLoop(timestamp) {
  if (!cameraOn) return;
  sizeCanvas();

  // Menghitung jumlah frame per detik untuk ditampilkan pada antarmuka.
  if (lastFrameAt) $("fpsLabel").textContent = `${Math.round(1000 / (timestamp - lastFrameAt))} FPS`;
  lastFrameAt = timestamp;

  // Tracking disampling pada 10 Hz, sementara preview kamera tetap berjalan sesuai frame tampilan.
  if (timestamp - lastSampleAt >= 100) {
    lastSampleAt = timestamp;
    try {
      if (trackingOn) {
        let result;

        // Menjalankan metode tracking sesuai pilihan pengguna.
        if (method.value === "pose") {
          result = pose.detect(video, timestamp);
        } else {
          result = classic.track(getGrayFrame(), overlay.width, overlay.height);
        }

        // Memperbarui penanda visual berdasarkan hasil tracking.
        drawOverlay(result.ok ? result : null);

        if (result.ok) {
          // Menambahkan hasil tracking ke dalam data sinyal.
          appendSample(timestamp, result.signal);

          // Memperbarui grafik dan hasil estimasi laju pernapasan.
          updateMeasurements();

          // Menampilkan nilai validasi atau tingkat keyakinan hasil tracking.
          const confidence = result.visibility ?? result.score;
          status(`Tracking berjalan · validasi titik ${Math.round(confidence * 100)}%. Pertahankan posisi tubuh.`);
        } else {
          status(result.message);
        }
      } else if (method.value === "classic" && selectingSide) {
        // Memperbarui frame grayscale selama pengguna memilih patch bahu.
        getGrayFrame();
        drawOverlay();
      }
    } catch (error) {
      console.error(error);
      status(`Kesalahan tracking: ${error.message}`);
    }
  }

  // Menjadwalkan pembacaan frame berikutnya.
  animationId = requestAnimationFrame(frameLoop);
}

// Memuat model Pose secara terpisah agar kegagalan pemuatan model tidak menghentikan kamera.
async function loadPoseWithoutStoppingCamera() {
  if (!cameraOn || method.value !== "pose" || pose.ready || modelLoading) return;
  modelLoading = true;
  modelStatus("Mengunduh library, WASM, dan model Pose…");
  status("Kamera sudah aktif. Model Pose sedang dimuat; jangan tutup halaman.");
  updateButtons();
  try {
    await pose.load();
    modelStatus("Pose Landmarker siap", true);
    status("Kamera dan model siap. Tekan “Mulai tracking”.");
  } catch (error) {
    console.error(error);
    modelStatus("Model gagal dimuat — kamera tetap aktif", false, true);
    status(`${error.message} Kamu masih bisa mencoba Metode A, atau tekan “Muat ulang model”.`);
  } finally {
    modelLoading = false;
    updateButtons();
  }
}

// Meminta izin akses webcam, mengaktifkan kamera, dan memulai pembacaan frame.
async function startCamera() {
  $("cameraStart").disabled = true;
  status("Meminta izin webcam dari browser…");
  try {
    await webcam.start($("cameraSelect").value);
    cameraOn = true;
    $("videoPlaceholder").classList.add("hidden");
    cameraStatus("Kamera aktif", true);
    lastFrameAt = 0; lastSampleAt = 0;
    animationId = requestAnimationFrame(frameLoop);
    updateButtons();

    if (method.value === "pose") {
      // Model dimuat setelah kamera berhasil diaktifkan.
      // Jika CDN atau model gagal dimuat, kamera yang sudah aktif tidak akan dihentikan.
      loadPoseWithoutStoppingCamera();
    } else {
      status("Kamera aktif. Pilih patch pada bahu kiri dan kanan.");
      getGrayFrame();
    }
  } catch (error) {
    console.error(error);
    webcam.stop();
    cameraOn = false;
    cameraStatus("Kamera belum aktif");
    status(error.message);
    updateButtons();
  }
}

// Menghentikan tracking tanpa mematikan kamera dan tanpa menghapus data sesi.
function stopTracking() {
  trackingOn = false;
  selectingSide = null;
  $("selectionHint").classList.add("hidden");
  drawOverlay();
  updateButtons();
  status("Tracking dihentikan. Kamera tetap aktif. Data sesi masih tersedia.");
}

// Memulai tracking setelah memeriksa kesiapan kamera dan metode yang dipilih.
function startTracking() {
  if (!cameraOn) return;
  if (method.value === "pose" && !pose.ready) {
    status("Pose Landmarker belum siap. Tunggu model atau tekan Muat ulang model.");
    return;
  }
  if (method.value === "classic" && !classic.ready) {
    status("Pilih patch bahu kiri dan kanan sebelum memulai tracking.");
    return;
  }

  // Mengosongkan data sebelumnya sebelum memulai sesi tracking baru.
  clearSignal();
  trackingOn = true;
  updateButtons();
  status("Tracking dimulai. Duduk rileks dan bernapas normal.");
}

// Menghentikan webcam dan seluruh proses tracking yang sedang berjalan.
function stopCamera() {
  trackingOn = false;
  cameraOn = false;
  if (animationId) cancelAnimationFrame(animationId);
  animationId = 0;

  // Menutup webcam dan melepaskan sumber daya kedua metode tracking.
  webcam.stop();
  pose.close();
  classic.reset();

  // Mengembalikan tampilan antarmuka ke kondisi awal.
  $("videoPlaceholder").classList.remove("hidden");
  $("selectionHint").classList.add("hidden");
  overlayCtx.clearRect(0, 0, overlay.width, overlay.height);
  cameraStatus("Kamera dimatikan");
  modelStatus("Model Pose belum dimuat");
  $("fpsLabel").textContent = "— FPS";
  modelLoading = false; selectingSide = null;
  selectionText(); clearSignal(); updateButtons();
  status("Webcam ditutup. Tidak ada video yang direkam atau disimpan.");
}

// Menangani pergantian metode tracking yang dipilih pengguna.
async function changeMethod() {
  trackingOn = false; selectingSide = null; dragStart = null; dragRect = null;
  $("selectionHint").classList.add("hidden");
  classic.reset(); selectionText(); clearSignal();
  updateButtons();

  if (!cameraOn) {
    status("Metode berubah. Aktifkan kamera untuk melanjutkan.");
    return;
  }

  // Memuat model Pose jika pengguna memilih metode Pose Landmarker.
  if (method.value === "pose") {
    loadPoseWithoutStoppingCamera();
  } else {
    // Menutup model Pose karena tidak diperlukan oleh metode Template Matching.
    pose.close();
    modelStatus("Model tidak diperlukan untuk Metode A");
    getGrayFrame();
    status("Metode klasik aktif. Pilih patch bahu kiri dan kanan.");
    updateButtons();
  }
}

// Menghapus data pengukuran tanpa menghentikan proses tracking.
function resetData() {
  clearSignal();
  status("Data pengukuran direset. Tracking tetap berjalan.");
}

// Menghubungkan tombol-tombol antarmuka dengan fungsi masing-masing.
$("cameraStart").addEventListener("click", startCamera);
$("cameraStop").addEventListener("click", stopCamera);
$("trackingStart").addEventListener("click", startTracking);
$("trackingStop").addEventListener("click", stopTracking);
$("clearData").addEventListener("click", resetData);
$("selectLeft").addEventListener("click", () => beginPatchSelection("left"));
$("selectRight").addEventListener("click", () => beginPatchSelection("right"));

// Menghubungkan interaksi mouse dengan proses pemilihan patch.
overlay.addEventListener("pointerdown", onPointerDown);
overlay.addEventListener("pointermove", onPointerMove);
overlay.addEventListener("pointerup", onPointerUp);

$("retryPose").addEventListener("click", loadPoseWithoutStoppingCamera);
method.addEventListener("change", changeMethod);

// Menangani perubahan ukuran jendela browser agar grafik menyesuaikan tampilan.
window.addEventListener("resize", () => {
  if (rawSamples.length) updateMeasurements();
  else drawChart($("signalChart"), [], [], []);
});

// Memastikan webcam dan model Pose ditutup ketika pengguna meninggalkan atau memuat ulang halaman.
window.addEventListener("beforeunload", () => { webcam.stop(); pose.close(); });

// Menjalankan inisialisasi awal antarmuka aplikasi.
selectionText();
clearSignal();
modelStatus("Model Pose belum dimuat");
updateButtons();