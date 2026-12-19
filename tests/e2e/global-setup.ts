/** Start every run with an empty Mailpit inbox (the test DB is reset by the webServer command). */
export default async function globalSetup() {
  const res = await fetch("http://localhost:8025/api/v1/messages", { method: "DELETE" }).catch(() => null);
  if (!res?.ok) throw new Error("Mailpit is not reachable on :8025 (run: docker compose up -d)");
}
