const mongoose = require('mongoose');
const path = require('node:path');

require('dotenv').config({ path: path.join(__dirname, '../.env') });

async function connectTests() {
  if (!process.env.MONGO_URI) {
    throw new Error('MONGO_URI is required.');
  }

  if (!process.env.JWT_SECRET) {
    throw new Error('JWT_SECRET is required.');
  }

  await mongoose.connect(process.env.MONGO_URI, {
    dbName: 'repairloop_shawon_f16_tests',
  });

  if (mongoose.connection.name !== 'repairloop_shawon_f16_tests') {
    throw new Error('Wrong F16 test database; stopped.');
  }

  console.log('Connected to isolated F16 test database:', mongoose.connection.name);
}

module.exports = { connectTests };
