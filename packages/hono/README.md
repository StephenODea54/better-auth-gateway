# @better-auth-gateway/hono

Read an [Auth Gateway](https://github.com/StephenODea54/better-auth-gateway) session and your application's permissions in a Hono API. Works on Node and on Lambda.

```bash
pnpm add @better-auth-gateway/hono
```

```ts
import type { GatewayEnv } from "@better-auth-gateway/hono";

import { createGateway } from "@better-auth-gateway/hono";
import { Hono } from "hono";

interface DncSyncPermissions {
  dnc_runs: "read" | "retry" | "start";
}

const gateway = createGateway<DncSyncPermissions>({
  application: "dnc-sync",
  url: "https://auth-gateway.data.example.com",
});

const app = new Hono<GatewayEnv<DncSyncPermissions>>()
  .use(gateway.session)
  .post("/runs", gateway.requirePermission("dnc_runs", "start"), c =>
    c.json({ startedBy: c.var.user.email }));
```

`gateway.session` responds `401` without a gateway session and `403` when the person is not a member of the application. `requirePermission` responds `403` when they lack the action.

See [React and Hono apps](https://github.com/StephenODea54/better-auth-gateway#react-and-hono-apps) for the gateway setup this needs.
