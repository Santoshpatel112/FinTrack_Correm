# FinTrack — Personal Finance & Expense Alert Microservices

FinTrack is a full-stack personal finance tracker built with a **TypeScript microservices architecture**, **Next.js App Router**, **Express.js**, **MongoDB (database-per-service)**, **Redis**, **RabbitMQ**, **Socket.IO**, **Prometheus/Grafana**, **Kubernetes/Helm**, **Docker**, and **GitHub Actions CI/CD**.

Users can register and sign in, record/edit/delete income and expense transactions in INR (`₹`), filter and paginate their ledger by month/type/category, view monthly income/expense/balance summaries cached in Redis, configure single-expense alert thresholds that deliver real-time WebSocket notifications over RabbitMQ + Socket.IO, and manage platform overview metrics on the Admin console (`/admin`).

---

## Architecture

```mermaid
flowchart LR
  FE["Next.js Frontend<br/>Dashboard · /admin<br/>Port 3000"] -->|HTTP & WebSocket| GW["API Gateway<br/>JWT · RBAC · Rate Limit · Circuit Breaker<br/>Port 4000"]

  GW -->|/api/auth/*| AUTH["Auth Service<br/>Register · Login · RBAC<br/>Port 4001"]
  GW -->|/api/transactions/*| TX["Transaction Service<br/>CRUD · Redis Summary Cache<br/>Port 4002"]
  GW -->|/api/notifications/* & /socket.io| NOTIF["Notification Service<br/>Alerts · Socket.IO Rooms<br/>Port 4003"]

  AUTH --> DB1[("MongoDB<br/>fintrack_users")]
  TX --> DB2[("MongoDB<br/>fintrack_transactions")]
  TX --> REDIS[("Redis<br/>Summary Cache")]
  NOTIF --> DB3[("MongoDB<br/>fintrack_notifications")]

  TX -->|expense.created| RMQ[["RabbitMQ<br/>fintrack.events + DLX/DLQ"]]
  RMQ -->|notification.expense.created| NOTIF

  PROM["Prometheus :9090"] -->|/metrics| GW & AUTH & TX & NOTIF & RMQ
  GRAF["Grafana :3001"] --> PROM
```

### Key Architectural Boundaries

- **Single Public Entry Point**: The Next.js frontend communicates exclusively with the API Gateway (`NEXT_PUBLIC_API_GATEWAY_URL`) over HTTP and `/socket.io`.
- **Database Ownership**: Every microservice owns its own isolated MongoDB database (`fintrack_users`, `fintrack_transactions`, `fintrack_notifications`). Cross-service aggregation (`GET /api/admin/overview`) happens over HTTP at the API Gateway.
- **Trusted Identity & Role Propagation**: The API Gateway verifies Bearer JWTs, strips client-supplied `x-user-id`, `x-user-email`, `x-user-role`, and `x-internal-token` headers, and forwards verified identity headers + `x-request-id`.
- **Resilient Inter-Service Calls**: Server-to-server HTTP requests in the Gateway (`gateway/src/utils/resilient-http.ts`) enforce per-attempt timeouts, bounded retries with exponential backoff + full jitter (restricted to idempotent methods), and per-service circuit breakers (`CLOSED` / `OPEN` / `HALF_OPEN`).
- **Cache-Aside Monthly Summaries**: `transaction-service` caches per-user monthly aggregations in Redis under `fintrack:summary:<userId>:<month>`, invalidates affected months on create/update/delete, and falls back directly to MongoDB if Redis is unavailable.
- **RabbitMQ + Socket.IO Notifications**: `transaction-service` publishes `expense.created` to RabbitMQ; `notification-service` persists threshold alerts idempotently and pushes them to the user's authenticated Socket.IO room.

---

## Services & Ports

| Unit | Path | Port | Backing Store | Responsibilities |
| :--- | :--- | :--- | :--- | :--- |
| **Frontend** | `frontend/` | `3000` | None | Next.js App Router, Tailwind CSS, React Hook Form + Zod, Recharts, Socket.IO bell, `/admin` dashboard |
| **API Gateway** | `gateway/` | `4000` | None | Routing, JWT/RBAC verification, `/socket.io` WebSocket proxy, rate limiting, circuit breaker, Swagger UI (`/api/docs`) |
| **Auth Service** | `services/auth-service/` | `4001` | `fintrack_users` | Registration, login, bcrypt hashing, JWT access + rotating refresh tokens, `USER`/`ADMIN` directory |
| **Transaction Service** | `services/transaction-service/` | `4002` | `fintrack_transactions` + Redis | CRUD, ownership guards, pagination, Redis-cached monthly summary, RabbitMQ producer |
| **Notification Service** | `services/notification-service/` | `4003` | `fintrack_notifications` | RabbitMQ consumer + DLQ, idempotent `eventId` tracking, Socket.IO user rooms, threshold preferences |
| **Shared Contracts** | `packages/shared-contracts/` | — | — | Shared Zod schemas, TypeScript types, Socket.IO & RabbitMQ event contracts, API error/health contracts |
| **Monitoring** | `infra/monitoring/` | `9090` / `3001` | Prometheus TSDB | Prometheus scrape config, Redis exporter, provisioned Grafana `fintrack-overview` dashboard |

---

## Message Broker Choice: RabbitMQ

FinTrack uses **RabbitMQ** (`amqplib` + CloudAMQP in production) over Redis Pub/Sub or Kafka because:

1. **Delivery Guarantees & Dead-Lettering**: Unlike fire-and-forget Redis Pub/Sub, RabbitMQ provides durable topic exchanges (`fintrack.events`), persistent messages, explicit consumer acknowledgements (`ack`/`nack`), a TTL-based retry queue (`notification.expense.created.retry`), and a Dead-Letter Queue (`notification.expense.created.dlq`) so failed notifications are never silently dropped.
2. **Operational Simplicity**: Compared to Kafka, RabbitMQ requires far less memory and operational overhead on free-tier hosting (CloudAMQP Little Lemur free tier or a single container in `docker-compose.yml`), while remaining clean to scale with consumer prefetch.
3. **Idempotent Consumption**: `notification-service` persists processed `eventId` records in a unique-indexed collection, safely handling at-least-once redeliveries without creating duplicate alerts.

---

## Local Setup

### Option 1: Full Stack with Docker Compose (Recommended)

1. Copy the environment template:
   ```bash
   cp .env.example .env
   ```
2. Start MongoDB, RabbitMQ, all 4 backend services, and the Next.js frontend:
   ```bash
   docker compose up --build
   ```
3. Seed the demo account (with 3 months of sample INR income/expenses and threshold alerts):
   ```bash
   npm run seed
   ```
4. Open the application and observability tools:
   - **Frontend**: `http://localhost:3000` (`http://localhost:3000/admin` for ADMIN accounts)
   - **API Gateway Health & Swagger Docs**: `http://localhost:4000/health` and `http://localhost:4000/api/docs`
   - **Prometheus**: `http://localhost:9090/targets`
   - **Grafana**: `http://localhost:3001` (default local credentials: `admin` / `admin`)
   - **RabbitMQ Management UI**: `http://localhost:15672` (`fintrack` / `fintrack_local_pass` in Compose)

### Option 2: Local Workspace Development (Without Docker for App Processes)

1. Ensure MongoDB (`localhost:27017`) and RabbitMQ (`localhost:5672`) are running locally (or point `.env` to MongoDB Atlas + CloudAMQP).
2. Install workspace dependencies and build shared contracts:
   ```bash
   npm install
   npm run build:contracts
   ```
3. Run unit tests, end-to-end tests, lint, and typechecks across the monorepo:
   ```bash
   npm run lint
   npm run typecheck
   npm test
   npm run test:e2e
   ```
4. Start each service in separate terminals (or via a process manager):
   ```bash
   npm run dev --workspace=auth-service
   npm run dev --workspace=transaction-service
   npm run dev --workspace=notification-service
   npm run dev --workspace=gateway
   npm run dev --workspace=frontend
   ```

---

## Demo Account

After running `npm run seed` against your local or deployed API Gateway (`GATEWAY_URL=https://your-gateway-url npm run seed`):

- **Email**: `demo@fintrack.in`
- **Password**: `DemoUser@123`
- **Default Expense Alert Threshold**: `₹10,000` (sample transactions span 3 months and include single expenses above ₹10,000 so alerts appear immediately).

---

## Environment Variables

All configuration is loaded from environment variables (see [`.env.example`](.env.example)). Never commit `.env` or real secrets.

| Variable | Description | Example |
| :--- | :--- | :--- |
| `NODE_ENV` | Runtime mode (`development` \| `test` \| `production`) | `development` |
| `LOG_LEVEL` | Pino log level | `info` |
| `GATEWAY_PORT` | Port for API Gateway | `4000` |
| `AUTH_SERVICE_PORT` | Port for Auth Service | `4001` |
| `TRANSACTION_SERVICE_PORT` | Port for Transaction Service | `4002` |
| `NOTIFICATION_SERVICE_PORT` | Port for Notification Service | `4003` |
| `JWT_ACCESS_SECRET` | Signing secret for short-lived access JWTs (min 16 chars) | `replace-with-strong-32-char-access-secret` |
| `JWT_REFRESH_SECRET` | Signing secret for refresh JWTs (min 16 chars) | `replace-with-strong-32-char-refresh-secret` |
| `JWT_ACCESS_EXPIRES_IN` | Access token TTL | `15m` |
| `JWT_REFRESH_EXPIRES_IN` | Refresh token TTL | `7d` |
| `BCRYPT_SALT_ROUNDS` | Bcrypt work factor | `10` |
| `INTERNAL_SERVICE_TOKEN` | Shared header secret between Gateway and services | `replace-with-internal-gateway-token` |
| `AUTH_MONGO_URI` | MongoDB connection string for `fintrack_users` | `mongodb://localhost:27017/fintrack_users` |
| `TRANSACTION_MONGO_URI` | MongoDB connection string for `fintrack_transactions` | `mongodb://localhost:27017/fintrack_transactions` |
| `NOTIFICATION_MONGO_URI` | MongoDB connection string for `fintrack_notifications` | `mongodb://localhost:27017/fintrack_notifications` |
| `RABBITMQ_USER` | Local Docker Compose RabbitMQ username | `fintrack` |
| `RABBITMQ_PASSWORD` | Local Docker Compose RabbitMQ password | `fintrack_local_pass` |
| `RABBITMQ_URL` | AMQP URI for RabbitMQ / CloudAMQP | `amqp://guest:guest@localhost:5672` |
| `REDIS_URL` | Optional Redis URI for summary caching | `redis://localhost:6379` |
| `SUMMARY_CACHE_TTL_SECONDS` | Monthly summary cache TTL (seconds) | `300` |
| `AUTH_SERVICE_URL` | Downstream Auth Service URL used by Gateway | `http://localhost:4001` |
| `TRANSACTION_SERVICE_URL` | Downstream Transaction Service URL used by Gateway | `http://localhost:4002` |
| `NOTIFICATION_SERVICE_URL` | Downstream Notification Service URL used by Gateway | `http://localhost:4003` |
| `CORS_ORIGIN` | Allowed frontend origin(s) on API Gateway | `http://localhost:3000` |
| `RATE_LIMIT_WINDOW_MS` | Gateway rate-limit window (ms) | `900000` |
| `RATE_LIMIT_MAX_REQUESTS` | Max requests per window per IP | `300` |
| `DEFAULT_EXPENSE_THRESHOLD` | Default single-expense alert threshold (INR) | `10000` |
| `ADMIN_BOOTSTRAP_EMAIL` | Optional email for startup `ADMIN` upsert | `admin@fintrack.in` |
| `ADMIN_BOOTSTRAP_PASSWORD` | Optional password for startup `ADMIN` upsert | — |
| `NEXT_PUBLIC_API_GATEWAY_URL` | Public Gateway URL consumed by Next.js frontend | `http://localhost:4000` |

---

## Monitoring & Observability

Each backend service exposes `/health` (dependency connectivity for MongoDB, RabbitMQ, Redis, and Gateway circuit breakers) and Prometheus-format metrics at `GET /metrics`:

- `fintrack_service_up`: Readiness status (`1` = healthy, `0` = degraded) per service
- `fintrack_dependency_up`: Live connectivity gauges for `mongodb`, `rabbitmq`, and `redis`
- `fintrack_http_requests_total` & `fintrack_http_errors_total`: Request volume and 4xx/5xx error rates by service, method, normalized route, and status code
- `fintrack_http_request_duration_seconds`: Latency histogram for P95/P99 tracking

In `docker-compose.yml`, Prometheus (`:9090`) scrapes `gateway`, `auth-service`, `transaction-service`, `notification-service`, RabbitMQ (`:15692`), and Redis Exporter (`:9121`), and Grafana (`:3001`) auto-provisions the `FinTrack Microservices & Infrastructure Overview` dashboard from `infra/monitoring/`.

---

## Kubernetes Deployment

Raw Kubernetes manifests (`infra/k8s/`) and a Helm chart (`infra/helm/fintrack/`) are included with non-public `ClusterIP` isolation for databases, Redis, and RabbitMQ, liveness/readiness probes, resource requests/limits, Horizontal Pod Autoscaling, and an Ingress exposing only `/` (`frontend`) and `/api`, `/socket.io`, `/health` (`gateway`). See [`infra/k8s/README.md`](infra/k8s/README.md) for Minikube/Helm instructions.

---

## API Documentation

- **OpenAPI Spec**: [`docs/openapi.yaml`](docs/openapi.yaml)
- **Interactive Swagger UI**: Served directly by the API Gateway at `GET /api/docs` (and raw JSON at `GET /api/docs.json`).

---

## CI/CD Pipeline & Deployment

### GitHub Actions (`.github/workflows/ci-cd.yml`)

On every push and pull request to `main` or `develop`, the workflow runs:

1. **Matrix CI (`ci`)**: Installs dependencies, builds `@fintrack/shared-contracts`, lints, typechecks, runs Jest unit/integration suites (`45` backend tests), builds production bundles, and pushes multi-stage Docker images to `ghcr.io` on pushes (`staging` tag for `develop`, `latest` + commit SHA for `main`).
2. **Playwright E2E (`e2e`)**: Spins up an isolated Docker Compose stack with deterministic test credentials and verifies all 10 end-to-end Chromium journeys (`npm run test:e2e`).
3. **Staging Auto-Deploy (`deploy_staging`)**: Runs on pushes to `develop` or `main` against the GitHub `staging` environment using `.github/scripts/deploy-env.sh` and verifies gateway `/health`.
4. **Production Deploy (`deploy_production`)**: Runs on pushes to `main` under the protected GitHub `production` environment (supporting required reviewers) and verifies production `/health`.

### Hosting Architecture & Cold-Start Behavior

- **Frontend**: Vercel (`frontend/vercel.json`, connected to GitHub with `NEXT_PUBLIC_API_GATEWAY_URL` set to the public Gateway URL)
- **Gateway & Microservices**: Render (via `render.yaml` Blueprint) or Railway using each service's `Dockerfile`
- **Database**: MongoDB Atlas (three separate database names on the cluster: `fintrack_users`, `fintrack_transactions`, `fintrack_notifications`)
- **Message Broker**: CloudAMQP (`amqps://...`)
- **Cold-Start Note**: On Render's free tier, services spin down after 15 minutes of inactivity. The first request after idle may take **30–50 seconds** to wake the API Gateway and downstream service containers.

---

## Architecture Trade-offs

- **Refresh Token Storage**: Refresh tokens are stored in `localStorage` on the client alongside short-lived access tokens so cross-origin deployment between Vercel (`*.vercel.app`) and Render (`*.onrender.com`) works without third-party cookie restrictions. In a custom same-domain deployment, `httpOnly`, `Secure`, `SameSite=Lax` cookies would harden XSS protection further.
- **Socket.IO Single-Instance Adapter**: `notification-service` uses the built-in in-memory Socket.IO adapter behind the Gateway proxy. Scaling `notification-service` horizontally across multiple pods in Kubernetes would pair naturally with `@socket.io/redis-adapter` using the existing Redis instance.
- **HTTP Circuit Breaking Scope**: Programmatic Gateway calls (`gateway/src/routes/admin.routes.ts`) use bounded retries and per-service circuit breakers (`gateway/src/utils/resilient-http.ts`), whereas streaming proxy routes (`http-proxy-middleware`) enforce proxy timeouts and pass HTTP/WebSocket frames directly without buffering bodies.

---

## AI Usage Policy Disclosure

In accordance with the assignment's AI usage policy:

- **Tools Used**: Antigravity IDE coding assistant (Gemini) was used for architectural planning, scaffolding TypeScript/Express/Next.js boilerplate, writing Zod contract schemas, authoring Jest + Supertest test cases, and generating Docker/CI configuration files.
- **Verification & Ownership**: All service boundaries, API contracts, refresh token rotation & reuse detection logic, MongoDB aggregation month boundaries, RabbitMQ DLQ/idempotency handling, and frontend components were reviewed, tested locally (`npm test`, `npm run lint`, `npm run typecheck`, `npm run build`), and verified line by line.
