# RespiraTrack — Respiratory Tracking dari Gerak Bahu

RespiraTrack adalah aplikasi web yang memperkirakan laju pernapasan dari perubahan posisi bahu yang ditangkap melalui webcam. Aplikasi membandingkan dua metode tracking, yaitu **Template Matching** dan **MediaPipe Pose Landmarker**, kemudian mengolah pergerakan bahu menjadi sinyal untuk memperkirakan jumlah napas per menit.

## URL Aplikasi

**URL:** _Diisi setelah aplikasi berhasil di-deploy._

**Repository:**  


## Cara Menggunakan

1. Buka URL aplikasi menggunakan browser.
2. Duduk tegak dan rileks, lalu posisikan kamera sejajar dengan bahu. Pastikan kedua bahu terlihat dan pencahayaan cukup.
3. Klik **Aktifkan Kamera** dan izinkan akses kamera pada browser.
4. Pilih metode tracking:
   - **Template Matching:** pilih patch pada bahu kiri dan kanan sesuai petunjuk aplikasi.
   - **Pose Landmarker:** tunggu sampai model siap dan landmark bahu terdeteksi.
5. Klik **Mulai Tracking** dan bernapas secara alami.
6. Amati grafik sinyal dan estimasi laju pernapasan. Aplikasi menggunakan jendela pengamatan 30 detik, sehingga tunggu sampai data mencukupi.
7. Klik **Hentikan Tracking** untuk menghentikan pengukuran atau **Reset Data** untuk mengulang pengukuran.

## Rancangan Pipeline

Saya memilih bahu sebagai bagian yang diamati karena gerakannya dapat ikut berubah saat seseorang menarik dan mengembuskan napas. Posisi vertikal bahu dicatat dari frame ke frame, lalu perubahan posisinya digunakan sebagai sinyal yang dianalisis.

```text
                  WEBCAM
                     |
                     v
              PENGAMBILAN FRAME
                     |
                     v
              PILIH METODE TRACKING
                 /          \
                v            v
        TEMPLATE MATCHING  POSE LANDMARKER
          ROI bahu kiri    Landmark bahu
          dan kanan        11 dan 12
                \            /
                 v          v
              POSISI VERTIKAL BAHU
                     |
                     v
              PEMBENTUKAN SINYAL
                     |
                     v
                 DETRENDING
                     |
                     v
              BAND-PASS FILTER
                     |
                     v
               MOVING AVERAGE
                     |
                     v
                PEAK DETECTION
                     |
                     v
             INTERVAL ANTAR-PUNCAK
                     |
                     v
           ESTIMASI NAPAS PER MENIT
```

### Alasan setiap tahap

1. **Pengambilan frame:** webcam digunakan agar gerakan bahu dapat diamati secara langsung, tanpa perlu mengunggah video.
2. **Tracking bahu:** Template Matching dipakai sebagai metode klasik dengan mencocokkan pola ROI bahu pada frame berikutnya. Pose Landmarker dipakai sebagai pembanding karena dapat memberikan koordinat bahu melalui landmark 11 dan 12.
3. **Pembentukan sinyal:** posisi vertikal bahu kiri dan kanan digabungkan menjadi nilai yang mewakili gerakan bahu. Nilai ini dicatat sepanjang waktu untuk membentuk sinyal.
4. **Detrending:** digunakan untuk mengurangi perubahan posisi tubuh yang berlangsung perlahan agar tidak terlalu mengganggu pola sinyal.
5. **Band-pass filter:** digunakan untuk mempertahankan komponen frekuensi yang diasumsikan berkaitan dengan pernapasan dan mengurangi komponen di luar rentang tersebut.
6. **Moving Average:** digunakan untuk menghaluskan fluktuasi kecil pada sinyal.
7. **Peak detection:** puncak yang terdeteksi digunakan untuk memperkirakan satu siklus pernapasan. Jarak waktu antar-puncak kemudian dipakai untuk menghitung laju napas.

## Parameter Penting

| Parameter | Nilai / Pengaturan |
|---|---|
| Area pengamatan | Bahu kiri dan kanan |
| Metode klasik | Template Matching pada dua ROI |
| Metode pose | MediaPipe Pose Landmarker |
| Landmark pose | 11 dan 12 |
| Jendela grafik/pengamatan | 30 detik |
| Detrending | Moving average tren sekitar 5 detik |
| Band-pass filter | 0,1–0,7 Hz |
| Smoothing | Moving Average, hingga 3 sampel |
| Estimasi laju napas | Berdasarkan interval antar-puncak |

## Hasil Pengujian

Pengujian dilakukan pada tiga kondisi pernapasan. Hasil aplikasi dibandingkan dengan hitungan manual.

| No. | Kondisi | Metode | Manual (napas/menit) | Aplikasi (napas/menit) | Siklus terdeteksi | Kualitas sinyal |
|---:|---|---|---:|---:|---:|---|
| 1 | Normal | Template Matching | 16 | 14 | 8 | Sedang |
| 2 | Normal | Pose Landmarker | 16 | 14 | 8 | Sedang |
| 3 | Lambat | Template Matching | 12 | 10 | 6 | Sedang |
| 4 | Lambat | Pose Landmarker | 12 | 7 | 6 | Sedang |
| 5 | Lebih cepat | Template Matching | 26 | 25 | 13 | Sedang |
| 6 | Lebih cepat | Pose Landmarker | 26 | 23 | 11 | Sedang |

Galat dihitung dengan rumus:

E = |RR_aplikasi - RR_manual|

Keterangan:
- E = Nilai error (napas/menit).
- RR_aplikasi = Laju pernapasan hasil estimasi aplikasi.
- RR_manual = Laju pernapasan hasil penghitungan manual.

| Metode | Galat normal | Galat lambat | Galat lebih cepat | MAE |
|---|---:|---:|---:|---:|
| Template Matching | 2 | 2 | 1 | 1,67 napas/menit |
| Pose Landmarker | 2 | 5 | 3 | 3,33 napas/menit |

MAE merupakan rata-rata galat absolut dari tiga kondisi pengujian.

## Analisis dan Kesimpulan

### Metode tracking

Pada pengujian ini, Template Matching memperoleh MAE sebesar **1,67 napas/menit**, sedangkan Pose Landmarker memperoleh MAE sebesar **3,33 napas/menit**. Jadi, berdasarkan data percobaan yang tersedia, hasil Template Matching lebih dekat dengan hitungan manual. Kesimpulan ini masih terbatas pada pengujian yang dilakukan dan belum bisa dianggap berlaku untuk semua pengguna atau kondisi.

### Preprocessing

Dari grafik aplikasi, sinyal setelah filtering dan smoothing terlihat lebih halus dibandingkan sinyal setelah detrending. Karena belum ada pengujian angka BPM secara terpisah untuk setiap tahap preprocessing, belum dapat dipastikan bahwa kombinasi tersebut merupakan preprocessing paling akurat. Untuk saat ini, kombinasi detrending, band-pass filter, dan moving average merupakan konfigurasi yang digunakan; pengaruhnya terhadap akurasi masih perlu diuji lebih lanjut.

## Keterbatasan

- Gerakan tubuh selain pernapasan dapat ikut mengubah posisi bahu dan memengaruhi sinyal.
- Template Matching bergantung pada pemilihan ROI dan kemiripan pola gambar. Perubahan posisi atau pencahayaan dapat membuat tracking kehilangan area yang dicari.
- Pose Landmarker bergantung pada keberhasilan model mendeteksi kedua bahu. Bahu yang tertutup atau tidak terlihat jelas dapat menurunkan kualitas deteksi.
- Gerakan bahu setiap orang tidak selalu sama, sehingga hasil estimasi dapat berbeda.
- Pengujian yang tersedia baru mencakup tiga kondisi dengan satu rangkaian pengukuran per kondisi. Pengujian berulang dan variasi pengguna masih diperlukan.
- Aplikasi ini merupakan proyek pembelajaran, bukan alat diagnosis atau pemantauan medis.

## Penggunaan AI

AI digunakan sebagai alat bantu dalam proses implementasi teknis, meliputi pembuatan dan perbaikan kode HTML, CSS, dan JavaScript; integrasi webcam; implementasi Template Matching dan MediaPipe Pose Landmarker; pembuatan grafik; pemrosesan sinyal dan estimasi laju pernapasan; debugging; serta penyusunan dokumentasi.

Rancangan arsitektur pipeline mencakup pemilihan area bahu sebagai objek pengamatan, penggunaan dua metode tracking sebagai pembanding, pembentukan sinyal berdasarkan perubahan posisi bahu, urutan tahapan preprocessing, serta pertimbangan penggunaan setiap tahap. Rancangan tersebut juga dipelajari dan ditinjau kembali agar setiap proses dapat dipahami dan dijelaskan saat evaluasi.

## Privasi

Pemrosesan webcam dilakukan di browser pengguna. Aplikasi tidak dirancang untuk menyimpan atau mengunggah rekaman video pengguna. Kamera hanya diakses setelah pengguna memberikan izin melalui browser.
