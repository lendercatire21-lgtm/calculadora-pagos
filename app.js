import {
  VIAS_CATALOGO,
  TASAS_RESPALDO,
  parsearMontoVE,
  formatoVE,
  formatoPorcentajeDelta,
  calcularComparacion,
  formatearResumenTexto,
} from './calc.js?v=3'

const clonar = obj => JSON.parse(JSON.stringify(obj))

const SB_URL = 'https://dfzaskuxbegnzzoqvsrd.supabase.co'
const SB_APIKEY = 'sb_publishable_lbzqlPzo38nWSLWxEW75GQ_ibF0rnyb'
const EURO_BCV_URL = 'https://ve.dolarapi.com/v1/euros/oficial'

const CLAVE_CODIGO = 'como_pago_codigo_v1'
const CLAVE_CACHE = 'como_pago_tasas_cache_v1'
const CLAVE_MANUAL = 'como_pago_tasas_manual_v1'

const estado = {
  codigo: '',
  nombre: '',
  esDueno: false,
  modoManualPuro: false,
  enLinea: false,
  actualizadoEn: null,
  tasasServidor: clonar(TASAS_RESPALDO),
  tasasManuales: null,
  montos: {},
  ultimoResultado: null,
  ultimoEnlaceInvitado: '',
}

const $ = id => document.getElementById(id)

// ==================== UTILIDADES ====================
function tasasActivas() {
  if (!estado.tasasManuales) return estado.tasasServidor
  const base = clonar(estado.tasasServidor)
  if (estado.tasasManuales.bcv_usd > 0) base.bcv_usd = estado.tasasManuales.bcv_usd
  if (estado.tasasManuales.bcv_eur > 0) base.bcv_eur = estado.tasasManuales.bcv_eur
  for (const [cat, val] of Object.entries(estado.tasasManuales.tasas || {})) {
    if (val > 0) {
      base.tasas[cat] = { ...(base.tasas[cat] || {}), salida: val }
    }
  }
  return base
}

function formatoHoraCaracas(iso) {
  if (!iso) return 'Hoy'
  try {
    const fecha = new Date(iso)
    return new Intl.DateTimeFormat('es-VE', {
      timeZone: 'America/Caracas',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(fecha)
  } catch {
    return 'Hoy'
  }
}

function leerLocal(clave) {
  try {
    const raw = localStorage.getItem(clave)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

function guardarLocal(clave, valor) {
  try {
    if (valor == null) localStorage.removeItem(clave)
    else localStorage.setItem(clave, JSON.stringify(valor))
  } catch {
    // Almacenamiento lleno o bloqueado
  }
}

// Respaldo progresivo para cerrar diálogos tocando afuera en navegadores sin closedby
function activarCierreAfuera() {
  if ('closedBy' in HTMLDialogElement.prototype) return
  const afuera = (e, dlg) => {
    const r = dlg.getBoundingClientRect()
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
  }
  for (const dlg of document.querySelectorAll('dialog[closedby="any"]')) {
    let presionoAfuera = false
    dlg.addEventListener('pointerdown', e => { presionoAfuera = afuera(e, dlg) })
    dlg.addEventListener('pointerup', e => {
      if (presionoAfuera && afuera(e, dlg)) dlg.close()
    })
  }
}

// ==================== COMUNICACIÓN SOLO LECTURA ====================
async function rpcPersonal(fn, cuerpo) {
  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), 9000)
  try {
    const res = await fetch(`${SB_URL}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: {
        apikey: SB_APIKEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(cuerpo),
      signal: ctl.signal,
    })
    const data = await res.json().catch(() => null)
    if (!res.ok) {
      throw new Error(data?.message || `Error ${res.status}`)
    }
    return data
  } finally {
    clearTimeout(t)
  }
}

async function consultarEuroBcv() {
  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), 5000)
  try {
    const res = await fetch(EURO_BCV_URL, { signal: ctl.signal })
    if (!res.ok) return null
    const data = await res.json()
    const num = Number(data?.promedio)
    return Number.isFinite(num) && num > 0 ? num : null
  } catch {
    return null
  } finally {
    clearTimeout(t)
  }
}

async function sincronizarTasas(codigo) {
  const [resp, euroBcv] = await Promise.all([
    rpcPersonal('calc_personal_tasas', { p_codigo: codigo }),
    consultarEuroBcv(),
  ])

  if (!resp || resp.ok !== true) {
    return { ok: false, error: resp?.error || 'codigo_invalido' }
  }

  const tasasCombinadas = clonar(TASAS_RESPALDO.tasas)
  for (const [cat, info] of Object.entries(resp.tasas || {})) {
    const s = Number(info?.salida)
    if (Number.isFinite(s) && s > 0) {
      tasasCombinadas[cat] = { moneda: info.moneda, salida: s, dato_de: info.dato_de }
    }
  }

  estado.nombre = resp.nombre || 'Personal'
  estado.esDueno = Boolean(resp.es_dueno)
  estado.enLinea = true
  estado.modoManualPuro = false
  estado.actualizadoEn = resp.actualizado_en || new Date().toISOString()
  estado.tasasServidor = {
    bcv_usd: Number(resp.bcv_usd) > 0 ? Number(resp.bcv_usd) : estado.tasasServidor.bcv_usd,
    bcv_eur: euroBcv || estado.tasasServidor.bcv_eur,
    tasas: tasasCombinadas,
  }

  guardarLocal(CLAVE_CACHE, {
    nombre: estado.nombre,
    esDueno: estado.esDueno,
    actualizadoEn: estado.actualizadoEn,
    tasasServidor: estado.tasasServidor,
  })

  return { ok: true }
}

// ==================== PINTADO DE VISTAS ====================
function mostrarVista(cual) {
  $('vista-acceso').hidden = cual !== 'acceso'
  $('vista-entrada').hidden = cual !== 'entrada'
  $('vista-resultado').hidden = cual !== 'resultado'
  if (cual === 'resultado') {
    $('titulo-resultado').focus()
  }
}

function pintarVisorTasas() {
  const t = tasasActivas()
  const hayManual = Boolean(estado.tasasManuales)
  const punto = $('punto-estado')
  const texto = $('texto-estado')

  if (hayManual) {
    punto.className = 'punto-estado ambar'
    texto.textContent = 'Tasas ajustadas a mano'
  } else if (estado.enLinea) {
    punto.className = 'punto-estado verde'
    texto.textContent = 'Tasas del día (informativo)'
  } else if (estado.modoManualPuro) {
    punto.className = 'punto-estado ambar'
    texto.textContent = 'Sin señal · Tasas de respaldo'
  } else {
    punto.className = 'punto-estado ambar'
    texto.textContent = 'Sin señal · Últimas guardadas'
  }

  $('tasa-bcv-usd').textContent = t.bcv_usd > 0 ? `${formatoVE(t.bcv_usd, 2)} Bs` : '—'
  $('tasa-bcv-eur').textContent = t.bcv_eur > 0 ? `${formatoVE(t.bcv_eur, 2)} Bs` : '—'
  const bn = t.tasas['VES-VEN']?.salida
  $('tasa-binance').textContent = bn > 0 ? `${formatoVE(bn, 2)} Bs` : '—'

  const z = formatoPorcentajeDelta(t.tasas['USD-USA']?.salida)
  const elZ = $('tasa-zelle')
  elZ.textContent = z.texto
  elZ.className = `ct-val num ${z.clase}`

  const ef = formatoPorcentajeDelta(t.tasas['USD-EF']?.salida)
  const elEf = $('tasa-efectivo')
  elEf.textContent = ef.texto
  elEf.className = `ct-val num ${ef.clase}`

  $('sub-usuario').textContent = estado.nombre
    ? `Calculadora personal · ${estado.nombre}`
    : 'Calculadora personal'
  $('btn-invitados').hidden = !estado.esDueno
}

function crearCampoVia(via, esUltimo, anchoTotal = false) {
  const wrap = document.createElement('div')
  wrap.className = `fila-pago${anchoTotal ? ' ancho-total' : ''}`

  const top = document.createElement('div')
  top.className = 'fila-pago-top'

  const label = document.createElement('label')
  label.className = 'nombre-metodo'
  label.htmlFor = `monto-${via.id}`
  label.textContent = via.nombre

  top.append(label)
  if (anchoTotal && via.sub) {
    const sub = document.createElement('span')
    sub.className = 'sub-metodo'
    sub.textContent = via.sub
    top.append(sub)
  }

  const caja = document.createElement('div')
  caja.className = 'caja-input'

  const prefijo = document.createElement('span')
  prefijo.className = 'prefijo num'
  prefijo.setAttribute('aria-hidden', 'true')
  prefijo.textContent = via.prefijo

  const input = document.createElement('input')
  input.id = `monto-${via.id}`
  input.name = via.id
  input.type = 'text'
  input.inputMode = 'decimal'
  input.autocomplete = 'off'
  input.spellcheck = false
  input.enterKeyhint = esUltimo ? 'done' : 'next'
  input.placeholder = '0,00'
  input.value = estado.montos[via.id] || ''
  if (input.value) caja.classList.add('con-valor')

  input.addEventListener('input', () => {
    estado.montos[via.id] = input.value
    caja.classList.toggle('con-valor', input.value.trim().length > 0)
    $('msg-calcular').textContent = ''
    actualizarContador()
  })

  caja.append(prefijo, input)
  wrap.append(top, caja)
  return wrap
}

function construirCampos() {
  const principales = VIAS_CATALOGO.filter(v => v.principal)
  const extras = VIAS_CATALOGO.filter(v => !v.principal)

  const contP = $('lista-vias-principales')
  const nodosP = principales.map((v, i) => crearCampoVia(v, i === principales.length - 1, v.id === 'VES-VEN'))

  const celdaExtra = document.createElement('div')
  celdaExtra.className = 'fila-pago'
  const lblExtra = document.createElement('span')
  lblExtra.className = 'sub-metodo'
  lblExtra.textContent = 'Más opciones'
  const btnExtra = document.createElement('button')
  btnExtra.id = 'btn-extras'
  btnExtra.type = 'button'
  btnExtra.className = 'btn-otra-via'
  const contE = $('lista-vias-extras')
  const abiertas = !contE.hidden
  btnExtra.setAttribute('aria-expanded', String(abiertas))
  btnExtra.setAttribute('aria-controls', 'lista-vias-extras')
  btnExtra.textContent = abiertas ? '− Ocultar extras' : '＋ Otra opción'
  btnExtra.addEventListener('click', () => {
    const abrir = contE.hidden
    contE.hidden = !abrir
    btnExtra.setAttribute('aria-expanded', String(abrir))
    btnExtra.textContent = abrir ? '− Ocultar extras' : '＋ Otra opción'
    if (abrir) contE.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  })
  celdaExtra.append(lblExtra, btnExtra)
  nodosP.push(celdaExtra)
  contP.replaceChildren(...nodosP)

  contE.replaceChildren(...extras.map((v, i) => crearCampoVia(v, i === extras.length - 1, false)))

  actualizarContador()
}

function actualizarContador() {
  let cuenta = 0
  for (const via of VIAS_CATALOGO) {
    if (parsearMontoVE(estado.montos[via.id]) != null) cuenta++
  }
  const pill = $('contador-vias')
  if (cuenta > 0) {
    pill.textContent = String(cuenta)
    pill.hidden = false
  } else {
    pill.hidden = true
  }
}

function pintarResultado(res) {
  estado.ultimoResultado = res
  $('res-hora').textContent = estado.tasasManuales
    ? 'Tasas ajustadas a mano'
    : estado.actualizadoEn
      ? `Tasas de hoy · ${formatoHoraCaracas(estado.actualizadoEn)}`
      : 'Tasas de respaldo'

  $('res-titulo').textContent = `Paga en ${res.ganadora.via.nombre}`
  $('res-caja').textContent = `${res.ganadora.textoCaja} en caja`
  $('res-costo-real').textContent = formatoVE(res.ganadora.costoReal, 2)
  $('res-ahorro').textContent = `${formatoVE(res.ahorroMaximo, 2)} · ${formatoVE(res.ahorroMaximoPct, 1)} %`
  $('res-ahorro-vs').textContent = `frente a ${res.masCara.via.nombre}`

  const bloqueDet = $('bloque-detector')
  if (res.tasaComercio) {
    bloqueDet.hidden = false
    $('texto-detector').innerHTML =
      `Este comercio te toma el dólar a <strong class="num">${formatoVE(res.tasaComercio.implicita, 2)} Bs</strong> y hoy a ti cada dólar digital te rinde <strong class="num">${formatoVE(res.tasaComercio.miTasaBs, 2)} Bs</strong>.`
  } else {
    bloqueDet.hidden = true
  }

  const cont = $('filas-ranking')
  const nodos = res.ordenadas.map(op => {
    const fila = document.createElement('div')
    fila.className = `fila-opcion${op.esGanadora ? ' primera' : ''}`

    const izq = document.createElement('div')
    izq.className = 'op-izq'

    const pos = document.createElement('div')
    pos.className = 'pos num'
    pos.textContent = String(op.posicion)

    const info = document.createElement('div')
    const nom = document.createElement('div')
    nom.className = 'op-nombre'
    nom.textContent = op.via.nombre
    const caja = document.createElement('div')
    caja.className = 'op-caja num'
    caja.textContent = `Pagas ${op.textoCaja}`
    info.append(nom, caja)
    izq.append(pos, info)

    const der = document.createElement('div')
    der.className = 'op-der'
    const real = document.createElement('span')
    real.className = 'op-real num'
    real.textContent = formatoVE(op.costoReal, 2)

    const diff = document.createElement('span')
    if (op.esGanadora) {
      diff.className = 'op-diff gana'
      diff.textContent = 'Ganadora'
    } else {
      diff.className = `op-diff num ${op.extraPct >= 6 ? 'caro' : 'extra'}`
      diff.textContent = `+${formatoVE(op.extra, 2)} · +${formatoVE(op.extraPct, 1)} %`
    }
    der.append(real, diff)
    fila.append(izq, der)
    return fila
  })
  cont.replaceChildren(...nodos)

  const aviso = $('aviso-trampa')
  if (res.alertaFalsoDescuento) {
    const a = res.alertaFalsoDescuento
    aviso.hidden = false
    aviso.textContent = `Ojo: aunque ${a.aparente} pide $ ${formatoVE(a.diferenciaNominal, 2)} menos que ${a.mejor}, pagar por ${a.mejor} te ahorra ${formatoVE(a.ahorroReal, 2)} dólares digitales reales.`
  } else {
    aviso.hidden = true
  }

  $('msg-copiar').textContent = ''
  mostrarVista('resultado')
}

// ==================== AJUSTE MANUAL DE TASAS ====================
function abrirDialogoTasas() {
  const t = tasasActivas()
  const cont = $('campos-tasas-manual')
  const definiciones = [
    { id: 'bcv_usd', nombre: 'Dólar BCV (informativo)', prefijo: 'Bs', valor: t.bcv_usd },
    { id: 'bcv_eur', nombre: 'Euro BCV (informativo)', prefijo: 'Bs', valor: t.bcv_eur },
    { id: 'VES-VEN', nombre: 'Binance · Bolívares por dólar digital', prefijo: 'Bs', valor: t.tasas['VES-VEN']?.salida },
    { id: 'USD-USA', nombre: 'Zelle · Dólares por dólar digital', prefijo: '$', valor: t.tasas['USD-USA']?.salida },
    { id: 'USD-EF', nombre: 'Efectivo · Dólares por dólar digital', prefijo: '$', valor: t.tasas['USD-EF']?.salida },
  ]

  cont.replaceChildren(...definiciones.map(d => {
    const wrap = document.createElement('div')
    wrap.className = 'fila-pago'
    const lbl = document.createElement('label')
    lbl.className = 'nombre-metodo'
    lbl.htmlFor = `man-${d.id}`
    lbl.textContent = d.nombre

    const caja = document.createElement('div')
    caja.className = 'caja-input con-valor'
    const pre = document.createElement('span')
    pre.className = 'prefijo num'
    pre.textContent = d.prefijo

    const inp = document.createElement('input')
    inp.id = `man-${d.id}`
    inp.name = d.id
    inp.type = 'text'
    inp.inputMode = 'decimal'
    inp.value = d.valor ? formatoVE(d.valor, d.prefijo === 'Bs' ? 2 : 4) : ''
    caja.append(pre, inp)
    wrap.append(lbl, caja)
    return wrap
  }))

  $('msg-tasas').textContent = ''
  $('dlg-tasas').showModal()
}

// ==================== GESTIÓN DE INVITADOS (SOLO DUEÑO) ====================
function generarCodigoInvitado() {
  const alfabeto = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const bytes = new Uint8Array(8)
  crypto.getRandomValues(bytes)
  const s = Array.from(bytes, b => alfabeto[b % alfabeto.length]).join('')
  return `INV-${s.slice(0, 4)}-${s.slice(4)}`
}

async function cargarListaInvitados() {
  const cont = $('lista-invitados')
  cont.textContent = 'Cargando accesos...'
  $('msg-invitados').textContent = ''
  try {
    const r = await rpcPersonal('calc_personal_gestionar', {
      p_codigo_dueno: estado.codigo,
      p_accion: 'listar',
    })
    if (!r?.ok) throw new Error('No se pudo cargar la lista.')
    const accesos = r.accesos || []
    cont.replaceChildren(...accesos.map(a => {
      const fila = document.createElement('div')
      fila.className = 'fila-inv'

      const izq = document.createElement('div')
      const nom = document.createElement('div')
      nom.className = 'inv-nombre'
      nom.textContent = a.nombre
      const meta = document.createElement('div')
      meta.className = 'inv-meta'
      meta.textContent = a.es_dueno
        ? 'Tu acceso principal'
        : a.activo
          ? (a.ultimo_uso_en ? `Activo · Usado ${formatoHoraCaracas(a.ultimo_uso_en)}` : 'Activo · Sin uso todavía')
          : 'Apagado'
      izq.append(nom, meta)

      const acc = document.createElement('div')
      acc.className = 'inv-acciones'

      if (a.es_dueno) {
        const chip = document.createElement('span')
        chip.className = 'chip-rol'
        chip.textContent = 'Dueño'
        acc.append(chip)
      } else {
        const btnToggle = document.createElement('button')
        btnToggle.type = 'button'
        btnToggle.className = 'btn-secundario compacto'
        btnToggle.textContent = a.activo ? 'Apagar' : 'Activar'
        btnToggle.addEventListener('click', async () => {
          btnToggle.disabled = true
          try {
            await rpcPersonal('calc_personal_gestionar', {
              p_codigo_dueno: estado.codigo,
              p_accion: 'estado',
              p_id: a.id,
              p_activo: !a.activo,
            })
            await cargarListaInvitados()
          } catch {
            $('msg-invitados').textContent = 'No se pudo cambiar el estado.'
            btnToggle.disabled = false
          }
        })

        const btnBorrar = document.createElement('button')
        btnBorrar.type = 'button'
        btnBorrar.className = 'btn-peligro'
        btnBorrar.textContent = 'Quitar'
        btnBorrar.addEventListener('click', async () => {
          btnBorrar.disabled = true
          try {
            await rpcPersonal('calc_personal_gestionar', {
              p_codigo_dueno: estado.codigo,
              p_accion: 'eliminar',
              p_id: a.id,
            })
            await cargarListaInvitados()
          } catch {
            $('msg-invitados').textContent = 'No se pudo quitar el acceso.'
            btnBorrar.disabled = false
          }
        })

        acc.append(btnToggle, btnBorrar)
      }

      fila.append(izq, acc)
      return fila
    }))
  } catch {
    cont.textContent = ''
    $('msg-invitados').textContent = 'Sin señal para gestionar invitados en este momento.'
  }
}

// ==================== EVENTOS ====================
function enlazarEventos() {
  // Mostrar/ocultar código
  $('btn-ver-codigo').addEventListener('click', () => {
    const inp = $('input-codigo')
    const btn = $('btn-ver-codigo')
    const mostrar = inp.type === 'password'
    inp.type = mostrar ? 'text' : 'password'
    btn.setAttribute('aria-pressed', String(mostrar))
    btn.textContent = mostrar ? 'Ocultar' : 'Ver'
  })

  // Entrar con código
  $('form-acceso').addEventListener('submit', async e => {
    e.preventDefault()
    const codigo = $('input-codigo').value.trim()
    const msg = $('msg-acceso')
    if (codigo.length < 6) {
      msg.textContent = 'Escribe un código válido.'
      $('input-codigo').focus()
      return
    }
    const btn = $('btn-entrar')
    btn.disabled = true
    btn.textContent = 'Conectando...'
    msg.textContent = ''
    try {
      const r = await sincronizarTasas(codigo)
      if (!r.ok) {
        msg.textContent = 'Código no válido o desactivado.'
        $('input-codigo').focus()
      } else {
        estado.codigo = codigo
        guardarLocal(CLAVE_CODIGO, codigo)
        pintarVisorTasas()
        mostrarVista('entrada')
      }
    } catch {
      msg.textContent = 'Sin conexión en este momento. Puedes entrar con tasas a mano.'
    } finally {
      btn.disabled = false
      btn.textContent = 'Entrar'
    }
  })

  // Modo sin señal directo
  $('btn-modo-manual').addEventListener('click', () => {
    estado.modoManualPuro = true
    estado.enLinea = false
    estado.esDueno = false
    estado.nombre = 'Sin señal'
    pintarVisorTasas()
    mostrarVista('entrada')
  })

  // Limpiar montos
  $('btn-limpiar').addEventListener('click', () => {
    estado.montos = {}
    construirCampos()
    $('msg-calcular').textContent = ''
  })

  // Cambiar código / salir
  $('btn-salir-top').addEventListener('click', () => {
    estado.codigo = ''
    estado.esDueno = false
    estado.nombre = ''
    guardarLocal(CLAVE_CODIGO, null)
    $('input-codigo').value = ''
    $('msg-acceso').textContent = ''
    mostrarVista('acceso')
  })

  // Calcular mejor opción
  $('form-calcular').addEventListener('submit', e => {
    e.preventDefault()
    const res = calcularComparacion(estado.montos, tasasActivas().tasas)
    if (!res.ok) {
      $('msg-calcular').textContent = res.error
      const primerVacio = VIAS_CATALOGO.find(v => parsearMontoVE(estado.montos[v.id]) == null)
      if (primerVacio) $(`monto-${primerVacio.id}`)?.focus()
      return
    }
    pintarResultado(res)
  })

  // Resultado: volver / nueva compra / copiar
  $('btn-cambiar-montos').addEventListener('click', () => {
    mostrarVista('entrada')
  })

  $('btn-nueva-compra').addEventListener('click', () => {
    estado.montos = {}
    construirCampos()
    mostrarVista('entrada')
  })

  $('btn-copiar').addEventListener('click', async () => {
    const texto = formatearResumenTexto(estado.ultimoResultado, tasasActivas())
    if (!texto) return
    let copiado = false
    try {
      await navigator.clipboard.writeText(texto)
      copiado = true
    } catch {
      try {
        const area = document.createElement('textarea')
        area.value = texto
        area.style.position = 'fixed'
        area.style.opacity = '0'
        document.body.append(area)
        area.select()
        copiado = document.execCommand('copy')
        area.remove()
      } catch {
        copiado = false
      }
    }
    if (copiado) {
      const btn = $('btn-copiar')
      btn.textContent = '¡Copiado!'
      $('msg-copiar').textContent = 'Mensaje listo para pegar en WhatsApp.'
      setTimeout(() => { btn.textContent = 'Copiar' }, 2000)
    } else {
      $('msg-copiar').textContent = 'No se pudo copiar automáticamente.'
    }
  })

  // Diálogo tasas
  $('btn-ajustar-tasas').addEventListener('click', abrirDialogoTasas)
  $('btn-cerrar-tasas').addEventListener('click', () => $('dlg-tasas').close())

  $('btn-refrescar-tasas').addEventListener('click', async () => {
    if (!estado.codigo) {
      $('msg-tasas').textContent = 'Entra con tu código para traer tasas en vivo.'
      return
    }
    const btn = $('btn-refrescar-tasas')
    btn.disabled = true
    btn.textContent = 'Actualizando...'
    try {
      const r = await sincronizarTasas(estado.codigo)
      if (!r.ok) {
        $('msg-tasas').textContent = 'Tu código fue desactivado.'
      } else {
        estado.tasasManuales = null
        guardarLocal(CLAVE_MANUAL, null)
        pintarVisorTasas()
        $('dlg-tasas').close()
      }
    } catch {
      $('msg-tasas').textContent = 'Sin señal para actualizar ahora.'
    } finally {
      btn.disabled = false
      btn.textContent = 'Actualizar ahora'
    }
  })

  $('btn-restaurar-tasas').addEventListener('click', () => {
    estado.tasasManuales = null
    guardarLocal(CLAVE_MANUAL, null)
    pintarVisorTasas()
    $('dlg-tasas').close()
  })

  $('form-tasas').addEventListener('submit', e => {
    e.preventDefault()
    const bcvUsd = parsearMontoVE($('man-bcv_usd').value)
    const bcvEur = parsearMontoVE($('man-bcv_eur').value)
    const bs = parsearMontoVE($('man-VES-VEN').value)
    const zelle = parsearMontoVE($('man-USD-USA').value)
    const ef = parsearMontoVE($('man-USD-EF').value)

    if (!bs || !zelle || !ef) {
      $('msg-tasas').textContent = 'Revisa que Binance, Zelle y Efectivo tengan valores mayores a cero.'
      return
    }
    estado.tasasManuales = {
      bcv_usd: bcvUsd || estado.tasasServidor.bcv_usd,
      bcv_eur: bcvEur || estado.tasasServidor.bcv_eur,
      tasas: { 'VES-VEN': bs, 'USD-USA': zelle, 'USD-EF': ef },
    }
    guardarLocal(CLAVE_MANUAL, estado.tasasManuales)
    pintarVisorTasas()
    $('dlg-tasas').close()
  })

  // Diálogo invitados
  $('btn-invitados').addEventListener('click', () => {
    $('caja-enlace-nuevo').hidden = true
    $('input-inv-nombre').value = ''
    $('dlg-invitados').showModal()
    cargarListaInvitados()
  })

  $('btn-cerrar-invitados').addEventListener('click', () => $('dlg-invitados').close())

  $('form-crear-invitado').addEventListener('submit', async e => {
    e.preventDefault()
    const nombre = $('input-inv-nombre').value.trim()
    if (!nombre) {
      $('msg-invitados').textContent = 'Escribe el nombre de la persona.'
      $('input-inv-nombre').focus()
      return
    }
    const codigoNuevo = generarCodigoInvitado()
    const btn = $('btn-crear-invitado')
    btn.disabled = true
    $('msg-invitados').textContent = ''
    try {
      const r = await rpcPersonal('calc_personal_gestionar', {
        p_codigo_dueno: estado.codigo,
        p_accion: 'crear',
        p_nombre: nombre,
        p_codigo_nuevo: codigoNuevo,
      })
      if (!r?.ok) {
        $('msg-invitados').textContent = 'No se pudo crear el acceso.'
      } else {
        const base = window.location.href.split('#')[0]
        estado.ultimoEnlaceInvitado = `${base}#codigo=${encodeURIComponent(codigoNuevo)}`
        $('texto-codigo-nuevo').textContent = `Acceso creado para ${nombre}. Código: ${codigoNuevo}`
        $('caja-enlace-nuevo').hidden = false
        $('input-inv-nombre').value = ''
        await cargarListaInvitados()
      }
    } catch {
      $('msg-invitados').textContent = 'Sin conexión para crear el invitado.'
    } finally {
      btn.disabled = false
    }
  })

  $('btn-copiar-enlace').addEventListener('click', async () => {
    if (!estado.ultimoEnlaceInvitado) return
    try {
      await navigator.clipboard.writeText(estado.ultimoEnlaceInvitado)
      $('btn-copiar-enlace').textContent = 'Enlace copiado'
      setTimeout(() => {
        $('btn-copiar-enlace').textContent = 'Copiar enlace listo para enviar'
      }, 2200)
    } catch {
      $('msg-invitados').textContent = 'No se pudo copiar el enlace.'
    }
  })
}

// ==================== ARRANQUE ====================
async function iniciar() {
  try {
    activarCierreAfuera()
    construirCampos()
    enlazarEventos()

    if ('serviceWorker' in navigator && window.location.protocol !== 'file:') {
      navigator.serviceWorker.register('./sw.js?v=3').catch(() => {})
    }

    const cache = leerLocal(CLAVE_CACHE)
    if (cache?.tasasServidor) {
      estado.tasasServidor = cache.tasasServidor
      estado.actualizadoEn = cache.actualizadoEn || null
      estado.nombre = cache.nombre || ''
      estado.esDueno = Boolean(cache.esDueno)
    }
    const manual = leerLocal(CLAVE_MANUAL)
    if (manual?.tasas) estado.tasasManuales = manual

    // Leer enlace mágico de invitado (#codigo=...) y limpiar barra inmediatamente
    const hash = window.location.hash || ''
    const match = hash.match(/codigo=([^&]+)/i)
    let codigoInicial = ''
    if (match) {
      codigoInicial = decodeURIComponent(match[1]).trim()
      try {
        history.replaceState(null, '', window.location.pathname + window.location.search)
      } catch { /* ignorar */ }
    } else {
      codigoInicial = leerLocal(CLAVE_CODIGO) || ''
    }

    if (!codigoInicial) {
      mostrarVista('acceso')
      return
    }

    estado.codigo = codigoInicial
    // Abrimos siempre de inmediato con las tasas guardadas o de respaldo (nunca pantalla en blanco)
    pintarVisorTasas()
    mostrarVista('entrada')

    try {
      const r = await sincronizarTasas(codigoInicial)
      if (!r.ok) {
        estado.codigo = ''
        guardarLocal(CLAVE_CODIGO, null)
        $('msg-acceso').textContent = 'Tu acceso fue desactivado o el código cambió.'
        mostrarVista('acceso')
        return
      }
      guardarLocal(CLAVE_CODIGO, codigoInicial)
      pintarVisorTasas()
      if ($('vista-resultado').hidden) mostrarVista('entrada')
    } catch {
      estado.enLinea = false
      pintarVisorTasas()
    }
  } catch {
    mostrarVista('acceso')
  }
}

iniciar()
