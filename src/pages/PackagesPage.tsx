import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  Copy,
  CreditCard,
  History,
  Pencil,
  Plus,
  Search,
  ShoppingBag,
  SlidersHorizontal,
} from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import {
  formatCurrency,
  formatDate,
  formatDateTime,
  isSafeImageUrl,
  toLocalDateInput,
} from '../lib/formatters.ts';
import {
  EmptyState,
  EquusModal,
  FeedbackBanner,
  PageHeader,
  PhotoUploadField,
  SkeletonRows,
  SurfaceCard,
} from '../components/UI.tsx';

type PlanColorTheme = 'ivory' | 'forest' | 'gold' | 'terracotta';

interface PlanRow {
  id: number;
  name: string;
  description: string | null;
  priceCents: number;
  lessonCount: number;
  validityDays: number;
  modality: string;
  conditions: string | null;
  colorTheme: string | null;
  highlightLabel: string | null;
  active: boolean;
}

interface PackageRow {
  id: number;
  studentId: number;
  studentName: string;
  planId: number;
  planName: string;
  planPriceCents?: number;
  planColorTheme?: string | null;
  totalSessions: number;
  usedSessions: number;
  remainingSessions: number;
  purchasedAt: string;
  expiresAt: string;
  status: string;
}

interface PackageTxRow {
  id: number;
  transactionType: string;
  sessionsDelta: number;
  balanceAfter: number;
  reason: string;
  createdAt: string;
}

interface ThemeTokens {
  key: PlanColorTheme;
  label: string;
  swatchBg: string;
  cardClass: string;
  headerBandClass: string;
  kickerClass: string;
  titleClass: string;
  priceClass: string;
  mutedClass: string;
  bodyClass: string;
  dividerClass: string;
  iconBtnClass: string;
  ctaBtnClass: string;
  checkClass: string;
  savingsClass: string;
}

const PLAN_THEME_CONFIG: Record<PlanColorTheme, ThemeTokens> = {
  ivory: {
    key: 'ivory',
    label: 'Borde Salvia',
    swatchBg: 'bg-[#FAF8F3] border-2 border-[#4F6D60]',
    cardClass:
      'bg-[#FAF8F3] border-2 border-[#4F6D60]/60 hover:border-[#4F6D60] text-[#102B25] shadow-[0_8px_22px_-8px_rgba(23,60,50,0.14)]',
    headerBandClass: 'bg-[#EFE9DA]/65 border-b border-[#4F6D60]/20',
    kickerClass: 'text-[#39574B]',
    titleClass: 'text-[#102B25]',
    priceClass: 'text-[#173C32]',
    mutedClass: 'text-[#465850]',
    bodyClass: 'text-[#252A28]',
    dividerClass: 'border-[#4F6D60]/15',
    iconBtnClass:
      'bg-white text-[#173C32] hover:bg-[#173C32] hover:text-[#FAF8F3] border border-[#4F6D60]/35',
    ctaBtnClass: 'bg-[#173C32] text-[#FAF8F3] hover:bg-[#102B25]',
    checkClass: 'text-[#39574B]',
    savingsClass: 'text-[#173C32]',
  },
  forest: {
    key: 'forest',
    label: 'Borde Esmeralda',
    swatchBg: 'bg-white border-2 border-[#173C32]',
    cardClass:
      'bg-white border-2 border-[#173C32] ring-1 ring-[#173C32]/12 hover:shadow-[0_16px_34px_-10px_rgba(16,43,37,0.28)] text-[#102B25] shadow-[0_12px_28px_-10px_rgba(16,43,37,0.22)]',
    headerBandClass: 'bg-[#173C32]/[0.07] border-b border-[#173C32]/20',
    kickerClass: 'text-[#173C32]',
    titleClass: 'text-[#102B25]',
    priceClass: 'text-[#173C32]',
    mutedClass: 'text-[#465850]',
    bodyClass: 'text-[#252A28]',
    dividerClass: 'border-[#173C32]/14',
    iconBtnClass:
      'bg-[#173C32] text-[#FAF8F3] hover:bg-[#102B25] border border-[#173C32]',
    ctaBtnClass: 'bg-[#173C32] text-[#FAF8F3] hover:bg-[#102B25] font-semibold',
    checkClass: 'text-[#173C32]',
    savingsClass: 'text-[#173C32]',
  },
  gold: {
    key: 'gold',
    label: 'Borde Dorado',
    swatchBg: 'bg-[#FFFDF7] border-2 border-[#C49A3D]',
    cardClass:
      'bg-[#FFFDF7] border-2 border-[#C49A3D] ring-1 ring-[#C49A3D]/20 hover:shadow-[0_16px_32px_-8px_rgba(184,154,90,0.34)] text-[#102B25] shadow-[0_10px_26px_-8px_rgba(184,154,90,0.26)]',
    headerBandClass: 'bg-[#F7EED8]/80 border-b border-[#C49A3D]/30',
    kickerClass: 'text-[#7A5E26]',
    titleClass: 'text-[#102B25]',
    priceClass: 'text-[#7A5E26]',
    mutedClass: 'text-[#465850]',
    bodyClass: 'text-[#252A28]',
    dividerClass: 'border-[#C49A3D]/25',
    iconBtnClass:
      'bg-[#EFE1BE] text-[#7A5E26] hover:bg-[#7A5E26] hover:text-[#FAF8F3] border border-[#C49A3D]/55',
    ctaBtnClass: 'bg-[#7A5E26] text-[#FAF8F3] hover:bg-[#5E471B] font-semibold',
    checkClass: 'text-[#7A5E26]',
    savingsClass: 'text-[#7A5E26]',
  },
  terracotta: {
    key: 'terracotta',
    label: 'Borde Terracota',
    swatchBg: 'bg-[#FDF9F8] border-2 border-[#9E3B2E]',
    cardClass:
      'bg-[#FDF9F8] border-2 border-[#9E3B2E]/85 hover:border-[#9E3B2E] ring-1 ring-[#9E3B2E]/15 text-[#102B25] shadow-[0_10px_26px_-8px_rgba(158,59,46,0.2)]',
    headerBandClass: 'bg-[#F8EAE7]/85 border-b border-[#9E3B2E]/25',
    kickerClass: 'text-[#8F3A2B]',
    titleClass: 'text-[#102B25]',
    priceClass: 'text-[#8F3A2B]',
    mutedClass: 'text-[#465850]',
    bodyClass: 'text-[#252A28]',
    dividerClass: 'border-[#9E3B2E]/18',
    iconBtnClass:
      'bg-[#F3DCD8] text-[#8F3A2B] hover:bg-[#8F3A2B] hover:text-[#FAF8F3] border border-[#9E3B2E]/40',
    ctaBtnClass: 'bg-[#8F3A2B] text-[#FAF8F3] hover:bg-[#712B1F] font-semibold',
    checkClass: 'text-[#8F3A2B]',
    savingsClass: 'text-[#8F3A2B]',
  },
};

function resolvePlanTheme(plan: PlanRow, index: number): ThemeTokens {
  if (
    plan.colorTheme === 'ivory' ||
    plan.colorTheme === 'forest' ||
    plan.colorTheme === 'gold' ||
    plan.colorTheme === 'terracotta'
  ) {
    return PLAN_THEME_CONFIG[plan.colorTheme];
  }
  if (plan.lessonCount >= 12) return PLAN_THEME_CONFIG.gold;
  if (plan.lessonCount >= 6) return PLAN_THEME_CONFIG.forest;
  const fallbackOrder: PlanColorTheme[] = ['ivory', 'forest', 'gold', 'terracotta'];
  return PLAN_THEME_CONFIG[fallbackOrder[index % fallbackOrder.length]];
}

function resolveDefaultHighlight(plan: PlanRow, index: number): string {
  if (plan.highlightLabel && plan.highlightLabel.trim()) return plan.highlightLabel.trim();
  if (plan.lessonCount >= 12) return 'Máximo ahorro';
  if (plan.lessonCount >= 6 || index === 1) return 'Más elegido';
  return 'Ideal para iniciar';
}

export const PackagesPage: React.FC = () => {
  const { me } = useAuth();
  const queryClient = useQueryClient();
  const canManage = me?.role === 'owner' || me?.role === 'admin';
  const canPurchase = me?.role !== 'instructor';

  const [tab, setTab] = useState<'plans' | 'packages'>('plans');
  const [pkgSearch, setPkgSearch] = useState('');
  const [pkgStatusFilter, setPkgStatusFilter] = useState('');
  const [planModal, setPlanModal] = useState(false);
  const [editingPlanId, setEditingPlanId] = useState<number | null>(null);
  const [assignModal, setAssignModal] = useState(false);
  const [buyPlan, setBuyPlan] = useState<PlanRow | null>(null);
  const [adjustPkg, setAdjustPkg] = useState<PackageRow | null>(null);
  const [historyPkg, setHistoryPkg] = useState<PackageRow | null>(null);
  const [feedback, setFeedback] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);

  const [planForm, setPlanForm] = useState({
    name: '',
    description: '',
    priceCop: '480000',
    lessonCount: '4',
    validityDays: '35',
    modality: 'mixto',
    conditions: '',
    colorTheme: 'ivory' as PlanColorTheme,
    highlightLabel: '',
  });

  const [assignForm, setAssignForm] = useState({
    studentId: '',
    planId: '',
  });

  const [copiedField, setCopiedField] = useState<string | null>(null);

  const [purchaseForm, setPurchaseForm] = useState({
    studentId: '',
    paymentMethod: 'nequi' as 'nequi' | 'bancolombia' | 'breb' | 'transfer' | 'cash',
    paymentStatus: 'paid' as 'paid' | 'pending',
    referenceCode: '',
    proofUrl: '',
    proofNotes: '',
  });

  const [adjustForm, setAdjustForm] = useState({
    sessionsDelta: '1',
    reason: '',
  });

  const { data: plansData, isLoading: plansLoading } = useQuery<{ plans: PlanRow[] }>({
    queryKey: ['plans'],
    queryFn: () => apiRequest('/api/plans'),
  });

  const { data: packagesData, isLoading: pkgLoading, isError, error } = useQuery<{
    packages: PackageRow[];
  }>({
    queryKey: ['packages'],
    queryFn: () => apiRequest('/api/packages'),
  });

  const { data: studentsData } = useQuery<{
    students: Array<{ id: number; firstName: string; lastName: string }>;
  }>({
    queryKey: ['students'],
    queryFn: () => apiRequest('/api/students'),
    enabled: canManage,
  });

  const { data: txData, isLoading: txLoading } = useQuery<{ transactions: PackageTxRow[] }>({
    queryKey: ['package-tx', historyPkg?.id],
    queryFn: () => apiRequest(`/api/packages/${historyPkg?.id}/transactions`),
    enabled: !!historyPkg,
  });

  const buyerStudents = useMemo(() => {
    if (canManage) {
      return studentsData?.students || [];
    }
    return (me?.linkedEntities?.students || []).map((s) => ({
      id: s.id,
      firstName: s.firstName,
      lastName: s.lastName,
    }));
  }, [canManage, studentsData?.students, me?.linkedEntities?.students]);

  const openDirectPurchase = (plan: PlanRow, preselectedStudentId?: number) => {
    const fallbackStudentId =
      preselectedStudentId ||
      (buyerStudents.length === 1 ? buyerStudents[0].id : undefined);

    setCopiedField(null);
    setPurchaseForm({
      studentId: fallbackStudentId ? String(fallbackStudentId) : '',
      paymentMethod: 'nequi',
      paymentStatus: canManage ? 'paid' : 'pending',
      referenceCode: '',
      proofUrl: '',
      proofNotes: '',
    });
    setBuyPlan(plan);
  };

  const handleCopyAccount = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(key);
      window.setTimeout(() => setCopiedField(null), 2000);
    } catch {
      // Clipboard fallback ignored if blocked
    }
  };

  const openNewPlanModal = () => {
    setEditingPlanId(null);
    setPlanForm({
      name: '',
      description: '',
      priceCop: '480000',
      lessonCount: '4',
      validityDays: '35',
      modality: 'mixto',
      conditions: '',
      colorTheme: 'ivory',
      highlightLabel: '',
    });
    setPlanModal(true);
  };

  const openEditPlanModal = (pl: PlanRow, idx: number) => {
    setEditingPlanId(pl.id);
    const resolvedTheme = resolvePlanTheme(pl, idx).key;
    setPlanForm({
      name: pl.name,
      description: pl.description || '',
      priceCop: String(Math.round(pl.priceCents / 100)),
      lessonCount: String(pl.lessonCount),
      validityDays: String(pl.validityDays),
      modality: pl.modality || 'mixto',
      conditions: pl.conditions || '',
      colorTheme: resolvedTheme,
      highlightLabel: pl.highlightLabel || '',
    });
    setPlanModal(true);
  };

  const savePlanMutation = useMutation({
    mutationFn: () => {
      const payload = {
        name: planForm.name,
        description: planForm.description || null,
        priceCents: Math.round(Number(planForm.priceCop) * 100),
        lessonCount: Number(planForm.lessonCount),
        validityDays: Number(planForm.validityDays),
        modality: planForm.modality,
        conditions: planForm.conditions || null,
        colorTheme: planForm.colorTheme,
        highlightLabel: planForm.highlightLabel.trim() || null,
      };
      if (editingPlanId) {
        return apiRequest(`/api/plans/${editingPlanId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      }
      return apiRequest('/api/plans', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    onSuccess: () => {
      const wasEdit = Boolean(editingPlanId);
      setPlanModal(false);
      setEditingPlanId(null);
      setFeedback({
        msg: wasEdit ? 'Plan actualizado correctamente.' : 'Plan configurado correctamente.',
        type: 'success',
      });
      queryClient.invalidateQueries({ queryKey: ['plans'] });
    },
    onError: (err: Error) => setFeedback({ msg: err.message, type: 'error' }),
  });

  const togglePlanActiveMutation = useMutation({
    mutationFn: ({ id, active }: { id: number; active: boolean }) =>
      apiRequest(`/api/plans/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ active }),
      }),
    onSuccess: () => {
      setFeedback({ msg: 'Estado del plan actualizado.', type: 'success' });
      queryClient.invalidateQueries({ queryKey: ['plans'] });
    },
    onError: (err: Error) => setFeedback({ msg: err.message, type: 'error' }),
  });

  const assignMutation = useMutation({
    mutationFn: () =>
      apiRequest('/api/packages', {
        method: 'POST',
        body: JSON.stringify({
          studentId: Number(assignForm.studentId),
          planId: Number(assignForm.planId),
          idempotencyKey: crypto.randomUUID(),
        }),
      }),
    onSuccess: () => {
      setAssignModal(false);
      setAssignForm({ studentId: '', planId: '' });
      setFeedback({ msg: 'Paquete asignado y movimiento inicial registrado.', type: 'success' });
      queryClient.invalidateQueries({ queryKey: ['packages'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err: Error) => setFeedback({ msg: err.message, type: 'error' }),
  });

  const purchaseMutation = useMutation({
    mutationFn: () =>
      apiRequest<{
        receipt?: { receiptNumber: string } | null;
        paymentStatus: 'paid' | 'pending';
      }>('/api/packages/purchase', {
        method: 'POST',
        body: JSON.stringify({
          studentId: Number(purchaseForm.studentId),
          planId: buyPlan?.id,
          paymentMethod: purchaseForm.paymentMethod,
          paymentStatus: canManage ? purchaseForm.paymentStatus : 'pending',
          referenceCode: purchaseForm.referenceCode.trim() || null,
          proofUrl: purchaseForm.proofUrl.trim() || null,
          proofNotes: purchaseForm.proofNotes.trim() || null,
          idempotencyKey: crypto.randomUUID(),
        }),
      }),
    onSuccess: (res) => {
      const planTitle = buyPlan?.name || 'el plan';
      setBuyPlan(null);
      setFeedback({
        msg: res.receipt?.receiptNumber
          ? `Compra completada: ${planTitle} activado y recibo ${res.receipt.receiptNumber} emitido.`
          : `Comprobante enviado para ${planTitle}. Tu paquete quedará activo apenas la escuela verifique el ingreso en Pagos.`,
        type: 'success',
      });
      queryClient.invalidateQueries({ queryKey: ['packages'] });
      queryClient.invalidateQueries({ queryKey: ['payments'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      queryClient.invalidateQueries({ queryKey: ['me'] });
    },
    onError: (err: Error) => setFeedback({ msg: err.message, type: 'error' }),
  });

  const adjustMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/api/packages/${adjustPkg?.id}/adjust`, {
        method: 'POST',
        body: JSON.stringify({
          sessionsDelta: Number(adjustForm.sessionsDelta),
          reason: adjustForm.reason,
          idempotencyKey: crypto.randomUUID(),
        }),
      }),
    onSuccess: () => {
      setAdjustPkg(null);
      setAdjustForm({ sessionsDelta: '1', reason: '' });
      setFeedback({ msg: 'Ajuste de saldo registrado en libro auditable.', type: 'success' });
      queryClient.invalidateQueries({ queryKey: ['packages'] });
    },
    onError: (err: Error) => setFeedback({ msg: err.message, type: 'error' }),
  });

  const packages = packagesData?.packages || [];
  const plans = plansData?.plans || [];
  const todayStr = toLocalDateInput();

  // Compute baseline per-lesson price from the lowest-session active plan for transparent savings %
  const basePerSessionCents = useMemo(() => {
    const activePlans = plans.filter((p) => p.active && p.lessonCount > 0 && p.priceCents > 0);
    if (activePlans.length === 0) return 0;
    return Math.max(...activePlans.map((p) => Math.round(p.priceCents / p.lessonCount)));
  }, [plans]);

  const filteredPackages = packages.filter((p) => {
    const isExpired = p.expiresAt < todayStr && p.status === 'active';
    const effectiveStatus = isExpired ? 'expired' : p.status;
    if (pkgStatusFilter && effectiveStatus !== pkgStatusFilter) return false;
    const q = pkgSearch.trim().toLowerCase();
    if (!q) return true;
    return p.studentName.toLowerCase().includes(q) || p.planName.toLowerCase().includes(q);
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Planes y Paquetes"
        subtitle="Elige el programa ideal según frecuencia semanal, compara el valor por sesión y adquiere paquetes al instante."
        action={
          canManage && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={openNewPlanModal}
                className="rounded-md border border-[#173C32]/25 bg-white px-3.5 py-2 text-xs font-medium text-[#102B25] hover:bg-[#EFE9DA] whitespace-nowrap transition-colors"
              >
                Nuevo plan
              </button>
              <button
                type="button"
                onClick={() => setAssignModal(true)}
                className="inline-flex items-center gap-2 rounded-md bg-[#173C32] px-4 py-2 text-xs font-medium text-[#FAF8F3] hover:bg-[#102B25] whitespace-nowrap transition-colors"
              >
                <Plus className="w-4 h-4 text-[#D4B46A]" />
                <span>Asignar paquete</span>
              </button>
            </div>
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
        <FeedbackBanner
          message={(error as Error)?.message || 'Error al cargar paquetes.'}
          type="error"
        />
      )}

      {/* Segmented Filter Control */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="w-full sm:w-auto grid grid-cols-2 sm:inline-flex items-center gap-1 p-1 rounded-md border border-[#173C32]/15 bg-[#EFE9DA]/80">
          <button
            type="button"
            onClick={() => setTab('plans')}
            className={`px-3 py-2 sm:px-3.5 sm:py-1.5 min-h-[40px] sm:min-h-0 text-xs font-medium rounded transition-all duration-150 active:scale-[0.98] truncate ${
              tab === 'plans' ? 'bg-[#173C32] text-[#FAF8F3] shadow-2xs' : 'text-[#465850] hover:text-[#102B25]'
            }`}
          >
            Catálogo ({plans.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('packages')}
            className={`px-3 py-2 sm:px-3.5 sm:py-1.5 min-h-[40px] sm:min-h-0 text-xs font-medium rounded transition-all duration-150 active:scale-[0.98] truncate ${
              tab === 'packages'
                ? 'bg-[#173C32] text-[#FAF8F3] shadow-2xs'
                : 'text-[#465850] hover:text-[#102B25]'
            }`}
          >
            Paquetes ({packages.length})
          </button>
        </div>

        {tab === 'packages' ? (
          <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto">
            <div className="relative flex-1 sm:flex-initial">
              <Search className="w-4 h-4 text-[#465850] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={pkgSearch}
                onChange={(e) => setPkgSearch(e.target.value)}
                placeholder="Buscar estudiante o plan..."
                className="w-full sm:w-56 min-h-[44px] sm:min-h-0 rounded-md border border-[#252A28]/25 bg-white pl-9 pr-3 py-2 sm:py-1.5 text-sm sm:text-xs text-[#1B221F] placeholder:text-[#55665E] focus:outline-none focus:border-[#173C32]"
              />
            </div>
            <select
              value={pkgStatusFilter}
              onChange={(e) => setPkgStatusFilter(e.target.value)}
              className="min-h-[44px] sm:min-h-0 rounded-md border border-[#252A28]/25 bg-white px-3 py-2 sm:py-1.5 text-sm sm:text-xs text-[#1B221F] focus:outline-none focus:border-[#173C32]"
            >
              <option value="">Todos los estados</option>
              <option value="active">Activos</option>
              <option value="pending_payment">Pendiente de pago</option>
              <option value="exhausted">Agotados</option>
              <option value="expired">Vencidos</option>
              <option value="cancelled">Cancelados</option>
            </select>
          </div>
        ) : (
          <p className="text-xs text-[#465850]">
            Pulsa el ícono de compra en cualquier plan para activarlo y generar su registro en Pagos.
          </p>
        )}
      </div>

      {tab === 'plans' ? (
        plansLoading ? (
          <SkeletonRows rows={4} />
        ) : plans.length === 0 ? (
          <EmptyState
            title="Sin planes en el catálogo"
            description="Crea tu primer plan de clases para ofrecer paquetes por niveles y tarifas."
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
            {plans.map((pl, idx) => {
              const theme = resolvePlanTheme(pl, idx);
              const highlight = resolveDefaultHighlight(pl, idx);
              const perClassCents =
                pl.lessonCount > 0 ? Math.round(pl.priceCents / pl.lessonCount) : pl.priceCents;
              const savingsPct =
                basePerSessionCents > 0 && perClassCents < basePerSessionCents
                  ? Math.round(((basePerSessionCents - perClassCents) / basePerSessionCents) * 100)
                  : 0;

              return (
                <article
                  key={pl.id}
                  style={{ '--stagger-index': idx } as React.CSSProperties}
                  className={`equus-stagger-item rounded-2xl overflow-hidden flex flex-col justify-between transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-1 ${theme.cardClass} ${
                    !pl.active ? 'opacity-65' : ''
                  }`}
                >
                  <div className="flex-1 flex flex-col">
                    {/* Thematic Header Band with Level Kicker & Direct Purchase Icon */}
                    <div className={`px-5 sm:px-6 py-4 flex items-start justify-between gap-3 ${theme.headerBandClass}`}>
                      <div className="min-w-0">
                        <p className={`text-xs font-semibold tracking-wide ${theme.kickerClass}`}>
                          {pl.active ? highlight : 'Plan inactivo'}
                        </p>
                        <p className={`text-xs mt-0.5 capitalize ${theme.mutedClass}`}>
                          Modalidad {pl.modality} · Vigencia {pl.validityDays} días
                        </p>
                      </div>

                      {canPurchase && pl.active && (
                        <button
                          type="button"
                          onClick={() => openDirectPurchase(pl)}
                          title={`Comprar ${pl.name} directamente`}
                          aria-label={`Comprar ${pl.name} directamente`}
                          className={`w-11 h-11 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center shrink-0 transition-all duration-150 hover:scale-105 active:scale-95 cursor-pointer ${theme.iconBtnClass}`}
                        >
                          <ShoppingBag className="w-4 h-4" />
                        </button>
                      )}
                    </div>

                    <div className="p-5 sm:p-6 flex-1 flex flex-col justify-between">
                      <div>
                        {/* Plan Title */}
                        <h3 className={`font-serif text-2xl font-semibold leading-snug ${theme.titleClass}`}>
                          {pl.name}
                        </h3>

                        {/* Pricing Anchor + Per-Session Value */}
                        <div className="mt-4">
                          <div className="flex items-baseline gap-2 flex-wrap">
                            <span
                              className={`font-serif text-3xl sm:text-[2.1rem] font-semibold tabular-nums leading-none ${theme.priceClass}`}
                            >
                              {formatCurrency(pl.priceCents)}
                            </span>
                            <span className={`text-xs ${theme.mutedClass}`}>
                              / {pl.lessonCount} {pl.lessonCount === 1 ? 'clase' : 'clases'}
                            </span>
                          </div>

                          <p className={`text-xs mt-2 tabular-nums ${theme.mutedClass}`}>
                            Valor por sesión:{' '}
                            <strong className={theme.titleClass}>
                              {formatCurrency(perClassCents)}
                            </strong>
                            {savingsPct >= 3 && (
                              <span className={`font-semibold ml-1.5 ${theme.savingsClass}`}>
                                · Ahorras {savingsPct}%
                              </span>
                            )}
                          </p>
                        </div>

                        {pl.description && (
                          <p className={`text-xs mt-4 leading-relaxed ${theme.bodyClass}`}>
                            {pl.description}
                          </p>
                        )}

                        {/* Clear Value Breakdown */}
                        <ul className={`mt-5 pt-4 border-t space-y-2 text-xs ${theme.dividerClass}`}>
                          <li className="flex items-center gap-2">
                            <Check className={`w-3.5 h-3.5 shrink-0 ${theme.checkClass}`} />
                            <span className={theme.bodyClass}>
                              {pl.lessonCount} sesiones acumulables en tu saldo
                            </span>
                          </li>
                          <li className="flex items-center gap-2">
                            <Check className={`w-3.5 h-3.5 shrink-0 ${theme.checkClass}`} />
                            <span className={theme.bodyClass}>
                              Vigencia garantizada por {pl.validityDays} días calendario
                            </span>
                          </li>
                          <li className="flex items-center gap-2">
                            <Check className={`w-3.5 h-3.5 shrink-0 ${theme.checkClass}`} />
                            <span className={theme.bodyClass}>
                              Control de asistencia e historial transparente
                            </span>
                          </li>
                        </ul>
                      </div>

                      {/* Direct Purchase CTA & Admin Controls */}
                      <div className={`space-y-3 pt-5 mt-6 border-t ${theme.dividerClass}`}>
                        {pl.conditions && (
                          <p className={`text-[11px] leading-relaxed ${theme.mutedClass}`}>
                            {pl.conditions}
                          </p>
                        )}

                        {canPurchase && pl.active && (
                          <button
                            type="button"
                            onClick={() => openDirectPurchase(pl)}
                            className={`w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-medium transition-all duration-150 active:scale-[0.98] cursor-pointer ${theme.ctaBtnClass}`}
                          >
                            <ShoppingBag className="w-4 h-4 shrink-0" />
                            <span>Comprar plan ahora</span>
                          </button>
                        )}

                        {canManage && (
                          <div className="flex items-center justify-between gap-2 text-xs pt-1">
                            <button
                              type="button"
                              onClick={() => openEditPlanModal(pl, idx)}
                              className={`inline-flex items-center gap-1 font-medium hover:underline ${theme.titleClass}`}
                            >
                              <Pencil className="w-3 h-3" />
                              <span>Editar borde y plan</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                togglePlanActiveMutation.mutate({ id: pl.id, active: !pl.active })
                              }
                              className={`${theme.mutedClass} hover:underline`}
                            >
                              {pl.active ? 'Desactivar' : 'Activar'}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )
      ) : pkgLoading ? (
        <SkeletonRows rows={5} />
      ) : filteredPackages.length === 0 ? (
        <EmptyState
          title="Sin paquetes asignados"
          description="Adquiere un plan desde el catálogo o ajusta los filtros de búsqueda."
          action={
            <button
              type="button"
              onClick={() => setTab('plans')}
              className="rounded-md bg-[#173C32] px-4 py-2 text-xs font-medium text-[#FAF8F3] hover:bg-[#102B25]"
            >
              Ver catálogo de planes
            </button>
          }
        />
      ) : (
        <SurfaceCard className="equus-page-enter overflow-hidden">
          {/* Mobile Card List */}
          <div className="md:hidden divide-y divide-[#173C32]/12">
            {filteredPackages.map((p) => {
              const isExpired = p.expiresAt < todayStr && p.status === 'active';
              const matchingPlan = plans.find((pl) => pl.id === p.planId && pl.active);
              const statusText =
                p.status === 'pending_payment'
                  ? 'Pendiente verificación'
                  : p.status === 'cancelled'
                    ? 'Cancelado'
                    : isExpired
                      ? 'Vencido'
                      : p.status === 'exhausted'
                        ? 'Agotado'
                        : 'Activo';

              return (
                <div key={p.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-medium text-sm text-[#102B25] truncate">{p.studentName}</p>
                      <p className="text-xs text-[#465850] truncate mt-0.5">{p.planName}</p>
                    </div>
                    <div className="text-right shrink-0 tabular-nums">
                      <p className="font-serif text-lg font-semibold text-[#173C32] leading-tight">
                        {p.remainingSessions} / {p.totalSessions}
                      </p>
                      <p className="text-[11px] text-[#465850]">
                        {p.usedSessions} {p.usedSessions === 1 ? 'usada' : 'usadas'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-xs tabular-nums">
                    <span className="text-[#465850]">Vence: {formatDate(p.expiresAt)}</span>
                    <span
                      className={
                        isExpired || p.status === 'cancelled'
                          ? 'text-[#9E2A2B] font-semibold'
                          : p.status === 'pending_payment'
                            ? 'text-[#7A5E26] font-semibold'
                            : 'text-[#173C32] font-semibold'
                      }
                    >
                      {statusText}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {canPurchase && matchingPlan && (
                      <button
                        type="button"
                        onClick={() => openDirectPurchase(matchingPlan, p.studentId)}
                        className="inline-flex items-center justify-center gap-1.5 rounded-md border border-[#B89A5A]/50 bg-[#FAF8F3] px-3 py-2 min-h-[40px] text-xs font-semibold text-[#7A5E26] active:scale-[0.98]"
                      >
                        <ShoppingBag className="w-3.5 h-3.5" />
                        <span>Comprar</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setHistoryPkg(p)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-md border border-[#173C32]/20 bg-white px-3 py-2 min-h-[40px] text-xs font-medium text-[#173C32] active:scale-[0.98]"
                    >
                      <History className="w-3.5 h-3.5" />
                      <span>Movimientos</span>
                    </button>
                    {canManage && (
                      <button
                        type="button"
                        onClick={() => setAdjustPkg(p)}
                        className="inline-flex items-center justify-center gap-1.5 rounded-md border border-[#173C32]/20 bg-white px-3 py-2 min-h-[40px] text-xs text-[#465850] active:scale-[0.98]"
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5" />
                        <span>Ajustar</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#173C32]/14 bg-[#EFE9DA]/45 text-xs text-[#465850]">
                  <th className="py-3.5 px-5 font-medium">Estudiante</th>
                  <th className="py-3.5 px-5 font-medium">Plan</th>
                  <th className="py-3.5 px-5 font-medium text-right">Disponibles</th>
                  <th className="py-3.5 px-5 font-medium text-right">Consumidas</th>
                  <th className="py-3.5 px-5 font-medium">Vigencia</th>
                  <th className="py-3.5 px-5 font-medium text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#173C32]/10">
                {filteredPackages.map((p) => {
                  const isExpired = p.expiresAt < todayStr && p.status === 'active';
                  const matchingPlan = plans.find((pl) => pl.id === p.planId && pl.active);
                  return (
                    <tr key={p.id} className="hover:bg-[#EFE9DA]/55 transition-colors">
                      <td className="py-3.5 px-5 font-medium text-[#102B25]">{p.studentName}</td>
                      <td className="py-3.5 px-5 text-[#252A28]">{p.planName}</td>
                      <td className="py-3.5 px-5 text-right tabular-nums font-semibold text-[#102B25]">
                        {p.remainingSessions} / {p.totalSessions}
                      </td>
                      <td className="py-3.5 px-5 text-right tabular-nums text-[#465850]">
                        {p.usedSessions}
                      </td>
                      <td className="py-3.5 px-5 text-xs tabular-nums">
                        <span
                          className={
                            isExpired || p.status === 'cancelled'
                              ? 'text-[#9E2A2B] font-medium'
                              : p.status === 'pending_payment'
                                ? 'text-[#7A5E26] font-semibold'
                                : 'text-[#465850]'
                          }
                        >
                          {formatDate(p.expiresAt)}{' '}
                          {p.status === 'pending_payment'
                            ? '· Pendiente verificación'
                            : p.status === 'cancelled'
                              ? '· Cancelado'
                              : isExpired
                                ? '· Vencido'
                                : p.status === 'exhausted'
                                  ? '· Agotado'
                                  : '· Activo'}
                        </span>
                      </td>
                      <td className="py-3.5 px-5 text-right space-x-3 whitespace-nowrap">
                        {canPurchase && matchingPlan && (
                          <button
                            type="button"
                            onClick={() => openDirectPurchase(matchingPlan, p.studentId)}
                            title="Comprar este plan nuevamente"
                            className="inline-flex items-center gap-1 text-xs font-semibold text-[#7A5E26] hover:text-[#102B25]"
                          >
                            <ShoppingBag className="w-3.5 h-3.5" />
                            <span>Comprar</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setHistoryPkg(p)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#173C32] hover:underline"
                        >
                          <History className="w-3.5 h-3.5" />
                          <span>Movimientos</span>
                        </button>
                        {canManage && (
                          <button
                            type="button"
                            onClick={() => setAdjustPkg(p)}
                            className="inline-flex items-center gap-1 text-xs text-[#465850] hover:text-[#102B25]"
                          >
                            <SlidersHorizontal className="w-3.5 h-3.5" />
                            <span>Ajustar</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </SurfaceCard>
      )}

      {/* Direct Purchase Modal (Nequi / Bancolombia / Bre-B + Receipt Proof) */}
      <EquusModal
        open={!!buyPlan}
        onClose={() => setBuyPlan(null)}
        title="Pagar y adquirir plan"
        subtitle={
          buyPlan
            ? `${buyPlan.name} · ${buyPlan.lessonCount} clases · ${formatCurrency(buyPlan.priceCents)}`
            : ''
        }
        maxWidth="max-w-lg"
      >
        {buyPlan &&
          (() => {
            const directCfg = me?.settings?.directPaymentConfigJson;
            const hasConfiguredAccounts = Boolean(
              directCfg?.nequiNumber ||
                directCfg?.bancolombiaAccount ||
                directCfg?.brebKey ||
                directCfg?.qrImageUrl
            );
            const isDirectTransfer =
              purchaseForm.paymentMethod === 'nequi' ||
              purchaseForm.paymentMethod === 'bancolombia' ||
              purchaseForm.paymentMethod === 'breb' ||
              purchaseForm.paymentMethod === 'transfer';
            const missingStudentProof =
              !canManage &&
              isDirectTransfer &&
              !purchaseForm.referenceCode.trim() &&
              !purchaseForm.proofUrl.trim();

            return (
              <div className="space-y-4">
                <div className="rounded-lg border border-[#B89A5A]/45 bg-[#EFE9DA]/60 p-4 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#7A5E26]">Resumen del paquete</p>
                    <p className="font-serif text-lg font-semibold text-[#102B25] truncate">
                      {buyPlan.name}
                    </p>
                    <p className="text-xs text-[#465850] mt-0.5 tabular-nums">
                      {buyPlan.lessonCount} sesiones · Vigencia {buyPlan.validityDays} días
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-serif text-2xl font-semibold text-[#173C32] tabular-nums">
                      {formatCurrency(buyPlan.priceCents)}
                    </p>
                    <p className="text-[11px] text-[#465850] tabular-nums">
                      {formatCurrency(
                        Math.round(buyPlan.priceCents / Math.max(1, buyPlan.lessonCount))
                      )}{' '}
                      / clase
                    </p>
                  </div>
                </div>

                {buyerStudents.length === 0 ? (
                  <p className="text-xs text-[#8F3A2B] bg-[#F8E7E4] rounded-md p-3">
                    Tu cuenta aún no tiene un estudiante vinculado para asociar la compra. Solicita al administrador vincular tu ficha desde Usuarios.
                  </p>
                ) : (
                  <>
                    <div>
                      <label className="block text-xs font-medium text-[#102B25] mb-1">
                        Estudiante beneficiario *
                      </label>
                      <select
                        value={purchaseForm.studentId}
                        onChange={(e) =>
                          setPurchaseForm({ ...purchaseForm, studentId: e.target.value })
                        }
                        className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F] focus:outline-none focus:border-[#173C32]"
                      >
                        <option value="">Seleccionar estudiante...</option>
                        {buyerStudents.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.firstName} {s.lastName}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Payment Method Selector */}
                    <div>
                      <label className="block text-xs font-medium text-[#102B25] mb-1.5">
                        ¿Cómo vas a pagar?
                      </label>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {(
                          [
                            ['nequi', 'Nequi'],
                            ['bancolombia', 'Bancolombia'],
                            ['breb', 'Llave Bre-B'],
                            ['transfer', 'Otra transferencia'],
                            ['cash', 'Efectivo en escuela'],
                          ] as const
                        ).map(([methodKey, label]) => {
                          const selected = purchaseForm.paymentMethod === methodKey;
                          return (
                            <button
                              key={methodKey}
                              type="button"
                              onClick={() =>
                                setPurchaseForm({ ...purchaseForm, paymentMethod: methodKey })
                              }
                              className={`rounded-md border px-3 py-2 text-xs font-medium text-left transition-colors ${
                                selected
                                  ? 'border-[#173C32] bg-[#173C32] text-[#FAF8F3]'
                                  : 'border-[#252A28]/20 bg-white text-[#102B25] hover:bg-[#EFE9DA]/60'
                              }`}
                            >
                              {label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* School Direct Payment Details */}
                    {isDirectTransfer && (
                      <div className="rounded-lg border border-[#173C32]/20 bg-white p-4 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-semibold text-[#102B25]">
                            Datos para transferir a {me?.school.name}
                          </p>
                          <span className="text-[11px] font-semibold text-[#173C32]">
                            0% comisión
                          </span>
                        </div>

                        {hasConfiguredAccounts ? (
                          <div className="space-y-2.5">
                            {directCfg?.nequiNumber && (
                              <div className="flex items-center justify-between gap-3 rounded-md bg-[#FAF8F3] px-3 py-2 border border-[#173C32]/12">
                                <div className="text-xs">
                                  <span className="text-[#465850]">Nequi: </span>
                                  <strong className="text-[#102B25] font-mono">
                                    {directCfg.nequiNumber}
                                  </strong>
                                </div>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleCopyAccount('nequi', directCfg.nequiNumber!)
                                  }
                                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#173C32] hover:underline shrink-0"
                                >
                                  {copiedField === 'nequi' ? (
                                    <>
                                      <Check className="w-3 h-3" />
                                      <span>Copiado</span>
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="w-3 h-3" />
                                      <span>Copiar</span>
                                    </>
                                  )}
                                </button>
                              </div>
                            )}

                            {directCfg?.bancolombiaAccount && (
                              <div className="flex items-center justify-between gap-3 rounded-md bg-[#FAF8F3] px-3 py-2 border border-[#173C32]/12">
                                <div className="text-xs">
                                  <span className="text-[#465850]">
                                    Bancolombia ({directCfg.bancolombiaAccountType || 'Ahorros'}):{' '}
                                  </span>
                                  <strong className="text-[#102B25] font-mono">
                                    {directCfg.bancolombiaAccount}
                                  </strong>
                                </div>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleCopyAccount(
                                      'bancolombia',
                                      directCfg.bancolombiaAccount!
                                    )
                                  }
                                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#173C32] hover:underline shrink-0"
                                >
                                  {copiedField === 'bancolombia' ? (
                                    <>
                                      <Check className="w-3 h-3" />
                                      <span>Copiado</span>
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="w-3 h-3" />
                                      <span>Copiar</span>
                                    </>
                                  )}
                                </button>
                              </div>
                            )}

                            {directCfg?.brebKey && (
                              <div className="flex items-center justify-between gap-3 rounded-md bg-[#FAF8F3] px-3 py-2 border border-[#173C32]/12">
                                <div className="text-xs">
                                  <span className="text-[#465850]">Llave Bre-B: </span>
                                  <strong className="text-[#102B25] font-mono">
                                    {directCfg.brebKey}
                                  </strong>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => void handleCopyAccount('breb', directCfg.brebKey!)}
                                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#173C32] hover:underline shrink-0"
                                >
                                  {copiedField === 'breb' ? (
                                    <>
                                      <Check className="w-3 h-3" />
                                      <span>Copiado</span>
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="w-3 h-3" />
                                      <span>Copiar</span>
                                    </>
                                  )}
                                </button>
                              </div>
                            )}

                            {(directCfg?.accountHolderName || directCfg?.accountHolderDocument) && (
                              <p className="text-[11px] text-[#465850]">
                                Titular:{' '}
                                <strong className="text-[#102B25]">
                                  {directCfg.accountHolderName || 'Escuela'}
                                </strong>
                                {directCfg.accountHolderDocument
                                  ? ` · Doc: ${directCfg.accountHolderDocument}`
                                  : ''}
                              </p>
                            )}

                            {directCfg?.qrImageUrl && isSafeImageUrl(directCfg.qrImageUrl) && (
                              <div className="pt-1 flex flex-col items-center rounded-md border border-[#173C32]/12 bg-[#FAF8F3] p-3">
                                <img
                                  src={directCfg.qrImageUrl}
                                  alt="Código QR para pago"
                                  className="w-40 h-40 object-contain rounded bg-white border border-[#173C32]/10"
                                />
                                <p className="text-[11px] text-[#465850] mt-1.5">
                                  Escanea este QR desde Nequi o Bancolombia
                                </p>
                              </div>
                            )}

                            {directCfg?.instructions && (
                              <p className="text-[11px] text-[#465850] leading-relaxed">
                                {directCfg.instructions}
                              </p>
                            )}
                          </div>
                        ) : (
                          <div className="text-xs text-[#465850] space-y-1.5">
                            <p>
                              La escuela aún no ha registrado su número de Nequi, cuenta Bancolombia o QR en Configuración.
                            </p>
                            {canManage && (
                              <Link
                                to="/configuracion"
                                className="inline-block font-semibold text-[#173C32] hover:underline"
                              >
                                Configurar cuentas Nequi / Bancolombia →
                              </Link>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {canManage && (
                      <div>
                        <label className="block text-xs font-medium text-[#102B25] mb-1">
                          Estado del cobro
                        </label>
                        <select
                          value={purchaseForm.paymentStatus}
                          onChange={(e) =>
                            setPurchaseForm({
                              ...purchaseForm,
                              paymentStatus: e.target.value as 'paid' | 'pending',
                            })
                          }
                          className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F] focus:outline-none focus:border-[#173C32]"
                        >
                          <option value="paid">Pagado y verificado (activar clases ahora)</option>
                          <option value="pending">Pendiente de verificación</option>
                        </select>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-[#102B25] mb-1">
                          N.º de referencia o aprobación {!canManage && isDirectTransfer ? '*' : '(opcional)'}
                        </label>
                        <input
                          value={purchaseForm.referenceCode}
                          onChange={(e) =>
                            setPurchaseForm({ ...purchaseForm, referenceCode: e.target.value })
                          }
                          placeholder="Ej. M1234567 o CUS"
                          className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F] placeholder:text-[#55665E] focus:outline-none focus:border-[#173C32]"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-[#102B25] mb-1">
                          Nota o titular que envía (opcional)
                        </label>
                        <input
                          value={purchaseForm.proofNotes}
                          onChange={(e) =>
                            setPurchaseForm({ ...purchaseForm, proofNotes: e.target.value })
                          }
                          placeholder="Ej. Transferido desde Nequi de Ana"
                          className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F] placeholder:text-[#55665E] focus:outline-none focus:border-[#173C32]"
                        />
                      </div>
                    </div>

                    {isDirectTransfer && (
                      <PhotoUploadField
                        value={purchaseForm.proofUrl}
                        onChange={(val) => setPurchaseForm({ ...purchaseForm, proofUrl: val })}
                        nameForPreview="Comprobante"
                        label="Captura del comprobante (recomendado)"
                        allowUrlInput={false}
                      />
                    )}

                    {!canManage && (
                      <p className="text-[11px] text-[#465850] leading-relaxed">
                        {isDirectTransfer
                          ? 'Adjunta la captura o escribe la referencia de tu transferencia. Apenas la escuela verifique el pago, tu paquete se activará automáticamente y recibirás una notificación.'
                          : 'El pago quedará registrado como pendiente para recibirlo en la escuela.'}
                      </p>
                    )}
                  </>
                )}

                <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 sm:gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setBuyPlan(null)}
                    className="w-full sm:w-auto min-h-[44px] px-4 py-2.5 text-sm rounded-md border border-[#173C32]/25 bg-white text-[#102B25] hover:bg-[#EFE9DA]"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={
                      !purchaseForm.studentId || missingStudentProof || purchaseMutation.isPending
                    }
                    onClick={() => purchaseMutation.mutate()}
                    className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium rounded-md bg-[#173C32] text-[#FAF8F3] hover:bg-[#102B25] disabled:opacity-50"
                  >
                    <CreditCard className="w-4 h-4 text-[#D4B46A] shrink-0" />
                    <span>
                      {purchaseMutation.isPending
                        ? 'Enviando...'
                        : canManage && purchaseForm.paymentStatus === 'paid'
                          ? `Registrar y activar (${formatCurrency(buyPlan.priceCents)})`
                          : `Enviar comprobante (${formatCurrency(buyPlan.priceCents)})`}
                    </span>
                  </button>
                </div>
              </div>
            );
          })()}
      </EquusModal>

      {/* Create / Edit Plan Modal */}
      <EquusModal
        open={planModal}
        onClose={() => {
          setPlanModal(false);
          setEditingPlanId(null);
        }}
        title={editingPlanId ? 'Editar plan del catálogo' : 'Configurar nuevo plan'}
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#102B25] mb-1">
                Nombre del plan *
              </label>
              <input
                value={planForm.name}
                onChange={(e) => setPlanForm({ ...planForm, name: e.target.value })}
                className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F] focus:outline-none focus:border-[#173C32]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#102B25] mb-1">Modalidad</label>
              <select
                value={planForm.modality}
                onChange={(e) => setPlanForm({ ...planForm, modality: e.target.value })}
                className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F] focus:outline-none focus:border-[#173C32]"
              >
                <option value="mixto">Mixto (individual / grupal)</option>
                <option value="individual">Individual</option>
                <option value="grupal">Grupal</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#102B25] mb-1">Precio (COP)</label>
              <input
                type="number"
                value={planForm.priceCop}
                onChange={(e) => setPlanForm({ ...planForm, priceCop: e.target.value })}
                className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F] focus:outline-none focus:border-[#173C32]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#102B25] mb-1">N.º clases</label>
              <input
                type="number"
                value={planForm.lessonCount}
                onChange={(e) => setPlanForm({ ...planForm, lessonCount: e.target.value })}
                className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F] focus:outline-none focus:border-[#173C32]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#102B25] mb-1">
                Vigencia (días)
              </label>
              <input
                type="number"
                value={planForm.validityDays}
                onChange={(e) => setPlanForm({ ...planForm, validityDays: e.target.value })}
                className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F] focus:outline-none focus:border-[#173C32]"
              />
            </div>
          </div>

          {/* Marketing Tier Color & Highlight Label */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#102B25] mb-1.5">
                Color comercial de la tarjeta
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(['ivory', 'forest', 'gold', 'terracotta'] as PlanColorTheme[]).map((themeKey) => {
                  const cfg = PLAN_THEME_CONFIG[themeKey];
                  const selected = planForm.colorTheme === themeKey;
                  return (
                    <button
                      key={themeKey}
                      type="button"
                      onClick={() => setPlanForm({ ...planForm, colorTheme: themeKey })}
                      className={`flex items-center gap-2 rounded-md border px-2.5 py-2 text-xs text-left transition-colors ${
                        selected
                          ? 'border-[#102B25] bg-[#EFE9DA] font-semibold text-[#102B25]'
                          : 'border-[#252A28]/20 bg-white text-[#465850] hover:bg-[#FAF8F3]'
                      }`}
                    >
                      <span className={`w-3.5 h-3.5 rounded-sm border shrink-0 ${cfg.swatchBg}`} />
                      <span className="truncate">{cfg.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#102B25] mb-1.5">
                Etiqueta destacada (marketing)
              </label>
              <input
                value={planForm.highlightLabel}
                onChange={(e) => setPlanForm({ ...planForm, highlightLabel: e.target.value })}
                placeholder="Ej. Más elegido, Recomendado..."
                maxLength={40}
                className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F] placeholder:text-[#55665E] focus:outline-none focus:border-[#173C32]"
              />
              <p className="text-[11px] text-[#465850] mt-1">
                Aparece en el encabezado de la tarjeta para destacar el plan.
              </p>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#102B25] mb-1">Descripción</label>
            <textarea
              rows={2}
              value={planForm.description}
              onChange={(e) => setPlanForm({ ...planForm, description: e.target.value })}
              className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F] focus:outline-none focus:border-[#173C32]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#102B25] mb-1">Condiciones</label>
            <input
              value={planForm.conditions}
              onChange={(e) => setPlanForm({ ...planForm, conditions: e.target.value })}
              className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F] focus:outline-none focus:border-[#173C32]"
            />
          </div>
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 sm:gap-3 pt-2">
            <button
              type="button"
              onClick={() => {
                setPlanModal(false);
                setEditingPlanId(null);
              }}
              className="w-full sm:w-auto min-h-[44px] px-4 py-2.5 text-sm rounded-md border border-[#173C32]/25 bg-white text-[#102B25] hover:bg-[#EFE9DA]"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={!planForm.name.trim() || savePlanMutation.isPending}
              onClick={() => savePlanMutation.mutate()}
              className="w-full sm:w-auto min-h-[44px] px-5 py-2.5 text-sm font-medium rounded-md bg-[#173C32] text-[#FAF8F3] hover:bg-[#102B25] disabled:opacity-50"
            >
              {savePlanMutation.isPending
                ? 'Guardando...'
                : editingPlanId
                  ? 'Actualizar plan'
                  : 'Guardar plan'}
            </button>
          </div>
        </div>
      </EquusModal>

      {/* Assign Package Modal (without immediate payment record) */}
      <EquusModal
        open={assignModal}
        onClose={() => setAssignModal(false)}
        title="Asignar paquete a estudiante"
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#102B25] mb-1">Estudiante *</label>
            <select
              value={assignForm.studentId}
              onChange={(e) => setAssignForm({ ...assignForm, studentId: e.target.value })}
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
            <label className="block text-xs font-medium text-[#102B25] mb-1">Plan *</label>
            <select
              value={assignForm.planId}
              onChange={(e) => setAssignForm({ ...assignForm, planId: e.target.value })}
              className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F] focus:outline-none focus:border-[#173C32]"
            >
              <option value="">Seleccionar...</option>
              {plans
                .filter((p) => p.active)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.lessonCount} clases · {formatCurrency(p.priceCents)})
                  </option>
                ))}
            </select>
          </div>
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 sm:gap-3 pt-2">
            <button
              type="button"
              onClick={() => setAssignModal(false)}
              className="w-full sm:w-auto min-h-[44px] px-4 py-2.5 text-sm rounded-md border border-[#173C32]/25 bg-white text-[#102B25] hover:bg-[#EFE9DA]"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={!assignForm.studentId || !assignForm.planId || assignMutation.isPending}
              onClick={() => assignMutation.mutate()}
              className="w-full sm:w-auto min-h-[44px] px-5 py-2.5 text-sm font-medium rounded-md bg-[#173C32] text-[#FAF8F3] hover:bg-[#102B25] disabled:opacity-50"
            >
              {assignMutation.isPending ? 'Asignando...' : 'Asignar paquete'}
            </button>
          </div>
        </div>
      </EquusModal>

      {/* Adjust Package Modal */}
      <EquusModal
        open={!!adjustPkg}
        onClose={() => setAdjustPkg(null)}
        title="Ajuste auditable de sesiones"
        subtitle={adjustPkg ? `${adjustPkg.studentName} · Saldo actual: ${adjustPkg.remainingSessions}` : ''}
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#102B25] mb-1">
              Delta de sesiones (positivo suma, negativo descuenta)
            </label>
            <input
              type="number"
              value={adjustForm.sessionsDelta}
              onChange={(e) => setAdjustForm({ ...adjustForm, sessionsDelta: e.target.value })}
              className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F] focus:outline-none focus:border-[#173C32]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#102B25] mb-1">
              Motivo obligatorio *
            </label>
            <textarea
              rows={2}
              value={adjustForm.reason}
              onChange={(e) => setAdjustForm({ ...adjustForm, reason: e.target.value })}
              placeholder="Ej. Reposición por lluvia"
              className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F] placeholder:text-[#55665E] focus:outline-none focus:border-[#173C32]"
            />
          </div>
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 sm:gap-3 pt-2">
            <button
              type="button"
              onClick={() => setAdjustPkg(null)}
              className="w-full sm:w-auto min-h-[44px] px-4 py-2.5 text-sm rounded-md border border-[#173C32]/25 bg-white text-[#102B25] hover:bg-[#EFE9DA]"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={adjustForm.reason.trim().length < 4 || adjustMutation.isPending}
              onClick={() => adjustMutation.mutate()}
              className="w-full sm:w-auto min-h-[44px] px-5 py-2.5 text-sm font-medium rounded-md bg-[#173C32] text-[#FAF8F3] hover:bg-[#102B25] disabled:opacity-50"
            >
              {adjustMutation.isPending ? 'Aplicando...' : 'Aplicar ajuste'}
            </button>
          </div>
        </div>
      </EquusModal>

      {/* Package Transactions Ledger Modal */}
      <EquusModal
        open={!!historyPkg}
        onClose={() => setHistoryPkg(null)}
        title="Libro de movimientos del paquete"
        subtitle={historyPkg ? `${historyPkg.studentName} · ${historyPkg.planName}` : ''}
      >
        {txLoading ? (
          <SkeletonRows rows={4} />
        ) : (
          <div className="divide-y divide-[#173C32]/12">
            {(txData?.transactions || []).map((tx) => (
              <div key={tx.id} className="py-3 flex items-center justify-between gap-4 text-xs">
                <div>
                  <p className="font-medium text-[#102B25]">{tx.reason}</p>
                  <p className="text-[#465850] mt-0.5">
                    {tx.transactionType} · {formatDateTime(tx.createdAt)}
                  </p>
                </div>
                <div className="text-right tabular-nums shrink-0">
                  <p
                    className={`font-semibold ${
                      tx.sessionsDelta > 0 ? 'text-[#173C32]' : 'text-[#9E2A2B]'
                    }`}
                  >
                    {tx.sessionsDelta > 0 ? `+${tx.sessionsDelta}` : tx.sessionsDelta}
                  </p>
                  <p className="text-[#465850]">Saldo: {tx.balanceAfter}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </EquusModal>
    </div>
  );
};
