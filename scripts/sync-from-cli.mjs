#!/usr/bin/env node
/**
 * Keep the site in step with the agmk CLI, so the version and the command list
 * never drift again:
 * - writes `softwareVersion` (JSON-LD of index.html) from the CLI version;
 * - checks that every command of `agmk --help` has a card in index.html
 *   (`<h3><code>agmk <cmd></code></h3>`) and is listed in llms.txt.
 *
 * Usage:
 *   node scripts/sync-from-cli.mjs                 # the version published on npm
 *   node scripts/sync-from-cli.mjs --cli ../cli    # a local checkout (built)
 *   node scripts/sync-from-cli.mjs --check         # report only; exit 1 on drift
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const site = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const check = args.includes("--check");
const cliIndex = args.indexOf("--cli");
const cliDir = cliIndex === -1 ? undefined : path.resolve(args[cliIndex + 1] ?? "");

function run(cmd, cmdArgs, cwd) {
  return execFileSync(cmd, cmdArgs, {
    cwd,
    stdio: ["ignore", "pipe", "pipe"],
  }).toString();
}

let version;
let help;
if (cliDir) {
  version = JSON.parse(
    fs.readFileSync(path.join(cliDir, "package.json"), "utf8"),
  ).version;
  help = run("node", [path.join(cliDir, "dist", "index.js"), "--help"]);
} else {
  version = run("npm", ["view", "@agmkit/cli", "version"]).trim();
  help = run("npx", ["--yes", `@agmkit/cli@${version}`, "--help"]);
}

const commands = [];
let inCommands = false;
for (const line of help.split("\n")) {
  if (/^Commands:/.test(line)) inCommands = true;
  else if (inCommands) {
    const m = line.match(/^ {2}([a-z][\w-]*)\b/);
    if (m && m[1] !== "help") commands.push(m[1]);
  }
}

const indexPath = path.join(site, "index.html");
const llmsPath = path.join(site, "llms.txt");
let index = fs.readFileSync(indexPath, "utf8");
const llms = fs.readFileSync(llmsPath, "utf8");
const problems = [];

const current = index.match(/"softwareVersion": "([^"]*)"/)?.[1];
if (current !== version) {
  if (check) problems.push(`softwareVersion is ${current}, the CLI is ${version}`);
  else {
    index = index.replace(
      /"softwareVersion": "[^"]*"/,
      `"softwareVersion": "${version}"`,
    );
    fs.writeFileSync(indexPath, index);
    console.log(`softwareVersion: ${current} -> ${version}`);
  }
}
for (const cmd of commands) {
  if (!index.includes(`<h3><code>agmk ${cmd}</code></h3>`))
    problems.push(`index.html has no card for \`agmk ${cmd}\``);
  if (!llms.includes(`\`${cmd}\``))
    problems.push(`llms.txt does not list \`${cmd}\``);
}

if (problems.length > 0) {
  console.error(problems.map((p) => `✗ ${p}`).join("\n"));
  process.exitCode = 1;
} else {
  console.log(`Site in step with agmk ${version} (${commands.join(", ")}).`);
}
