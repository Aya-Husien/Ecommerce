# Ecommerce

An e-commerce REST API built with NestJS, PostgreSQL, TypeORM and Docker, with a separate inventory service in Java that speaks gRPC.

Customers register, browse products and place orders. Admins manage categories, products and the status of every order.

## Run it with Docker

You need Docker only.

```bash
cp .env.example .env
docker compose up -d --build
```

Replace `DB_PASSWORD`, `JWT_ACCESS_SECRET` and `INVENTORY_DB_PASSWORD` in `.env` before the first run. Compose starts the databases, applies the migrations and then starts the API and the inventory service.

| URL | What it is |
|---|---|
| http://localhost:3000/api/docs | Swagger documentation |
| http://localhost:3000/api/v1 | Base path of the API |
| http://localhost:3000/api/health/ready | Health check, including the database |

## Roles

| Who | Can do |
|---|---|
| Guest | Register, log in, read categories and products |
| Customer | Place orders and read their own orders |
| Admin | Manage categories and products, read every order, change the status of an order |

Every new account is a customer. To make an admin, register an account, open the database and change its role, then log in again:

```bash
docker compose exec postgres sh -c 'psql -U $POSTGRES_USER -d $POSTGRES_DB'
```

```sql
UPDATE users SET role = 'admin' WHERE email = 'admin@example.com';
```

## API conventions

- **Success:** `{ "data": ... }`, with `meta` on paginated lists.
- **Errors:** `{ "error": { "statusCode", "code", "message", "details", "requestId" } }`.
- **Authentication:** `Authorization: Bearer <access token>`. The access token lasts 15 minutes and is renewed with a refresh token that works once.
- **Rate limit:** login and change-password allow 5 attempts per account and 30 per IP address every 15 minutes, then answer `429`.
- **Order status:** `pending` → `confirmed` → `shipped` → `delivered`. An order can be `cancelled` until it is shipped.

## Development

You need Node.js 24 and Docker.

```bash
npm install
docker compose up -d postgres
npm run migration:run
npm run start:dev
```

| Command | What it does |
|---|---|
| `npm test` | Unit tests |
| `npm run test:e2e` | End-to-end tests, on a separate `<DB_NAME>_test` database |
| `npm run lint` | Lint |
| `npm run format` | Format the code |
| `npm run migration:run` | Apply new migrations |

## Structure

```
apps/api/src/
  auth/       Registration, login, tokens, roles and rate limit
  users/      User accounts
  products/   Categories, products and product images
  orders/     Orders, their status and its history
  health/     Liveness and readiness checks
  core/       Configuration, database, file storage and Swagger
libs/common/  Code shared between applications: errors, responses and logging
proto/        gRPC contracts shared between services
services/
  inventory/  Stock of every product, in Java with its own database
```
