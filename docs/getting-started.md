# Getting started

[Documentation index](README.md) · Next: [Framework concepts](concepts.md)

This guide checks a greeting function. You do not need an AI model, API key, or knowledge of statistics. You only need Node and basic TypeScript.

## 1. Install Parafin

Use Node **22.18 or newer**. Work in your application's directory.

Parafin is distributed through **GitHub Packages**, using npm to install it. Add this line to your project's `.npmrc` file:

```ini
@bigmeech:registry=https://npm.pkg.github.com
```

Sign in to that registry with a GitHub personal access token (classic) that has `read:packages` permission and access to the package. Use the token as the password when prompted; do not put it in committed files:

```sh
npm login --scope=@bigmeech --auth-type=legacy --registry=https://npm.pkg.github.com
npm install --save-dev @bigmeech/parafin
```

This adds Parafin to your project's development dependencies. You do not need a separate Parafin checkout or a build step.

If you are starting in an empty directory, create a `package.json` first with `npm init -y`.

The `.ts` examples in this guide use ES modules. Your `package.json` should include:

```json
{
  "type": "module"
}
```

Add that field to your existing file; do not replace the rest of its contents. If your application uses CommonJS, keep its module setting and use `.mts` for the test file and `.mjs` for the configuration instead. Pass the `.mts` test filename explicitly when running it, or add it to the `include` pattern.

## 2. Write your first test

Create `evals/greeting.eval.ts`:

```ts
import { describe, it, expect } from "@bigmeech/parafin";
import { exactMatch } from "@bigmeech/parafin/evals";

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

Here is what the test does:

1. `describe` groups tests under “Greeting”.
2. `it` gives this test a name.
3. `greet("Ada")` produces the actual answer.
4. `exactMatch` compares it with the answer we expected.
5. `evaluate` saves that comparison in the report.
6. `expect(result.value).toBe(true)` requires a match.

If you change the expected text to `"Goodbye, Ada!"`, the test fails. Keep the `expect` line: without it, Parafin records the mismatch but you have not told it to fail the test.

## 3. Run it

From your application directory:

```sh
npx parafin run evals/greeting.eval.ts
```

`npx` runs the Parafin command installed in your project. If you chose `.mts`, use `evals/greeting.eval.mts` in this command.

An npm script can use the installed executable directly:

```json
{
  "scripts": {
    "eval": "parafin run",
    "eval:serve": "parafin serve reports"
  }
}
```

When you omit the filename, Parafin looks for files ending in `.eval.ts` or `.eval.js` anywhere inside `evals`. Other supported file extensions are listed in the [API reference](api-reference.md#cli).

## 4. Configure output

Create `parafin.config.ts` in the application root:

```ts
import { defineConfig } from "@bigmeech/parafin";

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

`include` chooses the test files. `timeout: 5000` gives each test or hook up to five seconds. `allowOnly: false` catches accidentally committed focused tests. The `reporters` list chooses where to save the results.

Run `npm run eval`. Parafin finds the tests, runs them, and writes the reports. If a required check fails or a test crashes, the command reports failure to your shell or build system. Skipped and unfinished tests do not fail a run by themselves.

## 5. Read the report over HTTP

```sh
npm run eval:serve
```

Open the printed `http://127.0.0.1:4173/` URL. The index links to the combined report and generated evaluator pages. The server stays running until Ctrl+C; it does not run tests again. Evaluation execution and report serving are separate commands.

## If you use TypeScript features beyond ordinary types

The CLI uses Node's native type stripping. It does not typecheck your test files and does not transpile decorators or other TypeScript syntax requiring code generation. Run your project's TypeScript check separately. For a NestJS application, build the backend first and import its compiled services from `.mjs` evaluations, or test the running HTTP API.
