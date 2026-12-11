const { spawnSync } = require("node:child_process");
const path = require("node:path");
for (const name of ["testCostComparisonRules.js", "testCostComparisonApi.js"]) {
  console.log(`Running ${name}`);
  const result = spawnSync(process.execPath, [path.join(__dirname, name)], { stdio: "inherit" });
  if (result.error || result.status !== 0) { console.error("F8 suite stopped after a failed script."); process.exit(1); }
}
console.log("Both F8 test scripts passed.");
