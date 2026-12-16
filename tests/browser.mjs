/* Реальный Chromium против уже запущенного приложения. Проверка использует
   отдельное локальное состояние, которое передаётся NAVIGATOR_TEST_URL. */
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const base = process.env.NAVIGATOR_TEST_URL || 'http://127.0.0.1:8765';
const shots = process.env.NAVIGATOR_SCREENSHOTS_DIR || (await mkdtemp(join(tmpdir(), 'navigator-screens-')));
const executablePath = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const browser = await chromium.launch({ executablePath, headless: true });
const context = await browser.newContext({ locale: 'ru-RU', timezoneId: 'Europe/Moscow', viewport: { width: 1440, height: 1040 } });
const page = await context.newPage();
const errors = [];
page.on('pageerror', error => errors.push(error.message));
const titles = async () => page.locator('.news-item h3').evaluateAll(nodes => nodes.map(n => n.textContent || ''));
const filled = async () => { await page.locator('.news-item').first().waitFor({ timeout: 25_000 }); };
try {
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  // Пустое состояние может смениться на список привычек при загрузке;
  // здесь ждём устойчивый элемент доски, затем ждём именно реальные новости.
  await page.getByRole('heading', { name: /Привычки/ }).waitFor();
  await filled();
  assert.equal(await page.locator('h1').isVisible(), true);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false, 'Нет горизонтальной прокрутки');
  await page.screenshot({ path: join(shots, 'desktop.png'), fullPage: true });
  await page.locator('.profile-button, .profile-name').first().click();
  const dialog = page.locator('.profile-dialog');
  await dialog.getByLabel('Дата рождения').fill('2000-02-29');
  await dialog.locator('button[type="submit"]').click();
  await dialog.locator('button[type="submit"]').waitFor({ state: 'hidden', timeout: 10_000 }).catch(() => {});
  // После сохранения и перезагрузки профиль и знак должны вернуться с сервера.
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { name: /Привычки/ }).waitFor();
  await filled();
  // 29 февраля превышает четырёхдневный запас границы Рыб/Овна: без времени рождения
  // плитка и профиль используют общую подсказку вместо сомнительного знака.
  await page.locator('.profile-zodiac').filter({ hasText: 'Знак не определён по дате' }).waitFor({ timeout: 10_000 });
  await page.locator('.horoscope-card').filter({ hasText: 'Укажите дату рождения' }).waitFor();
  await page.locator('.profile-button, .profile-name').first().click();
  await page.locator('.profile-dialog').waitFor({ state: 'visible' });
  for (let i = 0; i < 2; i++) {
    const pressed = await dialog.getByRole('button', { name: 'Культура', exact: true }).getAttribute('aria-pressed');
    if (pressed === 'true') break;
    await dialog.getByRole('button', { name: 'Культура', exact: true }).click();
  }
  await dialog.getByRole('button', { name: 'Культура', exact: true }).waitFor();

  await dialog.locator('button[aria-pressed="true"]').filter({ hasText: 'Культура' }).waitFor({ timeout: 5000 });
  await page.keyboard.press('Escape');
  await page.locator('.profile-zodiac').filter({ hasText: 'Знак не определён по дате' }).waitFor();
  await page.locator('.profile-dialog').waitFor({ state: 'hidden', timeout: 7_000 }).catch(() => {});
  if (await page.locator('.profile-dialog').isVisible()) await page.keyboard.press('Escape');
  // Имя уникально на случай повторного запуска против временной тестовой базы.
  const habitName = 'Утренняя прогулка ' + Date.now();
  await page.getByLabel('Новая привычка').fill(habitName);
  await page.getByRole('button', { name: 'Добавить привычку' }).click({ timeout: 7_000 });
  await page.getByRole('button', { name: new RegExp(`${habitName}: отметить выполнение`) }).click({ timeout: 7_000 });
  await page.getByRole('button', { name: new RegExp(`${habitName}: снять отметку`) }).waitFor();
  const todayChip = page.locator('.day-chip[aria-pressed="true"]');
  const chosenDay = await todayChip.getAttribute('aria-label');
  const firstCover = await page.locator('.news-item h3 a').first().getAttribute('href');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await filled();
  await page.getByRole('button', { name: new RegExp(`${habitName}: снять отметку`) }).waitFor();
  assert.equal(await page.locator('.day-chip[aria-pressed="true"]').getAttribute('aria-label'), chosenDay);
  const otherDays = page.locator('.day-chip:not(.selected)');
  const previousLabel = await otherDays.nth(2).getAttribute('aria-label');
  await otherDays.nth(2).click();
  await page.locator(`.day-chip.selected[aria-label="${previousLabel}"]`).waitFor();
  await page.getByRole('button', { name: new RegExp(`${habitName}: отметить выполнение`) }).waitFor();
  await page.locator('.news-item').first().waitFor();
  const todayLabel = await otherDays.nth(3).getAttribute('aria-label');
  await otherDays.nth(3).click();
  await page.locator(`.day-chip.selected[aria-label="${todayLabel}"]`).waitFor();
  await page.getByRole('button', { name: new RegExp(`${habitName}: снять отметку`) }).waitFor();
  const ratedItem = page.locator(`.news-item:has(h3 a[href="${firstCover}"])`).first();
  const before = await titles();
  const chosenTitle = await ratedItem.locator('h3').innerText();
  const chosenPosition = before.indexOf(chosenTitle);
  assert.ok(chosenPosition >= 0 && chosenPosition < 24);
  await ratedItem.getByRole('button', { name: '↓ Не интересно' }).click();
  await page.getByText(/Отметка «Не интересно» учтена/).waitFor();
  await page.locator(`.news-item:has(h3 a[href="${firstCover}"])`).locator('button[aria-pressed="true"]').filter({hasText:'Не интересно'}).waitFor();
  const after = await titles();
  assert.ok(after.indexOf(chosenTitle) >= chosenPosition, 'Негативная оценка не должна поднять новость выше');
  await page.getByRole('button', { name: 'Почему здесь' }).first().click();
  await page.locator('.ranking-detail').waitFor();
  await page.screenshot({ path: join(shots, 'ranking.png'), fullPage: false });
  await page.getByRole('button', { name: 'Настройки подбора' }).click();
  const adaptation = page.getByRole('dialog');
  await adaptation.getByText(/Параметры обновлены в/).waitFor();
  assert.match(await adaptation.locator('.history-list').innerText(), new RegExp(chosenTitle.slice(0, 20)));
  await page.screenshot({ path: join(shots, 'adaptation.png') });
  await adaptation.getByRole('button', { name: 'Сбросить адаптацию' }).click();
  await adaptation.getByText('Параметры сброшены, история оценок сохранена').waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: new RegExp(`${habitName}: снять отметку`) }).waitFor();
  // Выпадающие состояния изданий также не должны обрезаться на узком экране.
  await page.locator('.feed-chip summary').first().click();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false, 'Открытая каретка источника помещается по ширине');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => window.scrollTo(0, 0));
  const widthReport = await page.evaluate(() => [innerWidth, document.documentElement.scrollWidth, [...document.querySelectorAll('body *')].filter(e => e.getBoundingClientRect().right > innerWidth+1).map(e=>[e.tagName,e.className,e.getBoundingClientRect().left,e.getBoundingClientRect().right]).slice(0,18)]);
  console.log('Narrow-screen dimensions', JSON.stringify(widthReport));
  assert.equal(widthReport[1] > widthReport[0] + 1, false, 'Нет горизонтальной прокрутки на узком экране');
  await page.screenshot({ path: join(shots, 'mobile.png'), fullPage: true });
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ chosenDay, chosenTitle, before: before.slice(0, 4), after: after.slice(0, 4), shots, errors }, null, 2));
} catch (err) {
  console.error('Ошибка проверки:', err.message, 'Снимок:', join(shots, 'failure.png'), 'page errors:', errors);
  await page.screenshot({ path: join(shots, 'failure.png'), fullPage: true }).catch(() => {});
  throw err;
} finally { await browser.close(); }
