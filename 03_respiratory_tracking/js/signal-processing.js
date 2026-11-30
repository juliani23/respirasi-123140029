// Mengimpor konfigurasi utama untuk pemrosesan sinyal.
import { CFG } from "./config.js";

// Fungsi untuk menghitung nilai rata-rata dari sekumpulan data.
const average = values => values.reduce((s, v) => s + v, 0) / Math.max(1, values.length);

// Fungsi untuk melakukan resampling, yaitu menyamakan interval waktu pengambilan sampel.
// Tujuannya agar data sinyal memiliki jarak waktu yang seragam.
function resample(samples) {

  // Memastikan jumlah sampel minimal tiga sebelum proses resampling.
  if (samples.length < 3) return [];

  // Mengambil waktu dari sampel terakhir.
  const end = samples.at(-1).t;

  // Menentukan waktu awal berdasarkan durasi jendela pengamatan yang ditetapkan.
  const start = Math.max(samples[0].t, end - CFG.WINDOW_SECONDS * 1000);

  // Menghitung interval waktu antar-sampel berdasarkan frekuensi sampling.
  const step = 1000 / CFG.SAMPLE_HZ;

  // Menyiapkan array untuk menyimpan hasil resampling.
  const output = [];

  // Indeks untuk menelusuri sampel asli.
  let j = 0;

  // Membuat titik sampel baru dengan interval waktu yang seragam.
  for (let t = start; t <= end; t += step) {

    // Mencari dua sampel asli yang mengapit waktu pengambilan sampel baru.
    while (j < samples.length - 2 && samples[j + 1].t < t) j++;

    // Mengambil dua sampel yang digunakan untuk interpolasi.
    const a = samples[j], b = samples[Math.min(j + 1, samples.length - 1)];

    // Menghitung rasio posisi waktu di antara kedua sampel.
    // Nilai rasio dibatasi antara 0 hingga 1.
    const ratio = b.t === a.t ? 0 : Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t)));

    // Menghitung nilai sinyal baru menggunakan interpolasi linear.
    output.push({ t, v: a.v + (b.v - a.v) * ratio });
  }

  // Mengembalikan kumpulan sampel dengan interval waktu yang seragam.
  return output;
}

// Fungsi untuk menghaluskan sinyal menggunakan metode moving average.
// Radius menentukan jumlah titik di sekitar sampel yang digunakan dalam perhitungan rata-rata.
function movingAverage(values, radius) {

  // Menghitung rata-rata nilai dalam jendela lokal untuk setiap titik sinyal.
  return values.map((_, index) => {
    let sum = 0, count = 0;

    // Menentukan batas indeks data yang digunakan untuk menghitung rata-rata.
    for (let i = Math.max(0, index - radius); i <= Math.min(values.length - 1, index + radius); i++) {
      sum += values[i]; count++;
    }

    // Mengembalikan nilai rata-rata dari titik-titik dalam jendela tersebut.
    return sum / count;
  });
}

// Fungsi untuk menerapkan filter digital biquad.
// Filter ini digunakan untuk melewatkan atau meredam komponen frekuensi tertentu.
function biquad(values, hz, cutoff, type) {

  // Menghitung frekuensi sudut berdasarkan frekuensi sampling dan frekuensi cutoff.
  const omega = 2 * Math.PI * cutoff / hz;

  // Menghitung komponen kosinus, sinus, dan faktor alpha untuk koefisien filter.
  const c = Math.cos(omega), s = Math.sin(omega), alpha = s / (2 * Math.SQRT1_2);

  // Menyiapkan koefisien pembilang dan penyebut filter.
  let b0, b1, b2, a0 = 1 + alpha, a1 = -2 * c, a2 = 1 - alpha;

  // Menentukan koefisien berdasarkan jenis filter yang digunakan.
  if (type === "high") {

    // Koefisien untuk high-pass filter yang melewatkan frekuensi di atas cutoff.
    b0 = (1 + c) / 2; b1 = -(1 + c); b2 = (1 + c) / 2;
  }
  else {

    // Koefisien untuk low-pass filter yang melewatkan frekuensi di bawah cutoff.
    b0 = (1 - c) / 2; b1 = 1 - c; b2 = (1 - c) / 2;
  }

  // Melakukan normalisasi seluruh koefisien menggunakan nilai a0.
  b0 /= a0; b1 /= a0; b2 /= a0; a1 /= a0; a2 /= a0;

  // Menyiapkan penyimpanan nilai input dan output sebelumnya untuk perhitungan filter.
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;

  // Memproses setiap nilai sinyal menggunakan persamaan filter biquad.
  return values.map(x => {

    // Menghitung nilai output berdasarkan koefisien filter dan nilai sebelumnya.
    const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;

    // Memperbarui riwayat nilai input dan output untuk sampel berikutnya.
    x2 = x1; x1 = x; y2 = y1; y1 = y;

    // Mengembalikan nilai sinyal yang telah difilter.
    return y;
  });
}

// Fungsi utama untuk melakukan pemrosesan sinyal pernapasan.
// Tahapan meliputi resampling, detrending, filtering, dan smoothing.
export function processSignal(samples) {

  // Tahap 1: Melakukan resampling agar interval waktu antar-sampel seragam.
  const uniform = resample(samples);

  // Memastikan jumlah data hasil resampling minimal 30 sampel.
  // Jika belum mencukupi, proses preprocessing belum dilanjutkan.
  if (uniform.length < 30) return { uniform, detrended: [], filtered: [], quality: "Mengumpulkan data" };

  // Mengambil nilai sinyal dari hasil resampling.
  const raw = uniform.map(p => p.v);

  // Menentukan radius moving average untuk memperkirakan tren dasar sinyal.
  // Nilainya dihitung berdasarkan durasi detrending dan frekuensi sampling.
  const trendRadius = Math.max(2, Math.round(CFG.DETREND_SECONDS * CFG.SAMPLE_HZ / 2));

  // Tahap 2: Menghitung tren dasar sinyal menggunakan moving average.
  const trend = movingAverage(raw, trendRadius);

  // Mengurangi tren dasar dari sinyal asli untuk memperoleh sinyal detrended.
  // Tahap ini bertujuan mengurangi perubahan dasar atau pergeseran sinyal.
  const detrended = raw.map((value, i) => value - trend[i]);

  // Tahap 3: Menerapkan high-pass filter untuk mengurangi komponen frekuensi rendah.
  const hp = biquad(detrended, CFG.SAMPLE_HZ, CFG.BANDPASS_LOW_HZ, "high");

  // Menerapkan low-pass filter untuk mengurangi komponen frekuensi tinggi.
  // Hasil kedua filter membentuk rentang bandpass yang diinginkan.
  const band = biquad(hp, CFG.SAMPLE_HZ, CFG.BANDPASS_HIGH_HZ, "low");

  // Tahap 4: Menghaluskan hasil filtering menggunakan moving average radius 1.
  const filtered = movingAverage(band, 1);

  // Menghitung Root Mean Square (RMS) untuk mengukur besarnya sinyal hasil filtering.
  const rms = Math.sqrt(average(filtered.map(v => v * v)));

  // Menghitung rentang amplitudo sinyal asli berdasarkan nilai maksimum dan minimum.
  const rawRange = Math.max(...raw) - Math.min(...raw);

  // Menentukan kualitas sinyal berdasarkan nilai RMS dan rentang amplitudo.
  const quality = rms > 0.0008 && rawRange > 0.002 ? "Sedang / terbaca" : "Rendah — cek postur";

  // Mengembalikan data hasil resampling, detrending, filtering,
  // dan informasi kualitas sinyal.
  return { uniform, detrended, filtered, quality };
}