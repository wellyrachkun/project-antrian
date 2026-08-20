# Project Antrian

Aplikasi React/Next.js untuk generate nomor antrian Joy Phone.

## Jalankan Lokal

```bash
npm run dev
```

Halaman:

- `/` form pelanggan untuk ambil nomor antrian.
- `/display` layar current antrian.
- `/admin` dashboard admin untuk memanggil antrian berikutnya.

Data antrian disimpan di SQLite lokal: `data/antrian.sqlite`.

## Integrasi Wilayah

Autocomplete Kabupaten/Kecamatan/Desa memakai endpoint internal `/api/wilayah/search` dan `/api/wilayah/{kabupaten|kecamatan|desa}`. Jika `WEB_SEMICOMERCE_API_URL` diisi, endpoint ini akan proxy ke API Rails `web_semicomerce`:

```bash
WEB_SEMICOMERCE_API_URL=http://localhost:3000
WEB_SEMICOMERCE_API_KEY=isi_api_key_dari_settings_web_semicomerce
```

Jika sudah punya access token langsung, isi `WEB_SEMICOMERCE_API_TOKEN` sebagai pengganti `WEB_SEMICOMERCE_API_KEY`.

Jika env belum diisi atau backend belum jalan, aplikasi memakai fallback data Bali kecil agar tetap bisa dites lokal.
