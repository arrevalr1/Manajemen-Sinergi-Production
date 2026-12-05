# Sinergi Ops — backend dan autentikasi

- [x] Temukan snapshot Vite dan inspeksi template Payload.
- [x] Pilih autentikasi Payload email/password terpisah dari Admin CMS.
- [x] Tambahkan koleksi Users, Orders, Projects, Assets, AssetRequests, dan pengaturan.
- [x] Migrasikan wireframe tanpa fixture sebagai fallback penyimpanan.
- [x] Implementasikan registrasi, login, logout, sesi HTTP-only, dan aktivasi akun.
- [x] Validasi akses dan aturan operasional pada server/koleksi.
- [x] Uji tipe, autentikasi, akses, dan penyimpanan permanen.
- [x] **Verify production delivery**: `figma make verify-deploy` berhasil; `/` dan `/_not-found` statis, endpoint auth/data dan rute platform request-time. Seluruh view publik, CMS, endpoint terkait, serta 20 halaman hash diperiksa tanpa error runtime setelah refresh runtime schema. Perubahan profil akun uji terlihat setelah reload dan pembacaan CLI terpisah; data privat tidak dicache publik. Verifikasi ini tidak memublikasikan situs.

## Hasil pemeriksaan

- TypeScript, formatter, dan 27 assertion domain/guard/role/intent penyimpanan lulus.
- Registrasi, akun awal nonaktif, login setelah aktivasi, sesi HTTP-only, pembaruan profil permanen, akses ditolak, navigasi mobile, dan pencabutan sesi logout diuji di browser terhadap backend nyata.
- Akun uji dinonaktifkan kembali dan diverifikasi melalui CLI; tidak ada record order/proyek/aset uji yang ditambahkan.
- Halaman UI dan CSV diuji dengan fixture browser terisolasi, bukan fallback database.
- Rute publik `/` 200, keadaan tidak ditemukan 404, CMS tanpa server error; REST koleksi privat 403 tanpa sesi, mutasi app tanpa sesi 401, metode GET auth 405 sesuai kontrak.
- Cache HMR schema CMS sempat tertinggal; refresh runtime terkelola memulihkannya. Tidak mengubah file rute Payload terkelola secara manual.
- Pengujian transaksi order/proyek/inventaris dengan data perusahaan dan kedua sesi CMS/app milik pengelola tetap merupakan checklist penerimaan setelah akun organisasi disiapkan.

## Model dan transisi

Perubahan additive pada backend baru: koleksi bawaan Admins/Media/Posts/Folders/Tags dipertahankan. Data contoh Vite merupakan fixture dalam memori, bukan dokumen pengguna. Tidak mengubahnya otomatis menjadi transaksi nyata atau akun dengan password bersama. Koleksi operasional awal kosong dan menampilkan empty state.

Relasi proyek → order/koordinator, pengajuan → proyek/aset menggunakan ID Payload bertipe string sebagaimana tipe generated. Pembayaran, revisi, dan rincian pengembalian melekat pada record operasional. Navigasi/teks UI tetap di kode. Tidak ada seed akun/password, reset database publik, maupun pemberian Admin otomatis ke pendaftar pertama.

`/` adalah shell statis dengan navigasi hash yang dipertahankan. Data privat dibaca segar melalui server dengan autentikasi; tidak masuk cache publik. Endpoint autentikasi dan data operasional bersifat request-time. Halaman Admin tetap dikelola Payload.
