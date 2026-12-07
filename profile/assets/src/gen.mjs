// Generates the animated SVGs for the MiniAI-Labs org profile and the vijayk1219 personal profile.
// Pure SVG + SMIL (works inside GitHub's <img> rendering; no scripts, no external fonts or requests).
// Usage: node gen.mjs <orgOutDir> <meOutDir>
import fs from 'node:fs'
import path from 'node:path'

const [orgOut, meOut] = process.argv.slice(2)
const HERE = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1'))
const b64 = (f) => fs.readFileSync(path.join(HERE, f)).toString('base64')
const MARK = `data:image/webp;base64,${b64('mark-280.webp')}` // 280x174
const FULL = `data:image/webp;base64,${b64('full-960.webp')}` // 960x143

const BLUE = '#1798F9'
const BLUE2 = '#5BB8FF'
const BG = '#0a0a0a'
const SANS = "'Segoe UI', Inter, -apple-system, BlinkMacSystemFont, Helvetica, Arial, sans-serif"
const MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace"
const r1 = (n) => Math.round(n * 10) / 10
const r3 = (n) => Math.round(n * 1000) / 1000
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

// ---------- sinusoid animation helper ----------
// value(t) = mid + amp * cos(2*pi*t/T - phase). Encoded as a 4-segment spline (sine easing), offset by a negative begin.
const SPL = '0.12 0 0.39 0;0.61 1 0.88 1;0.12 0 0.39 0;0.61 1 0.88 1'
function cosAnim(attr, mid, amp, phase, T) {
  const p = ((phase % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)
  const begin = r3((p / (2 * Math.PI) - 1) * T)
  const v = [mid + amp, mid, mid - amp, mid, mid + amp].map(attr === 'opacity' || attr === 'stroke-opacity' ? r3 : r1)
  return `<animate attributeName="${attr}" values="${v.join(';')}" keyTimes="0;.25;.5;.75;1" calcMode="spline" keySplines="${SPL}" dur="${T}s" begin="${begin}s" repeatCount="indefinite"/>`
}
// Sum of two sinusoids of the same frequency is one sinusoid (phasor addition).
function addPhasors(a1, p1, a2, p2) {
  const x = a1 * Math.cos(p1) + a2 * Math.cos(p2)
  const y = a1 * Math.sin(p1) + a2 * Math.sin(p2)
  return [Math.hypot(x, y), Math.atan2(y, x)]
}

// ---------- 3D rotating node sphere ----------
function sphere({ cx, cy, R, N = 46, T = 16, tilt = 0.38, k = 2, id = 's' }) {
  const pts = []
  const ga = Math.PI * (3 - Math.sqrt(5))
  for (let i = 0; i < N; i++) {
    const y = 1 - (i / (N - 1)) * 2
    const rad = Math.sqrt(1 - y * y)
    const th = ga * i
    pts.push({ x: Math.cos(th) * rad, y, z: Math.sin(th) * rad })
  }
  const ca = Math.cos(tilt), sa = Math.sin(tilt)
  // For each point: X = cx + R*A*cos(u), Y = cy + R*y*ca + R*A*sa*cos(u - pi/2), depth = y*sa + A*ca*cos(u + pi/2), u = wt - phi
  const P = pts.map((p) => {
    const A = Math.hypot(p.x, p.z)
    const phi = Math.atan2(p.z, p.x)
    return {
      X: { mid: cx, amp: R * A, ph: phi },
      Y: { mid: cy + R * p.y * ca, amp: R * A * sa, ph: phi + Math.PI / 2 },
      D: { mid: p.y * sa, amp: A * ca, ph: phi - Math.PI / 2 },
    }
  })
  // edges: k nearest neighbours on the unit sphere
  const edges = new Set()
  pts.forEach((p, i) => {
    pts.map((q, j) => [j, (p.x - q.x) ** 2 + (p.y - q.y) ** 2 + (p.z - q.z) ** 2])
      .filter(([j]) => j !== i).sort((a, b) => a[1] - b[1]).slice(0, k)
      .forEach(([j]) => edges.add(i < j ? `${i}-${j}` : `${j}-${i}`))
  })
  // depth d in [-1,1] -> opacity / radius (linear maps keep it a sinusoid)
  const lin = (d, lo, hi) => ({ mid: lo + (hi - lo) * (d.mid + 1) / 2, amp: (hi - lo) * d.amp / 2, ph: d.ph })
  let out = `<g id="${id}">`
  for (const e of edges) {
    const [i, j] = e.split('-').map(Number)
    const a = P[i], b = P[j]
    // line opacity follows the mean depth of its ends
    const [amp, ph] = addPhasors(a.D.amp / 2, a.D.ph, b.D.amp / 2, b.D.ph)
    const dm = (a.D.mid + b.D.mid) / 2
    const op = lin({ mid: dm, amp, ph }, 0.04, 0.55)
    out += `<line stroke="${BLUE}" stroke-width="1">` +
      cosAnim('x1', a.X.mid, a.X.amp, a.X.ph, T) + cosAnim('y1', a.Y.mid, a.Y.amp, a.Y.ph, T) +
      cosAnim('x2', b.X.mid, b.X.amp, b.X.ph, T) + cosAnim('y2', b.Y.mid, b.Y.amp, b.Y.ph, T) +
      cosAnim('stroke-opacity', op.mid, op.amp, op.ph, T) + `</line>`
  }
  for (const p of P) {
    const op = lin(p.D, 0.18, 1)
    const rr = lin(p.D, 1.3, 4.2)
    out += `<circle fill="url(#nodeGrad)">` + cosAnim('cx', p.X.mid, p.X.amp, p.X.ph, T) + cosAnim('cy', p.Y.mid, p.Y.amp, p.Y.ph, T) +
      cosAnim('r', rr.mid, rr.amp, rr.ph, T) + cosAnim('opacity', op.mid, op.amp, op.ph, T) + `</circle>`
  }
  return out + `</g>`
}

// ---------- orbit rings with travelling sparks ----------
function rings({ cx, cy, R }) {
  const ring = (rx, ry, rot, dur, dash) => `
  <g transform="rotate(${rot} ${cx} ${cy})">
    <ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="none" stroke="${BLUE}" stroke-opacity=".28" stroke-width="1.2" stroke-dasharray="${dash}">
      <animate attributeName="stroke-dashoffset" values="0;-${Math.round(2 * Math.PI * rx)}" dur="${dur}s" repeatCount="indefinite"/>
    </ellipse>
    <circle r="3.4" fill="${BLUE2}" filter="url(#glow)">
      <animateMotion dur="${dur / 2}s" repeatCount="indefinite" path="M ${cx + rx} ${cy} A ${rx} ${ry} 0 1 1 ${cx - rx} ${cy} A ${rx} ${ry} 0 1 1 ${cx + rx} ${cy}"/>
      <animate attributeName="opacity" values="1;.25;1" dur="${dur / 2}s" repeatCount="indefinite"/>
    </circle>
  </g>`
  return ring(R * 1.42, R * 0.36, -14, 22, '2 7') + ring(R * 1.25, R * 0.3, 18, 30, '1 9')
}

// ---------- perspective floor grid moving toward the viewer ----------
function floor({ W, top, bottom, vx }) {
  let v = ''
  for (let i = -16; i <= 16; i++) v += `<line x1="${vx + i * 14}" y1="${top}" x2="${vx + i * 150}" y2="${bottom}"/>`
  let h = ''
  const n = 7, dur = 3.5
  for (let i = 0; i < n; i++) {
    h += `<line x1="0" x2="${W}" y1="${top}" y2="${top}">` +
      `<animate attributeName="y1" values="${top};${bottom}" dur="${dur}s" begin="-${r3((i * dur) / n)}s" calcMode="spline" keyTimes="0;1" keySplines="0.55 0 1 0.6" repeatCount="indefinite"/>` +
      `<animate attributeName="y2" values="${top};${bottom}" dur="${dur}s" begin="-${r3((i * dur) / n)}s" calcMode="spline" keyTimes="0;1" keySplines="0.55 0 1 0.6" repeatCount="indefinite"/></line>`
  }
  return `<g mask="url(#floorMask)" stroke="${BLUE}" stroke-width="1" stroke-opacity=".5">${v}${h}</g>`
}

// ---------- typing line (discrete per-character reveal, cycling phrases) ----------
function typing({ x, y, prefix, phrases, size = 20, per = 3.6 }) {
  const cw = size * 0.6 // monospace advance
  const K = phrases.length
  const T = r3(K * per)
  const px = x + (prefix.length + 1) * cw
  let out = `<text x="${x}" y="${y}" font-family="${MONO}" font-size="${size}" fill="${BLUE}" font-weight="600">${esc(prefix)}</text>`
  const cursorX = []
  const cursorT = []
  phrases.forEach((ph, k) => {
    const n = ph.length
    const t0 = k / K
    const span = 1 / K
    const typeEnd = t0 + span * 0.5
    const holdEnd = t0 + span * 0.88
    const kt = [0], vals = [0]
    // type
    for (let c = 1; c <= n; c++) { kt.push(t0 + (span * 0.5 * c) / n); vals.push(r1(c * cw)) }
    // erase (fast)
    for (let c = n - 1; c >= 0; c--) { kt.push(holdEnd + (span * 0.1 * (n - c)) / n); vals.push(r1(c * cw)) }
    kt.push(1); vals.push(0)
    const ktS = kt.map((t) => r3(Math.min(1, t)))
    // ensure strictly non-decreasing and first is 0 (duplicates of 0 removed)
    const clean = []
    ktS.forEach((t, i) => { if (i === 0 || t > clean[clean.length - 1][0]) clean.push([t, vals[i]]); else clean[clean.length - 1] = [t, vals[i]] })
    out += `<clipPath id="tc${k}"><rect x="${r1(px)}" y="${y - size}" height="${size * 1.4}" width="0"><animate attributeName="width" values="${clean.map((c) => c[1]).join(';')}" keyTimes="${clean.map((c) => c[0]).join(';')}" calcMode="discrete" dur="${T}s" repeatCount="indefinite"/></rect></clipPath>`
    out += `<text x="${r1(px)}" y="${y}" font-family="${MONO}" font-size="${size}" fill="#ffffff" clip-path="url(#tc${k})">${esc(ph)}</text>`
    clean.forEach(([t, v]) => { if (t >= t0 - 1e-9 && t < t0 + span - 1e-9) { cursorT.push(t); cursorX.push(r1(px + v)) } })
  })
  // cursor follows the reveal
  const ck = cursorT.map((t, i) => [t, cursorX[i]]).sort((a, b) => a[0] - b[0])
  if (ck[0][0] !== 0) ck.unshift([0, r1(px)])
  out += `<rect y="${y - size * 0.82}" width="${r1(cw * 0.55)}" height="${size}" fill="${BLUE2}">` +
    `<animate attributeName="x" values="${ck.map((c) => c[1]).join(';')}" keyTimes="${ck.map((c) => c[0]).join(';')}" calcMode="discrete" dur="${T}s" repeatCount="indefinite"/>` +
    `<animate attributeName="opacity" values="1;1;0;0" keyTimes="0;.5;.5;1" dur="1s" repeatCount="indefinite"/></rect>`
  return out
}

function defs(W, H, floorTop) {
  return `<defs>
  <radialGradient id="nodeGrad"><stop offset="0" stop-color="#ffffff"/><stop offset=".45" stop-color="${BLUE2}"/><stop offset="1" stop-color="${BLUE}"/></radialGradient>
  <radialGradient id="halo" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="${BLUE}" stop-opacity=".34"/><stop offset=".55" stop-color="${BLUE}" stop-opacity=".08"/><stop offset="1" stop-color="${BLUE}" stop-opacity="0"/></radialGradient>
  <radialGradient id="shadow"><stop offset="0" stop-color="${BLUE}" stop-opacity=".45"/><stop offset="1" stop-color="${BLUE}" stop-opacity="0"/></radialGradient>
  <linearGradient id="txtGrad" x1="0" x2="1"><stop offset="0" stop-color="${BLUE}"/><stop offset="1" stop-color="${BLUE2}"/>
    <animate attributeName="x1" values="0;-1;0" dur="6s" repeatCount="indefinite"/><animate attributeName="x2" values="1;2;1" dur="6s" repeatCount="indefinite"/></linearGradient>
  <linearGradient id="floorFade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".55" stop-color="#fff" stop-opacity=".5"/><stop offset="1" stop-color="#fff" stop-opacity="1"/></linearGradient>
  <linearGradient id="sideFade" x1="0" x2="1"><stop offset="0" stop-color="#000"/><stop offset=".18" stop-color="#fff"/><stop offset=".82" stop-color="#fff"/><stop offset="1" stop-color="#000"/></linearGradient>
  <mask id="side"><rect width="${W}" height="${H}" fill="url(#sideFade)"/></mask>
  <mask id="floorMask"><g mask="url(#side)"><rect y="${floorTop}" width="${W}" height="${H - floorTop}" fill="url(#floorFade)"/></g></mask>
  <filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
  <filter id="softGlow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="10" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
</defs>`
}

function centerpiece({ cx, cy, R, markW }) {
  const markH = markW * 174 / 280
  return `
  <ellipse cx="${cx}" cy="${cy}" rx="${R * 1.9}" ry="${R * 1.9}" fill="url(#halo)"/>
  <ellipse cx="${cx}" cy="${cy + R * 1.42}" rx="${R * 0.95}" ry="${R * 0.16}" fill="url(#shadow)">
    <animate attributeName="rx" values="${R * 0.95};${R * 0.78};${R * 0.95}" dur="6s" repeatCount="indefinite"/>
    <animate attributeName="opacity" values="1;.6;1" dur="6s" repeatCount="indefinite"/>
  </ellipse>
  ${rings({ cx, cy, R })}
  ${sphere({ cx, cy, R })}
  <g filter="url(#softGlow)">
    <image href="${MARK}" x="${cx - markW / 2}" y="${cy - markH / 2}" width="${markW}" height="${markH}">
      <animateTransform attributeName="transform" type="translate" values="0 6;0 -6;0 6" dur="6s" calcMode="spline" keyTimes="0;.5;1" keySplines=".45 0 .55 1;.45 0 .55 1" repeatCount="indefinite"/>
    </image>
  </g>`
}

function frame(W, H, body, label) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(label)}">
<title>${esc(label)}</title>
${defs(W, H, 330)}
<rect width="${W}" height="${H}" rx="18" fill="${BG}"/>
<rect x=".5" y=".5" width="${W - 1}" height="${H - 1}" rx="18" fill="none" stroke="${BLUE}" stroke-opacity=".25"/>
${body}
</svg>
`
}

// ================= ORG HERO =================
function orgHero() {
  const W = 1280, H = 440
  const cx = 1000, cy = 196, R = 128
  const body = `
${floor({ W, top: 330, bottom: H, vx: 640 })}
${centerpiece({ cx, cy, R, markW: 150 })}
<image href="${FULL}" x="64" y="52" width="440" height="${r1(440 * 143 / 960)}"/>
<text x="66" y="178" font-family="${SANS}" font-size="38" font-weight="700" fill="#ffffff">AI chatbots, voice agents,</text>
<text x="66" y="224" font-family="${SANS}" font-size="38" font-weight="700" fill="url(#txtGrad)">AI agents and automation</text>
<text x="66" y="262" font-family="${SANS}" font-size="18" fill="#a3a3a3">for startups and new businesses  ·  Bengaluru, India  ·  available 24/7</text>
${typing({ x: 66, y: 312, prefix: '> building', phrases: ['AI Chatbots', 'AI Voice Agents', 'AI Agents', 'Workflow Automation', 'Custom AI and RAG', 'AI Video Generation'] })}
`
  return frame(W, H, body, 'MiniAI Labs: AI chatbots, voice agents, AI agents and automation for startups and new businesses. Transforming Mini Ideas into Mega Innovation.')
}

// ================= PERSONAL HERO =================
function meHero() {
  const W = 1280, H = 440
  const cx = 1010, cy = 196, R = 128
  const body = `
${floor({ W, top: 330, bottom: H, vx: 640 })}
${centerpiece({ cx, cy, R, markW: 130 })}
<text x="66" y="92" font-family="${MONO}" font-size="18" fill="${BLUE}">// hello, world</text>
<text x="64" y="156" font-family="${SANS}" font-size="56" font-weight="800" fill="#ffffff">Hi, I'm <tspan fill="url(#txtGrad)">Vijay K</tspan></text>
<text x="66" y="200" font-family="${SANS}" font-size="24" font-weight="600" fill="#e5e5e5">Founder, MiniAI Labs</text>
<text x="66" y="236" font-family="${SANS}" font-size="18" fill="#a3a3a3">AI Automation  ·  AI/ML  ·  DevOps Engineer  ·  Bengaluru, India</text>
<g>
  <rect x="66" y="252" width="430" height="30" rx="15" fill="${BLUE}" fill-opacity=".12" stroke="${BLUE}" stroke-opacity=".5"/>
  <text x="82" y="272" font-family="${SANS}" font-size="14" fill="${BLUE2}" font-weight="600">AWS Certified Solutions Architect (Associate)</text>
</g>
${typing({ x: 66, y: 316, prefix: '> shipping', phrases: ['LLM agents and RAG pipelines', 'Voice AI agents', 'n8n and FastAPI automations', 'MLOps on SageMaker and MLflow', 'AWS, Docker, Kubernetes, Terraform'] })}
`
  return frame(W, H, body, "Hi, I'm Vijay K, founder of MiniAI Labs. AI automation, AI/ML and DevOps engineer in Bengaluru, India.")
}

// ================= FLOW DIAGRAM (pulses travelling between 3D tiles) =================
function tile(x, y, w, h, title, sub, i, n, T) {
  // isometric slab: top face + side faces give depth; highlight sweeps in sequence
  const d = 10
  const kt0 = r3(i / n), kt1 = r3(Math.min(1, (i + 0.9) / n))
  const hl = `<animate attributeName="stroke-opacity" values=".35;.35;1;.35;.35" keyTimes="0;${kt0};${r3((i + 0.35) / n)};${kt1};1" dur="${T}s" repeatCount="indefinite"/>`
  const lines = Array.isArray(sub) ? sub : [sub]
  return `<g>
    <path d="M${x + w} ${y} l${d} ${d} v${h} l-${d} -${d} z" fill="#0d3b66" fill-opacity=".9"/>
    <path d="M${x} ${y + h} l${d} ${d} h${w} l-${d} -${d} z" fill="#0b2f52" fill-opacity=".9"/>
    <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10" fill="#0f1720" stroke="${BLUE}" stroke-width="1.5" stroke-opacity=".35">${hl}</rect>
    <text x="${x + w / 2}" y="${y + 34}" text-anchor="middle" font-family="${SANS}" font-size="17" font-weight="700" fill="#ffffff">${esc(title)}</text>
    ${lines.map((l, k) => `<text x="${x + w / 2}" y="${y + 58 + k * 19}" text-anchor="middle" font-family="${SANS}" font-size="13.5" fill="#a3a3a3">${esc(l)}</text>`).join('')}
  </g>`
}

function flow({ W, H, steps, label, heading, tileW = 210, tileH = 100, y = 70, extra = '' }) {
  const n = steps.length
  const gap = (W - 80 - n * tileW) / (n - 1)
  const T = n * 1.6
  let tiles = '', links = ''
  steps.forEach((s, i) => {
    const x = 40 + i * (tileW + gap)
    tiles += tile(x, y, tileW, tileH, s[0], s[1], i, n, T)
    if (i < n - 1) {
      const x1 = x + tileW + 12, x2 = x + tileW + gap - 4, yy = y + tileH / 2
      links += `<line x1="${x1}" y1="${yy}" x2="${x2}" y2="${yy}" stroke="${BLUE}" stroke-opacity=".35" stroke-width="2" stroke-dasharray="4 5"><animate attributeName="stroke-dashoffset" values="9;0" dur=".6s" repeatCount="indefinite"/></line>
      <path d="M${x2 - 7} ${yy - 5} L${x2} ${yy} L${x2 - 7} ${yy + 5}" fill="none" stroke="${BLUE}" stroke-width="2"/>
      <circle r="4" fill="${BLUE2}" filter="url(#glow)" opacity="0"><animate attributeName="cx" values="${x1};${x2};${x2}" dur="${T}s" keyTimes="0;${r3(1 / n)};1" begin="${r3(((i + 0.55) / n) * T)}s" repeatCount="indefinite" calcMode="spline" keySplines=".4 0 .6 1;0 0 1 1"/><animate attributeName="opacity" values="0;1;1;0;0" keyTimes="0;.02;${r3(1 / n)};${r3(1 / n + 0.01)};1" dur="${T}s" begin="${r3(((i + 0.55) / n) * T)}s" repeatCount="indefinite"/><set attributeName="cy" to="${yy}"/></circle>`
    }
  })
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(label)}">
<title>${esc(label)}</title>
${defs(W, H, H)}
<rect width="${W}" height="${H}" rx="18" fill="${BG}"/>
<rect x=".5" y=".5" width="${W - 1}" height="${H - 1}" rx="18" fill="none" stroke="${BLUE}" stroke-opacity=".25"/>
<text x="40" y="44" font-family="${MONO}" font-size="16" fill="${BLUE}">${esc(heading)}</text>
${links}${tiles}${extra}
</svg>
`
}
function orgFlow() {
  return flow({
    W: 1280, H: 210, heading: '// how a project runs',
    label: 'How a project runs at MiniAI Labs: a free 30-minute call, a written proposal with a fixed price, the build on accounts in your name, a working version to try before the final payment, then launch with a 14-day money-back guarantee on our fees.',
    steps: [
      ['Free 30-minute call', ['We learn your goal', 'and your tools']],
      ['Written proposal', ['Fixed scope, price', 'and timeline']],
      ['We build it', ['On accounts', 'in your name']],
      ['You try it', ['A working version before', 'the final payment']],
      ['Launch', ['14-day money-back', 'guarantee on our fees']],
    ],
  })
}

function meFlow() {
  const W = 1280, H = 330
  const tileW = 230, y = 70
  // satellites under the "AI agent" tile (index 2)
  const n = 4
  const gap = (W - 80 - n * tileW) / (n - 1)
  const agentX = 40 + 2 * (tileW + gap)
  const sats = [['Knowledge', 'pgvector RAG'], ['Tools', 'Functions, MCP'], ['Memory', 'Redis sessions'], ['Evaluate and ship', 'RAGAS, tracing, CI/CD, AWS']]
  const sw = 230, sh = 56, sy = 230
  const sgap = (W - 80 - sats.length * sw) / (sats.length - 1)
  let extra = ''
  sats.forEach((s, i) => {
    const sx = 40 + i * (sw + sgap)
    const fromX = agentX + tileW / 2, fromY = y + 100 + 10
    const toX = sx + sw / 2, toY = sy
    extra += `<path d="M${fromX} ${fromY} C ${fromX} ${fromY + 40}, ${toX} ${toY - 50}, ${toX} ${toY}" fill="none" stroke="${BLUE}" stroke-opacity=".3" stroke-width="1.5" stroke-dasharray="3 5"><animate attributeName="stroke-dashoffset" values="8;0" dur=".7s" repeatCount="indefinite"/></path>
    <circle r="3.5" fill="${BLUE2}" filter="url(#glow)"><animateMotion dur="2.4s" begin="-${r3(i * 0.6)}s" repeatCount="indefinite" path="M${fromX} ${fromY} C ${fromX} ${fromY + 40}, ${toX} ${toY - 50}, ${toX} ${toY}"/></circle>
    <rect x="${sx}" y="${sy}" width="${sw}" height="${sh}" rx="28" fill="#0f1720" stroke="${BLUE}" stroke-opacity=".45"/>
    <text x="${sx + sw / 2}" y="${sy + 24}" text-anchor="middle" font-family="${SANS}" font-size="15" font-weight="700" fill="#ffffff">${esc(s[0])}</text>
    <text x="${sx + sw / 2}" y="${sy + 43}" text-anchor="middle" font-family="${SANS}" font-size="12.5" fill="#a3a3a3">${esc(s[1])}</text>`
  })
  return flow({
    W, H, tileW, y, heading: '// how my agents are wired', extra,
    label: 'How my agents are wired: a trigger (webhook, call or WhatsApp) goes to orchestration (n8n, FastAPI, async, retries), then an AI agent (Claude, GPT, Gemini, Ollama) that takes actions (CRM, APIs, WhatsApp). The agent uses knowledge (pgvector RAG), tools (functions, MCP) and memory (Redis sessions), and every build is evaluated and shipped with RAGAS evals, tracing, Docker, CI/CD and AWS EC2.',
    steps: [
      ['Trigger', ['Webhook, call,', 'WhatsApp']],
      ['Orchestrate', ['n8n, FastAPI,', 'async, retries']],
      ['AI agent', ['Claude, GPT,', 'Gemini, Ollama']],
      ['Actions', ['CRM, APIs,', 'WhatsApp']],
    ],
  })
}

// ================= DIVIDER =================
function divider() {
  const W = 1280, H = 40
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="divider"><title>divider</title>
<defs><linearGradient id="g" x1="0" x2="1"><stop offset="0" stop-color="${BLUE}" stop-opacity="0"/><stop offset=".5" stop-color="${BLUE2}"/><stop offset="1" stop-color="${BLUE}" stop-opacity="0"/></linearGradient></defs>
<line x1="0" y1="20" x2="${W}" y2="20" stroke="${BLUE}" stroke-opacity=".18"/>
<rect x="-400" y="19" width="400" height="2" fill="url(#g)"><animate attributeName="x" values="-400;${W}" dur="4s" repeatCount="indefinite"/></rect>
</svg>
`
}

function write(dir, name, svg) {
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, name), svg)
  console.log(path.join(dir, name), (svg.length / 1024).toFixed(1) + ' KB')
}
write(orgOut, 'hero.svg', orgHero())
write(orgOut, 'process.svg', orgFlow())
write(orgOut, 'divider.svg', divider())
write(meOut, 'hero.svg', meHero())
write(meOut, 'agents.svg', meFlow())
write(meOut, 'divider.svg', divider())
