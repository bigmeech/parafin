import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { serveReports } from "../dist/reporters.js";

test("report server serves a linked index, nested HTML and JSON on loopback only", async () => {
  const dir = await mkdtemp(join(tmpdir(), "parafin-server-"));
  const root = join(dir, "reports");
  await mkdir(join(root, "evaluators"), { recursive: true });
  await writeFile(join(root, "index.html"), "<h1>Combined report</h1>");
  await writeFile(
    join(root, "evaluators", "quality report.html"),
    "<h1>Quality</h1>",
  );
  await writeFile(join(root, "results.json"), "{}");
  await writeFile(join(root, "private.txt"), "private");
  await writeFile(join(dir, "outside.html"), "outside");
  await symlink(join(dir, "outside.html"), join(root, "escape.html"));
  await mkdir(join(root, "directory.html"));
  const server = await serveReports(root, 0);
  try {
    assert.match(server.url, /^http:\/\/127\.0\.0\.1:\d+$/);
    assert.equal(server.pages.length, 2);
    const index = await fetch(server.url + "/");
    assert.match(await index.text(), /quality%20report.html/);
    const html = await fetch(
      server.url + "/evaluators/quality%20report.html?cache=no",
    );
    assert.equal(html.status, 200);
    assert.equal(await html.text(), "<h1>Quality</h1>");
    assert.equal(html.headers.get("cache-control"), "no-store");
    assert.match(html.headers.get("content-type"), /text\/html/);
    const json = await fetch(server.url + "/results.json");
    assert.deepEqual(await json.json(), {});
    const head = await fetch(server.url + "/index.html", { method: "HEAD" });
    assert.equal(head.status, 200);
    assert.equal(await head.text(), "");
    const post = await fetch(server.url + "/", { method: "POST" });
    assert.equal(post.status, 405);
    assert.equal(post.headers.get("allow"), "GET, HEAD");
    for (const path of [
      "/private.txt",
      "/missing.html",
      "/escape.html",
      "/%2e%2e%2foutside.html",
      "/%",
      "/directory.html",
    ])
      assert.equal((await fetch(server.url + path)).status, 404, path);
    await assert.rejects(
      serveReports(root, Number(new URL(server.url).port)),
      /EADDRINUSE/,
    );
    await assert.rejects(serveReports(root, -1), /Port/);
    await assert.rejects(serveReports(join(root, "index.html")), /directory/);
  } finally {
    await server.close();
    await rm(dir, { recursive: true, force: true });
  }
  await assert.rejects(server.close(), /not running/);
});

test("CLI serves reports, prints HTTP links and rejects malformed options", async () => {
  const dir = await mkdtemp(join(tmpdir(), "parafin-serve-cli-"));
  await mkdir(join(dir, "reports"));
  await writeFile(join(dir, "reports", "index.html"), "report");
  const cli = resolve("dist/cli.js");
  try {
    for (const args of [
      ["serve", "--port"],
      ["serve", "--bad"],
      ["serve", "one", "two"],
      ["serve", "--port", "invalid"],
    ]) {
      const result = spawnSync(process.execPath, [cli, ...args], {
        cwd: dir,
        encoding: "utf8",
      });
      assert.equal(result.status, 1);
    }
    for (const args of [
      ["serve", "--port", "0"],
      ["serve", "reports", "--port", "0"],
    ]) {
      const child = spawn(process.execPath, [cli, ...args], {
        cwd: dir,
        stdio: ["ignore", "pipe", "pipe"],
      });
      try {
        const [data] = await once(child.stdout, "data", {
          signal: AbortSignal.timeout(5000),
        });
        const url = data.toString().match(/http:\/\/127\.0\.0\.1:\d+/)[0];
        assert.equal((await fetch(url + "/index.html")).status, 200);
      } finally {
        child.kill(args.includes("reports") ? "SIGINT" : "SIGTERM");
        await once(child, "exit");
      }
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
