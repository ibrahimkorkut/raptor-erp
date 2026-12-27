export interface TCodeEntry {
  code: string;
  route: string;
  labelTr: string;
  labelEn: string;
  module: string;
  keywords: string[];
}

/**
 * SAP-inspired T-Code Command Palette Catalog (⌘K / Ctrl+K)
 */
export const RAPTOR_TCODES: TCodeEntry[] = [
  { code: 'OV01', route: '/overview', labelTr: 'Genel Bakış & KPI Dashboard', labelEn: 'Overview & KPI Dashboard', module: 'overview', keywords: ['dashboard', 'kpi', 'home', 'ozet'] },
  { code: 'FI01', route: '/finance', labelTr: 'Finans, TDHP Hesap Planı & Yevmiye', labelEn: 'Finance, Chart of Accounts & Journal', module: 'finance', keywords: ['muhasebe', 'yevmiye', 'mizan', 'tdhp', 'accounting', 'ledger'] },
  { code: 'FI02', route: '/finance?tab=invoices', labelTr: 'e-Fatura & UBL-TR İşlemleri', labelEn: 'e-Invoices & UBL-TR XML', module: 'finance', keywords: ['fatura', 'ubl', 'gib', 'invoice', 'efatura'] },
  { code: 'SD01', route: '/sales', labelTr: 'Satış Siparişleri & Teklifler', labelEn: 'Sales Orders & Quotations', module: 'sales', keywords: ['satis', 'teklif', 'siparis', 'sales', 'order', 'quote'] },
  { code: 'SD02', route: '/sales?tab=customers', labelTr: 'Müşteri Kartları', labelEn: 'Customer Master Data', module: 'sales', keywords: ['musteri', 'cari', 'customer'] },
  { code: 'PO01', route: '/purchasing', labelTr: 'Satınalma Talepleri & Siparişler', labelEn: 'Purchase Requests & Orders', module: 'purchasing', keywords: ['satinalma', 'tedarik', 'po', 'purchasing'] },
  { code: 'PO02', route: '/purchasing?tab=suppliers', labelTr: 'Tedarikçi Kartları', labelEn: 'Supplier Master Data', module: 'purchasing', keywords: ['tedarikci', 'supplier', 'vendor'] },
  { code: 'MM01', route: '/inventory', labelTr: 'Ürün Kataloğu & Barkod', labelEn: 'Product Catalog & Barcodes', module: 'inventory', keywords: ['urun', 'stok', 'barkod', 'product', 'sku', 'material'] },
  { code: 'MM02', route: '/inventory?tab=warehouses', labelTr: 'Çoklu Depo & Transfer (WMS)', labelEn: 'Multi-Warehouse Stock & Transfer', module: 'inventory', keywords: ['depo', 'transfer', 'wms', 'warehouse'] },
  { code: 'PP01', route: '/manufacturing', labelTr: 'Üretim Emirleri & MRP/BOM (OSB)', labelEn: 'Work Orders & MRP/BOM (OSB)', module: 'manufacturing', keywords: ['uretim', 'bom', 'mrp', 'kalip', 'osb', 'manufacturing', 'production'] },
  { code: 'CRM01', route: '/crm', labelTr: 'CRM Satış Fırsatları (Kanban)', labelEn: 'CRM Opportunity Pipeline', module: 'crm', keywords: ['crm', 'lead', 'firsat', 'pipeline', 'kanban'] },
  { code: 'HR01', route: '/hr', labelTr: 'İnsan Kaynakları & Vardiya', labelEn: 'Human Resources & Shifts', module: 'hr', keywords: ['ik', 'personel', 'izin', 'bordro', 'hr', 'employee', 'leave'] },
  { code: 'RPT01', route: '/reports', labelTr: 'Raporlar & Excel/PDF Dışa Aktarım', labelEn: 'Reports & CSV/PDF Export', module: 'reports', keywords: ['rapor', 'excel', 'csv', 'pdf', 'analytics', 'report'] },
  { code: 'INT01', route: '/integrations', labelTr: 'TCMB Kur, RabbitMQ & API Anahtarları', labelEn: 'FX Sync, RabbitMQ & API Keys', module: 'integrations', keywords: ['tcmb', 'kur', 'rabbitmq', 'api', 'webhook', 'ubl'] },
  { code: 'ADM01', route: '/settings', labelTr: 'Ayarlar, RBAC & Bursa OSB Modülleri', labelEn: 'Settings, RBAC & OSB Module Store', module: 'settings', keywords: ['ayar', 'rbac', 'rol', 'yetki', 'audit', 'modul', 'settings', 'admin'] },
];
