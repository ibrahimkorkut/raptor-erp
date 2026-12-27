export interface TCodeEntry {
  code: string;
  route: string;
  labelTr: string;
  labelEn: string;
  module: string;
  keywords: string[];
}

/**
 * SAP & Odoo-inspired T-Code Command Palette Catalog (⌘K / Ctrl+K)
 */
export const RAPTOR_TCODES: TCodeEntry[] = [
  { code: 'APP01', route: '/apps', labelTr: 'Odoo Uygulama Başlatıcı (Tüm Modüller)', labelEn: 'Odoo App Launcher Grid', module: 'apps', keywords: ['app', 'apps', 'launcher', 'menu', 'odoo'] },
  { code: 'OV01', route: '/overview', labelTr: 'Genel Bakış & KPI Dashboard', labelEn: 'Overview & KPI Dashboard', module: 'overview', keywords: ['dashboard', 'kpi', 'home', 'ozet'] },
  { code: 'POS01', route: '/pos', labelTr: 'Satış Noktası (POS Terminal)', labelEn: 'Point of Sale (POS)', module: 'pos', keywords: ['pos', 'kasa', 'perakende', 'retail', 'fis', 'receipt'] },
  { code: 'PRJ01', route: '/projects', labelTr: 'Projeler, Görev Kanban & Zaman Çizelgesi', labelEn: 'Projects, Tasks & Timesheets', module: 'projects', keywords: ['proje', 'task', 'gorev', 'timesheet', 'zaman', 'kanban'] },
  { code: 'HLP01', route: '/helpdesk', labelTr: 'Yardım Masası & SLA Destek Talepleri', labelEn: 'Helpdesk & SLA Tickets', module: 'helpdesk', keywords: ['helpdesk', 'destek', 'ticket', 'sla', 'talep'] },
  { code: 'MNT01', route: '/maintenance', labelTr: 'Ekipman Bakım & Araç Filosu', labelEn: 'Maintenance & Fleet', module: 'maintenance', keywords: ['bakim', 'makine', 'ariza', 'filo', 'fleet', 'maintenance'] },
  { code: 'QLT01', route: '/quality', labelTr: 'Kalite Kontrol & IATF 16949 Uyarıları', labelEn: 'Quality Control & Alerts', module: 'quality', keywords: ['kalite', 'iatf', 'ncr', 'kontrol', 'quality'] },
  { code: 'DOC01', route: '/documents', labelTr: 'Dokümanlar & Elektronik İmza (E-Sign)', labelEn: 'Documents & E-Sign', module: 'documents', keywords: ['dokuman', 'belge', 'imza', 'sign', 'pdf', 'sozlesme'] },
  { code: 'STD01', route: '/settings?tab=studio', labelTr: 'Odoo Studio (Özel Alanlar & Otomasyon)', labelEn: 'Odoo Studio (Custom Fields & Rules)', module: 'studio', keywords: ['studio', 'custom', 'field', 'otomasyon', 'automation', 'nocode'] },
  { code: 'FI01', route: '/finance', labelTr: 'Finans, TDHP Hesap Planı & Yevmiye', labelEn: 'Finance, Chart of Accounts & Journal', module: 'finance', keywords: ['muhasebe', 'yevmiye', 'mizan', 'tdhp', 'accounting', 'ledger'] },
  { code: 'FI02', route: '/finance?tab=invoices', labelTr: 'e-Fatura & UBL-TR İşlemleri', labelEn: 'e-Invoices & UBL-TR XML', module: 'finance', keywords: ['fatura', 'ubl', 'gib', 'invoice', 'efatura'] },
  { code: 'SD01', route: '/sales', labelTr: 'Satış Siparişleri & Teklifler', labelEn: 'Sales Orders & Quotations', module: 'sales', keywords: ['satis', 'teklif', 'siparis', 'sales', 'order', 'quote'] },
  { code: 'PO01', route: '/purchasing', labelTr: 'Satınalma Talepleri & Siparişler', labelEn: 'Purchase Requests & Orders', module: 'purchasing', keywords: ['satinalma', 'tedarik', 'po', 'purchasing'] },
  { code: 'MM01', route: '/inventory', labelTr: 'Ürün Kataloğu & Barkod (WMS)', labelEn: 'Product Catalog & Barcodes', module: 'inventory', keywords: ['urun', 'stok', 'barkod', 'product', 'sku', 'material'] },
  { code: 'PP01', route: '/manufacturing', labelTr: 'Üretim Emirleri & MRP/BOM (OSB)', labelEn: 'Work Orders & MRP/BOM (OSB)', module: 'manufacturing', keywords: ['uretim', 'bom', 'mrp', 'kalip', 'osb', 'manufacturing'] },
  { code: 'CRM01', route: '/crm', labelTr: 'CRM Satış Fırsatları (Kanban)', labelEn: 'CRM Opportunity Pipeline', module: 'crm', keywords: ['crm', 'lead', 'firsat', 'pipeline', 'kanban'] },
  { code: 'HR01', route: '/hr', labelTr: 'İnsan Kaynakları & Vardiya', labelEn: 'Human Resources & Shifts', module: 'hr', keywords: ['ik', 'personel', 'izin', 'bordro', 'hr', 'employee', 'leave'] },
  { code: 'RPT01', route: '/reports', labelTr: 'Raporlar & Excel/PDF Dışa Aktarım', labelEn: 'Reports & CSV/PDF Export', module: 'reports', keywords: ['rapor', 'excel', 'csv', 'pdf', 'analytics', 'report'] },
  { code: 'INT01', route: '/integrations', labelTr: 'TCMB Kur, RabbitMQ & API Anahtarları', labelEn: 'FX Sync, RabbitMQ & API Keys', module: 'integrations', keywords: ['tcmb', 'kur', 'rabbitmq', 'api', 'webhook', 'ubl'] },
  { code: 'ADM01', route: '/settings', labelTr: 'Ayarlar, RBAC & Bursa OSB Modülleri', labelEn: 'Settings, RBAC & OSB Module Store', module: 'settings', keywords: ['ayar', 'rbac', 'rol', 'yetki', 'audit', 'modul', 'settings', 'admin'] },
];
