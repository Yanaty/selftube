# Двухстадийная сборка. Смысл: в рантайм-образ не должны попасть компилятор,
# dev-зависимости и исходники — они нужны только на сборке и весят больше, чем
# всё остальное вместе взятое.

# ---------- стадия 1: сборка ----------
FROM node:24-slim AS builder

# Нативный better-sqlite3 собирается из исходников, отсюда тулчейн.
RUN apt-get update && apt-get install -y --no-install-recommends \
      python3 make g++ openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package.json package-lock.json ./
# Схема и конфиг нужны до установки: postinstall запускает prisma generate, а без
# схемы он падает и вместе с собой роняет весь npm ci.
COPY prisma ./prisma
COPY prisma.config.mjs ./prisma.config.mjs
RUN npm ci

COPY . .

RUN npx prisma generate && npm run build

# Prisma CLI остаётся в dependencies для миграций при старте.
RUN npm prune --omit=dev

# ---------- стадия 2: рантайм ----------
FROM node:24-slim AS runner

# openssl нужен движкам Prisma; компилятор здесь уже не нужен.
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
ENV NODE_ENV=production
ENV PORT=8080

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/.next ./.next
COPY --from=builder /app/public ./public
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/scripts/create-account.mjs ./scripts/create-account.mjs
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/next.config.mjs ./next.config.mjs
COPY --from=builder /app/prisma.config.mjs ./prisma.config.mjs

EXPOSE 8080

# DATABASE_URL передаётся при запуске. Аккаунт создаётся отдельно через account:create.
CMD ["sh", "-c", "npx prisma migrate deploy && npx next start -p 8080"]
