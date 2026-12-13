# 🍔 Sabor de Barrio POS · Comidas Rápidas (Offline-First → Online)

Sistema completo de **Punto de Venta (POS)** y **Estudio Generador de Flyers / Posts Promocionales para Redes Sociales y WhatsApp**, diseñado para negocios de comidas rápidas de barrio en **Pesos Colombianos (COP)**.

## ✨ Características Principales

- **Menú Variado de Barrio (24 productos en 6 categorías)**: Hamburguesas, Perros Calientes, Salchipapas y Alitas, Combos, Bebidas/Malteadas y Postres/Antojos, con ilustraciones locales apetitosas 100% offline.
- **Interfaz Apetitosa y Tipografía Informal**: Fuentes locales empaquetadas (`Fredoka` + `Nunito`) con paleta inspirada en parrilla, kétchup, queso cheddar y carbón.
- **Modo Luz (Día) y Modo Noche (Oscuro)**: Cambio instantáneo persistido en navegador y sin parpadeo al recargar (`theme-init.js` compatible con CSP estricta).
- **Bilingüe Español / Inglés (`ES` | `EN`)**: Traduce toda la interfaz, los nombres/descripciones de cada plato, los tickets imprimibles y los flyers promocionales.
- **Moneda Colombiana (`COP`)**: Precios en pesos enteros (`$16.500 COP`), botones rápidos de billetes colombianos (`$2.000` a `$100.000`), cálculo automático de cambio/vuelto y medios de pago (`Efectivo`, `Nequi / Daviplata / Transferencia`, `Tarjeta`).
- **Arquitectura Offline-First → Online**:
  - **IndexedDB (Dexie.js)** + **PWA Service Worker (`sw.js`)** en el cliente.
  - **Outbox Pattern idempotente**: las ventas hechas sin internet se guardan en local, emiten ticket al instante y se sincronizan automáticamente (`POST /api/sync/push` + `GET /api/sync/pull`) al reconectarse, sin duplicar jamás una orden.
  - Interruptor **Simular Offline / Volver Online** integrado en la barra superior.
- **Estudio de Post / Flyer Promocional para Redes y WhatsApp**:
  - Renderizado HD en Canvas 100% offline y descarga en **PNG** en 3 formatos: **Instagram Post (1:1)**, **WhatsApp Estado / Story (9:16)** y **Tarjeta Oferta Flash (4:3)**.
  - 3 paletas visuales y generador automático de texto promocional con precios COP listo para copiar o enviar por WhatsApp.
- **Base de Datos Relacional**:
  - SQLite (`node:sqlite`, modo WAL, llaves foráneas) listo para ejecutar sin instalaciones externas, más migración lista para producción en PostgreSQL (`server/src/db/schema.postgres.sql`).
- **Seguridad OWASP Top 10 (A01–A10)**:
  - RBAC (`ADMIN` / `CASHIER`), prevención de IDOR, hashes `scrypt` con sal y comparación en tiempo constante, cookies `HttpOnly; SameSite=Strict`, consultas SQL 100% parametrizadas, validación estricta con **Zod v4**, recálculo canónico de precios en servidor (anti-*price tampering*), `Helmet` CSP estricta, CORS por lista blanca, rate-limiting en login (`429`), auditoría sanitizada (`audit_logs`) y validación anti-SSRF en rutas de imagen.

---

## 🚀 Inicio Rápido

### 1. Instalar dependencias
```bash
npm install
```

### 2. Ejecutar en modo desarrollo (API + Cliente)
```bash
npm run dev
```
- Frontend Vite: `http://localhost:5173`
- Backend API: `http://localhost:4000`

### 3. Compilar y ejecutar en modo producción (un solo servidor en el puerto 4000)
```bash
npm run build
npm start
```
Abrir en el navegador: `http://localhost:4000`

### Cuentas Demo Semilla
| Rol | Usuario | Contraseña | Permisos |
| :--- | :--- | :--- | :--- |
| **Administrador** | `admin` | `BarrioAdmin2026!` | POS, Cocina, Caja/Sync, Flyers, Menú Admin, Auditoría OWASP |
| **Cajero/a** | `cajero` | `BarrioCaja2026!` | POS, Cocina, Caja/Sync, Flyers |

---

## 🧪 Pruebas Automatizadas (Funcionalidad y Seguridad OWASP Top 10)

```bash
# Todas las pruebas (funcionales + sincronización offline/online + seguridad OWASP)
npm test

# Solo pruebas funcionales y de sincronización Offline -> Online
npm run test:functional

# Solo suite de seguridad OWASP Top 10 (A01 - A10)
npm run test:security

# Auditoría de dependencias (OWASP A06)
npm audit
```

---

## 📁 Estructura del Proyecto

- `shared/`: Tipos TypeScript, validaciones Zod estrictas y formateador `COP`.
- `server/`: API Express + TypeScript, base de datos SQLite (+ esquema PostgreSQL), motor de sincronización idempotente y middlewares OWASP Top 10.
- `client/`: Aplicación React 19 + Tailwind CSS v4 + Zustand + Dexie.js IndexedDB + Service Worker PWA + Estudio de Flyers PNG.
- `tests/`: Pruebas unitarias, integración API, sincronización Offline → Online y suite OWASP Top 10.
