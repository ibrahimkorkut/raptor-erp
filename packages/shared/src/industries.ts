export type IndustryProfileCode =
  | 'AUTOMOTIVE_OSB'
  | 'TEXTILE_DOSAB'
  | 'MACHINERY_METAL'
  | 'INEGOL_FURNITURE'
  | 'GENERAL_TRADE';

export interface IndustryProfile {
  code: IndustryProfileCode;
  nameTr: string;
  nameEn: string;
  zones: string[];
  descriptionTr: string;
  descriptionEn: string;
  defaultModules: string[];
}

export const BURSA_INDUSTRY_PROFILES: IndustryProfile[] = [
  {
    code: 'AUTOMOTIVE_OSB',
    nameTr: 'Otomotiv Yan Sanayi (BOSB / NOSAB / Hasanağa)',
    nameEn: 'Automotive Tier-1/2 (BOSB / NOSAB / Hasanağa)',
    zones: ['BOSB', 'NOSAB', 'HOSAB', 'TOSB'],
    descriptionTr: 'IATF 16949 kalite odaklı seri/lot izlenebilirliği, kalıp & BOM yönetimi ve OEM sevkiyat akışı.',
    descriptionEn: 'Lot/serial traceability, mold & BOM management, and OEM Tier-1/2 dispatch workflows.',
    defaultModules: ['finance', 'sales', 'purchasing', 'inventory', 'crm', 'hr', 'reports', 'integrations', 'manufacturing'],
  },
  {
    code: 'TEXTILE_DOSAB',
    nameTr: 'Tekstil & Boyahane (DOSAB / Demirtaş)',
    nameEn: 'Textile & Dyeing (DOSAB / Demirtaş)',
    zones: ['DOSAB', 'Demirtaş OSB', 'Gürsu OSB'],
    descriptionTr: 'Renk/beden/kumaş varyantları, metraj/kg takibi, parti boya lotları ve ihracat faturaları.',
    descriptionEn: 'Fabric/color variants, meter/kg dual tracking, dye-lot traceability, and export invoicing.',
    defaultModules: ['finance', 'sales', 'purchasing', 'inventory', 'crm', 'hr', 'reports', 'integrations', 'manufacturing'],
  },
  {
    code: 'MACHINERY_METAL',
    nameTr: 'Makine & Metal İmalat (Kayapa / Nilüfer)',
    nameEn: 'Machinery & Metalwork (Kayapa / Nilüfer)',
    zones: ['Kayapa OSB', 'Nilüfer OSB', 'Minareliçavuş'],
    descriptionTr: 'Proje bazlı üretim emri, çok seviyeli ürün ağacı (BOM), hammadde sac/çubuk kesim firesi.',
    descriptionEn: 'Project-based work orders, multi-level BOMs, and raw sheet/bar scrap tracking.',
    defaultModules: ['finance', 'sales', 'purchasing', 'inventory', 'crm', 'hr', 'reports', 'integrations', 'manufacturing'],
  },
  {
    code: 'INEGOL_FURNITURE',
    nameTr: 'İnegöl Mobilya & Showroom',
    nameEn: 'İnegöl Furniture & Showroom',
    zones: ['İnegöl OSB', 'İnegöl Mobilya İhtisas'],
    descriptionTr: 'Takım/modül reçetesi, bayi ağı yönetimi, kumaş-ahşap opsiyonları ve sevkiyat planlama.',
    descriptionEn: 'Modular furniture BOMs, dealer/showroom orders, finish options, and dispatch scheduling.',
    defaultModules: ['finance', 'sales', 'purchasing', 'inventory', 'crm', 'hr', 'reports', 'integrations', 'manufacturing'],
  },
  {
    code: 'GENERAL_TRADE',
    nameTr: 'Genel Ticaret & Lojistik (Global)',
    nameEn: 'General Trade & Logistics (Global)',
    zones: ['Gemlik Liman Bölgesi', 'Bursa Merkez', 'Global'],
    descriptionTr: 'Üretim gerektirmeyen çoklu şirket/depo ticaret, toptan dağıtım, ihracat ve muhasebe.',
    descriptionEn: 'Multi-company wholesale trade, distribution, export, and accounting without manufacturing.',
    defaultModules: ['finance', 'sales', 'purchasing', 'inventory', 'crm', 'hr', 'reports', 'integrations'],
  },
];
