# @better-auth-gateway/react

Read an [Auth Gateway](https://github.com/StephenODea54/better-auth-gateway) session from your app's browser code.

```bash
pnpm add @better-auth-gateway/react
```

```tsx
import { createGatewayClient } from "@better-auth-gateway/react";

interface DncSyncPermissions {
  dnc_runs: "read" | "retry" | "start";
}

export const gateway = createGatewayClient<DncSyncPermissions>({
  application: "dnc-sync",
  url: "https://auth-gateway.data.example.com",
});

function Runs() {
  const access = gateway.useAccess();

  if (access.status === "signed-out") {
    return <button onClick={() => gateway.signIn()} type="button">Sign in</button>;
  }

  if (access.status === "no-access") {
    return <p>You do not have access to DNC Sync.</p>;
  }

  if (access.status !== "member") {
    return null;
  }

  return access.can("dnc_runs", "start") ? <StartRunButton /> : <RunList />;
}
```

See [React and Hono apps](https://github.com/StephenODea54/better-auth-gateway#react-and-hono-apps) for the gateway setup this needs.
