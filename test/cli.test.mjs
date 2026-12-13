import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";
const cli = resolve("dist/cli.js");
const api = pathToFileURL(resolve("dist/index.js")).href;
function fixture(fn) {
  const dir = mkdtempSync(join(tmpdir(), "parafin-cli-"));
  const write = (name, body) => {
    const path = join(dir, name);
    mkdirSync(resolve(path, ".."), { recursive: true });
    writeFileSync(path, body);
  };
  const run = (...args) =>
    spawnSync(process.execPath, [cli, ...args], {
      cwd: dir,
      encoding: "utf8",
      env: { ...process.env, CI: "1" },
    });
  try {
    return fn({ dir, write, run });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
const passing = `import {it} from ${JSON.stringify(api)}; it('passes',()=>{});`;
test("CLI help and argument validation", () =>
  fixture(({ run }) => {
    assert.equal(run().status, 0);
    assert.match(run("--help").stdout, /Usage:/);
    for (const [args, message] of [
      [["bad"], "Unknown command"],
      [["run", "--bad"], "Unknown option"],
      [["run", "--grep"], "Missing value"],
    ]) {
      const r = run(...args);
      assert.equal(r.status, 1);
      assert.match(r.stderr, new RegExp(message));
    }
  }));
test("default discovery loads nested JS and TS and emits all reporters", () =>
  fixture(({ write, run, dir }) => {
    write("evals/a.eval.js", passing);
    write("evals/nested/b.eval.ts", passing.replace("passes", "typescript"));
    write("node_modules/ignored.eval.js", 'throw Error("ignored")');
    const r = run("run");
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /2\/2 passed/);
    assert.equal(
      JSON.parse(readFileSync(join(dir, "reports/evaluation.json"))).cases
        .length,
      2,
    );
    assert.match(
      readFileSync(join(dir, "reports/evaluation.html"), "utf8"),
      /PARAFIN/,
    );
  }));
test("config and CLI overrides apply with custom reporters", () =>
  fixture(({ write, run, dir }) => {
    write("case.mjs", passing);
    write(
      "parafin.config.mjs",
      `export default {include:['case.mjs'],repeat:9,reporters:[['json',{output:'out.json'}],['html',{output:'out.html',title:'Custom'}]]};`,
    );
    const r = run(
      "run",
      "--repeat",
      "2",
      "--timeout",
      "500",
      "--grep",
      "passes",
    );
    assert.equal(r.status, 0, r.stderr);
    assert.equal(
      JSON.parse(readFileSync(join(dir, "out.json"))).cases.length,
      2,
    );
    assert.match(readFileSync(join(dir, "out.html"), "utf8"), /<title>Custom/);
  }));
test("explicit config and wildcard variants deduplicate matched files", () =>
  fixture(({ write, run, dir }) => {
    write("evals/a.eval.mjs", passing);
    write("evals/sub/b.eval.mjs", passing);
    write(
      "custom.mjs",
      `export default {reporters:[['json',{output:'out.json'}]]}`,
    );
    const r = run(
      "run",
      "./evals/?.eval.mjs",
      "evals/**",
      "--config",
      "custom.mjs",
    );
    assert.equal(r.status, 0, r.stderr);
    assert.equal(
      JSON.parse(readFileSync(join(dir, "out.json"))).cases.length,
      2,
    );
  }));
test("empty selection, missing file, directory, unsupported file and import errors fail", () =>
  fixture(({ write, run }) => {
    write("bad.txt", "not a test");
    write("broken.mjs", 'throw "import broke"');
    for (const [args, message] of [
      [["run"], "No tests matched"],
      [["run", "missing.mjs"], "ENOENT"],
      [["run", "."], "Expected test file"],
      [["run", "bad.txt"], "Unsupported test file"],
      [["run", "broken.mjs"], "import broke"],
    ]) {
      const r = run(...args);
      assert.equal(r.status, 1);
      assert.match(r.stdout + r.stderr, new RegExp(message));
    }
  }));
test("focused tests fail in CI and execution errors set nonzero exit", () =>
  fixture(({ write, run }) => {
    write(
      "focus.mjs",
      `import {it} from ${JSON.stringify(api)};it.only('focus',()=>{});`,
    );
    assert.match(run("run", "focus.mjs").stdout, /Focused tests are forbidden/);
    write(
      "throws.mjs",
      `import {it} from ${JSON.stringify(api)};it('broken',()=>{throw Error('boom')});`,
    );
    const r = run("run", "throws.mjs");
    assert.equal(r.status, 1);
    assert.match(r.stdout, /ERROR[\s\S]*boom/);
  }));

test("CLI composes evaluator reporters supplied by config", () =>
  fixture(({ write, run, dir }) => {
    write("evals/a.eval.js", passing);
    write(
      "parafin.config.mjs",
      `export default {
      evaluatorReporters: [{ id: 'custom', summarize: report => ({ cases: report.cases.length }), html: summary => '<section>Custom cases: ' + summary.cases + '</section>' }],
      reporters: [['json', {output: 'custom.json'}], ['html', {output: 'custom.html'}]]
    };`,
    );
    const result = run("run");
    assert.equal(result.status, 0, result.stderr);
    assert.equal(
      JSON.parse(readFileSync(join(dir, "custom.json"))).summaries.custom.cases,
      1,
    );
    assert.match(
      readFileSync(join(dir, "custom.html"), "utf8"),
      /Custom cases: 1/,
    );
  }));
