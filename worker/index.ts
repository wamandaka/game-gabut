/**
 * Entrypoint Worker untuk Cloudflare.
 *
 * Mengapa berkas ini ada: proyek Cloudflare dibuat dari template "Hello World",
 * sehingga tanpa entry point eksplisit permintaan bisa dilayani oleh skrip
 * template itu. Dengan `main` di `wrangler.jsonc` menunjuk ke berkas ini,
 * yang berjalan adalah Worker yang menyajikan aset aplikasi.
 *
 * Aset dilayani oleh binding `ASSETS` (lihat `assets.binding` di wrangler.jsonc).
 * Untuk rute yang tidak cocok dengan berkas statis, `not_found_handling:
 * "single-page-application"` mengembalikan `index.html` sehingga client-side
 * routing (React Router) tetap berfungsi.
 */

interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    // Seluruh beban kerja adalah aset statis + fallback SPA.
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;

interface ExportedHandler<T> {
  fetch(request: Request, env: T): Response | Promise<Response>;
}
