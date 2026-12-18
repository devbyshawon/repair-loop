const path = require("node:path");
const { spawnSync } = require("node:child_process");

const projectRoot = path.resolve(__dirname, "../..");
const scripts = [
  "testLoanApproval.js",
  "testLoanIssuing.js",
  "testLoanReturns.js",
  "testLoanOverdue.js",
  "testLoanDeviceManagement.js",
  "testLoanAgreementApi.js",
  "testLoanDeviceManagementApi.js",
  "testLoanReviewApi.js",
  "testLoanIssuingApi.js",
  "testLoanReturnApi.js",
];

function runSuite() {
  let checks = 0;
  for (const script of scripts) {
    console.log(`Running ${script}`);
    const result = spawnSync(process.execPath, [path.join(__dirname, script)], {
      cwd: projectRoot,
      encoding: "utf8",
      maxBuffer: 5 * 1024 * 1024,
    });
    if (result.stdout) process.stdout.write(result.stdout);
    if (result.stderr) process.stderr.write(result.stderr);
    if (result.error || result.status !== 0) {
      console.error(`F4 suite stopped: ${script} failed.`, result.error?.message || "");
      process.exitCode = 1;
      return;
    }
    const reportedChecks = (result.stdout.match(/^PASS:/gm) || []).length;
    if (reportedChecks === 0) {
      console.error(`F4 suite stopped: ${script} did not report any checks.`);
      process.exitCode = 1;
      return;
    }
    checks += reportedChecks;
  }
  console.log(`All ${scripts.length} F4 test scripts passed (${checks} checks).`);
}

runSuite();
