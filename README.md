# PERT Project Analysis Tool (web / GitHub Pages)

Aplikasi web statis (HTML + CSS + JavaScript murni, tanpa backend, tanpa build). Data proyek disimpan di `localStorage` browser yang dipakai.

## Deploy ke GitHub Pages
1. Buat repository baru di GitHub (mis. `pert-tool`), upload semua isi folder ini (`index.html`, `css/`, `js/`, `tests/`, `icons/`, `.nojekyll`).
2. Settings → Pages → Source: **Deploy from a branch** → Branch: `main` / folder `/ (root)` → Save.
3. Tunggu ±1 menit, buka `https://<username>.github.io/pert-tool/`.

## Pindah data antar device
Data tersimpan per browser/device. Untuk memindahkan: **Export JSON** di device lama, lalu **Import JSON** di device baru (atau pakai Import/Export CSV untuk aktivitas).

## Tes
`node tests/run-tests.js`
