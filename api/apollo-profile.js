import { json, readBody, requireSession } from "./_shared.js";

function normalizeLinkedInUrl(value) {
  try {
    const url = new URL(String(value || "").trim());
    if (!(["https:", "http:"].includes(url.protocol) && ["linkedin.com", "www.linkedin.com"].includes(url.hostname.toLowerCase()))) return "";
    const match = url.pathname.match(/^\/in\/([a-zA-Z0-9_-]+)\/?$/);
    return match ? `https://www.linkedin.com/in/${match[1].toLowerCase()}` : "";
  } catch {
    return "";
  }
}

function clean(value, maxLength = 300) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, maxLength);
}

function profileContext(person, name, role, company) {
  const lines = [
    `Apollo profile match: ${name}`,
    `Current role: ${role} at ${company}`,
    person.headline ? `Headline: ${clean(person.headline, 500)}` : ""
  ];
  for (const job of (Array.isArray(person.employment_history) ? person.employment_history : []).slice(0, 8)) {
    const title = clean(job.title);
    const organization = clean(job.organization_name);
    if (title || organization) lines.push(`${job.current ? "Current" : "Previous"} experience: ${[title, organization].filter(Boolean).join(" at ")}`);
  }
  return lines.filter(Boolean).join("\n");
}

export default async function handler(req, res) {
  if (req.method !== "POST") return json(res, 405, { error: "Method not allowed." });
  if (!requireSession(req, res)) return;

  let input;
  try {
    input = await readBody(req);
  } catch {
    return json(res, 400, { error: "Invalid request body." });
  }
  const linkedinUrl = normalizeLinkedInUrl(input.linkedinUrl);
  if (!linkedinUrl) return json(res, 400, { error: "Enter a LinkedIn person profile URL, such as linkedin.com/in/name." });

  const apiKey = process.env.APOLLO_API_KEY;
  if (!apiKey) return json(res, 503, { error: "Apollo is not configured. Add APOLLO_API_KEY to the server environment." });

  const params = new URLSearchParams({ linkedin_url: linkedinUrl, reveal_personal_emails: "false", reveal_phone_number: "false" });
  try {
    const response = await fetch(`https://api.apollo.io/api/v1/people/match?${params}`, {
      method: "POST",
      headers: { "x-api-key": apiKey, accept: "application/json" },
      signal: AbortSignal.timeout(15000)
    });
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) return json(res, 502, { error: "Apollo rejected the API key. Check APOLLO_API_KEY." });
      if (response.status === 429) return json(res, 429, { error: "Apollo's lookup limit was reached. Try again later." });
      return json(res, 502, { error: "Apollo could not complete this lookup." });
    }

    const person = (await response.json())?.person;
    const matchedUrl = normalizeLinkedInUrl(person?.linkedin_url);
    if (!person || !matchedUrl || matchedUrl !== linkedinUrl || !["high", "medium"].includes(person.match_confidence)) {
      return json(res, 404, { error: "No confident Apollo match for this LinkedIn URL. Add guest details manually or attach a PDF." });
    }

    const name = clean(person.name);
    const role = clean(person.title);
    const company = clean(person.organization?.name || person.employment_history?.find((job) => job.current)?.organization_name);
    const photoUrl = /^https:\/\//i.test(person.photo_url || "") ? person.photo_url : "";
    return json(res, 200, {
      name,
      role,
      company,
      linkedinUrl,
      photoUrl,
      profileText: profileContext(person, name, role, company),
      confidence: person.match_confidence
    }, { "Cache-Control": "no-store" });
  } catch {
    return json(res, 502, { error: "Apollo lookup failed or timed out. Try again later." });
  }
}
