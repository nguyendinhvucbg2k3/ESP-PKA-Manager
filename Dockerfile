# ============================================================================
# PHENIKAA ESPORTS CLUB (PEC) — PRODUCTION MULTI-STAGE DOCKERFILE (0Đ CLOUD)
# Deploy 1-Click lên Render.com Free / Koyeb Free từ GitHub ESP-PKA-Manager
# ============================================================================

# Stage 1: Build Vite React Frontend
FROM node:22-alpine AS frontend-builder
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm ci --no-audit --no-fund || npm install --no-audit --no-fund
COPY index.html tsconfig.json vite.config.ts tailwind.config.js postcss.config.js ./
COPY public ./public
COPY src ./src
RUN npm run build

# Stage 2: Build Rust Cloud Server (pec-server, NO desktop GTK/WebKit needed!)
FROM rust:1.85-bookworm AS rust-builder
WORKDIR /app/src-tauri
COPY src-tauri/Cargo.toml src-tauri/build.rs ./
COPY src-tauri/src ./src
RUN cargo build --release --no-default-features --bin pec-server

# Stage 3: Minimal Secure Runtime (~40MB)
FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=frontend-builder /app/dist /app/dist
COPY --from=rust-builder /app/src-tauri/target/release/pec-server /app/pec-server

ENV PORT=8080
ENV PEC_DATA_DIR=/app/data
EXPOSE 8080

CMD ["/app/pec-server"]
