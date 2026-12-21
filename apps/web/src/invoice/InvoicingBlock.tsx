import type { TeamInvoicing } from "@signal/client";
import { DEFAULT_INVOICE_NUMBER_PATTERN, PAYMENT_TERMS, formatInvoiceNumber, isInvoiceNumberPattern, type CompanyDetails, type InvoiceSettings, type PaymentTermsId } from "@signal/core";
import { useEffect, useState } from "react";
import { api } from "../api";
import { Select } from "../ui/Select";

const today = () => new Date().toISOString().slice(0, 10);
const COMPANY_FIELDS: { key: keyof CompanyDetails; label: string; placeholder: string; multiline?: boolean }[] = [
  { key: "legalName", label: "Legal name", placeholder: "e.g. Northlight AV Ltd" },
  { key: "address", label: "Address", placeholder: "Street, city, postcode, country", multiline: true },
  { key: "phone", label: "Phone", placeholder: "+44 20 0000 0000" },
  { key: "email", label: "Email", placeholder: "accounts@yourcompany.com" },
  { key: "website", label: "Website", placeholder: "yourcompany.com" },
  { key: "taxNumber", label: "Tax number", placeholder: "VAT, GST or EIN number" },
];

/**
 * Team › Company details and Invoicing: the details printed beside the team
 * logo on invoices (and proposals), and how invoices are numbered, when
 * they're due, how to pay, and the codes the accounting exports use.
 */
export function InvoicingBlock({ canEdit, run }: { canEdit: boolean; run: (f: () => Promise<unknown>) => Promise<void> }) {
  const [saved, setSaved] = useState<TeamInvoicing | null>(null);
  const [company, setCompany] = useState<CompanyDetails | null>(null);
  const [inv, setInv] = useState<(InvoiceSettings & { next: string }) | null>(null);
  useEffect(() => {
    api.teamInvoicing().then(setSaved, () => undefined);
  }, []);
  if (!saved) return null;

  const c = company ?? saved.company;
  const v = inv ?? { ...saved.invoicing, next: String(saved.nextNumber) };
  const pattern = v.numberPattern ?? DEFAULT_INVOICE_NUMBER_PATTERN;
  const patternOk = isInvoiceNumberPattern(pattern);
  const nextOk = /^\d+$/.test(v.next) && Number(v.next) >= 1;
  const clean = (o: Record<string, string | undefined>) => Object.fromEntries(Object.entries(o).filter(([, x]) => x && x.trim())) as Record<string, string>;

  return (
    <>
      <div className="card-block">
        <h3>Company details</h3>
        <p className="muted text-caption">Printed beside your logo on invoices and proposals. Leave out anything you don't want shown.</p>
        <div className="pricing-grid">
          {COMPANY_FIELDS.map((f) => (
            <label key={f.key} className="contents">
              <span className="pricing-label">{f.label}</span>
              {f.multiline ? (
                <textarea className="textarea" rows={3} disabled={!canEdit} value={c[f.key] ?? ""} placeholder={f.placeholder} maxLength={1000} onChange={(e) => setCompany({ ...c, [f.key]: e.target.value })} />
              ) : (
                <input className="input" disabled={!canEdit} value={c[f.key] ?? ""} placeholder={f.placeholder} maxLength={200} onChange={(e) => setCompany({ ...c, [f.key]: e.target.value })} />
              )}
            </label>
          ))}
        </div>
        {canEdit && company && (
          <div className="row mt-sm">
            <span className="grow" />
            <button type="button" className="btn" onClick={() => setCompany(null)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn primary"
              onClick={() =>
                run(async () => {
                  setSaved(await api.updateTeamInvoicing({ company: clean(c as Record<string, string>) }));
                  setCompany(null);
                })
              }
            >
              Save
            </button>
          </div>
        )}
      </div>

      <div className="card-block">
        <h3>Invoicing</h3>
        <p className="muted text-caption">
          Invoices get the next number when they're sent, so the sequence has no gaps. Carry on from your old tool by setting the next number.
        </p>
        <div className="pricing-grid">
          <label className="contents">
            <span className="pricing-label">Number pattern</span>
            <div className="pricing-rows">
              <input
                className="input mono"
                disabled={!canEdit}
                value={pattern}
                maxLength={30}
                aria-invalid={!patternOk}
                onChange={(e) => setInv({ ...v, numberPattern: e.target.value })}
              />
              <span className={`text-caption ${patternOk ? "muted" : "pattern-error"}`}>
                {patternOk ? `# is the number; {YYYY} or {YY} puts in the year. Next: ${formatInvoiceNumber(pattern, nextOk ? Number(v.next) : 1, today())}` : "Put one run of # where the number goes, e.g. INV-####"}
              </span>
            </div>
          </label>
          <label className="contents">
            <span className="pricing-label">Next number</span>
            <input className="input mono pricing-num" type="number" min="1" step="1" disabled={!canEdit} value={v.next} onChange={(e) => setInv({ ...v, next: e.target.value })} />
          </label>
          <span className="pricing-label">Payment terms</span>
          <Select aria-label="Payment terms" disabled={!canEdit} value={v.terms ?? "net30"} onChange={(e) => setInv({ ...v, terms: e.target.value as PaymentTermsId })}>
            {PAYMENT_TERMS.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </Select>
          <label className="contents">
            <span className="pricing-label">How to pay</span>
            <textarea
              className="textarea"
              rows={3}
              disabled={!canEdit}
              value={v.paymentInstructions ?? ""}
              maxLength={1000}
              placeholder="Bank name, account name, IBAN or sort code and account number, payment reference"
              onChange={(e) => setInv({ ...v, paymentInstructions: e.target.value })}
            />
          </label>
          <label className="contents">
            <span className="pricing-label">Footer</span>
            <input className="input" disabled={!canEdit} value={v.footer ?? ""} maxLength={500} placeholder="e.g. Company number 01234567 · Thank you for your business" onChange={(e) => setInv({ ...v, footer: e.target.value })} />
          </label>
          <span className="pricing-label">Xero export</span>
          <div className="row">
            <input className="input mono" disabled={!canEdit} value={v.xeroAccountCode ?? ""} maxLength={20} placeholder="Account code, e.g. 200" aria-label="Xero account code" onChange={(e) => setInv({ ...v, xeroAccountCode: e.target.value })} />
            <input className="input" disabled={!canEdit} value={v.xeroTaxType ?? ""} maxLength={60} placeholder="Tax rate, e.g. 20% (VAT on Income)" aria-label="Xero tax rate" onChange={(e) => setInv({ ...v, xeroTaxType: e.target.value })} />
          </div>
          <label className="contents">
            <span className="pricing-label">QuickBooks export</span>
            <input className="input" disabled={!canEdit} value={v.quickbooksItem ?? ""} maxLength={100} placeholder="Product/service, e.g. Services" onChange={(e) => setInv({ ...v, quickbooksItem: e.target.value })} />
          </label>
        </div>
        {canEdit && inv && (
          <div className="row mt-sm">
            <span className={`text-caption grow ${patternOk && nextOk ? "muted" : "pattern-error"}`}>{patternOk && nextOk ? "Applies to invoices sent from now on." : "Check the pattern and the next number."}</span>
            <button type="button" className="btn" onClick={() => setInv(null)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn primary"
              disabled={!patternOk || !nextOk}
              onClick={() =>
                run(async () => {
                  const { next, ...rest } = v;
                  setSaved(
                    await api.updateTeamInvoicing({
                      invoicing: clean(rest as Record<string, string>) as InvoiceSettings,
                      ...(Number(next) !== saved.nextNumber ? { nextNumber: Number(next) } : {}),
                    }),
                  );
                  setInv(null);
                })
              }
            >
              Save
            </button>
          </div>
        )}
      </div>
    </>
  );
}
