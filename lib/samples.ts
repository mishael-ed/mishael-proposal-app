// Fictional sample inputs for demos and testing. No real client data.
import type { Intake } from "./types";

export const COMPLETE_SAMPLE: Intake = {
  client_name: "Amara Okafor",
  client_email: "amara.okafor@example.com",
  company_name: "Brightpath Logistics",
  date_of_call: "2026-12-22",
  salesperson_name: "Mishael Edegwa",
  client_needs_summary:
    "Brightpath's dispatch team re-types delivery orders from customer emails into their TMS by hand. It takes three coordinators most of the morning, errors cause missed pickups, and the backlog grows every Monday.",
  project_scope:
    "Automate intake of delivery orders from the shared orders inbox: extract order details from emails and PDF attachments, validate them, create draft shipments in the TMS, and route anything uncertain to a coordinator for review.",
  goals_and_objectives:
    "Cut manual order entry time by at least 70%, reduce missed pickups caused by typos, and let coordinators focus on exceptions instead of data entry.",
  recommended_services:
    "Email and PDF order extraction workflow; validation rules and an exceptions queue; TMS integration for draft shipments; a weekly accuracy report; team training and handover documentation.",
  proposed_timeline: "6 weeks: 1 week discovery, 3 weeks build, 2 weeks pilot and handover",
  estimated_pricing: "$14,500 fixed fee, paid 50% at kickoff and 50% at handover",
};

export const MISSING_INFO_SAMPLE: Intake = {
  client_name: "Tunde Bakare",
  client_email: null,
  company_name: "Greenleaf Dental Clinics",
  date_of_call: "2026-12-23",
  salesperson_name: "Mishael Edegwa",
  client_needs_summary: "Front desk staff spend too long confirming appointments by phone and no-shows are high.",
  project_scope: "Automated appointment reminders and confirmations by SMS and email, linked to their booking system.",
  goals_and_objectives: "Fewer no-shows, and less front-desk time spent on the phone confirming appointments.",
  recommended_services: "SMS and email appointment reminders; a one-tap confirm or reschedule link; a weekly no-show report.",
  proposed_timeline: null,
  estimated_pricing: "",
};

export const MATERIAL_SAMPLE_INTAKE: Intake = {
  ...COMPLETE_SAMPLE,
  client_name: "Femi Adeyemi",
  client_email: "femi.adeyemi@example.com",
  company_name: "Harbor & Pine Furniture",
  client_needs_summary: "Customer service answers the same order-status and delivery questions all day across email and Instagram DMs.",
  project_scope: "An AI-assisted support inbox that drafts replies to order-status questions using live order data, with staff approving every reply.",
  goals_and_objectives: "Reply to customers faster and free up the support team for complex cases.",
  recommended_services: "Support inbox triage; order-status reply drafting; staff review screen; reporting.",
  proposed_timeline: "8 weeks",
  estimated_pricing: "$18,000 plus $400/month support",
};

export const MATERIAL_SAMPLE_TEXT = `CALL NOTES (22 Dec): Femi said ~60% of tickets are "where is my order?". They use Shopify and ship with GIG Logistics. Peak season is Nov-Jan; average first reply time is currently 9 hours. Their head of support, Ngozi, must sign off on any customer-facing automation. They tried a chatbot in 2025 and customers hated it, so no bot talking directly to customers.

PAST PROPOSAL EXCERPT (similar client): "We start with a two-week shadowing period where we tag 200 real tickets to measure where time goes before building anything."`;
