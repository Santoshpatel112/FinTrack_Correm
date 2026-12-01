FROM node:22-alpine AS builder
WORKDIR /app

ARG NEXT_PUBLIC_API_GATEWAY_URL=http://localhost:4000
ENV NEXT_PUBLIC_API_GATEWAY_URL=$NEXT_PUBLIC_API_GATEWAY_URL

COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared-contracts/package.json packages/shared-contracts/
COPY frontend/package.json frontend/

RUN npm ci --workspace=@fintrack/shared-contracts --workspace=frontend --include-workspace-root=false

COPY packages/shared-contracts packages/shared-contracts
COPY frontend frontend

RUN npm run build --workspace=@fintrack/shared-contracts && npm run build --workspace=frontend

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000

COPY --from=builder /app/frontend/.next/standalone ./
COPY --from=builder /app/frontend/.next/static ./frontend/.next/static
COPY --from=builder /app/frontend/public ./frontend/public

USER node
EXPOSE 3000
CMD ["node", "frontend/server.js"]
