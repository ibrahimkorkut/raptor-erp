'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Sparkles, Send, X, ShieldCheck, KeyRound, History } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useRaptor } from '@/lib/store';
import { Badge, Button, Input, Select } from '@/components/ui/primitives';

interface DataCard {
  label: string;
  value: string;
  tone: string;
}

interface Proposal {
  action_id: string;
  confirmation_token: string;
  title: string;
  summary: string;
  tool_name: string;
}

interface ChatMsg {
  role: 'user' | 'assistant';
  content: string;
  data_cards?: DataCard[];
  proposal?: Proposal | null;
  confirmed?: boolean;
}

interface ProviderCfg {
  id: string;
  provider: string;
  model_name: string;
  key_last4: string;
  is_active: boolean;
}

interface ActionLog {
  id: string;
  action_type: string;
  tool_name: string;
  status: string;
  created_at: string;
}

const QUICK_PROMPTS = [
  'Bu ayki satışlar',
  'Hangi ürünler azalıyor?',
  'Aylık finansal rapor hazırla',
  'Bekleyen onayları göster',
  'Anomali taraması yap',
  'Kritik stok bildirimi oluştur',
];

export function CopilotDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const { showToast } = useRaptor();
  const [tab, setTab] = useState<'chat' | 'providers' | 'logs'>('chat');
  const [input, setInput] = useState('');
  const [convId, setConvId] = useState<string | undefined>(undefined);
  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      role: 'assistant',
      content: 'Merhaba! Ben RAPTOR Copilot. Yetkileriniz dahilinde satış, stok, finans, onay ve anomali analizlerini güvenle sunabilirim. Hassas işlemler için onayınız istenir.',
    },
  ]);
  const [provForm, setProvForm] = useState({ provider: 'GEMINI', model_name: 'gemini-2.5-flash', api_key: '' });

  const { data: providers = [] } = useQuery({
    queryKey: ['copilot-providers'],
    queryFn: () => apiFetch<ProviderCfg[]>('/copilot/providers'),
    enabled: open && tab === 'providers',
  });
  const { data: logs = [] } = useQuery({
    queryKey: ['copilot-logs'],
    queryFn: () => apiFetch<ActionLog[]>('/copilot/actions'),
    enabled: open && tab === 'logs',
  });

  const sendChat = useMutation({
    mutationFn: (text: string) =>
      apiFetch<{ conversation_id: string; reply: string; data_cards: DataCard[]; proposal: Proposal | null }>('/copilot/chat', {
        method: 'POST',
        body: JSON.stringify({ message: text, conversation_id: convId }),
      }),
    onSuccess: (res) => {
      setConvId(res.conversation_id);
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: res.reply, data_cards: res.data_cards, proposal: res.proposal },
      ]);
      qc.invalidateQueries({ queryKey: ['copilot-logs'] });
    },
    onError: (e: Error) => showToast(e.message, 'err'),
  });

  const confirmAction = useMutation({
    mutationFn: ({ actionId, token }: { actionId: string; token: string }) =>
      apiFetch(`/copilot/actions/${actionId}/confirm`, {
        method: 'POST',
        body: JSON.stringify({ confirmation_token: token }),
      }),
    onSuccess: (_, vars) => {
      setMessages((prev) =>
        prev.map((m) => (m.proposal?.action_id === vars.actionId ? { ...m, confirmed: true } : m))
      );
      qc.invalidateQueries({ queryKey: ['notifications-feed'] });
      qc.invalidateQueries({ queryKey: ['copilot-logs'] });
      showToast('AI önerisi onaylandı ve güvenle uygulandı.');
    },
    onError: (e: Error) => showToast(e.message, 'err'),
  });

  const saveProv = useMutation({
    mutationFn: () => apiFetch('/copilot/providers', { method: 'POST', body: JSON.stringify(provForm) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['copilot-providers'] });
      setProvForm((f) => ({ ...f, api_key: '' }));
      showToast('Sağlayıcı anahtarı şifrelenerek kaydedildi.');
    },
    onError: (e: Error) => showToast(e.message, 'err'),
  });

  function submitPrompt(text: string) {
    const clean = text.trim();
    if (!clean || sendChat.isPending) return;
    setMessages((prev) => [...prev, { role: 'user', content: clean }]);
    setInput('');
    sendChat.mutate(clean);
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[2px]" onClick={onClose}>
      <aside
        className="w-full max-w-md h-full bg-white dark:bg-[#111612] border-l border-slate-200 dark:border-[#243227] flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-4 border-b border-slate-100 dark:border-[#1c261e] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="p-1.5 rounded-xl bg-[#111612] dark:bg-[#a3e635] text-[#a3e635] dark:text-[#111612]">
              <Sparkles className="w-4 h-4" />
            </span>
            <div>
              <div className="text-sm font-extrabold text-slate-900 dark:text-white">RAPTOR Copilot</div>
              <div className="text-[10px] text-slate-500 flex items-center gap-1">
                <ShieldCheck className="w-3 h-3 text-emerald-500" /> RBAC &amp; İzole İş Asistanı
              </div>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-[#1b2f1e]">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-3 pt-2 flex gap-1 border-b border-slate-100 dark:border-[#1c261e]">
          {[
            { k: 'chat', label: 'Asistan' },
            { k: 'providers', label: 'Sağlayıcılar' },
            { k: 'logs', label: 'AI Günlük' },
          ].map((t) => (
            <button
              key={t.k}
              onClick={() => setTab(t.k as any)}
              className={`px-3 py-2 text-xs font-bold border-b-2 transition ${
                tab === t.k
                  ? 'border-[#1b4327] dark:border-[#a3e635] text-slate-900 dark:text-white'
                  : 'border-transparent text-slate-500'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab === 'chat' && (
          <>
            <div className="flex-1 overflow-y-auto p-3 space-y-3">
              <div className="flex flex-wrap gap-1.5">
                {QUICK_PROMPTS.map((q) => (
                  <button
                    key={q}
                    onClick={() => submitPrompt(q)}
                    className="text-[11px] px-2.5 py-1 rounded-full border border-slate-200 dark:border-[#243227] hover:border-[#a3e635] bg-slate-50 dark:bg-[#162017] text-slate-700 dark:text-slate-200 transition"
                  >
                    {q}
                  </button>
                ))}
              </div>

              {messages.map((m, idx) => (
                <div key={idx} className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
                  <div
                    className={`max-w-[92%] rounded-2xl px-3.5 py-2.5 text-xs whitespace-pre-line ${
                      m.role === 'user'
                        ? 'bg-[#1b4327] text-white'
                        : 'bg-slate-100 dark:bg-[#162017] text-slate-800 dark:text-slate-100 border border-slate-200/70 dark:border-[#223325]'
                    }`}
                  >
                    {m.content}
                  </div>
                  {m.data_cards && m.data_cards.length > 0 && (
                    <div className="grid grid-cols-2 gap-1.5 mt-2 w-full">
                      {m.data_cards.map((c) => (
                        <div key={c.label} className="p-2 rounded-xl bg-white dark:bg-[#0e140f] border border-slate-200 dark:border-[#243227]">
                          <div className="text-[10px] text-slate-500">{c.label}</div>
                          <div className="text-sm font-extrabold font-mono text-slate-900 dark:text-white">{c.value}</div>
                        </div>
                      ))}
                    </div>
                  )}
                  {m.proposal && (
                    <div className="mt-2 w-full p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 space-y-2">
                      <div className="text-xs font-bold text-amber-900 dark:text-amber-300">{m.proposal.title}</div>
                      <div className="text-[11px] text-amber-800 dark:text-amber-200/80">{m.proposal.summary}</div>
                      {m.confirmed ? (
                        <Badge tone="green">Onaylandı &amp; Çalıştırıldı</Badge>
                      ) : (
                        <Button
                          size="sm"
                          onClick={() =>
                            confirmAction.mutate({
                              actionId: m.proposal!.action_id,
                              token: m.proposal!.confirmation_token,
                            })
                          }
                        >
                          Onayla ve Çalıştır
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
            <div className="p-3 border-t border-slate-100 dark:border-[#1c261e] flex gap-2">
              <Input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && submitPrompt(input)}
                placeholder="RAPTOR Copilot'a sorun..."
                className="flex-1"
              />
              <Button onClick={() => submitPrompt(input)} disabled={sendChat.isPending}>
                <Send className="w-3.5 h-3.5" />
              </Button>
            </div>
          </>
        )}

        {tab === 'providers' && (
          <div className="p-4 space-y-4 overflow-y-auto flex-1">
            <div className="space-y-2.5 p-3 rounded-2xl bg-slate-50 dark:bg-[#162017] border border-slate-200 dark:border-[#243227]">
              <div className="text-xs font-bold flex items-center gap-1.5"><KeyRound className="w-3.5 h-3.5 text-[#a3e635]" /> AI Sağlayıcı Ekle / Güncelle</div>
              <Select value={provForm.provider} onChange={(e) => setProvForm((f) => ({ ...f, provider: e.target.value }))}>
                <option value="GEMINI">Google Gemini</option>
                <option value="OPENAI">OpenAI</option>
                <option value="ANTHROPIC">Anthropic Claude</option>
                <option value="OLLAMA">Ollama (On-Premise)</option>
              </Select>
              <Input placeholder="Model adı" value={provForm.model_name} onChange={(e) => setProvForm((f) => ({ ...f, model_name: e.target.value }))} />
              <Input type="password" placeholder="API Anahtarı (şifreli saklanır)" value={provForm.api_key} onChange={(e) => setProvForm((f) => ({ ...f, api_key: e.target.value }))} />
              <Button size="sm" onClick={() => saveProv.mutate()} disabled={!provForm.api_key}>Kaydet</Button>
            </div>
            <div className="space-y-2">
              {providers.map((p) => (
                <div key={p.id} className="p-3 rounded-xl border border-slate-200 dark:border-[#243227] flex items-center justify-between text-xs">
                  <div>
                    <div className="font-bold">{p.provider} · {p.model_name}</div>
                    <div className="font-mono text-[10px] text-slate-500">Anahtar: ••••••••{p.key_last4}</div>
                  </div>
                  <Badge tone="green">AKTİF</Badge>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'logs' && (
          <div className="p-3 space-y-2 overflow-y-auto flex-1">
            <div className="text-xs font-bold flex items-center gap-1.5 px-1"><History className="w-3.5 h-3.5 text-[#a3e635]" /> AI Aksiyon Günlüğü</div>
            {logs.map((l) => (
              <div key={l.id} className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#162017] border border-slate-200 dark:border-[#243227] flex items-center justify-between text-xs">
                <div className="min-w-0">
                  <div className="font-mono font-bold text-[11px] truncate">{l.tool_name}</div>
                  <div className="text-[10px] text-slate-500">{l.action_type}</div>
                </div>
                <Badge tone={l.status === 'EXECUTED' ? 'green' : 'amber'}>{l.status}</Badge>
              </div>
            ))}
          </div>
        )}
      </aside>
    </div>
  );
}
