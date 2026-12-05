# Sinergi Ops — database dan akun nyata

Backend terhubung menggunakan **Payload terkelola Figma**, bukan Supabase/Firebase. Frontend lama telah dipindahkan dari Vite ke Next.js; wireframe grayscale dan navigasi hash dipertahankan. Koleksi Admins dan Media bawaan serta integrasi platform tidak diganti.

## Mulai menggunakan akun

1. Pilih **Daftar akun**, isi nama, email, dan kata sandi 10–128 karakter beserta konfirmasi.
2. Akun tersimpan sebagai **Koordinator, belum aktif**. Pendaftar tidak dapat memilih sendiri Admin/Pimpinan.
3. Untuk akun pertama, editor Figma membuka CMS `/admin/collections/users`, menetapkan **Admin** dan mencentang **Akun aktif**. Ini memerlukan akses CMS Figma yang sudah ada—bukan akun aplikasi.
4. Masuk melalui halaman utama dengan email/kata sandi. Admin aplikasi kemudian dapat mengaktifkan akun lain dan menetapkan peran melalui menu **Pengguna**.
5. Keluar mengakhiri sesi aplikasi saja. Data tidak terhapus saat keluar atau refresh.

Sesi menggunakan autentikasi dan penyimpanan password native Payload, bukan hashing buatan sendiri. Cookie `app-session` adalah HTTP-only, Secure, SameSite=None, Partitioned; tidak ada token dalam localStorage. Masa sesi dua jam. Endpoint refresh tersedia melalui operasi native Payload. Login dibatasi lima percobaan gagal sebelum penguncian sementara.

Tidak ada akun/password demo aktif, pendaftaran Admin otomatis, atau password bersama. Registrasi belum mengirim email verifikasi, reset password, atau undangan; layanan email eksternal belum diminta/dikonfigurasi.

## Penyimpanan

| Koleksi/global | Isi |
| --- | --- |
| `users` | Akun email/password, nama, peran, aktivasi |
| `orders` | Informasi order, versi efektif/revisi, keputusan, pembayaran |
| `projects` | Relasi order/koordinator, status, daftar tugas |
| `assets` | Jenis barang, kategori, jumlah baik/rusak/hilang, status aktif |
| `asset-requests` | Relasi proyek/aset, periode, status, rincian pengembalian |
| `organization` | Identitas organisasi |

Semua relasi memakai ID string asli Payload. Saldo/progres/ketersediaan dihitung, bukan disalin ke field yang bisa diedit. Data demo lama adalah fixture dalam memori, bukan transaksi perusahaan; tidak otomatis dimasukkan sebagai data nyata. Database operasional menampilkan keadaan kosong sampai diisi pengguna yang berwenang.

## Akses dan integritas

- Akses app terpisah dari CMS/Figma. Login app tidak memberi akses `/admin`.
- Admin mengelola order, pembayaran, proyek, inventaris, dan peminjaman.
- Pimpinan membaca seluruh operasional/keuangan serta memutuskan order/revisi.
- Koordinator hanya menerima proyek/pinjaman sendiri dan ringkasan operasional order tanpa nilai, pembayaran, kontak, atau riwayat persetujuan.
- Akses dicek lagi di server dan koleksi; bukan hanya menyembunyikan menu.
- Semua penulisan app di-allowlist. Versi `updatedAt` diperiksa untuk menghindari penimpaan data lama.
- Persetujuan, pembayaran append-only, relasi koordinator aktif, satu proyek per order, penyelesaian tugas, periode, stok, dan pengembalian divalidasi pada boundary koleksi.
- Pengajuan aset/reservasi/penyerahan/pengembalian memerlukan transaksi database; bila transaksi tidak tersedia, operasi terkait ditolak tanpa melanjutkan perubahan. Update stok bersamaan menyentuh record aset dengan urutan stabil. Pembuatan pengajuan mengunci proyek/order agar tidak bertabrakan dengan penyelesaian proyek atau revisi periode.
- Tidak ada tombol reset database; aset dinonaktifkan dan pengguna dinonaktifkan, bukan dihapus.

## Freshness dan rendering

`/` adalah shell statis. Halaman modul menggunakan hash (`/#orders`, `/#projects`, dan seterusnya), bukan rute server duplikat. `/ops-api/auth` dan `/ops-api/workspace` adalah endpoint request-time. Data privat memakai `Cache-Control: private, no-store`, disegarkan setelah setiap penulisan dan ketika jendela kembali fokus. Backend tidak memakai cache publik untuk data pengguna.

## Verifikasi

```sh
pnpm exec tsc --noEmit
node tests/ops-domain.mjs
figma make verify-deploy
```

### Bukti pengujian

- TypeScript dan 27 assertion domain/guard server/akses/intent penyimpanan lulus.
- Uji browser nyata: registrasi tersimpan, status awal Koordinator nonaktif, aktivasi terkontrol, login, cookie HTTP-only, sesi setelah refresh, pembaruan profil yang dibaca ulang lewat CLI, penolakan akses, tampilan mobile, logout dan pencabutan sesi.
- Akun verifikasi dibuat dengan password acak yang tidak disimpan di source, lalu dinonaktifkan kembali. Satu record bernama **Verifikasi APSI — akun uji nonaktif** tetap ada; tidak ada transaksi order/proyek/aset uji yang dimasukkan ke database.
- 20 halaman hash wireframe diperiksa di browser menggunakan fixture terisolasi khusus pengujian, termasuk intent tombol pengajuan order dan unduhan CSV. Fixture ini bukan fallback aplikasi/database.
- Endpoint privat diperiksa tanpa sesi. Pengujian transaksi order/proyek/inventaris lintas peran dengan data perusahaan nyata masih perlu dilakukan setelah pengelola mengaktifkan akun organisasi.
- `figma make verify-deploy` memverifikasi build dan tabel rute; ini **bukan** publikasi situs.

Checklist produksi dicatat di `plans/backend-migration.md`. Aturan bisnis tetap usulan akademik APSI yang perlu dikonfirmasi perusahaan; wireframe belum disetujui sebagai high-fidelity.
