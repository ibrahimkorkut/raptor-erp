'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Plus, CheckCircle2 } from 'lucide-react';
import { apiFetch, downloadProtectedFile } from '@/lib/api';
import { formatDate, formatMoney } from '@/lib/format';
import { useRaptor } from '@/lib/store';
import { OdooChatterButton } from '@/components/odoo/OdooChatter';
import { Badge, Button, Card, Input, Modal, PageHeader, Select, Tabs, statusTone } from '@/components/ui/primitives';

interface Account { id: string; code: string; name: string; account_type: string; currency: string; is_system: boolean }
interface Invoice { id: string; invoice_type: string; invoice_no: string; party_name: string; issue_date: string; currency: string; subtotal: string; tax_total: string; grand_total: string; paid_amount: string; status: string; is_demo: boolean }
interface Journal { id: string; entry_no: string; entry_date: string; description: string; status: string; total_debit: string; total_credit: string }
interface BankCash { id: string; account_kind: string; name: string; bank_name: string | null; iban: string | null; currency: string; balance: string }
interface TrialRow { code: string; name: string; account_type: string; total_debit: string; total_credit: string; balance: string }

export default function FinancePage() {
  const qc = useQueryClient();
  const { locale, showToast } = useRaptor();
  const [tab, setTab] = useState('invoices');
  const [invModal, setInvModal] = useState(false);
  const [jeModal, setJeModal] = useState(false);
  const [invForm, setInvForm] = useState({ invoice_type: 'SALES', party_name: '', subtotal: '100000', tax_rate: '20', currency: 'TRY' });
  const [jeForm, setJeForm] = useState({ description: '', debitAcct: '', creditAcct: '', amount: '50000' });

  const { data: invoices = [] } = useQuery({ queryKey: ['fin-invoices'], queryFn: () => apiFetch<Invoice[]>('/finance/invoices') });
  const { data: accounts = [] } = useQuery({ queryKey: ['fin-accounts'], queryFn: () => apiFetch<Account[]>('/finance/accounts') });
  const { data: journals = [] } = useQuery({ queryKey: ['fin-journals'], queryFn: () => apiFetch<Journal[]>('/finance/journals') });
  const { data: bankCash = [] } = useQuery({ queryKey: ['fin-bank'], queryFn: () => apiFetch<BankCash[]>('/finance/bank-cash') });
  const { data: trial = [] } = useQuery({ queryKey: ['fin-trial'], queryFn: () => apiFetch<TrialRow[]>('/finance/reports/trial-balance') });

  const createInv = useMutation({
    mutationFn: () =>
      apiFetch('/finance/invoices', {
        method: 'POST',
        body: JSON.stringify({
          invoice_type: invForm.invoice_type,
          party_name: invForm.party_name,
          subtotal: Number(invForm.subtotal),
          tax_rate: Number(invForm.tax_rate),
          currency: invForm.currency,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['fin-invoices'] });
      qc.invalidateQueries({ queryKey: ['fin-journals'] });
      qc.invalidateQueries({ queryKey: ['fin-trial'] });
      qc.invalidateQueries({ queryKey: ['dashboard-overview'] });
      setInvModal(false);
      setInvForm({ invoice_type: 'SALES', party_name: '', subtotal: '100000', tax_rate: '20', currency: 'TRY' });
      showToast('Fatura oluşturuldu ve yevmiye fişi işlendi.');
    },
    onError: (e: Error) => showToast(e.message, 'err'),
  });

  const payInv = useMutation({
    mutationFn: (inv: Invoice) =>
      apiFetch(`/finance/invoices/${inv.id}/pay`, {
        method: 'POST',
        body: JSON.stringify({ amount: Number(inv.grand_total) - Number(inv.paid_amount) }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['fin-invoices'] });
      qc.invalidateQueries({ queryKey: ['fin-journals'] });
      qc.invalidateQueries({ queryKey: ['fin-trial'] });
      qc.invalidateQueries({ queryKey: ['dashboard-overview'] });
      showToast('Tahsilat/ödeme kaydedildi.');
    },
  });

  const createJournal = useMutation({
    mutationFn: () =>
      apiFetch('/finance/journals', {
        method: 'POST',
        body: JSON.stringify({
          description: jeForm.description,
          lines: [
            { account_id: jeForm.debitAcct, debit: Number(jeForm.amount), credit: 0, memo: 'Borç' },
            { account_id: jeForm.creditAcct, debit: 0, credit: Number(jeForm.amount), memo: 'Alacak' },
          ],
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['fin-journals'] });
      qc.invalidateQueries({ queryKey: ['fin-trial'] });
      setJeModal(false);
      showToast('Dengeli yevmiye fişi kaydedildi.');
    },
    onError: (e: Error) => showToast(e.message, 'err'),
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title="Finans & Muhasebe (TDHP)"
        subtitle="Çift taraflı yevmiye, mizan, kasa/banka ve GİB UBL-TR 1.2 e-Fatura yönetimi."
        actions={
          <>
            <OdooChatterButton entityType="invoice" />
            <Button variant="secondary" onClick={() => setJeModal(true)}>
              <Plus className="w-3.5 h-3.5" /> Yevmiye Fişi
            </Button>
            <Button onClick={() => setInvModal(true)}>
              <Plus className="w-3.5 h-3.5" /> Yeni Fatura
            </Button>
          </>
        }
      />

      <Tabs
        active={tab}
        onChange={setTab}
        items={[
          { key: 'invoices', label: `Faturalar (${invoices.length})` },
          { key: 'accounts', label: `TDHP Hesap Planı (${accounts.length})` },
          { key: 'journals', label: `Yevmiye Defteri (${journals.length})` },
          { key: 'bank', label: `Kasa & Banka (${bankCash.length})` },
          { key: 'trial', label: 'Mizan Raporu' },
        ]}
      />

      {tab === 'invoices' && (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[700px] text-xs">
            <thead>
              <tr className="text-left text-slate-500 border-b border-slate-100 dark:border-[#1f2b22] bg-slate-50/70 dark:bg-[#0e140f]">
                <th className="p-3.5">Fatura No</th>
                <th className="p-3.5">Tür</th>
                <th className="p-3.5">Cari</th>
                <th className="p-3.5">Tarih</th>
                <th className="p-3.5 text-right">Genel Toplam</th>
                <th className="p-3.5">Durum</th>
                <th className="p-3.5 text-right">İşlemler</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1a241d]">
              {invoices.map((inv) => (
                <tr key={inv.id} className="hover:bg-slate-50/60 dark:hover:bg-[#172019]">
                  <td className="p-3.5 font-mono font-bold text-slate-900 dark:text-white">
                    {inv.invoice_no} {inv.is_demo && <Badge tone="amber">DEMO</Badge>}
                  </td>
                  <td className="p-3.5"><Badge tone={inv.invoice_type === 'SALES' ? 'green' : 'blue'}>{inv.invoice_type}</Badge></td>
                  <td className="p-3.5">{inv.party_name}</td>
                  <td className="p-3.5 text-slate-500">{formatDate(inv.issue_date, locale)}</td>
                  <td className="p-3.5 text-right font-mono font-bold">{formatMoney(inv.grand_total, inv.currency, locale)}</td>
                  <td className="p-3.5"><Badge tone={statusTone(inv.status)}>{inv.status}</Badge></td>
                  <td className="p-3.5 text-right space-x-1.5 whitespace-nowrap">
                    {inv.status !== 'PAID' && (
                      <Button size="sm" variant="secondary" onClick={() => payInv.mutate(inv)}>
                        <CheckCircle2 className="w-3 h-3" /> Ödendi
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        downloadProtectedFile(`/finance/invoices/${inv.id}/ubl-xml`, `${inv.invoice_no}.xml`)
                          .then(() => showToast(`${inv.invoice_no}.xml indirildi`))
                          .catch((e) => showToast(e.message, 'err'))
                      }
                    >
                      <Download className="w-3 h-3" /> UBL-TR
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {tab === 'accounts' && (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-xs">
            <thead>
              <tr className="text-left text-slate-500 border-b border-slate-100 dark:border-[#1f2b22] bg-slate-50/70 dark:bg-[#0e140f]">
                <th className="p-3.5">Hesap Kodu</th>
                <th className="p-3.5">Hesap Adı (TDHP)</th>
                <th className="p-3.5">Sınıf</th>
                <th className="p-3.5">Döviz</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1a241d]">
              {accounts.map((a) => (
                <tr key={a.id}>
                  <td className="p-3.5 font-mono font-bold text-[#1b4327] dark:text-[#a3e635]">{a.code}</td>
                  <td className="p-3.5 font-medium">{a.name}</td>
                  <td className="p-3.5"><Badge tone="neutral">{a.account_type}</Badge></td>
                  <td className="p-3.5 font-mono">{a.currency}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {tab === 'journals' && (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-xs">
            <thead>
              <tr className="text-left text-slate-500 border-b border-slate-100 dark:border-[#1f2b22] bg-slate-50/70 dark:bg-[#0e140f]">
                <th className="p-3.5">Fiş No</th>
                <th className="p-3.5">Tarih</th>
                <th className="p-3.5">Açıklama</th>
                <th className="p-3.5 text-right">Borç</th>
                <th className="p-3.5 text-right">Alacak</th>
                <th className="p-3.5">Durum</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1a241d]">
              {journals.map((j) => (
                <tr key={j.id}>
                  <td className="p-3.5 font-mono font-bold">{j.entry_no}</td>
                  <td className="p-3.5 text-slate-500">{formatDate(j.entry_date, locale)}</td>
                  <td className="p-3.5">{j.description}</td>
                  <td className="p-3.5 text-right font-mono">{formatMoney(j.total_debit, 'TRY', locale)}</td>
                  <td className="p-3.5 text-right font-mono">{formatMoney(j.total_credit, 'TRY', locale)}</td>
                  <td className="p-3.5"><Badge tone={statusTone(j.status)}>{j.status}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {tab === 'bank' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {bankCash.map((b) => (
            <Card key={b.id} className="p-5 space-y-2">
              <div className="flex items-center justify-between">
                <Badge tone={b.account_kind === 'BANK' ? 'blue' : 'green'}>{b.account_kind}</Badge>
                <span className="font-mono text-xs text-slate-500">{b.currency}</span>
              </div>
              <div className="text-sm font-bold text-slate-900 dark:text-white">{b.name}</div>
              {b.bank_name && <div className="text-xs text-slate-500">{b.bank_name}</div>}
              {b.iban && <div className="text-[11px] font-mono text-slate-400 break-all">{b.iban}</div>}
              <div className="text-xl font-extrabold font-mono text-[#1b4327] dark:text-[#a3e635] pt-2">
                {formatMoney(b.balance, b.currency, locale)}
              </div>
            </Card>
          ))}
        </div>
      )}

      {tab === 'trial' && (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-xs">
            <thead>
              <tr className="text-left text-slate-500 border-b border-slate-100 dark:border-[#1f2b22] bg-slate-50/70 dark:bg-[#0e140f]">
                <th className="p-3.5">Kod</th>
                <th className="p-3.5">Hesap</th>
                <th className="p-3.5 text-right">Borç Toplamı</th>
                <th className="p-3.5 text-right">Alacak Toplamı</th>
                <th className="p-3.5 text-right">Bakiye</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1a241d]">
              {trial.map((r) => (
                <tr key={r.code}>
                  <td className="p-3.5 font-mono font-bold">{r.code}</td>
                  <td className="p-3.5">{r.name}</td>
                  <td className="p-3.5 text-right font-mono">{formatMoney(r.total_debit, 'TRY', locale)}</td>
                  <td className="p-3.5 text-right font-mono">{formatMoney(r.total_credit, 'TRY', locale)}</td>
                  <td className="p-3.5 text-right font-mono font-bold">{formatMoney(r.balance, 'TRY', locale)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-slate-50/80 dark:bg-[#0e140f] border-t-2 border-slate-200 dark:border-[#243227] font-bold">
                <td className="p-3.5" colSpan={2}>Toplam (Mizan Dengesi)</td>
                <td className="p-3.5 text-right font-mono text-[#1b4327] dark:text-[#a3e635]">
                  {formatMoney(trial.reduce((s, r) => s + Number(r.total_debit), 0), 'TRY', locale)}
                </td>
                <td className="p-3.5 text-right font-mono text-[#1b4327] dark:text-[#a3e635]">
                  {formatMoney(trial.reduce((s, r) => s + Number(r.total_credit), 0), 'TRY', locale)}
                </td>
                <td className="p-3.5 text-right font-mono">
                  {formatMoney(trial.reduce((s, r) => s + Number(r.balance), 0), 'TRY', locale)}
                </td>
              </tr>
            </tfoot>
          </table>
        </Card>
      )}

      <Modal open={invModal} title="Yeni Fatura Oluştur" onClose={() => setInvModal(false)}>
        <form onSubmit={(e) => { e.preventDefault(); createInv.mutate(); }} className="space-y-3">
          <Select value={invForm.invoice_type} onChange={(e) => setInvForm({ ...invForm, invoice_type: e.target.value })}>
            <option value="SALES">Satış Faturası (SALES)</option>
            <option value="PURCHASE">Alış Faturası (PURCHASE)</option>
          </Select>
          <Input required placeholder="Cari Ünvanı" value={invForm.party_name} onChange={(e) => setInvForm({ ...invForm, party_name: e.target.value })} />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <Input type="number" required placeholder="Ara Toplam" value={invForm.subtotal} onChange={(e) => setInvForm({ ...invForm, subtotal: e.target.value })} />
            <Input type="number" placeholder="KDV %" value={invForm.tax_rate} onChange={(e) => setInvForm({ ...invForm, tax_rate: e.target.value })} />
            <Select value={invForm.currency} onChange={(e) => setInvForm({ ...invForm, currency: e.target.value })}>
              <option value="TRY">TRY</option>
              <option value="EUR">EUR</option>
              <option value="USD">USD</option>
            </Select>
          </div>
          <Button type="submit" disabled={createInv.isPending} className="w-full">Fatura Kes</Button>
        </form>
      </Modal>

      <Modal open={jeModal} title="Dengeli Yevmiye Fişi (Borç = Alacak)" onClose={() => setJeModal(false)}>
        <form onSubmit={(e) => { e.preventDefault(); createJournal.mutate(); }} className="space-y-3">
          <Input required placeholder="Fiş açıklaması" value={jeForm.description} onChange={(e) => setJeForm({ ...jeForm, description: e.target.value })} />
          <Select required value={jeForm.debitAcct} onChange={(e) => setJeForm({ ...jeForm, debitAcct: e.target.value })}>
            <option value="">Borç Hesabı Seçin</option>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.code} — {a.name}</option>)}
          </Select>
          <Select required value={jeForm.creditAcct} onChange={(e) => setJeForm({ ...jeForm, creditAcct: e.target.value })}>
            <option value="">Alacak Hesabı Seçin</option>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.code} — {a.name}</option>)}
          </Select>
          <Input type="number" required placeholder="Tutar" value={jeForm.amount} onChange={(e) => setJeForm({ ...jeForm, amount: e.target.value })} />
          <Button type="submit" disabled={createJournal.isPending} className="w-full">Fişi Kaydet</Button>
        </form>
      </Modal>
    </div>
  );
}
