// One reading of the free-text profession on My Brand, shared by every part
// of the app that treats realtors, lenders and everyone else differently.
// Three separate checks used to disagree: "Real Estate Broker" got the
// realtor emails but was written for as "not a real estate agent" and never
// saw the idea bank; "Real estate attorney" got realtor emails.
export type ProfessionKind = "realtor" | "lender" | "other";

// Work that sits next to real estate but is not selling homes.
const NOT_AN_AGENT =
  /attorney|lawyer|\blaw\b|legal|photograph|videograph|insur|apprais|inspect|\btitle\b|escrow|stag(er|ing)|market(er|ing)|coach|contractor|builder|property manage|investor relations|account(ant|ing)|\bcpa\b|financial|advis/;

const LENDER = /lender|lending|mortgage|loan officer|loan originator|\bmlo\b|home loans?/;

const REALTOR =
  /realtor|real estate|realty|\b(buyers?|buyer's|listing|sell|sellers?|seller's|selling)\s+agent|new home sales?|home sales|\bhomes? specialist/;

const BARE_TITLE = /^(agent|sales agent|salesperson|sales associate|(associate |managing |principal |designated |supervising )?broker(\s*[/&-]?\s*owner)?|broker associate)$/;

export function professionKind(profession: string | null | undefined): ProfessionKind {
  const p = (profession ?? "").replace(/[®™]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
  // No profession saved: the app was built for real estate agents.
  if (!p) return "realtor";
  if (LENDER.test(p)) return "lender";
  if (REALTOR.test(p) && !NOT_AN_AGENT.test(p)) return "realtor";
  if (BARE_TITLE.test(p)) return "realtor";
  return "other";
}
