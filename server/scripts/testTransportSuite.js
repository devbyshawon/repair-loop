const { spawnSync } = require("node:child_process");
const path = require("node:path");
for (const script of ["testTransportRules.js", "testTransportApi.js"]) {
  console.log(`Running ${script}`);
  const result = spawnSync(process.execPath, [path.join(__dirname, script)], { stdio: "inherit" });
  if (result.error || result.status !== 0) process.exit(1);
}
console.log("Both F15 transport test scripts passed.");
