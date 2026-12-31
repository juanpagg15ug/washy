import { expect, test } from '@playwright/test';
import { installAuditApi } from './audit-api.cjs';

const FIXED_NOW = new Date('2026-12-29T09:00:00');
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

test.beforeEach(async ({ page }) => {
  const proj = test.info().project.name;
  test.skip(proj !== '390x844-light' && proj !== '1440x900-dark');
  await page.clock.setFixedTime(FIXED_NOW);
  await page.route('https://api.open-meteo.com/**', (route) => route.abort());
  await page.route('https://get.geojs.io/**', (route) => route.abort());
});

test('anti-avoidance: HANGING persiste al volver al inicio y tras recargar', async ({ page }) => {
  await installAuditApi(page, {
    initialBatches: [
      {
        id: 'b-wash-1',
        status: 'WASHING',
        priorityScore: 0,
        createdAt: FIXED_NOW.toISOString(),
        metadata: {
          batchSeq: 1,
          batchNumber: 'T-001',
          categoryName: 'Ropa suave',
          washStartedAt: FIXED_NOW.getTime() - 20 * 60 * 1000,
          expectedMachineFinishAt: FIXED_NOW.getTime() + 10 * 60 * 1000,
        },
      },
    ],
  });

  await page.goto('/batch/b-wash-1');
  await page.getByRole('button', { name: 'La lavadora ya terminó' }).click();
  await expect(page.getByText('Ropa lista según la hora estimada')).toBeVisible();
  await page.getByRole('button', { name: 'Aún no puedo colgar (volver al inicio)' }).click();

  await expect(page.getByText('Por colgar')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ir a colgar la ropa lista' })).toBeVisible();

  await page.reload();
  await page.getByRole('button', { name: 'Ir a colgar la ropa lista' }).click();
  await expect(page.getByText('Ropa lista según la hora estimada')).toBeVisible();
});

test('rescate SOS 15 min (> 3 h húmeda) reinicia WASHING y limpia machineFinishedAt', async ({ page }) => {
  await installAuditApi(page, {
    initialBatches: [
      {
        id: 'b-sos-1',
        status: 'WASHING',
        priorityScore: 0,
        createdAt: new Date(FIXED_NOW.getTime() - 4 * HOUR_MS).toISOString(),
        metadata: {
          batchSeq: 1,
          batchNumber: 'T-001',
          categoryName: 'Ropa deportiva',
          machineFinishedAt: FIXED_NOW.getTime() - 3.5 * HOUR_MS,
          needsHangingAlert: true,
        },
      },
    ],
  });

  await page.goto('/batch/b-sos-1');
  await expect(page.getByText('Ropa húmeda por varias horas')).toBeVisible();
  await page.getByRole('button', { name: 'Rescate: hacer enjuague rápido (15 min)' }).click();
  await expect(page.getByText('Lavadora en marcha').first()).toBeVisible();

  await page.reload();
  await expect(page.getByText('Lavadora en marcha').first()).toBeVisible();
  await expect(page.getByText('Ropa húmeda por varias horas')).toBeHidden();
});

test('mutex cubeta mantiene Lavadora libre; lavadora ocupada y WIP=2 bloquean', async ({ page }) => {
  // Caso A: Remojo en cubeta => Lavadora libre y 1 de 2 en uso
  await installAuditApi(page, {
    initialBatches: [
      {
        id: 'b-bucket',
        status: 'SOAKING',
        priorityScore: 0,
        createdAt: FIXED_NOW.toISOString(),
        metadata: { batchSeq: 1, batchNumber: 'T-001', soakingLocation: 'BUCKET', label: 'Camisas' },
      },
    ],
  });
  await page.goto('/');
  await expect(page.getByText('1 de 2 en uso')).toBeVisible();
  // Tanto Lavadora como Tendedero están libres; la tanda en cubeta vive en su propia tarjeta
  await expect(page.getByText('Libre', { exact: true })).toHaveCount(2);
  await expect(page.getByText('Cubeta', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Iniciar lavado' })).toBeVisible();

  // Caso B: Remojo en lavadora => bloquea /batch/new y /dictionary
  await installAuditApi(page, {
    initialBatches: [
      {
        id: 'b-washer-soak',
        status: 'SOAKING',
        priorityScore: 0,
        createdAt: FIXED_NOW.toISOString(),
        metadata: { batchSeq: 1, batchNumber: 'T-001', soakingLocation: 'WASHER', label: 'Toallas' },
      },
    ],
  });
  await page.goto('/batch/new');
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByText(/Ya tienes 2 tandas en curso/)).toBeVisible();

  await page.goto('/dictionary');
  await page.getByRole('textbox', { name: 'Buscar prenda o tela' }).fill('lona');
  await page.getByRole('button', { name: /Usar en una tanda/ }).click();
  await expect(page.getByText(/La lavadora ya está ocupada/)).toBeVisible();

  // Caso C: WIP=2 + 1 en espera => Retomar deshabilitado
  await installAuditApi(page, {
    initialBatches: [
      {
        id: 'b-w',
        status: 'WASHING',
        priorityScore: 0,
        createdAt: FIXED_NOW.toISOString(),
        metadata: {
          batchSeq: 1,
          batchNumber: 'T-001',
          expectedMachineFinishAt: FIXED_NOW.getTime() + 20 * 60 * 1000,
        },
      },
      {
        id: 'b-d',
        status: 'DRYING',
        priorityScore: 0,
        createdAt: FIXED_NOW.toISOString(),
        metadata: { batchSeq: 2, batchNumber: 'T-002', dryingStartedAt: FIXED_NOW.getTime() },
      },
      {
        id: 'b-wait',
        status: 'BACKLOG',
        priorityScore: 0,
        createdAt: FIXED_NOW.toISOString(),
        metadata: { batchSeq: 3, batchNumber: 'T-003', label: 'Sábanas' },
      },
    ],
  });
  await page.goto('/');
  await expect(page.getByText('2 de 2 en uso')).toBeVisible();
  await page.getByRole('button', { name: /En espera \(1\)/ }).click();
  await expect(page.getByRole('button', { name: 'Retomar', exact: true })).toBeDisabled();
});

test('cajón En espera: folios T-001/T-002, eliminar con papelera y renombrar inline persistido', async ({ page }) => {
  await installAuditApi(page);
  await page.goto('/');

  // Agendar 1ª tanda (T-001)
  await page.getByRole('button', { name: 'Agendar para más tarde' }).click();
  await page.getByRole('textbox', { name: 'Nombre corto de la tanda' }).fill('Blancas');
  await page.getByRole('button', { name: 'Mañana temprano (7:00 AM)' }).click();
  await expect(page.getByText(/T-001/)).toBeVisible();

  // Agendar 2ª tanda (T-002)
  await page.getByRole('button', { name: 'Agendar para más tarde' }).click();
  await page.getByRole('textbox', { name: 'Nombre corto de la tanda' }).fill('Oscuras');
  await page.getByRole('button', { name: 'Guardar sin fecha' }).click();
  await expect(page.getByText(/T-002/)).toBeVisible();

  await page.getByRole('button', { name: /En espera \(2\)/ }).click();
  await page.getByRole('button', { name: 'Quitar T-002 Oscuras de espera' }).click();
  await expect(page.getByRole('button', { name: /En espera \(1\)/ })).toBeVisible();

  await page.getByRole('button', { name: 'Retomar', exact: true }).click();
  await expect(page).toHaveURL(/\/batch\/qa-batch-1$/);
  await page.getByRole('button', { name: 'Nombrar o editar nombre de la tanda' }).click();
  await page.getByRole('textbox', { name: 'Nombre de la tanda' }).fill('Toallas blancas');
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByText('Toallas blancas')).toBeVisible();

  await page.reload();
  await expect(page.getByText('Toallas blancas')).toBeVisible();
});

test('aviso preventivo de silla aparece si hay tanda DONE reciente', async ({ page }) => {
  await installAuditApi(page, {
    initialBatches: [
      {
        id: 'b-recent-done',
        status: 'DONE',
        priorityScore: 0,
        createdAt: new Date(FIXED_NOW.getTime() - DAY_MS).toISOString(),
        metadata: { batchSeq: 1, batchNumber: 'T-001', dryingFinishedAt: FIXED_NOW.getTime() - DAY_MS },
      },
      {
        id: 'b-fold-now',
        status: 'READY_TO_FOLD',
        priorityScore: 0,
        createdAt: FIXED_NOW.toISOString(),
        metadata: { batchSeq: 2, batchNumber: 'T-002', categoryName: 'Ropa suave' },
      },
    ],
  });
  await page.goto('/batch/b-fold-now');
  await expect(page.getByText('Aviso de espacio')).toBeVisible();
});

test('resiliencia 500 + Reintentar, tema manual persistido y Cerrar sesión hacia AuthGate', async ({ page }) => {
  await installAuditApi(page, { failOncePaths: ['/api/bootstrap'] });
  await page.goto('/');
  await expect(page.getByText(/No pudimos cargar el estado/)).toBeVisible();
  await page.getByRole('button', { name: 'Reintentar' }).click();
  await expect(page.getByText('Lavadora', { exact: true })).toBeVisible();
  await expect(page.getByText('Tendedero', { exact: true })).toBeVisible();

  // Persistencia de tema manual
  await page.goto('/settings');
  await page.getByRole('radio', { name: /Patio Soleado/ }).click();
  await expect(page.locator('html')).toHaveCSS('color-scheme', 'light');
  await page.reload();
  await expect(page.getByRole('radio', { name: /Patio Soleado/ })).toHaveAttribute('aria-checked', 'true');

  // Cerrar sesión vuelve a AuthGate
  await installAuditApi(page, { authRequired: true, authenticated: true });
  await page.goto('/settings');
  await expect(page.getByText('Conectado como qa@example.com.')).toBeVisible();
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page.getByText('Acceso privado', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Continuar con Google' })).toBeVisible();
});
