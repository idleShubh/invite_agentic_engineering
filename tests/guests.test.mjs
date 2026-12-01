import assert from "node:assert/strict";
import { Readable } from "node:stream";
import test from "node:test";

process.env.SUPABASE_URL = "https://supabase.test";
process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-key";

const { default: handleGuests } = await import("../api/guests.js");
const { createSession } = await import("../api/_shared.js");

test("creating a guest keeps existing proposals when the name slug is taken", async () => {
  const originalFetch = globalThis.fetch;
  const rows = new Map([
    ["ada-lovelace", { id: "existing-1", slug: "ada-lovelace" }],
    ["ada-lovelace-2", { id: "existing-2", slug: "ada-lovelace-2" }]
  ]);
  const attemptedSlugs = [];

  globalThis.fetch = async (_url, options) => {
    assert.equal(options.method, "POST");
    const row = JSON.parse(options.body);
    attemptedSlugs.push(row.slug);
    if (rows.has(row.slug)) {
      return new Response(
        JSON.stringify({
          code: "23505",
          message: 'duplicate key value violates unique constraint "guests_slug_key"'
        }),
        { status: 409 }
      );
    }
    rows.set(row.slug, row);
    return new Response(JSON.stringify([row]), { status: 201 });
  };

  try {
    const guest = {
      id: "new-guest-id",
      name: "Ada Lovelace",
      role: "Engineer",
      company: "Analytical Engines",
      slug: "ada-lovelace",
      photoUrl: "https://example.com/ada.jpg",
      status: "Reach Out",
      proposal: {},
      published: true,
      viewed: 0
    };
    const req = Readable.from([Buffer.from(JSON.stringify(guest))]);
    req.method = "POST";
    req.headers = { cookie: `ae_session=${createSession("admin@example.com")}` };
    const res = {
      statusCode: 200,
      setHeader() {},
      end(body) { this.body = JSON.parse(body); }
    };

    await handleGuests(req, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.slug, "ada-lovelace-3");
    assert.deepEqual(attemptedSlugs, ["ada-lovelace", "ada-lovelace-2", "ada-lovelace-3"]);
    assert.equal(rows.get("ada-lovelace").id, "existing-1");
    assert.equal(rows.get("ada-lovelace-2").id, "existing-2");
    assert.equal(rows.get("ada-lovelace-3").id, "new-guest-id");
  } finally {
    globalThis.fetch = originalFetch;
  }
});
