import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { installAuditApi } from './audit-api.cjs';

const technicalCopy =
  /\b(?:WIP|Backlog|DoD|Nagging|DONE|Default Seguro|Soft|Tech|Armor)\b|TANDA\s*#/i;
const rules = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-29T09:00:00'));
  await page.route('https://api.open-meteo.com/**', (route) => route.abort());
  await page.route('https://get.geojs.io/**', (route) => route.abort());
  await installAuditApi(page);
});

async function audit(page: Page, screen: string) {
  await test.step(`audit:${screen}`, async () => {
    const body = page.locator('body');
    await expect(page.locator('html')).toHaveAttribute('lang', 'es');
    await expect(page.locator('html')).toHaveCSS(
      'color-scheme',
      test.info().project.use.colorScheme!
    );
    await expect(body).not.toContainText(technicalCopy, { useInnerText: true });

    const overflows = await page.evaluate(() => {
      const viewportOverflow = document.documentElement.scrollWidth - innerWidth;
      const scrollViewOverflows = Array.from(document.querySelectorAll<HTMLElement>('*'))
        .filter(
          (element) =>
            element.clientWidth > 0 && /auto|scroll/.test(getComputedStyle(element).overflowX)
        )
        .map((element) => element.scrollWidth - element.clientWidth);
      return Math.max(viewportOverflow, ...scrollViewOverflows);
    });
    expect.soft(overflows, `Desbordamiento horizontal en ${screen}`).toBeLessThanOrEqual(0);

    await page.screenshot({
      path: test.info().outputPath(`${screen}.png`),
      animations: 'disabled',
      fullPage: true,
    });

    const result = await new AxeBuilder({ page }).withTags(rules).analyze();
    await test.info().attach(`axe-${screen}`, {
      body: JSON.stringify(result.violations, null, 2),
      contentType: 'application/json',
    });
    const serious = result.violations.filter(
      ({ impact }) => impact === 'critical' || impact === 'serious'
    );
    expect
      .soft(
        serious.map(({ id, impact, nodes }) => ({
          id,
          impact,
          targets: nodes.map(({ target }) => target),
        })),
        `Violaciones Axe critical/serious en ${screen}`
      )
      .toEqual([]);
  });
}

test('inicio, agenda better-forms y cajón En espera', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Lavadora', { exact: true })).toBeVisible();
  await expect(page.getByText('Tendedero', { exact: true })).toBeVisible();
  await audit(page, 'inicio');

  await page.getByRole('button', { name: 'Agendar para más tarde' }).click();
  await expect(page.getByText('Agendar tanda', { exact: true })).toBeVisible();
  await page.getByRole('radio', { name: 'Ropa deportiva' }).click();
  await page.getByRole('textbox', { name: 'Nombre corto de la tanda' }).fill('Ropa del gym');
  await audit(page, 'agenda');

  await page.getByRole('button', { name: 'Mañana temprano (7:00 AM)' }).click();
  await expect(page.getByText('Agendar tanda', { exact: true })).toBeHidden();
  await expect(page.getByText(/T-001/)).toBeVisible();

  await page.getByRole('button', { name: /En espera \(1\)/ }).click();
  await expect(page.getByText('Ropa del gym', { exact: true })).toBeVisible();
  const resumeBtn = page.getByRole('button', { name: 'Retomar', exact: true });
  await expect(resumeBtn).toBeVisible();
  await resumeBtn.scrollIntoViewIfNeeded();
  await audit(page, 'en-espera');
});

test('diccionario con resultados y opción segura', async ({ page }) => {
  await page.goto('/dictionary');
  const search = page.getByRole('textbox', { name: 'Buscar prenda o tela' });
  await expect(search).toBeVisible();
  await audit(page, 'diccionario');

  await search.fill('lona');
  await expect(page.getByText('Jeans y mezclilla')).toBeVisible();
  await audit(page, 'diccionario-resultados');

  await search.fill('prenda inexistente');
  await expect(page.getByRole('button', { name: 'Iniciar tanda con opción segura' })).toBeVisible();
  await audit(page, 'diccionario-sin-resultados');
});

test('ajustes y preferencias', async ({ page }) => {
  await page.goto('/settings');
  await expect(page.getByRole('button', { name: 'Guardar preferencias' })).toBeVisible();
  await audit(page, 'ajustes');

  await page.getByRole('radio', { name: /Firme/ }).click();
  await page.getByRole('radio', { name: '5 días' }).click();
  await page.getByRole('button', { name: 'Guardar preferencias' }).click();
  await expect(page.getByText('Preferencias guardadas correctamente.')).toBeVisible();
  await audit(page, 'ajustes-guardados');
});

test('ritual completo desde nueva tanda hasta el cierre', async ({ page }) => {
  await page.goto('/batch/new');
  await expect(page).toHaveURL(/\/batch\/(?!new)[^/]+$/);

  await expect(page.getByText('¿Cuánta energía tienes hoy?', { exact: true })).toBeVisible();
  await audit(page, 'energia');
  await page.getByRole('button', { name: /^Baja\b/ }).click();

  await expect(page.getByText('Activa tu modo ritual', { exact: true })).toBeVisible();
  await audit(page, 'ancla');
  await page.getByRole('button', { name: 'Listo, ya estoy en la zona' }).click();

  await expect(page.getByText('¿Qué vas a meter hoy?', { exact: true })).toBeVisible();
  await audit(page, 'clasificacion');
  await page.getByRole('button', { name: 'Dejar en remojo nocturno' }).click();

  await expect(page.getByText('Remojo tranquilo', { exact: true })).toBeVisible();
  await page.getByRole('radio', { name: /En una cubeta/ }).click();
  await audit(page, 'remojo');
  await page.getByRole('button', { name: 'Ya encendí la lavadora' }).click();

  await expect(page.getByText('Carga la lavadora y enciéndela', { exact: true })).toBeVisible();
  await audit(page, 'cargar-lavadora');
  await page.getByRole('button', { name: 'Volver', exact: true }).click();

  await expect(page.getByText('Lleva la ropa a la lavadora', { exact: true })).toBeVisible();
  await audit(page, 'transporte-lavadora');
  await page.getByRole('button', { name: 'Cambiar categoría' }).click();

  await expect(page.getByText('¿Qué vas a meter hoy?', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '¿Tienes dudas con una prenda?' }).click();
  await page.getByRole('button', { name: 'Usar opción segura (agua fría, 20 min)' }).click();

  await expect(page.getByText('Lleva la ropa a la lavadora', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Ya estoy frente a la lavadora' }).click();

  await expect(page.getByText('Carga la lavadora y enciéndela', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Ya encendí la lavadora' }).click();

  await expect(page.getByText('Lavadora en marcha', { exact: true }).first()).toBeVisible();
  await audit(page, 'lavado');
  await page.getByRole('button', { name: 'La lavadora ya terminó' }).click();

  await expect(page.getByText('Ropa lista según la hora estimada', { exact: true })).toBeVisible();
  await audit(page, 'colgado');
  await page.getByRole('button', { name: 'Ya colgué toda la tanda' }).click();

  await expect(page.getByText('Secándose al aire', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Se nubló · agregar 2 horas' }).click();
  await audit(page, 'secado');
  await page.getByRole('button', { name: 'Ya descolgué y subí al cuarto' }).click();

  await expect(page.getByText('Ropa en el cuarto', { exact: true })).toBeVisible();
  await audit(page, 'cierre');
  await page.getByRole('button', { name: /Mini · Doblado express/ }).click();

  await expect(page.getByText('Meta Mini: doblado express', { exact: true })).toBeVisible();
  await audit(page, 'meta-de-cierre');
  await page.getByRole('button', { name: 'Listo, ya terminé de doblar' }).click();

  await expect(page.getByText('Ritual cerrado', { exact: true })).toBeVisible();
  await audit(page, 'tanda-terminada');
});

test('pantalla de acceso privado Google OAuth (AuthGate)', async ({ page }) => {
  await installAuditApi(page, { authRequired: true, authenticated: false });
  await page.goto('/');
  await expect(page.getByText('Acceso privado', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Continuar con Google' })).toBeVisible();
  await audit(page, 'auth-gate');
});
