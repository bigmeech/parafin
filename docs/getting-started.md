# Getting started

[Documentation index](README.md) · Next: [Framework concepts](concepts.md)

## 1. Prepare Parafin

Use Node 22.18 or newer. In the Parafin checkout:

```sh
npm ci
npm run build
```

For a sibling application, install the local package from that application's directory:

```sh
npm install --save-dev ../parafin
```

This records a `file:../parafin` dependency. Keep the sibling checkout available and rebuild Parafin after changing its source. A standalone application checkout cannot install that dependency without the corresponding sibling directory.

For this tutorial, you can also work directly in the Parafin checkout: its package name resolves to its own built exports.

## 2. Write the first evaluation

Create `evals/greeting.eval.ts`:

```ts
import { describe, it, expect } from "parafin";
import { exactMatch } from "parafin/evals";

function greet(name: string): string {
  return `Hello, ${name}!`;
}

describe("Greeting", () => {
  it("greets the named person", async ({ evaluate }) => {
    const result = await evaluate(exactMatch<string>(), {
      expected: "Hello, Ada!",
      actual: greet("Ada"),
    });
    expect(result.value).toBe(true);
  });
});
```

`evaluate` records an observation. `expect` decides whether that observation meets your requirement. Remove the assertion and an incorrect greeting can still produce a passed test: the evaluator completed successfully, even though its result was `false`.

## 3. Run it

From the Parafin checkout:

```sh
node dist/cli.js run evals/greeting.eval.ts
```

From an application with the local dependency:

```sh
node node_modules/parafin/dist/cli.js run evals/greeting.eval.ts
```

An npm script can use the installed executable directly:

```json
{
  "scripts": {
    "eval": "parafin run",
    "eval:serve": "parafin serve reports"
  }
}
```

Without explicit files, default discovery is `evals/**/*.eval.ts` and `evals/**/*.eval.js`. Add a config include pattern for `.mjs` or `.mts` discovery, or pass those files explicitly.

## 4. Configure output

Create `parafin.config.ts` in the application root:

```ts
import { defineConfig } from "parafin";

export default defineConfig({
  include: ["evals/**/*.eval.ts"],
  timeout: 5000,
  progress: true,
  allowOnly: false,
  reporters: [
    ["console"],
    ["json", { output: "reports/results.json" }],
    ["html", { output: "reports/index.html", title: "My evaluations" }],
  ],
});
```

Run `npm run eval`. The runner loads the config, discovers files, executes tests and writes the reports. Failed assertions, execution errors and failed aggregate assertions cause a nonzero exit code. Skips and todo cases do not fail a run by themselves.

## 5. Read the report over HTTP

```sh
npm run eval:serve
```

Open the printed `http://127.0.0.1:4173/` URL. The index links to the combined report and generated evaluator pages. The server stays running until Ctrl+C; it does not run tests again. Evaluation execution and report serving are separate commands.

## TypeScript limits

The CLI uses Node's native type stripping. It does not typecheck your test files and does not transpile decorators or other TypeScript syntax requiring code generation. Run your project's TypeScript check separately. For a NestJS application, build the backend first and import its compiled services from `.mjs` evaluations, or test the running HTTP API.
