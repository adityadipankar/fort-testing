import type { Context, Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import {
  BillTo,
  BillingSchedule,
  BomInvoiceDetail,
  CompanyDetails,
  CurrencyCode,
  DEFAULT_INVOICE_NUMBER_PATTERN,
  DEFAULT_PAYMENT_TERMS,
  InvoiceLine,
  InvoiceSettings,
  InvoiceTax,
  IsoDate,
  PAYMENT_TERMS,
  PaymentInput,
  PaymentTerms,
  defaultBillingSchedule,
  formatInvoiceNumber,
  formatMoney,
  invoiceFromBom,
  resolvePricing,
  splitSchedule,
  type Bom,
  type Money,
  type PlanId,
} from "@signal/core";
import {
  ForbiddenError,
  InvoiceLockedError,
  NotFoundError,
  addInvoicePayment,
  createInvoice,
  deleteInvoiceDraft,
  getBillingSchedule,
  getInvoice,
  getProposal,
  assertFeature,
  getTeamBilling,
  getTeamSettings,
  invoiceByToken,
  invoiceNextNumber,
  listInvoices,
  markInvoicesExported,
  projectBillingInfo,
  raisedStages,
  removeInvoicePayment,
  sendInvoice,
  setBillingSchedule,
  setInvoiceNextNumber,
  teamNameOfProject,
  updateInvoiceDraft,
  updateTeamSettings,
  voidInvoice,
  type AuditAction,
  type Db,
  type InvoiceRow,
  type SessionInfo,
} from "@signal/db";
import { quickbooksInvoicesCsv, xeroInvoicesCsv, type ExportInvoice } from "@signal/report";
import type { InvoiceSyncInfo } from "./accounting";
import { linkEmail, type Mail } from "./mail";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyApp = Hono<any>;
type Who = { id: string; name: string; email: string };
type Authed = Context<{ Variables: { session: SessionInfo; access: { projectId: string; role: string } } }>;

/** An accepted proposal (or a change order's re-acceptance), with the priced snapshot frozen when it was accepted. */
/** The team's typeface on proposals and invoices (see app.ts docFontOf). */
export interface DocFontInfo {
  family: string;
  faces: { id: string; weight: number; style: "normal" | "italic"; format: "woff2" | "woff" | "ttf" | "otf"; url?: string }[];
}

/** Inlined faces only, as the report renderer takes them. */
export const toDocFont = (f: DocFontInfo | null) => {
  const faces = (f?.faces ?? []).flatMap((x) => (x.url ? [{ url: x.url, weight: x.weight, style: x.style, format: x.format }] : []));
  return f && faces.length ? { family: f.family, faces } : null;
};

export interface AcceptedForBilling {
  id: string;
  at: string;
  name: string;
  email: string;
  /** 0 = the original acceptance; N = change order N. */
  index: number;
  currency: string;
  subtotal: number;
  taxes: { name: string; percent: number; amount: number }[];
  total: number;
  /** For change orders: the difference from the acceptance before it (pre-tax and taxes). */
  delta?: { subtotal: number; taxes: { name: string; percent: number; amount: number }[]; total: number };
}

type Snap = import("@signal/core").PricedSnapshot;
/**
 * A proposal's signed acceptances (newest first, as stored) for billing:
 * oldest first, the first the original acceptance and each later one a change
 * order, with what it adds to the one before (pre-tax, each tax, total).
 * Unpriced acceptances (no single total) come through with null totals.
 */
export function acceptancesForBilling(history: { id: string; at: string; name: string; email: string; snapshot: Snap }[]): AcceptedForBilling[] {
  const oldest = [...history].reverse();
  const currencyOf = (s: Snap) => s.total?.currency ?? s.subtotal?.currency ?? s.groups.flatMap((g) => g.lines)[0]?.total.currency ?? "USD";
  const taxesOf = (s: Snap) => s.taxes.map((t) => ({ name: t.name, percent: t.percent, amount: t.amount.amount }));
  return oldest.map((a, index) => {
    const s = a.snapshot;
    const out: AcceptedForBilling = {
      id: a.id,
      at: a.at,
      name: a.name,
      email: a.email,
      index,
      currency: currencyOf(s),
      subtotal: s.subtotal?.amount ?? (null as unknown as number),
      taxes: taxesOf(s),
      total: s.total?.amount ?? (null as unknown as number),
    };
    const prev = oldest[index - 1]?.snapshot;
    if (prev && s.total && prev.total && s.subtotal && prev.subtotal && s.total.currency === prev.total.currency) {
      const was = taxesOf(prev);
      const now = taxesOf(s);
      const key = (t: { name: string; percent: number }) => `${t.name}|${t.percent}`;
      const taxes = [...new Set([...now, ...was].map(key))].map((k) => {
        const n = now.find((t) => key(t) === k);
        const w = was.find((t) => key(t) === k);
        const t = (n ?? w)!;
        return { name: t.name, percent: t.percent, amount: (n?.amount ?? 0) - (w?.amount ?? 0) };
      });
      out.delta = { subtotal: s.subtotal.amount - prev.subtotal.amount, taxes, total: s.total.amount - prev.total.amount };
    }
    return out;
  });
}

export interface InvoiceDeps {
  db: Db;
  body: <T extends z.ZodType>(c: { req: { json: () => Promise<unknown> } }, schema: T) => Promise<z.infer<T>>;
  audit: {
    item: (u: Who, kind: "project", id: string, action: AuditAction, details?: Record<string, unknown>) => Promise<void>;
    team: (teamId: string, u: Who, action: AuditAction, target: { kind: "team"; id?: string; name?: string }, details?: Record<string, unknown>) => Promise<void>;
  };
  send: (mail: Mail) => Promise<void>;
  appUrl: (c: Context) => string;
  /** A signed link to the team's logo, or null. */
  logoUrl: (teamId: string) => Promise<string | null>;
  /** The team's typeface for documents; `embed` inlines the files (pages a client opens). */
  docFont: (teamId: string, embed: boolean) => Promise<DocFontInfo | null>;
  /** Whether plan limits are enforced (Paddle set up); without, every team may invoice. */
  enforcePlans: boolean;
  /** Acceptances of a proposal, oldest first. Empty when it isn't accepted. */
  acceptances: (proposalId: string) => Promise<AcceptedForBilling[]>;
  /** Projects this person can open (and edit, with edit = true). */
  allowedProjects: (c: Authed, edit?: boolean) => Promise<Set<string>>;
  /** The project's flowmaps and standalone BOMs an invoice can take its lines from. */
  invoiceSources: (projectId: string) => Promise<InvoiceSources>;
  /** A flowmap's BOM (kind flowmap or bom) or a standalone BOM (sheet) in the project, priced; null when it isn't there. */
  sourceBom: (projectId: string, kind: InvoiceSourceKind, id: string, bomId?: string) => Promise<{ title: string; bom: Bom } | null>;
  /** QuickBooks / Xero: told when an invoice is sent, paid or voided; gives each invoice's sync status. */
  accounting?: {
    changed: (teamId: string, invoiceId: string) => void;
    statusOf: (teamId: string, invoices: { id: string; total: number }[]) => Promise<Map<string, InvoiceSyncInfo[]>>;
  };
}

export type InvoiceSourceKind = "flowmap" | "bom" | "sheet";
export interface InvoiceSources {
  flowmaps: { id: string; name: string; room: string; bomName: string | null; moreBoms: { id: string; name: string; grandTotal: Money | null }[]; total: Money | null }[];
  sheets: { id: string; name: string; lineCount: number; total: Money | null }[];
}
const FillInput = z.object({ kind: z.enum(["flowmap", "bom", "sheet"]), id: z.string().min(1).max(80), /** One of a flowmap's other linked BOMs. */ bomId: z.string().max(64).optional(), detail: BomInvoiceDetail.default("lines") });

const LineInput = InvoiceLine.extend({ description: z.string().trim().max(500).default("") });
const DraftInput = z.object({
  lines: z.array(LineInput).max(500).optional(),
  taxes: z.array(InvoiceTax).max(10).optional(),
  billTo: BillTo.optional(),
  terms: PaymentTerms.optional(),
  reference: z.string().trim().max(300).optional(),
  notes: z.string().trim().max(2000).optional(),
  issueDate: IsoDate.nullable().optional(),
  dueDate: IsoDate.nullable().optional(),
  currency: CurrencyCode.optional(),
});
const NewInvoiceInput = DraftInput.extend({
  /** Bill a change order: its acceptance id (from the proposal's acceptances). */
  proposalId: z.string().max(80).optional(),
  acceptanceId: z.string().max(80).optional(),
});
const SendInput = z.object({ email: z.boolean().default(false), message: z.string().trim().max(1000).default("") });
const InvoicingInput = z.object({
  invoicing: InvoiceSettings.nullable().optional(),
  company: CompanyDetails.nullable().optional(),
  nextNumber: z.number().int().min(1).max(1_000_000_000).optional(),
});

const today = () => new Date().toISOString().slice(0, 10);
const termsLabel = (id: string) => PAYMENT_TERMS.find((t) => t.id === id)?.label ?? "";

export function invoiceRoutes(app: AnyApp, deps: InvoiceDeps) {
  const { db, body, audit } = deps;

  const planOf = async (teamId: string): Promise<PlanId> => (await getTeamBilling(db, teamId))?.effective ?? "free";
  const requireInvoicing = async (teamId: string | null) => {
    if (!deps.enforcePlans || !teamId) return;
    // Same 402 as every plan limit: what it is, the upgrade, and that existing invoices stay.
    await assertFeature(db, teamId, "invoicing");
  };
  const settingsOf = async (teamId: string) => {
    const s = await getTeamSettings(db, teamId);
    return { s, inv: s.invoicing ?? {} };
  };
  /** What the team and client see. Viewers get no client link. */
  const out = (c: Context, inv: InvoiceRow, editable: boolean) => ({
    ...inv,
    token: editable ? inv.token : null,
    url: editable && inv.token ? `${deps.appUrl(c)}/i/${inv.token}` : "",
    canEdit: editable,
  });
  const editable = (c: Authed) => c.var.access?.role === "edit";
  const who = (c: Authed): Who => c.var.session.user;

  /** Everything the invoice page and PDF draw, for the team and for the client link. */
  const printable = async (inv: InvoiceRow, embedFont = false) => {
    const { s, inv: settings } = await settingsOf(inv.teamId);
    const project = await projectBillingInfo(db, inv.projectId);
    const madeWith = (await planOf(inv.teamId)) === "free";
    return {
      company: { name: await teamNameOfProject(db, inv.projectId), logo: (await deps.logoUrl(inv.teamId)) ?? undefined, details: s.company ?? {} },
      project: { name: project.name, site: project.site },
      terms: termsLabel(inv.terms),
      paymentInstructions: settings.paymentInstructions ?? "",
      footer: settings.footer ?? "",
      madeWith,
      font: await deps.docFont(inv.teamId, embedFont),
    };
  };

  return {
    /** Public: the client opens /i/<token> without an account. Register before the session middleware. */
    publicRoutes() {
      app.get("/i/:token", async (c) => {
        const inv = await invoiceByToken(db, c.req.param("token"));
        if (!inv || inv.state === "draft") return c.json({ error: "This invoice link is invalid. Check you copied all of it, or ask the team that sent it." }, 404);
        const { token: _t, createdByName: _c, payments, ...rest } = inv;
        return c.json({ ...rest, payments: payments.map((p) => ({ amount: p.amount, date: p.date })), print: await printable(inv, true) });
      });
    },

    /** Signed-in routes. `/invoices/:id` must already be guarded for project access. */
    routes() {
      // ------------------------------------------------------- team list
      app.get("/invoices", async (c: Authed) => {
        const teamId = c.var.session.team.id;
        const allowed = await deps.allowedProjects(c);
        const list = (await listInvoices(db, { teamId, projectId: c.req.query("projectId") || undefined, proposalId: c.req.query("proposalId") || undefined })).filter((i) =>
          allowed.has(i.projectId),
        );
        const { s } = await settingsOf(teamId);
        const sync = deps.accounting ? await deps.accounting.statusOf(teamId, list) : new Map<string, InvoiceSyncInfo[]>();
        return c.json({ invoices: list.map((i) => ({ ...i, accounting: sync.get(i.id) ?? [] })), pricing: resolvePricing(s), plan: await planOf(teamId), enforced: deps.enforcePlans });
      });

      // ------------------------------------------------ create (manual / change order)
      app.post("/projects/:id/invoices", async (c: Authed) => {
        const projectId = c.req.param("id")!;
        const project = await projectBillingInfo(db, projectId);
        await requireInvoicing(project.teamId);
        if (!project.teamId) throw new NotFoundError("Project not found");
        const input = await body(c, NewInvoiceInput);
        const { s, inv: settings } = await settingsOf(project.teamId);
        const pricing = resolvePricing(s);
        let made;
        if (input.acceptanceId) {
          if (!input.proposalId) throw new HTTPException(400, { message: "Say which proposal the change order belongs to." });
          const p = await getProposal(db, input.proposalId);
          if (p.projectId !== projectId) throw new NotFoundError("Proposal not found");
          const acc = (await deps.acceptances(p.id)).find((a) => a.id === input.acceptanceId);
          if (!acc || !acc.delta) throw new HTTPException(409, { message: "That change order hasn't been accepted." });
          made = await createInvoice(db, {
            teamId: project.teamId,
            projectId,
            proposalId: p.id,
            acceptanceId: acc.id,
            kind: "change_order",
            currency: acc.currency,
            lines: [{ id: "co", description: `Change order ${acc.index} · ${p.name}`, quantity: 1, unitAmount: acc.delta.subtotal }],
            taxes: acc.delta.taxes,
            billTo: { name: project.client || acc.name, email: acc.email, address: "", taxNumber: "" },
            terms: settings.terms ?? DEFAULT_PAYMENT_TERMS,
            reference: `${p.name} · Change order ${acc.index}`,
            createdBy: c.var.session.user.id,
          });
        } else {
          made = await createInvoice(db, {
            teamId: project.teamId,
            projectId,
            kind: "manual",
            currency: input.currency ?? pricing.currency,
            lines: input.lines ?? [{ id: "l1", description: "", quantity: 1, unitAmount: 0 }],
            taxes: input.taxes ?? pricing.taxes.map(({ name, percent }) => ({ name, percent })),
            billTo: input.billTo ?? { name: project.client, email: "", address: "", taxNumber: "" },
            terms: input.terms ?? settings.terms ?? DEFAULT_PAYMENT_TERMS,
            reference: input.reference ?? "",
            notes: input.notes ?? "",
            createdBy: c.var.session.user.id,
          });
        }
        await audit.item(who(c), "project", projectId, "project.invoice_created", { invoiceId: made.id, kind: made.kind });
        return c.json(out(c, made, true), 201);
      });

      // ----------------------------------------------------- one invoice
      app.get("/invoices/:id", async (c: Authed) => {
        const inv = await getInvoice(db, c.req.param("id")!);
        const sync = deps.accounting ? await deps.accounting.statusOf(inv.teamId, [inv]) : null;
        return c.json({ ...out(c, inv, editable(c)), accounting: sync?.get(inv.id) ?? [], print: await printable(inv) });
      });
      app.patch("/invoices/:id", async (c: Authed) => {
        const patch = await body(c, DraftInput);
        try {
          const inv = await updateInvoiceDraft(db, c.req.param("id")!, patch);
          return c.json(out(c, inv, true));
        } catch (e) {
          if (e instanceof InvoiceLockedError) throw new HTTPException(409, { message: e.message });
          throw e;
        }
      });
      // ------------------------------------- lines from a flowmap or a BOM
      app.get("/projects/:id/invoice-sources", async (c: Authed) => c.json(await deps.invoiceSources(c.req.param("id")!)));
      /** The names a fill writes into "For", so a later fill can replace them. */
      const sourceTitles = async (projectId: string) => {
        const { flowmaps, sheets } = await deps.invoiceSources(projectId);
        return new Set([...flowmaps.flatMap((f) => [`${f.room} · ${f.name}`, ...(f.bomName ? [`${f.room} · ${f.bomName}`] : []), ...f.moreBoms.map((b) => `${f.room} · ${b.name}`)]), ...sheets.map((sh) => sh.name)]);
      };
      app.post("/invoices/:id/fill", async (c: Authed) => {
        const input = await body(c, FillInput);
        const current = await getInvoice(db, c.req.param("id")!);
        if (current.state !== "draft") throw new HTTPException(409, { message: "Only a draft's lines can change." });
        if (current.kind !== "manual") throw new HTTPException(409, { message: "This invoice bills a proposal stage or change order, so its lines come from there." });
        const src = await deps.sourceBom(current.projectId, input.kind, input.id, input.bomId);
        if (!src) throw new NotFoundError(input.kind === "sheet" ? "BOM not found" : "Flowmap not found");
        const made = invoiceFromBom(src.bom, src.title, input.detail);
        if (!made.ok) throw new HTTPException(409, { message: made.problem });
        const inv = await updateInvoiceDraft(db, current.id, {
          lines: made.lines,
          taxes: made.taxes,
          currency: made.currency,
          // "For" follows the source, unless someone typed their own.
          ...(!current.reference || (await sourceTitles(current.projectId)).has(current.reference) ? { reference: src.title } : {}),
        });
        await audit.item(who(c), "project", current.projectId, "project.invoice_filled", { invoiceId: inv.id, from: input.kind, sourceId: input.id, detail: input.detail, lines: made.lines.length });
        return c.json({ ...out(c, inv, true), skipped: made.skipped });
      });
      app.delete("/invoices/:id", async (c: Authed) => {
        try {
          await deleteInvoiceDraft(db, c.req.param("id")!);
        } catch (e) {
          if (e instanceof InvoiceLockedError) throw new HTTPException(409, { message: e.message });
          throw e;
        }
        await audit.item(who(c), "project", c.var.access.projectId, "project.invoice_deleted", { invoiceId: c.req.param("id") });
        return c.body(null, 204);
      });

      app.post("/invoices/:id/send", async (c: Authed) => {
        const input = await body(c, SendInput);
        const current = await getInvoice(db, c.req.param("id")!);
        await requireInvoicing(current.teamId);
        if (current.state === "draft" && !current.lines.some((l) => l.description.trim() || l.unitAmount)) throw new HTTPException(400, { message: "Add a line before sending." });
        const { inv: settings } = await settingsOf(current.teamId);
        let sent;
        try {
          sent = await sendInvoice(db, current.id, { pattern: settings.numberPattern ?? DEFAULT_INVOICE_NUMBER_PATTERN });
        } catch (e) {
          if (e instanceof InvoiceLockedError) throw new HTTPException(409, { message: e.message });
          throw e;
        }
        const inv = sent.invoice;
        deps.accounting?.changed(inv.teamId, inv.id);
        if (sent.sentNow) await audit.item(who(c), "project", inv.projectId, "project.invoice_sent", { invoiceId: inv.id, number: inv.number, total: inv.total, currency: inv.currency });
        let emailed = false;
        if (input.email) {
          if (!inv.billTo.email) throw new HTTPException(400, { message: "Add the client's email under Bill to, or copy the link instead." });
          const team = await teamNameOfProject(db, inv.projectId);
          const balance = formatMoney({ amount: Math.max(0, inv.total - inv.paid), currency: inv.currency });
          await deps.send(
            linkEmail({
              to: inv.billTo.email,
              name: inv.billTo.name,
              subject: `Invoice ${inv.number} from ${team}`,
              intro: `${team} sent you invoice ${inv.number} for ${balance}, due ${inv.dueDate}.${input.message ? ` ${input.message}` : ""}`,
              button: "View invoice",
              url: `${deps.appUrl(c)}/i/${inv.token}`,
              outro: `You get this email because ${team} sent you an invoice through RiggStudio. Reply to them directly with any questions.`,
            }),
          );
          emailed = true;
        }
        return c.json({ ...out(c, inv, true), emailed });
      });
      app.post("/invoices/:id/void", async (c: Authed) => {
        try {
          const inv = await voidInvoice(db, c.req.param("id")!);
          await audit.item(who(c), "project", inv.projectId, "project.invoice_voided", { invoiceId: inv.id, number: inv.number });
          deps.accounting?.changed(inv.teamId, inv.id);
          return c.json(out(c, inv, true));
        } catch (e) {
          if (e instanceof InvoiceLockedError) throw new HTTPException(409, { message: e.message });
          throw e;
        }
      });

      // ------------------------------------------------------- payments
      app.post("/invoices/:id/payments", async (c: Authed) => {
        const p = await body(c, PaymentInput);
        const u = c.var.session.user;
        try {
          const inv = await addInvoicePayment(db, c.req.param("id")!, p, { id: u.id, name: u.name || u.email });
          await audit.item(who(c), "project", inv.projectId, "project.invoice_payment_recorded", { invoiceId: inv.id, number: inv.number, amount: p.amount, currency: inv.currency, method: p.method });
          deps.accounting?.changed(inv.teamId, inv.id);
          return c.json({ ...out(c, inv, true), overpaid: inv.paid > inv.total });
        } catch (e) {
          if (e instanceof InvoiceLockedError) throw new HTTPException(409, { message: e.message });
          throw e;
        }
      });
      app.delete("/invoices/:id/payments/:paymentId", async (c: Authed) => {
        const { invoice, amount } = await removeInvoicePayment(db, c.req.param("id")!, c.req.param("paymentId")!);
        deps.accounting?.changed(invoice.teamId, invoice.id);
        await audit.item(who(c), "project", invoice.projectId, "project.invoice_payment_removed", { invoiceId: invoice.id, number: invoice.number, amount, currency: invoice.currency });
        return c.json(out(c, invoice, true));
      });

      // ------------------------------------------------- accounting export
      app.get("/invoice-export", async (c: Authed) => {
        const teamId = c.var.session.team.id;
        const format = c.req.query("format");
        if (format !== "xero" && format !== "quickbooks") throw new HTTPException(400, { message: "format is xero or quickbooks" });
        const ids = new Set((c.req.query("ids") ?? "").split(",").filter(Boolean));
        const allowed = await deps.allowedProjects(c);
        const chosen = (await listInvoices(db, { teamId })).filter((i) => allowed.has(i.projectId) && i.state === "sent" && (!ids.size || ids.has(i.id)));
        const full = await Promise.all(chosen.map((i) => getInvoice(db, i.id)));
        const rows: ExportInvoice[] = full.map((i) => ({
          number: i.number!,
          issueDate: i.issueDate!,
          dueDate: i.dueDate ?? i.issueDate!,
          currency: i.currency,
          billTo: i.billTo,
          reference: [i.projectName, i.reference].filter(Boolean).join(" · "),
          terms: termsLabel(i.terms),
          lines: i.lines,
          taxes: i.taxes,
          subtotal: i.subtotal,
        }));
        const { s, inv: settings } = await settingsOf(teamId);
        const order = c.req.query("dates") === "MDY" || c.req.query("dates") === "DMY" ? (c.req.query("dates") as "MDY" | "DMY") : (resolvePricing(s).base === "USD" ? "MDY" : "DMY");
        const csv =
          format === "xero"
            ? xeroInvoicesCsv(rows, { accountCode: settings.xeroAccountCode, taxType: settings.xeroTaxType, dateOrder: order })
            : quickbooksInvoicesCsv(rows, { item: settings.quickbooksItem, dateOrder: order });
        await markInvoicesExported(db, teamId, full.map((i) => i.id));
        await audit.team(teamId, who(c), "team.invoices_exported", { kind: "team", id: teamId }, { format, count: full.length });
        c.header("Content-Type", "text/csv; charset=utf-8");
        c.header("Content-Disposition", `attachment; filename="invoices-${format}-${today()}.csv"`);
        return c.body(csv);
      });

      // --------------------------------------- billing an accepted proposal
      const billingView = async (c: Authed, proposalId: string) => {
        const p = await getProposal(db, proposalId);
        const acceptances = await deps.acceptances(p.id);
        const accepted = acceptances[0] ?? null;
        const schedule = (await getBillingSchedule(db, p.id)) ?? defaultBillingSchedule();
        const split = accepted ? splitSchedule(schedule, accepted) : null;
        const raised = Object.fromEntries(await raisedStages(db, p.id));
        const invoices = await listInvoices(db, { teamId: c.var.session.team.id, proposalId: p.id });
        return {
          proposalId: p.id,
          accepted: accepted && { id: accepted.id, at: accepted.at, name: accepted.name, currency: accepted.currency, subtotal: accepted.subtotal, taxes: accepted.taxes, total: accepted.total },
          changeOrders: acceptances.slice(1).map((a) => ({
            id: a.id,
            index: a.index,
            at: a.at,
            delta: a.delta ?? null,
            invoiceId: invoices.find((i) => i.acceptanceId === a.id && i.state !== "void")?.id ?? null,
          })),
          schedule,
          splits: split?.splits ?? [],
          problem: split?.problem ?? null,
          raised,
          invoices,
        };
      };
      app.get("/proposals/:id/billing", async (c: Authed) => c.json(await billingView(c, c.req.param("id")!)));
      app.put("/proposals/:id/billing", async (c: Authed) => {
        const schedule = await body(c, BillingSchedule);
        const ids = schedule.stages.map((s) => s.id);
        if (new Set(ids).size !== ids.length) throw new HTTPException(400, { message: "Each stage needs its own id." });
        await setBillingSchedule(db, c.req.param("id")!, schedule);
        await audit.item(who(c), "project", c.var.access.projectId, "project.billing_schedule_changed", { proposalId: c.req.param("id"), stages: schedule.stages.map((s) => `${s.label} ${s.kind === "percent" ? `${s.value}%` : s.value}`) });
        return c.json(await billingView(c, c.req.param("id")!));
      });
      app.post("/proposals/:id/billing/:stageId/invoice", async (c: Authed) => {
        const view = await billingView(c, c.req.param("id")!);
        const p = await getProposal(db, view.proposalId);
        const project = await projectBillingInfo(db, p.projectId);
        await requireInvoicing(project.teamId);
        if (!view.accepted) throw new HTTPException(409, { message: "The client hasn't accepted this proposal yet." });
        if (view.accepted.total === null || view.accepted.subtotal === null) throw new HTTPException(409, { message: "The accepted proposal has no single total to bill (unpriced or mixed currencies)." });
        if (view.problem) throw new HTTPException(409, { message: "The stages don't add up to the accepted total. Fix them first." });
        const stageId = c.req.param("stageId")!;
        if (view.raised[stageId]) throw new HTTPException(409, { message: "That stage already has an invoice." });
        const split = view.splits.find((s) => s.stageId === stageId);
        const stage = view.schedule.stages.find((s) => s.id === stageId);
        if (!split || !stage) throw new NotFoundError("Stage not found");
        const { inv: settings } = await settingsOf(project.teamId!);
        const share = stage.kind === "percent" ? ` (${Number(stage.value.toFixed(2))}%)` : "";
        const acc = (await deps.acceptances(p.id))[0]!;
        const made = await createInvoice(db, {
          teamId: project.teamId!,
          projectId: p.projectId,
          proposalId: p.id,
          acceptanceId: acc.id,
          stageId,
          kind: "stage",
          currency: view.accepted.currency,
          lines: [{ id: "stage", description: `${stage.label}${share} · ${p.name}`, quantity: 1, unitAmount: split.subtotal }],
          taxes: split.taxes,
          billTo: { name: project.client || acc.name, email: acc.email, address: "", taxNumber: "" },
          terms: settings.terms ?? DEFAULT_PAYMENT_TERMS,
          reference: `${p.name} · ${stage.label}${share}`,
          createdBy: c.var.session.user.id,
        });
        await audit.item(who(c), "project", p.projectId, "project.invoice_created", { invoiceId: made.id, kind: "stage", stage: stage.label, proposalId: p.id });
        return c.json(out(c, made, true), 201);
      });

      // ------------------------------------------------- team settings
      const invoicingView = async (teamId: string) => {
        const s = await getTeamSettings(db, teamId);
        const next = await invoiceNextNumber(db, teamId);
        const pattern = s.invoicing?.numberPattern ?? DEFAULT_INVOICE_NUMBER_PATTERN;
        return { invoicing: s.invoicing ?? {}, company: s.company ?? {}, nextNumber: next, nextPreview: formatInvoiceNumber(pattern, next, today()), plan: await planOf(teamId), enforced: deps.enforcePlans };
      };
      app.get("/team/invoicing", async (c: Authed) => c.json(await invoicingView(c.var.session.team.id)));
      app.patch("/team/invoicing", async (c: Authed) => {
        if (c.var.session.role === "member") throw new ForbiddenError("Only team owners and admins can do that.");
        const teamId = c.var.session.team.id;
        const input = await body(c, InvoicingInput);
        const patch: Parameters<typeof updateTeamSettings>[2] = {};
        if (input.invoicing !== undefined) patch.invoicing = input.invoicing;
        if (input.company !== undefined) patch.company = input.company;
        if (Object.keys(patch).length) await updateTeamSettings(db, teamId, patch);
        if (input.nextNumber !== undefined) await setInvoiceNextNumber(db, teamId, input.nextNumber);
        await audit.team(teamId, who(c), "team.invoicing_changed", { kind: "team", id: teamId }, { fields: Object.keys(input) });
        return c.json(await invoicingView(teamId));
      });
    },
  };
}

