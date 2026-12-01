FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared-contracts/package.json packages/shared-contracts/
COPY services/notification-service/package.json services/notification-service/

RUN npm ci --workspace=@fintrack/shared-contracts --workspace=notification-service --include-workspace-root=false

COPY packages/shared-contracts packages/shared-contracts
COPY services/notification-service services/notification-service

RUN npm run build --workspace=@fintrack/shared-contracts && npm run build --workspace=notification-service

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

COPY --from=builder /app/package.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/shared-contracts/package.json ./packages/shared-contracts/
COPY --from=builder /app/packages/shared-contracts/dist ./packages/shared-contracts/dist
COPY --from=builder /app/services/notification-service/package.json ./services/notification-service/
COPY --from=builder /app/services/notification-service/dist ./services/notification-service/dist

USER node
EXPOSE 4003
CMD ["node", "services/notification-service/dist/server.js"]
