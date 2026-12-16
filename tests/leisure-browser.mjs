/* Проверка интерактивных карточек. Запуск только против изолированного тестового экземпляра. */
import assert from 'node:assert/strict';
import {mkdtemp} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const base = process.env.NAVIGATOR_TEST_URL;
assert.ok(base, 'Задайте NAVIGATOR_TEST_URL тестового сервера');
const shots = process.env.NAVIGATOR_SCREENSHOTS_DIR || await mkdtemp(join(tmpdir(), 'navigator-leisure-screens-'));
const browser = await chromium.launch({executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true});
try {
  const page = await browser.newPage({locale: 'ru-RU', timezoneId:'Europe/Moscow', viewport:{width:1440,height:1000}});
  page.setDefaultTimeout(10000);
  const errors=[];
  page.on('pageerror', error=>errors.push(error.message));
  await page.goto(base, {waitUntil:'domcontentloaded'});
  const journal = page.locator('#ritual');
  const diceButton=page.locator('.dice-button');
  const cardButton=page.locator('.tarot-actions>button').first();
  await diceButton.waitFor();
  if (await journal.locator('.tarot-actions>.text-button').count()) await journal.locator('.tarot-actions>.text-button:enabled').click({timeout:5000});
  await cardButton.waitFor();
  await page.locator('.tarot-counter').waitFor();
  while(await journal.locator('.tarot-card-lined').count() > 0) {
    await journal.locator('.tarot-actions>.text-button:enabled').click({timeout:5000});
    await page.waitForFunction(() => document.querySelectorAll('.tarot-card-lined').length === 0, undefined, {timeout:7000});
  }
  await page.locator('.tarot-counter').filter({hasText:'22 из 22'}).waitFor();
  assert.equal(await page.locator('.tarot-card-lined').count(),0, 'До нажатия карты не открыты');
  assert.equal(await page.locator('.die-value').count(),0, 'До броска значения ещё нет');

  // Полный круг без повторов. Перезагрузка на середине не сбрасывает последовательность.
  const firstThree=[];
  let taken=0;
  while (taken<22) {
    // Кнопка не должна перехватывать второй клик, пока первый ход ещё не подтверждён.
    // Клик после того, как React успел отрисовать стабильный текст и завершённый
    // предыдущий запрос; ответ сервера дополнительно подтверждает результат.
    await page.locator('.tarot-actions>.outline-button:enabled').click({timeout:5000});
    await page.waitForTimeout(100);
    await page.locator('.tarot-counter').filter({hasText:`${21-taken} из 22`}).waitFor();
    taken = taken + 1;
    const i=taken-1;
    const cards=await page.locator('.tarot-card-lined h4').allTextContents();
    if (i < 3) { firstThree.push(cards.at(-1)); }
    else { assert.deepEqual(cards,firstThree,'Новые карты не вытесняют первые три позиции расклада'); }
    if (i >= 4) assert.match(await page.locator('.earlier-cards').innerText(), /[•·]/, 'Ранее выпавшие карты видны в истории');
    if (i === 11) { await page.reload({waitUntil:'domcontentloaded'}); await page.locator('.tarot-counter').waitFor(); assert.equal(await page.locator('.tarot-counter').innerText(),'В колоде осталось карт: 10 из 22'); }
  }
  assert.equal(new Set(firstThree).size,3);
  assert.equal(await cardButton.isEnabled(),false,'После 22 карт кнопка блокируется');
  await page.reload({waitUntil:'domcontentloaded'});
  await page.locator('.tarot-card-lined').first().waitFor();
  assert.equal(await page.locator('.tarot-counter').textContent(),'В колоде осталось карт: 0 из 22');
  await page.locator('.tarot-actions>.text-button:enabled').click({timeout:5000});
  await page.locator('.tarot-back').first().waitFor();
  assert.equal(await page.locator('.tarot-counter').textContent(),'В колоде осталось карт: 22 из 22');

  for (let i=0;i<2;i++) {
    await page.locator('.dice-button:enabled').click({timeout:5000});
    await page.locator('.dice-card>.leisure-copy').filter({hasText:i===0?/Осталось бросков: 1/:/Лимит на выбранный день исчерпан/}).waitFor({timeout:7000});
  }
  const faceOne=await page.locator('.die-stage').getAttribute('aria-label');
  await page.reload({waitUntil:'domcontentloaded'});
  await page.locator('.die-value').waitFor();
  assert.equal(await page.locator('.die-stage').getAttribute('aria-label'),faceOne);
  assert.equal(await diceButton.isEnabled(),false);

  const otherDay=page.locator('.day-chip:not(.selected)');
  await otherDay.nth(2).click();
  await page.locator('.horoscope-card .horoscope-kicker').waitFor();
  await page.locator('.tarot-counter').waitFor();
  await page.locator('.die-placeholder').waitFor({timeout:5000});
  assert.equal(await page.locator('.tarot-card-lined').count(),0,'Другой день имеет свою колоду');
  assert.equal(await page.locator('.tarot-counter').textContent(),'В колоде осталось карт: 22 из 22');
  const habitTestName='Сохранение проверяет тест '+Date.now();
  await page.getByLabel('Новая привычка').fill(habitTestName);
  await page.getByRole('button',{name:'Добавить привычку'}).click();
  await page.getByRole('button',{name:new RegExp(`${habitTestName}: отметить выполнение`)}).click();
  await page.getByRole('button',{name:new RegExp(`${habitTestName}: снять отметку`)}).waitFor();
  await page.getByLabel('Новая привычка').waitFor();
  await journal.getByRole('button', {name:'Достать карту'}).click();
  await page.locator('.tarot-card-lined').first().waitFor();
  await journal.getByRole('button', {name:'Начать колоду заново'}).click();
  await page.locator('.tarot-back').first().waitFor();
  assert.equal((await page.locator('.habits-card').innerText()).includes(habitTestName),true,'Сброс Таро не удаляет привычку');
  // Отдельные снимки сохраняют наглядную леску статусов без закреплённой шапки,
  // которая при fullPage screenshot браузера иначе попадает в середину длинного кадра.
  await page.addStyleTag({content:'.topbar{position:static!important}.toast,.update-pill{display:none!important}'});
  await journal.scrollIntoViewIfNeeded();
  await journal.screenshot({path:join(shots,'rituals.png')});
  await page.setViewportSize({width:390,height:844});
  await page.waitForFunction(()=>document.documentElement.scrollWidth<=window.innerWidth+1);
  await journal.screenshot({path:join(shots,'mobile-complete.png')});
  assert.deepEqual(errors,[]);
  console.log('Таро: 22 уникальные карты, повторное открытие защищено. Кубик: лимит сохранён. Сброс Таро не меняет привычки. Ширины 1440/390 без горизонтальной прокрутки.');
} finally {await browser.close();}
