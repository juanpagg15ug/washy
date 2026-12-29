# Etapa 1: Instalar dependencias y compilar la PWA (Expo Web)
FROM node:22-alpine AS builder

RUN corepack enable && corepack prepare pnpm@11.4.0 --activate

WORKDIR /app

COPY package.json pnpm-workspace.yaml pnpm-lock.yaml .npmrc ./
COPY packages/washy-core/package.json ./packages/washy-core/
COPY packages/washy-api/package.json ./packages/washy-api/
COPY packages/washy-ui/package.json ./packages/washy-ui/

RUN pnpm install --frozen-lockfile

COPY . .

RUN pnpm --filter washy-ui run build

# Etapa 2: Runtime Node (API privada + PostgreSQL + Google OAuth + PWA estática)
FROM node:22-alpine AS runner

RUN corepack enable && corepack prepare pnpm@11.4.0 --activate

WORKDIR /app

COPY package.json pnpm-workspace.yaml pnpm-lock.yaml .npmrc ./
COPY packages/washy-core/package.json ./packages/washy-core/
COPY packages/washy-api/package.json ./packages/washy-api/
COPY packages/washy-ui/package.json ./packages/washy-ui/

RUN pnpm install --frozen-lockfile --prod

COPY packages/washy-core ./packages/washy-core
COPY packages/washy-api ./packages/washy-api
COPY --from=builder /app/packages/washy-ui/dist ./packages/washy-ui/dist

ENV NODE_ENV=production
ENV PORT=8081
ENV WASHY_STATIC_DIR=/app/packages/washy-ui/dist

EXPOSE 8081

CMD ["pnpm", "--filter", "washy-api", "start"]
