const mongoose = require("mongoose");
const path = require("node:path");
require("dotenv").config({ path: path.join(__dirname, "../.env") });
function developmentUri() {
  const uri = process.env.MONGO_URI;
  const database = typeof uri === "string" ? uri.match(/\/([^/?]+)(?:\?|$)/)?.[1] : "";
  if (process.env.NODE_ENV !== "development" || database !== "repairloop_yeana_dev") throw new Error("F15 scripts require NODE_ENV=development and repairloop_yeana_dev in MONGO_URI.");
  return uri;
}
async function connectTests() {
  const uri = developmentUri();
  if (!process.env.JWT_SECRET) throw new Error("JWT_SECRET is required for F15 API tests.");
  await mongoose.connect(uri, { dbName: "repairloop_yeana_f15_tests" });
  if (mongoose.connection.name !== "repairloop_yeana_f15_tests") throw new Error("Wrong test database; stopped.");
}
module.exports = { developmentUri, connectTests };
