const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const rootDir = path.resolve(__dirname, "..");
const nodeModulesDir = path.join(rootDir, "node_modules");

if (fs.existsSync(nodeModulesDir)) {
  process.exit(0);
}

console.log("node_modules was not found. Installing dependencies automatically...");

const npmCommand = process.platform === "win32" ? "npm.cmd" : "npm";
const result = spawnSync(npmCommand, ["install"], {
  cwd: rootDir,
  stdio: "inherit",
  shell: false
});

if (result.status !== 0) {
  process.exit(result.status ?? 1);
}

console.log("Dependencies installed. Starting the project...");
