import { useCallback, useEffect, useRef, useState } from 'react'
import { Html5Qrcode } from 'html5-qrcode'
import {
  Camera,
  Clock,
  Loader2,
  QrCode,
  RefreshCw,
  Search,
  ShieldCheck,
  UserCheck,
  UserRound,
  Users,
  VideoOff,
} from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent } from '@/components/ui/card'
import {
  ResultadoValidacionDialog,
  type EstudianteValidado,
  type ResultadoValidacionAcceso,
} from '@/components/examenes/ResultadoValidacionDialog'
import {
  db,
  obtenerEstudiantesOffline,
  registrarSuplantacionOffline,
} from '@/db/offlineStorage'
import { api, ApiError } from '@/services/api'
import { apiUrl } from '@/services/apiUrl'
import {
  estudiantesService,
  type EstudianteInscritoExamen,
} from '@/services/estudiantes.service'
import type { Examen } from '@/services/examenes.service'

import { procesarIngresoEscaneado } from '@/services/verificacionScannerService'

const READER_ID = 'qr-camera-stream-unique'

interface AsistenciaItem {
  id: string
  estudiante_id: string
  nombre_completo: string
  codigo_sis: string
  ci: string | null
  hora_ingreso: string
  fecha_ingreso: string
  metodo: 'QR' | 'MANUAL'
}

export interface EstudianteVerificadoPayload {
  id?: string
  nombre?: string
  nombre_completo?: string
  sis?: string
  codigo_sis?: string
  ci?: string | null
  ci_extension?: string | null
  foto_url?: string | null
  foto_perfil_url?: string | null
  foto_verificacion_url?: string | null
}

interface VerificationResponse {
  success?: boolean
  requiere_confirmacion?: boolean
  message: string
  resultado: string
  estudiante?: EstudianteVerificadoPayload
  detalles?: {
    materia?: string
    aula?: string
    hora_ingreso?: string
    motivo_inhabilitacion?: string
    primer_ingreso?: string
  }
}

interface VerificationErrorPayload {
  message?: string
  resultado?: string
  detalles?: {
    motivo_inhabilitacion?: string
    primer_ingreso?: string
  }
}

type EstudianteRosterExtendido = EstudianteInscritoExamen & {
  ci_extension?: string | null
  foto_perfil_url?: string | null
}

const mapVerificationError = (error: unknown): ResultadoValidacionAcceso => {
  if (!(error instanceof ApiError)) {
    return {
      estado: 'rechazado',
      codigo: 'ERROR_VALIDACION',
      motivo: error instanceof Error ? error.message : 'Ocurrió un error inesperado al validar el ingreso.',
    }
  }

  const payload =
    error.data && typeof error.data === 'object'
      ? (error.data as VerificationErrorPayload)
      : undefined

  switch (payload?.resultado) {
    case 'RECHAZADO_YA_INGRESO':
      return {
        estado: 'rechazado',
        codigo: 'YA_INGRESO',
        motivo: payload.message ?? error.message,
        primerIngreso: payload.detalles?.primer_ingreso,
      }
    case 'RECHAZADO_INHABILITADO':
      return {
        estado: 'rechazado',
        codigo: 'INHABILITADO',
        motivo: payload.detalles?.motivo_inhabilitacion ?? payload.message ?? error.message,
      }
    case 'RECHAZADO_NO_INSCRITO':
      return {
        estado: 'rechazado',
        codigo: 'NO_INSCRITO',
        motivo: payload.message ?? error.message,
      }
    case 'RECHAZADO_EXAMEN_DISTINTO':
    case 'RECHAZADO_MATERIA_INCORRECTA':
      return {
        estado: 'rechazado',
        codigo: 'MATERIA_INCORRECTA',
        motivo: payload.message ?? error.message,
      }
    case 'RECHAZADO_QR_EXPIRADO':
    case 'HORARIO_EXPIRADO':
      return {
        estado: 'rechazado',
        codigo: 'QR_INVALIDO',
        motivo: payload.message ?? 'El código QR ha expirado. El horario concluyó.',
      }
    case 'EXAMEN_NO_ENCONTRADO':
      return {
        estado: 'rechazado',
        codigo: 'EXAMEN_NO_ENCONTRADO',
        motivo: payload.message ?? error.message,
      }
    case 'ERROR_DATOS_INVALIDOS':
    case 'FIRMA_INVALIDA':
      return {
        estado: 'rechazado',
        codigo: 'QR_INVALIDO',
        motivo: payload.message ?? error.message,
      }
    default:
      if (error.status === 409) {
        return {
          estado: 'rechazado',
          codigo: 'YA_INGRESO',
          motivo: payload?.message ?? error.message,
          primerIngreso: payload?.detalles?.primer_ingreso,
        }
      }

      return {
        estado: 'rechazado',
        codigo: 'ERROR_VALIDACION',
        motivo: payload?.message ?? error.message,
      }
  }
}

const mapOfflineResultToDialog = (resOffline: {
  codigo?: string
  mensaje: string
  estudiante?: any
  detalles?: any
}): ResultadoValidacionAcceso => {
  switch (resOffline.codigo) {
    case 'RECHAZADO_YA_INGRESO':
    case 'YA_INGRESO':
      return {
        estado: 'rechazado',
        codigo: 'YA_INGRESO',
        motivo: resOffline.mensaje,
        primerIngreso: resOffline.detalles?.primer_ingreso,
      }
    case 'RECHAZADO_INHABILITADO':
    case 'INHABILITADO':
      return {
        estado: 'rechazado',
        codigo: 'INHABILITADO',
        motivo: resOffline.detalles?.motivo_inhabilitacion ?? resOffline.mensaje,
      }
    case 'RECHAZADO_NO_INSCRITO':
    case 'NO_INSCRITO':
      return {
        estado: 'rechazado',
        codigo: 'NO_INSCRITO',
        motivo: resOffline.mensaje,
      }
    case 'RECHAZADO_NO_REGISTRADO':
    case 'NO_REGISTRADO':
      return {
        estado: 'rechazado',
        codigo: 'NO_INSCRITO',
        motivo: resOffline.mensaje,
      }
    case 'RECHAZADO_EXAMEN_DISTINTO':
    case 'EXAMEN_DISTINTO':
      return {
        estado: 'rechazado',
        codigo: 'MATERIA_INCORRECTA',
        motivo: resOffline.mensaje,
      }
    case 'RECHAZADO_NO_ASIGNADO':
    case 'NO_ASIGNADO':
      return {
        estado: 'rechazado',
        codigo: 'ERROR_VALIDACION',
        motivo: resOffline.mensaje,
      }
    case 'RECHAZADO_EXAMEN_CONCLUIDO':
    case 'EXAMEN_FINALIZADO':
    case 'HORARIO_EXPIRADO':
    case 'ERROR_DATOS_INVALIDOS':
    case 'QR_INVALIDO':
      return {
        estado: 'rechazado',
        codigo: 'QR_INVALIDO',
        motivo: resOffline.mensaje,
      }
    default:
      return {
        estado: 'rechazado',
        codigo: 'ERROR_VALIDACION',
        motivo: resOffline.mensaje,
      }
  }
}

function AvatarCandidatoManual({
  id,
  nombre,
  hasFoto,
}: {
  id: string
  nombre: string
  hasFoto: boolean
}) {
  const [src, setSrc] = useState<string | null>(null)

  useEffect(() => {
    if (!hasFoto) {
      setSrc(null)
      return
    }

    let cancelled = false
    let objectUrl: string | null = null
    const token = localStorage.getItem('auth_token') || localStorage.getItem('token') || ''

    fetch(apiUrl(`/estudiante/foto/${id}`), {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then((res) => (res.ok ? res.blob() : Promise.reject(new Error('No foto'))))
      .then((blob) => {
        if (cancelled) return
        objectUrl = URL.createObjectURL(blob)
        setSrc(objectUrl)
      })
      .catch(() => {
        if (!cancelled) setSrc(null)
      })

    return () => {
      cancelled = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [id, hasFoto])

  if (src) {
    return (
      <img
        src={src}
        alt={nombre}
        className="h-11 w-11 shrink-0 rounded-xl border border-border object-cover shadow-xs"
      />
    )
  }

  return (
    <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-border bg-sci-cyan/10 text-sci-cyan">
      <UserRound className="h-5 w-5" aria-hidden="true" />
    </div>
  )
}

export function DetalleEscanerTab({ exam }: { exam: Examen }) {
  const [cameraActive, setCameraActive] = useState(false)
  const [cameraError, setCameraError] = useState<string | null>(null)
  const [isValidating, setIsValidating] = useState(false)
  const [showModal, setShowModal] = useState(false)
  const [validationResult, setValidationResult] =
    useState<ResultadoValidacionAcceso | null>(null)

  // Asistencias en tiempo real
  const [asistencias, setAsistencias] = useState<AsistenciaItem[]>([])
  const [loadingAsistencias, setLoadingAsistencias] = useState(false)

  // Roster y búsqueda para ingreso manual
  const [roster, setRoster] = useState<EstudianteRosterExtendido[]>([])
  const [searchQuery, setSearchQuery] = useState('')
  const [manualLoading, setManualLoading] = useState(false)
  const [confirmLoading, setConfirmLoading] = useState(false)
  const [pendingConfirm, setPendingConfirm] = useState<{
    tipo: 'qr' | 'manual'
    qrData?: string
    estudiante: EstudianteValidado
  } | null>(null)

  const isPausedRef = useRef(false)
  const scannerInstanceRef = useRef<Html5Qrcode | null>(null)

  const token = localStorage.getItem('auth_token') ?? localStorage.getItem('token') ?? ''

  // Cargar estudiantes que ya ingresaron (con respaldo offline en Dexie)
  const cargarAsistenciasLocales = useCallback(async () => {
    const [estudiantesLocales, pendientesPermitidos] = await Promise.all([
      obtenerEstudiantesOffline(exam.id),
      db.asistencias_pendientes
        .where('id_examen')
        .equals(exam.id)
        .filter((a) => a.resultado === 'PERMITIDO')
        .toArray(),
    ])

    const porSis = new Map(estudiantesLocales.map((e) => [e.codigo_sis, e]))
    const lista: AsistenciaItem[] = []
    const vistos = new Set<string>()

    for (const p of pendientesPermitidos) {
      if (vistos.has(p.codigo_sis)) continue
      vistos.add(p.codigo_sis)
      const est = porSis.get(p.codigo_sis)
      const fechaObj = new Date(p.fecha_ingreso)
      lista.push({
        id: `offline-asist-${p.id ?? p.codigo_sis}`,
        estudiante_id: est?.id_estudiante ?? p.id_estudiante ?? p.codigo_sis,
        nombre_completo: est
          ? [est.nombre, est.apellido_paterno, est.apellido_materno].filter(Boolean).join(' ')
          : `SIS ${p.codigo_sis}`,
        codigo_sis: p.codigo_sis,
        ci: est?.ci ?? null,
        hora_ingreso: Number.isNaN(fechaObj.getTime())
          ? ''
          : fechaObj.toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' }),
        fecha_ingreso: p.fecha_ingreso,
        metodo: 'QR',
      })
    }

    for (const est of estudiantesLocales) {
      if (!est.ya_ingreso || vistos.has(est.codigo_sis)) continue
      vistos.add(est.codigo_sis)
      const fechaIso = est.fecha_ingreso_previo || ''
      const fechaObj = fechaIso ? new Date(fechaIso) : null
      lista.push({
        id: `offline-est-${est.id_estudiante}`,
        estudiante_id: est.id_estudiante,
        nombre_completo: [est.nombre, est.apellido_paterno, est.apellido_materno]
          .filter(Boolean)
          .join(' '),
        codigo_sis: est.codigo_sis,
        ci: est.ci ?? null,
        hora_ingreso:
          fechaObj && !Number.isNaN(fechaObj.getTime())
            ? fechaObj.toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' })
            : '',
        fecha_ingreso: fechaIso,
        metodo: 'QR',
      })
    }

    setAsistencias(lista)
  }, [exam.id])

  const loadAsistencias = useCallback(async () => {
    setLoadingAsistencias(true)
    try {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        await cargarAsistenciasLocales()
        return
      }
      const res = await api.get<{ total_ingresados: number; asistencias: AsistenciaItem[] }>(
        `/examenes/${exam.id}/asistencias`
      )
      setAsistencias(res.asistencias || [])
    } catch {
      await cargarAsistenciasLocales().catch(() => {})
    } finally {
      setLoadingAsistencias(false)
    }
  }, [exam.id, cargarAsistenciasLocales])

  // Cargar padrón del examen para la búsqueda de ingreso manual (con respaldo offline)
  const loadRoster = useCallback(async () => {
    const cargarRosterLocal = async () => {
      const locales = await obtenerEstudiantesOffline(exam.id)
      const mapeados: EstudianteRosterExtendido[] = locales.map((est) => ({
        id: est.id_estudiante,
        codigo_sis: est.codigo_sis,
        ci: est.ci ?? null,
        ci_extension: est.ci_extension ?? null,
        nombre_completo: [est.nombre, est.apellido_paterno, est.apellido_materno]
          .filter(Boolean)
          .join(' '),
        email_institucional: `${est.codigo_sis}@est.umss.edu`,
        estado: (est.estado_habilitacion === 'Inhabilitado' ? 'Inhabilitado' : 'Habilitado'),
        motivo_estado: est.motivo_inhabilitacion ?? null,
        ajuste_manual: false,
        fecha_ajuste_manual: null,
        foto_perfil_url: est.foto_perfil_url ?? null,
      }))
      setRoster(mapeados)
    }

    try {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        await cargarRosterLocal()
        return
      }
      const res = await estudiantesService.listByExam(exam.id)
      setRoster((res.estudiantes || []) as EstudianteRosterExtendido[])
    } catch {
      await cargarRosterLocal().catch(() => {})
    }
  }, [exam.id])

  useEffect(() => {
    void loadAsistencias()
    void loadRoster()
  }, [loadAsistencias, loadRoster])

  const stopScanner = useCallback(async () => {
    if (scannerInstanceRef.current) {
      try {
        if (scannerInstanceRef.current.isScanning) {
          await scannerInstanceRef.current.stop()
        }
        await scannerInstanceRef.current.clear()
      } catch (err) {
        console.warn('Error al liberar cámara:', err)
      } finally {
        scannerInstanceRef.current = null
      }
    }
    setCameraActive(false)
  }, [])

  // Proceso de escaneo con soporte híbrido Online/Offline
  const handleScan = useCallback(
    async (decodedText: string) => {
      if (isPausedRef.current) return

      isPausedRef.current = true
      setValidationResult(null)
      setIsValidating(true)

      // Función auxiliar para resolver con el motor offline de Dexie
      const ejecutarOffline = async () => {
        try {
          const resOffline = await procesarIngresoEscaneado(decodedText, exam.id, token, undefined, true)

          if (resOffline.success) {
            const stOffline = (resOffline.estudiante || {}) as EstudianteVerificadoPayload
            // Buscar también en el roster precargado si faltara algún campo
            const stRoster = roster.find(
              (r) =>
                (stOffline.id && r.id === stOffline.id) ||
                (stOffline.codigo_sis && r.codigo_sis === stOffline.codigo_sis)
            )

            const estudiantePendiente: EstudianteValidado = {
              id: stOffline.id || stRoster?.id,
              nombreCompleto: stOffline.nombre_completo || stRoster?.nombre_completo,
              codigoSis: stOffline.codigo_sis || stRoster?.codigo_sis,
              ci: (stOffline.ci ?? stRoster?.ci) ?? undefined,
              ciExtension: (stOffline.ci_extension ?? stRoster?.ci_extension) ?? '',
              fotoPerfilUrl: (stOffline.foto_perfil_url ?? stOffline.foto_url ?? stRoster?.foto_perfil_url) ?? null,
            }

            setPendingConfirm({
              tipo: 'qr',
              qrData: decodedText,
              estudiante: estudiantePendiente,
            })
            setValidationResult({
              estado: 'pendiente',
              estudiante: estudiantePendiente,
              mensaje: resOffline.mensaje,
            })
          } else {
            const codigoError = resOffline.codigo || resOffline.detalles?.codigo

            setValidationResult(
              mapOfflineResultToDialog({
                codigo: codigoError,
                mensaje: resOffline.mensaje,
                estudiante: resOffline.estudiante,
                detalles: resOffline.detalles,
              })
            )
          }
        } catch (offlineErr) {
          setValidationResult(mapVerificationError(offlineErr))
        }
        setShowModal(true)
      }

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        await ejecutarOffline()
        setIsValidating(false)
        return
      }

      try {
        const res = await api.post<VerificationResponse>(
          `/examenes/${exam.id}/verificar-ingreso`,
          { qr_data: decodedText, solo_validar: true }
        )

        const stOnline = res.estudiante || {}
        // Enlace de respaldo contra el padrón (roster)
        const stRoster = roster.find(
          (r) =>
            (stOnline.id && r.id === stOnline.id) ||
            r.codigo_sis === (stOnline.codigo_sis || stOnline.sis)
        )

        const estudianteValidado: EstudianteValidado = {
          id: stOnline.id || stRoster?.id,
          nombreCompleto:
            stOnline.nombre_completo || stOnline.nombre || stRoster?.nombre_completo,
          codigoSis: stOnline.codigo_sis || stOnline.sis || stRoster?.codigo_sis,
          ci: (stOnline.ci ?? stRoster?.ci) ?? undefined,
          ciExtension: (stOnline.ci_extension ?? stRoster?.ci_extension) ?? '',
          fotoPerfilUrl:
            stOnline.foto_perfil_url ||
            stOnline.foto_url ||
            stRoster?.foto_perfil_url ||
            null,
          fotoVerificacionUrl: stOnline.foto_verificacion_url ?? null,
        }

        if (res.requiere_confirmacion || res.resultado === 'PENDIENTE_CONFIRMACION') {
          setPendingConfirm({
            tipo: 'qr',
            qrData: decodedText,
            estudiante: estudianteValidado,
          })
          setValidationResult({
            estado: 'pendiente',
            estudiante: estudianteValidado,
            mensaje: res.message,
          })
        } else {
          setValidationResult({
            estado: 'autorizado',
            estudiante: estudianteValidado,
            horaIngreso: res.detalles?.hora_ingreso || new Date().toLocaleTimeString(),
          })
          void loadAsistencias()
        }
        setShowModal(true)
      } catch (error: any) {
        const tieneRespuestaDelServidor = Boolean(error?.status && error.status >= 400)

        if (tieneRespuestaDelServidor && error instanceof ApiError) {
          setValidationResult(mapVerificationError(error))
          setShowModal(true)
          return
        }

        console.warn('Fallo de red en la API. Recurriendo a validación offline...')
        await ejecutarOffline()
      } finally {
        setIsValidating(false)
      }
    },
    [exam.id, token, loadAsistencias, roster]
  )

  // Ingreso Manual Asistido sin QR (paso 1: previsualizar datos y fotos para confirmar)
  const handleIngresoManual = (student: EstudianteRosterExtendido) => {
    const estudianteManual: EstudianteValidado = {
      id: student.id,
      nombreCompleto: student.nombre_completo,
      codigoSis: student.codigo_sis,
      ci: student.ci ?? undefined,
      ciExtension: student.ci_extension ?? '',
      fotoPerfilUrl: student.foto_perfil_url ?? null,
    }
    setPendingConfirm({
      tipo: 'manual',
      estudiante: estudianteManual,
    })
    setValidationResult({
      estado: 'pendiente',
      estudiante: estudianteManual,
    })
    setShowModal(true)
  }

  const handleConfirmarAutorizacion = async () => {
    if (!pendingConfirm) return
    setConfirmLoading(true)

    try {
      if (pendingConfirm.tipo === 'qr' && pendingConfirm.qrData) {
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          const resOffline = await procesarIngresoEscaneado(
            pendingConfirm.qrData,
            exam.id,
            token,
            undefined,
            false
          )
          if (resOffline.success) {
            setValidationResult({
              estado: 'autorizado',
              estudiante: pendingConfirm.estudiante,
              horaIngreso: resOffline.detalles?.hora_ingreso || new Date().toLocaleTimeString(),
            })
            void loadAsistencias()
          } else {
            setValidationResult(
              mapOfflineResultToDialog({
                codigo: resOffline.codigo || resOffline.detalles?.codigo,
                mensaje: resOffline.mensaje,
                estudiante: resOffline.estudiante,
                detalles: resOffline.detalles,
              })
            )
          }
        } else {
          try {
            const res = await api.post<VerificationResponse>(
              `/examenes/${exam.id}/verificar-ingreso`,
              { qr_data: pendingConfirm.qrData, solo_validar: false }
            )
            setValidationResult({
              estado: 'autorizado',
              estudiante: pendingConfirm.estudiante,
              horaIngreso: res.detalles?.hora_ingreso || new Date().toLocaleTimeString(),
            })
            void loadAsistencias()
          } catch (error) {
            if (error instanceof ApiError && error.status >= 400) {
              setValidationResult(mapVerificationError(error))
            } else {
              const resOffline = await procesarIngresoEscaneado(
                pendingConfirm.qrData,
                exam.id,
                token,
                undefined,
                false
              )
              if (resOffline.success) {
                setValidationResult({
                  estado: 'autorizado',
                  estudiante: pendingConfirm.estudiante,
                  horaIngreso: resOffline.detalles?.hora_ingreso || new Date().toLocaleTimeString(),
                })
                void loadAsistencias()
              } else {
                setValidationResult(
                  mapOfflineResultToDialog({
                    codigo: resOffline.codigo || resOffline.detalles?.codigo,
                    mensaje: resOffline.mensaje,
                    estudiante: resOffline.estudiante,
                    detalles: resOffline.detalles,
                  })
                )
              }
            }
          }
        }
      } else {
        setManualLoading(true)
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          const resOffline = await procesarIngresoEscaneado(
            pendingConfirm.estudiante.codigoSis || '',
            exam.id,
            token,
            undefined,
            false
          )
          if (resOffline.success) {
            setValidationResult({
              estado: 'autorizado',
              estudiante: pendingConfirm.estudiante,
              horaIngreso: resOffline.detalles?.hora_ingreso || new Date().toLocaleTimeString(),
            })
            setSearchQuery('')
            void loadAsistencias()
          } else {
            setValidationResult(
              mapOfflineResultToDialog({
                codigo: resOffline.codigo || resOffline.detalles?.codigo,
                mensaje: resOffline.mensaje,
                estudiante: resOffline.estudiante,
                detalles: resOffline.detalles,
              })
            )
          }
        } else {
          try {
            const response = await api.post<VerificationResponse>(
              `/examenes/${exam.id}/registro-manual`,
              {
                id_estudiante: pendingConfirm.estudiante.id,
                motivo: 'Autorizado manualmente desde panel',
              }
            )
            setValidationResult({
              estado: 'autorizado',
              estudiante: pendingConfirm.estudiante,
              horaIngreso: response.detalles?.hora_ingreso || new Date().toLocaleTimeString(),
            })
            setSearchQuery('')
            void loadAsistencias()
          } catch (error) {
            if (error instanceof ApiError && error.status >= 400) {
              setValidationResult(mapVerificationError(error))
            } else {
              const resOffline = await procesarIngresoEscaneado(
                pendingConfirm.estudiante.codigoSis || '',
                exam.id,
                token,
                undefined,
                false
              )
              if (resOffline.success) {
                setValidationResult({
                  estado: 'autorizado',
                  estudiante: pendingConfirm.estudiante,
                  horaIngreso: resOffline.detalles?.hora_ingreso || new Date().toLocaleTimeString(),
                })
                setSearchQuery('')
                void loadAsistencias()
              } else {
                setValidationResult(
                  mapOfflineResultToDialog({
                    codigo: resOffline.codigo || resOffline.detalles?.codigo,
                    mensaje: resOffline.mensaje,
                    estudiante: resOffline.estudiante,
                    detalles: resOffline.detalles,
                  })
                )
              }
            }
          }
        }
      }
      setPendingConfirm(null)
    } catch (error) {
      setValidationResult(mapVerificationError(error))
      setPendingConfirm(null)
    } finally {
      setConfirmLoading(false)
      setManualLoading(false)
    }
  }

  const handleRechazarSuplantacion = async () => {
    if (!pendingConfirm) return
    setConfirmLoading(true)

    const estudianteActual = pendingConfirm.estudiante
    const origen = pendingConfirm.tipo === 'qr' ? 'QR' : 'MANUAL'

    try {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        await registrarSuplantacionOffline(
          exam.id,
          estudianteActual.id,
          estudianteActual.codigoSis || 'DESCONOCIDO'
        )
      } else {
        try {
          await api.post(`/examenes/${exam.id}/suplantacion`, {
            id_estudiante: estudianteActual.id,
            origen,
          })
        } catch (err) {
          if (err instanceof ApiError && err.status >= 400 && err.status < 500) {
            throw err
          }
          await registrarSuplantacionOffline(
            exam.id,
            estudianteActual.id,
            estudianteActual.codigoSis || 'DESCONOCIDO'
          )
        }
      }

      setValidationResult({
        estado: 'rechazado',
        codigo: 'ERROR_VALIDACION',
        motivo:
          'Ingreso denegado por suplantación de identidad. Se registró en Intentos No Autorizados sin marcar asistencia al estudiante.',
        estudiante: estudianteActual,
      })
      setPendingConfirm(null)
    } catch (error) {
      setValidationResult(mapVerificationError(error))
      setPendingConfirm(null)
    } finally {
      setConfirmLoading(false)
    }
  }

  const startScanner = useCallback(async () => {
    setCameraError(null)
    setIsValidating(false)
    isPausedRef.current = false

    await stopScanner()

    const container = document.getElementById(READER_ID)
    if (!container) return

    try {
      const scanner = new Html5Qrcode(READER_ID)
      scannerInstanceRef.current = scanner

      await scanner.start(
        { facingMode: 'environment' },
        {
          fps: 15,
          qrbox: (viewfinderWidth, viewfinderHeight) => {
            const minEdge = Math.min(viewfinderWidth, viewfinderHeight)
            const edgeSize = Math.floor(minEdge * 0.7)
            return { width: edgeSize, height: edgeSize }
          },
          aspectRatio: 1,
        },
        (decodedText) => void handleScan(decodedText),
        () => {}
      )

      setCameraActive(true)
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'No se pudo acceder a la cámara. Revisa los permisos del navegador.'
      setCameraError(message)
      setCameraActive(false)
    }
  }, [handleScan, stopScanner])

  useEffect(() => {
    let mounted = true
    const timeout = setTimeout(() => {
      if (mounted) void startScanner()
    }, 150)

    return () => {
      mounted = false
      clearTimeout(timeout)
      void stopScanner()
    }
  }, [startScanner, stopScanner])

  const handleCloseModal = () => {
    setShowModal(false)
    setValidationResult(null)
    setPendingConfirm(null)
    setConfirmLoading(false)

    setTimeout(() => {
      isPausedRef.current = false
    }, 300)
  }

  // Filtrar candidatos para ingreso manual (excluyendo los que ya ingresaron)
  const filteredCandidates = searchQuery.trim()
    ? roster.filter((st) => {
        const query = searchQuery.toLowerCase()
        const matchText = `${st.nombre_completo} ${st.codigo_sis} ${st.ci ?? ''}`.toLowerCase()
        const yaIngreso = asistencias.some((a) => a.estudiante_id === st.id)
        return matchText.includes(query) && !yaIngreso
      })
    : []

  return (
    <>
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Columna Izquierda: Cámara y Búsqueda Manual (7 cols) */}
        <div className="space-y-6 lg:col-span-7">
          {/* Lector de Cámara */}
          <Card className="overflow-hidden rounded-2xl border-border bg-card shadow-xs">
            <CardContent className="flex flex-col items-center justify-center p-4 sm:p-6">
              <div className="mb-4 w-full max-w-sm text-left">
                <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-sci-cyan">
                  Control de ingreso
                </span>
                <h2 className="mt-1 flex items-center gap-2 text-lg font-extrabold text-foreground">
                  <QrCode className="h-5 w-5 text-sci-cyan" aria-hidden="true" />
                  Escáner de credenciales
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  Centre el código QR del estudiante dentro del recuadro para validar su ingreso.
                </p>
              </div>

              <div className="relative w-full max-w-sm overflow-hidden rounded-2xl border-2 border-border bg-black shadow-inner">
                <div
                  id={READER_ID}
                  className="aspect-square w-full overflow-hidden [&_video]:h-full [&_video]:w-full [&_video]:object-cover"
                />

                {cameraActive && !showModal && !isValidating && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <div className="h-48 w-48 rounded-2xl border-2 border-sci-cyan/70 shadow-[0_0_15px_rgba(22,143,189,0.3)]">
                      <div className="h-0.5 w-full animate-pulse bg-gradient-to-r from-transparent via-sci-cyan to-transparent" />
                    </div>
                  </div>
                )}

                {isValidating && (
                  <div
                    className="absolute inset-0 flex flex-col items-center justify-center bg-sci-navy/85 p-6 text-center text-white backdrop-blur-[1px]"
                    role="status"
                    aria-live="polite"
                  >
                    <div className="grid h-14 w-14 place-items-center rounded-full bg-white/95 shadow-lg">
                      <Loader2 className="h-8 w-8 animate-spin text-sci-cyan" aria-hidden="true" />
                    </div>
                    <p className="mt-4 text-sm font-extrabold">Validando ingreso...</p>
                    <p className="mt-1 text-xs font-medium text-white/75">
                      Verificando credencial de acceso
                    </p>
                  </div>
                )}

                {!cameraActive && !cameraError && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center bg-card/90 p-6 text-center text-muted-foreground">
                    <Camera className="h-10 w-10 animate-pulse text-sci-cyan" />
                    <p className="mt-3 text-xs font-semibold text-foreground">Iniciando cámara...</p>
                  </div>
                )}

                {cameraError && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center bg-card p-6 text-center">
                    <VideoOff className="h-10 w-10 text-sci-red" />
                    <p className="mt-3 text-xs font-semibold text-sci-red">{cameraError}</p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void startScanner()}
                      className="mt-4 cursor-pointer gap-1.5 text-xs"
                    >
                      <RefreshCw className="h-3.5 w-3.5" /> Reintentar
                    </Button>
                  </div>
                )}
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                {cameraActive ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void stopScanner()}
                    disabled={isValidating}
                    className="cursor-pointer gap-1.5 text-xs text-sci-red hover:text-sci-red"
                  >
                    <VideoOff className="h-3.5 w-3.5" /> Detener cámara
                  </Button>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => void startScanner()}
                    disabled={isValidating}
                    className="cursor-pointer gap-1.5 bg-sci-blue text-xs text-white hover:opacity-90"
                  >
                    <Camera className="h-3.5 w-3.5" /> Encender cámara
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Ingreso Manual por Nombre o SIS */}
          <Card className="rounded-2xl border-border bg-card shadow-xs">
            <CardContent className="space-y-3 p-5">
              <div className="flex items-center gap-2">
                <UserCheck className="h-4 w-4 text-sci-cyan" />
                <h3 className="font-bold text-xs text-sci-navy">
                  Ingreso manual sin QR
                </h3>
              </div>
              <p className="text-[11px] text-muted-foreground">
                Busca al alumno por nombre, apellido o código SIS para permitir su ingreso manualmente.
              </p>

              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Escribe el nombre o código SIS del estudiante..."
                  className="h-10 pl-9 text-xs bg-background"
                />
              </div>

              {searchQuery.trim() !== '' && (
                <div className="max-h-60 overflow-y-auto divide-y divide-border rounded-xl border border-border bg-muted/20">
                  {filteredCandidates.map((cand) => (
                    <div
                      key={cand.id}
                      className="flex items-center justify-between gap-3 p-3 text-xs hover:bg-muted/40 transition-colors"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <AvatarCandidatoManual
                          id={cand.id}
                          nombre={cand.nombre_completo}
                          hasFoto={Boolean(cand.foto_perfil_url)}
                        />
                        <div className="min-w-0">
                          <p className="truncate font-bold text-sci-navy">{cand.nombre_completo}</p>
                          <p className="text-[11px] text-muted-foreground">
                            SIS: {cand.codigo_sis} · CI:{' '}
                            {cand.ci
                              ? `${cand.ci}${cand.ci_extension ? `-${cand.ci_extension}` : ''}`
                              : 'Sin CI'}
                          </p>
                        </div>
                      </div>

                      <Button
                        type="button"
                        size="sm"
                        disabled={manualLoading}
                        onClick={() => void handleIngresoManual(cand)}
                        className="shrink-0 cursor-pointer bg-sci-blue text-[11px] font-semibold text-white hover:opacity-90 h-8"
                      >
                        Dar Ingreso
                      </Button>
                    </div>
                  ))}

                  {filteredCandidates.length === 0 && (
                    <div className="p-4 text-center text-xs text-muted-foreground">
                      No se hallaron estudiantes pendientes con ese criterio.
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Columna Derecha: Controles Offline, Control de Sesión y Estudiantes en Sala (5 cols) */}
        <div className="space-y-4 lg:col-span-5">
          {/* Tarjeta de Control de Sesión */}
          <Card className="rounded-2xl border-border bg-card shadow-xs">
            <CardContent className="space-y-3 p-5 text-xs">
              <h3 className="flex items-center gap-2 font-bold text-sci-navy">
                <ShieldCheck className="h-4 w-4 text-sci-cyan" /> Control de sesión
              </h3>

              <div className="rounded-xl border border-border bg-muted/30 p-3">
                <p className="text-[11px] text-muted-foreground">Evaluación activa:</p>
                <p className="break-words font-semibold leading-snug text-foreground">
                  {exam.nombre}
                </p>
              </div>

              <div className="rounded-xl border border-border bg-muted/30 p-3">
                <p className="text-[11px] text-muted-foreground">Ambiente asignado:</p>
                <p className="font-semibold text-foreground">
                  {exam.aula?.nombre ?? 'Aula general'}
                </p>
              </div>

              <div className="flex items-center gap-2 rounded-xl border border-border bg-muted/30 p-3">
                {isValidating ? (
                  <Loader2 className="h-4 w-4 animate-spin text-sci-cyan" aria-hidden="true" />
                ) : (
                  <span
                    className={`h-2.5 w-2.5 rounded-full ${
                      cameraActive ? 'animate-pulse bg-emerald-500' : 'bg-muted-foreground'
                    }`}
                  />
                )}
                <span className="font-medium text-foreground">
                  {isValidating
                    ? 'Validando ingreso...'
                    : cameraActive
                      ? 'Lector activo y listo'
                      : 'Lector en espera'}
                </span>
              </div>

              <p className="text-[11px] leading-relaxed text-muted-foreground">
                El lector se pausa automáticamente al detectar un QR y se habilita nuevamente al
                cerrar el resultado.
              </p>
            </CardContent>
          </Card>

          {/* Tarjeta de Estudiantes en Sala */}
          <Card className="rounded-2xl border-border bg-card shadow-xs">
            <CardContent className="space-y-4 p-5">
              <div className="flex items-center justify-between border-b border-border pb-3">
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-sci-cyan" />
                  <h3 className="font-bold text-xs text-sci-navy">
                    Estudiantes en Sala ({asistencias.length})
                  </h3>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => void loadAsistencias()}
                  className="h-7 w-7 p-0 cursor-pointer text-muted-foreground hover:text-foreground"
                  title="Actualizar lista"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loadingAsistencias ? 'animate-spin' : ''}`} />
                </Button>
              </div>

              <div className="max-h-[360px] overflow-y-auto space-y-2 pr-1">
                {asistencias.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between rounded-xl border border-border bg-muted/20 p-3 text-xs"
                  >
                    <div className="space-y-0.5">
                      <p className="font-bold text-sci-navy truncate max-w-[170px] sm:max-w-[200px]">
                        {item.nombre_completo}
                      </p>
                      <p className="text-[11px] text-muted-foreground font-mono">
                        SIS: {item.codigo_sis}
                      </p>
                    </div>

                    <div className="flex flex-col items-end gap-1">
                      <span className="flex items-center gap-1 font-mono text-[11px] text-muted-foreground">
                        <Clock className="h-3 w-3 text-sci-cyan" />
                        {item.hora_ingreso}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[9px] font-bold ${
                          item.metodo === 'QR'
                            ? 'border border-emerald-500/30 bg-emerald-500/10 text-emerald-700'
                            : 'border border-blue-500/30 bg-blue-500/10 text-blue-700'
                        }`}
                      >
                        {item.metodo === 'QR' ? (
                          <>
                            <QrCode className="h-2.5 w-2.5" /> QR
                          </>
                        ) : (
                          'MANUAL'
                        )}
                      </span>
                    </div>
                  </div>
                ))}

                {asistencias.length === 0 && (
                  <div className="py-10 text-center text-xs text-muted-foreground">
                    Aún no se registran ingresos en este examen.
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Modal de Feedback */}
      <ResultadoValidacionDialog
        open={showModal}
        resultado={validationResult}
        examen={exam}
        onClose={handleCloseModal}
        onAutorizar={() => void handleConfirmarAutorizacion()}
        onRechazarSuplantacion={() => void handleRechazarSuplantacion()}
        confirmLoading={confirmLoading}
      />
    </>
  )
}