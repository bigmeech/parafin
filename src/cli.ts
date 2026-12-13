#!/usr/bin/env node
import { readdir, stat } from "node:fs/promises";
import { resolve, relative, extname } from "node:path";
import { pathToFileURL } from "node:url";
import { resetRegistry, setTestFile, run } from "./runner.js";
import {
  consoleReport,
  createProgressDisplay,
  htmlReport,
  jsonReport,
  writeEvaluatorReports,
  serveReports,
  writeReport,
} from "./reporters.js";
import type { Config } from "./types.js";
async function walk(directory: string): Promise<string[]> {
  const output: string[] = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (["node_modules", ".git", "dist", "reports"].includes(entry.name))
      continue;
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) output.push(...(await walk(path)));
    else if (entry.isFile()) output.push(path);
  }
  return output;
}
function pattern(value: string): RegExp {
  let source = "";
  const normalized = value.replaceAll("\\", "/").replace(/^\.\//, "");
  for (let i = 0; i < normalized.length; i++) {
    const c = normalized[i]!;
    if (c === "*" && normalized[i + 1] === "*") {
      i++;
      if (normalized[i + 1] === "/") {
        source += "(?:.*/)?";
        i++;
      } else source += ".*";
    } else if (c === "*") source += "[^/]*";
    else if (c === "?") source += "[^/]";
    else source += c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp("^" + source + "$");
}
async function main() {
  const args = process.argv.slice(2);
  if (args.includes("--help") || !args.length) {
    console.log(
      "Usage: parafin run [files or globs] [--config file] [--grep text] [--repeat N] [--timeout ms]\nReports: parafin serve [directory] [--port number]\nRequires Node >=22.18. TypeScript files use native type stripping.",
    );
    return;
  }
  const command = args.shift();
  if (command === "serve") {
    let directory = "reports";
    let port = 4173;
    let hasDirectory = false;
    while (args.length) {
      const arg = args.shift()!;
      if (arg === "--port") {
        const value = args.shift();
        if (value === undefined) throw new Error("Missing value for --port");
        port = Number(value);
      } else if (arg.startsWith("-") || hasDirectory)
        throw new Error(`Unknown serve argument ${arg}`);
      else {
        directory = arg;
        hasDirectory = true;
      }
    }
    const server = await serveReports(directory, port);
    process.once("SIGINT", () => void server.close());
    process.once("SIGTERM", () => void server.close());
    console.log(`\n  PARAFIN REPORTS\n  ${server.url}/\n`);
    for (const page of server.pages) console.log(`  ${page}`);
    console.log("\n  Serving locally. Press Ctrl+C to stop.\n");
    return;
  }
  if (command !== "run")
    throw new Error("Unknown command. Use parafin run --help");
  const files: string[] = [];
  const overrides: Config = {};
  let configPath: string | undefined;
  while (args.length) {
    const arg = args.shift()!;
    if (["--config", "--grep", "--repeat", "--timeout"].includes(arg)) {
      const value = args.shift();
      if (value === undefined) throw new Error(`Missing value for ${arg}`);
      if (arg === "--config") configPath = value;
      else if (arg === "--grep") overrides.grep = value;
      else if (arg === "--repeat") overrides.repeat = Number(value);
      else overrides.timeout = Number(value);
    } else if (arg.startsWith("-")) throw new Error(`Unknown option ${arg}`);
    else files.push(arg);
  }
  if (!configPath)
    for (const candidate of [
      "parafin.config.ts",
      "parafin.config.mjs",
      "parafin.config.js",
    ]) {
      try {
        await stat(candidate);
        configPath = candidate;
        break;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      }
    }
  const config: Config = {
    ...(configPath
      ? (await import(pathToFileURL(resolve(configPath)).href)).default
      : {}),
    ...overrides,
  };
  const inputs = files.length
    ? files
    : (config.include ?? ["evals/**/*.eval.ts", "evals/**/*.eval.js"]);
  const available = await walk(process.cwd());
  const selected = new Set<string>();
  for (const input of inputs) {
    if (input.includes("*") || input.includes("?")) {
      const matcher = pattern(input);
      for (const path of available)
        if (matcher.test(relative(process.cwd(), path).replaceAll("\\", "/")))
          selected.add(path);
    } else {
      const path = resolve(input);
      const info = await stat(path);
      if (!info.isFile()) throw new Error(`Expected test file: ${input}`);
      selected.add(path);
    }
  }
  resetRegistry();
  for (const path of [...selected].sort()) {
    if (![".ts", ".mts", ".js", ".mjs"].includes(extname(path)))
      throw new Error(`Unsupported test file: ${path}`);
    setTestFile(relative(process.cwd(), path));
    await import(pathToFileURL(path).href);
  }
  setTestFile();
  const showProgress =
    config.progress !== false &&
    (config.reporters === undefined ||
      config.reporters.some((reporter) => reporter[0] === "console"));
  const progress = showProgress ? createProgressDisplay() : undefined;
  let report;
  try {
    report = await run(config, progress?.onEvent);
  } finally {
    progress?.stop();
  }
  for (const reporter of config.reporters ?? [
    ["console"],
    ["json", { output: "reports/evaluation.json" }],
    ["html", { output: "reports/evaluation.html" }],
  ]) {
    if (reporter[0] === "console")
      console.log(
        consoleReport(report, { reporters: config.evaluatorReporters }),
      );
    else if (reporter[0] === "json")
      await writeReport(
        reporter[1].output,
        jsonReport(report, config.evaluatorReporters),
      );
    else if (reporter[0] === "html") {
      await writeReport(
        reporter[1].output,
        htmlReport(report, reporter[1].title, config.evaluatorReporters),
      );
      console.log(
        `  HTML report: ${pathToFileURL(resolve(reporter[1].output)).href}`,
      );
      const links = await writeEvaluatorReports(
        reporter[1].output,
        report,
        config.evaluatorReporters,
      );
      for (const link of links)
        console.log(`  ${link.id}: ${pathToFileURL(resolve(link.path)).href}`);
    }
  }
  if (
    report.errors.length ||
    report.cases.some((c) => c.status === "failed" || c.status === "error")
  )
    process.exitCode = 1;
}
main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
