FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared-contracts/package.json packages/shared-contracts/
COPY services/transaction-service/package.json services/transaction-service/

RUN npm ci --workspace=@fintrack/shared-contracts --workspace=transaction-service --include-workspace-root=false

COPY packages/shared-contracts packages/shared-contracts
COPY services/transaction-service services/transaction-service

RUN npm run build --workspace=@fintrack/shared-contracts && npm run build --workspace=transaction-service

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

COPY --from=builder /app/package.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/shared-contracts/package.json ./packages/shared-contracts/
COPY --from=builder /app/packages/shared-contracts/dist ./packages/shared-contracts/dist
COPY --from=builder /app/services/transaction-service/package.json ./services/transaction-service/
COPY --from=builder /app/services/transaction-service/dist ./services/transaction-service/dist

USER node
EXPOSE 4002
CMD ["node", "services/transaction-service/dist/server.js"]
