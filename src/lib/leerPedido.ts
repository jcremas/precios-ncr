/** Lectura de pedidos por reglas, sin IA. Es instantánea y siempre da el mismo
 *  resultado. Desarma cada línea con expresiones regulares:
 *   - cantidades: "3 pallets", "3 pal", "3.402 botellas", "6000 u."
 *   - atributos: color (verde = oliva, blanca = flint = blanco…), boca
 *     (tapón = corcho, rosca, corona, pilfer), línea (liviana = eco, pesada,
 *     premium) y capacidad (750, 750cc, 0,75 l).
 *   - palabras del modelo: Cónica, Baja, Meritage, Bordalesa, Nobile…
 *  Y decide como un árbol de decisión, en pasos:
 *   1. Descarta todo SKU que contradiga algo que el pedido dice (pidió oliva y
 *      es blanca, pidió tapón y es rosca, pidió 750 y es 1125, las botellas por
 *      pallet no coinciden).
 *   2. Si la línea tiene un "Otro nombre" de algún SKU, quedan solo esos.
 *   3. Quedan los que tienen MÁS palabras y atributos del pedido: nadie gana
 *      ignorando una palabra que otro sí tiene.
 *   4. Entre los que quedan, gana el que menos cosas agrega que el pedido no
 *      dijo (Eco/Pesada, rosca/tapón, otra capacidad que 750…). Si empatan,
 *      no elige: muestra las opciones para que la persona elija. */

export interface SkuParaLeer {
  sku: number
  descripcion: string
  familia?: string | null
  color?: string | null
  sinonimos?: string | null
  unidades_pallet: number | null
  estado: string
}

export interface FilaLeida {
  texto: string
  sku: number | null
  pallets: number | null
  botellas: number | null
  confianza: 'alta' | 'media' | 'baja'
  nota: string | null
  /** Otros SKUs posibles, del más al menos parecido. */
  alternativas?: number[]
  /** Varios SKUs coinciden igual con lo que dice el pedido: no se elige ninguno
   *  y se muestran como opciones (la IA tampoco podría saber cuál es). */
  empate?: boolean
}

/** Atributos que se reconocen con expresiones regulares (sobre texto ya normalizado). */
const ATRIBUTOS: Record<string, [string, RegExp][]> = {
  // Esmeralda va antes que oliva: "verde claro" es esmeralda, no oliva.
  color: [
    ['esmeralda', /\b(esmeraldas?|esm|verde claro)\b/],
    ['oliva', /\b(olivas?|verdes?|vde|green)\b/],
    ['blanco', /\b(blanc[oa]s?|flint|transparentes?|cristal|bco|bca|incoloras?)\b/],
    ['ambar', /\b(ambar|amb|caramelo|marron)\b/],
  ],
  boca: [
    ['tapon', /\b(tapon|tapones|corcho|corchos|boca corcho|bc)\b/],
    ['rosca', /\b(rosca|tapa rosca|screw|bvs|stelvin)\b/],
    ['corona', /\b(corona|crown)\b/],
    ['pilfer', /\b(pilfer|pp)\b/],
  ],
  linea: [
    ['eco', /\b(eco|liviana|liviano|livianas|light|lite)\b/],
    ['pesada', /\b(pesada|pesado|heavy)\b/],
    ['premium', /\b(premium)\b/],
  ],
}

/** Palabras sueltas que significan lo mismo (a la derecha, cómo se compara). */
const EQUIVALENTES: Record<string, string> = {
  bordalesa: 'burdeos', bordelesa: 'burdeos', bordeles: 'burdeos', bordeaux: 'burdeos',
  borgona: 'borgona', bourgogne: 'borgona', burgundy: 'borgona',
  conicas: 'conica', cerv: 'cerveza', cervezas: 'cerveza', espumantes: 'espumante', champagne: 'espumante',
}

/** Palabras que no ayudan a distinguir productos. */
const VACIAS = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'con', 'c', 'y', 'x', 'por', 'para', 'en', 'a', 'al',
  'botella', 'botellas', 'pallet', 'pallets', 'palet', 'palets', 'pal', 'plt', 'unidades', 'unidad', 'u', 'un', 'unid',
  'boca', 'tapa', 'ml', 'cc', 'cm', 'l', 'lt', 'gr', 'g', 'tipo', 'modelo', 'envase', 'envases', 'frasco', 'frascos',
  'necesito', 'pedido', 'quiero', 'mandar', 'enviar', 'favor', 'cotizar', 'precio', 'nr', 'cna', 'generica', 'generico'])

/** Sin acentos, en minúsculas, números separados de letras ("750cc" -> "750 cc"). */
export function normalizar(t: string): string {
  return t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/(\d)([a-z])/g, '$1 $2').replace(/([a-z])(\d)/g, '$1 $2')
    .replace(/[^a-z0-9]+/g, ' ').trim()
}

/** Atributos (color, boca, línea) y capacidad encontrados en un texto normalizado. */
function atributos(n: string): Record<string, string> {
  const r: Record<string, string> = {}
  for (const [grupo, opciones] of Object.entries(ATRIBUTOS)) {
    const hit = opciones.find(([, re]) => re.test(n))
    if (hit) r[grupo] = hit[0]
  }
  // Capacidad: 750 / 1125 / 355 / 0,75 l / 1 l.
  // Primero en litros ("1,125 l" queda "1 125 l"), así el 125 no se toma por capacidad.
  const litros = n.match(/\b(\d+)(?:\s(\d+))?\s(?:l|lt|lts|litros?)\b/)
  const cap = n.match(/\b(\d{3,4})\b/)
  if (litros) r.capacidad = String(Math.round(Number(`${litros[1]}.${litros[2] ?? 0}`) * 1000))
  else if (cap) r.capacidad = cap[1]
  return r
}

/** Quita las palabras de atributos (ya se compararon aparte) y las vacías. */
function palabrasClave(n: string): string[] {
  let t = ` ${n} `
  for (const opciones of Object.values(ATRIBUTOS)) for (const [, re] of opciones) t = t.replace(new RegExp(re.source, 'g'), ' ')
  return t.split(' ').filter((p) => p && !VACIAS.has(p) && !/^\d+$/.test(p) && !(p in NUMEROS)).map((p) => EQUIVALENTES[p] ?? p)
}

/** "3.402" / "3402" -> 3402 */
const entero = (t: string) => Number(t.replace(/[.\s]/g, ''))

/** Cantidades con expresiones regulares (sobre el texto original, sin acentos). */
/** Números dichos en palabras (dictado por voz): "tres pallets" -> "3 pallets". */
const NUMEROS: Record<string, number> = {
  un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10,
  once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18,
  diecinueve: 19, veinte: 20, veinticinco: 25, treinta: 30, cuarenta: 40, cincuenta: 50, medio: 0.5,
}
const numerosEnPalabras = (t: string) =>
  t.replace(/\b([a-z]+)\b(?=\s+(?:pallets?|palets?|pals?|plts?))/g, (m, w: string) => (w in NUMEROS ? String(NUMEROS[w]) : m))

function cantidades(linea: string) {
  const n = numerosEnPalabras(linea.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase())
  const pal = n.match(/(\d+(?:[.,]\d+)?)\s*(?:pallets?|palets?|pals?|plts?|pall)\b/)
  const bot = n.match(/(\d{1,3}(?:\.\d{3})+|\d+)\s*(?:botellas?|unidades|unid|u\b|uds?\b|frascos?|envases?)/)
  return { pallets: pal ? Number(pal[1].replace(',', '.')) : null, botellas: bot ? entero(bot[1]) : null }
}

interface Clave {
  sku: SkuParaLeer
  attrs: Record<string, string>
  /** Palabras del modelo en la descripción (pesan más) y en la familia. */
  desc: Set<string>
  fam: Set<string>
  frases: string[]
}

/** Grupos de atributos que se comparan (capacidad incluida). */
const GRUPOS = ['color', 'boca', 'linea', 'capacidad'] as const

function preparar(catalogo: SkuParaLeer[]): Clave[] {
  return catalogo.filter((s) => s.estado === 'ACTIVO').map((s) => {
    const nd = normalizar(s.descripcion)
    const attrs = atributos(nd)
    // El color de la descripción manda: si la columna Color dice otra cosa
    // (dato mal cargado), no puede hacer que una "Blanca" pase por oliva.
    if (!attrs.color && s.color) {
      const c = atributos(normalizar(s.color)).color
      if (c) attrs.color = c
    }
    const desc = new Set(palabrasClave(nd))
    const fam = new Set(palabrasClave(normalizar(s.familia ?? '')).filter((p) => !desc.has(p)))
    return { sku: s, attrs, desc, fam, frases: (s.sinonimos ?? '').split(/[,;]/).map((x) => normalizar(x)).filter(Boolean) }
  })
}

/** Una palabra del pedido coincide con una del SKU si es igual o si una es
 *  abreviatura de la otra ("merit" = meritage, "bord" = bordalesa), desde 4 letras. */
const parecida = (a: string, b: string) => a === b || (a.length >= 4 && b.length >= 4 && (a.startsWith(b) || b.startsWith(a)))
const tiene = (palabras: Set<string>, p: string) => [...palabras].some((q) => parecida(p, q))

interface Linea { attrs: Record<string, string>; palabras: string[]; plana: string; upp: number | null }

interface Evaluado {
  c: Clave
  /** Cosas que el pedido dice y este SKU contradice. */
  contra: string[]
  /** Cuánto de lo que dice el pedido tiene este SKU (más = mejor). */
  cubre: number
  /** Cuánto agrega este SKU que el pedido no dijo (menos = mejor). */
  sobra: number
  /** Largo del "Otro nombre" que aparece en la línea (0 = ninguno). */
  sinonimo: number
  /** Qué tiene de más, para explicar un empate ("Eco", "Rosca"…). */
  extras: string[]
}

function evaluar(c: Clave, l: Linea): Evaluado {
  const contra: string[] = []
  const extras: string[] = []
  let cubre = 0
  let sobra = 0
  for (const g of GRUPOS) {
    const a = l.attrs[g]
    const b = c.attrs[g]
    if (a && b) {
      if (a === b) cubre += 1
      else contra.push(`${g}: pidió ${a} y es ${b}`)
    } else if (b && !a) {
      // Lo que el pedido no dice: si no lo dice, la capacidad habitual es 750
      // (otra capacidad pesa más); Eco/Pesada, color o boca, un punto.
      if (g === 'capacidad') {
        if (b !== '750') { sobra += 2; extras.push(b) }
      } else { sobra += 1; extras.push(b) }
    }
  }
  // Botellas ÷ pallets del pedido contra las unidades por pallet del SKU: ayuda
  // a desempatar (Eco 1.218 / Pesada 1.134), pero no pasa por encima de las
  // palabras, porque el cliente puede redondear o armar otro pallet.
  const up = c.sku.unidades_pallet
  if (l.upp && up) {
    if (Math.abs(l.upp - up) <= up * 0.01) cubre += 0.5
    else { sobra += 1; extras.push(`${up} por pallet`) }
  }
  // "Otros nombres": la frase más larga que aparezca en la línea.
  const frase = c.frases.filter((f) => ` ${l.plana} `.includes(` ${f} `)).sort((a, b) => b.length - a.length)[0]
  const delSinonimo = new Set(frase ? palabrasClave(frase) : [])
  // Palabras del modelo: en la descripción o en un "Otro nombre" valen 1; solo en la familia, 0,75.
  for (const p of l.palabras) {
    if (delSinonimo.has(p) || tiene(c.desc, p)) cubre += 1
    else if (tiene(c.fam, p)) cubre += 0.75
  }
  for (const p of c.desc) if (!l.palabras.some((q) => parecida(p, q))) { sobra += 1; extras.push(p) }
  return { c, contra, cubre, sobra, sinonimo: frase ? frase.length : 0, extras }
}

const ETIQUETA: Record<string, string> = {
  eco: 'Eco', pesada: 'Pesada', premium: 'Premium', tapon: 'Tapón', rosca: 'Rosca', corona: 'Corona', pilfer: 'Pilfer',
  oliva: 'Oliva', blanco: 'Blanca', ambar: 'Ámbar', esmeralda: 'Esmeralda',
}
const etiqueta = (x: string) => ETIQUETA[x] ?? (/^\d+$/.test(x) ? `${x} cc` : x.charAt(0).toUpperCase() + x.slice(1))

/** Lee una línea ya desarmada y decide el SKU. */
function decidir(claves: Clave[], l: Linea) {
  const todos = claves.map((c) => evaluar(c, l))
  const orden = (a: Evaluado, b: Evaluado) =>
    b.sinonimo - a.sinonimo || b.cubre - a.cubre || a.sobra - b.sobra || a.c.sku.descripcion.localeCompare(b.c.sku.descripcion)

  // 1) Fuera los que contradicen lo que el pedido dice.
  let quedan = todos.filter((e) => !e.contra.length)
  // 2) Si la línea tiene un "Otro nombre", quedan solo los que lo tienen.
  const conSinonimo = quedan.filter((e) => e.sinonimo)
  if (conSinonimo.length) {
    const largo = Math.max(...conSinonimo.map((e) => e.sinonimo))
    quedan = conSinonimo.filter((e) => e.sinonimo === largo)
  }
  // 3) Quedan los que tienen más de lo que dice el pedido.
  const maxCubre = Math.max(0, ...quedan.map((e) => e.cubre))
  // Para reconocer el producto hace falta una palabra del modelo, un "Otro
  // nombre", o al menos dos atributos (ej. "ámbar 1000").
  const reconoce = (e: Evaluado) => e.sinonimo > 0 || l.palabras.some((p) => tiene(e.c.desc, p) || tiene(e.c.fam, p)) || e.cubre >= 2
  quedan = quedan.filter((e) => e.cubre === maxCubre && maxCubre > 0 && reconoce(e)).sort(orden)

  if (!quedan.length) {
    // Nada sin contradicciones: sugerir los más parecidos, aunque choquen en algo.
    const parecidos = todos.filter((e) => e.cubre > 0 && reconoce(e)).sort((a, b) => a.contra.length - b.contra.length || orden(a, b))
    const choque = parecidos[0]?.contra.length ? parecidos[0].contra : []
    return {
      sku: null, confianza: 'baja' as const, empate: false, parecido: parecidos[0]?.cubre ?? 0,
      alternativas: parecidos.slice(0, 4).map((e) => e.c.sku.sku),
      nota: choque.length
        ? `Ningún producto coincide con todo lo que dice el pedido (${choque.join('; ').replace(/\b(oliva|blanco|ambar|esmeralda|eco|pesada|premium|tapon|rosca|corona|pilfer)\b/g, (x) => etiqueta(x).toLowerCase())}). Elegilo a mano.`
        : 'No se reconoció el producto. Elegilo a mano o cargá sus "Otros nombres" en SKUs.',
    }
  }
  const [mejor, segundo] = quedan
  // 4) Gana el que menos agrega. Si empatan, se muestran las opciones.
  if (segundo && segundo.sobra === mejor.sobra) {
    const empatados = quedan.filter((e) => e.sobra === mejor.sobra)
    const diferencias = [...new Set(empatados.flatMap((e) => e.extras))]
      .filter((x) => !empatados.every((e) => e.extras.includes(x))).map(etiqueta)
    return {
      sku: null, confianza: 'baja' as const, empate: true, parecido: mejor.cubre,
      alternativas: empatados.slice(0, 4).map((e) => e.c.sku.sku),
      nota: `Hay ${empatados.length} productos que coinciden con lo que dice el pedido${diferencias.length ? ` (cambia: ${diferencias.join(' / ')})` : ''}. Elegí cuál.`,
    }
  }
  const unico = !segundo
  const lejos = segundo ? segundo.sobra - mejor.sobra >= 2 : true
  return {
    sku: mejor.c.sku.sku,
    confianza: (unico || lejos ? 'alta' : 'media') as FilaLeida['confianza'],
    empate: false,
    parecido: mejor.cubre,
    alternativas: quedan.slice(1, 4).map((e) => e.c.sku.sku),
    nota: null as string | null,
  }
}

export function leerPedidoPorReglas(texto: string, catalogo: SkuParaLeer[]): FilaLeida[] {
  const claves = preparar(catalogo)
  const filas: FilaLeida[] = []
  for (const original of texto.split(/\r?\n/)) {
    const limpia = original.trim()
    if (!limpia) continue
    const n = normalizar(limpia)
    const { pallets: palletsTexto, botellas } = cantidades(limpia)
    const upp = palletsTexto && botellas ? botellas / palletsTexto : null
    // Para los atributos se sacan las cantidades ("4872 botellas" no es una capacidad).
    const sinCantidades = normalizar(numerosEnPalabras(limpia.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase())
      .replace(/\d{1,3}(?:\.\d{3})+/g, (m) => m.replace(/\./g, '')))
      .replace(/\b\d+(?:\s\d+)?\s(?:pallets?|palets?|pals?|plts?|pall|botellas?|unidades|unid|uds?|u|frascos?|envases?)\b/g, ' ')
    const linea: Linea = { attrs: atributos(sinCantidades), palabras: [...new Set(palabrasClave(n))], plana: n, upp }
    const d = decidir(claves, linea)
    // Línea sin cantidades ni parecido a ningún producto: saludo, firma, etc.
    if (d.sku == null && !d.empate && palletsTexto == null && botellas == null && d.parecido < 2) continue

    let pallets = palletsTexto
    const up = d.sku != null ? claves.find((c) => c.sku.sku === d.sku)?.sku.unidades_pallet : null
    if (pallets == null && botellas != null && up) pallets = Math.round((botellas / up) * 100) / 100
    filas.push({ texto: limpia, sku: d.sku, pallets, botellas, confianza: d.confianza, nota: d.nota, alternativas: d.alternativas, ...(d.empate ? { empate: true } : {}) })
  }
  return filas
}
