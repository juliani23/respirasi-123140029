// Fungsi untuk menggambar grafik sinyal pernapasan pada elemen canvas.
// Parameter:
// canvas    = elemen HTML canvas tempat grafik ditampilkan.
// times     = kumpulan waktu pengambilan sampel.
// detrended = data sinyal setelah proses detrending.
// filtered  = data sinyal setelah proses filtering dan smoothing.
export function drawChart(canvas, times, detrended, filtered) {

  // Menentukan ukuran grafik berdasarkan lebar elemen canvas.
  // DPR (Device Pixel Ratio) digunakan agar grafik tetap tajam pada berbagai layar.
  const width = canvas.clientWidth || 800, height = 230, dpr = window.devicePixelRatio || 1;

  // Menyesuaikan resolusi internal canvas dengan ukuran layar dan rasio piksel perangkat.
  canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr);

  // Mengambil konteks 2D untuk menggambar grafik.
  // setTransform menyesuaikan koordinat gambar dengan nilai DPR.
  const ctx = canvas.getContext("2d"); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  // Membersihkan area canvas sebelum menggambar grafik yang baru.
  ctx.clearRect(0, 0, width, height);

  // Menentukan jarak tepi grafik agar tersedia ruang untuk garis dan keterangan sumbu.
  const left = 42, right = 12, top = 12, bottom = 27;

  // Menghitung lebar dan tinggi area utama tempat kurva sinyal digambar.
  const plotW = width - left - right, plotH = height - top - bottom;

  // Mengatur warna dan ketebalan garis bantu pada grafik.
  ctx.strokeStyle = "#513934"; ctx.lineWidth = 1;

  // Membuat garis horizontal sebagai panduan pembacaan grafik.
  for (let i = 0; i <= 4; i++) {
    const y = top + i * plotH / 4;
    ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(width - right, y); ctx.stroke();
  }

  // Memeriksa apakah data waktu dan sinyal tersedia.
  // Jika belum ada data, tampilkan pesan pada area grafik.
  if (!times.length || !detrended.length) {
    ctx.fillStyle = "#B9A9A1"; ctx.font = "11px DM Sans, sans-serif";
    ctx.fillText("Sinyal akan ditampilkan setelah tracking berjalan.", left + 8, top + plotH / 2);
    return;
  }

  // Menentukan batas amplitudo grafik berdasarkan nilai absolut terbesar
  // dari sinyal detrended dan filtered, kemudian memberikan ruang tambahan 20%.
  const maxAbs = Math.max(...detrended.map(Math.abs), ...filtered.map(Math.abs), 0.0001) * 1.2;

  // Fungsi untuk mengubah indeks sampel menjadi posisi koordinat horizontal (sumbu X).
  const x = i => left + i / Math.max(1, times.length - 1) * plotW;

  // Fungsi untuk mengubah nilai amplitudo sinyal menjadi posisi koordinat vertikal (sumbu Y).
  const y = value => top + (maxAbs - value) / (2 * maxAbs) * plotH;

  // Fungsi untuk menggambar kurva sinyal berdasarkan kumpulan nilai dan warna yang ditentukan.
  const line = (values, color, thickness) => {
    if (!values.length) return;

    // Memulai jalur gambar untuk membentuk kurva sinyal.
    ctx.beginPath();

    // Menghubungkan setiap titik data menjadi satu garis berdasarkan koordinatnya.
    values.forEach((v, i) => i ? ctx.lineTo(x(i), y(v)) : ctx.moveTo(x(i), y(v)));

    // Mengatur warna, ketebalan, dan sambungan garis sebelum menggambar kurva.
    ctx.strokeStyle = color; ctx.lineWidth = thickness; ctx.lineJoin = "round"; ctx.stroke();
  };

  // Menggambar sinyal setelah detrending menggunakan warna emas.
  line(detrended, "#C9A46B", 1.6);

  // Menggambar sinyal setelah filtering dan smoothing menggunakan warna abu-abu kebiruan.
  line(filtered, "#B9C1D0", 2.2);

  // Menampilkan angka nol sebagai penanda garis tengah amplitudo grafik.
  ctx.fillStyle = "#B9A9A1"; ctx.font = "9px DM Mono, monospace"; ctx.fillText("0", 13, y(0) + 3);
}