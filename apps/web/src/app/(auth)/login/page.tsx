'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ShieldCheck, Factory, Layers, ArrowRight } from 'lucide-react';
import { RaptorPixelHead } from '@/components/brand/RaptorPixelHead';
import { Button, Input } from '@/components/ui/primitives';
import { apiFetch } from '@/lib/api';
import { useRaptor } from '@/lib/store';
import type { AuthUser } from '@raptor/shared';

interface LoginResponse {
  access_token: string;
  refresh_token: string;
  user: AuthUser;
}

export default function LoginPage() {
  const router = useRouter();
  const { setSession, showToast } = useRaptor();
  const [tenantSlug, setTenantSlug] = useState('uludag-otomotiv');
  const [email, setEmail] = useState('admin@uludagoto.com.tr');
  const [password, setPassword] = useState(
    process.env.NEXT_PUBLIC_STATIC_DEMO === 'true' ? 'Raptor2026!' : ''
  );
  const [totpCode, setTotpCode] = useState('');
  const [totpRequired, setTotpRequired] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await apiFetch<LoginResponse>(
        '/auth/login',
        {
          method: 'POST',
          body: JSON.stringify({
            tenant_slug: tenantSlug,
            email,
            password,
            ...(totpRequired && totpCode.trim() ? { totp_code: totpCode.trim() } : {}),
          }),
        },
        false
      );
      await setSession(res.access_token, res.refresh_token, res.user);
      showToast(`Hoş geldiniz, ${res.user.full_name}`);
      router.push('/overview');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Login failed';
      if (msg.includes('TOTP_REQUIRED')) {
        setTotpRequired(true);
        setError('Hesabınızda 2FA etkin. Lütfen 6 haneli doğrulama kodunu girin.');
      } else {
        setError(msg);
      }
    } finally {
      setBusy(false);
    }
  }

  function fillDemo(slug: string, mail: string) {
    setTenantSlug(slug);
    setEmail(mail);
    setPassword('Raptor2026!');
    setError('');
  }

  return (
    <div className="min-h-screen grid lg:grid-cols-12 bg-[#f8fafc] dark:bg-[#0b0f0c]">
      {/* Left Signature Raptor Panel */}
      <div className="order-2 lg:order-1 lg:col-span-6 bg-[#111612] text-white p-6 sm:p-10 lg:p-16 flex flex-col justify-between border-t lg:border-t-0 lg:border-r border-[#1c261e] relative overflow-hidden">
        <div className="absolute -bottom-32 -right-32 w-96 h-96 rounded-full bg-[#1b4327]/35 blur-3xl pointer-events-none" />
        <div className="hidden lg:flex items-center gap-3 relative z-10">
          <RaptorPixelHead className="w-11 h-9" chomping eatingDots />
          <div>
            <div className="text-xl font-extrabold tracking-tight">
              RAPTOR <span className="text-[#a3e635]">ERP</span>
            </div>
            <div className="text-xs text-[#7c9180] font-medium">Engineered in Bursa. Built for Business.</div>
          </div>
        </div>

        <div className="space-y-5 sm:space-y-6 my-6 lg:my-12 relative z-10">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#1b2f1e] border border-[#2c4d31] text-[#a3e635] text-xs font-semibold">
            <span className="w-2 h-2 rounded-full bg-[#4ade80] animate-pulse" />
            Kurumsal Bulut ERP · 24 Entegre Modül · 7/24 Kesintisiz
          </div>
          <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight leading-tight">
            SAP &amp; Odoo gücü,<br />
            <span className="text-[#a3e635]">Bursa sanayisine</span> özel hız.
          </h1>
          <p className="text-base sm:text-lg font-semibold text-white/95 max-w-md leading-snug">
            &ldquo;Üretimden finansa, sahadan yönetime — tüm fabrikanız tek kalpte, tam kontrolde.&rdquo;
          </p>
          <p className="text-xs sm:text-sm text-slate-300/80 max-w-md leading-relaxed">
            Çoklu şirket, depo, e-Fatura, CRM, İK ve Bursa OSB üretim operasyonlarınızı tek bulut platformunda hızla yönetin.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
            {[
              { icon: ShieldCheck, title: 'Tam Veri İzolasyonu', desc: 'Şirket bazlı şifreli bulut koruması' },
              { icon: Factory, title: 'Bursa OSB Uyumlu', desc: 'BOSB · DOSAB · İnegöl hazır profilleri' },
              { icon: Layers, title: 'Anlık Performans', desc: 'Milisaniye tepki, kesintisiz çalışma' },
            ].map((f) => (
              <div key={f.title} className="p-3.5 rounded-2xl bg-[#162017] border border-[#223325]">
                <f.icon className="w-4 h-4 text-[#a3e635] mb-2" />
                <div className="text-xs font-bold text-white">{f.title}</div>
                <div className="text-[11px] text-slate-400 mt-0.5">{f.desc}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="text-[11px] text-slate-500 relative z-10">
          © 2026 RAPTOR ERP · Bursa, Türkiye · Global SaaS Edition
        </div>
      </div>

      {/* Right Login Form */}
      <div className="order-1 lg:order-2 lg:col-span-6 flex items-center justify-center p-5 sm:p-8 lg:p-12">
        <div className="w-full max-w-md space-y-5 sm:space-y-6">
          <div className="flex lg:hidden items-center gap-2.5 pb-1">
            <RaptorPixelHead className="w-9 h-8" chomping eatingDots />
            <div>
              <div className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white">
                RAPTOR <span className="text-[#1b4327] dark:text-[#a3e635]">ERP</span>
              </div>
              <div className="text-[11px] text-slate-500 font-medium">Engineered in Bursa. Built for Business.</div>
            </div>
          </div>
          <div>
            <h2 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">Kurumsal Giriş</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Organizasyon kodunuz ve yönetici hesabınızla oturum açın.
            </p>
          </div>

          {/* Clearly Labeled Demo Quick-Fill */}
          <div className="p-3.5 rounded-2xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 space-y-2">
            <div className="text-[10px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
              DEMO VERİ ORTAMI — Hızlı Doldur (Şifre: Raptor2026!)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => fillDemo('uludag-otomotiv', 'admin@uludagoto.com.tr')}
                className="text-left p-2 rounded-xl bg-white dark:bg-[#131a15] border border-amber-200/80 dark:border-[#243227] hover:border-[#1b4327] transition"
              >
                <div className="text-[11px] font-bold text-slate-900 dark:text-white">Uludağ Otomotiv</div>
                <div className="text-[10px] text-slate-500">BOSB · Super Admin</div>
              </button>
              <button
                type="button"
                onClick={() => fillDemo('ipekyolu-tekstil', 'admin@ipekyolutekstil.com.tr')}
                className="text-left p-2 rounded-xl bg-white dark:bg-[#131a15] border border-amber-200/80 dark:border-[#243227] hover:border-[#1b4327] transition"
              >
                <div className="text-[11px] font-bold text-slate-900 dark:text-white">İpekYolu Tekstil</div>
                <div className="text-[10px] text-slate-500">DOSAB · Isolation Demo</div>
              </button>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Organizasyon Slug (Tenant)</label>
              <Input value={tenantSlug} onChange={(e) => setTenantSlug(e.target.value)} placeholder="uludag-otomotiv" required />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">E-Posta</label>
              <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="admin@firma.com.tr" required />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Şifre</label>
              <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" required />
            </div>
            {totpRequired && (
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">2FA Doğrulama Kodu (TOTP)</label>
                <Input
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value)}
                  placeholder="123456"
                  maxLength={6}
                  inputMode="numeric"
                  className="font-mono tracking-widest text-center"
                  required
                />
              </div>
            )}

            {error && (
              <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
                {error}
              </div>
            )}

            <Button type="submit" disabled={busy} className="w-full py-2.5 text-sm">
              {busy ? 'Oturum açılıyor...' : 'Giriş Yap'}
              <ArrowRight className="w-4 h-4" />
            </Button>
          </form>

          <div className="text-center text-xs text-slate-500">
            Yeni bir şirket hesabı mı açmak istiyorsunuz?{' '}
            <Link href="/register" className="font-bold text-[#1b4327] dark:text-[#a3e635] hover:underline">
              14 Gün Ücretsiz Başlat
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
