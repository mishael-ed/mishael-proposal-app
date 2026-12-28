import "server-only";
import { promises as fs } from "node:fs";
import path from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { config, isHosted } from "./config";
import { AppError } from "./errors";
import type { Proposal, ProposalEvent } from "../types";

/**
 * Central record of every proposal and every action taken on it.
 *
 * Rerun safety rests on two rules every implementation enforces:
 *  1. `fingerprint` is unique, so the same intake can never create two proposals.
 *  2. `updateProposal` is compare-and-set on `version`. If two requests race, one wins and
 *     the other gets `null` back and must re-read, so nothing is silently overwritten.
 */
export interface Store {
  kind: "supabase" | "file";
  insertProposal(p: Proposal): Promise<{ created: boolean; proposal: Proposal }>;
  getProposal(id: string): Promise<Proposal | null>;
  getByToken(token: string): Promise<Proposal | null>;
  listProposals(limit?: number): Promise<Proposal[]>;
  updateProposal(id: string, expectedVersion: number, patch: Partial<Proposal>): Promise<Proposal | null>;
  addEvent(e: ProposalEvent): Promise<void>;
  listEvents(proposalId: string): Promise<ProposalEvent[]>;
  countEventsSince(action: string, status: string, sinceIso: string): Promise<number>;
  latestEvent(action: string): Promise<ProposalEvent | null>;
}

const STORE_TIMEOUT_MS = 10_000;

// ---------------------------------------------------------------- Supabase

type Row = { id: string; fingerprint: string; status: string; version: number; public_token: string; doc: Proposal };

class SupabaseStore implements Store {
  kind = "supabase" as const;
  constructor(private db: SupabaseClient) {}

  private fail(op: string, error: { message: string; code?: string }): never {
    throw new AppError("storage_failed", `The proposal log could not be reached (${op}), so this didn't go through. It's safe to try again shortly.`, 503, {
      step: "storage",
      detail: `${error.code ?? ""} ${error.message}`.trim(),
    });
  }

  async insertProposal(p: Proposal) {
    const { data, error } = await this.db
      .from("proposals")
      .insert(this.toRow(p))
      .select("doc")
      .single();
    if (!error) return { created: true, proposal: data.doc as Proposal };
    if (error.code === "23505") {
      // Unique violation on fingerprint: someone (or a double click) already created it.
      const existing = await this.db.from("proposals").select("doc").eq("fingerprint", p.fingerprint).maybeSingle();
      if (existing.error) this.fail("insert/lookup", existing.error);
      if (existing.data) return { created: false, proposal: existing.data.doc as Proposal };
    }
    this.fail("insert", error);
  }

  async getProposal(id: string) {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
    const { data, error } = await this.db.from("proposals").select("doc").eq("id", id).maybeSingle();
    if (error) this.fail("read", error);
    return (data?.doc as Proposal) ?? null;
  }

  async getByToken(token: string) {
    const { data, error } = await this.db.from("proposals").select("doc").eq("public_token", token).maybeSingle();
    if (error) this.fail("read", error);
    return (data?.doc as Proposal) ?? null;
  }

  async listProposals(limit = 200) {
    const { data, error } = await this.db
      .from("proposals")
      .select("doc")
      .order("created_at", { ascending: false })
      .limit(limit);
    if (error) this.fail("list", error);
    return (data ?? []).map((r) => r.doc as Proposal);
  }

  async updateProposal(id: string, expectedVersion: number, patch: Partial<Proposal>) {
    const current = await this.getProposal(id);
    if (!current || current.version !== expectedVersion) return null;
    const next: Proposal = { ...current, ...patch, version: expectedVersion + 1, updated_at: new Date().toISOString() };
    const { data, error } = await this.db
      .from("proposals")
      .update(this.toRow(next))
      .eq("id", id)
      .eq("version", expectedVersion) // the compare-and-set
      .select("doc");
    if (error) this.fail("update", error);
    return data && data.length ? (data[0].doc as Proposal) : null;
  }

  async addEvent(e: ProposalEvent) {
    const { error } = await this.db.from("proposal_events").insert(e);
    if (error) this.fail("event log", error);
  }

  async listEvents(proposalId: string) {
    const { data, error } = await this.db
      .from("proposal_events")
      .select("*")
      .eq("proposal_id", proposalId)
      .order("created_at", { ascending: false })
      .limit(300);
    if (error) this.fail("event log read", error);
    return (data ?? []) as ProposalEvent[];
  }

  async countEventsSince(action: string, status: string, sinceIso: string) {
    const { count, error } = await this.db
      .from("proposal_events")
      .select("id", { count: "exact", head: true })
      .eq("action", action)
      .eq("status", status)
      .gte("created_at", sinceIso);
    if (error) this.fail("usage count", error);
    return count ?? 0;
  }

  async latestEvent(action: string) {
    const { data, error } = await this.db
      .from("proposal_events")
      .select("*")
      .eq("action", action)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) this.fail("settings read", error);
    return (data as ProposalEvent) ?? null;
  }

  private toRow(p: Proposal): Row & Record<string, unknown> {
    return {
      id: p.id,
      fingerprint: p.fingerprint,
      status: p.status,
      version: p.version,
      public_token: p.public_token,
      company_name: p.intake.company_name,
      salesperson_name: p.intake.salesperson_name,
      created_at: p.created_at,
      updated_at: p.updated_at,
      doc: p,
    };
  }
}

// ---------------------------------------------------------------- Local file (development only)

interface FileData {
  proposals: Proposal[];
  events: ProposalEvent[];
}

class FileStore implements Store {
  kind = "file" as const;
  private file = path.join(process.cwd(), ".data", "store.json");
  private queue: Promise<unknown> = Promise.resolve();

  /** Serialise every read-modify-write so concurrent requests behave like DB transactions. */
  private locked<T>(fn: (d: FileData) => Promise<T> | T, write: boolean): Promise<T> {
    const run = this.queue.then(async () => {
      const d = await this.read();
      const out = await fn(d);
      if (write) await this.write(d);
      return out;
    });
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async read(): Promise<FileData> {
    try {
      return JSON.parse(await fs.readFile(this.file, "utf8")) as FileData;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return { proposals: [], events: [] };
      throw new AppError("storage_failed", "The local proposal log is unreadable.", 503, { step: "storage", detail: String(e) });
    }
  }

  private async write(d: FileData) {
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(d, null, 2));
    // Atomic replace: a crash never leaves half a file. On Windows, OneDrive or antivirus can
    // hold the target open for a moment (EPERM/EBUSY), so retry briefly before giving up.
    for (let attempt = 1; ; attempt++) {
      try {
        await fs.rename(tmp, this.file);
        return;
      } catch (e) {
        const code = (e as NodeJS.ErrnoException).code;
        if (attempt >= 8 || (code !== "EPERM" && code !== "EBUSY" && code !== "EACCES")) throw e;
        await new Promise((r) => setTimeout(r, 25 * attempt));
      }
    }
  }

  insertProposal(p: Proposal) {
    return this.locked((d) => {
      const existing = d.proposals.find((x) => x.fingerprint === p.fingerprint);
      if (existing) return { created: false, proposal: existing };
      d.proposals.push(p);
      return { created: true, proposal: p };
    }, true);
  }
  getProposal(id: string) {
    return this.locked((d) => d.proposals.find((x) => x.id === id) ?? null, false);
  }
  getByToken(token: string) {
    return this.locked((d) => d.proposals.find((x) => x.public_token === token) ?? null, false);
  }
  listProposals(limit = 200) {
    return this.locked((d) => [...d.proposals].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, limit), false);
  }
  updateProposal(id: string, expectedVersion: number, patch: Partial<Proposal>) {
    return this.locked((d) => {
      const i = d.proposals.findIndex((x) => x.id === id);
      if (i < 0 || d.proposals[i].version !== expectedVersion) return null;
      d.proposals[i] = { ...d.proposals[i], ...patch, version: expectedVersion + 1, updated_at: new Date().toISOString() };
      return d.proposals[i];
    }, true);
  }
  addEvent(e: ProposalEvent) {
    return this.locked((d) => {
      d.events.push(e);
    }, true);
  }
  listEvents(proposalId: string) {
    return this.locked(
      (d) => d.events.filter((e) => e.proposal_id === proposalId).sort((a, b) => b.created_at.localeCompare(a.created_at)),
      false,
    );
  }
  countEventsSince(action: string, status: string, sinceIso: string) {
    return this.locked(
      (d) => d.events.filter((e) => e.action === action && e.status === status && e.created_at >= sinceIso).length,
      false,
    );
  }
  latestEvent(action: string) {
    return this.locked((d) => d.events.filter((e) => e.action === action).sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null, false);
  }
}

// ---------------------------------------------------------------- selection

let instance: Store | null = null;

export function getStore(): Store {
  if (instance) return instance;
  const url = config.supabaseUrl();
  const key = config.supabaseServiceKey();
  if (url && key) {
    const db = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(STORE_TIMEOUT_MS) }) },
    });
    instance = new SupabaseStore(db);
  } else if (isHosted()) {
    // A file on a serverless host disappears between requests. Fail loudly instead of losing records.
    throw new AppError(
      "storage_not_configured",
      "The proposal log isn't configured on this deployment (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY).",
      503,
      { step: "storage" },
    );
  } else {
    instance = new FileStore();
  }
  return instance;
}
