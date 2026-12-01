FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared-contracts/package.json packages/shared-contracts/
COPY services/auth-service/package.json services/auth-service/

RUN npm ci --workspace=@fintrack/shared-contracts --workspace=auth-service --include-workspace-root=false

COPY packages/shared-contracts packages/shared-contracts
COPY services/auth-service services/auth-service

RUN npm run build --workspace=@fintrack/shared-contracts && npm run build --workspace=auth-service

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

COPY --from=builder /app/package.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/shared-contracts/package.json ./packages/shared-contracts/
COPY --from=builder /app/packages/shared-contracts/dist ./packages/shared-contracts/dist
COPY --from=builder /app/services/auth-service/package.json ./services/auth-service/
COPY --from=builder /app/services/auth-service/dist ./services/auth-service/dist

USER node
EXPOSE 4001
CMD ["node", "services/auth-service/dist/server.js"]
