// « Demander un service » (gateway 0.16.0) through the app's HTTP client. After services-seed.php.
const Module = require('module'); const path = require('path'); const OUT = process.env.OUT_DIR || path.join(__dirname, 'out'); const orig = Module._resolveFilename;
Module._resolveFilename = function (req, ...a) { if (req.startsWith('@/')) req = path.join(OUT, req.slice(2)); return orig.call(this, req, ...a); };
const assert = require('assert');
const { execFileSync } = require('child_process');
const { createHttpApi } = require('@/api/http');
const { setSessionToken } = require('@/api/token');
const api = createHttpApi(process.env.API_URL || 'http://127.0.0.1:8098/wp-json/locappci/');
const WP = (code) => execFileSync('php', ['wp-cli.phar', '--allow-root', '--path=site', 'eval', code], { cwd: process.env.WP_DIR || require('os').homedir() + '/wp' }).toString().trim();
const ID = JSON.parse(process.env.SERVICE_IDS);
(async () => {
  const base = { idempotencyKey: 'srq-test-1', title: 'Réparer une fuite', categoryId: 'plomberie', city: 'Cocody', budget: '10 000 FCFA',
    urgency: 'Urgent', phone: '0700000088', description: 'Fuite sous l’évier de la cuisine, à réparer cette semaine.', serviceId: String(ID.plombier) };
  await assert.rejects(api.sendServiceRequest(base), (e) => e.code === 'unauthorized', 'signed in only');
  const s = await api.createAccount({ name: 'Client Services', phone: '+225 07 00 00 00 66', password: 'client-pass-1' }).catch(() =>
    api.login({ identifier: '+2250700000066', password: 'client-pass-1' }));
  setSessionToken(s.token);

  for (const [change, msg] of [[{ title: 'ab' }, /service recherché/], [{ city: '' }, /ville/], [{ phone: '12' }, /Numéro invalide/], [{ description: 'court' }, /Décrivez/], [{ whatsapp: 'xx' }, /WhatsApp/]]) {
    await assert.rejects(api.sendServiceRequest({ ...base, ...change, idempotencyKey: 'bad-' + Math.random() }), (e) => e.code === 'validation' && msg.test(e.message));
  }
  const r = await api.sendServiceRequest(base);
  assert.deepStrictEqual([r.reference, r.category], ['DS-' + r.id, 'Plomberie']);
  const again = await api.sendServiceRequest(base);
  assert.strictEqual(again.id, r.id, 'same key → same request');

  // The record is the website's own: same type, title, status and fields as its form writes.
  const rec = JSON.parse(WP(`$p = get_post(${r.id}); $m = []; foreach (['request_status','user_name','service_category','city','budget','urgency','phone','whatsapp','description','service_id','from_app'] as $k) $m[$k] = get_post_meta($p->ID, '_locappci_' . $k, true); echo json_encode(['type' => $p->post_type, 'status' => $p->post_status, 'title' => $p->post_title, 'meta' => $m]);`));
  console.log(JSON.stringify(rec));
  assert.deepStrictEqual([rec.type, rec.status, rec.title], ['loc_service_request', 'publish', 'Demande service - Réparer une fuite']);
  assert.deepStrictEqual([rec.meta.request_status, rec.meta.user_name, rec.meta.service_category, rec.meta.city, rec.meta.urgency, rec.meta.phone, rec.meta.whatsapp, rec.meta.service_id],
    ['pending', 'Client Services', 'Plomberie', 'Cocody', 'Urgent', '+225 07 00 00 00 88', '', String(ID.plombier)]);

  // No category, unknown urgency → the site's defaults; a hidden service is not linked.
  const r2 = await api.sendServiceRequest({ ...base, idempotencyKey: 'srq-test-2', categoryId: undefined, urgency: 'Demain', serviceId: String(ID.suspendu), whatsapp: '+44 7700 900123' });
  const m2 = JSON.parse(WP(`echo json_encode([get_post_meta(${r2.id}, '_locappci_service_category', true), get_post_meta(${r2.id}, '_locappci_urgency', true), get_post_meta(${r2.id}, '_locappci_service_id', true), get_post_meta(${r2.id}, '_locappci_whatsapp', true)]);`));
  assert.deepStrictEqual(m2.slice(0, 3), ['Autre service', 'Normal', '']);
  assert.ok(/^\+44/.test(m2[3]), 'foreign WhatsApp accepted');
  console.log('SERVICE REQUESTS OK');
})().catch((e) => { console.error(e); process.exit(1); });
