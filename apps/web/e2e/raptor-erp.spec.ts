import { test, expect } from '@playwright/test';

const BASE = (process.env.E2E_BASE_URL || 'https://ibrahimkorkut.github.io/raptor-erp').replace(/\/$/, '');

test.describe('RAPTOR ERP — Full 24-Module E2E Verification', () => {
  test('01. Auth, Overview KPIs, Dark Mode, Language & ⌘K T-Code Palette', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('raptor_tour_done_v1', 'true'));
    const errors: string[] = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

    await page.goto(`${BASE}/login/`);
    await page.getByRole('button', { name: /Uludağ Otomotiv/i }).click();
    await page.locator('button[type="submit"]').click();
    await page.waitForURL('**/overview/**');

    await expect(page.getByText('3.476.000')).toBeVisible();
    await expect(page.getByRole('button', { name: /Widget Özelleştir/i })).toBeVisible();

    // Dark Mode toggle
    await page.locator('button[title="Toggle light/dark mode"]').click();
    await expect(page.locator('html')).toHaveClass(/dark/);
    await page.locator('button[title="Toggle light/dark mode"]').click();

    // Language toggle TR -> EN -> TR
    await page.locator('button[title="Toggle language (TR/EN)"]').click();
    await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
    await page.locator('button[title="Toggle language (TR/EN)"]').click();

    // ⌘K Command Palette -> POS01
    await page.getByRole('button', { name: /Search T-Code/i }).click();
    await page.getByText(/RAPTOR Global Search/).waitFor();
    await page.getByRole('button', { name: /POS01/i }).click();
    await page.waitForURL('**/pos/**');

    expect(errors).toEqual([]);
  });

  test('02. Odoo App Launcher & POS Checkout Flow', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('raptor_tour_done_v1', 'true'));
    await page.goto(`${BASE}/login/`);
    await page.getByRole('button', { name: /Uludağ Otomotiv/i }).click();
    await page.locator('button[type="submit"]').click();
    await page.waitForURL('**/overview/**');

    // App Launcher
    await page.locator('aside a[href*="/apps"]').click();
    await page.waitForURL('**/apps/**');
    await expect(page.locator('main a')).toHaveCount(28);
    await page.getByPlaceholder('Uygulama ara...').fill('Studio 2.0');
    await expect(page.locator('main a')).toHaveCount(1);

    // POS Terminal
    await page.locator('aside a[href*="/pos"]').click();
    await page.waitForURL('**/pos/**');
    await page.getByRole('button', { name: /BRK-401/i }).click();
    await page.getByRole('button', { name: /Nakit/i }).click();
    await page.getByRole('button', { name: /Tahsilatı Tamamla/i }).click();
    await expect(page.getByText(/genel toplam kadar veya daha fazla/i).first()).toBeVisible();
    await expect(page.getByText(/POS Fişi/i)).toHaveCount(0);
    await page.locator('input[placeholder*="Alınan tutar"]').fill('500');
    await page.getByRole('button', { name: /Tahsilatı Tamamla/i }).click();
    await expect(page.getByText(/POS Fişi/i)).toBeVisible();
    await expect(page.getByText(/Alınan Tutar/i)).toBeVisible();
  });

  test('03. Core ERP Modules + Odoo Chatter + Documents E-Sign + Quality + Studio', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('raptor_tour_done_v1', 'true'));
    const errors: string[] = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

    await page.goto(`${BASE}/login/`);
    await page.getByRole('button', { name: /Uludağ Otomotiv/i }).click();
    await page.locator('button[type="submit"]').click();
    await page.waitForURL('**/overview/**');

    // Finance + Chatter
    await page.locator('aside a[href*="/finance"]').click();
    await expect(page.getByText('ULD2026000101')).toBeVisible();
    await page.getByRole('button', { name: /Chatter/i }).click();
    await page.locator('textarea').fill('Playwright E2E Chatter Check');
    await page.getByRole('button', { name: /Gönder/i }).click();
    await expect(page.getByText('Playwright E2E Chatter Check')).toBeVisible();
    await page.locator('div.fixed button').first().click();

    // Sales, Purchasing, Inventory, Manufacturing, CRM, HR, Reports, Integrations
    for (const [href, expected] of [
      ['/sales', 'SO-BOSB-1041'],
      ['/purchasing', 'PO-HAM-2088'],
      ['/inventory', 'BRK-401'],
      ['/manufacturing', 'WO-BOSB-401'],
      ['/quality', 'QC-2601'],
      ['/maintenance', 'MNT-101'],
      ['/projects', '3D CAD Kalıp Akış Simülasyonu'],
      ['/helpdesk', 'HD-BOSB01'],
      ['/documents', '2027 Marmara OEM Çerçeve Tedarik Sözleşmesi'],
      ['/crm', 'EV Batarya Muhafaza'],
      ['/hr', 'EMP-101'],
      ['/reports', 'Toplam Satış'],
      ['/integrations', 'USD / TRY'],
    ] as const) {
      await page.locator(`aside a[href*="${href}"]`).click();
      await expect(page.getByText(expected).first()).toBeVisible();
    }

    // Settings -> Odoo Studio
    await page.locator('aside a[href*="/settings"]').click();
    await page.getByRole('button', { name: 'Odoo Studio' }).click();
    await page.getByPlaceholder('x_alan_kodu').fill('x_e2e_flag');
    await page.getByPlaceholder('Görünür Etiket').fill('E2E Alanı');
    await page.getByRole('button', { name: 'Özel Alan Ekle' }).click();
    await expect(page.getByText('x_e2e_flag')).toBeVisible();
    await page.getByRole('button', { name: 'Test' }).first().click();
    await expect(page.getByText(/Test edildi/i).first()).toBeVisible();

    // Documents e-sign persists after reload
    await page.locator('aside a[href*="/documents"]').click();
    await page.getByRole('button', { name: /Dijital İmzala/i }).first().click();
    await page.waitForTimeout(250);
    await page.reload();
    await expect(page.getByText(/İmzalandı/i)).toHaveCount(2);

    // Finance invoice posts to Trial Balance (120 Alıcılar)
    await page.locator('aside a[href*="/finance"]').click();
    await page.getByRole('button', { name: /Yeni Fatura/i }).click();
    await page.getByPlaceholder('Cari Ünvanı').fill('TestSprite Cari');
    await page.locator('form input[type="number"]').first().fill('1000');
    await page.getByRole('button', { name: /Fatura Kes/i }).click();
    await page.getByRole('button', { name: /Mizan Raporu/i }).click();
    await expect(page.getByText(/Toplam \(Mizan Dengesi\)/i)).toBeVisible();
    await expect(page.getByText(/1\.741\.200|1,741,200/).first()).toBeVisible();

    // Purchasing PO receive posts to stock movements
    await page.locator('aside a[href*="/purchasing"]').click();
    await page.getByRole('button', { name: /Mal Kabul/i }).first().click();
    await page.locator('aside a[href*="/inventory"]').click();
    await page.getByRole('button', { name: /Hareket Defteri/i }).click();
    await expect(page.getByText('PO-HAM-2088')).toBeVisible();

    // Manufacturing work order completion posts finished goods to movements
    await page.locator('aside a[href*="/manufacturing"]').click();
    await page.getByRole('button', { name: /Tamamla/i }).first().click();
    await page.locator('aside a[href*="/inventory"]').click();
    await page.getByRole('button', { name: /Hareket Defteri/i }).click();
    await expect(page.getByText('LOT-26-BRK41')).toBeVisible();

    expect(errors).toEqual([]);
  });

  test('04. Multi-Tenant Data Isolation (Uludag vs IpekYolu)', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('raptor_tour_done_v1', 'true'));
    await page.goto(`${BASE}/login/`);
    await page.getByRole('button', { name: /İpekYolu Tekstil/i }).click();
    await page.locator('button[type="submit"]').click();
    await page.waitForURL('**/overview/**');

    await page.locator('aside a[href*="/inventory"]').click();
    await expect(page.getByText('KMS-SZN-01')).toBeVisible();
    await expect(page.getByText('BRK-401')).toHaveCount(0);
    await page.getByRole('button', { name: /Hareket Defteri/i }).click();
    await expect(page.getByText('LOT-DOS-18')).toBeVisible();
    await expect(page.getByText('BRK-401')).toHaveCount(0);
    await expect(page.getByText('SAC-37')).toHaveCount(0);
    await expect(page.getByText('BOSB-ANA')).toHaveCount(0);

    await page.locator('aside a[href*="/hr"]').click();
    await expect(page.getByText('Fatma Aksoy')).toBeVisible();
    await expect(page.getByText('Mehmet Aydın')).toHaveCount(0);
    await expect(page.getByText('Ayşe Şahin')).toHaveCount(0);
  });

  test('05. Responsive Layout Check (Mobile 375px & Tablet 768px)', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('raptor_tour_done_v1', 'true'));
    // Mobile 375x812
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(`${BASE}/login/`);
    const submitBtn = page.locator('button[type="submit"]');
    await expect(submitBtn).toBeVisible();
    const submitBox = await submitBtn.boundingBox();
    expect(submitBox).not.toBeNull();
    expect((submitBox!.y + submitBox!.height)).toBeLessThan(812);
    const loginOv = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(loginOv).toBeLessThanOrEqual(0);

    await submitBtn.click();
    await page.waitForURL('**/overview/**');

    // Open & close mobile drawer
    const openBtn = page.getByRole('button', { name: 'Open menu' });
    await expect(openBtn).toBeVisible();
    await openBtn.click();
    const closeBtn = page.getByRole('button', { name: 'Close menu' });
    await expect(closeBtn).toBeVisible();
    await closeBtn.click();

    const routes = ['/overview/', '/pos/', '/finance/', '/sales/', '/crm/', '/integrations/', '/settings/'];
    for (const vp of [
      { width: 375, height: 812 },
      { width: 768, height: 1024 },
    ]) {
      await page.setViewportSize(vp);
      for (const route of routes) {
        await page.goto(`${BASE}${route}`);
        await page.waitForSelector('main');
        const metrics = await page.evaluate(() => {
          const ov = document.documentElement.scrollWidth - window.innerWidth;
          const header = document.querySelector('header');
          const tallControls = header
            ? Array.from(header.querySelectorAll('button, select, span'))
                .filter((el) => el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().height > 38)
                .map((el) => el.textContent?.trim() || el.tagName)
            : [];
          return { ov, tallControls };
        });
        expect(metrics.ov, `${route} overflow at ${vp.width}px`).toBeLessThanOrEqual(0);
        expect(metrics.tallControls, `${route} wrapped header at ${vp.width}px`).toEqual([]);

        if (route === '/pos/' && vp.width === 375) {
          const discountWidth = await page.locator('input[type="number"]').first().evaluate((el) => el.getBoundingClientRect().width);
          expect(discountWidth).toBeLessThanOrEqual(120);
        }
      }
    }
  });

  test('06. First-Login Product Tour (Devam / Atla / Replay) & New Odoo Modules', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

    await page.goto(`${BASE}/login/`);
    await page.evaluate(() => localStorage.removeItem('raptor_tour_done_v1'));
    await page.getByRole('button', { name: /Uludağ Otomotiv/i }).click();
    await page.locator('button[type="submit"]').click();
    await page.waitForURL('**/overview/**');

    // Auto-launch Product Tour on Step 1 / 8
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText(/1 \/ 8/)).toBeVisible();

    // Advance twice with Devam
    await dialog.getByRole('button', { name: /Devam/i }).click();
    await expect(dialog.getByText(/2 \/ 8/)).toBeVisible();
    await dialog.getByRole('button', { name: /Devam/i }).click();
    await expect(dialog.getByText(/3 \/ 8/)).toBeVisible();

    // Skip immediately with Atla
    await dialog.getByRole('button', { name: /Atla/i }).click();
    await expect(dialog).toHaveCount(0);

    // Reload -> tour must NOT reopen automatically
    await page.reload();
    await page.waitForSelector('main');
    await page.waitForTimeout(450);
    await expect(page.getByRole('dialog')).toHaveCount(0);

    // Replay via topbar ? button
    await page.getByRole('button', { name: 'Product Tour' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: /Atla/i }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    // Visit all 6 new Odoo expansion modules
    for (const [href, expected] of [
      ['/discuss', 'bosb-uretim'],
      ['/calendar', 'Marmara OEM Kalıp Revizyon Toplantısı'],
      ['/marketing', '2027 OEM Yedek Parça Kataloğu'],
      ['/repairs', 'RMA-BOSB01'],
      ['/events', 'Bursa Otomotiv & Kalıp Fuarı 2027'],
      ['/ecommerce', 'Bayi Sepeti'],
    ] as const) {
      await page.locator(`aside a[href*="${href}"]`).click();
      await expect(page.getByText(expected).first()).toBeVisible();
    }
    await expect(page.getByPlaceholder('BOSB10')).toHaveValue('BOSB10');

    // HR new Odoo tabs
    await page.locator('aside a[href*="/hr"]').click();
    await page.getByRole('button', { name: /Masraflar/i }).click();
    await expect(page.getByText(/Stuttgart müşteri ziyareti/i)).toBeVisible();
    await page.getByRole('button', { name: /Puantaj/i }).click();
    await expect(page.getByText(/Check-In/i)).toBeVisible();
    await page.getByRole('button', { name: /İşe Alım ATS/i }).click();
    await expect(page.getByText(/Burak Özdemir/i)).toBeVisible();

    // Reports -> Odoo BI Spreadsheet
    await page.locator('aside a[href*="/reports"]').click();
    await page.getByRole('button', { name: /Odoo BI Spreadsheet/i }).click();
    await expect(page.getByText(/Canlı Formül Motoru/i)).toBeVisible();

    expect(errors).toEqual([]);
  });

  test('07. RAPTOR 2.0 — Approvals, Flow, Copilot, Studio, Connect, Industrial, Packs', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('raptor_tour_done_v1', 'true'));
    const errors: string[] = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

    await page.goto(`${BASE}/login/`);
    await page.getByRole('button', { name: /Uludağ Otomotiv/i }).click();
    await page.locator('button[type="submit"]').click();
    await page.waitForURL('**/overview/**');

    for (const route of ['/approvals/', '/flows/', '/studio/', '/connect/', '/industrial/']) {
      await page.goto(`${BASE}${route}`);
      await page.waitForSelector('main');
      await expect(page.locator('main h1, main h2').first()).toBeVisible();
    }

    await page.goto(`${BASE}/flows/`);
    await expect(page.getByRole('button', { name: /Test Çalıştır/i }).first()).toBeVisible();

    await page.goto(`${BASE}/studio/`);
    await expect(page.getByText('x_kalip_bakim_karti').first()).toBeVisible();

    await page.goto(`${BASE}/industrial/`);
    await expect(page.getByText(/BOSB-PRES-01/).first()).toBeVisible();

    await page.goto(`${BASE}/overview/`);
    await page.waitForSelector('main');
    await page.keyboard.press('Control+j');
    await expect(page.getByRole('dialog', { name: 'RAPTOR Copilot' }).or(page.locator('[aria-label="RAPTOR Copilot"]')).first()).toBeVisible();

    await page.goto(`${BASE}/settings/`);
    await page.getByRole('button', { name: /Sektör Paketleri/i }).click();
    await expect(page.getByText('Otomotiv Yan Sanayi (IATF 16949)').first()).toBeVisible();

    expect(errors).toEqual([]);
  });
});
