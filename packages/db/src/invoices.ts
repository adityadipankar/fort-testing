import { randomBytes, randomUUID } from "node:crypto";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import {
  BillingSchedule,
  DEFAULT_INVOICE_NUMBER_PATTERN,
  dueDateFor,
  formatInvoiceNumber,
  invoiceStatus,
  invoiceTotals,
  type BillTo,
  type InvoiceLine,
  type InvoiceState,
  type InvoiceStatus,
  type InvoiceTax,
  type PaymentInput,
  type PaymentTermsId,
} from "@signal/core";
import type { Db } from "./client";
import { NotFoundError } from "./repo";
import { billingSchedules, invoicePayments, invoices, projects, teams, users, type InvoiceKind } from "./schema";

/**
 * Invoices: raised from an accepted proposal's billing stages, an accepted
 * change order, or by hand. Drafts can be edited and deleted; sending gives
 * the next number in the team's sequence (atomically, so no gaps or
 * repeats), opens the client link and locks the invoice. A sent invoice can
 * only be voided. Payments are recorded by hand.
 */

export class InvoiceLockedError extends Error {
  constructor(msg = "This invoice has been sent, so it can't be changed. Void it and raise a new one.") {
    super(msg);
  }
}

export interface InvoicePaymentRow {
  id: string;
  amount: number;
  date: string;
  method: string;
  reference: string;
  note: string;
  recordedByName: string;
  createdAt: string;
}

export interface InvoiceSummary {
  id: string;
  teamId: string;
  projectId: string;
  projectName: string;
  proposalId: string | null;
  acceptanceId: string | null;
  stageId: string | null;
  kind: InvoiceKind;
  state: InvoiceState;
  status: InvoiceStatus;
  number: string | null;
  issueDate: string | null;
  dueDate: string | null;
  terms: PaymentTermsId;
  currency: string;
  subtotal: number;
  total: number;
  paid: number;
  billTo: BillTo;
  reference: string;
  createdByName: string;
  sentAt: string | null;
  voidedAt: string | null;
  exportedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface InvoiceRow extends InvoiceSummary {
  lines: InvoiceLine[];
  taxes: { name: string; percent: number; amount: number }[];
  notes: string;
  /** The client link's secret; null until sent. Leave out for viewers. */
  token: string | null;
  payments: InvoicePaymentRow[];
}

type Row = typeof invoices.$inferSelect;
const today = () => new Date().toISOString().slice(0, 10);
const iso = (d: Date | null) => (d ? d.toISOString() : null);

function summary(r: Row, extra: { projectName: string; createdByName: string; paid: number }, on = today()): InvoiceSummary {
  return {
    id: r.id,
    teamId: r.teamId,
    projectId: r.projectId,
    projectName: extra.projectName,
    proposalId: r.proposalId,
    acceptanceId: r.acceptanceId,
    stageId: r.stageId,
    kind: r.kind,
    state: r.state,
    status: invoiceStatus({ state: r.state, total: r.total, paid: extra.paid, dueDate: r.dueDate }, on),
    number: r.number,
    issueDate: r.issueDate,
    dueDate: r.dueDate,
    terms: r.terms as PaymentTermsId,
    currency: r.currency,
    subtotal: r.subtotal,
    total: r.total,
    paid: extra.paid,
    billTo: r.billTo,
    reference: r.reference,
    createdByName: extra.createdByName,
    sentAt: iso(r.sentAt),
    voidedAt: iso(r.voidedAt),
    exportedAt: iso(r.exportedAt),
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

async function paidByInvoice(db: Db, ids: string[]): Promise<Map<string, number>> {
  if (!ids.length) return new Map();
  const rows = await db
    .select({ id: invoicePayments.invoiceId, paid: sql<string>`coalesce(sum(${invoicePayments.amount}), 0)` })
    .from(invoicePayments)
    .where(inArray(invoicePayments.invoiceId, ids))
    .groupBy(invoicePayments.invoiceId);
  return new Map(rows.map((r) => [r.id, Number(r.paid)]));
}

/** A team's invoices (or one project's, or one proposal's), newest first. */
export async function listInvoices(db: Db, where: { teamId: string; projectId?: string; proposalId?: string }, on = today()): Promise<InvoiceSummary[]> {
  const conds = [eq(invoices.teamId, where.teamId)];
  if (where.projectId) conds.push(eq(invoices.projectId, where.projectId));
  if (where.proposalId) conds.push(eq(invoices.proposalId, where.proposalId));
  const rows = await db
    .select({ i: invoices, project: projects.name, by: users.name })
    .from(invoices)
    .innerJoin(projects, eq(projects.id, invoices.projectId))
    .leftJoin(users, eq(users.id, invoices.createdBy))
    .where(and(...conds))
    .orderBy(desc(invoices.createdAt));
  const paid = await paidByInvoice(db, rows.map((r) => r.i.id));
  return rows.map((r) => summary(r.i, { projectName: r.project, createdByName: r.by ?? "", paid: paid.get(r.i.id) ?? 0 }, on));
}

export async function getInvoice(db: Db, id: string, on = today()): Promise<InvoiceRow> {
  const [r] = await db
    .select({ i: invoices, project: projects.name, by: users.name })
    .from(invoices)
    .innerJoin(projects, eq(projects.id, invoices.projectId))
    .leftJoin(users, eq(users.id, invoices.createdBy))
    .where(eq(invoices.id, id));
  if (!r) throw new NotFoundError(`Invoice ${id} not found`);
  const payments = await db.select().from(invoicePayments).where(eq(invoicePayments.invoiceId, id)).orderBy(asc(invoicePayments.date), asc(invoicePayments.createdAt));
  const paid = payments.reduce((a, p) => a + p.amount, 0);
  const totals = invoiceTotals(r.i.lines, r.i.taxes as InvoiceTax[]);
  return {
    ...summary(r.i, { projectName: r.project, createdByName: r.by ?? "", paid }, on),
    lines: r.i.lines,
    taxes: totals.taxes,
    notes: r.i.notes,
    token: r.i.token,
    payments: payments.map((p) => ({
      id: p.id,
      amount: p.amount,
      date: p.date,
      method: p.method,
      reference: p.reference,
      note: p.note,
      recordedByName: p.recordedByName,
      createdAt: p.createdAt.toISOString(),
    })),
  };
}

export interface InvoiceDraftInput {
  teamId: string;
  projectId: string;
  proposalId?: string | null;
  acceptanceId?: string | null;
  stageId?: string | null;
  kind?: InvoiceKind;
  currency: string;
  lines: InvoiceLine[];
  taxes: InvoiceTax[];
  billTo: BillTo;
  terms: PaymentTermsId;
  reference?: string;
  notes?: string;
  issueDate?: string | null;
  createdBy?: string | null;
}

/** Make a draft invoice. Totals come from its lines and taxes. */
export async function createInvoice(db: Db, input: InvoiceDraftInput): Promise<InvoiceRow> {
  const t = invoiceTotals(input.lines, input.taxes);
  const id = `inv_${randomUUID().replace(/-/g, "").slice(0, 16)}`;
  await db.insert(invoices).values({
    id,
    teamId: input.teamId,
    projectId: input.projectId,
    proposalId: input.proposalId ?? null,
    acceptanceId: input.acceptanceId ?? null,
    stageId: input.stageId ?? null,
    kind: input.kind ?? "manual",
    currency: input.currency,
    lines: input.lines,
    taxes: input.taxes,
    subtotal: t.subtotal,
    total: t.total,
    billTo: input.billTo,
    terms: input.terms,
    reference: input.reference ?? "",
    notes: input.notes ?? "",
    issueDate: input.issueDate ?? null,
    createdBy: input.createdBy ?? null,
  });
  return getInvoice(db, id);
}

export interface InvoiceDraftPatch {
  lines?: InvoiceLine[];
  taxes?: InvoiceTax[];
  billTo?: BillTo;
  terms?: PaymentTermsId;
  reference?: string;
  notes?: string;
  issueDate?: string | null;
  dueDate?: string | null;
  currency?: string;
}

async function rowOf(db: Db, id: string): Promise<Row> {
  const [r] = await db.select().from(invoices).where(eq(invoices.id, id));
  if (!r) throw new NotFoundError(`Invoice ${id} not found`);
  return r;
}

/** Change a draft. Sent and void invoices are locked. */
export async function updateInvoiceDraft(db: Db, id: string, patch: InvoiceDraftPatch): Promise<InvoiceRow> {
  const r = await rowOf(db, id);
  if (r.state !== "draft") throw new InvoiceLockedError();
  const lines = patch.lines ?? r.lines;
  const taxes = patch.taxes ?? (r.taxes as InvoiceTax[]);
  // Edited lines change the subtotal, so frozen tax amounts no longer apply unless sent with the patch.
  const taxesForTotals = patch.lines && !patch.taxes ? taxes.map(({ amount: _a, ...t }) => t) : taxes;
  const t = invoiceTotals(lines, taxesForTotals);
  await db
    .update(invoices)
    .set({
      lines,
      taxes: taxesForTotals,
      subtotal: t.subtotal,
      total: t.total,
      ...(patch.billTo ? { billTo: patch.billTo } : {}),
      ...(patch.terms ? { terms: patch.terms } : {}),
      ...(patch.reference !== undefined ? { reference: patch.reference } : {}),
      ...(patch.notes !== undefined ? { notes: patch.notes } : {}),
      ...(patch.issueDate !== undefined ? { issueDate: patch.issueDate } : {}),
      ...(patch.dueDate !== undefined ? { dueDate: patch.dueDate } : {}),
      ...(patch.currency ? { currency: patch.currency } : {}),
      updatedAt: new Date(),
    })
    .where(eq(invoices.id, id));
  return getInvoice(db, id);
}

/** Delete a draft. A sent invoice keeps its number and can only be voided. */
export async function deleteInvoiceDraft(db: Db, id: string): Promise<void> {
  const r = await rowOf(db, id);
  if (r.state !== "draft") throw new InvoiceLockedError("A sent invoice can't be deleted, only voided, so its number stays on record.");
  await db.delete(invoices).where(and(eq(invoices.id, id), eq(invoices.state, "draft")));
}

/**
 * Send (issue) a draft: the team's next number, today's date unless one was
 * set, the due date from its terms unless one was set, and a client link.
 * Sending again returns the invoice as it is.
 */
export async function sendInvoice(db: Db, id: string, opts: { pattern?: string; on?: string } = {}): Promise<{ invoice: InvoiceRow; sentNow: boolean }> {
  const on = opts.on ?? today();
  const sentNow = await db.transaction(async (tx) => {
    const [r] = await tx.select().from(invoices).where(eq(invoices.id, id));
    if (!r) throw new NotFoundError(`Invoice ${id} not found`);
    if (r.state === "void") throw new InvoiceLockedError("This invoice is void.");
    if (r.state === "sent") return false;
    const [t] = await tx
      .update(teams)
      .set({ invoiceNextNumber: sql`${teams.invoiceNextNumber} + 1` })
      .where(eq(teams.id, r.teamId))
      .returning({ next: teams.invoiceNextNumber });
    if (!t) throw new NotFoundError("Team not found");
    const issueDate = r.issueDate ?? on;
    const done = await tx
      .update(invoices)
      .set({
        state: "sent",
        number: formatInvoiceNumber(opts.pattern ?? DEFAULT_INVOICE_NUMBER_PATTERN, t.next - 1, issueDate),
        issueDate,
        dueDate: r.dueDate ?? dueDateFor(issueDate, r.terms as PaymentTermsId),
        token: randomBytes(24).toString("base64url"),
        sentAt: new Date(),
        updatedAt: new Date(),
      })
      .where(and(eq(invoices.id, id), eq(invoices.state, "draft")))
      .returning({ id: invoices.id });
    if (!done.length) throw new InvoiceLockedError();
    return true;
  });
  return { invoice: await getInvoice(db, id, on), sentNow };
}

/** Void a sent invoice: it keeps its number, the client link shows VOID. */
export async function voidInvoice(db: Db, id: string): Promise<InvoiceRow> {
  const r = await rowOf(db, id);
  if (r.state === "draft") throw new InvoiceLockedError("A draft can simply be deleted.");
  if (r.state === "sent") await db.update(invoices).set({ state: "void", voidedAt: new Date(), updatedAt: new Date() }).where(eq(invoices.id, id));
  return getInvoice(db, id);
}

export async function addInvoicePayment(db: Db, id: string, p: PaymentInput, by: { id: string; name: string }): Promise<InvoiceRow> {
  const r = await rowOf(db, id);
  if (r.state !== "sent") throw new InvoiceLockedError(r.state === "draft" ? "Send the invoice before recording payments." : "This invoice is void.");
  await db.insert(invoicePayments).values({
    id: `ipay_${randomUUID().replace(/-/g, "").slice(0, 16)}`,
    invoiceId: id,
    amount: p.amount,
    date: p.date,
    method: p.method,
    reference: p.reference,
    note: p.note,
    recordedBy: by.id,
    recordedByName: by.name,
  });
  await db.update(invoices).set({ updatedAt: new Date() }).where(eq(invoices.id, id));
  return getInvoice(db, id);
}

/** Remove a payment recorded by mistake. Returns the removed payment's amount. */
export async function removeInvoicePayment(db: Db, invoiceId: string, paymentId: string): Promise<{ invoice: InvoiceRow; amount: number }> {
  const [p] = await db.delete(invoicePayments).where(and(eq(invoicePayments.id, paymentId), eq(invoicePayments.invoiceId, invoiceId))).returning();
  if (!p) throw new NotFoundError("Payment not found");
  await db.update(invoices).set({ updatedAt: new Date() }).where(eq(invoices.id, invoiceId));
  return { invoice: await getInvoice(db, invoiceId), amount: p.amount };
}

/** A sent or void invoice by its client link token. */
export async function invoiceByToken(db: Db, token: string): Promise<InvoiceRow | null> {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
  const [r] = await db.select({ id: invoices.id }).from(invoices).where(eq(invoices.token, token));
  return r ? getInvoice(db, r.id) : null;
}

/** Mark invoices as exported to the accounting tool. */
export async function markInvoicesExported(db: Db, teamId: string, ids: string[]): Promise<void> {
  if (!ids.length) return;
  await db.update(invoices).set({ exportedAt: new Date() }).where(and(eq(invoices.teamId, teamId), inArray(invoices.id, ids)));
}

/** The number the team's next sent invoice gets. */
export async function invoiceNextNumber(db: Db, teamId: string): Promise<number> {
  const [r] = await db.select({ n: teams.invoiceNextNumber }).from(teams).where(eq(teams.id, teamId));
  return r?.n ?? 1;
}

/** Carry on a sequence from another tool. The unique index on (team, number) stops a repeat if it is set back. */
export async function setInvoiceNextNumber(db: Db, teamId: string, n: number): Promise<number> {
  const [r] = await db.update(teams).set({ invoiceNextNumber: Math.max(1, Math.floor(n)) }).where(eq(teams.id, teamId)).returning({ n: teams.invoiceNextNumber });
  return r?.n ?? 1;
}

// ------------------------------------------------------------ billing schedules

export async function getBillingSchedule(db: Db, proposalId: string): Promise<BillingSchedule | null> {
  const [r] = await db.select().from(billingSchedules).where(eq(billingSchedules.proposalId, proposalId));
  return r ? BillingSchedule.parse(r.schedule) : null;
}

export async function setBillingSchedule(db: Db, proposalId: string, schedule: BillingSchedule): Promise<BillingSchedule> {
  const s = BillingSchedule.parse(schedule);
  await db
    .insert(billingSchedules)
    .values({ proposalId, schedule: s })
    .onConflictDoUpdate({ target: billingSchedules.proposalId, set: { schedule: s, updatedAt: new Date() } });
  return s;
}

/** Stage invoices already raised for a proposal (not void), by stage id. */
export async function raisedStages(db: Db, proposalId: string): Promise<Map<string, string>> {
  const rows = await db
    .select({ id: invoices.id, stageId: invoices.stageId, state: invoices.state })
    .from(invoices)
    .where(and(eq(invoices.proposalId, proposalId), eq(invoices.kind, "stage"), isNull(invoices.voidedAt)));
  return new Map(rows.filter((r) => r.stageId).map((r) => [r.stageId!, r.id]));
}

/** The project an invoice belongs to, for access checks. */
export async function projectOfInvoice(db: Db, id: string): Promise<string | null> {
  const [r] = await db.select({ projectId: invoices.projectId }).from(invoices).where(eq(invoices.id, id));
  return r?.projectId ?? null;
}

/** Billing details a new invoice for a project starts from: the project's client name. */
export async function projectBillingInfo(db: Db, projectId: string): Promise<{ teamId: string | null; name: string; client: string; site: string }> {
  const [r] = await db.select({ teamId: projects.teamId, name: projects.name, client: projects.client, site: projects.site }).from(projects).where(eq(projects.id, projectId));
  if (!r) throw new NotFoundError("Project not found");
  return r;
}
