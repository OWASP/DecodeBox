import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright-core';
import { startBrowserServer } from '../browser-server.mjs';

test('clearing searches by keyboard restores focus in Operations and layer search', async t => {
  const server = await startBrowserServer();
  t.after(() => server.close());
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(server.resolvedUrls.local[0]);

  const search = page.getByRole('searchbox', { name: 'Search operations' });
  const clear = page.getByRole('button', { name: 'Clear the search' });
  const category = page.getByText('Data format', { exact: true });
  const focused = el => el === el.ownerDocument.activeElement;
  await category.waitFor();

  for (const key of ['Enter', 'Space']) {
    await search.fill('no-such-operation-xyz');
    await page.getByText('No operations found.').waitFor();
    assert.equal(await category.isVisible(), false);
    await page.keyboard.press('Tab');
    assert.equal(await clear.evaluate(focused), true);
    await page.keyboard.press(key);
    await category.waitFor({ timeout: 3000 });
    assert.equal(await search.inputValue(), '');
    assert.equal(await search.evaluate(focused), true);
  }

  await t.test('saved recipe search and the last result stay accessible in short windows', async t => {
    const page = await browser.newPage();
    t.after(() => page.close());
    const recipes = Array.from({ length: 8 }, (_, i) => ({
      id: String(i),
      name: `Example ${i}`,
      steps: [{ uid: 'step', opId: 'from-hex', args: [], disabled: false }],
      savedAt: i,
    }));
    await page.addInitScript(saved => {
      globalThis.localStorage.setItem('decodebox-recipes', JSON.stringify(saved));
    }, recipes);
    await page.goto(server.resolvedUrls.local[0]);
    await page.getByText('Data format', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Saved recipes', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Recipes' });
    const search = dialog.getByRole('searchbox');
    await search.fill('Example 3');
    await dialog.getByRole('button', { name: 'Delete Example 3' }).waitFor();
    assert.equal(await dialog.getByRole('listitem').count(), 1);
    await search.clear();
    for (const [width, index] of [[960, 7], [360, 6]]) {
      await page.setViewportSize({ width, height: 496 });
      const remove = dialog.getByRole('button', { name: `Delete Example ${index}` });
      await remove.scrollIntoViewIfNeeded();
      const box = await remove.boundingBox();
      assert.ok(box.y >= 0 && box.y + box.height <= 496, `last result clipped at ${width}px`);
      await remove.click();
      await remove.waitFor({ state: 'detached' });
      await search.focus();
      const field = await search.boundingBox();
      assert.ok(field.y >= 0 && field.y + field.height <= 496, 'search clipped after deletion');
    }
  });

  await page.getByRole('textbox', { name: 'Input', exact: true }).fill('SGVsbG8=');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  const layers = page.getByRole('searchbox', { name: /Search every layer/ });
  await layers.fill('Hello');
  await page.keyboard.press('Tab');
  assert.equal(await clear.evaluate(focused), true);
  await page.keyboard.press('Enter');
  await clear.waitFor({ state: 'detached', timeout: 3000 });
  assert.equal(await layers.inputValue(), '');
  assert.equal(await layers.evaluate(focused), true);

  for (const width of [1280, 700]) {
    await t.test(`return from layer search and focus Operations at ${width}px`, async t => {
      const viewport = await browser.newPage({ viewport: { width, height: 850 } });
      t.after(() => viewport.close());
      await viewport.goto(server.resolvedUrls.local[0]);
      await viewport.getByRole('textbox', { name: 'Input', exact: true }).fill('SGVsbG8=');

      const operations = viewport.getByRole('searchbox', { name: 'Search operations' });
      const layerSearch = viewport.getByRole('searchbox', { name: /Search every layer/ });
      const navbar = viewport.getByRole('button', { name: /DecodeBox — search operations/ });
      for (const shortcut of [null, 'Control+k', 'Meta+k']) {
        await viewport.getByRole('button', { name: /^Search$/i }).click();
        await layerSearch.focus();
        if (shortcut) await viewport.keyboard.press(shortcut);
        else await navbar.click();

        await operations.waitFor({ timeout: 3000 });
        assert.equal(await layerSearch.count(), 0);
        assert.equal(await operations.evaluate(focused), true);
      }
    });
  }
});
