import http from "node:http";
import app from "./app";

async function runTests(): Promise<void> {
  const server = app.listen(0); // random available port
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("Failed to get server address");
  }
  const port = address.port;

  try {
    // Test GET /
    const response = await new Promise<{ statusCode: number; body: string }>(
      (resolve, reject) => {
        http.get(`http://localhost:${port}/`, (res) => {
          let body = "";
          res.on("data", (chunk: Buffer) => {
            body += chunk.toString();
          });
          res.on("end", () => {
            resolve({ statusCode: res.statusCode ?? 0, body });
          });
          res.on("error", reject);
        }).on("error", reject);
      }
    );

    // Assertions
    if (response.statusCode !== 200) {
      throw new Error(`Expected status 200, got ${response.statusCode}`);
    }
    if (response.body !== "Hello, World!") {
      throw new Error(`Expected body "Hello, World!", got "${response.body}"`);
    }

    console.log("✓ GET / returns 200 with 'Hello, World!'");
    console.log("\nAll tests passed!");
  } finally {
    server.close();
  }
}

runTests().catch((err: unknown) => {
  console.error("Test failed:", err);
  process.exit(1);
});
