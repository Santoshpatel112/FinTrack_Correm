FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared-contracts/package.json packages/shared-contracts/
COPY gateway/package.json gateway/

RUN npm ci --workspace=@fintrack/shared-contracts --workspace=gateway --include-workspace-root=false

COPY packages/shared-contracts packages/shared-contracts
COPY gateway gateway
COPY docs/openapi.yaml docs/openapi.yaml

RUN npm run build --workspace=@fintrack/shared-contracts && npm run build --workspace=gateway

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

COPY --from=builder /app/package.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/shared-contracts/package.json ./packages/shared-contracts/
COPY --from=builder /app/packages/shared-contracts/dist ./packages/shared-contracts/dist
COPY --from=builder /app/gateway/package.json ./gateway/
COPY --from=builder /app/gateway/dist ./gateway/dist
COPY --from=builder /app/docs/openapi.yaml ./docs/openapi.yaml

USER node
EXPOSE 4000
CMD ["node", "gateway/dist/server.js"]
