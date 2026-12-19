const path = require("node:path");
require("dotenv").config({ path: path.join(__dirname, "../.env") });
const { createReverseGeocoder } = require("../src/services/transportGeocoding");
// One real external request. No database writes and no key printed.
createReverseGeocoder()({ latitude: 23.8103, longitude: 90.4125 }).then(result => {
  console.log("PASS: live Geoapify reverse-geocoding returned an address for the demonstration pin.");
  console.log(`Suggested address: ${result.address}`);
}).catch(error => { console.error("LIVE CHECK FAILED:", error.message); process.exitCode = 1; });
