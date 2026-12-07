import { readFileSync, writeFileSync } from "node:fs";

const { ZIVELO_E2E_ORIGIN: origin, INITIAL_PASSWORD: initial, ZIVELO_E2E_CONFIRM: confirm } = process.env;
if (!origin || !initial || confirm !== "disposable-database" || !/^http:\/\/(?:127\.0\.0\.1|localhost):\d+$/.test(origin)) {
  throw new Error("Configura las variables de e2e/README.md y usa una base local desechable.");
}

const output = process.argv[2];
if (!output) throw new Error("Indica el archivo temporal de salida.");
const test = readFileSync(new URL("./agent-workflow.js", import.meta.url), "utf8");
writeFileSync(output, test.replace("/* e2e-config */ {}", () => JSON.stringify({ origin, initial, confirm })), {
  mode: 0o600, flag: "wx",
});
