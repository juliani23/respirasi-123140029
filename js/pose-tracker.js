// Mengimpor konfigurasi aplikasi, termasuk versi MediaPipe dan alamat model Pose.
import { CFG } from "./config.js";

// Class untuk melakukan deteksi dan tracking posisi bahu menggunakan MediaPipe Pose Landmarker.
export class PoseTracker {

  // Menginisialisasi variabel untuk menyimpan model Pose dan proses pemuatannya.
  constructor() {
    this.landmarker = null;
    this.loadPromise = null;
  }

  // Memeriksa apakah model Pose Landmarker sudah berhasil dimuat.
  get ready() { return Boolean(this.landmarker); }

  // Memuat library MediaPipe, file pendukung WASM, dan model Pose Landmarker.
  async load() {

    // Jika model sudah tersedia, proses pemuatan tidak perlu dilakukan kembali.
    if (this.landmarker) return true;

    // Jika proses pemuatan sedang berlangsung, gunakan proses yang sudah berjalan.
    if (this.loadPromise) return this.loadPromise;

    // Membuat proses pemuatan model secara asynchronous.
    this.loadPromise = (async () => {

      // Menggunakan URL ESM bundle MediaPipe yang sesuai dengan versi konfigurasi.
      // Cara ini digunakan agar library dapat diimpor langsung melalui browser.
      const visionUrl = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${CFG.MEDIAPIPE_VERSION}/vision_bundle.mjs`;
      const vision = await import(visionUrl);

      // Menentukan lokasi file WASM yang dibutuhkan untuk menjalankan MediaPipe.
      const wasmBase = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${CFG.MEDIAPIPE_VERSION}/wasm`;

      // Memuat file pendukung WASM untuk menjalankan tugas deteksi pose.
      const fileset = await vision.FilesetResolver.forVisionTasks(wasmBase);

      // Membuat objek Pose Landmarker dengan konfigurasi yang telah ditentukan.
      this.landmarker = await vision.PoseLandmarker.createFromOptions(fileset, {
        baseOptions: {

          // Menentukan lokasi file model Pose Landmarker Lite.
          modelAssetPath: CFG.POSE_MODEL_URL,

          // Menggunakan CPU sebagai perangkat pemrosesan model.
          delegate: "CPU"
        },

        // Menentukan mode pemrosesan video secara berkelanjutan.
        runningMode: "VIDEO",

        // Membatasi deteksi hanya untuk satu orang dalam frame.
        numPoses: 1,

        // Menentukan ambang kepercayaan minimum untuk deteksi pose.
        minPoseDetectionConfidence: 0.55,

        // Menentukan ambang kepercayaan minimum untuk keberadaan pose.
        minPosePresenceConfidence: 0.55,

        // Menentukan ambang kepercayaan minimum untuk pelacakan pose.
        minTrackingConfidence: 0.55
      });

      // Menandakan bahwa model berhasil dimuat.
      return true;
    })();

    try {
      return await this.loadPromise;
    } catch (error) {

      // Menghapus status proses pemuatan agar pengguna dapat mencoba kembali.
      this.loadPromise = null;

      // Mengembalikan pesan kesalahan jika model gagal dimuat.
      throw new Error(`Model Pose tidak berhasil dimuat. Periksa internet/CDN. Detail: ${error.message}`);
    }
  }

  // Melakukan deteksi posisi bahu berdasarkan frame video dan waktu pengambilan frame.
  detect(video, timestamp) {

    // Memeriksa apakah model Pose Landmarker sudah siap digunakan.
    if (!this.landmarker) return { ok: false, message: "Pose Landmarker belum siap." };

    // Menjalankan deteksi pose pada frame video yang sedang berlangsung.
    const result = this.landmarker.detectForVideo(video, timestamp);

    // Mengambil hasil landmark dari orang pertama yang terdeteksi.
    const points = result.landmarks?.[0];

    // Jika tidak ada landmark yang terdeteksi, proses tracking dinyatakan gagal.
    if (!points) return { ok: false, message: "Tubuh belum terdeteksi. Mundur sedikit dan tampilkan bahu serta badan atas." };

    // Mengambil landmark bahu kiri dan bahu kanan.
    // Indeks 11 menunjukkan bahu kiri dan indeks 12 menunjukkan bahu kanan.
    const left = points[11];
    const right = points[12];

    // Mengambil nilai visibility masing-masing bahu.
    // Jika nilai visibility tidak tersedia, digunakan nilai default 1.
    const leftVisibility = left.visibility ?? 1;
    const rightVisibility = right.visibility ?? 1;

    // Memeriksa apakah kedua landmark bahu memiliki tingkat keterlihatan yang cukup.
    if (leftVisibility < 0.40 || rightVisibility < 0.40) {
      return { ok: false, message: "Landmark bahu kurang terlihat. Pastikan kedua bahu tidak terpotong atau tertutup." };
    }

    // Menghitung jarak horizontal antara bahu kanan dan bahu kiri.
    const shoulderWidth = Math.abs(right.x - left.x);

    // Memastikan jarak antartitik bahu cukup besar agar dapat dianalisis.
    if (shoulderWidth < 0.06) return { ok: false, message: "Posisi terlalu jauh atau bahu terlalu kecil di frame." };

    // Menghitung rata-rata koordinat vertikal kedua bahu.
    const meanY = (left.y + right.y) / 2;

    // Membentuk sinyal dari rata-rata posisi vertikal bahu yang dinormalisasi
    // menggunakan lebar bahu untuk mengurangi pengaruh jarak kamera.
    const signal = meanY / shoulderWidth;

    // Mengembalikan status tracking, nilai sinyal, posisi landmark, dan visibility.
    return {
      ok: true,

      // Nilai sinyal yang akan diteruskan ke proses pemrosesan sinyal pernapasan.
      signal,

      // Koordinat bahu kiri dan kanan untuk ditampilkan pada video.
      points: [left, right],

      // Menghitung rata-rata visibility kedua landmark bahu.
      visibility: (leftVisibility + rightVisibility) / 2
    };
  }

  // Menutup model Pose Landmarker dan menghapus seluruh referensi yang digunakan.
  close() {

    // Melepaskan sumber daya model jika model sudah berhasil dimuat.
    if (this.landmarker) this.landmarker.close();

    // Mengatur ulang objek model dan status pemuatan.
    this.landmarker = null;
    this.loadPromise = null;
  }
}