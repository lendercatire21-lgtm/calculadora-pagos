import test from 'node:test'
import assert from 'node:assert/strict'
import {
  parsearMontoVE,
  calcularComparacion,
  formatearResumenTexto,
  TASAS_RESPALDO,
} from './calc.js'

test('parsearMontoVE entiende formatos venezolanos e internacionales', () => {
  assert.equal(parsearMontoVE('94.000'), 94000)
  assert.equal(parsearMontoVE('94.000,50'), 94000.5)
  assert.equal(parsearMontoVE('1.250.000'), 1250000)
  assert.equal(parsearMontoVE('95,5'), 95.5)
  assert.equal(parsearMontoVE('95.50'), 95.5)
  assert.equal(parsearMontoVE('$ 93'), 93)
  assert.equal(parsearMontoVE(''), null)
  assert.equal(parsearMontoVE('0'), null)
})

test('exige mínimo dos formas de pago para comparar', () => {
  const uno = calcularComparacion({ 'USD-USA': '95' }, TASAS_RESPALDO.tasas)
  assert.equal(uno.ok, false)
  assert.equal(uno.cantidad, 1)
})

test('ejemplo real con tasas del día: Bolívares gana y detecta falso descuento en efectivo', () => {
  const res = calcularComparacion(
    {
      'VES-VEN': '94.000',
      'USD-USA': '95',
      'USDT': '95',
      'USD-EF': '93',
    },
    TASAS_RESPALDO.tasas
  )
  assert.equal(res.ok, true)
  assert.equal(res.ganadora.via.id, 'VES-VEN')
  assert.equal(res.ordenadas[1].via.id, 'USD-USA')
  assert.equal(res.ordenadas[2].via.id, 'USD-EF')
  assert.equal(res.ordenadas[3].via.id, 'USDT')
  assert.ok(Math.abs(res.ganadora.costoReal - 87.87) < 0.02)
  assert.ok(Math.abs(res.ahorroMaximo - 7.13) < 0.02)
  assert.ok(res.tasaComercio)
  assert.ok(Math.abs(res.tasaComercio.implicita - 989.47) < 0.05)
  assert.ok(res.alertaFalsoDescuento)
  assert.equal(res.alertaFalsoDescuento.aparente, 'Dólares en efectivo')
  assert.equal(res.alertaFalsoDescuento.mejor, 'Zelle')
  assert.ok(Math.abs(res.alertaFalsoDescuento.ahorroReal - 2.43) < 0.02)
})

test('ejemplo de Lender: cien dólares en Binance vs cien dólares en Zelle gana Zelle', () => {
  const res = calcularComparacion(
    {
      'USDT': '100',
      'USD-USA': '100',
    },
    TASAS_RESPALDO.tasas
  )
  assert.equal(res.ok, true)
  assert.equal(res.ganadora.via.id, 'USD-USA')
  assert.ok(res.ahorroMaximo > 2.5 && res.ahorroMaximo < 2.7)
  const texto = formatearResumenTexto(res, TASAS_RESPALDO)
  assert.match(texto, /\*¿Cómo conviene pagar hoy\?\*/)
  assert.match(texto, /Mejor opción:\* Zelle/)
  assert.match(texto, /Tasas de referencia: BCV/)
})

test('acepta opciones adicionales como Zinli y Euros en efectivo', () => {
  const res = calcularComparacion(
    {
      'USD-ZINLI': '100',
      'EUR-EF': '95',
    },
    TASAS_RESPALDO.tasas
  )
  assert.equal(res.ok, true)
  assert.equal(res.ganadora.via.id, 'USD-ZINLI')
})
