import assert from "node:assert/strict";
import { Readable } from "node:stream";
import test from "node:test";

const { default: handleApolloProfile } = await import("../api/apollo-profile.js");
const { createSession } = await import("../api/_shared.js");

async function request(linkedinUrl, authenticated = true) {
  const req = Readable.from([Buffer.from(JSON.stringify({ linkedinUrl }))]);
  req.method = "POST";
  req.headers = { cookie: authenticated ? `ae_session=${createSession("admin@example.com")}` : "" };
  const res = {
    statusCode: 200,
    setHeader() {},
    end(body) { this.body = JSON.parse(body); }
  };
  await handleApolloProfile(req, res);
  return res;
}

test("Apollo lookup requires a signed-in session", async () => {
  const res = await request("https://linkedin.com/in/ada-lovelace", false);
  assert.equal(res.statusCode, 401);
});

test("Apollo lookup rejects non-profile and deceptive URLs before a paid call", async () => {
  process.env.APOLLO_API_KEY = "test-key";
  const originalFetch = globalThis.fetch;
  globalThis.fetch = () => { throw new Error("Apollo should not be called"); };
  try {
    for (const url of ["https://linkedin.com.evil.test/in/ada", "https://linkedin.com/company/acme", "https://linkedin.com/in/ada/extra"]) {
      const res = await request(url);
      assert.equal(res.statusCode, 400);
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Apollo lookup returns a clear configuration error without a key", async () => {
  const key = process.env.APOLLO_API_KEY;
  delete process.env.APOLLO_API_KEY;
  try {
    const res = await request("https://linkedin.com/in/ada-lovelace");
    assert.equal(res.statusCode, 503);
    assert.match(res.body.error, /APOLLO_API_KEY/);
  } finally {
    if (key) process.env.APOLLO_API_KEY = key;
  }
});

test("Apollo lookup returns only a confident exact-profile match and useful proposal context", async () => {
  process.env.APOLLO_API_KEY = "test-key";
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    assert.match(url, /linkedin_url=https%3A%2F%2Fwww.linkedin.com%2Fin%2Fada-lovelace/);
    assert.match(url, /reveal_phone_number=false/);
    assert.match(url, /reveal_personal_emails=false/);
    assert.equal(options.headers["x-api-key"], "test-key");
    return new Response(JSON.stringify({ person: {
      name: "Ada Lovelace",
      title: "VP Engineering",
      headline: "Building reliable systems",
      linkedin_url: "https://www.linkedin.com/in/ada-lovelace/",
      match_confidence: "high",
      photo_url: "https://example.com/ada.jpg",
      organization: { name: "Analytical Engines" },
      employment_history: [{ current: false, title: "Engineer", organization_name: "Babbage Labs" }],
      email: "private@example.com"
    } }), { status: 200 });
  };
  try {
    const res = await request("https://linkedin.com/in/ada-lovelace?trk=foo");
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.name, "Ada Lovelace");
    assert.equal(res.body.company, "Analytical Engines");
    assert.equal(res.body.photoUrl, "https://example.com/ada.jpg");
    assert.match(res.body.profileText, /Babbage Labs/);
    assert.equal(JSON.stringify(res.body).includes("private@example.com"), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Apollo lookup does not fill details from a different or uncertain profile", async () => {
  process.env.APOLLO_API_KEY = "test-key";
  const originalFetch = globalThis.fetch;
  try {
    for (const person of [
      { name: "Other", linkedin_url: "https://linkedin.com/in/someone-else", match_confidence: "high" },
      { name: "Ada", linkedin_url: "https://linkedin.com/in/ada-lovelace", match_confidence: "low" }
    ]) {
      globalThis.fetch = async () => new Response(JSON.stringify({ person }), { status: 200 });
      const res = await request("https://linkedin.com/in/ada-lovelace");
      assert.equal(res.statusCode, 404);
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});
