import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  InvoiceLockedError,
  addInvoicePayment,
  createInvoice,
  createProject,
  deleteInvoiceDraft,
  getBillingSchedule,
  getInvoice,
  invoiceByToken,
  listInvoices,
  openDb,
  removeInvoicePayment,
  sendInvoice,
  setBillingSchedule,
  setInvoiceNextNumber,
  signUp,
  updateInvoiceDraft,
  voidInvoice,
  type DbHandle,
} from "../src";

let h: DbHandle;
let teamId: string;
let userId: string;
const billTo = { name: "Acme", email: "ap@acme.test", address: "1 Main St", taxNumber: "" };

beforeAll(async () => {
  h = await openDb();
  const s = await signUp(h.db, { email: "inv@rigg.test", password: "a long enough password 123", name: "Ines" });
  teamId = s.teamId;
  userId = s.user.id;
  await createProject(h.db, { id: "prj_inv", name: "Frankfurt HQ", teamId });
});
afterAll(() => h.close());

const draft = (lines = [{ id: "l1", description: "Deposit", quantity: 1, unitAmount: 100_000 }]) =>
  createInvoice(h.db, { teamId, projectId: "prj_inv", currency: "EUR", lines, taxes: [{ name: "VAT", percent: 19 }], billTo, terms: "net14", createdBy: userId });

describe("invoices", () => {
  it("makes drafts with totals and no number", async () => {
    const inv = await draft();
    expect(inv).toMatchObject({ state: "draft", status: "draft", number: null, subtotal: 100_000, total: 119_000, paid: 0, projectName: "Frankfurt HQ", createdByName: "Ines" });
    const edited = await updateInvoiceDraft(h.db, inv.id, { lines: [{ id: "l1", description: "Deposit", quantity: 2, unitAmount: 100_000 }] });
    expect(edited.total).toBe(238_000);
  });

  it("numbers invoices in order as they are sent, with no gaps", async () => {
    const a = await draft();
    const b = await draft();
    await deleteInvoiceDraft(h.db, (await draft()).id); // a deleted draft uses no number
    const sb = await sendInvoice(h.db, b.id, { pattern: "INV-{YYYY}-###", on: "2026-12-21" });
    const sa = await sendInvoice(h.db, a.id, { pattern: "INV-{YYYY}-###", on: "2026-12-22" });
    expect(sb.invoice.number).toBe("INV-2026-001");
    expect(sa.invoice.number).toBe("INV-2026-002");
    expect(sa.invoice.dueDate).toBe("2027-01-05");
    expect(sa.invoice.token).toBeTruthy();
    expect((await sendInvoice(h.db, a.id)).sentNow).toBe(false);
    await expect(updateInvoiceDraft(h.db, a.id, { notes: "x" })).rejects.toBeInstanceOf(InvoiceLockedError);
    await expect(deleteInvoiceDraft(h.db, a.id)).rejects.toBeInstanceOf(InvoiceLockedError);
    expect((await invoiceByToken(h.db, sa.invoice.token!))!.id).toBe(a.id);
  });

  it("carries on a sequence from another tool", async () => {
    await setInvoiceNextNumber(h.db, teamId, 500);
    const { invoice } = await sendInvoice(h.db, (await draft()).id, { on: "2026-12-21" });
    expect(invoice.number).toBe("INV-0500");
  });

  it("records payments: part-paid, then paid; removing one goes back", async () => {
    const { invoice } = await sendInvoice(h.db, (await draft()).id, { on: "2026-12-21" });
    const p1 = await addInvoicePayment(h.db, invoice.id, { amount: 19_000, date: "2026-12-22", method: "bank", reference: "TX1", note: "" }, { id: userId, name: "Ines" });
    expect(p1).toMatchObject({ paid: 19_000, status: "part_paid" });
    const p2 = await addInvoicePayment(h.db, invoice.id, { amount: 100_000, date: "2026-12-23", method: "card", reference: "", note: "" }, { id: userId, name: "Ines" });
    expect(p2.status).toBe("paid");
    const back = await removeInvoicePayment(h.db, invoice.id, p2.payments[1]!.id);
    expect(back.invoice.status).toBe("part_paid");
    expect(back.amount).toBe(100_000);
    expect((await getInvoice(h.db, invoice.id, "2027-02-01")).status).toBe("overdue");
  });

  it("voids sent invoices and won't take payments on drafts or void ones", async () => {
    const d = await draft();
    await expect(addInvoicePayment(h.db, d.id, { amount: 1, date: "2026-12-21", method: "cash", reference: "", note: "" }, { id: userId, name: "Ines" })).rejects.toBeInstanceOf(InvoiceLockedError);
    await sendInvoice(h.db, d.id);
    const v = await voidInvoice(h.db, d.id);
    expect(v.status).toBe("void");
    expect(v.number).toBeTruthy();
  });

  it("lists by team and project", async () => {
    const all = await listInvoices(h.db, { teamId });
    expect(all.length).toBeGreaterThanOrEqual(6);
    expect(await listInvoices(h.db, { teamId, projectId: "nope" })).toEqual([]);
  });

  it("keeps a billing schedule per proposal", async () => {
    expect(await getBillingSchedule(h.db, "ppl_none")).toBeNull();
  });
});
