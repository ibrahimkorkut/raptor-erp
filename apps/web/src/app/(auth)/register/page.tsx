'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { BURSA_INDUSTRY_PROFILES } from '@raptor/shared';
import { RaptorPixelHead } from '@/components/brand/RaptorPixelHead';
import { Button, Input, Select } from '@/components/ui/primitives';
import { apiFetch } from '@/lib/api';
import { useRaptor } from '@/lib/store';
import type { AuthUser } from '@raptor/shared';

interface RegResponse {
  access_token: string;
  refresh_token: string;
  user: AuthUser;
}

export default function RegisterPage() {
  const router = useRouter();
  const { setSession, showToast } = useRaptor();
  const [form, setForm] = useState({
    tenant_name: '',
    tenant_slug: '',
    industry_profile: 'AUTOMOTIVE_OSB',
    default_currency: 'TRY',
    full_name: '',
    email: '',
    password: '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await apiFetch<RegResponse>(
        '/auth/register',
        { method: 'POST', body: JSON.stringify(form) },
        false
      );
      await setSession(res.access_token, res.refresh_token, res.user);
      showToast('Organizasyonunuz izole kurumsal ortamda oluşturuldu!');
      router.push('/overview');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#111612] p-3 sm:p-6">
      <div className="w-full max-w-2xl bg-white dark:bg-[#131a15] border border-slate-200 dark:border-[#243227] rounded-2xl sm:rounded-3xl shadow-2xl p-5 sm:p-8 space-y-6">
        <div className="flex items-start sm:items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3">
            <RaptorPixelHead className="w-9 h-8" chomping />
            <div>
              <h1 className="text-lg font-extrabold text-slate-900 dark:text-white">Yeni SaaS Organizasyon Kurulumu</h1>
              <p className="text-xs text-slate-500">İzole kurumsal çalışma alanı + TDHP + 14 gün ücretsiz deneme</p>
            </div>
          </div>
          <Link href="/login" className="text-xs font-semibold text-[#1b4327] dark:text-[#a3e635] hover:underline">
            Giriş Yap
          </Link>
        </div>

        <form onSubmit={onSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold">Şirket Adı</label>
            <Input
              required
              value={form.tenant_name}
              onChange={(e) => {
                const name = e.target.value;
                const slug = name
                  .toLowerCase()
                  .replace(/ı/g, 'i').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ş/g, 's').replace(/ö/g, 'o').replace(/ç/g, 'c')
                  .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
                setForm({ ...form, tenant_name: name, tenant_slug: slug });
              }}
              placeholder="Örn: Marmara Kalıp A.Ş."
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold">Organizasyon Slug</label>
            <Input required value={form.tenant_slug} onChange={(e) => setForm({ ...form, tenant_slug: e.target.value })} placeholder="marmara-kalip" />
          </div>
          <div className="md:col-span-2 space-y-1.5">
            <label className="text-xs font-semibold">Bursa OSB Sektör Profili</label>
            <Select value={form.industry_profile} onChange={(e) => setForm({ ...form, industry_profile: e.target.value })}>
              {BURSA_INDUSTRY_PROFILES.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.nameTr}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold">Yönetici Adı Soyadı</label>
            <Input required value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} placeholder="Ahmet Yılmaz" />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold">Para Birimi</label>
            <Select value={form.default_currency} onChange={(e) => setForm({ ...form, default_currency: e.target.value })}>
              <option value="TRY">TRY — Türk Lirası</option>
              <option value="EUR">EUR — Euro</option>
              <option value="USD">USD — US Dollar</option>
            </Select>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold">E-Posta</label>
            <Input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="yonetici@firma.com.tr" />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold">Şifre (min 8 karakter)</label>
            <Input type="password" minLength={8} required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="••••••••" />
          </div>

          {error && (
            <div className="md:col-span-2 p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          <div className="md:col-span-2 pt-2">
            <Button type="submit" disabled={busy} className="w-full py-2.5 text-sm">
              {busy ? 'Tenant oluşturuluyor...' : 'İzole Organizasyonu Oluştur ve Başla'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
