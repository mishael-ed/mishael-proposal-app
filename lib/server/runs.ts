import "server-only";
import { config } from "./config";
import { AppError, describe } from "./errors";
import { newId } from "./hash";
import type { Store } from "./store";
import type { EventStatus, LastError, Proposal } from "../types";

export const DRILL_STEPS = ["ai", "document", "email", "timeout", "record", "logging", "approval"] as const;
export type DrillStep = (typeof DRILL_STEPS)[number];

/** Read a requested failure drill. Ignored unless FAILURE_DRILLS=on. */
export function readDrill(value: unknown): DrillStep | null {
  if (!config.failureDrills()) return null;
  return DRILL_STEPS.includes(value as DrillStep) ? (value as DrillStep) : null;
}

export function maybeDrill(drill: DrillStep | null, step: DrillStep) {
  if (drill === step) {
    throw new AppError("failure_drill", `Failure drill: the "${step}" step was forced to fail on purpose.`, 500, {
      step,
      detail: "FAILURE_DRILLS is on and this request asked for a forced failure at this step.",
    });
  }
}

/**
 * A run is one user action (generate, send, ...). It is recorded *before* any work starts,
 * so a crash part-way through still leaves a "started" record pointing at the run.
 * Every later record carries the same run_id and the step it was on.
 */
export class Run {
  readonly id = newId();
  step = "start";
  /** Who did it, recorded on every entry of the run. */
  private actor: string | null = null;

  private constructor(
    private store: Store,
    public proposalId: string | null,
    public action: string,
    private drill: DrillStep | null,
  ) {}

  static async start(store: Store, proposalId: string | null, action: string, actor: string, drill: DrillStep | null = null) {
    const run = new Run(store, proposalId, action, drill);
    run.actor = actor;
    try {
      maybeDrill(drill, "logging");
      await run.record("started", `${action} started`);
    } catch (e) {
      // If we can't write the audit trail we don't do the work: nothing unlogged reaches a client.
      throw new AppError("logging_failed", "The activity log couldn't be written, so nothing was done. Try again shortly.", 503, {
        step: "logging",
        run_id: run.id,
        detail: describe(e),
      });
    }
    return run;
  }

  at(step: string) {
    this.step = step;
    return this;
  }

  async record(status: EventStatus, message: string, detail: Record<string, unknown> | null = null) {
    await this.store.addEvent({
      id: newId(),
      proposal_id: this.proposalId,
      run_id: this.id,
      action: this.action,
      step: this.step,
      status,
      message,
      detail: this.actor ? { by: this.actor, ...detail } : detail,
      created_at: new Date().toISOString(),
    });
  }

  /** Best effort: a failure to log success is reported to the caller, not thrown. */
  async succeed(message: string, detail: Record<string, unknown> | null = null): Promise<string | null> {
    try {
      maybeDrill(this.drill, "logging");
      await this.record("succeeded", message, detail);
      return null;
    } catch (e) {
      console.error(`[run ${this.id}] could not log success:`, describe(e));
      return describe(e);
    }
  }

  /**
   * Marks this exact run failed at the current step, and stamps the proposal with
   * `last_error` so the UI shows what failed even after a reload. Never throws.
   */
  async fail(err: unknown, proposal?: Proposal | null): Promise<AppError> {
    const appErr =
      err instanceof AppError
        ? err
        : new AppError("step_failed", `The "${this.step}" step failed.`, 500, { detail: describe(err) });
    appErr.opts.run_id = this.id;
    appErr.opts.step = appErr.opts.step ?? this.step;
    try {
      await this.record("failed", appErr.message, { step: appErr.opts.step, code: appErr.code, detail: appErr.opts.detail ?? null });
    } catch (e) {
      console.error(`[run ${this.id}] could not log failure:`, describe(e), "original:", describe(err));
      appErr.opts.detail = `${appErr.opts.detail ?? ""} | The failure itself could not be logged: ${describe(e)}`.trim();
    }
    if (proposal && appErr.status !== 409) {
      const last: LastError = {
        action: this.action,
        step: appErr.opts.step ?? this.step,
        message: appErr.message,
        run_id: this.id,
        at: new Date().toISOString(),
      };
      try {
        const fresh = await this.store.getProposal(proposal.id);
        if (fresh) await this.store.updateProposal(fresh.id, fresh.version, { last_error: last });
      } catch (e) {
        console.error(`[run ${this.id}] could not stamp last_error:`, describe(e));
      }
    }
    console.error(`[run ${this.id}] ${this.action} failed at ${appErr.opts.step}:`, appErr.message, appErr.opts.detail ?? "");
    return appErr;
  }
}
