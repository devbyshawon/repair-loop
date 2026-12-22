const { spawnSync } = require('node:child_process');
const path = require('node:path');
for (const script of ['testWarrantyRules.js','testWarrantyApi.js']) {
  console.log(`Running ${script}`);
  const result = spawnSync(process.execPath,[path.join(__dirname,script)],{stdio:'inherit'});
  if (result.status !== 0) process.exit(result.status || 1);
}
console.log('Both F16 warranty test scripts passed.');
