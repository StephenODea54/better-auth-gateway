import { createGatewayClient } from "@better-auth-gateway/react";
import { useState } from "react";

import type { E2EStatements } from "./statements.ts";

import { APPLICATION, GATEWAY_URL } from "./statements.ts";

const gateway = createGatewayClient<E2EStatements>({ application: APPLICATION, url: GATEWAY_URL });

export function App() {
  const session = gateway.useSession();
  const access = gateway.useAccess();
  const [result, setResult] = useState("");

  async function call(method: "GET" | "POST") {
    const response = await fetch("/api/items", { method });

    setResult(`${method} ${response.status} ${await response.text()}`);
  }

  if (access.status === "pending") {
    return <p>Loading</p>;
  }

  if (access.status === "signed-out") {
    return <button onClick={() => gateway.signIn()} type="button">Sign in</button>;
  }

  if (access.status === "no-access") {
    return <p>No access</p>;
  }

  if (access.status === "error") {
    return <p>{`Error ${access.error.status}`}</p>;
  }

  return (
    <main>
      <p data-testid="email">{session.data?.user.email}</p>
      <p data-testid="can-read">{String(access.can("e2e_items", "read"))}</p>
      <p data-testid="can-write">{String(access.can("e2e_items", "write"))}</p>
      <button onClick={() => call("GET")} type="button">Read items</button>
      <button onClick={() => call("POST")} type="button">Write item</button>
      <output data-testid="result">{result}</output>
    </main>
  );
}
