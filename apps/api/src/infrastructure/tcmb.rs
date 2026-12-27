use quick_xml::events::Event;
use quick_xml::Reader;
use rust_decimal::Decimal;
use std::str::FromStr;

/// Fetches daily official forex selling rates from TCMB XML feed.
/// Returns pairs like ("USD", 38.4521), ("EUR", 41.8920).
pub async fn fetch_tcmb_rates(url: &str) -> Result<Vec<(String, Decimal)>, String> {
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(6))
        .build()
        .map_err(|e| e.to_string())?;

    let xml = client
        .get(url)
        .send()
        .await
        .map_err(|e| e.to_string())?
        .text()
        .await
        .map_err(|e| e.to_string())?;

    Ok(parse_tcmb_xml(&xml))
}

pub fn parse_tcmb_xml(xml: &str) -> Vec<(String, Decimal)> {
    let mut reader = Reader::from_str(xml);
    reader.config_mut().trim_text(true);
    let mut buf = Vec::new();
    let mut current_code: Option<String> = None;
    let mut in_forex_selling = false;
    let mut results = Vec::new();

    loop {
        match reader.read_event_into(&mut buf) {
            Ok(Event::Start(e)) => match e.name().as_ref() {
                b"Currency" => {
                    current_code = e
                        .attributes()
                        .flatten()
                        .find(|a| a.key.as_ref() == b"CurrencyCode")
                        .and_then(|a| String::from_utf8(a.value.to_vec()).ok());
                }
                b"ForexSelling" => {
                    in_forex_selling = true;
                }
                _ => {}
            },
            Ok(Event::Text(t)) if in_forex_selling => {
                if let (Some(code), Ok(val_str)) = (&current_code, t.unescape()) {
                    if matches!(code.as_str(), "USD" | "EUR" | "GBP") {
                        if let Ok(rate) = Decimal::from_str(val_str.trim()) {
                            results.push((code.clone(), rate));
                        }
                    }
                }
            }
            Ok(Event::End(e)) => match e.name().as_ref() {
                b"ForexSelling" => in_forex_selling = false,
                b"Currency" => current_code = None,
                _ => {}
            },
            Ok(Event::Eof) => break,
            Err(_) => break,
            _ => {}
        }
        buf.clear();
    }
    results
}
