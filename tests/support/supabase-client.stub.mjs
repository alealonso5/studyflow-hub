// Only loaded by the verification harness, never by the application bundle.
let client;

export function setSupabaseTestClient(nextClient) {
  client = nextClient;
}

export function getSupabaseClient() {
  if (!client) throw new Error("No verification client has been configured.");
  return client;
}
