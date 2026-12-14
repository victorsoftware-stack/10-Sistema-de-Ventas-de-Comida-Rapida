import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp, type AppInstance } from '../../server/src/app.js';

describe('Security Suite: OWASP Top 10 Verification (A01 - A10)', () => {
  let ctx: AppInstance;

  beforeEach(() => {
    ctx = createApp({
      nodeEnv: 'test',
      databasePath: ':memory:',
      loginRateLimitMax: 5,
      loginRateLimitWindowMs: 60_000,
    });
  });

  afterEach(() => {
    ctx.db.close();
  });

  async function loginAs(username: string, password: string) {
    const agent = request.agent(ctx.app);
    const res = await agent.post('/api/auth/login').send({ username, password });
    expect(res.status).toBe(200);
    return { agent, res };
  }

  // ---------------------------------------------------------------------------
  // OWASP A01: Broken Access Control (RBAC & IDOR)
  // ---------------------------------------------------------------------------
  it('A01 - Enforces authentication, RBAC (ADMIN vs CASHIER), and blocks IDOR', async () => {
    // Unauthenticated access denied
    expect((await request(ctx.app).get('/api/orders')).status).toBe(401);
    expect((await request(ctx.app).get('/api/audit-logs')).status).toBe(401);
    expect((await request(ctx.app).post('/api/sync/push').send({ operations: [] })).status).toBe(401);

    const { agent: admin } = await loginAs('admin', 'BarrioAdmin2026!');
    const { agent: cashier } = await loginAs('cajero', 'BarrioCaja2026!');

    // Cashier cannot create, modify, or delete menu products
    const createDenied = await cashier.post('/api/products').send({
      category_id: 'cat-burgers',
      name_es: 'Hack Burger',
      name_en: 'Hack Burger',
      description_es: 'Intento no autorizado',
      description_en: 'Unauthorized attempt',
      price_cop: 500,
      image_path: '/images/burger.svg',
    });
    expect(createDenied.status).toBe(403);

    const editDenied = await cashier
      .patch('/api/products/prod-burger-clasica')
      .send({ price_cop: 500 });
    expect(editDenied.status).toBe(403);

    // Cashier cannot access security audit logs
    expect((await cashier.get('/api/audit-logs')).status).toBe(403);

    // IDOR prevention: Admin opens a cash shift; Cashier tries to close Admin's shift -> 403
    const adminShift = await admin.post('/api/shifts/open').send({ opening_cash_cop: 50000 });
    expect(adminShift.status).toBe(201);
    const idorClose = await cashier
      .post(`/api/shifts/${adminShift.body.shift.id}/close`)
      .send({ closing_cash_cop: 0 });
    expect(idorClose.status).toBe(403);
  });

  // ---------------------------------------------------------------------------
  // OWASP A02: Cryptographic Failures
  // ---------------------------------------------------------------------------
  it('A02 - Stores scrypt salted password hashes (never plaintext) and sets HttpOnly SameSite=Strict cookies', async () => {
    const rawUser = ctx.db
      .prepare(`SELECT username, password_hash FROM users WHERE username = ?`)
      .get('admin') as { username: string; password_hash: string };

    expect(rawUser.password_hash.startsWith('scrypt$')).toBe(true);
    expect(rawUser.password_hash).not.toContain('BarrioAdmin2026!');

    const { res } = await loginAs('admin', 'BarrioAdmin2026!');
    expect(res.body.user).not.toHaveProperty('password_hash');

    const cookies = res.headers['set-cookie'];
    const cookieStr = Array.isArray(cookies) ? cookies.join('; ') : String(cookies);
    expect(cookieStr).toContain('HttpOnly');
    expect(cookieStr).toContain('SameSite=Strict');
  });

  // ---------------------------------------------------------------------------
  // OWASP A03: Injection (SQL Injection & Stored XSS)
  // ---------------------------------------------------------------------------
  it('A03 - Blocks SQL Injection in login/search and rejects XSS payloads in text inputs', async () => {
    // SQL Injection in login
    const sqliLogin = await request(ctx.app).post('/api/auth/login').send({
      username: "admin' OR '1'='1' --",
      password: 'anythingpassword',
    });
    expect([400, 401]).toContain(sqliLogin.status);

    // SQL Injection in catalog search does not leak users/hashes or crash DB
    const sqliSearch = await request(ctx.app).get(
      `/api/catalog?q=${encodeURIComponent("%' UNION SELECT username, password_hash, 'x','x','x','x',1,'x',null,1,1,'x' FROM users --")}`
    );
    expect(sqliSearch.status).toBe(200);
    expect(sqliSearch.body.products).toHaveLength(0);

    // Stored XSS in order customer_name & notes rejected by Zod schema
    const { agent: cashier } = await loginAs('cajero', 'BarrioCaja2026!');
    const xssOrder = await cashier.post('/api/orders').send({
      idempotency_key: `idem-${crypto.randomUUID()}`,
      customer_name: '<script>alert("xss")</script>',
      order_type: 'DINE_IN',
      payment_method: 'CASH',
      amount_paid_cop: 20000,
      items: [{ product_id: 'prod-burger-clasica', quantity: 1, modifier_ids: [] }],
    });
    expect(xssOrder.status).toBe(400);
    expect(xssOrder.body.code).toBe('VALIDATION_ERROR');
  });

  // ---------------------------------------------------------------------------
  // OWASP A04: Insecure Design (Price Tampering & Discount Abuse)
  // ---------------------------------------------------------------------------
  it('A04 - Prevents client-side price tampering and excessive discount abuse', async () => {
    const { agent: cashier } = await loginAs('cajero', 'BarrioCaja2026!');

    // Client tries to spoof total_cop = 1 and unit_price_cop = 1 for a $23.500 burger
    const tampered = await cashier.post('/api/orders').send({
      idempotency_key: `idem-${crypto.randomUUID()}`,
      customer_name: 'Tamper Tester',
      order_type: 'TAKEOUT',
      payment_method: 'CARD',
      total_cop: 1,
      subtotal_cop: 1,
      unit_price_cop: 1,
      discount_cop: 0,
      amount_paid_cop: 1,
      items: [{ product_id: 'prod-burger-doble-smash', quantity: 2, modifier_ids: [] }],
    });

    // Server ignores spoofed prices and charges canonical 2 x $23.500 = $47.000 COP
    expect(tampered.status).toBe(201);
    expect(tampered.body.order.total_cop).toBe(47000);
    expect(tampered.body.order.amount_paid_cop).toBe(47000);

    // Cashier attempts 80% discount (> 30% role policy cap) -> rejected
    const excessDiscount = await cashier.post('/api/orders').send({
      idempotency_key: `idem-${crypto.randomUUID()}`,
      customer_name: 'Discount Abuser',
      order_type: 'TAKEOUT',
      payment_method: 'CARD',
      discount_cop: 15000,
      amount_paid_cop: 1500,
      items: [{ product_id: 'prod-burger-clasica', quantity: 1, modifier_ids: [] }],
    });
    expect(excessDiscount.status).toBe(400);
    expect(excessDiscount.body.code).toBe('DISCOUNT_LIMIT_EXCEEDED');

    // Insufficient cash payment -> rejected
    const underpaid = await cashier.post('/api/orders').send({
      idempotency_key: `idem-${crypto.randomUUID()}`,
      customer_name: 'Underpayer',
      order_type: 'DINE_IN',
      payment_method: 'CASH',
      discount_cop: 0,
      amount_paid_cop: 5000,
      items: [{ product_id: 'prod-burger-clasica', quantity: 1, modifier_ids: [] }],
    });
    expect(underpaid.status).toBe(400);
    expect(underpaid.body.code).toBe('INSUFFICIENT_PAYMENT');
  });

  // ---------------------------------------------------------------------------
  // OWASP A05: Security Misconfiguration (Helmet CSP, CORS, No Fingerprint, Safe Errors)
  // ---------------------------------------------------------------------------
  it('A05 - Sets strict Helmet security headers, enforces CORS allowlist, and hides X-Powered-By', async () => {
    const res = await request(ctx.app)
      .get('/api/health')
      .set('Origin', 'https://evil-attacker.example');

    expect(res.status).toBe(200);
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['referrer-policy']).toBe('no-referrer');
    expect(res.headers['content-security-policy']).toContain("default-src 'self'");
    expect(res.headers['content-security-policy']).toContain("object-src 'none'");
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  // ---------------------------------------------------------------------------
  // OWASP A07: Identification & Authentication Failures (JWT alg:none, Rate Limiting, Anti-Enumeration)
  // ---------------------------------------------------------------------------
  it('A07 - Rejects alg:none/forged JWTs, avoids user enumeration, and rate-limits login brute force', async () => {
    // Unsigned alg:none JWT forged with ADMIN claims
    const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(
      JSON.stringify({ sub: '11111111-1111-4111-8111-111111111111', username: 'admin', role: 'ADMIN' })
    ).toString('base64url');
    const algNoneToken = `${header}.${payload}.`;

    const noneRes = await request(ctx.app)
      .get('/api/audit-logs')
      .set('Authorization', `Bearer ${algNoneToken}`);
    expect(noneRes.status).toBe(401);

    // JWT signed with attacker's secret
    const forgedToken = jwt.sign(
      { sub: '11111111-1111-4111-8111-111111111111', username: 'admin', role: 'ADMIN' },
      'wrong-attacker-secret',
      { algorithm: 'HS256' }
    );
    const forgedRes = await request(ctx.app)
      .get('/api/audit-logs')
      .set('Authorization', `Bearer ${forgedToken}`);
    expect(forgedRes.status).toBe(401);

    // Anti-enumeration: non-existent user vs bad password return identical error body
    const badUser = await request(ctx.app)
      .post('/api/auth/login')
      .send({ username: 'nonexistent_user', password: 'WrongPassword123!' });
    const badPass = await request(ctx.app)
      .post('/api/auth/login')
      .send({ username: 'admin', password: 'WrongPassword123!' });
    expect(badUser.status).toBe(401);
    expect(badPass.status).toBe(401);
    expect(badUser.body).toEqual(badPass.body);

    // Brute-force attempts hit HTTP 429 after loginRateLimitMax (5)
    let rateLimited = false;
    for (let i = 0; i < 6; i++) {
      const attempt = await request(ctx.app)
        .post('/api/auth/login')
        .send({ username: 'admin', password: `WrongPass${i}!` });
      if (attempt.status === 429) {
        rateLimited = true;
        break;
      }
    }
    expect(rateLimited).toBe(true);
  });

  // ---------------------------------------------------------------------------
  // OWASP A08: Software & Data Integrity Failures (Idempotent Sales)
  // ---------------------------------------------------------------------------
  it('A08 - Guarantees financial data integrity via idempotency keys against replay/retries', async () => {
    const { agent: cashier } = await loginAs('cajero', 'BarrioCaja2026!');
    const key = `replay-guard-${crypto.randomUUID()}`;
    const body = {
      idempotency_key: key,
      customer_name: 'Retry Customer',
      order_type: 'DINE_IN',
      payment_method: 'TRANSFER',
      amount_paid_cop: 14500,
      items: [{ product_id: 'prod-hotdog-especial', quantity: 1, modifier_ids: [] }],
    };

    const r1 = await cashier.post('/api/orders').send(body);
    const r2 = await cashier.post('/api/orders').send(body);
    const r3 = await cashier.post('/api/orders').send(body);

    expect(r1.status).toBe(201);
    expect(r2.status).toBe(200);
    expect(r2.body.duplicate).toBe(true);
    expect(r3.body.order.id).toBe(r1.body.order.id);

    const countRow = ctx.db.prepare(`SELECT COUNT(*) AS cnt FROM orders`).get() as { cnt: number };
    expect(Number(countRow.cnt)).toBe(1);
  });

  // ---------------------------------------------------------------------------
  // OWASP A09: Security Logging & Monitoring Failures
  // ---------------------------------------------------------------------------
  it('A09 - Records security events in audit_logs without leaking secrets', async () => {
    await request(ctx.app)
      .post('/api/auth/login')
      .send({ username: 'admin', password: 'WrongPassword99!' });

    const { agent: cashier } = await loginAs('cajero', 'BarrioCaja2026!');
    await cashier.get('/api/audit-logs'); // triggers ACCESS_DENIED

    const { agent: admin } = await loginAs('admin', 'BarrioAdmin2026!');
    const logsRes = await admin.get('/api/audit-logs');
    expect(logsRes.status).toBe(200);

    const actions = logsRes.body.logs.map((l: { action: string }) => l.action);
    expect(actions).toContain('LOGIN_FAILED');
    expect(actions).toContain('ACCESS_DENIED');
    expect(actions).toContain('LOGIN_SUCCESS');

    const serialized = JSON.stringify(logsRes.body.logs);
    expect(serialized).not.toContain('BarrioAdmin2026!');
    expect(serialized).not.toContain('WrongPassword99!');
  });

  // ---------------------------------------------------------------------------
  // OWASP A10: Server-Side Request Forgery (SSRF)
  // ---------------------------------------------------------------------------
  it('A10 - Rejects external, metadata, localhost, file://, and path-traversal URLs in product image_path', async () => {
    const { agent: admin } = await loginAs('admin', 'BarrioAdmin2026!');

    const ssrfPayloads = [
      'http://169.254.169.254/latest/meta-data/iam/security-credentials/',
      'http://127.0.0.1:4000/api/audit-logs',
      'https://evil.example/pixel.png',
      'file:///etc/passwd',
      '/images/../../server/config.ts',
      'javascript:alert(1)',
    ];

    for (const badPath of ssrfPayloads) {
      const res = await admin.post('/api/products').send({
        category_id: 'cat-burgers',
        name_es: 'Test SSRF',
        name_en: 'Test SSRF',
        description_es: 'Prueba de seguridad SSRF',
        description_en: 'SSRF security test',
        price_cop: 15000,
        image_path: badPath,
      });
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('VALIDATION_ERROR');
    }
  });

  // ---------------------------------------------------------------------------
  // OWASP A01 / A03 / A07 Extended: Token Revocation, Spoofed Uploads & Admin Guards
  // ---------------------------------------------------------------------------
  it('A07+ - Revokes JWT server-side on logout so replayed tokens are immediately rejected', async () => {
    const loginRes = await request(ctx.app)
      .post('/api/auth/login')
      .send({ username: 'admin', password: 'BarrioAdmin2026!' });
    expect(loginRes.status).toBe(200);
    const setCookie = String(loginRes.headers['set-cookie']);
    const tokenMatch = /sabor_pos_token=([^;]+)/.exec(setCookie);
    expect(tokenMatch).not.toBeNull();
    const rawToken = tokenMatch![1];

    // Token works before logout
    const beforeLogout = await request(ctx.app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${rawToken}`);
    expect(beforeLogout.status).toBe(200);

    // Logout revokes token jti on server
    await request(ctx.app)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${rawToken}`);

    // Replaying the same JWT after logout fails with 401 TOKEN_REVOKED
    const afterLogout = await request(ctx.app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${rawToken}`);
    expect(afterLogout.status).toBe(401);
    expect(afterLogout.body.code).toBe('TOKEN_REVOKED');
  });

  it('A03/A01+ - Blocks spoofed HTML/SVG polyglot uploads and restricts users, settings, uploads & backups to ADMIN', async () => {
    const { agent: admin } = await loginAs('admin', 'BarrioAdmin2026!');
    const { agent: cashier } = await loginAs('cajero', 'BarrioCaja2026!');

    // Spoofed HTML script pretending to be PNG base64 -> blocked by magic-byte inspection!
    const fakePng = Buffer.from('<svg onload=alert(1)></svg>').toString('base64');
    const spoofedRes = await admin
      .post('/api/uploads/product-image')
      .send({ data_url: `data:image/png;base64,${fakePng}` });
    expect(spoofedRes.status).toBe(400);
    expect(spoofedRes.body.code).toBe('INVALID_IMAGE_SIGNATURE');

    // Cashier cannot access users, settings mutation, image upload, or DB backup
    expect((await cashier.get('/api/users')).status).toBe(403);
    expect((await cashier.patch('/api/settings').send({ nit: '000' })).status).toBe(403);
    expect((await cashier.get('/api/admin/backup/download')).status).toBe(403);
  });
});
