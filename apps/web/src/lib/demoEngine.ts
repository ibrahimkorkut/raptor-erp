/* eslint-disable @typescript-eslint/no-explicit-any */
import type { AuthUser } from '@raptor/shared';

const STORAGE_KEY = 'raptor_pages_demo_db_v8';

interface TenantBundle {
  user: AuthUser;
  companies: any[];
  branches: any[];
  warehouses: any[];
  modules: { module_key: string; enabled: boolean }[];
  users: any[];
  roles: any[];
  products: any[];
  stock: any[];
  movements: any[];
  customers: any[];
  salesOrders: any[];
  suppliers: any[];
  purchaseOrders: any[];
  accounts: any[];
  bankCash: any[];
  invoices: any[];
  journals: any[];
  leads: any[];
  opportunities: any[];
  activities: any[];
  departments: any[];
  employees: any[];
  leaves: any[];
  boms: any[];
  workOrders: any[];
  audits: any[];
  events: any[];
  apiKeys: any[];
  subscription: any;
  chatter: any[];
  posOrders: any[];
  projects: any[];
  projectTasks: any[];
  timesheets: any[];
  tickets: any[];
  equipment: any[];
  maintenanceReqs: any[];
  fleet: any[];
  qualityChecks: any[];
  qualityAlerts: any[];
  documents: any[];
  studioFields: any[];
  studioRules: any[];
  discussChannels: any[];
  discussMessages: any[];
  calendarEvents: any[];
  campaigns: any[];
  loyaltyPrograms: any[];
  surveys: any[];
  repairOrders: any[];
  subcontractOrders: any[];
  corpEvents: any[];
  courses: any[];
  hrExpenses: any[];
  hrAttendance: any[];
  hrApplicants: any[];
}

interface DemoDb {
  activeTenantSlug: string;
  fx: { base_currency: string; quote_currency: string; rate: string; source: string; effective_date: string }[];
  tenants: Record<string, TenantBundle>;
}

const uid = (p: string) => `${p}-${Math.random().toString(36).slice(2, 10)}`;
const today = () => new Date().toISOString().slice(0, 10);
const nowIso = () => new Date().toISOString();

function seedDb(): DemoDb {
  const uludag: TenantBundle = {
    user: {
      id: 'u-uld-1',
      tenant_id: 't-uld',
      tenant_slug: 'uludag-otomotiv',
      tenant_name: 'Uludağ Otomotiv Kalıp A.Ş.',
      industry_profile: 'AUTOMOTIVE_OSB',
      is_demo: true,
      email: 'admin@uludagoto.com.tr',
      full_name: 'Ahmet Yılmaz (Genel Müdür)',
      locale: 'tr-TR',
      is_super_admin: true,
      totp_enabled: false,
      roles: ['ADMIN'],
      permissions: ['dashboard.read', 'finance.read', 'finance.write', 'sales.read', 'sales.write', 'purchasing.read', 'purchasing.write', 'inventory.read', 'inventory.write', 'crm.read', 'crm.write', 'hr.read', 'hr.write', 'hr.approve', 'manufacturing.read', 'manufacturing.write', 'reports.read', 'integrations.read', 'integrations.write', 'audit.read', 'settings.read', 'settings.write', 'admin.tenants'],
    },
    companies: [
      { id: 'c-1', code: 'ULD-BOSB', legal_name: 'Uludağ Otomotiv Kalıp A.Ş.', tax_number: '8920145678', tax_office: 'Nilüfer VD', osb_zone: 'Bursa OSB (BOSB)', country_code: 'TR', currency: 'TRY', is_active: true },
      { id: 'c-2', code: 'ULD-MET', legal_name: 'Uludağ Metal Yan Sanayi Ltd.', tax_number: '8920145999', tax_office: 'Setbaşı VD', osb_zone: 'Hasanağa OSB (HOSAB)', country_code: 'TR', currency: 'EUR', is_active: true },
    ],
    branches: [
      { id: 'b-1', company_id: 'c-1', code: 'BOSB-01', name: 'BOSB Ana Fabrika', city: 'Bursa', district: 'Nilüfer', is_active: true },
      { id: 'b-2', company_id: 'c-2', code: 'HOSAB-01', name: 'Hasanağa Pres Tesisi', city: 'Bursa', district: 'Nilüfer', is_active: true },
    ],
    warehouses: [
      { id: 'w-1', company_id: 'c-1', branch_id: 'b-1', code: 'BOSB-ANA', name: 'BOSB Mamul Deposu', warehouse_type: 'MAIN', is_active: true },
      { id: 'w-2', company_id: 'c-1', branch_id: 'b-1', code: 'BOSB-HAM', name: 'Hammadde Sac & Rulo Deposu', warehouse_type: 'RAW_MATERIAL', is_active: true },
      { id: 'w-3', company_id: 'c-2', branch_id: 'b-2', code: 'HOSAB-SVK', name: 'Hasanağa Sevkiyat Deposu', warehouse_type: 'DISPATCH', is_active: true },
    ],
    modules: ['finance', 'sales', 'purchasing', 'inventory', 'manufacturing', 'pos', 'projects', 'helpdesk', 'maintenance', 'quality', 'documents', 'studio', 'discuss', 'calendar', 'marketing', 'repairs', 'events', 'ecommerce', 'crm', 'hr', 'reports', 'integrations'].map((module_key) => ({ module_key, enabled: true })),
    users: [
      { id: 'u-uld-1', email: 'admin@uludagoto.com.tr', full_name: 'Ahmet Yılmaz (Genel Müdür)', locale: 'tr-TR', is_active: true, totp_enabled: false },
      { id: 'u-uld-2', email: 'finans@uludagoto.com.tr', full_name: 'Zeynep Çelik (Finans Müdürü)', locale: 'tr-TR', is_active: true, totp_enabled: true },
    ],
    roles: [
      { id: 'r-1', code: 'ADMIN', name: 'Yönetici', description: 'Tam yetkili şirket yöneticisi', is_system: true },
      { id: 'r-2', code: 'OPERATOR', name: 'Üretim & Depo Operatörü', description: 'Stok ve iş emri yönetimi', is_system: false },
    ],
    products: [
      { id: 'p-1', sku: 'BRK-401', barcode: '8690001004012', name: 'Şasi Ön Bağlantı Braketi (Tier-1)', unit: 'PCS', cost_price: '185.00', sale_price: '310.00', currency: 'TRY', min_stock: '120', total_on_hand: '540', track_lot: true, is_active: true },
      { id: 'p-2', sku: 'GVN-210', barcode: '8690001002100', name: 'Alüminyum Döküm Motor Gövdesi', unit: 'PCS', cost_price: '840.00', sale_price: '1490.00', currency: 'TRY', min_stock: '40', total_on_hand: '165', track_lot: true, is_active: true },
      { id: 'p-3', sku: 'KLP-900', barcode: '8690001009001', name: 'Progresif Sac Kesme Kalıbı P-900', unit: 'SET', cost_price: '185000.00', sale_price: '295000.00', currency: 'TRY', min_stock: '2', total_on_hand: '4', track_lot: true, is_active: true },
      { id: 'p-4', sku: 'AKS-115', barcode: '8690001001158', name: 'Süspansiyon Salıncak Kolu Sol', unit: 'PCS', cost_price: '320.00', sale_price: '545.00', currency: 'TRY', min_stock: '80', total_on_hand: '28', track_lot: true, is_active: true },
      { id: 'p-5', sku: 'SAC-37', barcode: '8690001000373', name: 'ST37 Soğuk Haddelenmiş Sac Rulo', unit: 'KG', cost_price: '38.50', sale_price: '48.00', currency: 'TRY', min_stock: '2000', total_on_hand: '6450', track_lot: true, is_active: true },
      { id: 'p-6', sku: 'CNC-08', barcode: '8690001000083', name: 'Karbür CNC Kesici Uç (CNMG1204)', unit: 'PCS', cost_price: '215.00', sale_price: '290.00', currency: 'TRY', min_stock: '100', total_on_hand: '24', track_lot: true, is_active: true },
    ],
    stock: [
      { warehouse_id: 'w-1', warehouse_code: 'BOSB-ANA', warehouse_name: 'BOSB Mamul Deposu', product_id: 'p-1', sku: 'BRK-401', product_name: 'Şasi Ön Bağlantı Braketi (Tier-1)', qty_on_hand: '540', qty_reserved: '0', avg_cost: '185.00' },
      { warehouse_id: 'w-1', warehouse_code: 'BOSB-ANA', warehouse_name: 'BOSB Mamul Deposu', product_id: 'p-2', sku: 'GVN-210', product_name: 'Alüminyum Döküm Motor Gövdesi', qty_on_hand: '165', qty_reserved: '0', avg_cost: '840.00' },
      { warehouse_id: 'w-3', warehouse_code: 'HOSAB-SVK', warehouse_name: 'Hasanağa Sevkiyat Deposu', product_id: 'p-3', sku: 'KLP-900', product_name: 'Progresif Sac Kesme Kalıbı P-900', qty_on_hand: '4', qty_reserved: '0', avg_cost: '185000.00' },
      { warehouse_id: 'w-1', warehouse_code: 'BOSB-ANA', warehouse_name: 'BOSB Mamul Deposu', product_id: 'p-4', sku: 'AKS-115', product_name: 'Süspansiyon Salıncak Kolu Sol', qty_on_hand: '28', qty_reserved: '0', avg_cost: '320.00' },
      { warehouse_id: 'w-2', warehouse_code: 'BOSB-HAM', warehouse_name: 'Hammadde Sac & Rulo Deposu', product_id: 'p-5', sku: 'SAC-37', product_name: 'ST37 Soğuk Haddelenmiş Sac Rulo', qty_on_hand: '6450', qty_reserved: '0', avg_cost: '38.50' },
      { warehouse_id: 'w-2', warehouse_code: 'BOSB-HAM', warehouse_name: 'Hammadde Sac & Rulo Deposu', product_id: 'p-6', sku: 'CNC-08', product_name: 'Karbür CNC Kesici Uç (CNMG1204)', qty_on_hand: '24', qty_reserved: '0', avg_cost: '215.00' },
    ],
    movements: [
      { id: 'mv-1', product_sku: 'BRK-401', product_name: 'Şasi Ön Bağlantı Braketi (Tier-1)', from_warehouse: null, to_warehouse: 'BOSB-ANA', movement_type: 'IN', quantity: '540', lot_number: 'LOT-2026-A1', created_at: nowIso() },
      { id: 'mv-2', product_sku: 'SAC-37', product_name: 'ST37 Soğuk Haddelenmiş Sac Rulo', from_warehouse: null, to_warehouse: 'BOSB-HAM', movement_type: 'IN', quantity: '6450', lot_number: 'LOT-2026-S4', created_at: nowIso() },
    ],
    customers: [
      { id: 'cu-1', code: 'MUS-001', name: 'Marmara OEM Araç Montaj A.Ş.', tax_number: '4120056789', city: 'Bursa', segment: 'TIER1_OEM', currency: 'TRY', credit_limit: '2500000' },
      { id: 'cu-2', code: 'MUS-002', name: 'Nilüfer Otomotiv Sistemleri Ltd.', tax_number: '6230098765', city: 'Bursa', segment: 'TIER1_OEM', currency: 'TRY', credit_limit: '950000' },
      { id: 'cu-3', code: 'MUS-003', name: 'RheinAuto Zulieferer GmbH', tax_number: 'DE29874125', city: 'Stuttgart', segment: 'EXPORT', currency: 'EUR', credit_limit: '450000' },
    ],
    salesOrders: [
      { id: 'so-1', customer_id: 'cu-1', customer_name: 'Marmara OEM Araç Montaj A.Ş.', doc_type: 'ORDER', order_no: 'SO-BOSB-1041', order_date: '2026-12-20', status: 'CONFIRMED', delivery_status: 'PENDING', currency: 'TRY', subtotal: '485000', tax_total: '97000', grand_total: '582000', lines: [{ product_id: 'p-1', quantity: 1000 }] },
      { id: 'so-2', customer_id: 'cu-3', customer_name: 'RheinAuto Zulieferer GmbH', doc_type: 'QUOTATION', order_no: 'QT-BOSB-1042', order_date: '2026-12-24', status: 'DRAFT', delivery_status: 'PENDING', currency: 'EUR', subtotal: '120000', tax_total: '0', grand_total: '120000', lines: [{ product_id: 'p-2', quantity: 80 }] },
    ],
    suppliers: [
      { id: 'su-1', code: 'TED-001', name: 'Karabük Yassı Çelik San. A.Ş.', city: 'Karabük', currency: 'TRY', payment_terms_days: 45 },
      { id: 'su-2', code: 'TED-002', name: 'Bursa CNC Takım & Kalıp Ltd.', city: 'Bursa', currency: 'TRY', payment_terms_days: 30 },
    ],
    purchaseOrders: [
      { id: 'po-1', supplier_id: 'su-1', supplier_name: 'Karabük Yassı Çelik San. A.Ş.', doc_type: 'ORDER', order_no: 'PO-HAM-2088', order_date: '2026-12-18', status: 'APPROVED', receipt_status: 'PENDING', currency: 'TRY', subtotal: '192500', tax_total: '38500', grand_total: '231000', lines: [{ product_id: 'p-5', quantity: 5000, unit_cost: 38.5 }] },
    ],
    accounts: [
      { id: 'ac-100', code: '100', name: 'Kasa', account_type: 'ASSET', currency: 'TRY', is_system: true },
      { id: 'ac-102', code: '102', name: 'Bankalar', account_type: 'ASSET', currency: 'TRY', is_system: true },
      { id: 'ac-120', code: '120', name: 'Alıcılar', account_type: 'ASSET', currency: 'TRY', is_system: true },
      { id: 'ac-150', code: '150', name: 'İlk Madde ve Malzeme', account_type: 'ASSET', currency: 'TRY', is_system: true },
      { id: 'ac-152', code: '152', name: 'Mamuller', account_type: 'ASSET', currency: 'TRY', is_system: true },
      { id: 'ac-191', code: '191', name: 'İndirilecek KDV', account_type: 'ASSET', currency: 'TRY', is_system: true },
      { id: 'ac-320', code: '320', name: 'Satıcılar', account_type: 'LIABILITY', currency: 'TRY', is_system: true },
      { id: 'ac-391', code: '391', name: 'Hesaplanan KDV', account_type: 'LIABILITY', currency: 'TRY', is_system: true },
      { id: 'ac-500', code: '500', name: 'Sermaye', account_type: 'EQUITY', currency: 'TRY', is_system: true },
      { id: 'ac-600', code: '600', name: 'Yurtiçi Satışlar', account_type: 'REVENUE', currency: 'TRY', is_system: true },
      { id: 'ac-601', code: '601', name: 'Yurtdışı Satışlar (Gemlik İhracat)', account_type: 'REVENUE', currency: 'TRY', is_system: true },
      { id: 'ac-770', code: '770', name: 'Genel Yönetim Giderleri', account_type: 'EXPENSE', currency: 'TRY', is_system: true },
    ],
    bankCash: [
      { id: 'bk-1', account_kind: 'BANK', name: 'BOSB Ticari TL Hesabı', bank_name: 'Garanti BBVA', iban: 'TR420006200044100006298741', currency: 'TRY', balance: '2485000.00' },
      { id: 'bk-2', account_kind: 'BANK', name: 'Gemlik İhracat EUR Hesabı', bank_name: 'İş Bankası', iban: 'TR180006400000222115544332', currency: 'EUR', balance: '142500.00' },
      { id: 'bk-3', account_kind: 'CASH', name: 'Merkez Fabrika TL Kasası', bank_name: null, iban: null, currency: 'TRY', balance: '68400.00' },
    ],
    invoices: [
      { id: 'inv-1', invoice_type: 'SALES', invoice_no: 'ULD2026000101', party_name: 'Marmara OEM Araç Montaj A.Ş.', issue_date: '2026-12-05', due_date: '2027-01-04', currency: 'TRY', subtotal: '1450000', tax_total: '290000', grand_total: '1740000', paid_amount: '1740000', status: 'PAID', is_demo: true },
      { id: 'inv-2', invoice_type: 'SALES', invoice_no: 'ULD2026000102', party_name: 'Nilüfer Otomotiv Sistemleri Ltd.', issue_date: '2026-12-14', due_date: '2027-01-13', currency: 'TRY', subtotal: '680000', tax_total: '136000', grand_total: '816000', paid_amount: '400000', status: 'PARTIAL', is_demo: true },
      { id: 'inv-3', invoice_type: 'SALES', invoice_no: 'ULD2026000103', party_name: 'RheinAuto Zulieferer GmbH', issue_date: '2026-12-20', due_date: '2027-01-19', currency: 'TRY', subtotal: '920000', tax_total: '0', grand_total: '920000', paid_amount: '0', status: 'ISSUED', is_demo: true },
      { id: 'inv-4', invoice_type: 'PURCHASE', invoice_no: 'KRB2026000845', party_name: 'Karabük Yassı Çelik San. A.Ş.', issue_date: '2026-12-08', due_date: '2027-01-22', currency: 'TRY', subtotal: '940000', tax_total: '188000', grand_total: '1128000', paid_amount: '1128000', status: 'PAID', is_demo: true },
      { id: 'inv-5', invoice_type: 'PURCHASE', invoice_no: 'BCN2026000312', party_name: 'Bursa CNC Takım & Kalıp Ltd.', issue_date: '2026-12-18', due_date: '2027-01-17', currency: 'TRY', subtotal: '295000', tax_total: '59000', grand_total: '354000', paid_amount: '0', status: 'ISSUED', is_demo: true },
    ],
    journals: [
      { id: 'je-1', entry_no: 'YEV-2026-0001', entry_date: '2026-12-05', description: 'Aralık OEM Satış Faturası Tahakkuku (DEMO)', status: 'POSTED', total_debit: '1740000', total_credit: '1740000', lines: [{ account_id: 'ac-120', debit: 1740000, credit: 0 }, { account_id: 'ac-600', debit: 0, credit: 1450000 }, { account_id: 'ac-391', debit: 0, credit: 290000 }] },
      { id: 'je-2', entry_no: 'YEV-2026-0002', entry_date: '2026-12-08', description: 'ST37 Sac Rulo Hammadde Alımı (DEMO)', status: 'POSTED', total_debit: '1128000', total_credit: '1128000', lines: [{ account_id: 'ac-150', debit: 940000, credit: 0 }, { account_id: 'ac-191', debit: 188000, credit: 0 }, { account_id: 'ac-320', debit: 0, credit: 1128000 }] },
    ],
    leads: [
      { id: 'ld-1', name: 'Selim Kaya', company_name: 'NOSAB Döküm San. A.Ş.', email: 'selim@nosabdokum.com.tr', source: 'FAIR_WIN', segment: 'OSB_INDUSTRIAL', status: 'QUALIFIED' },
      { id: 'ld-2', name: 'Elena Schmidt', company_name: 'Bavaria E-Drive AG', email: 'e.schmidt@bavaria-edrive.de', source: 'LINKEDIN', segment: 'EXPORT', status: 'CONTACTED' },
      { id: 'ld-3', name: 'Hakan Demir', company_name: 'Kayapa Makine Ltd.', email: 'hakan@kayapamakine.com', source: 'REFERRAL', segment: 'OSB_INDUSTRIAL', status: 'NEW' },
    ],
    opportunities: [
      { id: 'op-1', title: 'EV Batarya Muhafaza Kalıbı (P-2027)', party_name: 'Marmara OEM Araç Montaj A.Ş.', stage: 'NEGOTIATION', expected_value: '1850000', currency: 'TRY', probability: 80 },
      { id: 'op-2', title: 'Alüminyum Braket Yıllık Tedarik', party_name: 'RheinAuto Zulieferer GmbH', stage: 'PROPOSAL', expected_value: '320000', currency: 'EUR', probability: 60 },
      { id: 'op-3', title: 'Süspansiyon Kolu Faz-2 Hattı', party_name: 'Nilüfer Otomotiv Sistemleri Ltd.', stage: 'QUALIFIED', expected_value: '740000', currency: 'TRY', probability: 35 },
      { id: 'op-4', title: 'Pres Kalıp Revizyon Sözleşmesi', party_name: 'NOSAB Döküm San. A.Ş.', stage: 'NEW', expected_value: '260000', currency: 'TRY', probability: 15 },
      { id: 'op-5', title: 'Q4 Yedek Parça İhracat Anlaşması', party_name: 'Bavaria E-Drive AG', stage: 'WON', expected_value: '195000', currency: 'EUR', probability: 100 },
    ],
    activities: [
      { id: 'act-1', activity_type: 'MEETING', subject: 'Marmara OEM teknik çizim revizyon toplantısı' },
      { id: 'act-2', activity_type: 'CALL', subject: 'Gemlik gümrük müşaviri navlun teyidi' },
      { id: 'act-3', activity_type: 'TASK', subject: 'IATF 16949 kalite dosya güncellemesi' },
    ],
    departments: [
      { id: 'd-1', code: 'URT', name: 'Üretim & Kalıphane' },
      { id: 'd-2', code: 'KLT', name: 'Kalite Güvence (IATF)' },
      { id: 'd-3', code: 'FIN', name: 'Finans & Muhasebe' },
    ],
    employees: [
      { id: 'e-1', employee_no: 'EMP-101', full_name: 'Mehmet Aydın', email: 'm.aydin@uludagoto.com.tr', department_name: 'Üretim & Kalıphane', hire_date: '2022-03-14', base_salary: '62000', currency: 'TRY', shift_code: 'DAY_08_17', status: 'ACTIVE' },
      { id: 'e-2', employee_no: 'EMP-102', full_name: 'Zeynep Çelik', email: 'z.celik@uludagoto.com.tr', department_name: 'Kalite Güvence (IATF)', hire_date: '2023-01-10', base_salary: '58000', currency: 'TRY', shift_code: 'SHIFT_A_07_15', status: 'ACTIVE' },
      { id: 'e-3', employee_no: 'EMP-103', full_name: 'Emre Koç', email: 'e.koc@uludagoto.com.tr', department_name: 'Finans & Muhasebe', hire_date: '2021-09-01', base_salary: '67000', currency: 'TRY', shift_code: 'DAY_08_17', status: 'ACTIVE' },
      { id: 'e-4', employee_no: 'EMP-104', full_name: 'Ayşe Şahin', email: 'a.sahin@uludagoto.com.tr', department_name: 'Üretim & Kalıphane', hire_date: '2024-02-20', base_salary: '49000', currency: 'TRY', shift_code: 'SHIFT_B_15_23', status: 'ON_LEAVE' },
    ],
    leaves: [
      { id: 'lv-1', employee_id: 'e-1', employee_name: 'Mehmet Aydın', leave_type: 'ANNUAL', start_date: '2026-12-28', end_date: '2027-01-02', days: '4.0', status: 'PENDING', reason: 'Yıl sonu yıllık izin talebi' },
      { id: 'lv-2', employee_id: 'e-4', employee_name: 'Ayşe Şahin', leave_type: 'SICK', start_date: '2026-12-22', end_date: '2026-12-24', days: '2.0', status: 'APPROVED', reason: 'Sağlık raporu' },
    ],
    boms: [
      { id: 'bom-1', code: 'BOM-BRK-401', product_id: 'p-1', product_name: 'Şasi Ön Bağlantı Braketi (Tier-1)', version: 'v2.1', industry_profile: 'AUTOMOTIVE_OSB', is_active: true, component_count: 2 },
    ],
    workOrders: [
      { id: 'wo-1', wo_no: 'WO-BOSB-401', product_id: 'p-1', product_name: 'Şasi Ön Bağlantı Braketi (Tier-1)', planned_qty: '1000', completed_qty: '640', scrap_qty: '8', lot_number: 'LOT-26-BRK41', work_center: 'BOSB-PRES-02', status: 'IN_PROGRESS', due_date: '2026-12-30' },
      { id: 'wo-2', wo_no: 'WO-BOSB-402', product_id: 'p-1', product_name: 'Şasi Ön Bağlantı Braketi (Tier-1)', planned_qty: '450', completed_qty: '0', scrap_qty: '0', lot_number: 'LOT-26-BRK42', work_center: 'BOSB-CNC-01', status: 'PLANNED', due_date: '2027-01-06' },
      { id: 'wo-3', wo_no: 'WO-HOSAB-403', product_id: 'p-3', product_name: 'Progresif Sac Kesme Kalıbı P-900', planned_qty: '2', completed_qty: '2', scrap_qty: '0', lot_number: 'LOT-26-KLP09', work_center: 'HOSAB-KALIP-01', status: 'QC', due_date: '2026-12-29' },
    ],
    audits: [
      { id: 'au-1', actor_email: 'admin@uludagoto.com.tr', action: 'tenant.seeded', entity_type: 'tenant', created_at: nowIso() },
      { id: 'au-2', actor_email: 'admin@uludagoto.com.tr', action: 'finance.invoice_issued', entity_type: 'invoice', created_at: nowIso() },
    ],
    events: [
      { id: 'ev-1', routing_key: 'tenant.company.created', transport: 'pages-demo-bus', published_at: nowIso(), payload: { zone: 'BOSB' } },
      { id: 'ev-2', routing_key: 'finance.invoice.issued', transport: 'pages-demo-bus', published_at: nowIso(), payload: { invoice_no: 'ULD2026000103' } },
    ],
    apiKeys: [],
    subscription: { plan_code: 'ENTERPRISE_OSB', status: 'ACTIVE', max_users: 250, max_companies: 20, max_warehouses: 50, used_users: 2, used_companies: 2, used_warehouses: 3 },
    chatter: [
      { id: 'ch-1', entity_type: 'sales_order', entity_id: 'global', author_name: 'Ahmet Yılmaz (Genel Müdür)', message_type: 'COMMENT', body: 'Q4 OEM sevkiyat takvimi Gemlik liman planıyla senkronize edildi.', created_at: nowIso() },
      { id: 'ch-2', entity_type: 'sales_order', entity_id: 'global', author_name: 'Zeynep Çelik', message_type: 'INTERNAL_NOTE', body: 'IATF 16949 lot etiketleri BOSB-ANA depoda hazır.', created_at: nowIso() },
    ],
    posOrders: [
      { id: 'pos-1', order_no: 'POS-BOSB01', customer_name: 'Perakende Müşteri', payment_method: 'CARD', subtotal: '620', tax_total: '124', grand_total: '744', cash_received: '744', change_due: '0', items: [], created_at: nowIso() },
    ],
    projects: [
      { id: 'prj-1', code: 'PRJ-EV27', name: 'EV Batarya Muhafaza Kalıp Projesi', customer_name: 'Marmara OEM Araç Montaj A.Ş.', manager_name: 'Ahmet Yılmaz', status: 'ACTIVE', budget: '1850000', currency: 'TRY', deadline: '2027-03-15' },
    ],
    projectTasks: [
      { id: 'tsk-1', project_id: 'prj-1', project_name: 'EV Batarya Muhafaza Kalıp Projesi', title: '3D CAD Kalıp Akış Simülasyonu', assignee_name: 'Mehmet Aydın', stage: 'IN_PROGRESS', priority: 'HIGH', planned_hours: '24', logged_hours: '14' },
      { id: 'tsk-2', project_id: 'prj-1', project_name: 'EV Batarya Muhafaza Kalıp Projesi', title: 'IATF 16949 PPAP Dokümantasyonu', assignee_name: 'Zeynep Çelik', stage: 'REVIEW', priority: 'URGENT', planned_hours: '16', logged_hours: '12' },
      { id: 'tsk-3', project_id: 'prj-1', project_name: 'EV Batarya Muhafaza Kalıp Projesi', title: 'T1 İlk Deneme Baskısı (BOSB-PRES-02)', assignee_name: 'Emre Koç', stage: 'BACKLOG', priority: 'MEDIUM', planned_hours: '12', logged_hours: '0' },
      { id: 'tsk-4', project_id: 'prj-1', project_name: 'EV Batarya Muhafaza Kalıp Projesi', title: 'Hammadde ST37 Sac Tedarik Onayı', assignee_name: 'Ahmet Yılmaz', stage: 'DONE', priority: 'LOW', planned_hours: '6', logged_hours: '6' },
    ],
    timesheets: [
      { id: 'ts-1', project_name: 'EV Batarya Muhafaza Kalıp Projesi', task_title: '3D CAD Kalıp Akış Simülasyonu', employee_name: 'Mehmet Aydın', work_date: today(), hours: '6.5', description: 'Sonlu elemanlar akış ve gerilme analizi', billable: true },
    ],
    tickets: [
      { id: 'tk-1', ticket_no: 'HD-BOSB01', subject: 'Şasi Braketi yüzey pürüzlülük raporu talebi', customer_name: 'Marmara OEM Araç Montaj A.Ş.', category: 'QUALITY', priority: 'HIGH', stage: 'IN_PROGRESS', sla_deadline: nowIso(), assignee_name: 'Zeynep Çelik' },
      { id: 'tk-2', ticket_no: 'HD-BOSB02', subject: 'Gemlik e-İrsaliye barkod okuma senkronu', customer_name: 'RheinAuto Zulieferer GmbH', category: 'TECHNICAL', priority: 'URGENT', stage: 'NEW', sla_deadline: nowIso(), assignee_name: 'Ahmet Yılmaz' },
      { id: 'tk-3', ticket_no: 'HD-BOSB03', subject: 'Yıllık çerçeve sözleşme revizyonu', customer_name: 'Nilüfer Otomotiv Sistemleri Ltd.', category: 'BILLING', priority: 'MEDIUM', stage: 'WAITING_CUSTOMER', sla_deadline: nowIso(), assignee_name: 'Emre Koç' },
    ],
    equipment: [
      { id: 'eq-1', code: 'EQ-PRS02', name: '800 Ton Hidrolik Eksantrik Pres', category: 'PRESS', work_center: 'BOSB-PRES-02', health_score: 92, next_service_date: '2027-01-20', status: 'OPERATIONAL' },
      { id: 'eq-2', code: 'EQ-CNC01', name: '5 Eksen CNC Dik İşleme Merkezi', category: 'CNC', work_center: 'BOSB-CNC-01', health_score: 68, next_service_date: '2026-12-30', status: 'MAINTENANCE' },
    ],
    maintenanceReqs: [
      { id: 'mr-1', req_no: 'MNT-101', equipment_name: '800 Ton Hidrolik Eksantrik Pres', title: 'Hidrolik yağ basıncı periyodik kontrolü', maintenance_type: 'PREVENTIVE', priority: 'MEDIUM', stage: 'NEW', technician_name: 'Mehmet Aydın' },
      { id: 'mr-2', req_no: 'MNT-102', equipment_name: '5 Eksen CNC Dik İşleme Merkezi', title: 'Spindle rulman titreşim kalibrasyonu', maintenance_type: 'CORRECTIVE', priority: 'HIGH', stage: 'IN_PROGRESS', technician_name: 'Emre Koç' },
    ],
    fleet: [
      { id: 'fl-1', plate_no: '16 BOS 401', model: 'Mercedes Actros 1848 (Gemlik Liman Hattı)', driver_name: 'Kemal Kaya', odometer_km: 184200, status: 'ACTIVE', next_inspection_date: '2027-06-15' },
      { id: 'fl-2', plate_no: '16 ULD 208', model: 'Ford Transit Cargo (OSB Dağıtım)', driver_name: 'Hasan Öztürk', odometer_km: 76500, status: 'ACTIVE', next_inspection_date: '2027-03-22' },
    ],
    qualityChecks: [
      { id: 'qc-1', check_no: 'QC-2601', product_name: 'Şasi Ön Bağlantı Braketi (Tier-1)', lot_number: 'LOT-26-BRK41', control_point: 'Delik Ekseni CMM Ölçümü', measured_value: '12.02 mm', tolerance: '12.00 ± 0.05 mm', result: 'PASS', inspector_name: 'Zeynep Çelik' },
      { id: 'qc-2', check_no: 'QC-2602', product_name: 'Süspansiyon Salıncak Kolu Sol', lot_number: 'LOT-26-AKS11', control_point: 'Kaynak Nüfuziyet Testi', measured_value: '2.8 mm', tolerance: '>= 3.0 mm', result: 'FAIL', inspector_name: 'Zeynep Çelik' },
      { id: 'qc-3', check_no: 'QC-2603', product_name: 'Alüminyum Döküm Motor Gövdesi', lot_number: 'LOT-26-GVN09', control_point: 'Sızdırmazlık Basınç Testi', measured_value: '6.0 bar', tolerance: '6.0 bar / 60s', result: 'PENDING', inspector_name: 'Zeynep Çelik' },
    ],
    qualityAlerts: [
      { id: 'qa-1', alert_no: 'NCR-2601', title: 'Kaynak robotu tel besleme sapması', product_name: 'Süspansiyon Salıncak Kolu Sol', severity: 'CRITICAL', stage: 'INVESTIGATION', root_cause: 'Gaz nozulu aşınması' },
    ],
    documents: [
      { id: 'doc-1', folder: 'Sözleşmeler', title: '2027 Marmara OEM Çerçeve Tedarik Sözleşmesi', doc_type: 'PDF', owner_name: 'admin@uludagoto.com.tr', tags: ['OEM', 'Hukuk'], sign_status: 'SENT', signed_by: null, signed_at: null, file_size_kb: 1420 },
      { id: 'doc-2', folder: 'IATF Kalite', title: 'IATF 16949 İç Tetkik Raporu Q4-2026', doc_type: 'PDF', owner_name: 'z.celik@uludagoto.com.tr', tags: ['IATF', 'Denetim'], sign_status: 'SIGNED', signed_by: 'z.celik@uludagoto.com.tr', signed_at: nowIso(), file_size_kb: 890 },
      { id: 'doc-3', folder: 'Gümrük / ATR', title: 'RheinAuto Stuttgart ATR.1 İhracat Belgesi', doc_type: 'PDF', owner_name: 'e.koc@uludagoto.com.tr', tags: ['Gemlik', 'İhracat'], sign_status: 'DRAFT', signed_by: null, signed_at: null, file_size_kb: 310 },
    ],
    studioFields: [
      { id: 'sf-1', model_name: 'product', field_key: 'x_oem_part_no', label: 'OEM Parça Kodu', field_type: 'TEXT', required: false },
      { id: 'sf-2', model_name: 'sales_order', field_key: 'x_edi_ref', label: 'EDI Referans No', field_type: 'TEXT', required: false },
      { id: 'sf-3', model_name: 'work_order', field_key: 'x_mold_cavity', label: 'Kalıp Göz Sayısı', field_type: 'NUMBER', required: false },
    ],
    studioRules: [
      { id: 'sr-1', name: 'Kritik Stok → Satınalma Taslağı', trigger_event: 'inventory.low_stock', action_type: 'CREATE_PURCHASE_REQUEST', enabled: true, run_count: 14 },
      { id: 'sr-2', name: 'Fatura Kesilince → Webhook & Ekip Bildirimi', trigger_event: 'finance.invoice.issued', action_type: 'PUBLISH_WEBHOOK', enabled: true, run_count: 38 },
      { id: 'sr-3', name: 'QC Fail → Otomatik NCR Uyarısı', trigger_event: 'quality.check.failed', action_type: 'CREATE_QUALITY_ALERT', enabled: true, run_count: 5 },
    ],
    discussChannels: [
      { id: 'dc-1', name: 'genel', channel_type: 'CHANNEL', description: 'Tüm şirket duyuruları ve Bursa OSB gündemi', created_at: nowIso() },
      { id: 'dc-2', name: 'bosb-uretim', channel_type: 'CHANNEL', description: 'Pres hattı, CNC ve vardiya koordinasyonu', created_at: nowIso() },
      { id: 'dc-3', name: 'satis-ihracat', channel_type: 'CHANNEL', description: 'OEM teklifleri ve Gemlik liman planlaması', created_at: nowIso() },
      { id: 'dc-4', name: 'canli-destek', channel_type: 'LIVECHAT', description: 'Müşteri portalı canlı sohbet kanalı', created_at: nowIso() },
    ],
    discussMessages: [
      { id: 'dm-1', channel_id: 'dc-1', author_name: 'Ahmet Yılmaz (Genel Müdür)', body: 'Arkadaşlar 2027 Q1 BOSB üretim hedefimiz %18 arttı, tüm ekiplere teşekkürler.', created_at: nowIso() },
      { id: 'dm-2', channel_id: 'dc-1', author_name: 'Zeynep Çelik (Finans Müdürü)', body: 'Aralık ayı GİB e-Fatura mutabakatı tamamlandı.', created_at: nowIso() },
      { id: 'dm-3', channel_id: 'dc-2', author_name: 'Mehmet Aydın', body: 'BOSB-PRES-02 hattında kalıp değişimi 14:30’da tamamlanacak.', created_at: nowIso() },
      { id: 'dm-4', channel_id: 'dc-3', author_name: 'Emre Koç', body: 'RheinAuto Stuttgart ATR.1 ihracat dosyası Gemlik gümrüğüne iletildi.', created_at: nowIso() },
      { id: 'dm-5', channel_id: 'dc-4', author_name: 'Marmara OEM Temsilcisi', body: 'Merhaba, SO-BOSB-1041 sevkiyat saati hakkında bilgi alabilir miyiz?', created_at: nowIso() },
    ],
    calendarEvents: [
      { id: 'cal-1', title: 'Marmara OEM Kalıp Revizyon Toplantısı', event_type: 'MEETING', event_date: today(), start_time: '10:00', end_time: '11:30', location: 'BOSB Yönetim Binası Oda B', attendees: 'Ahmet Y., Mehmet A.', notes: 'EV batarya muhafazası T1 deneme sonuçları', status: 'SCHEDULED', created_at: nowIso() },
      { id: 'cal-2', title: 'IATF 16949 İç Tetkik Sahası', event_type: 'AUDIT', event_date: '2026-12-29', start_time: '09:00', end_time: '16:00', location: 'BOSB Ana Fabrika', attendees: 'Zeynep Ç., Kalite Ekibi', notes: 'Lot izlenebilirliği ve CMM kayıt kontrolü', status: 'SCHEDULED', created_at: nowIso() },
      { id: 'cal-3', title: 'RheinAuto Heyeti Fabrika Ziyareti', event_type: 'FACTORY_VISIT', event_date: '2027-01-05', start_time: '13:30', end_time: '15:30', location: 'Hasanağa Pres Tesisi', attendees: 'Ahmet Y., Emre K.', notes: 'Stuttgart yıllık tedarik sözleşmesi öncesi tur', status: 'SCHEDULED', created_at: nowIso() },
      { id: 'cal-4', title: 'KDV Beyanname Son Günü', event_type: 'DEADLINE', event_date: '2026-12-28', start_time: '17:00', end_time: '17:30', location: 'Finans Departmanı', attendees: 'Zeynep Ç.', notes: 'Nilüfer VD beyanı', status: 'SCHEDULED', created_at: nowIso() },
    ],
    campaigns: [
      { id: 'cmp-1', name: '2027 OEM Yedek Parça Kataloğu', subject: 'Yeni Alüminyum Braket & Kalıp Serimiz Yayında', segment: 'TIER1_OEM', status: 'SENT', recipients_count: 185, open_rate: '46.2', click_rate: '14.5', sent_at: nowIso(), created_at: nowIso() },
      { id: 'cmp-2', name: 'BOSB Bahar Kampanyası', subject: 'Toplu ST37 Sac Siparişlerinde %8 Avantaj', segment: 'ALL_CUSTOMERS', status: 'DRAFT', recipients_count: 320, open_rate: '0', click_rate: '0', sent_at: null, created_at: nowIso() },
    ],
    loyaltyPrograms: [
      { id: 'lp-1', code: 'BOSB10', name: 'Bursa OSB Bayi %10 İndirimi', discount_pct: '10', min_order_amount: '5000', usage_count: 19, active: true },
      { id: 'lp-2', code: 'RAPTOR15', name: 'Yıl Sonu Stratejik Ortak %15', discount_pct: '15', min_order_amount: '25000', usage_count: 7, active: true },
    ],
    surveys: [
      { id: 'sv-1', title: '2026 OEM Teslimat & Kalite Memnuniyeti', target_group: 'TIER1_OEM', status: 'ACTIVE', responses_count: 42, nps_score: 74 },
      { id: 'sv-2', title: 'Vardiya & İSG Çalışan Geri Bildirimi', target_group: 'EMPLOYEES', status: 'ACTIVE', responses_count: 68, nps_score: 61 },
    ],
    repairOrders: [
      { id: 'rp-1', rma_no: 'RMA-BOSB01', customer_name: 'Nilüfer Otomotiv Sistemleri Ltd.', product_name: 'Progresif Sac Kesme Kalıbı P-900', issue_desc: 'Zımba ucu aşınması ve çapak problemi', warranty: true, parts_cost: '4200', labor_cost: '2800', status: 'UNDER_REPAIR' },
      { id: 'rp-2', rma_no: 'RMA-BOSB02', customer_name: 'Marmara OEM Araç Montaj A.Ş.', product_name: 'Şasi Ön Bağlantı Braketi (Tier-1)', issue_desc: 'Nakliye kaynaklı yüzey çizik kontrolü', warranty: false, parts_cost: '650', labor_cost: '900', status: 'CONFIRMED' },
    ],
    subcontractOrders: [
      { id: 'sc-1', order_no: 'FSN-4012', subcontractor_name: 'NOSAB Kataforez & Boya A.Ş.', product_name: 'Şasi Ön Bağlantı Braketi (Tier-1)', process_type: 'Kataforez Kaplama', qty_sent: '800', qty_received: '0', unit_fee: '18.50', status: 'SENT', due_date: '2027-01-04' },
      { id: 'sc-2', order_no: 'FSN-4013', subcontractor_name: 'Kayapa Isıl İşlem Ltd.', product_name: 'Süspansiyon Salıncak Kolu Sol', process_type: 'Sertleştirme & Temperleme', qty_sent: '300', qty_received: '300', unit_fee: '24.00', status: 'RECEIVED', due_date: '2026-12-24' },
    ],
    corpEvents: [
      { id: 'evt-1', title: 'Bursa Otomotiv & Kalıp Fuarı 2027', location: 'TÜYAP Bursa Fuar Merkezi', event_date: '2027-02-18', capacity: 250, registered_count: 142, category: 'TRADE_FAIR', status: 'UPCOMING' },
      { id: 'evt-2', title: 'BOSB Yıl Sonu İnovasyon & IATF Zirvesi', location: 'BTSO Konferans Salonu', event_date: '2027-01-12', capacity: 120, registered_count: 89, category: 'SUMMIT', status: 'UPCOMING' },
    ],
    courses: [
      { id: 'crs-1', title: 'IATF 16949 & PPAP Uygulamalı Eğitim', category: 'QUALITY', instructor: 'Zeynep Çelik', duration_min: 180, enrolled_count: 34, completion_pct: 75, certified_count: 21 },
      { id: 'crs-2', title: 'RAPTOR ERP Pres Hattı & Barkod Kullanımı', category: 'OPERATIONS', instructor: 'Mehmet Aydın', duration_min: 90, enrolled_count: 48, completion_pct: 100, certified_count: 46 },
    ],
    hrExpenses: [
      { id: 'exp-1', employee_name: 'Emre Koç', category: 'TRAVEL', description: 'Stuttgart müşteri ziyareti ulaşım & otel', amount: '18450', currency: 'TRY', expense_date: '2026-12-19', status: 'SUBMITTED' },
      { id: 'exp-2', employee_name: 'Mehmet Aydın', category: 'EQUIPMENT', description: 'Dijital kumpas kalibrasyon ücreti', amount: '3200', currency: 'TRY', expense_date: '2026-12-21', status: 'APPROVED' },
    ],
    hrAttendance: [
      { id: 'att-1', employee_name: 'Ahmet Yılmaz (Genel Müdür)', check_in: nowIso(), check_out: null, worked_hours: null, location: 'BOSB Ana Fabrika' },
      { id: 'att-2', employee_name: 'Zeynep Çelik', check_in: new Date(Date.now() - 6.5 * 3600000).toISOString(), check_out: nowIso(), worked_hours: '6.50', location: 'BOSB Ana Fabrika' },
    ],
    hrApplicants: [
      { id: 'app-1', full_name: 'Burak Özdemir', job_title: 'Kıdemli CNC Programcısı', email: 'burak.ozdemir@mail.com', source: 'LINKEDIN', expected_salary: '72000', stage: 'INTERVIEW' },
      { id: 'app-2', full_name: 'Selin Aktaş', job_title: 'Kalite Mühendisi (IATF)', email: 'selin.aktas@mail.com', source: 'REFERRAL', expected_salary: '64000', stage: 'OFFER' },
      { id: 'app-3', full_name: 'Caner Yıldız', job_title: 'Üretim Planlama Uzmanı', email: 'caner.y@mail.com', source: 'CAREER_PAGE', expected_salary: '55000', stage: 'NEW' },
    ],
  };

  const ipekyolu: TenantBundle = {
    ...JSON.parse(JSON.stringify(uludag)),
    user: {
      ...uludag.user,
      id: 'u-ipk-1',
      tenant_id: 't-ipk',
      tenant_slug: 'ipekyolu-tekstil',
      tenant_name: 'İpekYolu Tekstil San. Tic. A.Ş.',
      industry_profile: 'TEXTILE_DOSAB',
      email: 'admin@ipekyolutekstil.com.tr',
      full_name: 'Fatma Aksoy (Operasyon Direktörü)',
      is_super_admin: false,
    },
    companies: [{ id: 'c-ipk', code: 'IPK-DOSAB', legal_name: 'İpekYolu Tekstil San. Tic. A.Ş.', tax_number: '5240011223', osb_zone: 'DOSAB (Demirtaş OSB)', currency: 'TRY', is_active: true }],
    branches: [{ id: 'b-ipk', company_id: 'c-ipk', code: 'DOSAB-01', name: 'DOSAB Boyahane & Dokuma', city: 'Bursa', district: 'Osmangazi', is_active: true }],
    warehouses: [{ id: 'w-ipk', company_id: 'c-ipk', branch_id: 'b-ipk', code: 'DOSAB-KUMAS', name: 'Kumaş Top Deposu', warehouse_type: 'MAIN', is_active: true }],
    products: [{ id: 'p-ipk-1', sku: 'KMS-SZN-01', barcode: '8695001001015', name: 'Bursa İpek Karışımlı Saten Kumaş (Ekru)', unit: 'M', cost_price: '145.00', sale_price: '260.00', currency: 'TRY', min_stock: '300', total_on_hand: '1420', track_lot: true, is_active: true }],
    stock: [{ warehouse_id: 'w-ipk', warehouse_code: 'DOSAB-KUMAS', warehouse_name: 'Kumaş Top Deposu', product_id: 'p-ipk-1', sku: 'KMS-SZN-01', product_name: 'Bursa İpek Karışımlı Saten Kumaş (Ekru)', qty_on_hand: '1420', qty_reserved: '0', avg_cost: '145.00' }],
    customers: [{ id: 'cu-ipk', code: 'TEX-01', name: 'Milano Moda Tessile S.r.l.', city: 'Milano', segment: 'EXPORT', currency: 'EUR', credit_limit: '500000' }],
    invoices: [{ id: 'inv-ipk-1', invoice_type: 'SALES', invoice_no: 'IPK2026000018', party_name: 'Milano Moda Tessile S.r.l.', issue_date: '2026-12-12', due_date: '2027-01-12', currency: 'TRY', subtotal: '420000', tax_total: '0', grand_total: '420000', paid_amount: '420000', status: 'PAID', is_demo: true }],
    salesOrders: [],
    purchaseOrders: [],
    workOrders: [],
    boms: [],
    leads: [{ id: 'ld-ipk', name: 'Marco Rossi', company_name: 'Como Silk House', email: 'm.rossi@comosilk.it', source: 'FAIR', segment: 'EXPORT', status: 'QUALIFIED' }],
    opportunities: [{ id: 'op-ipk', title: '2027 İlkbahar İpek Koleksiyonu', party_name: 'Milano Moda Tessile S.r.l.', stage: 'PROPOSAL', expected_value: '280000', currency: 'EUR', probability: 60 }],
    chatter: [{ id: 'ch-ipk', entity_type: 'sales_order', entity_id: 'global', author_name: 'Fatma Aksoy', message_type: 'INTERNAL_NOTE', body: 'DOSAB boyahane parti #18 onaylandı.', created_at: nowIso() }],
    posOrders: [],
    projects: [{ id: 'prj-ipk', code: 'PRJ-DOS27', name: '2027 Milano İpek Koleksiyonu', customer_name: 'Milano Moda Tessile S.r.l.', manager_name: 'Fatma Aksoy', status: 'ACTIVE', budget: '620000', currency: 'TRY', deadline: '2027-04-01' }],
    projectTasks: [],
    timesheets: [],
    tickets: [{ id: 'tk-ipk', ticket_no: 'HD-DOS01', subject: 'Pantone renk lot onay talebi', customer_name: 'Milano Moda Tessile S.r.l.', category: 'QUALITY', priority: 'MEDIUM', stage: 'NEW', sla_deadline: nowIso(), assignee_name: 'Fatma Aksoy' }],
    equipment: [],
    maintenanceReqs: [],
    fleet: [],
    qualityChecks: [],
    qualityAlerts: [],
    documents: [],
    audits: [{ id: 'au-ipk', actor_email: 'admin@ipekyolutekstil.com.tr', action: 'tenant.seeded', entity_type: 'tenant', created_at: nowIso() }],
    events: [{ id: 'ev-ipk', routing_key: 'tenant.company.created', transport: 'pages-demo-bus', published_at: nowIso(), payload: { zone: 'DOSAB' } }],
    subscription: { plan_code: 'GROWTH', status: 'TRIAL', max_users: 35, max_companies: 3, max_warehouses: 10, used_users: 1, used_companies: 1, used_warehouses: 1 },
    movements: [{ id: 'mv-ipk-1', product_sku: 'KMS-SZN-01', product_name: 'Bursa İpek Karışımlı Saten Kumaş (Ekru)', from_warehouse: null, to_warehouse: 'DOSAB-KUMAS', movement_type: 'IN', quantity: '1420', lot_number: 'LOT-DOS-18', created_at: nowIso() }],
    departments: [{ id: 'd-ipk-1', code: 'DOK', name: 'Dokuma & Boyahane' }, { id: 'd-ipk-2', code: 'IHR', name: 'İhracat & Tasarım' }],
    employees: [
      { id: 'e-ipk-1', employee_no: 'IPK-101', full_name: 'Fatma Aksoy', email: 'admin@ipekyolutekstil.com.tr', department_name: 'Dokuma & Boyahane', hire_date: '2021-05-10', base_salary: '68000', currency: 'TRY', shift_code: 'DAY_08_17', status: 'ACTIVE' },
      { id: 'e-ipk-2', employee_no: 'IPK-102', full_name: 'Merve Demir', email: 'm.demir@ipekyolutekstil.com.tr', department_name: 'İhracat & Tasarım', hire_date: '2023-06-01', base_salary: '54000', currency: 'TRY', shift_code: 'DAY_08_17', status: 'ACTIVE' },
    ],
    leaves: [{ id: 'lv-ipk-1', employee_id: 'e-ipk-2', employee_name: 'Merve Demir', leave_type: 'ANNUAL', start_date: '2027-01-05', end_date: '2027-01-07', days: '3.0', status: 'PENDING', reason: 'Yıllık izin' }],
    suppliers: [{ id: 'su-ipk-1', code: 'IPL-01', name: 'Bursa İplik & Ham İpek A.Ş.', city: 'Bursa', currency: 'TRY', payment_terms_days: 30 }],
    bankCash: [{ id: 'bk-ipk-1', account_kind: 'BANK', name: 'DOSAB Ticari TL Hesabı', bank_name: 'Yapı Kredi', iban: 'TR710006701000000044112233', currency: 'TRY', balance: '920000.00' }],
    journals: [{ id: 'je-ipk-1', entry_no: 'YEV-IPK-0001', entry_date: '2026-12-12', description: 'Milano İhracat Faturası (DEMO)', status: 'POSTED', total_debit: '420000', total_credit: '420000', lines: [{ account_id: 'ac-120', debit: 420000, credit: 0 }, { account_id: 'ac-601', debit: 0, credit: 420000 }] }],
    activities: [{ id: 'act-ipk-1', activity_type: 'MEETING', subject: 'Milano kumaş koleksiyonu renk onayı' }],
    apiKeys: [],
    studioFields: [],
    studioRules: [],
    discussChannels: [{ id: 'dc-ipk-1', name: 'genel', channel_type: 'CHANNEL', description: 'DOSAB dokuma ve boyahane iletişimi', created_at: nowIso() }],
    discussMessages: [{ id: 'dm-ipk-1', channel_id: 'dc-ipk-1', author_name: 'Fatma Aksoy', body: 'Milano koleksiyonu boyama lotu onaylandı.', created_at: nowIso() }],
    calendarEvents: [{ id: 'cal-ipk-1', title: 'Milano Moda Kumaş Sunumu', event_type: 'MEETING', event_date: today(), start_time: '14:00', end_time: '15:00', location: 'DOSAB Showroom', attendees: 'Fatma A.', notes: 'Ekru saten numune seti', status: 'SCHEDULED', created_at: nowIso() }],
    campaigns: [],
    loyaltyPrograms: [{ id: 'lp-ipk-1', code: 'DOSAB10', name: 'Tekstil Toptan %10', discount_pct: '10', min_order_amount: '10000', usage_count: 3, active: true }],
    surveys: [],
    repairOrders: [],
    subcontractOrders: [],
    corpEvents: [],
    courses: [],
    hrExpenses: [],
    hrAttendance: [],
    hrApplicants: [],
  };

  return {
    activeTenantSlug: 'uludag-otomotiv',
    fx: [
      { base_currency: 'USD', quote_currency: 'TRY', rate: '38.4520', source: 'TCMB_REFERENCE', effective_date: today() },
      { base_currency: 'EUR', quote_currency: 'TRY', rate: '41.8910', source: 'TCMB_REFERENCE', effective_date: today() },
      { base_currency: 'GBP', quote_currency: 'TRY', rate: '48.9250', source: 'TCMB_REFERENCE', effective_date: today() },
    ],
    tenants: {
      'uludag-otomotiv': uludag,
      'ipekyolu-tekstil': ipekyolu,
    },
  };
}

function loadDb(): DemoDb {
  if (typeof window === 'undefined') return seedDb();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw) as DemoDb;
  } catch {
    // ignore corrupt storage
  }
  const db = seedDb();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  return db;
}

function saveDb(db: DemoDb) {
  if (typeof window !== 'undefined') localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
}

function pushAudit(t: TenantBundle, action: string, entity_type: string) {
  t.audits.unshift({ id: uid('au'), actor_email: t.user.email, action, entity_type, created_at: nowIso() });
  t.events.unshift({ id: uid('ev'), routing_key: action, transport: 'pages-demo-bus', published_at: nowIso(), payload: { entity_type } });
}

function adjustStock(
  t: TenantBundle,
  productId: string,
  deltaQty: number,
  movementType: 'IN' | 'OUT',
  lotNumber: string | null,
  unitCost?: number
) {
  const prod = t.products.find((p) => p.id === productId);
  if (!prod) return;
  const qty = Math.abs(deltaQty);
  if (qty <= 0) return;

  prod.total_on_hand = String(Math.max(0, Number(prod.total_on_hand) + deltaQty));

  let bal = t.stock.find((s) => s.product_id === productId);
  if (bal) {
    const prevQty = Number(bal.qty_on_hand);
    const nextQty = Math.max(0, prevQty + deltaQty);
    if (movementType === 'IN' && unitCost !== undefined && nextQty > 0) {
      bal.avg_cost = (((prevQty * Number(bal.avg_cost)) + qty * unitCost) / nextQty).toFixed(2);
    }
    bal.qty_on_hand = String(nextQty);
  } else {
    const wh = t.warehouses[0];
    if (wh) {
      bal = {
        warehouse_id: wh.id,
        warehouse_code: wh.code,
        warehouse_name: wh.name,
        product_id: prod.id,
        sku: prod.sku,
        product_name: prod.name,
        qty_on_hand: String(Math.max(0, deltaQty)),
        qty_reserved: '0',
        avg_cost: unitCost !== undefined ? String(unitCost) : prod.cost_price,
      };
      t.stock.push(bal);
    }
  }

  const whCode = bal?.warehouse_code || t.warehouses[0]?.code || 'MAIN';
  t.movements.unshift({
    id: uid('mv'),
    product_sku: prod.sku,
    product_name: prod.name,
    from_warehouse: movementType === 'OUT' ? whCode : null,
    to_warehouse: movementType === 'IN' ? whCode : null,
    movement_type: movementType,
    quantity: String(qty),
    lot_number: lotNumber,
    created_at: nowIso(),
  });
}

function postInvoiceJournal(t: TenantBundle, inv: any) {
  const sub = Number(inv.subtotal || 0);
  const tax = Number(inv.tax_total || 0);
  const grand = Number(inv.grand_total || sub + tax);
  if (grand <= 0) return;
  const isSales = String(inv.invoice_type).toUpperCase() === 'SALES';
  const lines = isSales
    ? [
        { account_id: 'ac-120', debit: grand, credit: 0 },
        { account_id: 'ac-600', debit: 0, credit: sub },
        ...(tax > 0 ? [{ account_id: 'ac-391', debit: 0, credit: tax }] : []),
      ]
    : [
        { account_id: 'ac-150', debit: sub, credit: 0 },
        ...(tax > 0 ? [{ account_id: 'ac-191', debit: tax, credit: 0 }] : []),
        { account_id: 'ac-320', debit: 0, credit: grand },
      ];
  t.journals.unshift({
    id: uid('je'),
    entry_no: `YEV-${uid('').slice(1, 7).toUpperCase()}`,
    entry_date: inv.issue_date || today(),
    description: `${isSales ? 'Satış' : 'Alış'} Faturası Tahakkuku (${inv.invoice_no})`,
    status: 'POSTED',
    total_debit: String(grand),
    total_credit: String(grand),
    lines,
  });
}

function postPaymentJournal(t: TenantBundle, inv: any, amount: number) {
  if (amount <= 0) return;
  const isSales = String(inv.invoice_type).toUpperCase() === 'SALES';
  const lines = isSales
    ? [
        { account_id: 'ac-102', debit: amount, credit: 0 },
        { account_id: 'ac-120', debit: 0, credit: amount },
      ]
    : [
        { account_id: 'ac-320', debit: amount, credit: 0 },
        { account_id: 'ac-102', debit: 0, credit: amount },
      ];
  t.journals.unshift({
    id: uid('je'),
    entry_no: `YEV-${uid('').slice(1, 7).toUpperCase()}`,
    entry_date: today(),
    description: `${isSales ? 'Tahsilat' : 'Ödeme'} Kaydı (${inv.invoice_no})`,
    status: 'POSTED',
    total_debit: String(amount),
    total_credit: String(amount),
    lines,
  });
}

function buildUblXml(tenantName: string, inv: any): string {
  const esc = (s: string) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return `<?xml version="1.0" encoding="UTF-8"?>
<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2"
         xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2"
         xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">
  <cbc:UBLVersionID>2.1</cbc:UBLVersionID>
  <cbc:CustomizationID>TR1.2</cbc:CustomizationID>
  <cbc:ProfileID>TICARIFATURA</cbc:ProfileID>
  <cbc:ID>${esc(inv.invoice_no)}</cbc:ID>
  <cbc:IssueDate>${esc(inv.issue_date)}</cbc:IssueDate>
  <cbc:InvoiceTypeCode>${inv.invoice_type.includes('RETURN') ? 'IADE' : 'SATIS'}</cbc:InvoiceTypeCode>
  <cbc:DocumentCurrencyCode>${esc(inv.currency)}</cbc:DocumentCurrencyCode>
  <cac:AccountingSupplierParty><cac:Party><cac:PartyName><cbc:Name>${esc(tenantName)}</cbc:Name></cac:PartyName></cac:Party></cac:AccountingSupplierParty>
  <cac:AccountingCustomerParty><cac:Party><cac:PartyName><cbc:Name>${esc(inv.party_name)}</cbc:Name></cac:PartyName></cac:Party></cac:AccountingCustomerParty>
  <cac:TaxTotal><cbc:TaxAmount currencyID="${esc(inv.currency)}">${Number(inv.tax_total).toFixed(2)}</cbc:TaxAmount></cac:TaxTotal>
  <cac:LegalMonetaryTotal><cbc:PayableAmount currencyID="${esc(inv.currency)}">${Number(inv.grand_total).toFixed(2)}</cbc:PayableAmount></cac:LegalMonetaryTotal>
</Invoice>`;
}

export async function demoFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const db = loadDb();
  const method = (options.method || 'GET').toUpperCase();
  const body = options.body ? JSON.parse(String(options.body)) : {};
  const cleanPath = path.split('?')[0];
  const t = db.tenants[db.activeTenantSlug] || db.tenants['uludag-otomotiv'];

  // AUTH
  if (cleanPath === '/auth/login' && method === 'POST') {
    const slug = String(body.tenant_slug || '').toLowerCase().trim();
    const target = db.tenants[slug];
    if (!target) throw new Error(`Demo tenant bulunamadı: ${slug}`);
    db.activeTenantSlug = slug;
    pushAudit(target, 'auth.login', 'user');
    saveDb(db);
    return { access_token: `demo-access-${slug}`, refresh_token: `demo-refresh-${slug}`, expires_in: 3600, user: target.user } as T;
  }
  if (cleanPath === '/auth/register' && method === 'POST') {
    const slug = String(body.tenant_slug || uid('org')).toLowerCase();
    const base = JSON.parse(JSON.stringify(db.tenants['uludag-otomotiv'])) as TenantBundle;
    base.user = { ...base.user, id: uid('u'), tenant_id: uid('t'), tenant_slug: slug, tenant_name: body.tenant_name, industry_profile: body.industry_profile || 'AUTOMOTIVE_OSB', email: body.email, full_name: body.full_name, is_demo: true, is_super_admin: false };
    base.companies = [{ id: uid('c'), code: 'HQ', legal_name: body.tenant_name, osb_zone: 'Bursa OSB', currency: body.default_currency || 'TRY', is_active: true }];
    base.salesOrders = [];
    base.purchaseOrders = [];
    base.invoices = [];
    db.tenants[slug] = base;
    db.activeTenantSlug = slug;
    saveDb(db);
    return { access_token: `demo-access-${slug}`, refresh_token: `demo-refresh-${slug}`, expires_in: 3600, user: base.user } as T;
  }
  if (cleanPath === '/auth/me') return t.user as T;
  if (cleanPath === '/auth/logout') return { ok: true } as T;
  if (cleanPath === '/auth/2fa/setup') return { secret: 'JBSWY3DPEHPK3PXP', otpauth_url: `otpauth://totp/RAPTOR-ERP:${t.user.email}` } as T;

  // ORG / MODULES / RBAC / AUDIT
  if (cleanPath === '/org/companies') return t.companies as T;
  if (cleanPath === '/org/branches') return t.branches as T;
  if (cleanPath === '/org/warehouses') return t.warehouses as T;
  if (cleanPath === '/modules' && method === 'GET') return t.modules as T;
  if (cleanPath.startsWith('/modules/') && method === 'PATCH') {
    const key = cleanPath.replace('/modules/', '');
    const m = t.modules.find((x) => x.module_key === key);
    if (m) m.enabled = !!body.enabled;
    pushAudit(t, 'module.toggled', 'tenant_module');
    saveDb(db);
    return (m || { module_key: key, enabled: !!body.enabled }) as T;
  }
  if (cleanPath === '/rbac/users') return t.users as T;
  if (cleanPath === '/audit-logs') return t.audits as T;

  // DASHBOARD
  if (cleanPath === '/dashboard/overview') {
    const revenue = t.invoices.filter((i) => i.invoice_type === 'SALES').reduce((s, i) => s + Number(i.grand_total), 0);
    const expenses = t.invoices.filter((i) => i.invoice_type === 'PURCHASE').reduce((s, i) => s + Number(i.grand_total), 0);
    const invVal = t.stock.reduce((s, b) => s + Number(b.qty_on_hand) * Number(b.avg_cost), 0);
    const lowStock = t.products.filter((p) => Number(p.total_on_hand) <= Number(p.min_stock)).map((p) => ({ id: p.id, sku: p.sku, name: p.name, min_stock: p.min_stock, on_hand: p.total_on_hand }));
    const factors = [['Tem', 0.12, 0.13], ['Ağu', 0.14, 0.15], ['Eyl', 0.16, 0.16], ['Eki', 0.18, 0.17], ['Kas', 0.19, 0.19], ['Ara', 0.21, 0.2]] as const;
    return {
      is_demo: true,
      currency: 'TRY',
      revenue: String(revenue),
      expenses: String(expenses),
      net_profit: String(revenue - expenses),
      inventory_value: String(invVal),
      pending_sales_orders: t.salesOrders.filter((o) => ['DRAFT', 'CONFIRMED'].includes(o.status)).length,
      pending_purchase_orders: t.purchaseOrders.filter((o) => ['DRAFT', 'APPROVED'].includes(o.status)).length,
      open_work_orders: t.workOrders.filter((w) => ['PLANNED', 'IN_PROGRESS', 'QC'].includes(w.status)).length,
      pending_leaves: t.leaves.filter((l) => l.status === 'PENDING').length,
      low_stock_count: lowStock.length,
      monthly_trend: factors.map(([month, rf, ef]) => ({ month, revenue: String(Math.round(revenue * rf)), expenses: String(Math.round(expenses * ef)) })),
      low_stock_items: lowStock,
      recent_orders: t.salesOrders.slice(0, 6).map((o) => ({ id: o.id, order_no: o.order_no, party_name: o.customer_name, status: o.status, currency: o.currency, grand_total: o.grand_total, order_date: o.order_date })),
      recent_activity: t.audits.slice(0, 8),
      exchange_rates: db.fx,
    } as T;
  }

  // FINANCE
  if (cleanPath === '/finance/accounts') return t.accounts as T;
  if (cleanPath === '/finance/bank-cash') return t.bankCash as T;
  if (cleanPath === '/finance/invoices' && method === 'GET') return t.invoices as T;
  if (cleanPath === '/finance/invoices' && method === 'POST') {
    const sub = Number(body.subtotal || 0);
    const tax = +(sub * Number(body.tax_rate ?? 20) / 100).toFixed(2);
    const inv = { id: uid('inv'), invoice_type: body.invoice_type, invoice_no: `INV-${uid('').slice(1).toUpperCase()}`, party_name: body.party_name, issue_date: today(), due_date: today(), currency: body.currency || 'TRY', subtotal: String(sub), tax_total: String(tax), grand_total: String(sub + tax), paid_amount: '0', status: 'ISSUED', is_demo: true };
    t.invoices.unshift(inv);
    postInvoiceJournal(t, inv);
    pushAudit(t, 'finance.invoice_created', 'invoice');
    saveDb(db);
    return inv as T;
  }
  if (cleanPath.match(/^\/finance\/invoices\/[^/]+\/pay$/) && method === 'POST') {
    const id = cleanPath.split('/')[3];
    const inv = t.invoices.find((i) => i.id === id);
    if (inv && inv.status !== 'PAID') {
      const remaining = Math.max(0, Number(inv.grand_total) - Number(inv.paid_amount));
      inv.paid_amount = inv.grand_total;
      inv.status = 'PAID';
      postPaymentJournal(t, inv, remaining);
      pushAudit(t, 'finance.invoice_paid', 'invoice');
      saveDb(db);
    }
    return inv as T;
  }
  if (cleanPath === '/finance/journals' && method === 'GET') return t.journals as T;
  if (cleanPath === '/finance/journals' && method === 'POST') {
    const lines = body.lines || [];
    const sd = lines.reduce((s: number, l: any) => s + Number(l.debit || 0), 0);
    const sc = lines.reduce((s: number, l: any) => s + Number(l.credit || 0), 0);
    if (sd <= 0 || Math.abs(sd - sc) > 0.01) throw new Error(`Dengesiz yevmiye fişi: borç=${sd} != alacak=${sc}`);
    const je = { id: uid('je'), entry_no: `YEV-${uid('').slice(1).toUpperCase()}`, entry_date: today(), description: body.description, status: 'POSTED', total_debit: String(sd), total_credit: String(sc), lines };
    t.journals.unshift(je);
    pushAudit(t, 'finance.journal_posted', 'journal_entry');
    saveDb(db);
    return je as T;
  }
  if (cleanPath === '/finance/reports/trial-balance') {
    return t.accounts.map((a) => {
      let d = 0; let c = 0;
      for (const j of t.journals) for (const l of j.lines || []) if (l.account_id === a.id) { d += Number(l.debit || 0); c += Number(l.credit || 0); }
      return { code: a.code, name: a.name, account_type: a.account_type, total_debit: String(d), total_credit: String(c), balance: String(d - c) };
    }) as T;
  }

  // INVENTORY
  if (cleanPath === '/inventory/products' && method === 'GET') return t.products as T;
  if (cleanPath === '/inventory/products' && method === 'POST') {
    const p = { id: uid('p'), sku: String(body.sku).toUpperCase(), barcode: body.barcode || null, name: body.name, unit: body.unit || 'PCS', cost_price: String(body.cost_price), sale_price: String(body.sale_price), currency: 'TRY', min_stock: String(body.min_stock ?? 10), total_on_hand: '0', track_lot: true, is_active: true };
    t.products.unshift(p);
    pushAudit(t, 'product.created', 'product');
    saveDb(db);
    return p as T;
  }
  if (cleanPath === '/inventory/stock') return t.stock as T;
  if (cleanPath === '/inventory/movements') return t.movements as T;
  if (cleanPath === '/inventory/transfers' && method === 'POST') {
    const qty = Number(body.quantity || 0);
    const from = t.stock.find((s) => s.warehouse_id === body.from_warehouse_id && s.product_id === body.product_id);
    if (!from || Number(from.qty_on_hand) < qty) throw new Error('Kaynak depoda yetersiz stok.');
    from.qty_on_hand = String(Number(from.qty_on_hand) - qty);
    const toWh = t.warehouses.find((w) => w.id === body.to_warehouse_id);
    const prod = t.products.find((p) => p.id === body.product_id);
    const to = t.stock.find((s) => s.warehouse_id === body.to_warehouse_id && s.product_id === body.product_id);
    if (to) to.qty_on_hand = String(Number(to.qty_on_hand) + qty);
    else if (toWh && prod) t.stock.push({ warehouse_id: toWh.id, warehouse_code: toWh.code, warehouse_name: toWh.name, product_id: prod.id, sku: prod.sku, product_name: prod.name, qty_on_hand: String(qty), qty_reserved: '0', avg_cost: from.avg_cost });
    t.movements.unshift({ id: uid('mv'), product_sku: prod?.sku || '', product_name: prod?.name || '', from_warehouse: from.warehouse_code, to_warehouse: toWh?.code || '', movement_type: 'TRANSFER', quantity: String(qty), lot_number: body.lot_number || null, created_at: nowIso() });
    pushAudit(t, 'inventory.transfer', 'stock');
    saveDb(db);
    return { ok: true } as T;
  }

  // SALES
  if (cleanPath === '/sales/customers' && method === 'GET') return t.customers as T;
  if (cleanPath === '/sales/customers' && method === 'POST') {
    const c = { id: uid('cu'), code: String(body.code).toUpperCase(), name: body.name, city: body.city || 'Bursa', segment: body.segment || 'ENTERPRISE', currency: body.currency || 'TRY', credit_limit: '0' };
    t.customers.unshift(c);
    pushAudit(t, 'customer.created', 'customer');
    saveDb(db);
    return c as T;
  }
  if (cleanPath === '/sales/orders' && method === 'GET') return t.salesOrders as T;
  if (cleanPath === '/sales/orders' && method === 'POST') {
    const cu = t.customers.find((c) => c.id === body.customer_id);
    const line = body.lines[0];
    const sub = Number(line.quantity) * Number(line.unit_price);
    const tax = sub * 0.2;
    const o = { id: uid('so'), customer_id: body.customer_id, customer_name: cu?.name || 'Müşteri', doc_type: body.doc_type || 'ORDER', order_no: `SO-${uid('').slice(1).toUpperCase()}`, order_date: today(), status: 'DRAFT', delivery_status: 'PENDING', currency: 'TRY', subtotal: String(sub), tax_total: String(tax), grand_total: String(sub + tax), lines: body.lines };
    t.salesOrders.unshift(o);
    pushAudit(t, 'sales_order.created', 'sales_order');
    saveDb(db);
    return o as T;
  }
  if (cleanPath.match(/^\/sales\/orders\/[^/]+\/(confirm|deliver|invoice)$/) && method === 'POST') {
    const [, , , id, act] = cleanPath.split('/');
    const o = t.salesOrders.find((x) => x.id === id);
    if (o) {
      if (act === 'confirm') o.status = 'CONFIRMED';
      if (act === 'deliver') { o.status = 'DELIVERED'; o.delivery_status = 'DELIVERED'; }
      if (act === 'invoice') {
        o.status = 'INVOICED';
        const inv = { id: uid('inv'), invoice_type: 'SALES', invoice_no: `FAT-${uid('').slice(1).toUpperCase()}`, party_name: o.customer_name, issue_date: today(), due_date: today(), currency: o.currency, subtotal: o.subtotal, tax_total: o.tax_total, grand_total: o.grand_total, paid_amount: '0', status: 'ISSUED', is_demo: true };
        t.invoices.unshift(inv);
        postInvoiceJournal(t, inv);
      }
      pushAudit(t, `sales_order.${act}`, 'sales_order');
      saveDb(db);
    }
    return { ok: true } as T;
  }

  // PURCHASING
  if (cleanPath === '/purchasing/suppliers' && method === 'GET') return t.suppliers as T;
  if (cleanPath === '/purchasing/suppliers' && method === 'POST') {
    const s = { id: uid('su'), code: String(body.code).toUpperCase(), name: body.name, city: body.city || 'Bursa', currency: body.currency || 'TRY', payment_terms_days: 30 };
    t.suppliers.unshift(s);
    saveDb(db);
    return s as T;
  }
  if (cleanPath === '/purchasing/orders' && method === 'GET') return t.purchaseOrders as T;
  if (cleanPath === '/purchasing/orders' && method === 'POST') {
    const su = t.suppliers.find((x) => x.id === body.supplier_id);
    const l = body.lines[0];
    const sub = Number(l.quantity) * Number(l.unit_cost);
    const po = { id: uid('po'), supplier_id: body.supplier_id, supplier_name: su?.name || 'Tedarikçi', doc_type: 'ORDER', order_no: `PO-${uid('').slice(1).toUpperCase()}`, order_date: today(), status: 'DRAFT', receipt_status: 'PENDING', currency: 'TRY', subtotal: String(sub), tax_total: String(sub * 0.2), grand_total: String(sub * 1.2), lines: body.lines };
    t.purchaseOrders.unshift(po);
    saveDb(db);
    return po as T;
  }
  if (cleanPath.match(/^\/purchasing\/orders\/[^/]+\/receive$/) && method === 'POST') {
    const id = cleanPath.split('/')[3];
    const po = t.purchaseOrders.find((x) => x.id === id);
    if (po && po.status !== 'RECEIVED') {
      po.status = 'RECEIVED';
      po.receipt_status = 'RECEIVED';
      for (const line of po.lines || []) {
        adjustStock(t, line.product_id, Number(line.quantity || 0), 'IN', po.order_no, Number(line.unit_cost));
      }
      pushAudit(t, 'purchase_order.received', 'purchase_order');
      saveDb(db);
    }
    return { ok: true } as T;
  }

  // CRM
  if (cleanPath === '/crm/leads' && method === 'GET') return t.leads as T;
  if (cleanPath === '/crm/leads' && method === 'POST') {
    const l = { id: uid('ld'), name: body.name, company_name: body.company_name || null, email: body.email || null, source: 'WEBSITE', segment: 'OSB_INDUSTRIAL', status: 'NEW' };
    t.leads.unshift(l);
    saveDb(db);
    return l as T;
  }
  if (cleanPath === '/crm/opportunities' && method === 'GET') return t.opportunities as T;
  if (cleanPath === '/crm/opportunities' && method === 'POST') {
    const o = { id: uid('op'), title: body.title, party_name: body.party_name, stage: 'NEW', expected_value: String(body.expected_value), currency: 'TRY', probability: 25 };
    t.opportunities.unshift(o);
    saveDb(db);
    return o as T;
  }
  if (cleanPath.match(/^\/crm\/opportunities\/[^/]+\/stage$/) && method === 'PATCH') {
    const id = cleanPath.split('/')[3];
    const o = t.opportunities.find((x) => x.id === id);
    const probs: Record<string, number> = { NEW: 15, QUALIFIED: 35, PROPOSAL: 60, NEGOTIATION: 80, WON: 100 };
    if (o) { o.stage = body.stage; o.probability = probs[body.stage] ?? 50; saveDb(db); }
    return o as T;
  }
  if (cleanPath === '/crm/activities') return t.activities as T;

  // HR
  if (cleanPath === '/hr/departments') return t.departments as T;
  if (cleanPath === '/hr/employees' && method === 'GET') return t.employees as T;
  if (cleanPath === '/hr/employees' && method === 'POST') {
    const dept = t.departments.find((d) => d.id === body.department_id);
    const e = { id: uid('e'), employee_no: String(body.employee_no).toUpperCase(), full_name: body.full_name, email: body.email || null, department_name: dept?.name || null, hire_date: today(), base_salary: String(body.base_salary), currency: 'TRY', shift_code: body.shift_code || 'DAY_08_17', status: 'ACTIVE' };
    t.employees.unshift(e);
    saveDb(db);
    return e as T;
  }
  if (cleanPath === '/hr/leaves') return t.leaves as T;
  if (cleanPath.match(/^\/hr\/leaves\/[^/]+\/decision$/) && method === 'PATCH') {
    const id = cleanPath.split('/')[3];
    const lv = t.leaves.find((x) => x.id === id);
    if (lv) { lv.status = body.status; pushAudit(t, 'hr.leave_decided', 'leave_request'); saveDb(db); }
    return lv as T;
  }

  // MANUFACTURING
  if (cleanPath === '/manufacturing/boms') return t.boms as T;
  if (cleanPath === '/manufacturing/work-orders' && method === 'GET') return t.workOrders as T;
  if (cleanPath === '/manufacturing/work-orders' && method === 'POST') {
    const prod = t.products.find((p) => p.id === body.product_id);
    const wo = { id: uid('wo'), wo_no: `WO-${uid('').slice(1).toUpperCase()}`, product_id: body.product_id, product_name: prod?.name || 'Ürün', planned_qty: String(body.planned_qty), completed_qty: '0', scrap_qty: '0', lot_number: `LOT-${uid('').slice(1, 7).toUpperCase()}`, work_center: body.work_center || 'BOSB-PRES-02', status: 'PLANNED', due_date: today() };
    t.workOrders.unshift(wo);
    pushAudit(t, 'mfg.work_order_created', 'work_order');
    saveDb(db);
    return wo as T;
  }
  if (cleanPath.match(/^\/manufacturing\/work-orders\/[^/]+\/status$/) && method === 'PATCH') {
    const id = cleanPath.split('/')[3];
    const wo = t.workOrders.find((x) => x.id === id);
    if (wo) {
      const wasCompleted = wo.status === 'COMPLETED';
      wo.status = body.status;
      if (body.status === 'COMPLETED' && !wasCompleted) {
        wo.completed_qty = wo.planned_qty;
        adjustStock(t, wo.product_id, Number(wo.planned_qty || 0), 'IN', wo.lot_number || wo.wo_no);
      }
      pushAudit(t, 'mfg.work_order_status', 'work_order');
      saveDb(db);
    }
    return wo as T;
  }

  // REPORTS
  if (cleanPath === '/reports/summary') {
    const total_sales = t.invoices.filter((i) => i.invoice_type === 'SALES').reduce((s, i) => s + Number(i.grand_total), 0);
    const total_purchases = t.invoices.filter((i) => i.invoice_type === 'PURCHASE').reduce((s, i) => s + Number(i.grand_total), 0);
    const invVal = t.stock.reduce((s, b) => s + Number(b.qty_on_hand) * Number(b.avg_cost), 0);
    return {
      total_sales: String(total_sales),
      total_purchases: String(total_purchases),
      gross_margin: String(total_sales - total_purchases),
      inventory_value: String(invVal),
      customer_count: t.customers.length,
      supplier_count: t.suppliers.length,
      employee_count: t.employees.filter((e) => e.status === 'ACTIVE').length,
      open_opportunities_value: String(t.opportunities.filter((o) => !['WON', 'LOST'].includes(o.stage)).reduce((s, o) => s + Number(o.expected_value), 0)),
    } as T;
  }

  // INTEGRATIONS
  if (cleanPath === '/integrations/fx') return db.fx as T;
  if (cleanPath === '/integrations/fx/sync' && method === 'POST') {
    db.fx = db.fx.map((r) => ({ ...r, rate: (Number(r.rate) + (Math.random() - 0.5) * 0.08).toFixed(4), source: 'TCMB_DEMO_SYNC', effective_date: today() }));
    pushAudit(t, 'integrations.fx_synced', 'exchange_rate');
    saveDb(db);
    return { ok: true, source: 'TCMB_DEMO_SYNC', updated: db.fx.length } as T;
  }
  if (cleanPath === '/integrations/events') return t.events as T;
  if (cleanPath === '/integrations/api-keys' && method === 'GET') return t.apiKeys as T;
  if (cleanPath === '/integrations/api-keys' && method === 'POST') {
    const raw = `rpt_demo_${uid('').slice(1)}${uid('').slice(1)}`;
    const k = { id: uid('ak'), name: body.name, key_prefix: raw.slice(0, 14), scopes: ['read'], revoked_at: null, created_at: nowIso() };
    t.apiKeys.unshift(k);
    saveDb(db);
    return { id: k.id, name: k.name, key_prefix: k.key_prefix, secret_key: raw } as T;
  }
  if (cleanPath.startsWith('/integrations/api-keys/') && method === 'DELETE') {
    const id = cleanPath.replace('/integrations/api-keys/', '');
    const k = t.apiKeys.find((x) => x.id === id);
    if (k) k.revoked_at = nowIso();
    saveDb(db);
    return { ok: true } as T;
  }

  // SAAS
  if (cleanPath === '/saas/subscription' && method === 'GET') return t.subscription as T;
  if (cleanPath === '/saas/subscription' && method === 'PATCH') {
    t.subscription.plan_code = body.plan_code;
    t.subscription.status = 'ACTIVE';
    saveDb(db);
    return { ok: true, plan_code: body.plan_code } as T;
  }
  if (cleanPath === '/saas/admin/tenants') {
    return Object.values(db.tenants).map((tb) => ({
      id: tb.user.tenant_id,
      slug: tb.user.tenant_slug,
      name: tb.user.tenant_name,
      industry_profile: tb.user.industry_profile,
      plan_code: tb.subscription.plan_code,
      status: tb.subscription.status,
      user_count: tb.users.length,
      company_count: tb.companies.length,
      is_demo: true,
    })) as T;
  }

  // ODOO 18 CHATTER
  if (cleanPath.startsWith('/chatter/')) {
    const [, , entity_type, entity_id] = cleanPath.split('/');
    if (method === 'GET') return t.chatter.filter((m) => m.entity_type === entity_type) as T;
    if (method === 'POST') {
      const m = { id: uid('ch'), entity_type, entity_id, author_name: t.user.full_name, message_type: body.message_type || 'COMMENT', body: body.body, created_at: nowIso() };
      t.chatter.unshift(m);
      saveDb(db);
      return m as T;
    }
  }

  // ODOO 18 POS
  if (cleanPath === '/pos/orders' && method === 'GET') return t.posOrders as T;
  if (cleanPath === '/pos/orders' && method === 'POST') {
    const items = body.items || [];
    const rawSub = items.reduce((s: number, i: any) => s + Number(i.qty) * Number(i.unit_price), 0);
    const sub = rawSub * (1 - Number(body.discount_pct || 0) / 100);
    const tax = sub * 0.2;
    const grand = +(sub + tax).toFixed(2);
    const rawCash = body.cash_received;
    const hasCash = rawCash !== undefined && rawCash !== null && String(rawCash).trim() !== '' && Number.isFinite(Number(rawCash));
    if (body.payment_method === 'CASH' && (!hasCash || Number(rawCash) < grand)) {
      throw new Error('Nakit ödemede alınan tutar genel toplamdan az olamaz.');
    }
    const cash = body.payment_method === 'CASH' ? Number(rawCash) : grand;
    const ord = { id: uid('pos'), order_no: `POS-${uid('').slice(1).toUpperCase()}`, customer_name: body.customer_name || 'Perakende Müşteri', payment_method: body.payment_method, subtotal: sub.toFixed(2), tax_total: tax.toFixed(2), grand_total: grand.toFixed(2), cash_received: Math.max(cash, grand).toFixed(2), change_due: Math.max(0, cash - grand).toFixed(2), items, created_at: nowIso() };
    t.posOrders.unshift(ord);
    for (const it of items) {
      adjustStock(t, it.product_id, -Number(it.qty || 0), 'OUT', ord.order_no);
    }
    pushAudit(t, 'pos.order_paid', 'pos_order');
    saveDb(db);
    return ord as T;
  }

  // ODOO 18 PROJECTS
  if (cleanPath === '/projects' && method === 'GET') return t.projects as T;
  if (cleanPath === '/projects/tasks' && method === 'GET') return t.projectTasks as T;
  if (cleanPath === '/projects/tasks' && method === 'POST') {
    const p = t.projects.find((x) => x.id === body.project_id);
    const tk = { id: uid('tsk'), project_id: body.project_id, project_name: p?.name || '', title: body.title, assignee_name: body.assignee_name || null, stage: 'BACKLOG', priority: 'MEDIUM', planned_hours: String(body.planned_hours || 8), logged_hours: '0' };
    t.projectTasks.unshift(tk);
    saveDb(db);
    return tk as T;
  }
  if (cleanPath.match(/^\/projects\/tasks\/[^/]+\/stage$/) && method === 'PATCH') {
    const id = cleanPath.split('/')[3];
    const tk = t.projectTasks.find((x) => x.id === id);
    if (tk) { tk.stage = body.stage; saveDb(db); }
    return { ok: true } as T;
  }
  if (cleanPath === '/projects/timesheets' && method === 'GET') return t.timesheets as T;
  if (cleanPath === '/projects/timesheets' && method === 'POST') {
    const p = t.projects.find((x) => x.id === body.project_id);
    const tk = t.projectTasks.find((x) => x.id === body.task_id);
    if (tk) tk.logged_hours = String(Number(tk.logged_hours) + Number(body.hours));
    t.timesheets.unshift({ id: uid('ts'), project_name: p?.name || '', task_title: tk?.title || null, employee_name: body.employee_name, work_date: today(), hours: String(body.hours), description: body.description, billable: true });
    saveDb(db);
    return { ok: true } as T;
  }

  // ODOO 18 HELPDESK
  if (cleanPath === '/helpdesk/tickets' && method === 'GET') return t.tickets as T;
  if (cleanPath === '/helpdesk/tickets' && method === 'POST') {
    const tk = { id: uid('tk'), ticket_no: `HD-${uid('').slice(1, 7).toUpperCase()}`, subject: body.subject, customer_name: body.customer_name, category: body.category || 'TECHNICAL', priority: body.priority || 'MEDIUM', stage: 'NEW', sla_deadline: nowIso(), assignee_name: body.assignee_name || null };
    t.tickets.unshift(tk);
    saveDb(db);
    return tk as T;
  }
  if (cleanPath.match(/^\/helpdesk\/tickets\/[^/]+\/stage$/) && method === 'PATCH') {
    const id = cleanPath.split('/')[3];
    const tk = t.tickets.find((x) => x.id === id);
    if (tk) { tk.stage = body.stage; saveDb(db); }
    return { ok: true } as T;
  }

  // ODOO 18 MAINTENANCE & FLEET
  if (cleanPath === '/maintenance/equipment') return t.equipment as T;
  if (cleanPath === '/maintenance/fleet') return t.fleet as T;
  if (cleanPath === '/maintenance/requests' && method === 'GET') return t.maintenanceReqs as T;
  if (cleanPath === '/maintenance/requests' && method === 'POST') {
    const eq = t.equipment.find((e) => e.id === body.equipment_id);
    t.maintenanceReqs.unshift({ id: uid('mr'), req_no: `MNT-${uid('').slice(1, 5).toUpperCase()}`, equipment_name: eq?.name || null, title: body.title, maintenance_type: body.maintenance_type || 'PREVENTIVE', priority: 'MEDIUM', stage: 'NEW', technician_name: body.technician_name || null });
    saveDb(db);
    return { ok: true } as T;
  }
  if (cleanPath.match(/^\/maintenance\/requests\/[^/]+\/stage$/) && method === 'PATCH') {
    const id = cleanPath.split('/')[3];
    const r = t.maintenanceReqs.find((x) => x.id === id);
    if (r) { r.stage = body.stage; saveDb(db); }
    return { ok: true } as T;
  }

  // ODOO 18 QUALITY
  if (cleanPath === '/quality/checks' && method === 'GET') return t.qualityChecks as T;
  if (cleanPath === '/quality/checks' && method === 'POST') {
    const qc = { id: uid('qc'), check_no: `QC-${uid('').slice(1, 5).toUpperCase()}`, ...body, result: 'PENDING', inspector_name: t.user.email };
    t.qualityChecks.unshift(qc);
    saveDb(db);
    return qc as T;
  }
  if (cleanPath.match(/^\/quality\/checks\/[^/]+\/result$/) && method === 'PATCH') {
    const id = cleanPath.split('/')[3];
    const c = t.qualityChecks.find((x) => x.id === id);
    if (c) { c.result = body.result; saveDb(db); }
    return { ok: true } as T;
  }
  if (cleanPath === '/quality/alerts') return t.qualityAlerts as T;

  // ODOO 18 DOCUMENTS & SIGN
  if (cleanPath === '/documents' && method === 'GET') return t.documents as T;
  if (cleanPath === '/documents' && method === 'POST') {
    const d = { id: uid('doc'), folder: body.folder || 'Sözleşmeler', title: body.title, doc_type: body.doc_type || 'PDF', owner_name: t.user.email, tags: ['Yeni'], sign_status: 'DRAFT', signed_by: null, signed_at: null, file_size_kb: 240 };
    t.documents.unshift(d);
    saveDb(db);
    return d as T;
  }
  if (cleanPath.match(/^\/documents\/[^/]+\/sign$/) && method === 'POST') {
    const id = cleanPath.split('/')[2];
    const d = t.documents.find((x) => x.id === id);
    if (!d) throw new Error('Doküman bulunamadı.');
    d.sign_status = 'SIGNED';
    d.signed_by = t.user.email;
    d.signed_at = nowIso();
    pushAudit(t, 'document.signed', 'document');
    saveDb(db);
    return d as T;
  }

  // ODOO 18 STUDIO
  if (cleanPath === '/studio/fields' && method === 'GET') return t.studioFields as T;
  if (cleanPath === '/studio/fields' && method === 'POST') {
    if (!String(body.field_key).startsWith('x_')) throw new Error("Odoo Studio özel alan kodu 'x_' ile başlamalıdır.");
    const f = { id: uid('sf'), model_name: body.model_name, field_key: String(body.field_key).toLowerCase(), label: body.label, field_type: body.field_type || 'TEXT', required: false };
    t.studioFields.push(f);
    saveDb(db);
    return f as T;
  }
  if (cleanPath.startsWith('/studio/fields/') && method === 'DELETE') {
    const id = cleanPath.replace('/studio/fields/', '');
    t.studioFields = t.studioFields.filter((f) => f.id !== id);
    saveDb(db);
    return { ok: true } as T;
  }
  if (cleanPath === '/studio/automations' && method === 'GET') return t.studioRules as T;
  if (cleanPath === '/studio/automations' && method === 'POST') {
    const r = { id: uid('sr'), name: body.name, trigger_event: body.trigger_event, action_type: body.action_type, enabled: true, run_count: 0 };
    t.studioRules.unshift(r);
    saveDb(db);
    return r as T;
  }
  if (cleanPath.match(/^\/studio\/automations\/[^/]+\/test$/) && method === 'POST') {
    const id = cleanPath.split('/')[3];
    const r = t.studioRules.find((x) => x.id === id);
    if (r) {
      r.run_count += 1;
      r.last_tested_at = nowIso();
      pushAudit(t, 'studio.automation_tested', 'automation_rule');
      saveDb(db);
      return r as T;
    }
    return { ok: true } as T;
  }

  // ODOO COMMUNITY EXPANSION: DISCUSS
  if (cleanPath === '/discuss/channels' && method === 'GET') return t.discussChannels as T;
  if (cleanPath === '/discuss/channels' && method === 'POST') {
    const ch = { id: uid('dc'), name: String(body.name || '').toLowerCase().trim(), channel_type: body.channel_type || 'CHANNEL', description: body.description || '', created_at: nowIso() };
    t.discussChannels.push(ch);
    saveDb(db);
    return ch as T;
  }
  if (cleanPath.match(/^\/discuss\/channels\/[^/]+\/messages$/) && method === 'GET') {
    const cid = cleanPath.split('/')[3];
    return t.discussMessages.filter((m) => m.channel_id === cid) as T;
  }
  if (cleanPath.match(/^\/discuss\/channels\/[^/]+\/messages$/) && method === 'POST') {
    const cid = cleanPath.split('/')[3];
    const msg = { id: uid('dm'), channel_id: cid, author_name: t.user.full_name, body: body.body, created_at: nowIso() };
    t.discussMessages.push(msg);
    saveDb(db);
    return msg as T;
  }

  // ODOO COMMUNITY EXPANSION: CALENDAR
  if (cleanPath === '/calendar/events' && method === 'GET') return t.calendarEvents as T;
  if (cleanPath === '/calendar/events' && method === 'POST') {
    const ev = { id: uid('cal'), title: body.title, event_type: body.event_type || 'MEETING', event_date: body.event_date || today(), start_time: body.start_time || '09:00', end_time: body.end_time || '10:00', location: body.location || 'BOSB', attendees: body.attendees || '', notes: body.notes || '', status: 'SCHEDULED', created_at: nowIso() };
    t.calendarEvents.push(ev);
    saveDb(db);
    return ev as T;
  }
  if (cleanPath.match(/^\/calendar\/events\/[^/]+\/status$/) && method === 'PATCH') {
    const id = cleanPath.split('/')[3];
    const ev = t.calendarEvents.find((x) => x.id === id);
    if (ev) { ev.status = body.status; saveDb(db); }
    return ev as T;
  }
  if (cleanPath.match(/^\/calendar\/events\/[^/]+$/) && method === 'DELETE') {
    const id = cleanPath.split('/')[3];
    t.calendarEvents = t.calendarEvents.filter((x) => x.id !== id);
    saveDb(db);
    return { ok: true } as T;
  }

  // ODOO COMMUNITY EXPANSION: MARKETING, LOYALTY, SURVEYS
  if (cleanPath === '/marketing/campaigns' && method === 'GET') return t.campaigns as T;
  if (cleanPath === '/marketing/campaigns' && method === 'POST') {
    const c = { id: uid('cmp'), name: body.name, subject: body.subject, segment: body.segment || 'ALL_CUSTOMERS', status: 'DRAFT', recipients_count: Number(body.recipients_count || 120), open_rate: '0', click_rate: '0', sent_at: null, created_at: nowIso() };
    t.campaigns.unshift(c);
    saveDb(db);
    return c as T;
  }
  if (cleanPath.match(/^\/marketing\/campaigns\/[^/]+\/send$/) && method === 'POST') {
    const id = cleanPath.split('/')[3];
    const c = t.campaigns.find((x) => x.id === id);
    if (c) { c.status = 'SENT'; c.sent_at = nowIso(); c.open_rate = '42.50'; c.click_rate = '11.80'; pushAudit(t, 'marketing.campaign_sent', 'campaign'); saveDb(db); }
    return c as T;
  }
  if (cleanPath === '/marketing/loyalty' && method === 'GET') return t.loyaltyPrograms as T;
  if (cleanPath === '/marketing/loyalty' && method === 'POST') {
    const lp = { id: uid('lp'), code: String(body.code).toUpperCase(), name: body.name, discount_pct: String(body.discount_pct || 10), min_order_amount: String(body.min_order_amount || 0), usage_count: 0, active: true };
    t.loyaltyPrograms.unshift(lp);
    saveDb(db);
    return lp as T;
  }
  if (cleanPath === '/marketing/surveys' && method === 'GET') return t.surveys as T;
  if (cleanPath === '/marketing/surveys' && method === 'POST') {
    const sv = { id: uid('sv'), title: body.title, target_group: body.target_group || 'CUSTOMERS', status: 'ACTIVE', responses_count: 0, nps_score: 0 };
    t.surveys.unshift(sv);
    saveDb(db);
    return sv as T;
  }

  // ODOO COMMUNITY EXPANSION: REPAIRS (RMA) & SUBCONTRACTING
  if (cleanPath === '/repairs/orders' && method === 'GET') return t.repairOrders as T;
  if (cleanPath === '/repairs/orders' && method === 'POST') {
    const rp = { id: uid('rp'), rma_no: `RMA-${uid('').slice(1, 7).toUpperCase()}`, customer_name: body.customer_name, product_name: body.product_name, issue_desc: body.issue_desc, warranty: body.warranty !== false, parts_cost: String(body.parts_cost || 0), labor_cost: String(body.labor_cost || 0), status: 'DRAFT' };
    t.repairOrders.unshift(rp);
    saveDb(db);
    return rp as T;
  }
  if (cleanPath.match(/^\/repairs\/orders\/[^/]+\/status$/) && method === 'PATCH') {
    const id = cleanPath.split('/')[3];
    const rp = t.repairOrders.find((x) => x.id === id);
    if (rp) { rp.status = body.status; saveDb(db); }
    return rp as T;
  }
  if (cleanPath === '/repairs/subcontracting' && method === 'GET') return t.subcontractOrders as T;
  if (cleanPath === '/repairs/subcontracting' && method === 'POST') {
    const sc = { id: uid('sc'), order_no: `FSN-${uid('').slice(1, 7).toUpperCase()}`, subcontractor_name: body.subcontractor_name, product_name: body.product_name, process_type: body.process_type, qty_sent: String(body.qty_sent || 0), qty_received: '0', unit_fee: String(body.unit_fee || 0), status: 'SENT', due_date: body.due_date || today() };
    t.subcontractOrders.unshift(sc);
    saveDb(db);
    return sc as T;
  }
  if (cleanPath.match(/^\/repairs\/subcontracting\/[^/]+\/receive$/) && method === 'PATCH') {
    const id = cleanPath.split('/')[3];
    const sc = t.subcontractOrders.find((x) => x.id === id);
    if (sc) { sc.qty_received = sc.qty_sent; sc.status = 'RECEIVED'; saveDb(db); }
    return sc as T;
  }

  // ODOO COMMUNITY EXPANSION: EVENTS & ELEARNING
  if (cleanPath === '/events/list' && method === 'GET') return t.corpEvents as T;
  if (cleanPath === '/events/list' && method === 'POST') {
    const ev = { id: uid('evt'), title: body.title, location: body.location, event_date: body.event_date || today(), capacity: Number(body.capacity || 100), registered_count: 0, category: body.category || 'TRADE_FAIR', status: 'UPCOMING' };
    t.corpEvents.unshift(ev);
    saveDb(db);
    return ev as T;
  }
  if (cleanPath.match(/^\/events\/[^/]+\/register$/) && method === 'POST') {
    const id = cleanPath.split('/')[2];
    const ev = t.corpEvents.find((x) => x.id === id);
    if (ev) { ev.registered_count = Math.min(ev.capacity, ev.registered_count + 1); saveDb(db); }
    return ev as T;
  }
  if (cleanPath === '/events/courses' && method === 'GET') return t.courses as T;
  if (cleanPath === '/events/courses' && method === 'POST') {
    const c = { id: uid('crs'), title: body.title, category: body.category || 'QUALITY', instructor: body.instructor, duration_min: Number(body.duration_min || 60), enrolled_count: 1, completion_pct: 0, certified_count: 0 };
    t.courses.unshift(c);
    saveDb(db);
    return c as T;
  }
  if (cleanPath.match(/^\/events\/courses\/[^/]+\/progress$/) && method === 'PATCH') {
    const id = cleanPath.split('/')[3];
    const c = t.courses.find((x) => x.id === id);
    if (c) {
      const next = Math.min(100, Math.max(0, Number(body.completion_pct || 0)));
      if (next === 100 && c.completion_pct < 100) c.certified_count += 1;
      c.completion_pct = next;
      saveDb(db);
    }
    return c as T;
  }

  // ODOO COMMUNITY EXPANSION: E-COMMERCE & PORTAL
  if (cleanPath === '/ecommerce/catalog' && method === 'GET') return t.products as T;
  if (cleanPath === '/ecommerce/checkout' && method === 'POST') {
    const items = body.items || [];
    if (!items.length) throw new Error('Sepet boş olamaz.');
    const rawSub = items.reduce((s: number, i: any) => s + Number(i.quantity) * Number(i.unit_price), 0);
    let discountPct = 0;
    const code = String(body.promo_code || '').trim().toUpperCase();
    if (code) {
      const lp = t.loyaltyPrograms.find((x) => x.code.toUpperCase() === code && x.active);
      if (lp) { discountPct = Number(lp.discount_pct); lp.usage_count += 1; }
    }
    const sub = rawSub * (1 - discountPct / 100);
    const tax = sub * 0.2;
    const grand = sub + tax;
    const orderNo = `B2B-${uid('').slice(1, 7).toUpperCase()}`;
    t.salesOrders.unshift({
      id: uid('so'),
      customer_id: t.customers[0]?.id || 'cu-1',
      customer_name: body.customer_name || 'B2B Bayi Müşteri',
      doc_type: 'ORDER',
      order_no: orderNo,
      order_date: today(),
      status: 'CONFIRMED',
      delivery_status: 'PENDING',
      currency: 'TRY',
      subtotal: sub.toFixed(2),
      tax_total: tax.toFixed(2),
      grand_total: grand.toFixed(2),
      lines: items,
    });
    pushAudit(t, 'ecommerce.order_placed', 'sales_order');
    saveDb(db);
    return { ok: true, order_no: orderNo, discount_pct: discountPct, grand_total: grand.toFixed(2) } as T;
  }
  if (cleanPath === '/ecommerce/portal' && method === 'GET') {
    return { orders: t.salesOrders.slice(0, 10), invoices: t.invoices.slice(0, 10), tickets: t.tickets.slice(0, 10) } as T;
  }

  // ODOO HR EXPANSION: EXPENSES, ATTENDANCE, APPLICANTS
  if (cleanPath === '/hr/expenses' && method === 'GET') return t.hrExpenses as T;
  if (cleanPath === '/hr/expenses' && method === 'POST') {
    const ex = { id: uid('exp'), employee_name: body.employee_name, category: body.category || 'TRAVEL', description: body.description, amount: String(body.amount || 0), currency: body.currency || 'TRY', expense_date: body.expense_date || today(), status: 'SUBMITTED' };
    t.hrExpenses.unshift(ex);
    saveDb(db);
    return ex as T;
  }
  if (cleanPath.match(/^\/hr\/expenses\/[^/]+\/decision$/) && method === 'PATCH') {
    const id = cleanPath.split('/')[3];
    const ex = t.hrExpenses.find((x) => x.id === id);
    if (ex) { ex.status = body.status; saveDb(db); }
    return ex as T;
  }
  if (cleanPath === '/hr/attendance' && method === 'GET') return t.hrAttendance as T;
  if (cleanPath === '/hr/attendance/check-in' && method === 'POST') {
    const att = { id: uid('att'), employee_name: body.employee_name || t.user.full_name, check_in: nowIso(), check_out: null, worked_hours: null, location: body.location || 'BOSB Ana Fabrika' };
    t.hrAttendance.unshift(att);
    saveDb(db);
    return att as T;
  }
  if (cleanPath.match(/^\/hr\/attendance\/[^/]+\/check-out$/) && method === 'POST') {
    const id = cleanPath.split('/')[3];
    const att = t.hrAttendance.find((x) => x.id === id);
    if (att) {
      att.check_out = nowIso();
      const hrs = (new Date(att.check_out).getTime() - new Date(att.check_in).getTime()) / 3600000;
      att.worked_hours = Math.max(0.01, hrs).toFixed(2);
      saveDb(db);
    }
    return att as T;
  }
  if (cleanPath === '/hr/applicants' && method === 'GET') return t.hrApplicants as T;
  if (cleanPath === '/hr/applicants' && method === 'POST') {
    const app = { id: uid('app'), full_name: body.full_name, job_title: body.job_title, email: body.email || null, source: body.source || 'LINKEDIN', expected_salary: String(body.expected_salary || 0), stage: 'NEW' };
    t.hrApplicants.unshift(app);
    saveDb(db);
    return app as T;
  }
  if (cleanPath.match(/^\/hr\/applicants\/[^/]+\/stage$/) && method === 'PATCH') {
    const id = cleanPath.split('/')[3];
    const app = t.hrApplicants.find((x) => x.id === id);
    if (app) { app.stage = body.stage; saveDb(db); }
    return app as T;
  }

  // Phase 2: Approvals, Notifications, Global Search, Sessions & Login History (static demo shim)
  const anyT = t as Record<string, any>;
  if (!anyT.approvalChains) {
    anyT.approvalChains = db.activeTenantSlug === 'uludag-otomotiv' ? [
      { id: 'chn-po', name: 'Satınalma Yüksek Tutar (2 Kademe)', entity_type: 'PURCHASE_ORDER', min_amount: '50000', currency: 'TRY', is_active: true, steps: [{ level: 1, role: 'MANAGER', label: 'Bölüm Müdürü' }, { level: 2, role: 'FINANCE', label: 'Finans Direktörü' }] },
      { id: 'chn-exp', name: 'Masraf & Seyahat Onayı', entity_type: 'EXPENSE', min_amount: '0', currency: 'TRY', is_active: true, steps: [{ level: 1, role: 'MANAGER', label: 'Yönetici Onayı' }] },
    ] : [];
  }
  if (!anyT.approvalRequests) {
    anyT.approvalRequests = db.activeTenantSlug === 'uludag-otomotiv' ? [
      { id: 'apr-1', entity_type: 'PURCHASE_ORDER', entity_id: 'po-14', entity_ref: 'PO-2026-014', title: 'ST37 Soğuk Haddelenmiş Sac Alımı (BOSB)', amount: '185000', currency: 'TRY', requester_name: 'Emre Kaya', current_level: 1, total_levels: 2, status: 'PENDING', due_at: new Date(Date.now() + 172800000).toISOString(), decided_at: null, created_at: nowIso(), steps: [{ id: 'stp-1', level: 1, approver_role: 'MANAGER', approver_name: null, decision: 'PENDING', comment: null, decided_at: null }] },
      { id: 'apr-2', entity_type: 'EXPENSE', entity_id: 'exp-09', entity_ref: 'EXP-2026-009', title: 'Münih OEM Müşteri Ziyareti Uçuş & Konaklama', amount: '34800', currency: 'TRY', requester_name: 'Selin Demir', current_level: 1, total_levels: 1, status: 'PENDING', due_at: new Date(Date.now() + 86400000).toISOString(), decided_at: null, created_at: nowIso(), steps: [{ id: 'stp-2', level: 1, approver_role: 'MANAGER', approver_name: null, decision: 'PENDING', comment: null, decided_at: null }] },
    ] : [];
  }
  if (!anyT.notifications) {
    anyT.notifications = [
      { id: uid('ntf'), user_id: null, title: 'Onay Bekleyen Talep', body: db.activeTenantSlug === 'uludag-otomotiv' ? 'PO-2026-014 onayınızı bekliyor.' : 'Bekleyen kritik uyarı yok.', severity: 'WARNING', link: db.activeTenantSlug === 'uludag-otomotiv' ? '/approvals?id=apr-1' : '/approvals', read_at: null, created_at: nowIso() },
      { id: uid('ntf'), user_id: null, title: 'Kurumsal Güvenlik 2.0', body: 'Audit 2.0 değişmezlik kilidi ve çok kademeli onay merkezi etkin.', severity: 'INFO', link: '/settings', read_at: null, created_at: nowIso() },
    ];
  }
  if (!anyT.sessions) {
    anyT.sessions = [{ id: uid('ses'), device_label: 'Chrome Browser (Demo)', ip_address: '127.0.0.1', user_agent: 'Demo Browser', last_seen_at: nowIso(), revoked_at: null, created_at: nowIso() }];
  }
  if (!anyT.loginHistory) {
    anyT.loginHistory = [{ id: uid('lh'), email: t.user.email, success: true, failure_reason: null, ip_address: '127.0.0.1', suspicious: false, created_at: nowIso() }];
  }

  if (cleanPath === '/approvals/chains' && method === 'GET') return anyT.approvalChains as T;
  if (cleanPath === '/approvals/chains' && method === 'POST') {
    const ch = { id: uid('chn'), name: body.name, entity_type: body.entity_type, min_amount: String(body.min_amount || 0), currency: body.currency || 'TRY', steps: body.steps || [], is_active: true };
    anyT.approvalChains.unshift(ch);
    saveDb(db);
    return ch as T;
  }
  if (cleanPath === '/approvals/requests' && method === 'GET') return anyT.approvalRequests as T;
  if (cleanPath === '/approvals/requests' && method === 'POST') {
    const amt = Number(body.amount || 0);
    const matched = anyT.approvalChains.find((c: any) => c.entity_type === body.entity_type && Number(c.min_amount) <= amt);
    const total = matched?.steps?.length || 1;
    const reqObj = {
      id: uid('apr'), entity_type: body.entity_type, entity_id: body.entity_id, entity_ref: body.entity_ref, title: body.title,
      amount: String(amt), currency: body.currency || 'TRY', requester_name: t.user.full_name, current_level: 1, total_levels: total,
      status: 'PENDING', due_at: new Date(Date.now() + 172800000).toISOString(), decided_at: null, created_at: nowIso(),
      steps: [{ id: uid('stp'), level: 1, approver_role: matched?.steps?.[0]?.role || 'MANAGER', approver_name: null, decision: 'PENDING', comment: null, decided_at: null }],
    };
    anyT.approvalRequests.unshift(reqObj);
    anyT.notifications.unshift({ id: uid('ntf'), user_id: null, title: `Yeni Onay: ${reqObj.entity_ref}`, body: reqObj.title, severity: 'WARNING', link: `/approvals?id=${reqObj.id}`, read_at: null, created_at: nowIso() });
    saveDb(db);
    return reqObj as T;
  }
  if (cleanPath.match(/^\/approvals\/requests\/[^/]+\/decide$/) && method === 'POST') {
    const id = cleanPath.split('/')[3];
    const r = anyT.approvalRequests.find((x: any) => x.id === id);
    if (r && r.status === 'PENDING') {
      const step = r.steps.find((s: any) => s.level === r.current_level);
      if (step) { step.decision = body.decision; step.comment = body.comment || null; step.approver_name = t.user.email; step.decided_at = nowIso(); }
      if (body.decision === 'REJECTED') { r.status = 'REJECTED'; r.decided_at = nowIso(); }
      else if (r.current_level < r.total_levels) {
        r.current_level += 1;
        r.steps.push({ id: uid('stp'), level: r.current_level, approver_role: 'FINANCE', approver_name: null, decision: 'PENDING', comment: null, decided_at: null });
      } else { r.status = 'APPROVED'; r.decided_at = nowIso(); }
      saveDb(db);
    }
    return r as T;
  }
  if (cleanPath === '/notifications' && method === 'GET') {
    const items = anyT.notifications;
    return { items, unread_count: items.filter((n: any) => !n.read_at).length } as T;
  }
  if (cleanPath === '/notifications/read-all' && method === 'POST') {
    anyT.notifications.forEach((n: any) => { if (!n.read_at) n.read_at = nowIso(); });
    saveDb(db);
    return { ok: true } as T;
  }
  if (cleanPath.match(/^\/notifications\/[^/]+\/read$/) && method === 'PATCH') {
    const id = cleanPath.split('/')[2];
    const n = anyT.notifications.find((x: any) => x.id === id);
    if (n) { n.read_at = nowIso(); saveDb(db); }
    return { ok: true } as T;
  }
  if (cleanPath === '/search' && method === 'GET') {
    const params = new URLSearchParams(path.split('?')[1] || '');
    const q = (params.get('q') || '').trim().toLowerCase();
    if (q.length < 2) return [] as T;
    const hits: any[] = [];
    t.products.filter((p) => p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q)).slice(0, 5).forEach((p) => hits.push({ category: 'PRODUCT', id: p.id, title: p.name, subtitle: `SKU: ${p.sku}`, route: '/inventory' }));
    t.invoices.filter((i) => i.invoice_no.toLowerCase().includes(q) || i.party_name.toLowerCase().includes(q)).slice(0, 5).forEach((i) => hits.push({ category: 'INVOICE', id: i.id, title: i.invoice_no, subtitle: `${i.party_name} · ${i.status}`, route: '/finance' }));
    anyT.approvalRequests.filter((a: any) => a.entity_ref.toLowerCase().includes(q) || a.title.toLowerCase().includes(q)).slice(0, 5).forEach((a: any) => hits.push({ category: 'APPROVAL', id: a.id, title: a.entity_ref, subtitle: a.title, route: '/approvals' }));
    return hits as T;
  }
  if (cleanPath === '/auth/sessions' && method === 'GET') return anyT.sessions as T;
  if (cleanPath === '/auth/sessions/revoke-all' && method === 'POST') {
    anyT.sessions.forEach((s: any) => { s.revoked_at = nowIso(); });
    saveDb(db);
    return { ok: true } as T;
  }
  if (cleanPath.match(/^\/auth\/sessions\/[^/]+$/) && method === 'DELETE') {
    const id = cleanPath.split('/')[3];
    const s = anyT.sessions.find((x: any) => x.id === id);
    if (s) { s.revoked_at = nowIso(); saveDb(db); }
    return { ok: true } as T;
  }
  if (cleanPath === '/auth/login-history' && method === 'GET') return anyT.loginHistory as T;

  // Phase 3: RAPTOR Flow, RAPTOR Copilot & Advanced BI (static demo shim)
  if (!anyT.workflows) {
    anyT.workflows = db.activeTenantSlug === 'uludag-otomotiv' ? [
      {
        id: 'wf-po-1', name: 'Satınalma Çok Kademeli Onay Akışı', description: '50.000 TRY üzeri PO için Müdür + Finans onayı.',
        trigger_type: 'EVENT', trigger_event: 'purchasing.order.created', schedule_cron: null, enabled: true, version: 1, is_template: true, updated_at: nowIso(),
        nodes: [
          { id: 'n1', type: 'TRIGGER', label: 'Yeni PO', config: { event: 'purchasing.order.created' } },
          { id: 'n2', type: 'CONDITION', label: 'Tutar > 50.000 TRY?', config: { field: 'amount', op: 'gt', value: 50000 } },
          { id: 'n3', type: 'APPROVAL', label: 'Müdür + Finans Onayı', config: { entity_type: 'PURCHASE_ORDER', levels: 2 } },
          { id: 'n4', type: 'ACTION', label: 'Ödeme Görevi & Bildirim', config: { action: 'NOTIFY', title: 'PO Onay Başlatıldı' } },
        ],
        edges: [{ from: 'n1', to: 'n2' }, { from: 'n2', to: 'n3', condition: 'true' }, { from: 'n3', to: 'n4' }, { from: 'n2', to: 'n4', condition: 'false' }],
      },
    ] : [];
  }
  if (!anyT.workflowRuns) anyT.workflowRuns = [];
  if (!anyT.aiLogs) anyT.aiLogs = [];
  if (!anyT.aiProviders) anyT.aiProviders = [];
  if (!anyT.biDashboards) anyT.biDashboards = [{ id: 'bi-1', name: 'Yönetici Kokpiti', department: 'EXECUTIVE', layout: [{ id: 'w1', type: 'KPI_FINANCE', title: 'Finansal Özet', order: 1 }, { id: 'w2', type: 'KPI_SALES', title: 'Satış Hunisi', order: 2 }] }];
  if (!anyT.biReports) anyT.biReports = [{ id: 'rep-1', name: 'Aylık Finansal Performans', domain: 'FINANCE', schedule_cron: '0 9 1 * *', recipients: 'finans@uludagoto.com.tr', last_run_at: null }];

  if (cleanPath === '/workflows' && method === 'GET') return anyT.workflows as T;
  if (cleanPath === '/workflows' && method === 'POST') {
    const wf = { id: uid('wf'), name: body.name, description: body.description || '', trigger_type: body.trigger_type || 'EVENT', trigger_event: body.trigger_event || null, schedule_cron: body.schedule_cron || null, nodes: body.nodes || [], edges: body.edges || [], enabled: true, version: 1, is_template: false, updated_at: nowIso() };
    anyT.workflows.unshift(wf);
    saveDb(db);
    return wf as T;
  }
  if (cleanPath.match(/^\/workflows\/[^/]+$/) && method === 'PATCH') {
    const id = cleanPath.split('/')[2];
    const wf = anyT.workflows.find((x: any) => x.id === id);
    if (wf && body.enabled !== undefined) { wf.enabled = body.enabled; wf.updated_at = nowIso(); saveDb(db); }
    return wf as T;
  }
  if (cleanPath === '/workflows/runs' && method === 'GET') return anyT.workflowRuns as T;
  if (cleanPath.match(/^\/workflows\/[^/]+\/run$/) && method === 'POST') {
    const id = cleanPath.split('/')[2];
    const wf = anyT.workflows.find((x: any) => x.id === id);
    const amt = Number(body.payload?.amount || 0);
    const matched = amt > 50000;
    const steps = (wf?.nodes || []).filter((n: any) => matched || n.type !== 'APPROVAL').map((n: any) => ({ id: uid('st'), node_id: n.id, node_type: n.type, node_label: n.label, status: 'OK', output_json: { matched } }));
    const run = { id: uid('run'), workflow_id: id, status: 'COMPLETED', attempts: 1, started_at: nowIso(), steps };
    anyT.workflowRuns.unshift(run);
    saveDb(db);
    return run as T;
  }
  if (cleanPath.match(/^\/workflows\/runs\/[^/]+\/retry$/) && method === 'POST') {
    const id = cleanPath.split('/')[3];
    const prev = anyT.workflowRuns.find((x: any) => x.id === id);
    if (prev) { prev.attempts += 1; saveDb(db); }
    return prev as T;
  }
  if (cleanPath === '/copilot/chat' && method === 'POST') {
    const q = String(body.message || '').toLowerCase();
    let reply = 'Satış, stok, finans, onay veya anomali sorusu sorabilirsiniz.';
    let cards: any[] = [];
    let proposal: any = null;
    if (q.includes('bildirim') && q.includes('oluştur')) {
      const aid = uid('ai'); const tok = uid('tok');
      proposal = { action_id: aid, confirmation_token: tok, title: 'Kritik Stok Bildirimi', summary: 'Tüm kullanıcılara düşük stok uyarısı gönderilecektir.', tool_name: 'send_low_stock_notification' };
      reply = 'Bu işlem veri değişikliği içerdiği için onayınız bekleniyor.';
      anyT.aiLogs.unshift({ id: aid, action_type: 'WRITE_PROPOSAL', tool_name: 'send_low_stock_notification', status: 'PROPOSED', created_at: nowIso() });
    } else if (q.includes('stok') || q.includes('azal')) {
      const low = t.products.filter((p) => Number(p.total_on_hand) <= Number(p.min_stock) * 1.25);
      cards = [{ label: 'Riskli SKU', value: String(low.length), tone: 'amber' }];
      reply = `Kritik stok taraması: ${low.map((p) => `${p.sku} (${p.total_on_hand}/${p.min_stock})`).join(', ') || 'Tüm stoklar yeterli.'}`;
    } else if (q.includes('finans') || q.includes('rapor')) {
      const rev = t.invoices.filter((i) => i.invoice_type === 'SALES').reduce((s, i) => s + Number(i.grand_total), 0);
      const exp = t.invoices.filter((i) => i.invoice_type === 'PURCHASE').reduce((s, i) => s + Number(i.grand_total), 0);
      cards = [{ label: 'Gelir', value: `₺${rev.toLocaleString('tr-TR')}`, tone: 'green' }, { label: 'Gider', value: `₺${exp.toLocaleString('tr-TR')}`, tone: 'amber' }];
      reply = `Finansal özet: Gelir ₺${rev.toLocaleString('tr-TR')}, Gider ₺${exp.toLocaleString('tr-TR')}, Net ₺${(rev - exp).toLocaleString('tr-TR')}.`;
    } else if (q.includes('satış')) {
      cards = [{ label: 'Sipariş Adedi', value: String(t.salesOrders.length), tone: 'blue' }];
      reply = `Toplam ${t.salesOrders.length} satış siparişi kayıtlı.`;
    } else if (q.includes('onay')) {
      const pend = (anyT.approvalRequests || []).filter((a: any) => a.status === 'PENDING');
      cards = [{ label: 'Bekleyen Onay', value: String(pend.length), tone: 'amber' }];
      reply = `${pend.length} adet bekleyen onay talebiniz var.`;
    }
    saveDb(db);
    return { conversation_id: body.conversation_id || uid('conv'), reply, tool_calls: [], data_cards: cards, proposal } as T;
  }
  if (cleanPath.match(/^\/copilot\/actions\/[^/]+\/confirm$/) && method === 'POST') {
    const id = cleanPath.split('/')[3];
    const log = anyT.aiLogs.find((x: any) => x.id === id);
    if (log) { log.status = 'EXECUTED'; saveDb(db); }
    return { ok: true } as T;
  }
  if (cleanPath === '/copilot/actions' && method === 'GET') return anyT.aiLogs as T;
  if (cleanPath === '/copilot/providers' && method === 'GET') return anyT.aiProviders as T;
  if (cleanPath === '/copilot/providers' && method === 'POST') {
    const k = String(body.api_key || '');
    const p = { id: uid('prv'), provider: body.provider, model_name: body.model_name, key_last4: k.slice(-4) || '****', is_active: true };
    anyT.aiProviders = [p, ...anyT.aiProviders.filter((x: any) => x.provider !== p.provider)];
    saveDb(db);
    return p as T;
  }
  if (cleanPath === '/bi/dashboards' && method === 'GET') return anyT.biDashboards as T;
  if (cleanPath === '/bi/reports' && method === 'GET') return anyT.biReports as T;
  if (cleanPath === '/bi/reports' && method === 'POST') {
    const r = { id: uid('rep'), name: body.name, domain: body.domain, schedule_cron: body.schedule_cron || null, recipients: body.recipients || null, last_run_at: null };
    anyT.biReports.unshift(r);
    saveDb(db);
    return r as T;
  }
  if (cleanPath.startsWith('/bi/analytics') && method === 'GET') {
    return { domain: 'FINANCE', columns: ['invoice_no', 'type', 'party', 'total', 'status'], rows: t.invoices.slice(0, 10).map((i) => ({ invoice_no: i.invoice_no, type: i.invoice_type, party: i.party_name, total: i.grand_total, status: i.status })) } as T;
  }
  if (cleanPath.match(/^\/bi\/reports\/[^/]+\/run$/) && method === 'POST') {
    return { report_name: 'BI Raporu', result: { domain: 'FINANCE', columns: ['invoice_no', 'party', 'total'], rows: t.invoices.slice(0, 10).map((i) => ({ invoice_no: i.invoice_no, party: i.party_name, total: i.grand_total })) } } as T;
  }

  // Phase 4: Studio 2.0, Connect, Document Versioning & Industry Packs
  if (!anyT.studioModels) {
    anyT.studioModels = db.activeTenantSlug === 'uludag-otomotiv' ? [{ id: 'sm-1', model_key: 'x_kalip_bakim_karti', display_name: 'Kalıp Bakım Kartı', description: 'BOSB pres kalıbı takip modeli.', fields_schema: [{ key: 'x_kalip_kodu', label: 'Kalıp Kodu', type: 'TEXT' }, { key: 'x_vurus_sayisi', label: 'Vuruş', type: 'NUMBER' }], relations: [{ field: 'x_equipment_id', target_model: 'equipment', type: 'MANY_TO_ONE' }], conditional_rules: [], is_template: true }] : [];
  }
  if (!anyT.studioRecords) anyT.studioRecords = {};
  if (!anyT.studioPages) anyT.studioPages = [];
  if (!anyT.docVersions) anyT.docVersions = {};
  if (!anyT.installedPacks) anyT.installedPacks = [];
  if (!anyT.connInts) anyT.connInts = [{ id: 'ci-1', category: 'E_INVOICE', provider_code: 'GIB_EFATURA', display_name: 'GİB e-Fatura / e-Arşiv', auth_type: 'OAUTH2', secret_last4: '8812', status: 'CONFIGURED', health_status: 'HEALTHY', last_checked_at: nowIso() }];
  if (!anyT.connWhs) anyT.connWhs = [{ id: 'wh-1', name: 'OEM Sipariş Webhook', target_url: 'https://hooks.example.com/raptor-erp', events: ['sales.order.confirmed'], enabled: true }];
  if (!anyT.connDels) anyT.connDels = [];

  if (cleanPath === '/studio/models' && method === 'GET') return anyT.studioModels as T;
  if (cleanPath === '/studio/models' && method === 'POST') {
    const m = { id: uid('sm'), model_key: body.model_key, display_name: body.display_name, description: body.description || '', fields_schema: body.fields_schema || [], relations: body.relations || [], conditional_rules: [], is_template: false };
    anyT.studioModels.unshift(m); saveDb(db); return m as T;
  }
  if (cleanPath.match(/^\/studio\/models\/[^/]+\/records$/) && method === 'GET') return (anyT.studioRecords[cleanPath.split('/')[3]] || []) as T;
  if (cleanPath.match(/^\/studio\/models\/[^/]+\/records$/) && method === 'POST') {
    const mid = cleanPath.split('/')[3];
    const rec = { id: uid('sr'), model_id: mid, data: body.data || {}, created_at: nowIso() };
    anyT.studioRecords[mid] = [rec, ...(anyT.studioRecords[mid] || [])]; saveDb(db); return rec as T;
  }
  if (cleanPath === '/studio/pages' && method === 'GET') return anyT.studioPages as T;
  if (cleanPath === '/studio/pages' && method === 'POST') { const p = { id: uid('sp'), slug: body.slug, title: body.title, widgets: body.widgets || [] }; anyT.studioPages.unshift(p); saveDb(db); return p as T; }
  if (cleanPath === '/connect/catalog' && method === 'GET') return [
    { category: 'E_INVOICE', provider_code: 'GIB_EFATURA', display_name: 'GİB e-Fatura & e-Arşiv', auth_type: 'OAUTH2' },
    { category: 'BANKING', provider_code: 'OPEN_BANKING_TR', display_name: 'Açık Bankacılık & MT940', auth_type: 'OAUTH2' },
    { category: 'CARGO', provider_code: 'YURTICI_MNG_ARAS', display_name: 'Kargo & Lojistik', auth_type: 'API_KEY' },
    { category: 'ECOMMERCE', provider_code: 'TRENDYOL_HB', display_name: 'Pazaryeri & e-Ticaret', auth_type: 'API_KEY' },
    { category: 'PAYMENT', provider_code: 'IYZICO_PAYTR', display_name: 'Sanal POS & Ödeme', auth_type: 'API_KEY' },
    { category: 'EMAIL', provider_code: 'SMTP_SENDGRID', display_name: 'E-Posta (SMTP / API)', auth_type: 'API_KEY' },
    { category: 'WHATSAPP', provider_code: 'WHATSAPP_BUSINESS', display_name: 'WhatsApp Business', auth_type: 'OAUTH2' },
  ] as T;
  if (cleanPath === '/connect/integrations' && method === 'GET') return anyT.connInts as T;
  if (cleanPath.match(/^\/connect\/integrations\/[^/]+\/health$/) && method === 'POST') return anyT.connInts[0] as T;
  if (cleanPath === '/connect/webhooks' && method === 'GET') return anyT.connWhs as T;
  if (cleanPath === '/connect/webhooks' && method === 'POST') { const w = { id: uid('wh'), name: body.name, target_url: body.target_url, events: ['*'], enabled: true }; anyT.connWhs.unshift(w); saveDb(db); return w as T; }
  if (cleanPath.match(/^\/connect\/webhooks\/[^/]+\/test$/) && method === 'POST') { const d = { id: uid('dl'), webhook_id: cleanPath.split('/')[3], event_name: 'connect.webhook.test', status_code: 200, status: 'DELIVERED', attempts: 1, response_excerpt: 'HMAC signed', delivered_at: nowIso() }; anyT.connDels.unshift(d); saveDb(db); return d as T; }
  if (cleanPath === '/connect/deliveries' && method === 'GET') return anyT.connDels as T;
  if (cleanPath.match(/^\/connect\/deliveries\/[^/]+\/retry$/) && method === 'POST') { const d = anyT.connDels.find((x: any) => x.id === cleanPath.split('/')[3]); if (d) { d.attempts += 1; saveDb(db); } return d as T; }
  if (cleanPath.match(/^\/documents\/[^/]+\/versions$/) && method === 'GET') return (anyT.docVersions[cleanPath.split('/')[2]] || []) as T;
  if (cleanPath.match(/^\/documents\/[^/]+\/versions$/) && method === 'POST') {
    const did = cleanPath.split('/')[2];
    const list = anyT.docVersions[did] || [];
    const v = { id: uid('dv'), document_id: did, version_no: list.length + 1, sha256_checksum: uid('sha256') + uid('hash'), size_bytes: 1240, notes: body.notes || 'Revizyon', uploaded_by: t.user.email, created_at: nowIso() };
    anyT.docVersions[did] = [v, ...list]; saveDb(db); return v as T;
  }
  if (cleanPath === '/industry-packs' && method === 'GET') return [
    { code: 'AUTOMOTIVE_OSB', name: 'Otomotiv Yan Sanayi (IATF 16949)', zones: 'BOSB · NOSAB · Hasanağa', description: 'PPAP, kalıp vuruş limiti ve NCR akışı.', field_keys: ['x_oem_part_no', 'x_ppap_level'], workflow_name: 'IATF NCR Eskalasyonu', installed: anyT.installedPacks.includes('AUTOMOTIVE_OSB') },
    { code: 'TEXTILE_DOSAB', name: 'Tekstil & Boyahane', zones: 'DOSAB · Demirtaş', description: 'Boya lotu, GSM ve renk kodu.', field_keys: ['x_dye_lot', 'x_fabric_gsm'], workflow_name: 'Boya Parti Onayı', installed: anyT.installedPacks.includes('TEXTILE_DOSAB') },
    { code: 'MACHINERY_METAL', name: 'Makine & Metal İmalat', zones: 'Kayapa · Nilüfer OSB', description: 'Çelik kalitesi, kalınlık ve fire takibi.', field_keys: ['x_steel_grade', 'x_nesting_scrap_pct'], workflow_name: 'Sac Fire Kontrolü', installed: anyT.installedPacks.includes('MACHINERY_METAL') },
    { code: 'INEGOL_FURNITURE', name: 'İnegöl Mobilya', zones: 'İnegöl OSB', description: 'Ahşap finish ve bayi özel üretim.', field_keys: ['x_wood_finish', 'x_dealer_showroom'], workflow_name: 'Bayi Üretim Onayı', installed: anyT.installedPacks.includes('INEGOL_FURNITURE') },
    { code: 'GENERAL_TRADE', name: 'Genel Ticaret & Dış Ticaret', zones: 'Gemlik Liman · Global', description: 'GTİP kodu, Incoterm ve gümrük.', field_keys: ['x_hs_tariff_code', 'x_incoterm'], workflow_name: 'Gümrük Hazırlık', installed: anyT.installedPacks.includes('GENERAL_TRADE') },
  ] as T;
  if (cleanPath.match(/^\/industry-packs\/[^/]+\/install$/) && method === 'POST') {
    const code = cleanPath.split('/')[2];
    if (!anyT.installedPacks.includes(code)) anyT.installedPacks.push(code);
    saveDb(db); return { ok: true, pack_code: code } as T;
  }

  // Phase 5: Industrial Intelligence (MES, OEE, Predictive, Planning, Traceability)
  if (cleanPath === '/industrial/work-centers' && method === 'GET') {
    return (db.activeTenantSlug === 'uludag-otomotiv' ? [
      { id: 'wc-1', code: 'BOSB-PRES-01', name: '800T Hidrolik Pres Hattı', status: 'RUNNING', current_operator: 'Murat Yılmaz', target_qty: '450', produced_qty: '412', scrap_qty: '8' },
      { id: 'wc-2', code: 'BOSB-CNC-02', name: '5-Eksen CNC İşleme', status: 'RUNNING', current_operator: 'Kemal Aydın', target_qty: '340', produced_qty: '318', scrap_qty: '4' },
      { id: 'wc-3', code: 'BOSB-KAYNAK-03', name: 'Robotik Kaynak Hücresi', status: 'IDLE', current_operator: 'Hasan Demir', target_qty: '380', produced_qty: '295', scrap_qty: '11' },
    ] : []) as T;
  }
  if (cleanPath === '/industrial/oee' && method === 'GET') {
    return {
      factory: { availability_pct: 94.7, performance_pct: 89.2, quality_pct: 97.8, oee_pct: 82.6 },
      machines: [
        { code: 'BOSB-PRES-01', name: '800T Pres', downtime_min: 24, metrics: { availability_pct: 95.0, performance_pct: 92.1, quality_pct: 98.1, oee_pct: 85.8 } },
        { code: 'BOSB-CNC-02', name: '5-Eksen CNC', downtime_min: 18, metrics: { availability_pct: 96.3, performance_pct: 92.9, quality_pct: 98.8, oee_pct: 88.4 } },
        { code: 'BOSB-KAYNAK-03', name: 'Robotik Kaynak', downtime_min: 35, metrics: { availability_pct: 92.7, performance_pct: 82.6, quality_pct: 96.4, oee_pct: 73.8 } },
      ],
    } as T;
  }
  if (cleanPath === '/industrial/predictive' && method === 'GET') {
    if (!anyT.indSensors) anyT.indSensors = [
      { id: 'sn-1', equipment_name: 'BOSB-PRES-01', metric_name: 'vibration_mm_s', metric_value: '6.40', threshold_high: '8.00', risk_score: 68 },
      { id: 'sn-2', equipment_name: 'BOSB-CNC-02', metric_name: 'spindle_temp_c', metric_value: '58.20', threshold_high: '75.00', risk_score: 42 },
    ];
    return { total_cost: '19200', schedules: [], sensors: anyT.indSensors } as T;
  }
  if (cleanPath === '/industrial/sensors' && method === 'POST') {
    const val = Number(body.metric_value || 0); const th = Number(body.threshold_high || 1);
    const ratio = val / th; const risk = ratio >= 1.2 ? 98 : ratio >= 1 ? Math.min(98, 80 + Math.round(((ratio - 1) / 0.2) * 18)) : Math.round(ratio * 80);
    const sn = { id: uid('sn'), equipment_name: body.equipment_name, metric_name: body.metric_name, metric_value: String(val), threshold_high: String(th), risk_score: risk };
    anyT.indSensors = [sn, ...(anyT.indSensors || [])]; saveDb(db); return sn as T;
  }
  if (cleanPath === '/industrial/planning' && method === 'GET') {
    const schedules = [
      { id: 'ps-1', work_center_code: 'BOSB-PRES-01', work_order_no: 'WO-2026-401', product_name: 'Şasi Braketi', planned_qty: '450', load_pct: 96, status: 'IN_PROGRESS' },
      { id: 'ps-2', work_center_code: 'BOSB-CNC-02', work_order_no: 'WO-2026-402', product_name: 'Motor Gövdesi', planned_qty: '340', load_pct: 78, status: 'SCHEDULED' },
      { id: 'ps-3', work_center_code: 'BOSB-KAYNAK-03', work_order_no: 'WO-2026-403', product_name: 'Salıncak Kolu', planned_qty: '290', load_pct: 65, status: 'SCHEDULED' },
    ];
    return { schedules, bottleneck_count: 1, bottlenecks: [schedules[0]] } as T;
  }
  if (cleanPath.startsWith('/industrial/traceability/graph/') && method === 'GET') {
    return {
      upstream: [{ id: 't1', lot_code: 'RAW-ST37-2026A', lot_type: 'RAW_MATERIAL', entity_name: 'ST37 Sac Rulo', supplier_name: 'Karabük Yassı Çelik', qc_status: 'PASS' }],
      root: { id: 't2', lot_code: 'LOT-WO-401', lot_type: 'PRODUCTION_BATCH', entity_name: 'Şasi Ön Bağlantı Braketi', work_center: 'BOSB-PRES-01', operator_name: 'Murat Yılmaz', qc_status: 'PASS', qr_payload: 'RAPTOR://LOT/LOT-WO-401' },
      downstream: [
        { id: 't3', lot_code: 'WH-BOSB-ANA-401', lot_type: 'WAREHOUSE_STOCK', entity_name: 'BOSB Ana Raf A-12', warehouse_code: 'BOSB-ANA', qc_status: 'PASS' },
        { id: 't4', lot_code: 'SHP-MARMARA-901', lot_type: 'SHIPMENT', entity_name: 'Marmara OEM Sevkiyat', customer_name: 'Marmara OEM', qc_status: 'PASS' },
      ],
      qr_payload: 'RAPTOR://LOT/LOT-WO-401',
    } as T;
  }

  return [] as unknown as T;
}

export function demoDownloadFile(path: string, filename: string) {
  const db = loadDb();
  const t = db.tenants[db.activeTenantSlug] || db.tenants['uludag-otomotiv'];
  let content = '';
  let mime = 'text/csv;charset=utf-8';

  if (path.includes('/ubl-xml')) {
    const id = path.split('/')[3];
    const inv = t.invoices.find((i) => i.id === id) || t.invoices[0];
    content = buildUblXml(t.user.tenant_name, inv);
    mime = 'application/xml;charset=utf-8';
  } else if (path.includes('type=inventory')) {
    content = '\uFEFFSKU,Barcode,Name,Unit,Cost,Sale,OnHand\n' + t.products.map((p) => `${p.sku},${p.barcode || ''},"${p.name}",${p.unit},${p.cost_price},${p.sale_price},${p.total_on_hand}`).join('\n');
  } else if (path.includes('type=sales')) {
    content = '\uFEFFOrderNo,Customer,Date,Status,GrandTotal\n' + t.salesOrders.map((o) => `${o.order_no},"${o.customer_name}",${o.order_date},${o.status},${o.grand_total}`).join('\n');
  } else if (path.includes('/audit-logs/export')) {
    content = '\uFEFFtimestamp,actor_email,action,entity_type\n' + t.audits.map((a) => `"${a.created_at}","${a.actor_email || ''}","${a.action}","${a.entity_type}"`).join('\n');
  } else {
    content = '\uFEFFInvoiceNo,Type,Party,IssueDate,GrandTotal,Status\n' + t.invoices.map((i) => `${i.invoice_no},${i.invoice_type},"${i.party_name}",${i.issue_date},${i.grand_total},${i.status}`).join('\n');
  }

  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
