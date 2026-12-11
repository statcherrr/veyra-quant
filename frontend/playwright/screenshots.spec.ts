import { test, expect } from '@playwright/test';

const routes = [
  '/',
  '/markets',
  '/research-lab',
  '/strategy-builder',
  '/backtesting',
  '/risk-analytics',
  '/regime-explorer',
  '/experiments',
];

test('routes light mode', async ({ page }) => {
  for (const route of routes) {
    await page.goto(`http://localhost:3000${route}`);
    await page.waitForLoadState('networkidle');
    const safeRoute = route.replace(/\//g, '-');
    await page.screenshot({ path: `frontend/docs/screenshots/m1/light-${safeRoute}.png`, fullPage: true });
    console.log(`Light mode: ${route} - screenshot saved`);
  }
});

test('dark mode', async ({ page }) => {
  await page.evaluate(() => {
    document.documentElement.className = 'dark';
  });

  // Home page
  await page.goto('http://localhost:3000/');
  await page.waitForLoadState('networkidle');
  await page.screenshot({ path: `frontend/docs/screenshots/m1/dark-home.png`, fullPage: true });
  console.log('Dark mode: / - screenshot saved');

  // Backtesting page
  await page.goto('http://localhost:3000/backtesting');
  await page.waitForLoadState('networkidle');
  await page.screenshot({ path: `frontend/docs/screenshots/m1/dark-backtesting.png`, fullPage: true });
  console.log('Dark mode: /backtesting - screenshot saved');
});

test('mobile mode', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 }); // iPhone 8/7/6 size

  await page.goto('http://localhost:3000/');
  await page.waitForLoadState('networkidle');
  await page.screenshot({ path: `frontend/docs/screenshots/m1/mobile-home.png`, fullPage: true });
  console.log('Mobile mode: / - screenshot saved');
});