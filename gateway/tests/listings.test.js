// Immobilier, Emploi, Annonces (gateway 0.17.0) through the app's HTTP client. After listings-seed.php.
const Module = require('module'); const path = require('path'); const OUT = process.env.OUT_DIR || path.join(__dirname, 'out'); const orig = Module._resolveFilename;
Module._resolveFilename = function (req, ...a) { if (req.startsWith('@/')) req = path.join(OUT, req.slice(2)); return orig.call(this, req, ...a); };
const assert = require('assert');
const { createHttpApi } = require('@/api/http');
const BASE = process.env.API_URL || 'http://127.0.0.1:8098/wp-json/locappci/';
const api = createHttpApi(BASE);
const ID = Object.fromEntries(Object.entries(JSON.parse(process.env.LISTING_IDS)).map(([k, v]) => [k, String(v)]));
const SUMMARY = ['badge', 'categoryId', 'cityId', 'coverUrl', 'id', 'name', 'place', 'priceText', 'subtitle', 'universe'];
(async () => {
  const immo = await api.listListings({ universe: 'immobilier' });
  immo.items.forEach((i) => assert.deepStrictEqual(Object.keys(i).sort(), SUMMARY));
  assert.deepStrictEqual(immo.items.map((i) => i.id).sort(), [ID.villa, ID.studio].sort(), 'published only');
  const villa = immo.items.find((i) => i.id === ID.villa);
  assert.deepStrictEqual([villa.badge, villa.subtitle, villa.priceText, villa.cityId], ['À vendre', 'Villa', '85 000 000 FCFA', 'cocody']);
  assert.strictEqual(immo.items.find((i) => i.id === ID.studio).priceText, '150 000 / mois', 'text price kept');
  assert.strictEqual((await api.listListings({ universe: 'immobilier', cityId: 'marcory' })).items[0].id, ID.studio, 'commune first');
  assert.deepStrictEqual((await api.listListings({ universe: 'immobilier', categoryId: 'villa' })).items.map((i) => i.id), [ID.villa]);
  assert.deepStrictEqual((await api.listListings({ universe: 'immobilier', search: 'studio' })).items.map((i) => i.id), [ID.studio]);
  assert.deepStrictEqual((await api.listListingCategories('immobilier')).map((c) => [c.id, c.count]), [['studio', 1], ['villa', 1]]);

  const d = await api.getListing(ID.villa);
  assert.ok(d.facts.some((f) => f.label === 'Surface' && f.value === '250 m²'), 'extra property field shown');
  assert.ok(!d.facts.some((f) => /phone|whatsapp/i.test(f.label)), 'contact fields left out');

  const jobs = await api.listListings({ universe: 'emploi' });
  const job = jobs.items.find((i) => i.id === ID.job);
  assert.deepStrictEqual([job.badge, job.subtitle, job.priceText, job.cityId], ['CDI', 'Ivoire Distribution', '250 000 FCFA', 'plateau']);
  const job2 = jobs.items.find((i) => i.id === ID.job2);
  assert.deepStrictEqual([job2.badge, job2.subtitle, job2.cityId], ['Stage', 'Tech CI', 'yopougon'], 'the site’s other field names');
  assert.ok((await api.getListing(ID.job)).facts.some((f) => f.label === 'Date limite' && f.value === '20/12/2026'));

  const ev = (await api.listListings({ universe: 'annonces' })).items;
  assert.deepStrictEqual(ev.map((i) => [i.id, i.badge, i.subtitle, i.priceText]), [[ID.concert, 'Concert', '24/12/2026 à 20h', '5 000 FCFA']]);

  const raw = JSON.stringify([immo, d, ev, await api.getListing(ID.concert)]);
  assert.ok(!/0700000099|secret@example/.test(raw), 'no contact leaked');
  for (const hidden of [ID.brouillon, ID.attente, '999999']) await assert.rejects(api.getListing(hidden), (e) => e.code === 'not_found');
  await assert.rejects(api.listListings({ universe: 'musique' }), (e) => e.code === 'validation');
  console.log('LISTINGS OK');
})().catch((e) => { console.error(e); process.exit(1); });
