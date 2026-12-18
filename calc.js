// Motor puro de cálculo para la calculadora personal de pagos en caja.
// Todas las opciones se llevan a una única base real: dólares digitales (1,0000).
// En las tasas de Money Security, «salida» indica cuántas unidades de esa moneda
// equivalen a un dólar digital real (incluyendo costos de reposición o salida bancaria).
// Por tanto, el costo real en dólares digitales de pagar M en una vía es: M / salida.

export const VIAS_CATALOGO = [
  {
    id: 'VES-VEN',
    nombre: 'Bolívares',
    sub: 'Pago Móvil · Punto · Transferencia',
    prefijo: 'Bs',
    moneda: 'VES',
    principal: true,
    esDolares: false,
  },
  {
    id: 'USD-USA',
    nombre: 'Zelle',
    sub: 'Dólares Estados Unidos',
    prefijo: '$',
    moneda: 'USD',
    principal: true,
    esDolares: true,
  },
  {
    id: 'USDT',
    nombre: 'Dólar digital',
    sub: 'Binance',
    prefijo: '$',
    moneda: 'USDT',
    principal: true,
    esDolares: true,
  },
  {
    id: 'USD-EF',
    nombre: 'Dólares en efectivo',
    sub: 'Billetes',
    prefijo: '$',
    moneda: 'USD',
    principal: true,
    esDolares: true,
  },
  {
    id: 'USD-PAN',
    nombre: 'Panamá',
    sub: 'Transferencia dólares Panamá',
    prefijo: '$',
    moneda: 'USD',
    principal: false,
    esDolares: true,
  },
  {
    id: 'USD-ZINLI',
    nombre: 'Zinli',
    sub: 'Billetera dólares',
    prefijo: '$',
    moneda: 'USD',
    principal: false,
    esDolares: true,
  },
  {
    id: 'USD-WALLY',
    nombre: 'Wally',
    sub: 'Billetera dólares',
    prefijo: '$',
    moneda: 'USD',
    principal: false,
    esDolares: true,
  },
  {
    id: 'EUR-EF',
    nombre: 'Euros en efectivo',
    sub: 'Billetes euros',
    prefijo: '€',
    moneda: 'EUR',
    principal: false,
    esDolares: false,
  },
]

export const TASAS_RESPALDO = {
  bcv_usd: 939.9151,
  bcv_eur: 1006.7843,
  tasas: {
    'VES-VEN': { moneda: 'VES', salida: 1069.7681242 },
    'USD-USA': { moneda: 'USD', salida: 1.02667671 },
    'USDT': { moneda: 'USDT', salida: 1.0 },
    'USD-EF': { moneda: 'USD', salida: 0.97934944 },
    'USD-PAN': { moneda: 'USD', salida: 1.00033333 },
    'USD-ZINLI': { moneda: 'USD', salida: 1.032 },
    'USD-WALLY': { moneda: 'USD', salida: 1.009 },
    'EUR-EF': { moneda: 'EUR', salida: 0.93083333 },
  },
}

/**
 * Convierte texto numérico venezolano o internacional a número positivo finito.
 * Acepta: "94.000", "94.000,50", "94000.50", "95,5", "$ 95", "1.250.000,00".
 */
export function parsearMontoVE(texto) {
  if (texto == null) return null
  const limpio = String(texto).replace(/[^\d.,]/g, '').trim()
  if (!limpio) return null

  let normalizado = limpio
  const tieneComa = limpio.includes(',')
  const tienePunto = limpio.includes('.')

  if (tieneComa && tienePunto) {
    // El último separador es el decimal
    if (limpio.lastIndexOf(',') > limpio.lastIndexOf('.')) {
      normalizado = limpio.replace(/\./g, '').replace(',', '.')
    } else {
      normalizado = limpio.replace(/,/g, '')
    }
  } else if (tieneComa) {
    const partes = limpio.split(',')
    if (partes.length === 2 && partes[1].length <= 2) {
      normalizado = partes[0] + '.' + partes[1]
    } else if (partes.length === 2 && partes[1].length === 3 && partes[0].length <= 3) {
      // Ambiguo: "95,500" puede ser 95.5 o 95500; en Venezuela coma suele ser decimal si hay 1-2 digitos,
      // pero si el usuario escribe 94,000 con 3 ceros tras la coma, interpretamos coma como miles si tiene >=3 digitos.
      normalizado = partes.join('')
    } else {
      normalizado = partes[0] + '.' + partes.slice(1).join('')
    }
  } else if (tienePunto) {
    const partes = limpio.split('.')
    if (partes.length > 2) {
      // Varios puntos: separadores de miles ("1.250.000")
      normalizado = partes.join('')
    } else if (partes.length === 2 && partes[1].length === 3) {
      // Un punto seguido de exactamente 3 dígitos: formato de miles venezolano ("94.000")
      normalizado = partes.join('')
    }
    // En otro caso (ej. "95.5" o "95.50"), queda como decimal estándar.
  }

  const num = Number(normalizado)
  return Number.isFinite(num) && num > 0 ? num : null
}

export function formatoVE(numero, decimales = 2) {
  if (!Number.isFinite(Number(numero))) return '—'
  return new Intl.NumberFormat('es-VE', {
    minimumFractionDigits: decimales,
    maximumFractionDigits: decimales,
  }).format(Number(numero))
}

export function formatoPorcentajeDelta(salida) {
  const s = Number(salida)
  if (!Number.isFinite(s) || s <= 0) return { texto: '—', clase: '' }
  // Costo relativo de 1 unidad frente a 1 dólar digital: (1/salida - 1) * 100
  const pct = (1 / s - 1) * 100
  if (Math.abs(pct) < 0.05) return { texto: '0,0 %', clase: '' }
  if (pct < 0) return { texto: `−${formatoVE(Math.abs(pct), 1)} %`, clase: 'positivo' }
  return { texto: `+${formatoVE(pct, 1)} %`, clase: 'recargo' }
}

export function formatearMontoCaja(via, monto) {
  if (via.moneda === 'VES') return `${formatoVE(monto, 2)} Bs`
  if (via.moneda === 'EUR') return `€ ${formatoVE(monto, 2)}`
  return `$ ${formatoVE(monto, 2)}`
}

/**
 * Calcula y ordena todas las opciones ingresadas.
 * Requiere mínimo 2 opciones válidas.
 */
export function calcularComparacion(montosPorVia, tasasMap) {
  const items = []

  for (const via of VIAS_CATALOGO) {
    const monto = parsearMontoVE(montosPorVia[via.id])
    if (monto == null) continue
    const salida = Number(tasasMap?.[via.id]?.salida)
    if (!Number.isFinite(salida) || salida <= 0) continue

    const costoReal = monto / salida
    items.push({
      via,
      monto,
      salida,
      costoReal,
      textoCaja: formatearMontoCaja(via, monto),
    })
  }

  if (items.length < 2) {
    return {
      ok: false,
      cantidad: items.length,
      error: 'Escribe al menos dos montos para poder comparar.',
    }
  }

  items.sort((a, b) => a.costoReal - b.costoReal)

  const ganadora = items[0]
  const masCara = items[items.length - 1]
  const ahorroMaximo = masCara.costoReal - ganadora.costoReal
  const ahorroMaximoPct = masCara.costoReal > 0 ? (ahorroMaximo / masCara.costoReal) * 100 : 0

  const ordenadas = items.map((item, idx) => {
    const extra = item.costoReal - ganadora.costoReal
    const extraPct = ganadora.costoReal > 0 ? (extra / ganadora.costoReal) * 100 : 0
    return {
      ...item,
      posicion: idx + 1,
      esGanadora: idx === 0,
      extra,
      extraPct,
    }
  })

  // Detector de tasa implícita del comercio: si hay bolívares y alguna vía en dólares (prefiere Binance/USDT, luego cualquiera en USD)
  let tasaComercio = null
  const itemBs = ordenadas.find(x => x.via.id === 'VES-VEN')
  const itemRefUsd =
    ordenadas.find(x => x.via.id === 'USDT') ||
    ordenadas.find(x => x.via.esDolares)
  if (itemBs && itemRefUsd && itemRefUsd.monto > 0) {
    const implicita = itemBs.monto / itemRefUsd.monto
    tasaComercio = {
      implicita,
      miTasaBs: itemBs.salida,
      refNombre: itemRefUsd.via.nombre,
      convieneBs: implicita < itemBs.salida,
    }
  }

  // Detector de falsos descuentos: si una vía en dólares pide un precio nominal MENOR
  // que otra vía en dólares, pero en dólares digitales reales cuesta MÁS.
  let alertaFalsoDescuento = null
  const enDolares = ordenadas.filter(x => x.via.esDolares)
  let mayorSorpresa = 0
  for (let i = 0; i < enDolares.length; i++) {
    for (let j = i + 1; j < enDolares.length; j++) {
      const masBarataReal = enDolares[i]
      const masCaraReal = enDolares[j]
      if (masCaraReal.monto < masBarataReal.monto) {
        const ahorroOculto = masCaraReal.costoReal - masBarataReal.costoReal
        if (ahorroOculto > mayorSorpresa && ahorroOculto >= 0.1) {
          mayorSorpresa = ahorroOculto
          alertaFalsoDescuento = {
            aparente: masCaraReal.via.nombre,
            mejor: masBarataReal.via.nombre,
            diferenciaNominal: masBarataReal.monto - masCaraReal.monto,
            ahorroReal: ahorroOculto,
          }
        }
      }
    }
  }

  return {
    ok: true,
    cantidad: ordenadas.length,
    ganadora: ordenadas[0],
    masCara: ordenadas[ordenadas.length - 1],
    ahorroMaximo,
    ahorroMaximoPct,
    ordenadas,
    tasaComercio,
    alertaFalsoDescuento,
  }
}

export function formatearResumenTexto(res, tasasInfo = null) {
  if (!res?.ok) return ''
  const lineas = [
    '*¿Cómo conviene pagar hoy?*',
    '',
    `✅ *Mejor opción:* ${res.ganadora.via.nombre} (${res.ganadora.textoCaja})`,
    `• Costo real: *${formatoVE(res.ganadora.costoReal, 2)} dólares digitales*`,
    `• Ahorro máximo: *${formatoVE(res.ahorroMaximo, 2)} dólares digitales (${formatoVE(res.ahorroMaximoPct, 1)} %)* frente a ${res.masCara.via.nombre}`,
    '',
    '*Comparativa de opciones:*',
    ...res.ordenadas.map(op =>
      op.esGanadora
        ? `1. *${op.via.nombre}:* ${op.textoCaja} → ${formatoVE(op.costoReal, 2)} dólares digitales *(Mejor opción)*`
        : `${op.posicion}. *${op.via.nombre}:* ${op.textoCaja} → ${formatoVE(op.costoReal, 2)} dólares digitales (+${formatoVE(op.extra, 2)} · +${formatoVE(op.extraPct, 1)} %)`
    ),
  ]

  if (res.tasaComercio) {
    lineas.push(
      '',
      `💡 *Dato clave:* Este comercio toma el dólar a ${formatoVE(res.tasaComercio.implicita, 2)} Bs (tu rendimiento real hoy es ${formatoVE(res.tasaComercio.miTasaBs, 2)} Bs).`
    )
  }

  if (res.alertaFalsoDescuento) {
    const a = res.alertaFalsoDescuento
    lineas.push(
      `⚠️ *Ojo:* Aunque ${a.aparente} pide $ ${formatoVE(a.diferenciaNominal, 2)} menos que ${a.mejor}, pagar por ${a.mejor} ahorra ${formatoVE(a.ahorroReal, 2)} dólares digitales reales.`
    )
  }

  if (tasasInfo) {
    const partes = []
    if (tasasInfo.bcv_usd > 0) partes.push(`BCV ${formatoVE(tasasInfo.bcv_usd, 2)} Bs`)
    if (tasasInfo.tasas?.['VES-VEN']?.salida > 0) partes.push(`Binance ${formatoVE(tasasInfo.tasas['VES-VEN'].salida, 2)} Bs`)
    if (partes.length) {
      lineas.push('', `_Tasas de referencia: ${partes.join(' · ')}_`)
    }
  }

  return lineas.join('\n')
}
