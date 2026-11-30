// Services universe (gateway 0.15.0) through the app's own HTTP client. Needs services-seed.php.
const Module = require('module'); const path = require('path'); const OUT = process.env.OUT_DIR || path.join(__dirname, 'out'); const orig = Module._resolveFilename;
Module._resolveFilename = function (req, ...a) { if (req.startsWith('@/')) req = path.join(OUT, req.slice(2)); return orig.call(this, req, ...a); };
const assert = require('assert');
const { createHttpApi } = require('@/api/http');
const BASE = process.env.API_URL || 'http://127.0.0.1:8098/wp-json/locappci/';
const api = createHttpApi(BASE);
const ID = Object.fromEntries(Object.entries(JSON.parse(process.env.SERVICE_IDS)).map(([k, v]) => [k, String(v)]));
const SUMMARY = ['categoryId', 'categoryName', 'cityId', 'coverUrl', 'id', 'name', 'place', 'priceText', 'providerName'];
const DETAIL = [...SUMMARY, 'availability', 'categories', 'description', 'images', 'providerLogoUrl', 'updatedAt', 'webUrl', 'zone'].sort();
(async () => {
  const all = await api.listServices({});
  all.items.forEach((s) => assert.deepStrictEqual(Object.keys(s).sort(), SUMMARY));
  const names = all.items.map((s) => s.name);
  console.log('list:', names.join(' | '));
  // Published only, « Suspendu » left out; « À vérifier » is published on the site, so it shows (same as the site's catalogue).
  assert.strictEqual(all.total, 4);
  assert.ok(!names.includes('Service en attente') && !names.includes('Service suspendu') && names.includes('Nettoyage à vérifier'));

  const plombier = all.items.find((s) => s.id === ID.plombier);
  assert.deepStrictEqual(
    [plombier.cityId, plombier.place, plombier.priceText, plombier.providerName, plombier.categoryId, plombier.categoryName],
    ['cocody', 'Cocody, Riviera 2', 'Prix à discuter', 'Kouassi Plomberie', 'plomberie', 'Plomberie'],
  );
  assert.strictEqual(all.items.find((s) => s.id === ID.elec).cityId, '', 'San-Pedro is not a commune of the list');

  // Category (a service in two categories counts in both), search, « plus proches », pages.
  assert.deepStrictEqual((await api.listServices({ categoryId: 'plomberie' })).items.map((s) => s.id).sort(), [ID.plombier, ID.debouchage, ID.elec].sort());
  assert.deepStrictEqual((await api.listServices({ search: 'débouchage' })).items.map((s) => s.id), [ID.debouchage]);
  const near = (await api.listServices({ cityId: 'yopougon' })).items;
  assert.strictEqual(near[0].id, ID.debouchage);
  const p1 = await api.listServices({ page: 1, pageSize: 3 }); const p2 = await api.listServices({ page: 2, pageSize: 3 });
  assert.deepStrictEqual([p1.items.length, p1.hasMore, p2.items.length, p2.hasMore], [3, true, 1, false]);

  const cats = await api.listServiceCategories();
  console.log('categories:', JSON.stringify(cats));
  assert.deepStrictEqual(cats.map((c) => [c.id, c.count]), [['electricite', 1], ['nettoyage', 1], ['plomberie', 3]]);
  assert.strictEqual(cats.find((c) => c.id === 'electricite').name, 'Électricité');

  const d = await api.getService(ID.plombier);
  assert.deepStrictEqual(Object.keys(d).sort(), DETAIL);
  assert.ok(!/</.test(d.description) && /&/.test(d.description), 'plain text description');
  assert.deepStrictEqual([d.zone, d.availability, d.images.length, d.providerLogoUrl], ['Abidjan et environs', 'Lundi au samedi', 0, null]);
  assert.ok(/^https?:\/\//.test(d.webUrl) && /T.*Z$/.test(d.updatedAt));

  // The prestataire's contacts are paid on the site: never in any answer.
  const raw = JSON.stringify([all, d, await (await fetch(BASE + 'v1/services/' + ID.elec)).json()]);
  assert.ok(!/0700000077|secret@example/.test(raw), 'no contact leaked');

  for (const hidden of [ID.attente, ID.suspendu, '999999']) {
    await assert.rejects(api.getService(hidden), (e) => e.code === 'not_found');
  }
  const health = await (await fetch(BASE + 'v1/health')).json();
  assert.ok(health.version === '0.15.0' && health.plugins.services === true);
  console.log('SERVICES OK');
})().catch((e) => { console.error(e); process.exit(1); });
