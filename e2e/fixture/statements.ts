export const GATEWAY_URL = "http://localhost:3100";

export const APP_PORT = 5180;

export const APP_URL = `http://localhost:${APP_PORT}`;

export const API_PORT = 8787;

export const APPLICATION = "e2e-check";

export interface E2EStatements {
  e2e_items: "read" | "write";
}
