// Konfigurasi utama untuk pengaturan tracking dan pemrosesan sinyal pernapasan.
export const CFG = {

  // Frekuensi pengambilan sampel sinyal sebanyak 10 kali per detik (10 Hz).
  SAMPLE_HZ: 10,

  // Durasi jendela data yang digunakan untuk analisis sinyal, yaitu 30 detik.
  WINDOW_SECONDS: 30,

  // Durasi yang digunakan dalam proses detrending untuk mengurangi perubahan tren dasar sinyal.
  DETREND_SECONDS: 5,

  // Batas bawah frekuensi bandpass filter sebesar 0,10 Hz.
  BANDPASS_LOW_HZ: 0.10,

  // Batas atas frekuensi bandpass filter sebesar 0,70 Hz.
  BANDPASS_HIGH_HZ: 0.70,

  // Batas minimum laju pernapasan yang dapat diterima, yaitu 6 napas per menit.
  MIN_BPM: 6,

  // Batas maksimum laju pernapasan yang dapat diterima, yaitu 42 napas per menit.
  MAX_BPM: 42,

  // Jarak minimum antar-puncak sinyal sebesar 1,40 detik
  // untuk mengurangi kemungkinan satu siklus terdeteksi lebih dari satu kali.
  MIN_PEAK_DISTANCE_SECONDS: 1.40,

  // Ambang batas deteksi puncak berdasarkan standar deviasi sinyal.
  PEAK_THRESHOLD_STD: 0.30,

  // Versi MediaPipe yang digunakan dalam aplikasi untuk mendukung proses pose tracking.
  MEDIAPIPE_VERSION: "0.10.14",

  // Alamat unduhan model Pose Landmarker Lite yang digunakan untuk mendeteksi landmark tubuh.
  POSE_MODEL_URL: "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task"
};