import React, { useState } from 'react';
import {
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { RAPTOR_TOKENS } from '@raptor/shared';
import { mobileFetch } from './src/api';

type TabKey = 'overview' | 'approvals' | 'barcode';

interface LoginResp {
  access_token: string;
  user: { full_name: string; tenant_name: string };
}

interface OverviewResp {
  revenue: string;
  expenses: string;
  net_profit: string;
  low_stock_count: number;
  pending_leaves: number;
}

interface LeaveItem {
  id: string;
  employee_name: string;
  leave_type: string;
  days: string;
  status: string;
}

interface ProductItem {
  sku: string;
  barcode: string | null;
  name: string;
  total_on_hand: string;
  unit: string;
}

export default function App() {
  const [token, setToken] = useState<string | null>(null);
  const [userName, setUserName] = useState('');
  const [tenantSlug, setTenantSlug] = useState('uludag-otomotiv');
  const [email, setEmail] = useState('admin@uludagoto.com.tr');
  const [password, setPassword] = useState(
    typeof __DEV__ !== 'undefined' && __DEV__ ? 'Raptor2026!' : ''
  );
  const [tab, setTab] = useState<TabKey>('overview');
  const [overview, setOverview] = useState<OverviewResp | null>(null);
  const [leaves, setLeaves] = useState<LeaveItem[]>([]);
  const [barcode, setBarcode] = useState('8690001004012');
  const [foundProduct, setFoundProduct] = useState<ProductItem | null>(null);
  const [statusMsg, setStatusMsg] = useState('');

  async function handleLogin() {
    try {
      setStatusMsg('Signing in...');
      const res = await mobileFetch<LoginResp>('/auth/login', null, {
        method: 'POST',
        body: JSON.stringify({ tenant_slug: tenantSlug, email, password }),
      });
      setToken(res.access_token);
      setUserName(res.user.full_name);
      const ov = await mobileFetch<OverviewResp>('/dashboard/overview', res.access_token);
      const lv = await mobileFetch<LeaveItem[]>('/hr/leaves', res.access_token);
      setOverview(ov);
      setLeaves(lv);
      setStatusMsg('');
    } catch (e) {
      setStatusMsg(e instanceof Error ? e.message : 'Login error');
    }
  }

  async function lookupBarcode() {
    if (!token) return;
    try {
      const p = await mobileFetch<ProductItem>(`/inventory/products/barcode/${encodeURIComponent(barcode)}`, token);
      setFoundProduct(p);
      setStatusMsg('');
    } catch {
      setFoundProduct(null);
      setStatusMsg('Product not found');
    }
  }

  async function decideLeave(id: string, status: 'APPROVED' | 'REJECTED') {
    if (!token) return;
    await mobileFetch(`/hr/leaves/${id}/decision`, token, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    const lv = await mobileFetch<LeaveItem[]>('/hr/leaves', token);
    setLeaves(lv);
  }

  if (!token) {
    return (
      <SafeAreaView style={styles.darkScreen}>
        <StatusBar style="light" />
        <View style={styles.loginBox}>
          <Text style={styles.brand}>RAPTOR <Text style={{ color: RAPTOR_TOKENS.colors.accentLime }}>ERP</Text></Text>
          <Text style={styles.tagline}>Engineered in Bursa. Mobile Companion.</Text>
          <TextInput style={styles.input} value={tenantSlug} onChangeText={setTenantSlug} placeholder="Tenant Slug" placeholderTextColor="#6b7280" />
          <TextInput style={styles.input} value={email} onChangeText={setEmail} placeholder="Email" placeholderTextColor="#6b7280" autoCapitalize="none" />
          <TextInput style={styles.input} value={password} onChangeText={setPassword} placeholder="Password" placeholderTextColor="#6b7280" secureTextEntry />
          <TouchableOpacity style={styles.primaryBtn} onPress={handleLogin}>
            <Text style={styles.primaryBtnText}>Sign In</Text>
          </TouchableOpacity>
          {!!statusMsg && <Text style={styles.msg}>{statusMsg}</Text>}
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.darkScreen}>
      <StatusBar style="light" />
      <View style={styles.header}>
        <View>
          <Text style={styles.headerBrand}>RAPTOR <Text style={{ color: RAPTOR_TOKENS.colors.accentLime }}>ERP</Text></Text>
          <Text style={styles.headerSub}>{userName}</Text>
        </View>
        <TouchableOpacity onPress={() => setToken(null)}>
          <Text style={{ color: '#94a3b8', fontSize: 12 }}>Logout</Text>
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {tab === 'overview' && overview && (
          <View style={{ gap: 12 }}>
            <View style={styles.card}><Text style={styles.cardLabel}>Revenue</Text><Text style={styles.kpi}>{overview.revenue} ₺</Text></View>
            <View style={styles.card}><Text style={styles.cardLabel}>Expenses</Text><Text style={styles.kpi}>{overview.expenses} ₺</Text></View>
            <View style={styles.card}><Text style={styles.cardLabel}>Net Profit</Text><Text style={[styles.kpi, { color: RAPTOR_TOKENS.colors.accentLime }]}>{overview.net_profit} ₺</Text></View>
            <View style={styles.card}><Text style={styles.cardLabel}>Low Stock Alerts / Pending Leaves</Text><Text style={styles.kpi}>{overview.low_stock_count} / {overview.pending_leaves}</Text></View>
          </View>
        )}

        {tab === 'approvals' && (
          <View style={{ gap: 10 }}>
            {leaves.map((lv) => (
              <View key={lv.id} style={styles.card}>
                <Text style={styles.itemTitle}>{lv.employee_name}</Text>
                <Text style={styles.cardLabel}>{lv.leave_type} · {lv.days} days · {lv.status}</Text>
                {lv.status === 'PENDING' && (
                  <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                    <TouchableOpacity style={[styles.smallBtn, { backgroundColor: RAPTOR_TOKENS.colors.primary }]} onPress={() => decideLeave(lv.id, 'APPROVED')}>
                      <Text style={styles.primaryBtnText}>Approve</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={[styles.smallBtn, { backgroundColor: '#7f1d1d' }]} onPress={() => decideLeave(lv.id, 'REJECTED')}>
                      <Text style={styles.primaryBtnText}>Reject</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            ))}
          </View>
        )}

        {tab === 'barcode' && (
          <View style={{ gap: 12 }}>
            <TextInput style={styles.input} value={barcode} onChangeText={setBarcode} placeholder="Scan or enter barcode/SKU" placeholderTextColor="#6b7280" />
            <TouchableOpacity style={styles.primaryBtn} onPress={lookupBarcode}>
              <Text style={styles.primaryBtnText}>Lookup Product</Text>
            </TouchableOpacity>
            {foundProduct && (
              <View style={styles.card}>
                <Text style={{ color: RAPTOR_TOKENS.colors.accentLime, fontWeight: '700' }}>{foundProduct.sku}</Text>
                <Text style={styles.itemTitle}>{foundProduct.name}</Text>
                <Text style={styles.cardLabel}>On Hand: {foundProduct.total_on_hand} {foundProduct.unit}</Text>
              </View>
            )}
            {!!statusMsg && <Text style={styles.msg}>{statusMsg}</Text>}
          </View>
        )}
      </ScrollView>

      <View style={styles.tabBar}>
        {(['overview', 'approvals', 'barcode'] as TabKey[]).map((k) => (
          <TouchableOpacity key={k} onPress={() => setTab(k)} style={styles.tabItem}>
            <Text style={{ color: tab === k ? RAPTOR_TOKENS.colors.accentLime : '#94a3b8', fontWeight: '700', fontSize: 12 }}>
              {k.toUpperCase()}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  darkScreen: { flex: 1, backgroundColor: RAPTOR_TOKENS.colors.darkBg },
  loginBox: { flex: 1, justifyContent: 'center', padding: 24, gap: 12 },
  brand: { fontSize: 30, fontWeight: '800', color: '#ffffff' },
  tagline: { fontSize: 13, color: '#94a3b8', marginBottom: 12 },
  input: { backgroundColor: '#131a15', borderColor: '#243227', borderWidth: 1, borderRadius: 12, padding: 12, color: '#ffffff', fontSize: 14 },
  primaryBtn: { backgroundColor: RAPTOR_TOKENS.colors.primary, borderRadius: 12, padding: 14, alignItems: 'center' },
  smallBtn: { borderRadius: 10, paddingVertical: 8, paddingHorizontal: 14 },
  primaryBtnText: { color: '#ffffff', fontWeight: '700', fontSize: 13 },
  msg: { color: '#facc15', fontSize: 12, marginTop: 4 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, backgroundColor: RAPTOR_TOKENS.colors.sidebarBg, borderBottomWidth: 1, borderBottomColor: '#1c261e' },
  headerBrand: { fontSize: 18, fontWeight: '800', color: '#fff' },
  headerSub: { fontSize: 11, color: '#94a3b8' },
  content: { padding: 16 },
  card: { backgroundColor: '#131a15', borderColor: '#1f2b22', borderWidth: 1, borderRadius: 16, padding: 16 },
  cardLabel: { color: '#94a3b8', fontSize: 12 },
  kpi: { color: '#ffffff', fontSize: 22, fontWeight: '800', marginTop: 4 },
  itemTitle: { color: '#ffffff', fontSize: 14, fontWeight: '700', marginTop: 4 },
  tabBar: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: '#1c261e', backgroundColor: RAPTOR_TOKENS.colors.sidebarBg },
  tabItem: { flex: 1, padding: 14, alignItems: 'center' },
});
