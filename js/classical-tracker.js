// Metode tracking klasik yang menggunakan dua patch pada bahu kiri dan kanan.
// Pelacakan dilakukan menggunakan Normalized Cross-Correlation (NCC).
export class TemplateShoulderTracker {

  // Menginisialisasi tempat penyimpanan template untuk kedua bahu.
  constructor() { this.templates = { left: null, right: null }; }

  // Menghapus template bahu kiri dan kanan sehingga tracking dapat diatur ulang.
  reset() { this.templates = { left: null, right: null }; }

  // Memeriksa apakah template untuk kedua bahu sudah tersedia.
  // Tracking hanya dapat dilakukan jika kedua patch sudah dipilih.
  get ready() { return Boolean(this.templates.left && this.templates.right); }

  // Mengambil dan menyimpan area citra grayscale yang dipilih sebagai template bahu.
  // Parameter:
  // gray   = data citra grayscale.
  // width  = lebar frame video.
  // height = tinggi frame video.
  // rect   = posisi dan ukuran kotak area yang dipilih.
  // side   = sisi bahu yang dipilih (left atau right).
  setTemplate(gray, width, height, rect, side) {

    // Memastikan koordinat awal patch tetap berada di dalam batas frame video.
    const x = Math.max(0, Math.min(width - 1, Math.round(rect.x)));
    const y = Math.max(0, Math.min(height - 1, Math.round(rect.y)));

    // Menentukan lebar dan tinggi patch agar tidak melewati batas citra.
    const w = Math.min(width - x, Math.round(rect.w));
    const h = Math.min(height - y, Math.round(rect.h));

    // Memastikan ukuran patch berada pada rentang 16 hingga 100 piksel.
    // Patch yang terlalu kecil atau terlalu besar tidak dapat digunakan.
    if (w < 16 || h < 16 || w > 100 || h > 100) {
      throw new Error("Ukuran patch harus 16–100 piksel. Pilih kotak kecil di area bahu.");
    }

    // Menyiapkan array untuk menyimpan nilai piksel grayscale dari patch.
    const template = new Uint8Array(w * h);

    // Mengambil nilai piksel dari setiap baris area patch yang dipilih.
    for (let row = 0; row < h; row++) {
      const offset = (y + row) * width + x;
      template.set(gray.subarray(offset, offset + w), row * w);
    }

    // Menyimpan posisi, ukuran, data piksel, dan nilai kecocokan awal template.
    this.templates[side] = { x, y, w, h, template, score: 1 };
  }

  // Melacak perubahan posisi kedua patch bahu pada frame video terbaru.
  track(gray, width, height) {

    // Memeriksa apakah kedua template bahu sudah dipilih.
    if (!this.ready) return { ok: false, message: "Pilih patch bahu kiri dan kanan terlebih dahulu." };

    // Menyimpan hasil pelacakan masing-masing bahu.
    const output = {};

    // Melakukan pencarian posisi terbaru untuk bahu kiri dan kanan.
    for (const side of ["left", "right"]) {
      const patch = this.templates[side];

      // Mencari lokasi patch pada frame terbaru menggunakan metode NCC.
      const hit = this.#find(gray, width, height, patch);

      // Memeriksa apakah patch berhasil ditemukan dan nilai kecocokannya mencukupi.
      if (!hit || hit.score < 0.35) {
        return { ok: false, message: `Patch bahu ${side === "left" ? "kiri" : "kanan"} kehilangan kecocokan. Pilih ulang patch.` };
      }

      // Memperbarui posisi dan nilai kecocokan patch berdasarkan hasil pencarian.
      patch.x = hit.x; patch.y = hit.y; patch.score = hit.score;

      // Menghitung titik tengah patch sebagai representasi posisi bahu.
      output[side] = { x: hit.x + patch.w / 2, y: hit.y + patch.h / 2, score: hit.score };
    }

    // Menghitung jarak horizontal antara titik tengah bahu kiri dan kanan.
    const span = Math.abs(output.right.x - output.left.x);

    // Memastikan kedua patch tidak terlalu berdekatan.
    if (span < 20) return { ok: false, message: "Kedua patch terlalu berdekatan. Pilih ulang pada masing-masing bahu." };

    // Mengembalikan hasil tracking berupa sinyal, posisi kedua bahu, dan nilai kecocokan.
    return {
      ok: true,

      // Membentuk sinyal dari rata-rata posisi vertikal kedua bahu,
      // kemudian menormalisasikannya menggunakan jarak horizontal antartitik bahu.
      signal: ((output.left.y + output.right.y) / 2) / span,

      // Menyimpan koordinat titik bahu kiri dan kanan untuk ditampilkan pada video.
      points: [output.left, output.right],

      // Menghitung rata-rata nilai kecocokan dari kedua patch bahu.
      score: (output.left.score + output.right.score) / 2
    };
  }

  // Mencari posisi terbaik suatu patch pada frame grayscale terbaru
  // menggunakan Normalized Cross-Correlation (NCC).
  #find(gray, width, height, patch) {

    // Menentukan area pencarian di sekitar posisi patch sebelumnya.
    // Radius 12 piksel membatasi pencarian agar lebih fokus.
    // Step 1 berarti pencarian dilakukan setiap satu piksel.
    // sampleStep 2 berarti pengambilan sampel template dilakukan setiap dua piksel.
    const radius = 12, step = 1, sampleStep = 2;

    // Menentukan batas kiri dan kanan area pencarian agar tetap berada dalam frame.
    const x0 = Math.max(0, patch.x - radius), x1 = Math.min(width - patch.w, patch.x + radius);

    // Menentukan batas atas dan bawah area pencarian agar tidak melewati frame.
    const y0 = Math.max(0, patch.y - radius), y1 = Math.min(height - patch.h, patch.y + radius);

    // Menyiapkan array untuk menyimpan sampel piksel template.
    const pixels = [];

    // Menyiapkan variabel untuk menghitung jumlah nilai piksel dan kuadratnya.
    let sumT = 0, sumTT = 0;

    // Mengambil sampel piksel dari template dengan interval dua piksel.
    for (let py = 0; py < patch.h; py += sampleStep) {
      for (let px = 0; px < patch.w; px += sampleStep) {
        const t = patch.template[py * patch.w + px];

        // Menyimpan koordinat dan nilai piksel template.
        pixels.push([px, py, t]);

        // Menghitung jumlah nilai piksel dan jumlah kuadrat nilai piksel template.
        sumT += t; sumTT += t * t;
      }
    }

    // Menghitung jumlah sampel dan variasi nilai piksel template.
    const n = pixels.length, varT = sumTT - sumT * sumT / n;

    // Jika variasi piksel terlalu kecil, template tidak memiliki informasi tekstur yang cukup.
    if (varT < 1) return null;

    // Menyimpan kandidat posisi dengan nilai kecocokan tertinggi.
    let best = null;

    // Melakukan pencarian pada setiap posisi dalam area pencarian yang telah ditentukan.
    for (let y = y0; y <= y1; y += step) {
      for (let x = x0; x <= x1; x += step) {

        // Menyiapkan variabel untuk perhitungan korelasi antara template dan citra.
        let sumI = 0, sumII = 0, sumTI = 0;

        // Membandingkan nilai piksel template dengan nilai piksel pada posisi kandidat.
        for (const [px, py, t] of pixels) {
          const v = gray[(y + py) * width + x + px];

          // Menghitung jumlah piksel citra, kuadrat piksel citra,
          // dan hasil perkalian piksel template dengan piksel citra.
          sumI += v; sumII += v * v; sumTI += t * v;
        }

        // Menghitung variasi nilai piksel pada area citra kandidat.
        const varI = sumII - sumI * sumI / n;

        // Melewati kandidat jika variasi piksel terlalu kecil.
        if (varI < 1) continue;

        // Menghitung nilai Normalized Cross-Correlation (NCC).
        // Nilai ini menunjukkan tingkat kemiripan antara template dan area citra kandidat.
        const score = (sumTI - sumT * sumI / n) / Math.sqrt(varT * varI);

        // Memperbarui kandidat terbaik jika nilai kecocokannya lebih tinggi.
        if (!best || score > best.score) best = { x, y, score };
      }
    }

    // Mengembalikan posisi patch dengan nilai kecocokan tertinggi.
    return best;
  }
}