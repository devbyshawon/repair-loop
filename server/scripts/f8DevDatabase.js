const path = require("node:path");
const mongoose = require("mongoose");

require("dotenv").config({ path: path.join(__dirname, "../.env") });

function developmentUri() {
  const value = process.env.MONGO_URI;

  if (process.env.NODE_ENV !== "development") {
    throw new Error("Run F8 development scripts in development mode only.");
  }

  if (!value) {
    throw new Error("MONGO_URI is missing.");
  }

  const uri = new URL(value);

  if (!["", "/", "/repairloop_yeana_dev"].includes(uri.pathname)) {
    throw new Error(
      "Unexpected MongoDB URI database path. Refusing to run tests."
    );
  }

  return uri.toString();
}

async function connectF8Tests() {
  const uri = developmentUri();

  if (!process.env.JWT_SECRET) {
    throw new Error("JWT_SECRET must be configured for API tests.");
  }

  const testDatabase = "repairloop_yeana_f8_tests";

  await mongoose.connect(uri, { dbName: testDatabase });

  if (mongoose.connection.name !== testDatabase) {
    await mongoose.disconnect();
    throw new Error("Wrong test database; stopped.");
  }
}

module.exports = { developmentUri, connectF8Tests };