const path = require("node:path");
const mongoose = require("mongoose");
require("dotenv").config({ path: path.join(__dirname, "../.env") });

function developmentUri() {
  const uri = process.env.MONGO_URI;
  const database = typeof uri === "string" ? uri.match(/\/([^/?]+)(?:\?|$)/)?.[1] : "";
  if (process.env.NODE_ENV !== "development" || database !== "repairloop_yeana_dev") {
    throw new Error("F8 development scripts require NODE_ENV=development and the repairloop_yeana_dev database in MONGO_URI.");
  }
  return uri;
}

async function connectF8Tests() {
  const uri = developmentUri();
  if (!process.env.JWT_SECRET) throw new Error("JWT_SECRET must be configured for API tests.");
  await mongoose.connect(uri, { dbName: "repairloop_yeana_f8_tests" });
  if (mongoose.connection.name !== "repairloop_yeana_f8_tests") throw new Error("Wrong test database; stopped.");
}

module.exports = { developmentUri, connectF8Tests };
