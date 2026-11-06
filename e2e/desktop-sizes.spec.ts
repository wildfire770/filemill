import { test, expect, Page } from '@playwright/test';

// Desktop browsers only (maintainer decision 2026-10-27). Instead of phone layouts, check the window sizes staff
// actually use, a narrow desktop window, and 200% zoom (a 1440×900 window at 200% lays out like 720×450).
const SIZES: [string, number, number, boolean][] = [
  ['1366×768 laptop', 1366, 768, true], ['1440×900', 1440, 900, true], ['1920×1080', 1920, 1080, true],
  ['1024×768 window', 1024, 768, false], ['1440×900 at 200% zoom', 720, 450, false],
];

async function layoutProblems(page: Page) {
  return page.evaluate(() => ({
    sideways: document.documentElement.scrollWidth > window.innerWidth,
    clipped: [...document.querySelectorAll('button, a')]
      .filter(el => (el as HTMLElement).offsetParent && el.scrollWidth > el.clientWidth + 1)
      .map(el => el.textContent!.trim()),
  }));
}

for (const [label, width, height, firstScreen] of SIZES) {
  test(`${label}: no sideways scrolling or clipped buttons${firstScreen ? ', Choose files on the first screen' : ''}`, async ({ page }) => {
    test.skip(test.info().project.name !== 'desktop-light', 'one theme is enough for layout');
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await expect(page.locator('footer')).toContainText('Working on the FileMill server');
    expect(await layoutProblems(page)).toEqual({ sideways: false, clipped: [] });
    if (firstScreen) await expect(page.getByRole('button', { name: 'Choose files' })).toBeInViewport({ ratio: 1 });
  });
}
