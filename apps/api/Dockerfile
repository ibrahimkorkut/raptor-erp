# ============================================================================
# RAPTOR ERP — Rust Axum API Multi-Stage Production Dockerfile (~35 MB)
# ============================================================================
FROM rust:1-bookworm AS builder
WORKDIR /app

COPY Cargo.toml Cargo.lock* ./
COPY src ./src
COPY tests ./tests
COPY migrations ./migrations

RUN cargo build --release --bins

FROM debian:bookworm-slim AS runtime
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl && rm -rf /var/lib/apt/lists/*
RUN useradd -m -u 10001 raptor

WORKDIR /app
COPY --from=builder /app/target/release/raptor-api /usr/local/bin/raptor-api
COPY --from=builder /app/target/release/seed /usr/local/bin/raptor-seed
COPY --from=builder /app/migrations /app/migrations

USER raptor
EXPOSE 8080
HEALTHCHECK --interval=20s --timeout=5s --start-period=10s --retries=3 \
  CMD curl -fsS http://127.0.0.1:8080/api/v1/health || exit 1

CMD ["raptor-api"]
