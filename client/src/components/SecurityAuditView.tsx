import { useEffect, useState } from 'react';
import { CheckCircle2, RefreshCw, ShieldCheck } from 'lucide-react';
import type { AuditLog } from '@sabor/shared';
import { apiClient } from '../api/client';
import { t } from '../i18n/translations';
import { usePosStore } from '../store/usePosStore';

const OWASP_CONTROLS = [
  { id: 'A01', name: 'Broken Access Control', detail: 'RBAC (ADMIN/CASHIER) + IDOR guards + 403 audit logging' },
  { id: 'A02', name: 'Cryptographic Failures', detail: 'scrypt salted hashes (timingSafeEqual) + HttpOnly SameSite=Strict JWT' },
  { id: 'A03', name: 'Injection (SQLi & XSS)', detail: '100% parameterized SQLite statements + Zod v4 strict validation' },
  { id: 'A04', name: 'Insecure Design', detail: 'Server-side canonical COP price & discount recalculation (anti-tampering)' },
  { id: 'A05', name: 'Security Misconfiguration', detail: 'Helmet strict CSP, allowlist CORS, no X-Powered-By, safe error handler' },
  { id: 'A06', name: 'Vulnerable Components', detail: 'Zero-vulnerability npm audit dependency tree (Zod 4.6.7+, Vitest 5.1+)' },
  { id: 'A07', name: 'Auth Failures', detail: 'Login brute-force rate limiting (429), constant-time check, HS256-pinned JWT' },
  { id: 'A08', name: 'Software & Data Integrity', detail: 'Idempotent offline->online sync keys (no duplicate sales on retries)' },
  { id: 'A09', name: 'Security Logging & Monitoring', detail: 'Sanitized audit_logs trail capturing logins, denials & price edits' },
  { id: 'A10', name: 'SSRF Prevention', detail: 'Strict local /images/ asset allowlist blocking internal/external URLs' },
];

export function SecurityAuditView() {
  const { lang, isOnline, showToast } = usePosStore();
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(false);

  async function fetchLogs() {
    if (!isOnline) return;
    setLoading(true);
    try {
      const res = await apiClient.getAuditLogs(60);
      setLogs(res.logs);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Could not fetch audit logs');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchLogs();
  }, [isOnline]);

  return (
    <div className="mx-auto max-w-[1500px] px-4 py-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-3xl font-bold text-stone-900 dark:text-amber-50 flex items-center gap-2.5">
            <ShieldCheck className="h-8 w-8 text-[#2A9D8F]" />
            <span>{t(lang, 'securityTitle')}</span>
          </h2>
          <p className="text-sm font-semibold text-stone-500 dark:text-stone-400">
            {t(lang, 'securitySubtitle')}
          </p>
        </div>

        <button
          type="button"
          disabled={!isOnline || loading}
          onClick={fetchLogs}
          className="flex items-center gap-2 rounded-2xl bg-[#2A9D8F] px-4 py-2.5 text-xs font-extrabold text-white shadow hover:bg-teal-700 disabled:opacity-45 cursor-pointer"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          <span>{t(lang, 'refreshLogs')}</span>
        </button>
      </div>

      {/* OWASP Top 10 Matrix */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-5">
        {OWASP_CONTROLS.map((ctrl) => (
          <div
            key={ctrl.id}
            className="rounded-2xl border-2 border-emerald-200/80 bg-white p-3.5 dark:border-emerald-900/50 dark:bg-[#221C18]"
          >
            <div className="flex items-center justify-between mb-1">
              <span className="rounded-lg bg-emerald-100 px-2 py-0.5 font-mono text-xs font-extrabold text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300">
                {ctrl.id}
              </span>
              <CheckCircle2 className="h-4 w-4 text-[#2A9D8F]" />
            </div>
            <p className="font-display text-sm font-bold text-stone-900 dark:text-amber-50">{ctrl.name}</p>
            <p className="mt-1 text-[11px] font-semibold text-stone-500 dark:text-stone-400">{ctrl.detail}</p>
          </div>
        ))}
      </div>

      {/* Live Audit Logs */}
      <div className="overflow-hidden rounded-3xl border-2 border-amber-200/80 bg-white shadow-sm dark:border-stone-800 dark:bg-[#221C18]">
        <div className="border-b border-amber-200 px-5 py-3.5 dark:border-stone-700">
          <h3 className="font-display text-lg font-bold text-stone-900 dark:text-white">
            {t(lang, 'auditLogsTitle')}
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-amber-50/70 font-extrabold uppercase text-stone-600 dark:bg-[#14110F] dark:text-stone-300">
              <tr>
                <th className="px-4 py-2.5">{t(lang, 'colTime')}</th>
                <th className="px-4 py-2.5">{t(lang, 'colUser')}</th>
                <th className="px-4 py-2.5">{t(lang, 'colAction')}</th>
                <th className="px-4 py-2.5">{t(lang, 'colResource')}</th>
                <th className="px-4 py-2.5">{t(lang, 'colDetails')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-amber-100 dark:divide-stone-800">
              {logs.map((log) => (
                <tr key={log.id} className="hover:bg-amber-50/40 dark:hover:bg-[#1A1512]">
                  <td className="px-4 py-2.5 font-mono whitespace-nowrap">
                    {new Date(log.created_at).toLocaleTimeString()}
                  </td>
                  <td className="px-4 py-2.5 font-bold">{log.username ?? 'anon'}</td>
                  <td className="px-4 py-2.5">
                    <span
                      className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-extrabold ${
                        log.action.includes('FAILED') || log.action.includes('DENIED')
                          ? 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300'
                          : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                      }`}
                    >
                      {log.action}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 font-mono text-stone-600 dark:text-stone-400">{log.resource}</td>
                  <td className="px-4 py-2.5 font-mono text-[11px] text-stone-500 max-w-md truncate">
                    {JSON.stringify(log.details)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
