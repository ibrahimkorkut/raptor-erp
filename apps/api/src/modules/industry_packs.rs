use axum::{
    extract::{Path, State},
    routing::{get, post},
    Json, Router,
};
use chrono::{DateTime, Utc};
use serde::Serialize;
use serde_json::json;
use sqlx::Row;

use crate::{
    error::{ApiError, ApiResult},
    infrastructure::db::{begin_tenant_tx, write_audit_diff},
    middleware::{auth::AuthContext, rbac::require_permission},
    state::AppState,
};

struct PackManifest {
    code: &'static str,
    name: &'static str,
    zones: &'static str,
    description: &'static str,
    fields: &'static [(&'static str, &'static str, &'static str, &'static str)], // (model, key, label, type)
    workflow_name: &'static str,
    workflow_event: &'static str,
}

const PACKS: &[PackManifest] = &[
    PackManifest {
        code: "AUTOMOTIVE_OSB",
        name: "Otomotiv Yan Sanayi Paketi (IATF 16949)",
        zones: "BOSB · NOSAB · Hasanağa",
        description: "PPAP/APQP alanları, kalıp vuruş limiti, OEM parça kodu ve NCR eskalasyon iş akışı.",
        fields: &[
            ("product", "x_oem_part_no", "OEM Parça No", "TEXT"),
            ("product", "x_ppap_level", "PPAP Seviyesi", "NUMBER"),
            ("product", "x_mold_shot_limit", "Kalıp Vuruş Limiti", "NUMBER"),
        ],
        workflow_name: "IATF NCR Kalite Eskalasyonu",
        workflow_event: "quality.check.failed",
    },
    PackManifest {
        code: "TEXTILE_DOSAB",
        name: "Tekstil & Boyahane Paketi",
        zones: "DOSAB · Demirtaş OSB · Gürsu",
        description: "Boya parti lotu, gramaj (GSM), renk kodu ve boya onay akışı.",
        fields: &[
            ("product", "x_dye_lot", "Boya Parti (Lot)", "TEXT"),
            ("product", "x_fabric_gsm", "Kumaş Gramajı (GSM)", "NUMBER"),
            ("product", "x_color_code", "Renk / Pantone Kodu", "TEXT"),
        ],
        workflow_name: "Boya Parti Kalite Onayı",
        workflow_event: "manufacturing.batch.completed",
    },
    PackManifest {
        code: "MACHINERY_METAL",
        name: "Makine & Metal İmalat Paketi",
        zones: "Kayapa OSB · Nilüfer OSB",
        description: "Çelik kalitesi, sac kalınlığı, kesim firesi (%) ve fire uyarı akışı.",
        fields: &[
            ("product", "x_steel_grade", "Çelik Kalitesi", "TEXT"),
            ("product", "x_sheet_thickness_mm", "Sac Kalınlığı (mm)", "NUMBER"),
            ("product", "x_nesting_scrap_pct", "Kesim Firesi (%)", "NUMBER"),
        ],
        workflow_name: "Sac Fire Kontrol Akışı",
        workflow_event: "manufacturing.scrap.exceeded",
    },
    PackManifest {
        code: "INEGOL_FURNITURE",
        name: "İnegöl Mobilya & Showroom Paketi",
        zones: "İnegöl OSB · Mobilya İhtisas",
        description: "Ahşap cila/kaplama, kumaş varyantı, bayi showroom ve özel üretim onayı.",
        fields: &[
            ("product", "x_wood_finish", "Ahşap / Lake Finish", "TEXT"),
            ("product", "x_fabric_variant", "Kumaş Varyantı", "TEXT"),
            ("sales_order", "x_dealer_showroom", "Bayi / Showroom", "TEXT"),
        ],
        workflow_name: "Bayi Özel Üretim Onayı",
        workflow_event: "sales.order.confirmed",
    },
    PackManifest {
        code: "GENERAL_TRADE",
        name: "Genel Ticaret & Dış Ticaret Paketi",
        zones: "Gemlik Liman · Bursa Merkez · Global",
        description: "GTİP gümrük kodu, Incoterm teslim şekli, gümrük müşaviri ve ihracat akışı.",
        fields: &[
            ("product", "x_hs_tariff_code", "GTİP Kodu", "TEXT"),
            ("sales_order", "x_incoterm", "Incoterm (FOB/CIF)", "TEXT"),
            ("sales_order", "x_customs_broker", "Gümrük Müşaviri", "TEXT"),
        ],
        workflow_name: "İhracat Gümrük Hazırlık Akışı",
        workflow_event: "sales.order.shipped",
    },
];

#[derive(Serialize)]
pub struct PackDto {
    pub code: &'static str,
    pub name: &'static str,
    pub zones: &'static str,
    pub description: &'static str,
    pub field_keys: Vec<&'static str>,
    pub workflow_name: &'static str,
    pub installed: bool,
    pub applied_at: Option<DateTime<Utc>>,
}

pub async fn list_packs(
    State(state): State<AppState>,
    auth: AuthContext,
) -> ApiResult<Json<Vec<PackDto>>> {
    require_permission(&auth, "packs.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let applied = sqlx::query("SELECT pack_code, applied_at FROM tenant_industry_packs")
        .fetch_all(&mut *tx)
        .await?;
    tx.commit().await?;

    let out = PACKS
        .iter()
        .map(|p| {
            let hit = applied
                .iter()
                .find(|r| r.get::<String, _>("pack_code") == p.code);
            PackDto {
                code: p.code,
                name: p.name,
                zones: p.zones,
                description: p.description,
                field_keys: p.fields.iter().map(|f| f.1).collect(),
                workflow_name: p.workflow_name,
                installed: hit.is_some(),
                applied_at: hit.map(|r| r.get("applied_at")),
            }
        })
        .collect();
    Ok(Json(out))
}

pub async fn install_pack(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(pack_code): Path<String>,
) -> ApiResult<Json<serde_json::Value>> {
    require_permission(&auth, "packs.install")?;
    let code = pack_code.trim().to_uppercase();
    let manifest = PACKS
        .iter()
        .find(|p| p.code == code)
        .ok_or_else(|| ApiError::NotFound("Industry pack not found".into()))?;

    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let mut fields_added = 0;
    for (model_name, field_key, label, field_type) in manifest.fields {
        let affected = sqlx::query(
            r#"
            INSERT INTO studio_custom_fields (tenant_id, model_name, field_key, label, field_type, required)
            VALUES ($1, $2, $3, $4, $5, FALSE)
            ON CONFLICT DO NOTHING
            "#,
        )
        .bind(auth.tenant_id)
        .bind(*model_name)
        .bind(*field_key)
        .bind(*label)
        .bind(*field_type)
        .execute(&mut *tx)
        .await?
        .rows_affected();
        fields_added += affected;
    }

    let wf_exists: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM workflow_definitions WHERE name = $1",
    )
    .bind(manifest.workflow_name)
    .fetch_one(&mut *tx)
    .await?;

    if wf_exists == 0 {
        sqlx::query(
            r#"
            INSERT INTO workflow_definitions (tenant_id, name, description, trigger_type, trigger_event, nodes, edges, enabled, is_template)
            VALUES ($1, $2, $3, 'EVENT', $4, $5, $6, TRUE, TRUE)
            "#,
        )
        .bind(auth.tenant_id)
        .bind(manifest.workflow_name)
        .bind(manifest.description)
        .bind(manifest.workflow_event)
        .bind(json!([
            { "id": "p1", "type": "TRIGGER", "label": manifest.workflow_event, "config": { "event": manifest.workflow_event } },
            { "id": "p2", "type": "ACTION", "label": manifest.workflow_name, "config": { "action": "NOTIFY", "title": manifest.workflow_name, "body": manifest.description } }
        ]))
        .bind(json!([{ "from": "p1", "to": "p2" }]))
        .execute(&mut *tx)
        .await?;
    }

    let summary = json!({ "fields_added": fields_added, "workflow": manifest.workflow_name });
    sqlx::query(
        r#"
        INSERT INTO tenant_industry_packs (tenant_id, pack_code, version, applied_summary)
        VALUES ($1, $2, '2.0', $3)
        ON CONFLICT (tenant_id, pack_code)
        DO UPDATE SET applied_at = NOW(), applied_summary = EXCLUDED.applied_summary
        "#,
    )
    .bind(auth.tenant_id)
    .bind(manifest.code)
    .bind(&summary)
    .execute(&mut *tx)
    .await?;

    write_audit_diff(
        &mut tx,
        auth.tenant_id,
        Some(auth.user_id),
        "packs.installed",
        "industry_pack",
        Some(manifest.code),
        summary.clone(),
        None,
        None,
        auth.ip_address.as_deref(),
        auth.user_agent.as_deref(),
    )
    .await?;

    tx.commit().await?;
    Ok(Json(json!({ "ok": true, "pack_code": manifest.code, "summary": summary })))
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/", get(list_packs))
        .route("/{pack_code}/install", post(install_pack))
}
