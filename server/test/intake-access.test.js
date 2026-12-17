const { test } = require('node:test');
const assert = require('node:assert/strict');
const { startHarness, sample } = require('./helpers/intakeHarness');

test('shared authentication, role matrix, ownership and assignment are enforced over HTTP', async t => {
  const { users, records, base, token, request, create } = await startHarness(t);
  const own = await create('Customer', sample(), true);
  const other = await create('Customer2');
  const walkIn = await create('Manager');
  const path = `/${own._id}`;
  const photo = `${path}/photos/${own.conditionPhotos[0]._id}`;
  const patch = { method: 'PATCH', json: { expectedVersion: 0, diagnosis: { findings: 'Loose connector' } } };

  await t.test('missing, invalid and expired JWTs return 401; inactive user returns 403', async () => {
    assert.equal((await request(null)).status, 401);
    assert.equal((await request(null, '', { method: 'POST', json: sample() })).status, 401);
    assert.equal((await fetch(base, { headers: { Authorization: 'Bearer invalid' } })).status, 401);
    assert.equal((await fetch(base, { headers: { Authorization: `Bearer ${token('Manager', {}, { expiresIn: -1 })}` } })).status, 401);
    users.get('Manager').isActive = false;
    assert.equal((await request('Manager')).status, 403);
    users.get('Manager').isActive = true;
  });
  await t.test('customer owner and contact derive from authenticated DB user; cannot forge another owner or role', async () => {
    assert.equal(own.customerUser, String(users.get('Customer')._id));
    assert.equal(own.customer.name, users.get('Customer').fullName);
    assert.equal(own.canEditAssessment, false);
    assert.equal((await request('Customer', '', { method: 'POST', json: { ...sample(), customerUser: String(users.get('Customer2')._id) } })).status, 403);
    assert.equal((await request('Customer', '', { method: 'POST', json: { ...sample(), role: 'Admin' } })).status, 400);
    assert.equal((await fetch(base + path, { ...patch, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token('Customer', { role: 'Admin' })}` }, body: JSON.stringify(patch.json) })).status, 403);
  });
  await t.test('customer list/detail/photo are scoped to owner; assessment and assignment are forbidden', async () => {
    const list = await (await request('Customer')).json(); assert.deepEqual(list.map(record => record._id), [own._id]);
    assert.equal((await request('Customer', path)).status, 200);
    assert.equal((await request('Customer', photo)).status, 200);
    assert.equal((await request('Customer2', path)).status, 404);
    assert.equal((await request('Customer2', photo)).status, 404);
    assert.equal((await request('Customer', `/${walkIn._id}`)).status, 404);
    assert.equal((await request('Customer', path, patch)).status, 403);
    assert.equal((await request('Customer', path + '/assignment', { method: 'PATCH', json: {} })).status, 403);
  });
  await t.test('unassigned technician sees nothing and cannot create cases or self-assign', async () => {
    assert.deepEqual(await (await request('Technician')).json(), []);
    assert.equal((await request('Technician', path)).status, 404);
    assert.equal((await request('Technician', photo)).status, 404);
    assert.equal((await request('Technician', '', { method: 'POST', json: sample() })).status, 403);
    assert.equal((await request('Technician', path + '/assignment', { method: 'PATCH', json: {} })).status, 403);
  });
  await t.test('manager validates assignment against active Technician accounts and stale versions', async () => {
    assert.equal((await request('Manager', path + '/assignment', { method: 'PATCH', json: { expectedVersion: 0, assignedTechnician: String(users.get('Customer')._id) } })).status, 400);
    users.get('Technician').isActive = false;
    assert.equal((await request('Manager', path + '/assignment', { method: 'PATCH', json: { expectedVersion: 0, assignedTechnician: String(users.get('Technician')._id) } })).status, 400);
    users.get('Technician').isActive = true;
    assert.equal((await request('Manager', path + '/assignment', { method: 'PATCH', json: { expectedVersion: 0, assignedTechnician: String(users.get('Technician')._id) } })).status, 200);
    assert.equal((await request('Manager', path + '/assignment', { method: 'PATCH', json: { expectedVersion: 0, assignedTechnician: null } })).status, 409);
  });
  await t.test('assigned technician can read case/photo and assess; another technician cannot', async () => {
    const list = await (await request('Technician')).json(); assert.deepEqual(list.map(record => record._id), [own._id]);
    assert.equal((await request('Technician', path)).status, 200);
    assert.equal((await request('Technician', photo)).status, 200);
    assert.equal((await request('Technician2', path)).status, 404);
    assert.equal((await request('Technician2', photo)).status, 404);
    assert.equal((await request('Technician2', path, patch)).status, 404);
    const saved = await request('Technician', path, { method: 'PATCH', json: { expectedVersion: 1, diagnosis: { findings: 'Connector damaged' } } });
    assert.equal(saved.status, 200);
    assert.equal((await saved.json()).canEditAssessment, true);
    assert.equal((await request('Technician', path, { method: 'PATCH', json: { expectedVersion: 2, customerUser: users.get('Technician')._id } })).status, 400);
  });
  await t.test('Manager/Admin can inspect all cases; only they can list technicians', async () => {
    for (const role of ['Manager', 'Admin']) {
      assert.equal((await (await request(role)).json()).length, 3);
      assert.equal((await request(role, `/${other._id}`)).status, 200);
      assert.equal((await request(role, photo)).status, 200);
      assert.equal((await request(role, '/technicians')).status, 200);
    }
    assert.equal((await request('Customer', '/technicians')).status, 403);
    assert.equal((await request('Technician', '/technicians')).status, 403);
  });
  await t.test('Inventory Officer and Delivery Staff cannot access intake or photos', async () => {
    for (const role of ['Inventory Officer', 'Delivery Staff']) {
      for (const target of ['', path, photo, '/technicians']) assert.equal((await request(role, target)).status, 403);
      assert.equal((await request(role, '', { method: 'POST', json: sample() })).status, 403);
      assert.equal((await request(role, path, patch)).status, 403);
    }
  });
  await t.test('ownerless legacy/walk-in cases never become customer-owned by matching email', async () => {
    records.get(walkIn._id).customer.email = users.get('Customer').email;
    assert.equal((await request('Customer', `/${walkIn._id}`)).status, 404);
    const body = { ...sample(), customerUser: String(users.get('Customer')._id) };
    const linked = await create('Manager', body);
    assert.equal((await request('Customer', `/${linked._id}`)).status, 200);
  });
  await t.test('unassignment immediately removes technician case and photo access', async () => {
    assert.equal((await request('Admin', path + '/assignment', { method: 'PATCH', json: { expectedVersion: 2, assignedTechnician: null } })).status, 200);
    assert.equal((await request('Technician', path)).status, 404);
    assert.equal((await request('Technician', photo)).status, 404);
  });
});
