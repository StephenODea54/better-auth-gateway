import process from "node:process";

import { env } from "@/config/env.ts";
import { db } from "@/db/clients/db-client.ts";
import { applySeed } from "@/features/seed/lib/apply-seed.ts";
import { loadSeed } from "@/features/seed/lib/seed-file.ts";

function isLoopback(url: string) {
  const { hostname } = new URL(url);

  return hostname === "localhost"
    || hostname.endsWith(".localhost")
    || hostname === "127.0.0.1"
    || hostname === "[::1]";
}

function log(fields: Record<string, unknown>) {
  process.stdout.write(`${JSON.stringify({ "event.name": "db.seed", "timestamp": new Date().toISOString(), ...fields })}\n`);
}

async function main() {
  const startedAt = performance.now();

  try {
    if (!env.SEED_FILE) {
      throw new Error("Set SEED_FILE to the path of a seed file.");
    }

    if (!isLoopback(env.BETTER_AUTH_URL)) {
      throw new Error(`Refusing to seed: BETTER_AUTH_URL is ${env.BETTER_AUTH_URL}, and seed files only run against a gateway on localhost.`);
    }

    const seed = await loadSeed(env.SEED_FILE, { reservedSlugs: [env.SSO_PROVIDER_ID] });
    const changes = await applySeed(seed);

    log({
      "applications": seed.applications.map(application => application.slug),
      changes,
      "duration_ms": Math.round(performance.now() - startedAt),
      "outcome": "ok",
      "seed.file": env.SEED_FILE,
    });
  }
  catch (error) {
    const message = error instanceof Error ? error.message : String(error);

    process.stderr.write(`${message}\n`);
    log({
      "duration_ms": Math.round(performance.now() - startedAt),
      "error.message": message,
      "outcome": "error",
      "seed.file": env.SEED_FILE,
    });
    process.exitCode = 1;
  }
  finally {
    await db.$client.end();
  }
}

void main();
