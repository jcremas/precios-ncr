/** Pruebas del lector de pedidos por reglas (sin IA).
 *  Correr con: npm test
 *  El catálogo es el maestro de SKUs real (solo descripciones, sin precios). */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { leerPedidoPorReglas, type SkuParaLeer } from '../src/lib/leerPedido.ts'

const crudo: [number, string, string, number, string][] = [
  [11008938, 'Bordalesa 750 c/picada Oliva Tapon', 'BURDEOS', 1624, 'OLIVA'],
  [11008939, 'Bordalesa 750 Eco Oliva Rosca', 'BURDEOS', 1631, 'OLIVA'],
  [11004612, 'Nobile 750 Oliva Tapon', 'BURDEOS', 1392, 'OLIVA'],
  [11008943, 'Burdeos 1125 Oliva Tapon', 'BURDEOS', 1078, 'OLIVA'],
  [11008927, 'Conica Baja Eco750 Oliva Tapon', 'CÓNICA', 1218, 'OLIVA'],
  [11008930, 'Conica Baja Eco 750 Oliva Rosca', 'CÓNICA', 1218, 'OLIVA'],
  [11009707, 'Conica Baja Pesada 750 Oliva Tapon', 'CÓNICA', 1134, 'OLIVA'],
  [11003058, 'Meritage 750 Oliva Tapon', 'MERITAGE', 1160, 'OLIVA'],
  [11003152, 'Borgoña 750 c/picada Oliva Tapon', 'BORGOÑA', 1169, 'OLIVA'],
  [11008919, 'Elite 750 Oliva Tapón C/Papel', 'BURDEOS', 1248, 'OLIVA'],
  [11008915, 'LUCAS 750 Oliva Tapon 32 C/Papel', 'BURDEOS', 970, 'OLIVA'],
  [11000746, 'Espumante Liviana 750 Oliva Corona', 'ESPUMANTE', 1050, 'OLIVA'],
  [11008918, 'Espumante PREMIUM 750 Oliva Corona', 'ESPUMANTE', 994, 'OLIVA'],
  [11017427, 'Lic Bitter 750 Blanco Pilfer', 'BITTER', 1218, 'BLANCO'],
  [11017462, 'Espumante 750 Charmat Blanco Corona', 'ESPUMANTE', 1050, 'BLANCO'],
  [12012451, 'Cerveza 355 cc genérica', 'CERVEZA', 2128, 'AMBAR'],
  [11038405, 'Cerv GENERICA 500 cna Amb', 'CERVEZA', 1784, 'AMBAR'],
  [12028906, 'Cerv GENERICA 500 cna Esm', 'CERVEZA', 1784, 'ESMERALDA'],
  [11039180, 'Cerv GENERICA 1000 Amb NR', 'CERVEZA', 1002, 'AMBAR'],
  [11028889, 'Lic Bitter 750 Esmeralda Pilfer', 'BITTER', 1218, 'ESMERALDA'],
  [11019681, 'Salsa Tomate 1000 Blanco Corona', 'TOMATE', 1225, 'BLANCO'],
  [12023945, 'Aceto Porta 400 Esmeralda Pilfer', 'ACETO', 2380, 'ESMERALDA'],
  [11018949, 'Conica Baja Eco 750 Blanca Tapon', 'CÓNICA', 1218, 'BLANCO'],
  [11018934, 'Conica Baja Eco 750 Blanco Rosca', 'CÓNICA', 1218, 'BLANCO'],
  [11018935, 'Bordalesa Eco 750 c/picada Blanco Rosca', 'BURDEOS', 1631, 'BLANCO'],
]
const catalogo: SkuParaLeer[] = crudo.map(([sku, descripcion, familia, unidades_pallet, color]) =>
  ({ sku, descripcion, familia, unidades_pallet, color, sinonimos: null, estado: 'ACTIVO' }))

const leer = (t: string, cat = catalogo) => {
  const f = leerPedidoPorReglas(t, cat)
  assert.equal(f.length, 1, `"${t}" debería dar una fila`)
  return f[0]
}
const elige = (t: string, sku: number, cat = catalogo) => {
  const f = leer(t, cat)
  assert.equal(f.sku, sku, `"${t}" eligió ${f.sku} (${f.nota ?? ''}) y debía ser ${sku}`)
  return f
}
/** No elige: muestra estas opciones (en cualquier orden). */
const opciones = (t: string, skus: number[], cat = catalogo) => {
  const f = leer(t, cat)
  assert.equal(f.sku, null, `"${t}" no debía elegir y eligió ${f.sku}`)
  assert.equal(f.empate, true, `"${t}" debía marcar empate`)
  assert.deepEqual([...(f.alternativas ?? [])].sort(), [...skus].sort())
  return f
}

test('el caso de la captura: cónica baja oliva tapón NO da la blanca', () => {
  const f = opciones('3 pallets conica baja oliva tapon', [11008927, 11009707])
  assert.match(f.nota ?? '', /Eco \/ Pesada|Pesada \/ Eco/)
  assert.equal(f.pallets, 3)
})

test('al revés: cónica baja blanca tapón da la blanca, nunca oliva', () => {
  elige('3 pallets conica baja blanca tapon', 11018949)
  elige('3 pallets conica baja blanco tapon', 11018949)
  elige('2 pal conica baja flint corcho', 11018949)
  elige('2 pallets conica baja bca tapón', 11018949)
})

test('cada color descarta los productos de otro color', () => {
  elige('1 pallet conica baja eco oliva tapon', 11008927)
  elige('1 pallet conica baja eco verde tapon', 11008927)
  elige('1 pallet conica baja eco blanca tapon', 11018949)
  elige('1 pallet conica baja eco oliva rosca', 11008930)
  elige('1 pallet conica baja eco blanca rosca', 11018934)
  elige('1 pallet bitter blanco', 11017427)
  elige('1 pallet bitter esmeralda', 11028889)
  elige('1 pallet bitter verde claro', 11028889)
  elige('2 pallets cerveza 500 ambar', 11038405)
  elige('2 pallets cerveza 500 esmeralda', 12028906)
  elige('2 pallets cerveza 500 amb', 11038405)
  elige('2 pallets cerveza 1000 ambar', 11039180)
  elige('1 pallet espumante blanco', 11017462)
  for (const color of ['oliva', 'verde', 'blanca', 'ambar', 'esmeralda']) {
    for (const f of leerPedidoPorReglas(`3 pallets conica baja ${color} tapon`, catalogo)) {
      for (const n of [f.sku, ...(f.alternativas ?? [])].filter((x) => x != null)) {
        const s = catalogo.find((x) => x.sku === n)!
        const esperado = { oliva: 'OLIVA', verde: 'OLIVA', blanca: 'BLANCO', ambar: 'AMBAR', esmeralda: 'ESMERALDA' }[color]
        if (f.empate || f.sku === n) assert.equal(s.color, esperado, `"${color}" propuso ${s.descripcion}`)
      }
    }
  }
})

test('si la columna Color está mal cargada, manda la descripción', () => {
  const mal = catalogo.map((s) => (s.sku === 11018949 ? { ...s, color: 'OLIVA' } : s))
  opciones('3 pallets conica baja oliva tapon', [11008927, 11009707], mal)
  elige('3 pallets conica baja blanca tapon', 11018949, mal)
})

test('un "Otro nombre" no salta el color', () => {
  const con = catalogo.map((s) => (s.sku === 11018949 ? { ...s, sinonimos: 'conica baja, cb' } : s))
  opciones('3 pallets conica baja oliva tapon', [11008927, 11009707], con)
  elige('3 pallets cb blanca tapon', 11018949, con)
})

test('nadie gana ignorando una palabra que otro sí tiene', () => {
  elige('2 pallets conica baja pesada oliva tapon', 11009707)
  elige('2 pallets conica pesada', 11009707)
  // Dice Eco pero no color ni boca: las cuatro Eco, ninguna Pesada.
  opciones('2 pallets conica baja eco', [11008927, 11008930, 11018949, 11018934])
})

test('Eco / Pesada / Meritage: si el pedido no lo dice, muestra opciones', () => {
  opciones('3 pallets conica baja oliva tapon', [11008927, 11009707])
  elige('3 pallets meritage oliva tapon', 11003058)
  elige('3 pallets meritage', 11003058)
  elige('1 pallet merit', 11003058)
})

test('rosca o tapón sin decir: opciones', () => {
  opciones('1 pallet conica baja eco oliva', [11008927, 11008930])
})

test('botellas por pallet desempatan (1.218 = Eco, 1.134 = Pesada)', () => {
  elige('3 pallets conica baja oliva tapon /// 3.654 botellas', 11008927)
  elige('2 pallets conica baja oliva tapon 2268 botellas', 11009707)
})

test('pedido largo con marca del cliente y botellas', () => {
  elige('3 pallets botella Burdeos Giuliana 750 – Verde – Boca corcho /// 4.872 botellas', 11008938)
  // Las botellas no coinciden con ningún pallet: igual manda lo que dice el texto.
  elige('3 pallets meritage oliva tapon /// 3.402 botellas', 11003058)
})

test('capacidad: 750 se da por hecho; 1125 hay que decirlo', () => {
  elige('2 pallets bordalesa oliva tapon', 11008938)
  elige('2 pallets burdeos 1125 oliva tapon', 11008943)
  elige('2 pallets bordalesa 1,125 l oliva', 11008943)
  elige('2 pallets bordalesa 0,75 l oliva tapon', 11008938)
  elige('3 pallets bordalesa eco oliva rosca', 11008939)
  elige('3 pallets bordalesa eco blanca rosca', 11018935)
})

test('otros productos', () => {
  elige('1 pallet nobile', 11004612)
  elige('1 pallet borgoña', 11003152)
  elige('1 pallet bourgogne oliva', 11003152)
  elige('1 pallet espumante premium', 11008918)
  elige('1 pallet espumante liviana oliva', 11000746)
  elige('2 pallets salsa tomate', 11019681)
  elige('2 pallets aceto', 12023945)
  elige('1 pallet elite', 11008919)
  elige('1 pallet lucas', 11008915)
  elige('tres pallets meritage', 11003058)
})

test('un color que no existe en ese producto no elige otro color', () => {
  const f = leer('3 pallets meritage blanca')
  assert.equal(f.sku, null)
  assert.match(f.nota ?? '', /Ningún producto coincide/)
})

test('saludos y firmas no son filas', () => {
  const f = leerPedidoPorReglas('Hola Javier, buen día\n3 pallets meritage\nSaludos, Juan', catalogo)
  assert.equal(f.length, 1)
  assert.equal(f[0].sku, 11003058)
})
