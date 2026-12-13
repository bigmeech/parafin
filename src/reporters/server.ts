import { createServer } from "node:http";
import { readFile, realpath, readdir, stat } from "node:fs/promises";
import { resolve, relative, sep, extname } from "node:path";

/** Serve generated HTML and JSON only, confined to the selected report directory. */
export async function serveReports(directory: string, port = 4173) {
  if (!Number.isInteger(port) || port < 0 || port > 65535)
    throw new Error("Port must be an integer from 0 to 65535");
  const root = await realpath(directory);
  if (!(await stat(root)).isDirectory())
    throw new Error("Report path must be a directory");
  const inside = (path: string) => {
    const name = relative(root, path);
    return name !== ".." && !name.startsWith(`..${sep}`);
  };
  const pages: string[] = [];
  for (const entry of await readdir(root, {
    recursive: true,
    withFileTypes: true,
  })) {
    if (entry.isFile() && extname(entry.name) === ".html") {
      pages.push(
        relative(root, resolve(entry.parentPath, entry.name))
          .split(sep)
          .map(encodeURIComponent)
          .join("/"),
      );
    }
  }
  pages.sort();
  const escape = (value: string) =>
    value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
  const index = `<!doctype html><html lang="en"><meta charset="utf-8"><title>Parafin reports</title><style>body{font:16px/1.7 system-ui;max-width:900px;margin:60px auto;padding:24px;background:#111b2d;color:#e3eaf5}a{color:#83d8f0}li{padding:8px}</style><h1>Parafin reports</h1><ul>${pages.map((page) => `<li><a href="/${page}">${escape(decodeURIComponent(page))}</a></li>`).join("")}</ul></html>`;
  const server = createServer(async (request, response) => {
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Cache-Control", "no-store");
    const send = (
      status: number,
      content: string | Buffer,
      type = "text/plain; charset=utf-8",
    ) => {
      response.writeHead(status, { "Content-Type": type });
      response.end(request.method === "HEAD" ? undefined : content);
    };
    if (request.method !== "GET" && request.method !== "HEAD") {
      response.setHeader("Allow", "GET, HEAD");
      send(405, "Method not allowed");
      return;
    }
    try {
      const pathname = decodeURIComponent(request.url!.split("?")[0]!);
      if (pathname === "/") {
        send(200, index, "text/html; charset=utf-8");
        return;
      }
      const file = resolve(root, `.${pathname}`);
      if (!inside(file) || ![".html", ".json"].includes(extname(file))) {
        send(404, "Report not found");
        return;
      }
      const actual = await realpath(file);
      if (!inside(actual)) {
        send(404, "Report not found");
        return;
      }
      const content = await readFile(actual);
      send(
        200,
        content,
        extname(actual) === ".html"
          ? "text/html; charset=utf-8"
          : "application/json; charset=utf-8",
      );
    } catch {
      send(404, "Report not found");
    }
  });
  await new Promise<void>((resolveReady, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      server.off("error", reject);
      resolveReady();
    });
  });
  const address = server.address() as import("node:net").AddressInfo;
  const url = `http://127.0.0.1:${address.port}`;
  return {
    url,
    pages: pages.map((page) => `${url}/${page}`),
    close: () =>
      new Promise<void>((resolveClosed, reject) =>
        server.close((error) => (error ? reject(error) : resolveClosed())),
      ),
  };
}
