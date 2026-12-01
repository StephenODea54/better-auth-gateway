# @better-auth-gateway/react

Read an [Auth Gateway](https://github.com/StephenODea54/better-auth-gateway) session from your app's browser code.

```bash
pnpm add @better-auth-gateway/react
```

```tsx
import { createGatewayClient } from "@better-auth-gateway/react";

interface BillingPermissions {
  invoices: "issue" | "read" | "void";
}

export const gateway = createGatewayClient<BillingPermissions>({
  application: "billing",
  url: "https://auth.example.com",
});

function Invoices() {
  const access = gateway.useAccess();

  if (access.status === "signed-out") {
    return <button onClick={() => gateway.signIn()} type="button">Sign in</button>;
  }

  if (access.status === "no-access") {
    return <p>You do not have access to Billing.</p>;
  }

  if (access.status !== "member") {
    return null;
  }

  return access.can("invoices", "issue") ? <IssueInvoiceButton /> : <InvoiceList />;
}
```

See [React and Hono apps](https://github.com/StephenODea54/better-auth-gateway#react-and-hono-apps) for the gateway setup this needs.
