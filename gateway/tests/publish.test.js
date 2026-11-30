// Publier depuis l'appli (gateway 0.18.0) through the app's HTTP client. After listings-seed.php; needs a transfer number:
// wp option update locappci_transfer_number 2250700000099
const Module = require('module'); const path = require('path'); const OUT = process.env.OUT_DIR || path.join(__dirname, 'out'); const orig = Module._resolveFilename;
Module._resolveFilename = function (req, ...a) { if (req.startsWith('@/')) req = path.join(OUT, req.slice(2)); return orig.call(this, req, ...a); };
const assert = require('assert');
const { execFileSync } = require('child_process');
const { createHttpApi } = require('@/api/http');
const { setSessionToken } = require('@/api/token');
const api = createHttpApi(process.env.API_URL || 'http://127.0.0.1:8098/wp-json/locappci/');
const WP = (code) => execFileSync('php', ['wp-cli.phar', '--allow-root', '--path=site', 'eval', code], { cwd: process.env.WP_DIR || require('os').homedir() + '/wp' }).toString().trim();
// 1×1 PNG
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const run = Date.now().toString(36);
(async () => {
  const prop = { idempotencyKey: 'p-' + run, title: 'Appartement 3 pièces Angré', propertyType: 'Appartement', transaction: 'à louer', price: '250 000 / mois',
    city: 'Cocody', surface: '90 m²', rooms: '3', description: 'Bel appartement lumineux, deux chambres, cuisine équipée.', phone: '0700000055', photos: [PNG] };
  await assert.rejects(api.publishProperty(prop), (e) => e.code === 'unauthorized', 'signed in only');
  const s = await api.login({ identifier: '+2250700000066', password: 'client-pass-1' });
  setSessionToken(s.token);
  const uid = JSON.parse(WP(`$u = get_users(['search' => '*0700000066*', 'search_columns' => ['user_login'], 'number' => 1]); echo json_encode($u ? $u[0]->ID : 0);`));
  assert.ok(uid > 0, 'test account found');

  // Property: pending, the site's fields, photo as featured image.
  await assert.rejects(api.publishProperty({ ...prop, idempotencyKey: 'x' + run, photos: [] }), (e) => e.code === 'validation' && /photo/.test(e.message));
  await assert.rejects(api.publishProperty({ ...prop, idempotencyKey: 'y' + run, propertyType: 'Château' }), (e) => /type de bien/.test(e.message));
  const p = await api.publishProperty(prop);
  assert.deepStrictEqual([p.universe, p.status], ['immobilier', 'pending']);
  assert.strictEqual((await api.publishProperty(prop)).id, p.id, 'same key → same publication');
  const pm = JSON.parse(WP(`echo json_encode([get_post_type(${p.id}), get_post_status(${p.id}), get_post_meta(${p.id}, '_locappci_bien_type', true), get_post_meta(${p.id}, '_locappci_bien_transaction', true), get_post_meta(${p.id}, '_locappci_bien_price', true), get_post_meta(${p.id}, '_locappci_bien_city', true), (bool) get_post_thumbnail_id(${p.id}), wp_get_object_terms(${p.id}, 'type_bien_immo', ['fields' => 'names'])]);`));
  assert.deepStrictEqual(pm, ['bien_immobilier', 'pending', 'Appartement', 'à louer', '250 000 / mois', 'Cocody', true, ['Appartement']]);
  await assert.rejects(api.getListing(p.id), (e) => e.code === 'not_found', 'not public before validation');

  // Event: pending + the site's status note, date checked.
  const ev = { idempotencyKey: 'e-' + run, title: 'Salon de l’emploi 2027', type: 'Salon', categoryId: 'evenements', city: 'Plateau', eventDate: '2027-01-15',
    eventTime: '9h', organizer: 'Mairie', price: 'Gratuit', description: 'Rencontrez des recruteurs, apportez votre CV.', phone: '+33 6 12 34 56 78' };
  await assert.rejects(api.publishEvent({ ...ev, idempotencyKey: 'z' + run, eventDate: '2027-02-30' }), (e) => /Date invalide/.test(e.message));
  const e1 = await api.publishEvent(ev);
  const em = JSON.parse(WP(`echo json_encode([get_post_status(${e1.id}), get_post_meta(${e1.id}, '_locappci_annonce_type', true), get_post_meta(${e1.id}, '_locappci_annonce_event_date', true), get_post_meta(${e1.id}, '_locappci_annonce_status_note', true), wp_get_object_terms(${e1.id}, 'locappci_annonce_cat', ['fields' => 'slugs'])]);`));
  assert.deepStrictEqual(em, ['pending', 'Salon', '2027-01-15', 'En attente de validation admin', ['evenements']]);

  // Job without pass or credit: draft + 500 FCFA order; reference; « En cours » → published.
  WP(`delete_user_meta(${uid}, '_locappci_standard_emploi_credits');`);
  const rights = await api.getJobRights();
  assert.deepStrictEqual([rights.recruiter, rights.credits, rights.price, rights.transferAvailable], [false, 0, 500, true]);
  const job = { idempotencyKey: 'j-' + run, title: 'Comptable junior', company: 'Cabinet Kone', city: 'Marcory', contract: 'CDD', salary: '300000',
    deadline: '2027-01-31', experience: '1 an', education: 'BTS', description: 'Tenue de la comptabilité de PME, déclarations.', phone: '0700000055', paymentMethod: 'orange_money' };
  const j = await api.publishJob(job);
  assert.deepStrictEqual([j.status, j.payment.total, j.payment.paymentMethod], ['awaiting_payment', 500, 'orange_money']);
  assert.strictEqual(WP(`echo get_post_status(${j.id});`), 'draft');
  const paid = await api.submitPublicationReference(j.payment.orderId, 'OM2611.1234.A99');
  assert.strictEqual(paid.status, 'payment_check');
  WP(`$o = wc_get_order(${j.payment.orderId}); $o->set_status('processing'); $o->save();`);
  assert.strictEqual(WP(`echo get_post_status(${j.id});`), 'publish', 'paid → published');
  assert.strictEqual(WP(`echo get_post_meta(${j.id}, 'locappci_entreprise', true) . '|' . get_post_meta(${j.id}, 'locappci_type_contrat', true);`), 'Cabinet Kone|CDD');
  assert.ok((await api.getListing(j.id)).facts.some((f) => f.label === 'Expérience' && f.value === '1 an'));

  // Job with a credit: online at once, credit used.
  WP(`update_user_meta(${uid}, '_locappci_standard_emploi_credits', 1);`);
  const j2 = await api.publishJob({ ...job, idempotencyKey: 'j2-' + run, title: 'Chauffeur livreur' });
  assert.deepStrictEqual([j2.status, j2.payment], ['published', null]);
  assert.strictEqual(WP(`echo (int) get_user_meta(${uid}, '_locappci_standard_emploi_credits', true);`), '0');

  const mine = await api.listMyPublications();
  console.log(mine.map((m) => `${m.universe}:${m.status}`).join(' '));
  assert.ok([p.id, e1.id, j.id, j2.id].every((id) => mine.some((m) => m.id === id)));
  console.log('PUBLISH OK');
})().catch((e) => { console.error(e); process.exit(1); });
