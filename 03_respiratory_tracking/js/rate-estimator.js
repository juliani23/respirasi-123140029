// Mengimpor konfigurasi utama untuk memperoleh parameter estimasi laju pernapasan.
import { CFG } from "./config.js";

// Fungsi untuk menghitung estimasi laju pernapasan berdasarkan posisi puncak sinyal.
// Parameter:
// times  = kumpulan waktu pengambilan sampel.
// values = nilai sinyal hasil preprocessing.
export function estimateRate(times, values) {

  // Memastikan jumlah data minimal 30 sampel sebelum melakukan estimasi.
  // Jika belum mencukupi, aplikasi akan terus mengumpulkan data.
  if (values.length < 30) return { bpm: null, peaks: [], cycles: 0, status: "Mengumpulkan data (minimal 15 detik)." };

  // Menghitung durasi pengamatan berdasarkan selisih waktu sampel terakhir dan pertama.
  const elapsed = (times.at(-1) - times[0]) / 1000;

  // Memastikan data pengamatan sudah terkumpul minimal selama 15 detik.
  if (elapsed < 15) return { bpm: null, peaks: [], cycles: 0, status: "Mengumpulkan data sampai beberapa siklus napas." };

  // Menghitung nilai rata-rata seluruh data sinyal.
  const mean = values.reduce((s, v) => s + v, 0) / values.length;

  // Mengurangi setiap nilai sinyal dengan rata-ratanya untuk memusatkan sinyal di sekitar nol.
  const centered = values.map(v => v - mean);

  // Menghitung standar deviasi untuk mengetahui tingkat variasi amplitudo sinyal.
  const std = Math.sqrt(centered.reduce((s, v) => s + v * v, 0) / centered.length);

  // Memeriksa apakah variasi sinyal cukup besar untuk dianalisis.
  // Jika terlalu kecil, gerakan bahu dianggap belum cukup terlihat.
  if (std < 0.0004) return { bpm: null, peaks: [], cycles: 0, status: "Gerakan bahu terlalu kecil atau belum terdeteksi." };

  // Menentukan ambang amplitudo minimum berdasarkan standar deviasi sinyal.
  const threshold = std * CFG.PEAK_THRESHOLD_STD;

  // Menghitung jarak minimum antar-puncak dalam jumlah sampel.
  // Perhitungan menggunakan jarak waktu minimum dan frekuensi sampling.
  const minDistance = Math.round(CFG.MIN_PEAK_DISTANCE_SECONDS * CFG.SAMPLE_HZ);

  // Menyiapkan array untuk menyimpan indeks puncak sinyal yang terdeteksi.
  const peaks = [];

  // Memeriksa setiap titik sinyal untuk menemukan puncak lokal.
  for (let i = 2; i < centered.length - 2; i++) {

    // Menentukan apakah titik saat ini merupakan puncak lokal.
    // Nilainya harus lebih tinggi daripada titik di sekitarnya dan melewati threshold.
    const peak = centered[i] > centered[i - 1] && centered[i] >= centered[i + 1] &&
      centered[i] > centered[i - 2] && centered[i] >= centered[i + 2] && centered[i] > threshold;

    // Jika titik tidak memenuhi kriteria puncak, lanjutkan ke titik berikutnya.
    if (!peak) continue;

    // Menambahkan puncak jika belum ada puncak sebelumnya
    // atau jaraknya sudah memenuhi jarak minimum.
    if (!peaks.length || i - peaks.at(-1) >= minDistance) peaks.push(i);

    // Jika dua puncak terlalu berdekatan, mempertahankan puncak dengan amplitudo lebih tinggi.
    else if (centered[i] > centered[peaks.at(-1)]) peaks[peaks.length - 1] = i;
  }

  // Memastikan setidaknya terdapat tiga puncak sebelum melanjutkan estimasi.
  if (peaks.length < 3) return { bpm: null, peaks, cycles: peaks.length, status: "Menunggu tiga puncak napas yang konsisten." };

  // Menyiapkan array untuk menyimpan interval waktu antar-puncak.
  const intervals = [];

  // Menghitung selisih waktu antara setiap puncak dengan puncak sebelumnya.
  for (let i = 1; i < peaks.length; i++) {
    const seconds = (times[peaks[i]] - times[peaks[i - 1]]) / 1000;

    // Hanya menyimpan interval yang berada dalam rentang laju pernapasan minimum dan maksimum.
    if (seconds >= 60 / CFG.MAX_BPM && seconds <= 60 / CFG.MIN_BPM) intervals.push(seconds);
  }

  // Memastikan terdapat minimal dua interval yang valid untuk menghitung estimasi.
  if (intervals.length < 2) return { bpm: null, peaks, cycles: peaks.length, status: "Interval napas belum cukup konsisten." };

  // Mengambil maksimal empat interval terbaru dan mengurutkannya dari nilai terkecil ke terbesar.
  const recent = intervals.slice(-4).sort((a, b) => a - b);

  // Mengambil nilai median dari interval terbaru untuk mengurangi pengaruh interval yang menyimpang.
  const median = recent[Math.floor(recent.length / 2)];

  // Menghitung laju pernapasan dalam satuan napas per menit.
  // Rumus: 60 dibagi median interval waktu antar-puncak dalam detik.
  const bpm = Math.round(60 / median);

  // Memastikan hasil estimasi berada dalam rentang pengamatan yang telah ditentukan.
  if (bpm < CFG.MIN_BPM || bpm > CFG.MAX_BPM) return { bpm: null, peaks, cycles: peaks.length, status: "Estimasi di luar rentang pengamatan." };

  // Mengembalikan hasil estimasi, indeks puncak, jumlah puncak, dan status pengukuran.
  return { bpm, peaks, cycles: peaks.length, status: "Estimasi diperbarui dari interval antarpuncak." };
}