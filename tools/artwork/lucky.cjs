// Turns the lucky badges and frames drawn by gifts.py into server/artwork/*.webp. Needs Playwright with Chromium.
const { readFileSync, writeFileSync } = require('fs'), { join } = require('path'), { chromium } = require('playwright');
const from = process.env.OUT ?? '/tmp/lucky', to = join(__dirname, '../../server/artwork');
(async () => {
  const b = await chromium.launch(), p = await b.newPage();
  for (const [name, size] of [['badge_lucky_star', 200], ['badge_lucky_legend', 200], ['badge_lucky_champion', 200], ['badge_prime', 200], ['frame_lucky_clover', 384], ['frame_lucky_legend', 384]]) {
    const url = await p.evaluate(async ([svg, size]) => {
      const i = new Image(); i.src = URL.createObjectURL(new Blob([svg.replace('<svg ', `<svg width="${size}" height="${size}" `)], { type: 'image/svg+xml' })); await i.decode();
      const c = document.createElement('canvas'); c.width = c.height = size; c.getContext('2d').drawImage(i, 0, 0, size, size);
      return c.toDataURL('image/webp', .92);
    }, [readFileSync(`${from}/${name}.svg`, 'utf8'), size]);
    writeFileSync(`${to}/${name}.webp`, Buffer.from(url.split(',')[1], 'base64'));
  }
  await b.close();
})();
