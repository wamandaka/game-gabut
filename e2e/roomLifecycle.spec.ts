import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';

/**
 * Skenario end-to-end siklus hidup ruangan:
 * buat ruangan, gabung dengan kode, status siap, tombol mulai,
 * dan penanganan kode yang tidak valid.
 */

async function masukSebagaiTamu(page: Page): Promise<void> {
  await page.goto('/login');
  await page.getByRole('button', { name: /masuk sebagai tamu/i }).click();
  await expect(page.getByRole('heading', { name: /mau main apa/i })).toBeVisible({
    timeout: 30_000,
  });
}

async function bukaKonteks(browser: Browser): Promise<{
  context: BrowserContext;
  page: Page;
}> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await masukSebagaiTamu(page);
  return { context, page };
}

test.describe('siklus hidup ruangan', () => {
  test('kode ruangan tampil dalam format 6 karakter dan dapat disalin', async ({ browser }) => {
    const { context, page } = await bukaKonteks(browser);
    try {
      await page.getByRole('button', { name: /uno/i }).click();
      await page.getByRole('button', { name: /buat ruangan uno/i }).click();

      await expect(page.getByText(/kode ruangan/i)).toBeVisible({ timeout: 30_000 });

      const kode = (await page.locator('.mono-code').first().innerText()).trim();
      expect(kode).toHaveLength(6);
      expect(kode).toMatch(/^[A-Z2-9]{6}$/);

      // Tombol salin tersedia dan memberi umpan balik.
      await page.getByRole('button', { name: /salin kode/i }).first().click();
      await expect(page.getByText(/tersalin/i).first()).toBeVisible();
    } finally {
      await context.close();
    }
  });

  test('bergabung dengan kode yang tidak valid menampilkan pesan error yang jelas', async ({
    browser,
  }) => {
    const { context, page } = await bukaKonteks(browser);
    try {
      await page.getByRole('button', { name: /catur/i }).click();
      await page.getByLabel(/kode ruangan/i).fill('ZZZZ99');
      await page.getByRole('button', { name: /gabung ruangan/i }).click();

      // Kode tidak ditemukan -> pesan 'room-not-found' yang ramah.
      await expect(
        page.getByText(/kode ruangan tidak ditemukan/i).first(),
      ).toBeVisible({ timeout: 30_000 });
    } finally {
      await context.close();
    }
  });

  test('format kode yang salah ditolak sebelum menghubungi server', async ({ browser }) => {
    const { context, page } = await bukaKonteks(browser);
    try {
      await page.getByRole('button', { name: /catur/i }).click();
      const tombol = page.getByRole('button', { name: /gabung ruangan/i });

      // Tombol tetap nonaktif untuk kode yang terlalu pendek.
      await page.getByLabel(/kode ruangan/i).fill('AB1');
      await expect(tombol).toBeDisabled();

      await page.getByLabel(/kode ruangan/i).fill('ABCD23');
      await expect(tombol).toBeEnabled();
    } finally {
      await context.close();
    }
  });

  test('tombol mulai hanya aktif untuk host dan saat semua pemain siap', async ({ browser }) => {
    const host = await bukaKonteks(browser);
    const tamu = await bukaKonteks(browser);

    try {
      await host.page.getByRole('button', { name: /cari/i }).click().catch(() => undefined);
      await host.page.getByRole('button', { name: /^catur$/i }).click();
      await host.page.getByRole('button', { name: /buat ruangan catur/i }).click();
      await expect(host.page.getByText(/kode ruangan/i)).toBeVisible({ timeout: 30_000 });

      const kode = (await host.page.locator('.mono-code').first().innerText()).trim();

      await tamu.page.getByRole('button', { name: /^catur$/i }).click();
      await tamu.page.getByLabel(/kode ruangan/i).fill(kode);
      await tamu.page.getByRole('button', { name: /gabung ruangan/i }).click();
      await expect(tamu.page.getByText(/kode ruangan/i)).toBeVisible({ timeout: 30_000 });

      // Belum semua siap -> tombol mulai nonaktif di kedua klien.
      await expect(host.page.getByRole('button', { name: /mulai permainan/i })).toBeDisabled();
      await expect(tamu.page.getByRole('button', { name: /mulai permainan/i })).toBeDisabled();

      // Bukan host -> selalu nonaktif, walau sudah siap.
      await tamu.page.getByRole('button', { name: /saya siap/i }).click();
      await expect(tamu.page.getByRole('button', { name: /mulai permainan/i })).toBeDisabled();
      await expect(tamu.page.getByText(/hanya host/i).first()).toBeVisible();

      // Setelah semua siap, hanya host yang bisa mulai.
      await host.page.getByRole('button', { name: /saya siap/i }).click();
      await expect(host.page.getByRole('button', { name: /mulai permainan/i })).toBeEnabled({
        timeout: 30_000,
      });
    } finally {
      await host.context.close();
      await tamu.context.close();
    }
  });

  test('daftar pemain menampilkan status siap dan penanda host', async ({ browser }) => {
    const host = await bukaKonteks(browser);
    const tamu = await bukaKonteks(browser);

    try {
      await host.page.getByRole('button', { name: /^ular tangga$/i }).click();
      await host.page.getByRole('button', { name: /buat ruangan ular tangga/i }).click();
      await expect(host.page.getByText(/kode ruangan/i)).toBeVisible({ timeout: 30_000 });

      const kode = (await host.page.locator('.mono-code').first().innerText()).trim();

      await tamu.page.getByRole('button', { name: /^ular tangga$/i }).click();
      await tamu.page.getByLabel(/kode ruangan/i).fill(kode);
      await tamu.page.getByRole('button', { name: /gabung ruangan/i }).click();

      // Host ditandai dan kedua pemain muncul di daftar.
      await expect(host.page.getByText(/host/i).first()).toBeVisible({ timeout: 30_000 });
      await expect(host.page.getByText(/2\/4 pemain/i)).toBeVisible({ timeout: 30_000 });

      // Status siap berubah saat ditekan.
      await host.page.getByRole('button', { name: /saya siap/i }).click();
      await expect(host.page.getByRole('button', { name: /batalkan siap/i })).toBeVisible();
    } finally {
      await host.context.close();
      await tamu.context.close();
    }
  });

  test('empat permainan dapat dipilih dan menghasilkan ruangan dengan jenis yang benar', async ({
    browser,
  }) => {
    const { context, page } = await bukaKonteks(browser);
    try {
      const daftar: Array<[string, RegExp]> = [
        ['Catur', /buat ruangan catur/i],
        ['Ular Tangga', /buat ruangan ular tangga/i],
        ['UNO', /buat ruangan uno/i],
        ['Find the Impostor', /buat ruangan find the impostor/i],
      ];

      for (const [judul, tombol] of daftar) {
        await page.goto('/');
        await page.getByRole('button', { name: new RegExp(`^${judul}$`, 'i') }).click();
        await page.getByRole('button', { name: tombol }).click();
        await expect(page.getByText(/kode ruangan/i)).toBeVisible({ timeout: 30_000 });
        await expect(page.getByRole('heading', { name: new RegExp(judul, 'i') }).first()).toBeVisible();
      }
    } finally {
      await context.close();
    }
  });
});
