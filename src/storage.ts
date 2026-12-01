import { Guest } from "./types";
import { defaultProposal } from "./sampleData";

export async function loadGuests(): Promise<Guest[]> {
  const response = await fetch("/api/guests");
  if (!response.ok) {
    const error = await readApiJson(response).catch(() => null);
    throw new Error(error?.error || "Could not load guests.");
  }
  return ((await readApiJson(response)) as Guest[]).map(normalizeGuest);
}

export async function saveGuest(guest: Guest): Promise<Guest> {
  const response = await fetch("/api/guests", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(guest)
  });
  if (!response.ok) {
    const error = await readApiJson(response).catch(() => null);
    throw new Error(error?.error || "Could not save guest.");
  }
  return normalizeGuest(await readApiJson(response));
}

export async function updateStoredGuest(id: string, patch: Partial<Guest>): Promise<Guest> {
  const response = await fetch("/api/guests", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id, patch })
  });
  if (!response.ok) {
    const error = await readApiJson(response).catch(() => null);
    throw new Error(error?.error || "Could not update guest.");
  }
  return normalizeGuest(await readApiJson(response));
}

export async function deleteStoredGuest(id: string): Promise<void> {
  const response = await fetch("/api/guests", {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id })
  });
  if (!response.ok) {
    const error = await readApiJson(response).catch(() => null);
    throw new Error(error?.error || "Could not delete guest.");
  }
}

export async function loadProposal(slug: string): Promise<Guest | undefined> {
  const response = await fetch(`/api/proposal?slug=${encodeURIComponent(slug)}`);
  if (response.status === 404) return undefined;
  if (!response.ok) {
    const error = await readApiJson(response).catch(() => null);
    throw new Error(error?.error || "Could not load proposal.");
  }
  return normalizeGuest(await readApiJson(response));
}

export async function recordProposalView(slug: string) {
  const url = `/api/proposal?slug=${encodeURIComponent(slug)}`;
  if (navigator.sendBeacon) {
    navigator.sendBeacon(url, new Blob([], { type: "text/plain" }));
    return;
  }
  await fetch(url, { method: "POST", keepalive: true });
}

export function slugify(input: string) {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)+/g, "");
}

function normalizeGuest(guest: Guest): Guest {
  const defaults = defaultProposal(guest.name, guest.role, guest.company);
  return {
    ...guest,
    email: guest.email || "",
    linkedinUrl: guest.linkedinUrl || "",
    notes: guest.notes || "",
    proposal: {
      ...defaults,
      ...guest.proposal,
      strategy: {
        ...defaults.strategy,
        ...guest.proposal.strategy,
        primaryMotivations: guest.proposal.strategy?.primaryMotivations ?? defaults.strategy.primaryMotivations
      },
      heroHeadline: guest.proposal.heroHeadline ?? defaults.heroHeadline,
      heroIntro: guest.proposal.heroIntro ?? defaults.heroIntro,
      audienceQuote: guest.proposal.audienceQuote ?? defaults.audienceQuote,
      whyThem: guest.proposal.whyThem ?? defaults.whyThem,
      whyNow: guest.proposal.whyNow ?? defaults.whyNow,
      editorialThesis: guest.proposal.editorialThesis ?? defaults.editorialThesis,
      supportingAngles: guest.proposal.supportingAngles ?? defaults.supportingAngles,
      researchSignals: guest.proposal.researchSignals ?? defaults.researchSignals,
      observation: guest.proposal.observation ?? defaults.observation,
      sharpQuestion: guest.proposal.sharpQuestion ?? defaults.sharpQuestion,
      howTheyHelpUs: guest.proposal.howTheyHelpUs ?? defaults.howTheyHelpUs,
      howWeHelpThem: guest.proposal.howWeHelpThem ?? defaults.howWeHelpThem,
      reasons: guest.proposal.reasons ?? defaults.reasons,
      topics: guest.proposal.topics ?? defaults.topics,
      hostFit: guest.proposal.hostFit ?? defaults.hostFit,
      episodeTitle: guest.proposal.episodeTitle ?? defaults.episodeTitle,
      personalizedCta: guest.proposal.personalizedCta ?? defaults.personalizedCta,
      previousEpisodes: defaults.previousEpisodes,
      hostPhotoUrl:
        !guest.proposal.hostPhotoUrl ||
        guest.proposal.hostPhotoUrl.includes("ui-avatars.com/api/?name=Prasad")
          ? defaults.hostPhotoUrl
          : guest.proposal.hostPhotoUrl
    }
  };
}

async function readApiJson(response: Response) {
  const text = await response.text();
  if (text.trim().startsWith("<")) {
    throw new Error("API route returned HTML instead of JSON. Check Vercel API routing and redeploy the latest build.");
  }
  return text ? JSON.parse(text) : null;
}
