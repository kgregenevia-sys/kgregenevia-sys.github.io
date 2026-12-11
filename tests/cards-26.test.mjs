// Wiele wizytówek: prywatne domyślnie, publikacja tylko za zgodą (PIN + „publikuję”), linki tylko dla opublikowanej.
import 'fake-indexeddb/auto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const store = await import('../src/store.js');
const cardM = await import('../src/card.js');
await store.init(); await store.setupPin('2468');

test('K1 wiele prywatnych wizytówek, przełączanie, duplikat bez linków', async () => {
  const a = await cardM.saveCard({ ...cardM.card(), name: 'Główna', intro: 'Handel maszynami' });
  const b = await cardM.newCard('EYFEL — Niemcy'); const d = await cardM.newCard('Kopia', { from: a.id });
  assert.equal(cardM.cards().length, 3); assert.ok(cardM.cards().every((c) => c.published === false));
  assert.equal(d.intro, 'Handel maszynami'); assert.deepEqual(d.links, []);
  await cardM.setActive(b.id); assert.equal(cardM.card().name, 'EYFEL — Niemcy'); assert.equal(store.get('settings', 'card').value.id, b.id);
});
test('K2 zwykły zapis nie publikuje; publikacja wymaga PIN-u i zgody; linki tylko dla opublikowanej', async () => {
  const c = cardM.card(); await cardM.saveCard({ ...c, published: true }); assert.equal(store.get('cards', c.id).published, false);
  assert.throws(() => cardM.newLink('klient', 7, cardM.card()), /prywatna/);
  await assert.rejects(cardM.setPublished(c.id, true, { authorized: true, consent: '' }), /zgody/);
  await assert.rejects(cardM.setPublished(c.id, true, { authorized: false, consent: 'publikuję' }), /zgody/);
  const p = await cardM.setPublished(c.id, true, { authorized: true, consent: 'publikuję' }); assert.equal(p.published, true); assert.ok(p.consent.at);
  const l = cardM.newLink('klient', 7, cardM.card()); assert.equal(l.revoked, false);
  await cardM.saveCard({ ...cardM.card(), links: [l] });
  const u = await cardM.setPublished(c.id, false); assert.equal(u.published, false); assert.ok(u.links.every((x) => x.revoked));
});
test('K3 poufne dane blokują publikację; usunięcie tylko z PIN-em i nie ostatniej', async () => {
  const c = await cardM.newCard('Poufna'); await cardM.saveCard({ ...store.get('cards', c.id), intro: 'Nasza marża 18% i prowizja 3%' });
  await assert.rejects(cardM.setPublished(c.id, true, { authorized: true, consent: 'publikuję' }));
  assert.equal(store.get('cards', c.id).published, false);
  await assert.rejects(cardM.removeCard(c.id), /PIN/); await cardM.removeCard(c.id, { authorized: true }); assert.ok(!store.get('cards', c.id));
});
