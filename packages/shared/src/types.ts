export interface AuthUser {
  id: string;
  tenant_id: string;
  tenant_slug: string;
  tenant_name: string;
  industry_profile: string;
  is_demo: boolean;
  email: string;
  full_name: string;
  locale: string;
  is_super_admin: boolean;
  totp_enabled: boolean;
  roles: string[];
  permissions: string[];
}

export interface CompanySummary {
  id: string;
  code: string;
  legal_name: string;
  tax_number: string | null;
  osb_zone: string | null;
  currency: string;
}

export interface BranchSummary {
  id: string;
  company_id: string;
  code: string;
  name: string;
  city: string | null;
  district: string | null;
}

export interface ApiErrorBody {
  error: string;
  message: string;
  code?: string;
}
