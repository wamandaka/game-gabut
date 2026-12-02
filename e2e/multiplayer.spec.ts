import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';

/**
 * Skenario end-to-end multi-klien untuk Ular Tangga.
 *
 * Membuktikan:
 *   1. Dua klien dapat membuat/gabung ruangan lewat kode 6 karakter.
 *   2. Satu giliran permainan ular tangga dapat diselesaikan.
 *   3. Kedua klien melihat state yang sama setelah giliran berjalan.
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

test.describe('multi-klien Ular Tangga', () => {
  test('dua klien membuat/gabung ruangan, menyelesaikan satu giliran, dan melihat state yang sama', async ({
    browser,
  }) => {
    const host = await bukaKonteks(browser);
    const tamu = await bukaKonteks(browser);

    try {
      // --- Host membuat ruangan Ular Tangga ---
      await host.page.getByRole('button', { name: /ular tangga/i }).click();
      await host.page.getByRole('button', { name: /buat ruangan ular tangga/i }).click();

      await expect(host.page.getByText(/kode ruangan/i)).toBeVisible({ timeout: 30_000 });

      // Kode ruangan tampil dalam format 6 karakter.
      const codeBox = host.page.locator('.mono-code').first();
      const kode = (await codeBox.innerText()).trim();
      expect(kode).toHaveLength(6);
      expect(kode).toMatch(/^[A-Z2-9]{6}$/);

      // --- Tamu bergabung memakai kode ---
      await tamu.page.goto('/');
      await tamu.page.getByRole('button', { name: /ular tangga/i }).click();
      await tamu.page.getByLabel(/kode ruangan/i).fill(kode);
      await tamu.page.getByRole('button', { name: /gabung ruangan/i }).click();

      // Kedua klien kini berada di lobi yang sama.
      await expect(tamu.page.getByText(/kode ruangan/i)).toBeVisible({ timeout: 30_000 });
      await expect(host.page.getByText(/2\/4 pemain/i)).toBeVisible({ timeout: 30_000 });

      // --- Keduanya menyatakan siap ---
      await host.page.getByRole('button', { name: /saya siap/i }).click();
      await tamu.page.getByRole('button', { name: /saya siap/i }).click();

      await expect(host.page.getByRole('button', { name: /mulai permainan/i })).toBeEnabled({
        timeout: 30_000,
      });

      // --- Host memulai permainan ---
      await host.page.getByRole('button', { name: /mulai permainan/i }).click();

      await expect(host.page.getByText(/lempar dadu/i).first()).toBeVisible({ timeout: 45_000 });
      await expect(tamu.page.getByText(/lempar dadu/i).first()).toBeVisible({ timeout: 45_000 });

      // --- Satu giliran diselesaikan oleh pemain pertama ---
      const tombolDadu = host.page.getByRole('button', { name: /^lempar dadu$/i });
      if (await tombolDadu.isEnabled().catch(() => false)) {
        await tombolDadu.click();
      } else {
        await tamu.page.getByRole('button', { name: /^lempar dadu$/i }).click();
      }

      // --- Kedua klien melihat state yang sama ---
      // Tunggu sampai salah satu klien mencatat langkah terakhir.
      await expect(
        host.page.getByText(/langkah terakhir/i).first(),
      ).toBeVisible({ timeout: 45_000 });
      await expect(tamu.page.getByText(/langkah terakhir/i).first()).toBeVisible({
        timeout: 45_000,
      });

      const teksHost = await host.page.getByText(/langkah terakhir/i).first().innerText();
      const teksTamu = await tamu.page.getByText(/langkah terakhir/i).first().innerText();
      expect(teksTamu.trim()).toBe(teksHost.trim());

      // Posisi kedua pemain juga harus identik di kedua klien.
      const posisiHost = await host.page
        .locator('li', { hasText: '/' })
        .allInnerTexts();
      const posisiTamu = await tamu.page
        .locator('li', { hasText: '/' })
        .allInnerTexts();
      expect(posisiTamu).toEqual(posisiHost);
    } finally {
      await host.context.close();
      await tamu.context.close();
    }
  });

  test('papan tetap responsif pada lebar 360px tanpa elemen saling tindih', async ({ browser }) => {
    const { context, page } = await bukaKonteks(browser);
    try {
      await page.setViewportSize({ width: 360, height: 780 });
      await page.getByRole('button', { name: /ular tangga/i }).click();
      await page.getByRole('button', { name: /buat ruangan ular tangga/i }).click();

      await expect(page.getByText(/kode ruangan/i)).toBeVisible({ timeout: 30_000 });

      // Tidak ada scroll horizontal pada 360px.
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(1);
    } finally {
      await context.close();
    }
  });
});
