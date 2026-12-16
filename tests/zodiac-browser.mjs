/* Браузерная регрессия: зарегистрировать дату, сравнить профиль и гороскоп, перезагрузить.
 * Требуется отдельный тестовый экземпляр, состояние профиля меняется. */
import assert from 'node:assert/strict';
import {join} from 'node:path';
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
assert.ok(process.env.NAVIGATOR_TEST_URL, 'Нужен NAVIGATOR_TEST_URL временного сервера');
const browser = await chromium.launch({executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true});
try {
  const p = await browser.newPage({viewport:{width:1440, height:1000}, timezoneId:'Europe/Moscow'});
  p.setDefaultTimeout(10000);
  const jsErrors=[]; p.on('pageerror',e=>jsErrors.push(e.message));
  await p.goto(process.env.NAVIGATOR_TEST_URL,{waitUntil:'domcontentloaded'});
  const profile = p.locator('.profile-dialog');
  const setBirth=async(birth)=>{
    if(!await profile.isVisible()) await p.locator('.profile-name').click();
    await profile.getByLabel('Дата рождения',{exact:false}).fill(birth);
    await profile.getByRole('button',{name:'Сохранить профиль',exact:true}).click();
    await profile.waitFor({state:'hidden'});
    await p.locator('.profile-name').filter({hasText:'полных лет'}).waitFor();
  };
  await setBirth('1978-11-12');
  await p.locator('.profile-zodiac').filter({hasText:'Скорпион'}).waitFor();
  const tile=p.locator('.horoscope-card');
  assert.match(await tile.innerText(),/Скорпион/);
  assert.match(await tile.innerText(),/глубина взгляда/i);
  assert.doesNotMatch(await tile.innerText(),/Воображение|Рыбы/);
  const dayOne = await tile.innerText();
  const greeting1 = dayOne.split('\n').find(l=>l.startsWith('Для знака'));
  const chips=p.locator('.day-chip[aria-pressed]');
  const selectedIdx=await chips.evaluateAll(chs=>chs.findIndex(el=>el.getAttribute('aria-pressed')==='true'));
  assert.ok(selectedIdx>=0 && await chips.count()===7);
  const other=selectedIdx===0 ? selectedIdx+1 : selectedIdx-1;
  await p.locator('.day-chip:not(.selected):enabled').first().click();
  await p.waitForTimeout(350);

  assert.equal(await p.locator('.day-chip.selected').getAttribute('aria-pressed'),'true');
  await tile.filter({hasText:'Для знака Скорпион'}).waitFor();
  await p.waitForTimeout(500);
  const dayTwo=await tile.innerText();
  assert.notEqual(dayTwo,dayOne, 'Для другого дня текст меняется');
  assert.match(dayTwo,/Для знака Скорпион/);
  await p.reload({waitUntil:'domcontentloaded'}); await tile.filter({hasText:'Скорпион'}).waitFor();
  await p.waitForTimeout(200);
  assert.equal(await tile.innerText(),dayOne,'Перезагрузка возвращает сохранённый текст текущего дня');
  assert.match(await p.locator('.profile-zodiac').innerText(),/Скорпион/);
  await setBirth('1978-11-22');
  await p.waitForFunction(()=>document.querySelector('.horoscope-card')?.textContent?.includes('Укажите дату рождения'));
  assert.doesNotMatch(await tile.innerText(),/Для знака/);
  await setBirth('1978-11-11');
  await tile.filter({hasText:'Скорпион'}).waitFor();
  assert.match(await p.locator('.profile-zodiac').innerText(),/Скорпион/);
  await tile.scrollIntoViewIfNeeded();
  if (process.env.NAVIGATOR_SCREENSHOTS_DIR) await tile.screenshot({path:join(process.env.NAVIGATOR_SCREENSHOTS_DIR,'horoscope.png')});
  await p.setViewportSize({width:390,height:844});
  await p.waitForFunction(()=>document.documentElement.scrollWidth<=window.innerWidth+1);
  assert.match(await tile.innerText(),/Для знака Скорпион/);
  if (process.env.NAVIGATOR_SCREENSHOTS_DIR) await tile.screenshot({path:join(process.env.NAVIGATOR_SCREENSHOTS_DIR,'horoscope-mobile.png')});
  assert.deepEqual(jsErrors,[]);
  console.log('Скорпион в кабинете и гороскопе; текст меняется при смене дня, сохраняется после reload; граница 22 ноября обрабатывается явно; ширины 1440/390 px.');
} finally {await browser.close();}
