import { json, readBody, requireSession, supabaseFetch } from "./_shared.js";

export default async function handler(req, res) {
  if (!requireSession(req, res)) return;

  try {
    if (req.method === "GET") {
      const guests = await fetchGuestRows();
      return json(res, 200, guests.map(fromRow));
    }

    if (req.method === "POST") {
      const guest = await readBody(req);
      const rows = await insertGuestRow(toRow(guest));
      return json(res, 200, fromRow(rows[0]));
    }

    if (req.method === "PATCH") {
      const { id, patch } = await readBody(req);
      if (!id || !patch) return json(res, 400, { error: "Missing id or patch." });
      const row = toRow({ ...patch, updatedAt: new Date().toISOString() }, true);
      const rows = await writeGuestRow(
        `guests?id=eq.${encodeURIComponent(id)}`,
        row,
        "PATCH",
        id
      );
      return json(res, 200, fromRow(rows[0]));
    }

    if (req.method === "DELETE") {
      const { id } = await readBody(req);
      if (!id) return json(res, 400, { error: "Missing id." });
      await supabaseFetch(`guests?id=eq.${encodeURIComponent(id)}`, {
        method: "DELETE",
        headers: { Prefer: "return=minimal" }
      });
      return json(res, 200, { ok: true });
    }

    return json(res, 405, { error: "Method not allowed." });
  } catch (error) {
    return json(res, 500, { error: error.message || "Guest request failed." });
  }
}

async function insertGuestRow(row) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const slug = attempt === 0 ? row.slug : `${row.slug}-${attempt + 1}`;
    try {
      return await writeGuestRow("guests", { ...row, slug });
    } catch (error) {
      if (!String(error?.message || "").includes('unique constraint "guests_slug_key"')) throw error;
    }
  }
  throw new Error("Could not find an available proposal URL for this guest.");
}

async function fetchGuestRows() {
  try {
    return await supabaseFetch(
      "guests?select=id,name,email,role,company,linkedin_url,notes,status,photo_url,pdf_name,slug,proposal,published,viewed,created_at,updated_at&order=created_at.desc"
    );
  } catch (error) {
    if (!String(error?.message || "").toLowerCase().includes("notes")) throw error;
    return supabaseFetch(
      "guests?select=id,name,email,role,company,linkedin_url,status,photo_url,pdf_name,slug,proposal,published,viewed,created_at,updated_at&order=created_at.desc"
    );
  }
}

async function writeGuestRow(path, row, method = "POST", id = "") {
  try {
    return await supabaseFetch(path, {
      method,
      body: JSON.stringify(row)
    });
  } catch (error) {
    if (!String(error?.message || "").toLowerCase().includes("notes")) throw error;
    if (method === "PATCH" && Object.prototype.hasOwnProperty.call(row, "notes")) {
      return patchNotesIntoProposal(id, row);
    }
    return supabaseFetch(path, {
      method,
      body: JSON.stringify(withoutNotes(row))
    });
  }
}

export function toRow(guest, partial = false) {
  const row = {
    id: guest.id,
    name: guest.name,
    email: guest.email,
    role: guest.role,
    company: guest.company,
    linkedin_url: guest.linkedinUrl,
    notes: guest.notes,
    status: guest.status,
    photo_url: guest.photoUrl,
    pdf_name: guest.pdfName,
    pdf_text: guest.pdfText,
    slug: guest.slug,
    proposal: guest.proposal,
    published: guest.published,
    viewed: guest.viewed,
    created_at: guest.createdAt,
    updated_at: guest.updatedAt
  };
  return partial ? compact(row) : row;
}

export function fromRow(row) {
  return {
    id: row.id,
    name: row.name,
    email: row.email || "",
    role: row.role,
    company: row.company,
    linkedinUrl: row.linkedin_url || "",
    notes: row.notes || row.proposal?.crmNotes || "",
    status: row.status,
    photoUrl: row.photo_url,
    pdfName: row.pdf_name || "",
    pdfText: row.pdf_text || "",
    slug: row.slug,
    proposal: row.proposal,
    published: row.published,
    viewed: row.viewed || 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function compact(row) {
  return Object.fromEntries(Object.entries(row).filter(([, value]) => value !== undefined));
}

function withoutNotes(row) {
  const { notes, ...rest } = row;
  return rest;
}

async function patchNotesIntoProposal(id, row) {
  if (!id) throw new Error("Missing id for notes update.");
  const currentRows = await supabaseFetch(`guests?id=eq.${encodeURIComponent(id)}&select=proposal&limit=1`);
  if (!currentRows[0]) throw new Error("Guest not found.");
  const proposal = {
    ...(currentRows[0].proposal || {}),
    crmNotes: row.notes || ""
  };
  return supabaseFetch(`guests?id=eq.${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify({
      ...withoutNotes(row),
      proposal
    })
  });
}
