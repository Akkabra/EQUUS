import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Download, Eye, Plus, Search, XCircle } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import {
  formatCurrency,
  formatDate,
  generatePaymentReceiptPDF,
  isSafeImageUrl,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  toLocalDateInput,
} from '../lib/formatters.ts';
import {
  EmptyState,
  EquusModal,
  FeedbackBanner,
  PageHeader,
  SkeletonRows,
  StatCell,
  SurfaceCard,
} from '../components/UI.tsx';

interface PaymentRow {
  id: number;
  studentId: number;
  studentName: string;
  studentPackageId: number | null;
  packageStatus: string | null;
  amountCents: number;
  currency: string;
  paymentDate: string;
  dueDate: string | null;
  paymentMethod: string;
  concept: string;
  status: string;
  referenceCode: string | null;
  proofUrl: string | null;
  proofNotes: string | null;
  receiptNumber: string | null;
}

export const PaymentsPage: React.FC = () => {
  const { me } = useAuth();
  const queryClient = useQueryClient();
  const canManage = me?.role === 'owner' || me?.role === 'admin';

  const [modalOpen, setModalOpen] = useState(false);
  const [inspectPayment, setInspectPayment] = useState<PaymentRow | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [feedback, setFeedback] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);

  const [form, setForm] = useState({
    studentId: '',
    studentPackageId: '',
    amountCop: '',
    paymentDate: toLocalDateInput(),
    dueDate: '',
    paymentMethod: 'nequi',
    concept: '',
    status: 'paid',
    referenceCode: '',
  });

  const { data, isLoading, isError, error } = useQuery<{ payments: PaymentRow[] }>({
    queryKey: ['payments'],
    queryFn: () => apiRequest('/api/payments'),
  });

  const { data: studentsData } = useQuery<{
    students: Array<{ id: number; firstName: string; lastName: string }>;
  }>({
    queryKey: ['students'],
    queryFn: () => apiRequest('/api/students'),
    enabled: canManage,
  });

  const { data: packagesData } = useQuery<{
    packages: Array<{
      id: number;
      studentId: number;
      planName: string;
      remainingSessions: number;
      totalSessions: number;
      status: string;
    }>;
  }>({
    queryKey: ['packages-for-payments'],
    queryFn: () => apiRequest('/api/packages'),
    enabled: canManage,
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiRequest('/api/payments', {
        method: 'POST',
        body: JSON.stringify({
          studentId: Number(form.studentId),
          studentPackageId: form.studentPackageId ? Number(form.studentPackageId) : null,
          amountCents: Math.round(Number(form.amountCop) * 100),
          paymentDate: form.paymentDate,
          dueDate: form.dueDate || null,
          paymentMethod: form.paymentMethod,
          concept: form.concept,
          status: form.status,
          referenceCode: form.referenceCode || null,
          idempotencyKey: crypto.randomUUID(),
        }),
      }),
    onSuccess: () => {
      setModalOpen(false);
      setForm({
        studentId: '',
        studentPackageId: '',
        amountCop: '',
        paymentDate: toLocalDateInput(),
        dueDate: '',
        paymentMethod: 'transfer',
        concept: '',
        status: 'paid',
        referenceCode: '',
      });
      setFeedback({ msg: 'Movimiento financiero registrado correctamente.', type: 'success' });
      queryClient.invalidateQueries({ queryKey: ['payments'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err: Error) => setFeedback({ msg: err.message, type: 'error' }),
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: number; status: string }) =>
      apiRequest<{ activatedPackage?: boolean }>(`/api/payments/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }),
    onSuccess: (res, vars) => {
      setInspectPayment(null);
      setFeedback({
        msg:
          vars.status === 'paid' && res.activatedPackage
            ? 'Pago verificado, recibo generado y paquete activado para el estudiante.'
            : 'Estado del pago actualizado.',
        type: 'success',
      });
      queryClient.invalidateQueries({ queryKey: ['payments'] });
      queryClient.invalidateQueries({ queryKey: ['packages'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['me'] });
    },
    onError: (err: Error) => setFeedback({ msg: err.message, type: 'error' }),
  });

  const allPayments = data?.payments || [];
  const filtered = allPayments.filter((p) => {
    if (statusFilter && p.status !== statusFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      p.studentName.toLowerCase().includes(q) ||
      p.concept.toLowerCase().includes(q) ||
      (p.referenceCode || '').toLowerCase().includes(q) ||
      (p.receiptNumber || '').toLowerCase().includes(q)
    );
  });

  const totalPaid = allPayments
    .filter((p) => p.status === 'paid')
    .reduce((acc, p) => acc + p.amountCents, 0);
  const totalPending = allPayments
    .filter((p) => p.status === 'pending' || p.status === 'overdue')
    .reduce((acc, p) => acc + p.amountCents, 0);

  const studentPackagesForSelected = (packagesData?.packages || []).filter(
    (pk) => pk.studentId === Number(form.studentId)
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pagos y Comprobantes"
        subtitle="Registro trazable de ingresos, saldos pendientes, vencimientos y emisión de recibos oficiales."
        action={
          canManage && (
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="inline-flex items-center gap-2 rounded-md bg-[#173C32] px-4 py-2.5 text-sm font-medium text-[#FAF8F3] hover:bg-[#102B25] whitespace-nowrap transition-colors"
            >
              <Plus className="w-4 h-4 text-[#D4B46A]" />
              <span>Registrar pago</span>
            </button>
          )
        }
      />

      {feedback && (
        <FeedbackBanner
          message={feedback.msg}
          type={feedback.type}
          onDismiss={() => setFeedback(null)}
        />
      )}

      {isError && (
        <FeedbackBanner message={(error as Error)?.message || 'Error al cargar los pagos.'} type="error" />
      )}

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
        <StatCell label="Total recaudado" value={formatCurrency(totalPaid)} tone="accent" />
        <StatCell
          label="Saldo pendiente / vencido"
          value={formatCurrency(totalPending)}
          tone={totalPending > 0 ? 'alert' : 'default'}
        />
        <div className="col-span-2 sm:col-span-1">
          <StatCell label="Movimientos registrados" value={allPayments.length} />
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-2.5 sm:gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#465850] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por estudiante, concepto, recibo..."
            className="w-full min-h-[44px] sm:min-h-0 rounded-md border border-[#252A28]/25 bg-white pl-9 pr-3 py-2 text-sm text-[#1B221F] placeholder:text-[#55665E] focus:outline-none focus:border-[#173C32]"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="min-h-[44px] sm:min-h-0 rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F] focus:outline-none focus:border-[#173C32]"
        >
          <option value="">Todos los estados</option>
          <option value="paid">Pagado</option>
          <option value="pending">Pendiente</option>
          <option value="overdue">Vencido</option>
          <option value="void">Anulado</option>
        </select>
      </div>

      {isLoading ? (
        <SkeletonRows rows={5} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="Sin pagos registrados"
          description="Registra un pago o mensualidad para generar su comprobante numerado."
        />
      ) : (
        <SurfaceCard className="overflow-hidden">
          {/* Mobile Payment Cards */}
          <div className="md:hidden divide-y divide-[#173C32]/12">
            {filtered.map((p) => (
              <div key={p.id} className="p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium text-sm text-[#102B25] truncate">{p.studentName}</p>
                    <p className="text-xs text-[#252A28] line-clamp-2 mt-0.5">{p.concept}</p>
                  </div>
                  <p className="font-serif text-lg font-semibold text-[#173C32] tabular-nums shrink-0 leading-tight">
                    {formatCurrency(p.amountCents)}
                  </p>
                </div>

                {(p.referenceCode || p.proofNotes) && (
                  <div className="text-[11px] text-[#465850] space-y-0.5">
                    {p.referenceCode && <p className="font-mono">Ref: {p.referenceCode}</p>}
                    {p.proofNotes && <p>{p.proofNotes}</p>}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#465850] tabular-nums">
                  <span>
                    {formatDate(p.paymentDate)} · {PAYMENT_METHOD_LABELS[p.paymentMethod] || p.paymentMethod}
                  </span>
                  {p.dueDate && p.status !== 'paid' && (
                    <span className="text-[11px] text-[#9E2A2B] font-medium">
                      Vence: {formatDate(p.dueDate)}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  {canManage && p.status !== 'paid' ? (
                    <select
                      value={p.status}
                      onChange={(e) => statusMutation.mutate({ id: p.id, status: e.target.value })}
                      className="min-h-[40px] rounded-md border border-[#252A28]/25 bg-white px-2.5 py-1.5 text-xs text-[#1B221F] focus:outline-none focus:border-[#173C32]"
                    >
                      <option value="pending">Pendiente</option>
                      <option value="overdue">Vencido</option>
                      <option value="paid">Aprobar / Pagado</option>
                      <option value="void">Anulado</option>
                    </select>
                  ) : (
                    <span
                      className={`text-xs ${
                        p.status === 'paid'
                          ? 'text-[#173C32] font-semibold'
                          : p.status === 'overdue'
                            ? 'text-[#9E2A2B] font-semibold'
                            : 'text-[#465850]'
                      }`}
                    >
                      {PAYMENT_STATUS_LABELS[p.status] || p.status}
                    </span>
                  )}

                  <div className="flex flex-wrap items-center gap-2">
                    {(p.proofUrl || (canManage && p.status === 'pending')) && (
                      <button
                        type="button"
                        onClick={() => setInspectPayment(p)}
                        className="inline-flex items-center justify-center gap-1.5 rounded-md border border-[#B89A5A]/50 bg-[#FAF8F3] px-3 py-1.5 min-h-[40px] text-xs font-semibold text-[#7A5E26] active:scale-[0.98]"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>{p.proofUrl ? 'Comprobante' : 'Verificar'}</span>
                      </button>
                    )}
                    {p.receiptNumber && (
                      <button
                        type="button"
                        onClick={() =>
                          generatePaymentReceiptPDF({
                            schoolName: me?.school.name || 'EQUUS',
                            receiptNumber: p.receiptNumber!,
                            studentName: p.studentName,
                            concept: p.concept,
                            amountCents: p.amountCents,
                            paymentDate: p.paymentDate,
                            paymentMethod: p.paymentMethod,
                            referenceCode: p.referenceCode,
                          })
                        }
                        className="inline-flex items-center justify-center gap-1.5 rounded-md border border-[#173C32]/25 bg-white px-3 py-1.5 min-h-[40px] text-xs font-medium text-[#173C32] active:scale-[0.98]"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span className="font-mono">{p.receiptNumber}</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Payments Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#173C32]/14 bg-[#EFE9DA]/45 text-xs text-[#465850]">
                  <th className="py-3.5 px-5 font-medium">Fecha</th>
                  <th className="py-3.5 px-5 font-medium">Estudiante</th>
                  <th className="py-3.5 px-5 font-medium">Concepto</th>
                  <th className="py-3.5 px-5 font-medium">Método</th>
                  <th className="py-3.5 px-5 font-medium text-right">Valor</th>
                  <th className="py-3.5 px-5 font-medium">Estado</th>
                  <th className="py-3.5 px-5 font-medium text-right">Comprobante</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#173C32]/10">
                {filtered.map((p) => (
                  <tr key={p.id} className="hover:bg-[#EFE9DA]/55 transition-colors">
                    <td className="py-3.5 px-5 text-xs text-[#465850] tabular-nums whitespace-nowrap">
                      <p>{formatDate(p.paymentDate)}</p>
                      {p.dueDate && p.status !== 'paid' && (
                        <p className="text-[11px] text-[#9E2A2B]">Vence: {formatDate(p.dueDate)}</p>
                      )}
                    </td>
                    <td className="py-3.5 px-5 font-medium text-[#102B25]">{p.studentName}</td>
                    <td className="py-3.5 px-5 text-xs text-[#252A28]">
                      <p>{p.concept}</p>
                      {p.referenceCode && (
                        <p className="text-[11px] text-[#465850] font-mono">Ref: {p.referenceCode}</p>
                      )}
                      {p.proofNotes && (
                        <p className="text-[11px] text-[#465850]">{p.proofNotes}</p>
                      )}
                    </td>
                    <td className="py-3.5 px-5 text-xs text-[#465850]">
                      {PAYMENT_METHOD_LABELS[p.paymentMethod] || p.paymentMethod}
                    </td>
                    <td className="py-3.5 px-5 text-right tabular-nums font-semibold text-[#102B25]">
                      {formatCurrency(p.amountCents)}
                    </td>
                    <td className="py-3.5 px-5 text-xs">
                      {canManage && p.status !== 'paid' ? (
                        <select
                          value={p.status}
                          onChange={(e) => statusMutation.mutate({ id: p.id, status: e.target.value })}
                          className="rounded border border-[#252A28]/25 bg-white px-2 py-1 text-xs text-[#1B221F] focus:outline-none focus:border-[#173C32]"
                        >
                          <option value="pending">Pendiente</option>
                          <option value="overdue">Vencido</option>
                          <option value="paid">Aprobar / Pagado</option>
                          <option value="void">Anulado</option>
                        </select>
                      ) : (
                        <span
                          className={
                            p.status === 'paid'
                              ? 'text-[#173C32] font-medium'
                              : p.status === 'overdue'
                                ? 'text-[#9E2A2B] font-medium'
                                : 'text-[#465850]'
                          }
                        >
                          {PAYMENT_STATUS_LABELS[p.status] || p.status}
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-5 text-right whitespace-nowrap space-x-3">
                      {(p.proofUrl || (canManage && p.status === 'pending')) && (
                        <button
                          type="button"
                          onClick={() => setInspectPayment(p)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#7A5E26] hover:text-[#102B25]"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>{p.proofUrl ? 'Ver comprobante' : 'Verificar'}</span>
                        </button>
                      )}
                      {p.receiptNumber ? (
                        <button
                          type="button"
                          onClick={() =>
                            generatePaymentReceiptPDF({
                              schoolName: me?.school.name || 'EQUUS',
                              receiptNumber: p.receiptNumber!,
                              studentName: p.studentName,
                              concept: p.concept,
                              amountCents: p.amountCents,
                              paymentDate: p.paymentDate,
                              paymentMethod: p.paymentMethod,
                              referenceCode: p.referenceCode,
                            })
                          }
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#173C32] hover:underline"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span className="font-mono">{p.receiptNumber}</span>
                        </button>
                      ) : !p.proofUrl && !(canManage && p.status === 'pending') ? (
                        <span className="text-xs text-[#465850]">—</span>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SurfaceCard>
      )}

      <EquusModal open={modalOpen} onClose={() => setModalOpen(false)} title="Registrar pago o cobro">
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#102B25] mb-1">Estudiante *</label>
              <select
                value={form.studentId}
                onChange={(e) =>
                  setForm({ ...form, studentId: e.target.value, studentPackageId: '' })
                }
                className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F] focus:outline-none focus:border-[#173C32]"
              >
                <option value="">Seleccionar...</option>
                {studentsData?.students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.firstName} {s.lastName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#102B25] mb-1">Valor (COP) *</label>
              <input
                type="number"
                min={1}
                value={form.amountCop}
                onChange={(e) => setForm({ ...form, amountCop: e.target.value })}
                placeholder="480000"
                className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F] placeholder:text-[#55665E] focus:outline-none focus:border-[#173C32]"
              />
            </div>

            {form.studentId && studentPackagesForSelected.length > 0 && (
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#102B25] mb-1">
                  Asociar a paquete del estudiante (opcional)
                </label>
                <select
                  value={form.studentPackageId}
                  onChange={(e) => setForm({ ...form, studentPackageId: e.target.value })}
                  className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F] focus:outline-none focus:border-[#173C32]"
                >
                  <option value="">Pago independiente / sin paquete asociado</option>
                  {studentPackagesForSelected.map((pk) => (
                    <option key={pk.id} value={pk.id}>
                      {pk.planName} ({pk.remainingSessions}/{pk.totalSessions} sesiones)
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-[#102B25] mb-1">Fecha *</label>
              <input
                type="date"
                value={form.paymentDate}
                onChange={(e) => setForm({ ...form, paymentDate: e.target.value })}
                className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F] focus:outline-none focus:border-[#173C32]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#102B25] mb-1">Método de pago</label>
              <select
                value={form.paymentMethod}
                onChange={(e) => setForm({ ...form, paymentMethod: e.target.value })}
                className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F] focus:outline-none focus:border-[#173C32]"
              >
                <option value="nequi">Nequi</option>
                <option value="bancolombia">Bancolombia</option>
                <option value="breb">Llave Bre-B</option>
                <option value="transfer">Transferencia</option>
                <option value="pse">PSE</option>
                <option value="card">Tarjeta</option>
                <option value="cash">Efectivo</option>
                <option value="other">Otro</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#102B25] mb-1">Estado</label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
                className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F] focus:outline-none focus:border-[#173C32]"
              >
                <option value="paid">Pagado (emite comprobante)</option>
                <option value="pending">Pendiente por pagar</option>
                <option value="overdue">Vencido</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#102B25] mb-1">
                {form.status === 'paid' ? 'Referencia bancaria' : 'Fecha límite de pago'}
              </label>
              {form.status === 'paid' ? (
                <input
                  value={form.referenceCode}
                  onChange={(e) => setForm({ ...form, referenceCode: e.target.value })}
                  className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F] focus:outline-none focus:border-[#173C32]"
                />
              ) : (
                <input
                  type="date"
                  value={form.dueDate}
                  onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                  className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F] focus:outline-none focus:border-[#173C32]"
                />
              )}
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#102B25] mb-1">Concepto *</label>
            <input
              value={form.concept}
              onChange={(e) => setForm({ ...form, concept: e.target.value })}
              placeholder="Ej. Mensualidad Plan 8 Clases"
              className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F] placeholder:text-[#55665E] focus:outline-none focus:border-[#173C32]"
            />
          </div>
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 sm:gap-3 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="w-full sm:w-auto min-h-[44px] px-4 py-2.5 text-sm rounded-md border border-[#173C32]/25 bg-white text-[#102B25] hover:bg-[#EFE9DA]"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={!form.studentId || Number(form.amountCop) <= 0 || !form.concept.trim() || createMutation.isPending}
              onClick={() => createMutation.mutate()}
              className="w-full sm:w-auto min-h-[44px] px-5 py-2.5 text-sm font-medium rounded-md bg-[#173C32] text-[#FAF8F3] hover:bg-[#102B25] disabled:opacity-50"
            >
              {createMutation.isPending ? 'Guardando...' : 'Guardar movimiento'}
            </button>
          </div>
        </div>
      </EquusModal>

      {/* Receipt / Proof Verification Modal */}
      <EquusModal
        open={!!inspectPayment}
        onClose={() => setInspectPayment(null)}
        title="Comprobante de transferencia"
        subtitle={
          inspectPayment
            ? `${inspectPayment.studentName} · ${formatCurrency(inspectPayment.amountCents)}`
            : ''
        }
        maxWidth="max-w-md"
      >
        {inspectPayment && (
          <div className="space-y-4">
            <div className="rounded-lg border border-[#173C32]/15 bg-[#EFE9DA]/45 p-4 text-xs space-y-1.5">
              <p className="font-semibold text-[#102B25]">{inspectPayment.concept}</p>
              <p className="text-[#465850]">
                Método:{' '}
                <strong className="text-[#102B25]">
                  {PAYMENT_METHOD_LABELS[inspectPayment.paymentMethod] ||
                    inspectPayment.paymentMethod}
                </strong>{' '}
                · Fecha: {formatDate(inspectPayment.paymentDate)}
              </p>
              {inspectPayment.referenceCode && (
                <p className="text-[#465850]">
                  Referencia:{' '}
                  <strong className="font-mono text-[#102B25]">
                    {inspectPayment.referenceCode}
                  </strong>
                </p>
              )}
              {inspectPayment.proofNotes && (
                <p className="text-[#252A28]">Nota: {inspectPayment.proofNotes}</p>
              )}
            </div>

            {inspectPayment.proofUrl && isSafeImageUrl(inspectPayment.proofUrl) ? (
              <div className="rounded-lg border border-[#173C32]/20 bg-white p-2 flex justify-center">
                <img
                  src={inspectPayment.proofUrl}
                  alt="Comprobante de pago adjunto"
                  className="max-h-80 w-auto object-contain rounded"
                />
              </div>
            ) : (
              <p className="text-xs text-[#465850] bg-white rounded-md border border-[#173C32]/15 p-3">
                No se adjuntó imagen del comprobante; valida mediante el código de referencia y tu extracto de Nequi o Bancolombia.
              </p>
            )}

            {canManage && inspectPayment.status !== 'paid' && (
              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={statusMutation.isPending}
                  onClick={() =>
                    statusMutation.mutate({ id: inspectPayment.id, status: 'void' })
                  }
                  className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-medium rounded-md border border-[#9E2A2B]/35 bg-white text-[#9E2A2B] hover:bg-[#9E2A2B]/8 disabled:opacity-50"
                >
                  <XCircle className="w-4 h-4" />
                  <span>Rechazar</span>
                </button>
                <button
                  type="button"
                  disabled={statusMutation.isPending}
                  onClick={() =>
                    statusMutation.mutate({ id: inspectPayment.id, status: 'paid' })
                  }
                  className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-1.5 px-5 py-2.5 text-xs font-medium rounded-md bg-[#173C32] text-[#FAF8F3] hover:bg-[#102B25] disabled:opacity-50"
                >
                  <CheckCircle2 className="w-4 h-4 text-[#D4B46A]" />
                  <span>
                    {statusMutation.isPending
                      ? 'Verificando...'
                      : inspectPayment.packageStatus === 'pending_payment'
                        ? 'Aprobar pago y activar paquete'
                        : 'Aprobar y marcar pagado'}
                  </span>
                </button>
              </div>
            )}
          </div>
        )}
      </EquusModal>
    </div>
  );
};
