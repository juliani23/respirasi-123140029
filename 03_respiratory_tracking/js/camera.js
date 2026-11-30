// Class untuk mengelola akses, pengaktifan, dan penghentian webcam.
export class Webcam {

  // Menyimpan elemen video HTML dan menginisialisasi stream kamera.
  constructor(video) { this.video = video; this.stream = null; }

  // Mengaktifkan kamera berdasarkan mode kamera yang dipilih.
  // facingMode "user" digunakan untuk kamera depan.
  async start(facingMode = "user") {

    // Memeriksa apakah browser mendukung API untuk mengakses kamera.
    // Akses kamera membutuhkan localhost atau koneksi HTTPS.
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("Browser tidak menyediakan akses kamera. Buka melalui http://localhost atau HTTPS, bukan file langsung.");
    }

    // Mengatur batasan dan kualitas video yang diminta dari webcam.
    const primaryConstraints = {
      audio: false,
      video: {
        facingMode: { ideal: facingMode },
        width: { ideal: 960 },
        height: { ideal: 540 },
        frameRate: { ideal: 20, max: 30 }
      }
    };

    try {
      // Meminta akses kamera menggunakan konfigurasi yang telah ditentukan.
      this.stream = await navigator.mediaDevices.getUserMedia(primaryConstraints);
    } catch (error) {

      // Mencoba kembali menggunakan pengaturan default browser
      // jika perangkat tidak mendukung batasan kamera yang diminta.
      if (error.name === "OverconstrainedError" || error.name === "NotFoundError") {
        this.stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: true });
      } else {

        // Mengubah pesan kesalahan menjadi informasi yang lebih mudah dipahami.
        throw this.#friendlyError(error);
      }
    }

    // Mengatur video agar tidak mengeluarkan suara dan dapat ditampilkan secara langsung.
    this.video.muted = true;
    this.video.playsInline = true;

    // Menghubungkan stream webcam dengan elemen video HTML.
    this.video.srcObject = this.stream;

    try {

      // Memastikan metadata video sudah tersedia sebelum video dijalankan.
      if (this.video.readyState < HTMLMediaElement.HAVE_METADATA) {

        // Menunggu browser menerima metadata dari stream kamera.
        await new Promise((resolve, reject) => {

          // Memberikan batas waktu 10 detik untuk menerima metadata kamera.
          const timeout = setTimeout(() => {
            cleanup();
            reject(new Error("Kamera terhubung, tetapi video tidak mengirim metadata dalam 10 detik."));
          }, 10000);

          // Fungsi yang dijalankan ketika metadata video berhasil diterima.
          const onReady = () => { cleanup(); resolve(); };

          // Fungsi yang dijalankan jika browser gagal membaca stream kamera.
          const onError = () => { cleanup(); reject(new Error("Browser gagal membaca stream kamera.")); };

          // Membersihkan timer dan event listener setelah proses selesai.
          const cleanup = () => {
            clearTimeout(timeout);
            this.video.removeEventListener("loadedmetadata", onReady);
            this.video.removeEventListener("error", onError);
          };

          // Menambahkan event listener untuk mendeteksi kesiapan dan kesalahan video.
          this.video.addEventListener("loadedmetadata", onReady, { once: true });
          this.video.addEventListener("error", onError, { once: true });
        });
      }

      // Menjalankan pemutaran video dari webcam.
      await this.video.play();
    } catch (error) {

      // Menghentikan kamera jika proses pemutaran video mengalami kegagalan.
      this.stop();
      throw error;
    }

    // Memastikan video memiliki ukuran lebar dan tinggi yang valid.
    if (!this.video.videoWidth || !this.video.videoHeight) {
      this.stop();
      throw new Error("Kamera menyala tetapi ukuran video kosong. Periksa izin kamera atau coba browser lain.");
    }

    // Mengembalikan informasi resolusi video yang berhasil diaktifkan.
    return { width: this.video.videoWidth, height: this.video.videoHeight };
  }

  // Mengubah kesalahan teknis kamera menjadi pesan yang lebih mudah dipahami pengguna.
  #friendlyError(error) {

    // Kumpulan pesan berdasarkan jenis kesalahan akses kamera.
    const messages = {
      NotAllowedError: "Izin kamera ditolak. Klik ikon gembok di alamat browser → Site settings → Camera → Allow, lalu refresh.",
      PermissionDeniedError: "Izin kamera ditolak. Aktifkan izin kamera untuk localhost pada pengaturan browser.",
      NotFoundError: "Webcam tidak ditemukan. Sambungkan kamera atau pilih perangkat kamera yang tersedia.",
      NotReadableError: "Webcam sedang dipakai aplikasi lain. Tutup Zoom, Teams, Camera, atau browser lain yang memakai kamera.",
      AbortError: "Browser membatalkan pembukaan kamera. Coba lagi.",
      SecurityError: "Akses kamera diblokir. Gunakan localhost atau HTTPS."
    };

    // Mengembalikan pesan sesuai jenis kesalahan.
    // Jika jenis kesalahan tidak ditemukan, gunakan pesan kesalahan bawaan.
    return new Error(messages[error.name] || `${error.name || "CameraError"}: ${error.message || "Tidak dapat mengakses kamera."}`);
  }

  // Menghentikan seluruh aktivitas webcam dan melepaskan stream kamera.
  stop() {

    // Menghentikan setiap track pada stream kamera yang sedang aktif.
    if (this.stream) this.stream.getTracks().forEach(track => track.stop());

    // Menghapus referensi stream agar kamera tidak lagi digunakan.
    this.stream = null;

    // Menghentikan pemutaran video dan melepaskan sumber stream dari elemen video.
    this.video.pause();
    this.video.srcObject = null;
  }
}