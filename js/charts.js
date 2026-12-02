const COLORS = ["#0f9d6e", "#1d6fe8", "#e6b325", "#f08a24", "#e23d3d", "#7c4ddb", "#0e7490", "#64748b"];

function text(value) {
  return String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

export function donut(parts) {
  const rows = parts.filter((item) => item.cents > 0);
  const total = rows.reduce((sum, item) => sum + item.cents, 0);
  if (!total) {
    return `<svg viewBox="0 0 120 120" class="chart" role="img" aria-label="Sem gastos para mostrar"><circle cx="60" cy="60" r="42" fill="none" stroke="currentColor" stroke-width="12" opacity="0.2"/></svg>`;
  }
  const radius = 42;
  const length = 2 * Math.PI * radius;
  let offset = 0;
  const slices = rows.map((item, index) => {
    const portion = item.cents / total;
    const dash = portion * length;
    const gap = length - dash;
    const circle = `<circle cx="60" cy="60" r="${radius}" fill="none" stroke="${COLORS[index % COLORS.length]}" stroke-width="14" stroke-dasharray="${dash} ${gap}" stroke-dashoffset="${-offset}" transform="rotate(-90 60 60)"/>`;
    offset += dash;
    return circle;
  }).join("");
  return `<svg viewBox="0 0 120 120" class="chart" role="img" aria-label="Distribuição dos gastos">${slices}<circle cx="60" cy="60" r="28" class="donut-hole"/></svg>`;
}

export function compareBars(rows) {
  const max = Math.max(1, ...rows.flatMap((item) => [item.planned, item.actual]));
  const width = 320;
  const height = Math.max(40, rows.length * 36);
  const marks = rows.map((item, index) => {
    const y = 8 + index * 36;
    const planned = Math.round((item.planned / max) * 180);
    const actual = Math.round((item.actual / max) * 180);
    return `<text x="0" y="${y + 12}" class="chart-label">${text(item.label)}</text>
      <rect x="110" y="${y}" width="${planned}" height="8" rx="4" class="bar-plan"/>
      <rect x="110" y="${y + 12}" width="${actual}" height="8" rx="4" class="bar-actual"/>`;
  }).join("");
  return `<svg viewBox="0 0 ${width} ${height}" class="chart chart-wide" role="img" aria-label="Planejado e realizado">${marks}</svg>`;
}

export function lineChart(points) {
  if (points.length < 2) {
    return `<svg viewBox="0 0 320 140" class="chart" role="img" aria-label="Evolução do saldo"><text x="16" y="72" class="chart-label">Ainda não há dias suficientes.</text></svg>`;
  }
  const values = points.map((item) => item.balance);
  const min = Math.min(...values, 0);
  const max = Math.max(...values, 0);
  const span = Math.max(1, max - min);
  const step = 300 / (points.length - 1);
  const coords = points.map((item, index) => {
    const x = 10 + index * step;
    const y = 120 - ((item.balance - min) / span) * 100;
    return `${x},${y}`;
  }).join(" ");
  return `<svg viewBox="0 0 320 140" class="chart chart-wide" role="img" aria-label="Evolução do saldo no mês"><polyline points="${coords}" fill="none" stroke="#0f9d6e" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
}

export function incomeExpenseBars(received, spent) {
  const max = Math.max(received, spent, 1);
  const receivedWidth = Math.round((received / max) * 220);
  const spentWidth = Math.round((spent / max) * 220);
  return `<svg viewBox="0 0 320 78" class="chart chart-wide" role="img" aria-label="Receitas e despesas">
    <text x="0" y="18" class="chart-label">Recebido</text>
    <rect x="90" y="6" width="${receivedWidth}" height="16" rx="8" fill="#1d6fe8"/>
    <text x="0" y="52" class="chart-label">Gasto</text>
    <rect x="90" y="40" width="${spentWidth}" height="16" rx="8" fill="#e23d3d"/>
  </svg>`;
}
