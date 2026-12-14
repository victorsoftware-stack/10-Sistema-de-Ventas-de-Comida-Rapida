# 🍔 Sabor de Barrio POS · Comidas Rápidas (Suite Completa Offline-First → Online)

Sistema completo de **Punto de Venta (POS)**, **Menú Digital QR Público**, **Inventario de Insumos**, **CRM de Domicilios** y **Estudio Generador de Flyers PNG para Redes Sociales y WhatsApp**, diseñado para negocios de comidas rápidas de barrio en **Pesos Colombianos (COP)**.

## ✨ Características Principales

- **Fotografías Reales Apetitosas + Subida Segura de Fotos**: 11 fotografías comerciales reales locales (`client/public/images/*.jpg`) empaquetadas para uso **100% offline**, además de carga de fotos propias del local desde el panel Admin con validación de firma binaria (*magic bytes* PNG/JPG/WebP anti-malware/XSS).
- **Menú Variado de Barrio (24 productos en 6 categorías)**: Hamburguesas, Perros Calientes, Salchipapas/Alitas, Combos del Barrio, Bebidas/Malteadas y Postres/Antojos.
- **Interfaz Apetitosa, Tipografía Informal, Día/Noche y ES/EN**: Fuentes locales (`Fredoka` + `Nunito`), temas Día y Noche sin parpadeo y soporte bilingüe completo Español / Inglés en UI, catálogo, recibos y flyers.
- **Moneda Colombiana (`COP`) + QR Nequi/Daviplata + DIAN POS**: Precios en pesos enteros, billetes rápidos colombianos (`$2.000` a `$100.000`), QR dinámico de pago Nequi/Daviplata en caja, resolución DIAN POS con código CUDS en recibos e **impresión térmica ESC/POS 58mm/80mm** (vía Web Serial API o descarga `.escpos.bin`).
- **Arquitectura Offline-First → Online**:
  - **IndexedDB (Dexie v2)** + **PWA Service Worker (`sw.js` v2)** con caché de todas las fotografías reales.
  - Cola persistente `syncOutbox` idempotente para **ventas, estados de cocina, apertura/cierre de turno y egresos de caja**, con botones de **Reintentar / Descartar** ante conflictos y simulador Offline integrado.
- **Inventario de Insumos y Recetas**: Descuento automático de pan, carne, salchichas, papas, queso, tocineta, bebidas y postres por cada venta, restauración automática al cancelar y alertas de *Stock Bajo / Agotado*.
- **Caja Diaria, Egresos, Arqueo y Reportes Excel/PDF**: Registro de gastos menores desde caja (insumos, domiciliarios, servicios), arqueo con cálculo exacto de **sobrante/faltante**, exportación **CSV/Excel** (con defensa contra *CSV Formula Injection*) y vista imprimible PDF.
- **CRM de Clientes Frecuentes y Despacho de Domicilios**: Directorio de vecinos con dirección/barrio/tarifa de domicilio, asignación de domiciliario en tablero de cocina y aviso directo por WhatsApp (*"Tu pedido va en camino"*).
- **Menú Digital Público QR (`/menu`)**: Portal público sin login para mesas o WhatsApp donde el cliente ve fotos reales y envía pedidos directo al tablero de cocina o por WhatsApp, más generador de **QR imprimible para mesas**.
- **Estudio de Post / Flyer Promocional HD**: Renderizado en Canvas 100% offline con fotos reales en formatos **Instagram Post (1:1)**, **WhatsApp Estado / Story (9:16)** y **Oferta Flash (4:3)** + texto promocional listo para WhatsApp.
- **Usuarios, Roles, Backup y CI/CD**: Gestión de cajeros/admins, cambio de contraseña, revocación de JWT en servidor al cerrar sesión (`revoked_tokens`), descarga de backup atómico SQLite (`VACUUM INTO`), esquema PostgreSQL listo ([schema.postgres.sql](server/src/db/schema.postgres.sql)), Docker Compose (`Dockerfile` + `docker-compose.yml`) y pipeline **GitHub Actions CI/CD** (`.github/workflows/ci.yml`).
- **Seguridad OWASP Top 10 (A01–A10)**: RBAC + anti-IDOR, `scrypt` con sal, cookies `HttpOnly; SameSite=Strict`, JWT HS256 con revocación por `jti`, SQL parametrizado + Zod v4, recálculo canónico en servidor, Helmet CSP estricta, rate-limiting (`429`), auditoría sanitizada (`audit_logs`) y validación anti-SSRF / anti-polyglot.

---

## 🚀 Inicio Rápido

```bash
npm install
npm run build
npm start
```

- **POS Principal**: `http://localhost:4000`
- **Menú Digital QR Público (clientes)**: `http://localhost:4000/menu`
- **Modo desarrollo (Hot Reload)**: `npm run dev` (Web `:5173` + API `:4000`)
- **Docker + PostgreSQL**: `docker compose up --build`

### Cuentas Demo Semilla
| Rol | Usuario | Contraseña |
| :--- | :--- | :--- |
| **Administrador** | `admin` | `BarrioAdmin2026!` |
| **Cajero/a** | `cajero` | `BarrioCaja2026!` |

---

## 🧪 Pruebas Automatizadas (Funcionalidad + OWASP Top 10)

```bash
npm test              # Todas las pruebas (funcionales + sync offline + OWASP Top 10)
npm run test:functional
npm run test:security
npm audit             # Auditoría de dependencias (OWASP A06)
```
