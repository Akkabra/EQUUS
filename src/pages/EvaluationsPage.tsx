import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Plus, Trash2 } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { formatDate, toLocalDateInput } from '../lib/formatters.ts';
import {
  EmptyState,
  EquusModal,
  FeedbackBanner,
  PageHeader,
  SkeletonRows,
  SurfaceCard,
} from '../components/UI.tsx';

interface Criterion {
  id: number;
  name: string;
  category: string;
  maxScore: number;
  weight: string;
}

interface TemplateRow {
  id: number;
  name: string;
  level: string;
  description: string | null;
  active: boolean;
  criteria: Criterion[];
}

interface EvaluationRow {
  id: number;
  studentId: number;
  studentName: string;
  studentLevel: string;
  instructorName: string;
  templateName: string;
  evaluatedAt: string;
  overallScore: string;
  recommendedLevel: string | null;
  observations: string | null;
  results: Array<{
    id: number;
    criterionName: string;
    category: string;
    maxScore: number;
    score: number;
  }>;
}

interface NewCriterionDraft {
  name: string;
  category: string;
  maxScore: number;
  weight: number;
}

export const EvaluationsPage: React.FC = () => {
  const { me } = useAuth();
  const queryClient = useQueryClient();
  const canEvaluate =
    me?.role === 'owner' || me?.role === 'admin' || me?.role === 'instructor';
  const isAdmin = me?.role === 'owner' || me?.role === 'admin';

  const [tab, setTab] = useState<'evaluations' | 'templates'>('evaluations');
  const [evalModal, setEvalModal] = useState(false);
  const [templateModal, setTemplateModal] = useState(false);
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [feedback, setFeedback] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);

  const levels = me?.settings?.equestrianLevelsJson || [
    'Iniciación',
    'Básico',
    'Intermedio',
    'Avanzado',
    'Competitivo',
  ];

  const [form, setForm] = useState({
    studentId: '',
    instructorId: '',
    templateId: '',
    evaluatedAt: toLocalDateInput(),
    recommendedLevel: '',
    promoteStudentLevel: false,
    observations: '',
    scores: {} as Record<number, number>,
  });

  const [templateForm, setTemplateForm] = useState({
    name: '',
    level: levels[0] || 'Iniciación',
    description: '',
    criteria: [
      { name: 'Postura y asiento', category: 'Técnica', maxScore: 10, weight: 1 },
      { name: 'Control de riendas y transiciones', category: 'Control', maxScore: 10, weight: 1 },
      { name: 'Seguridad y manejo ecuestre', category: 'Seguridad', maxScore: 10, weight: 1 },
    ] as NewCriterionDraft[],
  });

  const {
    data: evalsData,
    isLoading,
    isError: evalsIsError,
    error: evalsError,
  } = useQuery<{ evaluations: EvaluationRow[] }>({
    queryKey: ['evaluations'],
    queryFn: () => apiRequest('/api/evaluations'),
  });

  const {
    data: templatesData,
    isLoading: templatesLoading,
    isError: templatesIsError,
    error: templatesError,
  } = useQuery<{ templates: TemplateRow[] }>({
    queryKey: ['evaluation-templates'],
    queryFn: () => apiRequest('/api/evaluation-templates'),
  });

  const { data: studentsData } = useQuery<{
    students: Array<{ id: number; firstName: string; lastName: string; level: string; status: string }>;
  }>({
    queryKey: ['students'],
    queryFn: () => apiRequest('/api/students'),
  });

  const { data: instructorsData } = useQuery<{
    instructors: Array<{ id: number; firstName: string; lastName: string }>;
  }>({
    queryKey: ['instructors'],
    queryFn: () => apiRequest('/api/instructors'),
    enabled: canEvaluate,
  });

  const buildInitialScores = (tpl?: TemplateRow): Record<number, number> => {
    const scores: Record<number, number> = {};
    tpl?.criteria.forEach((c) => {
      scores[c.id] = Math.min(8, c.maxScore);
    });
    return scores;
  };

  const createMutation = useMutation({
    mutationFn: () => {
      const tpl = templatesData?.templates.find((t) => t.id === Number(form.templateId));
      const criteria = tpl?.criteria || [];
      return apiRequest('/api/evaluations', {
        method: 'POST',
        body: JSON.stringify({
          studentId: Number(form.studentId),
          instructorId: Number(form.instructorId),
          templateId: Number(form.templateId),
          evaluatedAt: form.evaluatedAt,
          recommendedLevel: form.recommendedLevel || null,
          promoteStudentLevel: form.promoteStudentLevel,
          observations: form.observations || null,
          scores: criteria.map((c) => ({
            criterionId: c.id,
            score: Math.min(c.maxScore, Math.max(0, form.scores[c.id] ?? Math.min(8, c.maxScore))),
          })),
        }),
      });
    },
    onSuccess: () => {
      setEvalModal(false);
      setFeedback({ msg: 'Evaluación registrada y promedio ponderado calculado.', type: 'success' });
      queryClient.invalidateQueries({ queryKey: ['evaluations'] });
      queryClient.invalidateQueries({ queryKey: ['students'] });
    },
    onError: (err: Error) => setFeedback({ msg: err.message, type: 'error' }),
  });

  const createTemplateMutation = useMutation({
    mutationFn: () =>
      apiRequest('/api/evaluation-templates', {
        method: 'POST',
        body: JSON.stringify({
          name: templateForm.name.trim(),
          level: templateForm.level,
          description: templateForm.description.trim() || null,
          criteria: templateForm.criteria.map((c) => ({
            name: c.name.trim(),
            category: c.category.trim(),
            maxScore: Number(c.maxScore),
            weight: Number(c.weight),
          })),
        }),
      }),
    onSuccess: () => {
      setTemplateModal(false);
      setFeedback({ msg: 'Plantilla de evaluación creada correctamente.', type: 'success' });
      queryClient.invalidateQueries({ queryKey: ['evaluation-templates'] });
    },
    onError: (err: Error) => setFeedback({ msg: err.message, type: 'error' }),
  });

  const toggleTemplateMutation = useMutation({
    mutationFn: ({ id, active }: { id: number; active: boolean }) =>
      apiRequest(`/api/evaluation-templates/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ active }),
      }),
    onSuccess: () => {
      setFeedback({ msg: 'Estado de la plantilla actualizado.', type: 'success' });
      queryClient.invalidateQueries({ queryKey: ['evaluation-templates'] });
    },
    onError: (err: Error) => setFeedback({ msg: err.message, type: 'error' }),
  });

  const evaluations = evalsData?.evaluations || [];
  const templates = templatesData?.templates || [];
  const activeTemplates = templates.filter((t) => t.active !== false);

  const filteredEvals = selectedStudentId
    ? evaluations.filter((e) => e.studentId === Number(selectedStudentId))
    : evaluations;

  const progressSeries = [...filteredEvals]
    .reverse()
    .map((e) => ({
      date: formatDate(e.evaluatedAt),
      score: Number(e.overallScore),
      student: e.studentName,
    }));

  const selectedTemplate =
    activeTemplates.find((t) => t.id === Number(form.templateId)) || activeTemplates[0];

  const canSubmitTemplate =
    templateForm.name.trim().length >= 2 &&
    templateForm.criteria.length > 0 &&
    templateForm.criteria.every(
      (c) => c.name.trim().length >= 2 && c.category.trim().length >= 2 && c.maxScore >= 5 && c.weight >= 0.1
    );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Evaluaciones y Progreso"
        subtitle="Rúbricas técnicas personalizables, niveles formativos y evolución histórica del jinete."
        action={
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            {isAdmin && (
              <button
                type="button"
                onClick={() => {
                  setTemplateForm({
                    name: '',
                    level: levels[0] || 'Iniciación',
                    description: '',
                    criteria: [
                      { name: 'Postura y asiento', category: 'Técnica', maxScore: 10, weight: 1 },
                      { name: 'Control de riendas y transiciones', category: 'Control', maxScore: 10, weight: 1 },
                      { name: 'Seguridad y manejo ecuestre', category: 'Seguridad', maxScore: 10, weight: 1 },
                    ],
                  });
                  setTemplateModal(true);
                }}
                className="flex-1 sm:flex-initial min-h-[42px] inline-flex items-center justify-center gap-2 rounded-md border border-[#173C32]/25 bg-white px-4 py-2 text-sm font-medium text-[#102B25] hover:bg-[#EFE9DA] whitespace-nowrap transition-colors"
              >
                <Plus className="w-4 h-4 text-[#7A5E26]" />
                <span>Nueva rúbrica</span>
              </button>
            )}
            {canEvaluate && (
              <button
                type="button"
                onClick={() => {
                  const tpl = activeTemplates[0];
                  const inst = instructorsData?.instructors[0];
                  setForm({
                    studentId: '',
                    instructorId: inst ? String(inst.id) : '',
                    templateId: tpl ? String(tpl.id) : '',
                    evaluatedAt: toLocalDateInput(),
                    recommendedLevel: '',
                    promoteStudentLevel: false,
                    observations: '',
                    scores: buildInitialScores(tpl),
                  });
                  setEvalModal(true);
                }}
                className="flex-1 sm:flex-initial min-h-[42px] inline-flex items-center justify-center gap-2 rounded-md bg-[#173C32] px-4 py-2 text-sm font-medium text-[#FAF8F3] hover:bg-[#102B25] whitespace-nowrap transition-colors"
              >
                <Plus className="w-4 h-4 text-[#D4B46A]" />
                <span>Nueva evaluación</span>
              </button>
            )}
          </div>
        }
      />

      {feedback && (
        <FeedbackBanner
          message={feedback.msg}
          type={feedback.type}
          onDismiss={() => setFeedback(null)}
        />
      )}

      {(evalsIsError || templatesIsError) && (
        <FeedbackBanner
          message={
            (evalsError as Error)?.message ||
            (templatesError as Error)?.message ||
            'No se pudo cargar la información de evaluaciones.'
          }
          type="error"
        />
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        {isAdmin && (
          <div className="flex flex-nowrap overflow-x-auto max-w-full equus-scrollbar-none gap-1 p-1 rounded-md border border-[#173C32]/15 bg-[#EFE9DA]/80 w-full sm:w-fit">
            <button
              type="button"
              onClick={() => setTab('evaluations')}
              className={`flex-1 sm:flex-initial px-3 py-2 sm:py-1.5 min-h-[38px] sm:min-h-0 text-xs font-medium rounded whitespace-nowrap transition-colors ${
                tab === 'evaluations' ? 'bg-[#173C32] text-[#FAF8F3]' : 'text-[#465850] hover:text-[#102B25]'
              }`}
            >
              Evaluaciones ({evaluations.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('templates')}
              className={`flex-1 sm:flex-initial px-3 py-2 sm:py-1.5 min-h-[38px] sm:min-h-0 text-xs font-medium rounded whitespace-nowrap transition-colors ${
                tab === 'templates' ? 'bg-[#173C32] text-[#FAF8F3]' : 'text-[#465850] hover:text-[#102B25]'
              }`}
            >
              Rúbricas y criterios ({templates.length})
            </button>
          </div>
        )}

        {tab === 'evaluations' && (
          <select
            value={selectedStudentId}
            onChange={(e) => setSelectedStudentId(e.target.value)}
            className="w-full sm:w-auto min-h-[44px] sm:min-h-0 rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F] focus:outline-none focus:border-[#173C32]"
          >
            <option value="">Todos los estudiantes</option>
            {studentsData?.students.map((s) => (
              <option key={s.id} value={s.id}>
                {s.firstName} {s.lastName} ({s.level})
              </option>
            ))}
          </select>
        )}
      </div>

      {tab === 'evaluations' ? (
        <>
          {progressSeries.length > 0 && (
            <SurfaceCard className="p-4 sm:p-6">
              <h2 className="font-serif text-lg sm:text-xl font-semibold text-[#102B25]">
                Evolución de desempeño (escala /10)
              </h2>
              <p className="text-xs text-[#465850] mb-4">
                Tendencia de calificaciones ponderadas en el tiempo
              </p>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={progressSeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(23,60,50,0.12)" />
                    <XAxis dataKey="date" tick={{ fontSize: 12, fill: '#465850' }} />
                    <YAxis domain={[0, 10]} tick={{ fontSize: 12, fill: '#465850' }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#102B25',
                        borderColor: 'rgba(212, 180, 106, 0.35)',
                        borderRadius: '0.5rem',
                        color: '#FAF8F3',
                        fontSize: '12px',
                      }}
                      itemStyle={{ color: '#D4B46A' }}
                      labelStyle={{ color: '#FAF8F3', fontWeight: 600 }}
                      formatter={(value) => [`${value} / 10`, 'Puntaje']}
                    />
                    <Line
                      type="monotone"
                      dataKey="score"
                      name="Puntaje"
                      stroke="#173C32"
                      strokeWidth={2.5}
                      dot={{ fill: '#B89A5A', stroke: '#173C32', strokeWidth: 1.5, r: 4 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </SurfaceCard>
          )}

          {isLoading ? (
            <SkeletonRows rows={4} />
          ) : filteredEvals.length === 0 ? (
            <EmptyState
              title="Sin evaluaciones registradas"
              description="Evalúa la postura, equilibrio, manejo de riendas, control y seguridad de tus estudiantes."
            />
          ) : (
            <div className="space-y-4">
              {filteredEvals.map((ev) => (
                <SurfaceCard key={ev.id} className="p-4 sm:p-6 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#173C32]/12 pb-3 sm:pb-4">
                    <div>
                      <h3 className="font-serif text-xl sm:text-2xl font-semibold text-[#102B25]">
                        {ev.studentName}
                      </h3>
                      <p className="text-xs text-[#465850] mt-0.5">
                        {ev.templateName} · Instructor: {ev.instructorName} · {formatDate(ev.evaluatedAt)}
                      </p>
                    </div>
                    <div className="sm:text-right">
                      <p className="text-2xl font-semibold text-[#173C32] tabular-nums">
                        {ev.overallScore} / 10
                      </p>
                      <p className="text-xs text-[#465850]">
                        Nivel actual: {ev.studentLevel}
                        {ev.recommendedLevel ? ` · Recomendado: ${ev.recommendedLevel}` : ''}
                      </p>
                    </div>
                  </div>

                  {ev.results.length > 0 && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      {ev.results.map((r) => (
                        <div key={r.id} className="text-xs border-b border-[#173C32]/10 pb-2">
                          <p className="text-[#465850] truncate">{r.criterionName}</p>
                          <p className="text-sm font-semibold text-[#102B25] tabular-nums mt-0.5">
                            {r.score} / {r.maxScore}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}

                  {ev.observations && (
                    <p className="text-sm text-[#252A28] pt-2">{ev.observations}</p>
                  )}
                </SurfaceCard>
              ))}
            </div>
          )}
        </>
      ) : (
        <div className="space-y-4">
          {templatesLoading ? (
            <SkeletonRows rows={3} />
          ) : templates.length === 0 ? (
            <EmptyState
              title="Sin plantillas de evaluación"
              description="Crea una rúbrica con criterios ponderados para estandarizar las evaluaciones."
            />
          ) : (
            templates.map((tpl) => (
              <SurfaceCard key={tpl.id} className="p-4 sm:p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#173C32]/12 pb-3">
                  <div>
                    <h3 className="font-serif text-xl sm:text-2xl font-semibold text-[#102B25]">{tpl.name}</h3>
                    <p className="text-xs text-[#465850] mt-0.5">
                      Nivel objetivo: {tpl.level} · {tpl.active !== false ? 'Activa' : 'Inactiva'} ·{' '}
                      {tpl.criteria.length} criterios
                    </p>
                    {tpl.description && (
                      <p className="text-xs text-[#252A28] mt-1">{tpl.description}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={toggleTemplateMutation.isPending}
                    onClick={() =>
                      toggleTemplateMutation.mutate({ id: tpl.id, active: tpl.active === false })
                    }
                    className="min-h-[40px] sm:min-h-0 rounded-md border border-[#173C32]/25 bg-white px-3.5 py-2 sm:py-1.5 text-xs font-medium text-[#102B25] hover:bg-[#EFE9DA] whitespace-nowrap self-start sm:self-center"
                  >
                    {tpl.active !== false ? 'Desactivar' : 'Activar'}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {tpl.criteria.map((c) => (
                    <div key={c.id} className="text-xs border-b border-[#173C32]/10 pb-2">
                      <p className="font-medium text-[#102B25]">{c.name}</p>
                      <p className="text-[#465850] tabular-nums">
                        {c.category} · Máx. {c.maxScore} · Peso {c.weight}
                      </p>
                    </div>
                  ))}
                </div>
              </SurfaceCard>
            ))
          )}
        </div>
      )}

      {/* Registrar Evaluación Modal */}
      <EquusModal
        open={evalModal}
        onClose={() => setEvalModal(false)}
        title="Registrar evaluación técnica"
        maxWidth="max-w-2xl"
      >
        <div className="space-y-4">
          {activeTemplates.length === 0 ? (
            <FeedbackBanner
              message="No hay plantillas de rúbrica activas. Activa o crea una rúbrica antes de evaluar."
              type="error"
            />
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#102B25] mb-1">Estudiante *</label>
                  <select
                    value={form.studentId}
                    onChange={(e) => setForm({ ...form, studentId: e.target.value })}
                    className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F] focus:outline-none focus:border-[#173C32]"
                  >
                    <option value="">Seleccionar...</option>
                    {studentsData?.students
                      .filter((s) => s.status === 'active')
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.firstName} {s.lastName} ({s.level})
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#102B25] mb-1">Instructor *</label>
                  <select
                    value={form.instructorId}
                    onChange={(e) => setForm({ ...form, instructorId: e.target.value })}
                    className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F] focus:outline-none focus:border-[#173C32]"
                  >
                    <option value="">Seleccionar...</option>
                    {instructorsData?.instructors.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.firstName} {i.lastName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#102B25] mb-1">Rúbrica / Plantilla *</label>
                  <select
                    value={form.templateId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      const nextTpl = activeTemplates.find((t) => t.id === Number(nextId));
                      setForm({
                        ...form,
                        templateId: nextId,
                        scores: buildInitialScores(nextTpl),
                      });
                    }}
                    className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F] focus:outline-none focus:border-[#173C32]"
                  >
                    {activeTemplates.map((tpl) => (
                      <option key={tpl.id} value={tpl.id}>
                        {tpl.name} ({tpl.level})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#102B25] mb-1">Fecha</label>
                  <input
                    type="date"
                    value={form.evaluatedAt}
                    onChange={(e) => setForm({ ...form, evaluatedAt: e.target.value })}
                    className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F] focus:outline-none focus:border-[#173C32]"
                  />
                </div>
              </div>

              {selectedTemplate && (
                <div className="border-t border-[#173C32]/12 pt-4 space-y-3">
                  <p className="text-xs font-semibold text-[#102B25]">
                    Criterios — {selectedTemplate.name}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {selectedTemplate.criteria.map((c) => (
                      <div key={c.id} className="flex items-center justify-between gap-3 border-b border-[#173C32]/10 pb-2">
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-[#102B25] truncate">{c.name}</p>
                          <p className="text-[11px] text-[#465850]">
                            {c.category} · Máx {c.maxScore} · Peso {c.weight}
                          </p>
                        </div>
                        <input
                          type="number"
                          min={0}
                          max={c.maxScore}
                          value={form.scores[c.id] ?? Math.min(8, c.maxScore)}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              scores: {
                                ...form.scores,
                                [c.id]: Math.min(c.maxScore, Math.max(0, Number(e.target.value))),
                              },
                            })
                          }
                          className="w-16 rounded-md border border-[#252A28]/25 bg-white px-2 py-1 text-sm text-center text-[#1B221F] tabular-nums focus:outline-none focus:border-[#173C32]"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                <div>
                  <label className="block text-xs font-medium text-[#102B25] mb-1">Nivel recomendado</label>
                  <select
                    value={form.recommendedLevel}
                    onChange={(e) => setForm({ ...form, recommendedLevel: e.target.value })}
                    className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F] focus:outline-none focus:border-[#173C32]"
                  >
                    <option value="">Mantener nivel actual</option>
                    {levels.map((l) => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-end pb-1">
                  <label className="flex items-center gap-2.5 text-xs text-[#252A28] min-h-[40px] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.promoteStudentLevel}
                      disabled={!form.recommendedLevel}
                      onChange={(e) => setForm({ ...form, promoteStudentLevel: e.target.checked })}
                      className="h-4 w-4 accent-[#173C32]"
                    />
                    <span>Actualizar nivel del estudiante al nivel recomendado</span>
                  </label>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#102B25] mb-1">Observaciones del instructor</label>
                <textarea
                  rows={2}
                  value={form.observations}
                  onChange={(e) => setForm({ ...form, observations: e.target.value })}
                  className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F] focus:outline-none focus:border-[#173C32]"
                />
              </div>

              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 sm:gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setEvalModal(false)}
                  className="w-full sm:w-auto min-h-[44px] px-4 py-2.5 text-sm rounded-md border border-[#173C32]/25 bg-white text-[#102B25] hover:bg-[#EFE9DA]"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={
                    !form.studentId ||
                    !form.instructorId ||
                    !form.templateId ||
                    createMutation.isPending
                  }
                  onClick={() => createMutation.mutate()}
                  className="w-full sm:w-auto min-h-[44px] px-5 py-2.5 text-sm font-medium rounded-md bg-[#173C32] text-[#FAF8F3] hover:bg-[#102B25] disabled:opacity-50 whitespace-nowrap"
                >
                  {createMutation.isPending ? 'Guardando...' : 'Guardar evaluación'}
                </button>
              </div>
            </>
          )}
        </div>
      </EquusModal>

      {/* Nueva Plantilla / Rúbrica Modal */}
      <EquusModal
        open={templateModal}
        onClose={() => setTemplateModal(false)}
        title="Crear plantilla de rúbrica"
        maxWidth="max-w-2xl"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#102B25] mb-1">Nombre de la rúbrica *</label>
              <input
                value={templateForm.name}
                onChange={(e) => setTemplateForm({ ...templateForm, name: e.target.value })}
                placeholder="Ej. Evaluación Doma Intermedia"
                className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F] placeholder:text-[#55665E] focus:outline-none focus:border-[#173C32]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#102B25] mb-1">Nivel objetivo *</label>
              <select
                value={templateForm.level}
                onChange={(e) => setTemplateForm({ ...templateForm, level: e.target.value })}
                className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F] focus:outline-none focus:border-[#173C32]"
              >
                {levels.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#102B25] mb-1">Descripción</label>
            <input
              value={templateForm.description}
              onChange={(e) => setTemplateForm({ ...templateForm, description: e.target.value })}
              placeholder="Objetivos y alcance de la evaluación"
              className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F] placeholder:text-[#55665E] focus:outline-none focus:border-[#173C32]"
            />
          </div>

          <div className="border-t border-[#173C32]/12 pt-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-[#102B25]">Criterios ponderados</p>
              <button
                type="button"
                onClick={() =>
                  setTemplateForm({
                    ...templateForm,
                    criteria: [
                      ...templateForm.criteria,
                      { name: '', category: 'Técnica', maxScore: 10, weight: 1 },
                    ],
                  })
                }
                className="inline-flex items-center gap-1 text-xs font-medium text-[#173C32] hover:underline"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Agregar criterio</span>
              </button>
            </div>

            {templateForm.criteria.map((crit, idx) => (
              <div
                key={idx}
                className="rounded-lg border border-[#173C32]/12 bg-[#EFE9DA]/35 sm:bg-transparent sm:border-0 p-2.5 sm:p-0 grid grid-cols-12 gap-2 items-center"
              >
                <input
                  value={crit.name}
                  onChange={(e) => {
                    const next = [...templateForm.criteria];
                    next[idx] = { ...crit, name: e.target.value };
                    setTemplateForm({ ...templateForm, criteria: next });
                  }}
                  placeholder="Criterio *"
                  className="col-span-12 sm:col-span-5 min-h-[40px] sm:min-h-0 rounded-md border border-[#252A28]/25 bg-white px-2.5 py-2 sm:py-1.5 text-xs text-[#1B221F] placeholder:text-[#55665E] focus:outline-none focus:border-[#173C32]"
                />
                <input
                  value={crit.category}
                  onChange={(e) => {
                    const next = [...templateForm.criteria];
                    next[idx] = { ...crit, category: e.target.value };
                    setTemplateForm({ ...templateForm, criteria: next });
                  }}
                  placeholder="Categoría *"
                  className="col-span-5 sm:col-span-3 min-h-[40px] sm:min-h-0 rounded-md border border-[#252A28]/25 bg-white px-2.5 py-2 sm:py-1.5 text-xs text-[#1B221F] placeholder:text-[#55665E] focus:outline-none focus:border-[#173C32]"
                />
                <input
                  type="number"
                  min={5}
                  max={100}
                  value={crit.maxScore}
                  onChange={(e) => {
                    const next = [...templateForm.criteria];
                    next[idx] = { ...crit, maxScore: Number(e.target.value) };
                    setTemplateForm({ ...templateForm, criteria: next });
                  }}
                  title="Puntaje máximo"
                  className="col-span-3 sm:col-span-2 min-h-[40px] sm:min-h-0 rounded-md border border-[#252A28]/25 bg-white px-2 py-2 sm:py-1.5 text-xs text-center text-[#1B221F] tabular-nums focus:outline-none focus:border-[#173C32]"
                />
                <input
                  type="number"
                  step="0.1"
                  min={0.1}
                  max={5}
                  value={crit.weight}
                  onChange={(e) => {
                    const next = [...templateForm.criteria];
                    next[idx] = { ...crit, weight: Number(e.target.value) };
                    setTemplateForm({ ...templateForm, criteria: next });
                  }}
                  title="Peso"
                  className="col-span-3 sm:col-span-1 min-h-[40px] sm:min-h-0 rounded-md border border-[#252A28]/25 bg-white px-1.5 py-2 sm:py-1.5 text-xs text-center text-[#1B221F] tabular-nums focus:outline-none focus:border-[#173C32]"
                />
                <button
                  type="button"
                  disabled={templateForm.criteria.length <= 1}
                  onClick={() => {
                    setTemplateForm({
                      ...templateForm,
                      criteria: templateForm.criteria.filter((_, i) => i !== idx),
                    });
                  }}
                  className="col-span-1 min-h-[40px] sm:min-h-0 flex items-center justify-center text-[#9E2A2B] disabled:opacity-30"
                  title="Eliminar criterio"
                >
                  <Trash2 className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                </button>
              </div>
            ))}
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 sm:gap-3 pt-2">
            <button
              type="button"
              onClick={() => setTemplateModal(false)}
              className="w-full sm:w-auto min-h-[44px] px-4 py-2.5 text-sm rounded-md border border-[#173C32]/25 bg-white text-[#102B25] hover:bg-[#EFE9DA]"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={!canSubmitTemplate || createTemplateMutation.isPending}
              onClick={() => createTemplateMutation.mutate()}
              className="w-full sm:w-auto min-h-[44px] px-5 py-2.5 text-sm font-medium rounded-md bg-[#173C32] text-[#FAF8F3] hover:bg-[#102B25] disabled:opacity-50 whitespace-nowrap"
            >
              {createTemplateMutation.isPending ? 'Guardando...' : 'Guardar rúbrica'}
            </button>
          </div>
        </div>
      </EquusModal>
    </div>
  );
};
