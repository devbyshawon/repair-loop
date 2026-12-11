const assert = require('node:assert/strict');
const { once } = require('node:events');
const { randomBytes } = require('node:crypto');
const express = require('express');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../../src/models/User');
const RepairCase = require('../../src/modules/intake/RepairCase');
const { createIntakeRouter } = require('../../src/modules/intake/routes');

const sample = () => ({ customer: { name: 'Walk-in customer' }, device: {
  category: 'Laptop', brand: 'Dell', model: 'Inspiron 15', reportedFaults: 'Not charging', accessories: ['Charger'],
}, intake: { method: 'Walk-in' } });
const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j3XcAAAAASUVORK5CYII=', 'base64');

async function startHarness(t, services = {}) {
  const oldSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = randomBytes(32).toString('hex');
  const roles = ['Customer', 'Customer2', 'Manager', 'Technician', 'Technician2', 'Inventory Officer', 'Delivery Staff', 'Admin'];
  const users = new Map(roles.map(label => [label, { _id: new mongoose.Types.ObjectId(), fullName: `${label} Test`, email: `${label.replaceAll(' ', '').toLowerCase()}@example.test`, role: label.replace(/2$/, ''), isActive: true }]));
  const lookup = id => [...users.values()].find(user => String(user._id) === String(id));
  // Authentication is the real central middleware; only its database lookup is replaced.
  t.mock.method(User, 'findById', async id => lookup(id));
  const Users = {
    findById: async id => lookup(id),
    find: filter => ({ select: () => ({ sort: async () => [...users.values()].filter(user => Object.entries(filter).every(([key, value]) => user[key] === value)).map(user => ({ _id: user._id, fullName: user.fullName })) }) }),
  };
  const records = new Map();
  const matches = (record, filter) => Object.entries(filter).every(([key, value]) => key === 'conditionPhotos._id' ? !!record.conditionPhotos.id(value) : String(record[key]) === String(value));
  const Model = {
    create: async fields => {
      const record = new RepairCase({ ...fields, __v: 0 }); await record.validate();
      record.save = async () => { record.__v += 1; return record; };
      records.set(String(record._id), record); return record;
    },
    find: filter => ({ sort: async () => [...records.values()].filter(record => matches(record, filter)) }),
    findOne: filter => {
      const record = [...records.values()].find(record => matches(record, filter));
      const query = Promise.resolve(record);
      query.select = async () => record;
      return query;
    },
  };
  const app = express(); app.use(express.json()); app.use('/api/cases', createIntakeRouter(Model, Users, services));
  app.use((err, _req, res, _next) => res.status(500).json({ message: err.message }));
  const server = app.listen(0, '127.0.0.1'); await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api/cases`;
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    if (oldSecret === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = oldSecret;
  });
  const token = (label, extra = {}, options = {}) => jwt.sign({ id: users.get(label)._id.toString(), ...extra }, process.env.JWT_SECRET, { expiresIn: '1h', ...options });
  const request = (label, path = '', options = {}) => {
    const { json, ...rest } = options;
    return fetch(base + path, { ...rest, headers: {
      ...(label ? { Authorization: `Bearer ${token(label)}` } : {}),
      ...(json !== undefined ? { 'Content-Type': 'application/json' } : {}), ...options.headers,
    }, ...(json !== undefined ? { body: JSON.stringify(json) } : {}) });
  };
  const create = async (label, fields = sample(), photo = false) => {
    let response;
    if (photo) { const body = new FormData(); body.set('case', JSON.stringify(fields)); body.set('photos', new Blob([image], { type: 'image/png' }), 'condition.png'); response = await request(label, '', { method: 'POST', body }); }
    else response = await request(label, '', { method: 'POST', json: fields });
    const data = await response.json(); assert.equal(response.status, 201, JSON.stringify(data)); return data;
  };
  return { users, records, base, token, request, create };
}
module.exports = { startHarness, sample, image };
