use chrono::NaiveDate;
use rust_decimal::Decimal;
use uuid::Uuid;

pub struct UblInvoiceData {
    pub ubl_uuid: Uuid,
    pub invoice_no: String,
    pub invoice_type: String,
    pub issue_date: NaiveDate,
    pub currency: String,
    pub supplier_name: String,
    pub supplier_tax_no: String,
    pub customer_name: String,
    pub customer_tax_no: String,
    pub subtotal: Decimal,
    pub tax_total: Decimal,
    pub grand_total: Decimal,
    pub notes: String,
}

fn xml_escape(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&apos;")
}

/// Generates a standards-aligned GİB UBL-TR 1.2 e-Invoice XML document.
pub fn generate_ubl_tr_xml(data: &UblInvoiceData) -> String {
    let type_code = match data.invoice_type.as_str() {
        "SALES_RETURN" | "PURCHASE_RETURN" => "IADE",
        _ => "SATIS",
    };

    format!(
        r#"<?xml version="1.0" encoding="UTF-8"?>
<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2"
         xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2"
         xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">
  <cbc:UBLVersionID>2.1</cbc:UBLVersionID>
  <cbc:CustomizationID>TR1.2</cbc:CustomizationID>
  <cbc:ProfileID>TICARIFATURA</cbc:ProfileID>
  <cbc:ID>{invoice_no}</cbc:ID>
  <cbc:CopyIndicator>false</cbc:CopyIndicator>
  <cbc:UUID>{uuid}</cbc:UUID>
  <cbc:IssueDate>{issue_date}</cbc:IssueDate>
  <cbc:InvoiceTypeCode>{type_code}</cbc:InvoiceTypeCode>
  <cbc:Note>{notes}</cbc:Note>
  <cbc:DocumentCurrencyCode>{currency}</cbc:DocumentCurrencyCode>
  <cbc:LineCountNumeric>1</cbc:LineCountNumeric>
  <cac:AccountingSupplierParty>
    <cac:Party>
      <cac:PartyIdentification>
        <cbc:ID schemeID="VKN">{supplier_tax_no}</cbc:ID>
      </cac:PartyIdentification>
      <cac:PartyName>
        <cbc:Name>{supplier_name}</cbc:Name>
      </cac:PartyName>
      <cac:PostalAddress>
        <cbc:CityName>Bursa</cbc:CityName>
        <cac:Country><cbc:Name>Türkiye</cbc:Name></cac:Country>
      </cac:PostalAddress>
    </cac:Party>
  </cac:AccountingSupplierParty>
  <cac:AccountingCustomerParty>
    <cac:Party>
      <cac:PartyIdentification>
        <cbc:ID schemeID="VKN">{customer_tax_no}</cbc:ID>
      </cac:PartyIdentification>
      <cac:PartyName>
        <cbc:Name>{customer_name}</cbc:Name>
      </cac:PartyName>
      <cac:PostalAddress>
        <cbc:CityName>Bursa</cbc:CityName>
        <cac:Country><cbc:Name>Türkiye</cbc:Name></cac:Country>
      </cac:PostalAddress>
    </cac:Party>
  </cac:AccountingCustomerParty>
  <cac:TaxTotal>
    <cbc:TaxAmount currencyID="{currency}">{tax_total:.2}</cbc:TaxAmount>
    <cac:TaxSubtotal>
      <cbc:TaxableAmount currencyID="{currency}">{subtotal:.2}</cbc:TaxableAmount>
      <cbc:TaxAmount currencyID="{currency}">{tax_total:.2}</cbc:TaxAmount>
      <cac:TaxCategory>
        <cac:TaxScheme>
          <cbc:Name>KDV</cbc:Name>
          <cbc:TaxTypeCode>0015</cbc:TaxTypeCode>
        </cac:TaxScheme>
      </cac:TaxCategory>
    </cac:TaxSubtotal>
  </cac:TaxTotal>
  <cac:LegalMonetaryTotal>
    <cbc:LineExtensionAmount currencyID="{currency}">{subtotal:.2}</cbc:LineExtensionAmount>
    <cbc:TaxExclusiveAmount currencyID="{currency}">{subtotal:.2}</cbc:TaxExclusiveAmount>
    <cbc:TaxInclusiveAmount currencyID="{currency}">{grand_total:.2}</cbc:TaxInclusiveAmount>
    <cbc:PayableAmount currencyID="{currency}">{grand_total:.2}</cbc:PayableAmount>
  </cac:LegalMonetaryTotal>
  <cac:InvoiceLine>
    <cbc:ID>1</cbc:ID>
    <cbc:InvoicedQuantity unitCode="C62">1</cbc:InvoicedQuantity>
    <cbc:LineExtensionAmount currencyID="{currency}">{subtotal:.2}</cbc:LineExtensionAmount>
    <cac:Item><cbc:Name>RAPTOR ERP Consolidated Line ({invoice_no})</cbc:Name></cac:Item>
    <cac:Price><cbc:PriceAmount currencyID="{currency}">{subtotal:.2}</cbc:PriceAmount></cac:Price>
  </cac:InvoiceLine>
</Invoice>"#,
        invoice_no = xml_escape(&data.invoice_no),
        uuid = data.ubl_uuid,
        issue_date = data.issue_date,
        type_code = type_code,
        notes = xml_escape(&data.notes),
        currency = xml_escape(&data.currency),
        supplier_tax_no = xml_escape(&data.supplier_tax_no),
        supplier_name = xml_escape(&data.supplier_name),
        customer_tax_no = xml_escape(&data.customer_tax_no),
        customer_name = xml_escape(&data.customer_name),
        subtotal = data.subtotal,
        tax_total = data.tax_total,
        grand_total = data.grand_total,
    )
}
