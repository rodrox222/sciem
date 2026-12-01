import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Download,
  Eye,
  RotateCcw,
  Search,
  ShieldAlert,
  Undo2,
  CheckCircle2,
  AlertTriangle,
  X,
} from 'lucide-react'
import React, { useCallback, useEffect, useState } from 'react'
import { api } from '@/services/api'
import type { PaginatedResponse } from '@/types/api'

interface LogAuditoria {
  id: number
  user_type: string | null
  user_id: string | null
  accion: string
  ip_origen: string
  detalles: Record<string, unknown> | null
  created_at: string
  rol_en_el_momento: string | null
  usuario_nombre: string | null
  usuario_email: string | null
  modulo: string | null
  user_agent: string | null
}

interface AuditoriaPaginatedResponse extends PaginatedResponse<LogAuditoria> {
  next_page_url?: string | null
  prev_page_url?: string | null
}

const initialFilters = {
  usuario_id: '',
  rol: '',
  accion: '',
  modulo: '',
  fecha_desde: '',
  fecha_hasta: '',
  search: '',
}

const ETIQUETAS_CAMPOS: Record<string, string> = {
  target_type: 'Tipo de registro',
  target_id: 'ID del registro',
  id_examen: 'ID del examen',
  examen_id: 'ID del examen',
  id_estudiante: 'ID del estudiante',
  estudiante_id: 'ID del estudiante',
  id_auxiliar: 'ID del auxiliar',
  codigo_sis: 'Código SIS',
  ci: 'Carnet de Identidad (CI)',
  ci_extension: 'Extensión CI',
  nombre: 'Nombre',
  apellido_paterno: 'Apellido paterno',
  apellido_materno: 'Apellido materno',
  email: 'Correo electrónico',
  email_institucional: 'Correo institucional',
  activo: 'Activo',
  estado: 'Estado',
  motivo: 'Motivo',
  motivo_estado: 'Motivo del estado',
  fecha: 'Fecha',
  hora_ini: 'Hora de inicio',
  hora_fin: 'Hora de fin',
  foto_perfil_url: 'Foto de perfil',
  capacidad: 'Capacidad',
  ubicacion: 'Ubicación',
  tipo: 'Tipo',
  titulo: 'Título',
  descripcion: 'Descripción',
  tipo_intento: 'Tipo de intento',
  identificador: 'Identificador',
  total_enviados: 'Total enviados',
  total_procesados: 'Total procesados',
  total_permitidos: 'Total permitidos',
  total_denegados: 'Total denegados',
  total_conflictos_r3: 'Conflictos R3',
  total_rechazos_conciliacion: 'Rechazos de conciliación',
  total_errores: 'Total errores',
}

const formatearEtiquetaCampo = (clave: string): string => {
  if (ETIQUETAS_CAMPOS[clave]) return ETIQUETAS_CAMPOS[clave]
  const limpio = clave.replace(/_/g, ' ')
  return limpio.charAt(0).toUpperCase() + limpio.slice(1)
}

const formatearValorAuditoria = (valor: unknown): string => {
  if (valor === null || valor === undefined || valor === '') return 'Sin valor'
  if (typeof valor === 'boolean') return valor ? 'Sí' : 'No'
  if (typeof valor === 'object') {
    if (Array.isArray(valor)) {
      return valor.length === 0 ? 'Lista vacía' : valor.map(formatearValorAuditoria).join(', ')
    }
    return JSON.stringify(valor)
  }
  return String(valor)
}

export const AuditoriaPage: React.FC = () => {
  const [filters, setFilters] = useState(initialFilters)
  const [page, setPage] = useState(1)
  const [result, setResult] = useState<AuditoriaPaginatedResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)

  // Estado para los modales de detalle y reversión
  const [logParaVer, setLogParaVer] = useState<LogAuditoria | null>(null)
  const [logParaRevertir, setLogParaRevertir] = useState<LogAuditoria | null>(null)
  const [revertiendo, setRevertiendo] = useState(false)

  const buildQuery = (pageNumber: number, perPage?: number) => {
    const params = new URLSearchParams()
    params.set('page', String(pageNumber))
    if (perPage) params.set('per_page', String(perPage))

    Object.entries(filters).forEach(([key, value]) => {
      if (value.trim()) params.set(key, value.trim())
    })
    return params.toString() ? `?${params.toString()}` : ''
  }

  const fetchAuditoria = useCallback(async (targetPage = page) => {
    setLoading(true)
    setError(null)

    try {
      const query = buildQuery(targetPage)
      const data = await api.get<AuditoriaPaginatedResponse>(`/auditoria${query}`)
      setResult(data)
      setPage(targetPage)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Error al consultar los registros de auditoría.')
    } finally {
      setLoading(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters, page])

  useEffect(() => {
    const requestId = window.setTimeout(() => void fetchAuditoria(1), 0)
    return () => window.clearTimeout(requestId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleFilterChange = (key: keyof typeof initialFilters, value: string) => {
    setFilters((prev) => ({ ...prev, [key]: value }))
  }

  const handleBuscar = () => {
    setPage(1)
    fetchAuditoria(1)
  }

  const handleLimpiar = () => {
    setFilters(initialFilters)
    setPage(1)
    setSuccessMsg(null)
    api.get<AuditoriaPaginatedResponse>('/auditoria?page=1').then(setResult).catch(() => {})
  }

  const handleExportarCSV = async () => {
    try {
      setLoading(true)
      setError(null)

      const query = buildQuery(1, 10000)
      const data = await api.get<AuditoriaPaginatedResponse>(`/auditoria${query}`)

      if (!data?.data?.length) {
        setError('No hay registros para exportar con los filtros actuales.')
        return
      }

      const encabezados = [
        'Fecha/Hora',
        'Usuario',
        'Usuario ID',
        'Rol',
        'Acción',
        'Módulo',
        'IP',
        'Detalles',
      ]

      const filas: Array<Array<string | number>> = data.data.map((log: LogAuditoria) => [
        fmtFecha(log.created_at),
        log.usuario_nombre || '—',
        log.user_id || '—',
        log.rol_en_el_momento || '—',
        log.accion || '—',
        log.modulo || '—',
        log.ip_origen || '—',
        log.detalles ? JSON.stringify(log.detalles) : '—',
      ])

      const contenido = [encabezados, ...filas]
        .map((fila) =>
          fila
            .map((valor: string | number) => `"${String(valor).replace(/"/g, '""')}"`)
            .join(',')
        )
        .join('\n')

      const blob = new Blob(['\uFEFF' + contenido], {
        type: 'text/csv;charset=utf-8;',
      })

      const url = URL.createObjectURL(blob)
      const enlace = document.createElement('a')
      const fechaArchivo = new Date().toISOString().slice(0, 10)

      enlace.href = url
      enlace.download = `auditoria-${fechaArchivo}.csv`
      document.body.appendChild(enlace)
      enlace.click()
      document.body.removeChild(enlace)
      URL.revokeObjectURL(url)
    } catch (err: unknown) {
      console.error('Error al exportar auditoría:', err)
      setError(err instanceof Error ? err.message : 'No se pudo exportar el historial de auditoría.')
    } finally {
      setLoading(false)
    }
  }

  // Comprueba si un log específico califica para reversión compensatoria
  const esReversible = (log: LogAuditoria): boolean => {
    if (!log.detalles || typeof log.detalles !== 'object') return false
    if (log.accion === 'REVERSION_EJECUTADA') return false
    const detalles = log.detalles as Record<string, unknown>
    return Boolean(
      detalles.target_type &&
      detalles.valores_anteriores &&
      typeof detalles.valores_anteriores === 'object' &&
      Object.keys(detalles.valores_anteriores as Record<string, unknown>).length > 0
    )
  }

  // Ejecución de la reversión hacia el backend
  const handleConfirmarReversion = async () => {
    if (!logParaRevertir) return

    setRevertiendo(true)
    setError(null)
    setSuccessMsg(null)

    try {
      await api.post(`/auditoria/${logParaRevertir.id}/revertir`, {})
      setSuccessMsg(
        `Se revirtió la acción "${logParaRevertir.accion}" (Log #${logParaRevertir.id}) al estado previo con éxito.`
      )
      setLogParaRevertir(null)
      await fetchAuditoria(page)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'No se pudo aplicar la reversión del log.')
    } finally {
      setRevertiendo(false)
    }
  }

  const fmtFecha = (iso: string) =>
    new Date(iso).toLocaleString('es-BO', { dateStyle: 'short', timeStyle: 'medium' })

  return (
    <div className="space-y-6">
      <div>
        <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-sci-cyan">
          Trazabilidad y Seguridad
        </span>
        <h1 className="mt-1 text-2xl sm:text-3xl font-extrabold text-sci-navy tracking-tight">
          Auditoría del sistema
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Historial cronológico de operaciones en la plataforma SCI con soporte de reversión compensatoria.
        </p>
      </div>

      {/* Alertas informativas */}
      {successMsg && (
        <Alert className="bg-emerald-500/10 border-emerald-500/20 text-emerald-700 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
            <AlertDescription className="text-xs font-semibold">{successMsg}</AlertDescription>
          </div>
          <button
            onClick={() => setSuccessMsg(null)}
            className="text-emerald-700 hover:opacity-70 p-1 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </Alert>
      )}

      {error && (
        <Alert className="bg-sci-red/10 border-sci-red/20 text-sci-red flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-sci-red shrink-0" />
            <AlertDescription className="text-xs font-semibold">{error}</AlertDescription>
          </div>
          <button
            onClick={() => setError(null)}
            className="text-sci-red hover:opacity-70 p-1 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </Alert>
      )}

      {/* Panel de Filtros */}
      <div className="bg-card border border-border rounded-2xl p-5 shadow-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-3">
          <div className="space-y-1.5 text-left">
            <Label htmlFor="f-usuario" className="text-xs font-semibold text-foreground">Usuario ID</Label>
            <Input id="f-usuario" value={filters.usuario_id} onChange={(e) => handleFilterChange('usuario_id', e.target.value)} placeholder="UUID" className="h-10 text-xs bg-background" />
          </div>
          <div className="space-y-1.5 text-left">
            <Label htmlFor="f-rol" className="text-xs font-semibold text-foreground">Rol</Label>
            <Input id="f-rol" value={filters.rol} onChange={(e) => handleFilterChange('rol', e.target.value)} placeholder="ej. admin" className="h-10 text-xs bg-background" />
          </div>
          <div className="space-y-1.5 text-left">
            <Label htmlFor="f-accion" className="text-xs font-semibold text-foreground">Acción</Label>
            <Input id="f-accion" value={filters.accion} onChange={(e) => handleFilterChange('accion', e.target.value)} placeholder="ej. USUARIO_ACTUALIZADO" className="h-10 text-xs bg-background" />
          </div>
          <div className="space-y-1.5 text-left">
            <Label htmlFor="f-modulo" className="text-xs font-semibold text-foreground">Módulo</Label>
            <Input id="f-modulo" value={filters.modulo} onChange={(e) => handleFilterChange('modulo', e.target.value)} placeholder="ej. Exámenes" className="h-10 text-xs bg-background" />
          </div>
          <div className="space-y-1.5 text-left">
            <Label htmlFor="f-desde" className="text-xs font-semibold text-foreground">Desde</Label>
            <Input id="f-desde" type="date" value={filters.fecha_desde} onChange={(e) => handleFilterChange('fecha_desde', e.target.value)} className="h-10 text-xs bg-background" />
          </div>
          <div className="space-y-1.5 text-left">
            <Label htmlFor="f-hasta" className="text-xs font-semibold text-foreground">Hasta</Label>
            <Input id="f-hasta" type="date" value={filters.fecha_hasta} onChange={(e) => handleFilterChange('fecha_hasta', e.target.value)} className="h-10 text-xs bg-background" />
          </div>
          <div className="space-y-1.5 text-left sm:col-span-2 lg:col-span-4 xl:col-span-1">
            <Label htmlFor="f-search" className="text-xs font-semibold text-foreground">Buscar</Label>
            <Input id="f-search" value={filters.search} onChange={(e) => handleFilterChange('search', e.target.value)} placeholder="nombre, email o IP" className="h-10 text-xs bg-background" />
          </div>
        </div>

        <div className="flex flex-wrap gap-2 mt-5 pt-4 border-t border-border">
          <Button onClick={handleBuscar} disabled={loading} className="bg-sci-blue hover:opacity-90 text-white h-10 px-5 text-xs font-semibold cursor-pointer gap-1.5">
            <Search className="h-4 w-4" />
            Buscar
          </Button>

          <Button onClick={handleLimpiar} disabled={loading} variant="outline" className="h-10 px-4 text-xs font-semibold cursor-pointer gap-1.5">
            <RotateCcw className="h-4 w-4" />
            Limpiar filtros
          </Button>

          <Button
            onClick={handleExportarCSV}
            disabled={loading}
            variant="outline"
            className="h-10 px-4 text-xs font-semibold text-sci-blue border-sci-blue/30 hover:bg-sci-blue/10 cursor-pointer gap-1.5 ml-auto"
          >
            <Download className="h-4 w-4" />
            Exportar CSV
          </Button>
        </div>
      </div>

      {/* Tabla de Logs */}
      <div className="bg-card border border-border rounded-2xl shadow-xs overflow-hidden">
        <div className="px-5 py-3 border-b border-border text-xs text-muted-foreground flex justify-between items-center">
          <span>
            {loading ? 'Cargando registros…' : result ? `Mostrando ${result.from ?? 0}–${result.to ?? 0} de ${result.total} eventos registrados` : '—'}
          </span>
          <span className="text-[11px] text-muted-foreground/80">
            Los eventos con estado previo admiten reversión compensatoria.
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="bg-muted/50 text-muted-foreground uppercase font-semibold border-b border-border">
                <th className="px-4 py-3">Fecha / hora</th>
                <th className="px-4 py-3">Usuario</th>
                <th className="px-4 py-3">Rol</th>
                <th className="px-4 py-3">Acción</th>
                <th className="px-4 py-3">Módulo</th>
                <th className="px-4 py-3">IP</th>
                <th className="px-4 py-3 text-center">Reversión</th>
                <th className="px-4 py-3 text-right">Detalles</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {result?.data.length ? (
                result.data.map((log) => {
                  const reversible = esReversible(log)
                  const esReversion = log.accion === 'REVERSION_EJECUTADA'

                  return (
                    <tr key={log.id} className="hover:bg-muted/30 transition-colors">
                      <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">{fmtFecha(log.created_at)}</td>
                      <td className="px-4 py-3">
                        <div className="font-bold text-sci-navy">{log.usuario_nombre ?? '—'}</div>
                        {log.usuario_email && <div className="text-[11px] text-muted-foreground">{log.usuario_email}</div>}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground capitalize">{log.rol_en_el_momento ?? '—'}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-block px-2.5 py-0.5 rounded-full border font-semibold text-[11px] ${
                            esReversion
                              ? 'border-amber-500/40 bg-amber-500/10 text-amber-800'
                              : 'border-sci-cyan/30 bg-sci-cyan/10 text-sci-navy'
                          }`}
                        >
                          {log.accion}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">{log.modulo ?? '—'}</td>
                      <td className="px-4 py-3 text-muted-foreground font-mono">{log.ip_origen}</td>

                      {/* Botón de acción Revertir */}
                      <td className="px-4 py-3 text-center">
                        {reversible ? (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setLogParaRevertir(log)}
                            className="h-7 px-2.5 text-[11px] font-semibold text-amber-700 border-amber-500/40 bg-amber-500/5 hover:bg-amber-500/15 cursor-pointer gap-1 transition-colors"
                            title="Restaurar al estado anterior a este cambio"
                          >
                            <Undo2 className="h-3 w-3" />
                            Revertir
                          </Button>
                        ) : (
                          <span className="text-muted-foreground/40 text-[11px]">—</span>
                        )}
                      </td>

                      {/* Detalles */}
                      <td className="px-4 py-3 text-right">
                        {log.detalles && Object.keys(log.detalles).length > 0 ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setLogParaVer(log)}
                            className="h-7 px-2.5 text-[11px] font-semibold text-sci-blue border-sci-blue/30 hover:bg-sci-blue/10 cursor-pointer gap-1"
                          >
                            <Eye className="h-3 w-3" />
                            Ver
                          </Button>
                        ) : (
                          <span className="text-muted-foreground/40 text-[11px]">—</span>
                        )}
                      </td>
                    </tr>
                  )
                })
              ) : (
                !loading && (
                  <tr>
                    <td colSpan={8} className="px-4 py-12 text-center text-muted-foreground">
                      No hay eventos de auditoría que coincidan con estos filtros.
                    </td>
                  </tr>
                )
              )}
            </tbody>
          </table>
        </div>

        {result && result.last_page > 1 && (
          <div className="flex items-center justify-between px-5 py-3 border-t border-border text-xs text-muted-foreground">
            <Button
              variant="outline"
              size="sm"
              disabled={page <= 1 || loading}
              onClick={() => fetchAuditoria(page - 1)}
              className="cursor-pointer"
            >
              ← Anterior
            </Button>
            <span>Página {result.current_page} de {result.last_page}</span>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= result.last_page || loading}
              onClick={() => fetchAuditoria(page + 1)}
              className="cursor-pointer"
            >
              Siguiente →
            </Button>
          </div>
        )}
      </div>

      {/* Modal de Detalle Legible de Auditoría */}
      <Dialog open={Boolean(logParaVer)} onOpenChange={(open) => !open && setLogParaVer(null)}>
        <DialogContent className="max-h-[88vh] max-w-2xl overflow-y-auto rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-sci-navy">
              Detalle del evento #{logParaVer?.id}
            </DialogTitle>
            <DialogDescription>
              Información completa y legible del cambio registrado en auditoría.
            </DialogDescription>
          </DialogHeader>

          {logParaVer && (() => {
            const detalles = logParaVer.detalles ?? {}
            const anteriores =
              detalles.valores_anteriores && typeof detalles.valores_anteriores === 'object'
                ? (detalles.valores_anteriores as Record<string, unknown>)
                : null
            const nuevos =
              detalles.valores_nuevos && typeof detalles.valores_nuevos === 'object'
                ? (detalles.valores_nuevos as Record<string, unknown>)
                : null

            const clavesComparacion = Array.from(
              new Set([
                ...Object.keys(anteriores ?? {}),
                ...Object.keys(nuevos ?? {}),
              ])
            )

            const otrosCampos = Object.entries(detalles).filter(
              ([clave]) => clave !== 'valores_anteriores' && clave !== 'valores_nuevos'
            )

            return (
              <div className="space-y-4 text-xs">
                <div className="grid gap-2 rounded-xl border border-border bg-muted/40 p-3 sm:grid-cols-2">
                  <div>
                    <span className="text-muted-foreground">Usuario:</span>
                    <p className="font-semibold text-foreground">
                      {logParaVer.usuario_nombre || 'Sistema'}
                    </p>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Rol / Módulo:</span>
                    <p className="font-semibold text-foreground">
                      {logParaVer.rol_en_el_momento || '—'} · {logParaVer.modulo || '—'}
                    </p>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Acción:</span>
                    <p className="font-semibold text-sci-navy">{logParaVer.accion}</p>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Fecha y hora / IP:</span>
                    <p className="font-mono text-foreground">
                      {fmtFecha(logParaVer.created_at)} · {logParaVer.ip_origen || '—'}
                    </p>
                  </div>
                </div>

                {clavesComparacion.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="font-bold text-sci-navy">Cambios realizados</h4>
                    <div className="overflow-x-auto rounded-xl border border-border">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-border bg-muted/50 text-muted-foreground">
                          <tr>
                            <th className="px-3 py-2 font-semibold">Campo</th>
                            {anteriores && <th className="px-3 py-2 font-semibold">Antes</th>}
                            {nuevos && <th className="px-3 py-2 font-semibold">Después</th>}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {clavesComparacion.map((clave) => (
                            <tr key={clave}>
                              <td className="px-3 py-2 font-medium text-foreground">
                                {formatearEtiquetaCampo(clave)}
                              </td>
                              {anteriores && (
                                <td className="px-3 py-2 text-muted-foreground break-all">
                                  {formatearValorAuditoria(anteriores[clave])}
                                </td>
                              )}
                              {nuevos && (
                                <td className="px-3 py-2 font-semibold text-emerald-700 break-all">
                                  {formatearValorAuditoria(nuevos[clave])}
                                </td>
                              )}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {otrosCampos.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="font-bold text-sci-navy">Información adicional</h4>
                    <div className="divide-y divide-border rounded-xl border border-border bg-card">
                      {otrosCampos.map(([clave, valor]) => (
                        <div
                          key={clave}
                          className="flex flex-col justify-between gap-1 px-3 py-2 sm:flex-row sm:items-center sm:gap-4"
                        >
                          <span className="font-medium text-muted-foreground">
                            {formatearEtiquetaCampo(clave)}
                          </span>
                          <span className="font-semibold text-foreground break-all sm:text-right">
                            {formatearValorAuditoria(valor)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <details className="rounded-xl border border-border bg-muted/30 p-3">
                  <summary className="cursor-pointer font-semibold text-muted-foreground hover:text-foreground">
                    Ver JSON técnico completo
                  </summary>
                  <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-border/60 bg-background p-2 font-mono text-[11px]">
                    {JSON.stringify(detalles, null, 2)}
                  </pre>
                </details>
              </div>
            )
          })()}
        </DialogContent>
      </Dialog>

      {/* Modal de Confirmación de Reversión */}
      {logParaRevertir && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-card border border-border rounded-2xl p-6 shadow-xl max-w-lg w-full space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-xl bg-amber-500/10 text-amber-600 shrink-0">
                <AlertTriangle className="h-6 w-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-foreground">Confirmar reversión de cambio</h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Esta acción aplicará los valores previos del evento #{logParaRevertir.id} mediante una transacción compensatoria.
                </p>
              </div>
            </div>

            <div className="bg-muted/50 border border-border rounded-xl p-3 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Acción original:</span>
                <span className="font-semibold">{logParaRevertir.accion}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Módulo:</span>
                <span className="font-semibold">{logParaRevertir.modulo ?? '—'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Fecha del cambio:</span>
                <span className="font-mono">{fmtFecha(logParaRevertir.created_at)}</span>
              </div>
              <div className="pt-2 border-t border-border/80">
                <span className="text-muted-foreground block mb-1.5 font-semibold">Valores que se restaurarán:</span>
                <div className="p-2.5 bg-background rounded-lg border border-border/60 text-[11px] space-y-1 max-h-36 overflow-y-auto">
                  {Object.entries(
                    ((logParaRevertir.detalles as Record<string, unknown>)?.valores_anteriores as Record<string, unknown>) ?? {}
                  ).map(([clave, val]) => (
                    <div key={clave} className="flex justify-between gap-3">
                      <span className="text-muted-foreground font-medium">{formatearEtiquetaCampo(clave)}:</span>
                      <span className="font-semibold text-foreground text-right break-all">
                        {formatearValorAuditoria(val)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <p className="text-[11px] text-muted-foreground italic">
              El historial no se borrará: se creará un nuevo registro de auditoría de tipo REVERSION_EJECUTADA para documentar la restauración.
            </p>

            <div className="flex justify-end gap-2 pt-2 border-t border-border">
              <Button
                variant="outline"
                size="sm"
                disabled={revertiendo}
                onClick={() => setLogParaRevertir(null)}
                className="cursor-pointer"
              >
                Cancelar
              </Button>
              <Button
                size="sm"
                disabled={revertiendo}
                onClick={handleConfirmarReversion}
                className="bg-amber-600 hover:bg-amber-700 text-white cursor-pointer gap-1.5"
              >
                {revertiendo ? (
                  'Restaurando...'
                ) : (
                  <>
                    <Undo2 className="h-4 w-4" />
                    Confirmar y Revertir
                  </>
                )}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default AuditoriaPage