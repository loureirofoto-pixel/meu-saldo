import { exportPayload, migrateBackup, statementCsv, validateBackup } from "./backup.js";
import { compareBars, donut, incomeExpenseBars, lineChart } from "./charts.js";
import { loadModel, openDatabase, saveModel, saveSafety } from "./db.js";
import {
  ACHIEVEMENT_COPY,
  achievementCandidates,
  advice,
  balanceUntil,
  budgetBars,
  buildInstallmentMovements,
  canUseVale,
  categoryOf,
  dailyAllowance,
  debtLoad,
  dueAlerts,
  forecasts,
  forecastBalance,
  goalProjection,
  health,
  lineSeries,
  monthReport,
  payDebt,
  payRecurring,
  plannedResult,
  settleCommitments,
  simulatePurchase,
  smallExpenses,
  statementLines,
  totals,
  walletByKind,
} from "./finance.js";
import {
  createId,
  escapeHtml,
  formatDate,
  formatMoney,
  formatMonth,
  parseMoney,
  periodOf,
  shiftPeriod,
  startOfWeek,
  addDays,
  todayISO,
} from "./money.js";
import { METHODS, SHORTCUTS, buildDemo, buildRealSeed, emptyModel } from "./seed.js";

const app = document.querySelector("#app");
const ui = {
  screen: "inicio",
  period: periodOf(todayISO()),
  draft: {},
  toast: "",
  confirm: null,
  party: "",
  filter: { scope: "month", query: "" },
  sim: null,
  step: 0,
};
let model = emptyModel();
let db = null;
let space = localStorage.getItem("meu-saldo:space") || "real";

function today() {
  return todayISO();
}

function nameOf() {
  return model.settings.userName || "você";
}

function moneyInput(cents) {
  if (!cents) return "";
  return (cents / 100).toFixed(2).replace(".", ",");
}

function sentence(bar) {
  const name = bar.category.name.toLowerCase();
  if (bar.overCents > 0) {
    return `Cuidado! Você ultrapassou seu limite de ${name} em ${formatMoney(bar.overCents)}. Evite novas despesas nesta categoria até o próximo mês.`;
  }
  if (bar.early) return `No dia ${today().slice(8)} você já usou ${Math.round(bar.ratio * 100)}% de ${name}. O mês ainda está no começo.`;
  if (!bar.category.fixed && bar.ratio >= 0.8) {
    return `Atenção! Você já utilizou ${Math.round(bar.ratio * 100)}% do seu orçamento de ${name}.`;
  }
  if (!bar.category.fixed && bar.leftCents > 0) {
    return `Você ainda pode gastar ${formatMoney(bar.leftCents)} com ${name} neste mês.`;
  }
  if (bar.category.fixed && bar.spent > 0) return `${bar.category.name} é conta fixa e está dentro do previsto.`;
  return `${bar.category.name} ainda não foi pago.`;
}

function nav() {
  if (!model.settings.onboarded) return "";
  const item = (screen, label, current) => `<button class="nav-btn" data-action="go" data-screen="${screen}" ${current ? 'aria-current="page"' : ""}>${label}</button>`;
  const here = ui.screen;
  return `<nav class="nav">
    ${item("inicio", "Início", here === "inicio")}
    ${item("extrato", "Extrato", here === "extrato")}
    <button class="nav-btn launch" data-action="go" data-screen="lancar">Lançar</button>
    ${item("metas", "Metas", here === "metas")}
    ${item("mais", "Mais", here === "mais")}
  </nav>`;
}

function top(title) {
  return `<header class="top"><div><p class="hello">${escapeHtml(title)}<span>${escapeHtml(formatMonth(ui.period))}</span></p></div>
    <div class="month-switch">
      <button class="icon-btn" data-action="month" data-delta="-1" aria-label="Mês anterior">‹</button>
      <button class="icon-btn" data-action="month" data-delta="1" aria-label="Próximo mês">›</button>
    </div></header>`;
}

function screenInicio() {
  const now = today();
  const viewToday = ui.period === periodOf(now) ? now : `${ui.period}-01`;
  const numbers = totals(model, ui.period, ui.period === periodOf(now) ? now : `${ui.period}-28`);
  const cash = balanceUntil(model.movements, "wal-dinheiro", ui.period < periodOf(now) ? `${ui.period}-31` : now);
  const vale = balanceUntil(model.movements, "wal-vale", now);
  const reserva = balanceUntil(model.movements, "wal-reserva", now);
  const daily = dailyAllowance(model, now);
  const end = forecastBalance(model, now);
  const goal = model.goals[0];
  const messages = advice(model, now);
  const alerts = ui.period === periodOf(now) ? dueAlerts(model, now) : [];
  const progress = goal ? Math.min(100, Math.round((goal.savedCents / Math.max(goal.monthlyCents, 1)) * 100)) : 0;
  return `${top(`Olá, ${nameOf()}`)}
    ${space === "demo" ? `<div class="banner">Isto é uma demonstração com dados fictícios. Não é a sua vida financeira.</div>` : ""}
    <section class="card available">
      <p class="muted">Dinheiro livre para gastar</p>
      <p class="money">${formatMoney(cash)}</p>
      <p>Este valor já está na sua mão. Receita prevista não entra aqui.</p>
    </section>
    <section class="card forecast">
      <p class="muted">Previsão se pagar as contas e não gastar mais nada</p>
      <p class="money small">${formatMoney(end.conservative)}</p>
      <p class="muted">Estimativa com receitas que ainda não chegaram: ${formatMoney(end.estimate)}. Isso ainda não é dinheiro disponível.</p>
    </section>
    <div class="grid">
      <article class="card"><p class="muted">Recebi</p><p class="money small">${formatMoney(numbers.received)}</p></article>
      <article class="card"><p class="muted">Gastei</p><p class="money small">${formatMoney(numbers.spent)}</p></article>
      <article class="card"><p class="muted">Falta receber</p><p class="money small">${formatMoney(numbers.notReceived)}</p></article>
      <article class="card"><p class="muted">Contas a pagar</p><p class="money small">${formatMoney(numbers.unpaid)}</p></article>
    </div>
    <section class="card">
      <h2>Quanto posso gastar hoje</h2>
      <p class="money">${formatMoney(daily.recommended)}</p>
      <p>${daily.deficit > 0 ? `O limite de hoje é zero. Ainda faltam ${formatMoney(daily.deficit)} para as contas e a reserva.` : `Você pode gastar até ${formatMoney(daily.recommended)} hoje.`}</p>
      <p class="muted">Se as receitas previstas entrarem, a estimativa diária fica em ${formatMoney(Math.max(0, daily.estimate))}. Estimativa, não é saldo.</p>
    </section>
    <section class="card">
      <div class="row"><h2>Meta de economia</h2><strong>${formatMoney(goal?.savedCents || 0)}</strong></div>
      <div class="bar" aria-hidden="true"><span style="width:${progress}%"></span></div>
      <p class="muted">Sugestão do mês: ${formatMoney(goal?.monthlyCents || 0)}. A reserva não é gasto.</p>
    </section>
    ${messages.map((item) => `<section class="card tone-${item.tone}"><p>${escapeHtml(item.text)}</p></section>`).join("")}
    ${alerts.map((item) => `<section class="card tone-atencao"><p><strong>${escapeHtml(item.when)}.</strong> ${escapeHtml(item.name)} de ${formatMoney(item.amountCents)}.</p></section>`).join("")}
    <div class="grid">
      <article class="card"><p class="muted">Vale-alimentação</p><p class="money small">${formatMoney(vale)}</p><p class="muted">Não paga aluguel nem energia.</p></article>
      <article class="card"><p class="muted">Reserva</p><p class="money small">${formatMoney(reserva)}</p></article>
    </div>
    <div class="actions">
      <button class="big in" data-action="go" data-screen="receita">+ Recebi dinheiro</button>
      <button class="big out" data-action="go" data-screen="gasto">− Gastei dinheiro</button>
    </div>`;
}

function chips(field, options, current) {
  return `<div class="chips">${options.map((item) => `<button type="button" class="chip" data-action="pick" data-field="${field}" data-value="${escapeHtml(item.id)}" aria-pressed="${current === item.id ? "true" : "false"}">${escapeHtml(item.name)}</button>`).join("")}</div>`;
}

function screenGasto() {
  const draft = ui.draft;
  const expenses = model.categories.filter((item) => item.direction === "out");
  const editing = Boolean(draft.id);
  return `${top(editing ? "Corrigir gasto" : "Gastei dinheiro")}
    <form class="card" data-action="save-expense">
      <label for="valor">Valor</label>
      <input class="amount" id="valor" name="valor" inputmode="decimal" required value="${escapeHtml(draft.valor || "")}" placeholder="0,00">
      <label>Categoria</label>
      ${chips("categoryId", expenses, draft.categoryId || "cat-alimentacao")}
      <label>Atalho</label>
      <div class="chips">${SHORTCUTS.map((item) => `<button type="button" class="chip" data-action="shortcut" data-tag="${escapeHtml(item.tag)}" data-category="${item.categoryId}" aria-pressed="${draft.tag === item.tag ? "true" : "false"}">${escapeHtml(item.tag)}</button>`).join("")}</div>
      <label for="data">Data</label>
      <input id="data" name="data" type="date" required value="${draft.date || today()}">
      <label>Como pagou</label>
      ${chips("method", METHODS, draft.method || "pix")}
      ${draft.method === "credito" && !editing ? `<label for="parcelas">Parcelas</label><input id="parcelas" name="parcelas" inputmode="numeric" value="${draft.parcelas || "1"}">` : ""}
      <label for="descricao">Descrição, se quiser</label>
      <input id="descricao" name="descricao" value="${escapeHtml(draft.description || "")}">
      <label>Situação</label>
      <div class="seg">
        <button type="button" class="chip" data-action="pick" data-field="status" data-value="done" aria-pressed="${(draft.status || "done") === "done"}">Pago</button>
        <button type="button" class="chip" data-action="pick" data-field="status" data-value="payable" aria-pressed="${draft.status === "payable"}">A pagar</button>
      </div>
      <button class="primary" type="submit" style="width:100%;margin-top:16px">Guardar</button>
      ${editing ? `<button class="danger" type="button" data-action="ask-delete" data-id="${draft.id}" style="width:100%;margin-top:8px">Excluir</button>` : ""}
    </form>`;
}

function screenReceita() {
  const draft = ui.draft;
  const incomes = model.categories.filter((item) => item.direction === "in");
  return `${top(draft.id ? "Corrigir receita" : "Recebi dinheiro")}
    <form class="card" data-action="save-income">
      <p class="muted">Comissão e extras só entram no saldo quando você registra o recebimento.</p>
      <label for="valor">Valor recebido</label>
      <input class="amount" id="valor" name="valor" inputmode="decimal" required value="${escapeHtml(draft.valor || "")}">
      <label>De onde veio</label>
      ${chips("categoryId", incomes, draft.categoryId || "cat-salario")}
      <label for="data">Data</label>
      <input id="data" name="data" type="date" required value="${draft.date || today()}">
      <label>Para qual carteira</label>
      ${chips("walletId", model.wallets.filter((item) => item.kind !== "reserva"), draft.walletId || "wal-dinheiro")}
      <label for="descricao">Descrição, se quiser</label>
      <input id="descricao" name="descricao" value="${escapeHtml(draft.description || "")}">
      <button class="primary" type="submit" style="width:100%;margin-top:16px">Guardar</button>
    </form>`;
}

function screenExtrato() {
  const week = startOfWeek(today());
  const filter = {
    period: ui.filter.scope === "month" ? ui.period : undefined,
    scope: ui.filter.scope,
    day: ui.filter.scope === "day" ? today() : undefined,
    weekStart: ui.filter.scope === "week" ? week : undefined,
    weekEnd: ui.filter.scope === "week" ? addDays(week, 6) : undefined,
    categoryId: ui.filter.categoryId || undefined,
    kind: ui.filter.kind || undefined,
    method: ui.filter.method || undefined,
    query: ui.filter.query || "",
    walletId: ui.filter.walletId || "wal-dinheiro",
  };
  const statement = statementLines(model, filter);
  const scopes = [["month", "Mês"], ["week", "Semana"], ["day", "Dia"], ["all", "Tudo"]];
  return `${top("Extrato")}
    <div class="chips" style="margin-bottom:12px">
      ${scopes.map(([id, label]) => `<button class="chip" data-action="filter" data-field="scope" data-value="${id}" aria-pressed="${ui.filter.scope === id}">${label}</button>`).join("")}
    </div>
    <form class="card" data-action="search">
      <label for="busca">Procurar</label>
      <input id="busca" name="query" value="${escapeHtml(ui.filter.query || "")}" placeholder="padaria, gasolina...">
    </form>
    <section class="card">
      <p class="muted">Saldo anterior</p>
      <p class="money small">${formatMoney(statement.opening)}</p>
      <div class="list">
        ${statement.lines.map((line) => `<article class="line">
          <div><strong>${escapeHtml(line.movement.description || line.movement.tag || "Lançamento")}</strong><br><span class="muted">${formatDate(line.movement.date)} · ${escapeHtml(categoryOf(model, line.movement.categoryId)?.name || line.movement.kind)}</span></div>
          <div style="text-align:right">
            ${line.credit ? `<div class="credit">+ ${formatMoney(line.credit)}</div>` : ""}
            ${line.debit ? `<div class="debit">− ${formatMoney(line.debit)}</div>` : ""}
            <span class="muted">${formatMoney(line.balance)}</span>
            <button class="ghost" data-action="edit" data-id="${line.movement.id}">Corrigir</button>
          </div>
        </article>`).join("") || `<p>Nenhum lançamento neste período.</p>`}
      </div>
      <p>Entrou ${formatMoney(statement.credit)} · Saiu ${formatMoney(statement.debit)}</p>
      <p><strong>Saldo do período ${formatMoney(statement.closing)}</strong></p>
    </section>`;
}

function screenMetas() {
  const goal = model.goals[0];
  const projection = goal ? goalProjection(goal) : [];
  return `${top("Meus objetivos")}
    <section class="card">
      <h2>${escapeHtml(goal?.name || "Reserva")}</h2>
      <p class="money">${formatMoney(goal?.savedCents || 0)}</p>
      <p class="muted">Guardado fora do dinheiro livre. Não conta como gasto.</p>
      ${projection.map((item) => `<p>Em ${item.months} meses, só com os depósitos previstos: ${formatMoney(item.cents)}.</p>`).join("")}
    </section>
    <form class="card" data-action="deposit">
      <label for="guardar">Guardar agora</label>
      <input id="guardar" name="valor" inputmode="decimal" required placeholder="0,00">
      <button class="primary" type="submit" style="width:100%;margin-top:12px">Levar para a reserva</button>
    </form>
    <form class="card" data-action="new-goal">
      <h3>Novo objetivo</h3>
      <label for="objetivo">Nome</label>
      <input id="objetivo" name="nome" required placeholder="Moto, viagem, reforma">
      <label for="mensal">Por mês</label>
      <input id="mensal" name="mensal" inputmode="decimal" required>
      <label for="alvo">Quanto quer juntar</label>
      <input id="alvo" name="alvo" inputmode="decimal">
      <button class="primary" type="submit" style="width:100%;margin-top:12px">Criar objetivo</button>
    </form>`;
}

function screenMais() {
  const links = [
    ["orcamento", "Orçamento"],
    ["contas", "Contas a pagar"],
    ["dividas", "Dívidas"],
    ["relatorios", "Relatórios"],
    ["miudos", "Para onde foi meu dinheiro?"],
    ["simular", "Posso comprar?"],
    ["carteiras", "Carteiras"],
    ["config", "Configurações"],
    ["backup", "Segurança dos meus dados"],
    ["ajuda", "Ajuda"],
  ];
  return `${top("Mais")}
    <div class="menu">${links.map(([screen, label]) => `<button data-action="go" data-screen="${screen}">${label}</button>`).join("")}</div>`;
}

function screenOrcamento() {
  const plan = plannedResult(model);
  const bars = budgetBars(model, ui.period, today());
  return `${top("Orçamento")}
    <section class="card forecast">
      <p>Isto é previsão, não é dinheiro que já entrou nem conta que já foi paga.</p>
      <p>Receitas previstas ${formatMoney(plan.inn)}</p>
      <p>Despesas previstas ${formatMoney(plan.out)}</p>
      <p><strong>Se tudo acontecer como previsto: ${formatMoney(plan.result)}</strong></p>
    </section>
    ${bars.map((bar) => `<section class="card tone-${bar.tone}">
      <div class="row"><strong>${escapeHtml(bar.category.name)}</strong><span>${formatMoney(bar.spent)} de ${formatMoney(bar.plan)}</span></div>
      <div class="bar"><span style="width:${Math.min(100, Math.round(bar.ratio * 100))}%"></span></div>
      <p>${escapeHtml(sentence(bar))}</p>
    </section>`).join("")}
    <form class="card" data-action="save-budget">
      <h3>Ajustar limites</h3>
      ${model.categories.map((item) => `<label for="plan-${item.id}">${escapeHtml(item.name)}</label><input id="plan-${item.id}" name="${item.id}" inputmode="decimal" value="${moneyInput(item.plannedCents)}">`).join("")}
      <button class="primary" type="submit" style="width:100%;margin-top:12px">Salvar previsões</button>
    </form>
    <form class="card" data-action="add-category">
      <h3>Nova categoria</h3>
      <input name="nome" required placeholder="Nome">
      <div class="seg" style="margin-top:8px">
        <button type="button" class="chip" data-action="pick" data-field="direction" data-value="out" aria-pressed="${(ui.draft.direction || "out") === "out"}">Despesa</button>
        <button type="button" class="chip" data-action="pick" data-field="direction" data-value="in" aria-pressed="${ui.draft.direction === "in"}">Receita</button>
      </div>
      <button class="primary" type="submit" style="width:100%;margin-top:12px">Adicionar</button>
    </form>`;
}

function screenContas() {
  const items = forecasts(model, ui.period);
  const card = model.movements.filter((item) => item.status === "committed" && !item.settledBy);
  return `${top("Contas a pagar")}
    ${items.map((item) => `<section class="card">
      <div class="row"><strong>${escapeHtml(item.recurring.description)}</strong><span>${formatMoney(item.recurring.amountCents)}</span></div>
      <p class="muted">${item.paid ? "Paga neste mês" : `Prevista para ${formatDate(item.date)}`}</p>
      ${item.paid ? "" : `<button class="pay" data-action="pay-bill" data-id="${item.recurring.id}">Marcar como pago</button>`}
    </section>`).join("")}
    <section class="card">
      <h2>Fatura do cartão</h2>
      ${card.map((item) => `<label><input type="checkbox" name="parcela" value="${item.id}"> ${formatDate(item.date)} · ${escapeHtml(item.description || "Parcela")} · ${formatMoney(item.amountCents)}</label>`).join("") || "<p>Não há parcela em aberto.</p>"}
      ${card.length ? `<button class="pay" data-action="pay-card" style="margin-top:12px">Pagar parcelas marcadas</button>` : ""}
    </section>`;
}

function screenDividas() {
  const load = debtLoad(model, ui.period, today());
  return `${top("Minhas dívidas")}
    <section class="card">
      <p>Parcelas deste mês: ${formatMoney(load.month)}</p>
      <p class="muted">${load.income ? `Isso é ${Math.round(load.share * 100)}% da renda considerada.` : "Ainda não há renda recebida para comparar."}</p>
    </section>
    ${model.debts.map((item) => `<section class="card">
      <h3>${escapeHtml(item.creditor)}</h3>
      <p>Falta ${formatMoney(item.balanceCents)} de ${formatMoney(item.originalCents)}</p>
      <p class="muted">Parcela ${formatMoney(item.installmentCents)} · ${item.remaining} restante(s)${item.interestBps ? ` · juros ${(item.interestBps / 100).toFixed(2)}%` : ""}</p>
      <button class="pay" data-action="pay-debt" data-id="${item.id}" ${item.balanceCents === 0 ? "disabled" : ""}>Registrar pagamento</button>
    </section>`).join("")}
    <form class="card" data-action="add-debt">
      <h3>Nova dívida</h3>
      <label>Quem recebe</label><input name="credor" required>
      <label>Valor original</label><input name="original" inputmode="decimal" required>
      <label>Quanto falta</label><input name="saldo" inputmode="decimal" required>
      <label>Parcela</label><input name="parcela" inputmode="decimal" required>
      <label>Parcelas que faltam</label><input name="restantes" inputmode="numeric" required>
      <label>Dia do vencimento</label><input name="dia" inputmode="numeric" required>
      <label>Juros ao mês, se souber (%)</label><input name="juros" inputmode="decimal">
      <button class="primary" type="submit" style="width:100%;margin-top:12px">Guardar dívida</button>
    </form>`;
}

function screenRelatorios() {
  const report = monthReport(model, ui.period, today());
  const usage = budgetBars(model, ui.period, today());
  const parts = usage.map((item) => ({ name: item.category.name, cents: item.spent }));
  const healthCard = health(model, today());
  const text = `Neste mês você recebeu ${formatMoney(report.received)}, gastou ${formatMoney(report.spent)} e o resultado foi ${formatMoney(report.received - report.spent)}.`;
  return `${top("Fechamento")}
    <section class="card"><p>${escapeHtml(text)}</p>
      <p>Previsto receber ${formatMoney(report.plannedIn)} · entrou ${formatMoney(report.received)}</p>
      <p>Previsto gastar ${formatMoney(report.plannedOut)} · saiu ${formatMoney(report.spent)}</p>
      <p>Saldo no começo ${formatMoney(report.opening)} · saldo considerado ${formatMoney(report.closing)}</p>
      <p>Dívidas ${formatMoney(report.debts)} · reservado ${formatMoney(report.saved)}</p>
      ${report.over.map((item) => `<p>Passou do limite: ${escapeHtml(item.name)} em ${formatMoney(item.overCents)}.</p>`).join("")}
      ${report.opportunity ? `<p>Os gastos pequenos de ${escapeHtml(report.opportunity.name)} somaram ${formatMoney(report.opportunity.total)}.</p>` : ""}
      <p class="muted">Mês anterior: recebeu ${formatMoney(report.previousReceived)} e gastou ${formatMoney(report.previousSpent)}.</p>
      <button class="ghost" data-action="close-month">Guardar este fechamento</button>
      <button class="pay" data-action="share">Enviar resumo no WhatsApp</button>
    </section>
    <section class="card"><h2>Para onde foi o gasto</h2>${donut(parts)}
      ${incomeExpenseBars(report.received, report.spent)}
      <div class="legend"><span><i class="swatch" style="background:#9ec7ff"></i>Previsto</span><span><i class="swatch" style="background:#0c8f62"></i>Feito</span></div>
      ${compareBars(usage.slice(0, 6).map((item) => ({ label: item.category.name.slice(0, 12), planned: item.plan, actual: item.spent })))}
      <h2>Saldo no mês</h2>
      ${lineChart(lineSeries(model, ui.period, today()))}
    </section>
    <section class="card"><h2>Saúde financeira</h2>
      ${healthCard.ready ? `<p class="money small">${healthCard.score}</p>${healthCard.parts.map((item) => `<p>${escapeHtml(item)}</p>`).join("")}` : `<p>${escapeHtml(healthCard.text)}</p>`}
    </section>`;
}

function screenMiudos() {
  const data = smallExpenses(model, ui.period, today(), model.settings.smallExpenseCents || 4000);
  return `${top("Para onde foi meu dinheiro?")}
    <section class="card">
      <p>Somei o que custou até ${formatMoney(data.thresholdCents)} cada um. Isso não significa desperdício.</p>
      ${data.list.map((item) => `<div class="row"><span>${escapeHtml(item.name)}</span><strong>${formatMoney(item.total)}</strong></div>`).join("") || "<p>Nenhum gasto pequeno neste mês.</p>"}
      <p><strong>Total ${formatMoney(data.total)}</strong></p>
      <p class="muted">${data.share ? `Isso é ${Math.round(data.share * 100)}% da renda prevista do mês.` : ""}</p>
    </section>`;
}

function screenSimular() {
  const result = ui.sim;
  const grades = { cabe: "Cabe no orçamento.", atencao: "Exige atenção.", nao: "Não recomendada neste momento." };
  return `${top("Posso comprar?")}
    <form class="card" data-action="simulate">
      <label for="compra">Valor da compra</label>
      <input class="amount" id="compra" name="valor" inputmode="decimal" required>
      <label>Categoria</label>
      ${chips("categoryId", model.categories.filter((item) => item.direction === "out"), ui.draft.categoryId || "cat-outros")}
      <label>Pagamento</label>
      ${chips("method", METHODS, ui.draft.method || "pix")}
      <label for="vezes">Parcelas, se for cartão</label>
      <input id="vezes" name="parcelas" inputmode="numeric" value="1">
      <button class="big mid" type="submit">Ver o efeito</button>
    </form>
    ${result ? `<section class="card tone-${result.grade === "nao" ? "estouro" : result.grade === "atencao" ? "amarelo" : "verde"}">
      <p>Você está pensando em gastar ${formatMoney(result.amountCents)}.</p>
      <p>Depois dessa compra, o dinheiro livre ficaria em ${formatMoney(result.nextCash)}.</p>
      <p>Restam ${result.days} dias no mês. O limite do dia iria para ${formatMoney(result.dailyAfter)}.</p>
      <p><strong>${grades[result.grade]}</strong></p>
      <p class="muted">Nada foi lançado.</p>
    </section>` : ""}`;
}

function screenCarteiras() {
  const now = today();
  return `${top("Carteiras")}
    ${model.wallets.map((item) => `<section class="card"><h3>${escapeHtml(item.name)}</h3><p class="money small">${formatMoney(balanceUntil(model.movements, item.id, now))}</p>${item.restricted ? "<p class=\"muted\">Uso limitado. Não é dinheiro livre.</p>" : ""}</section>`).join("")}
    <form class="card" data-action="transfer">
      <h3>Passar de uma carteira para outra</h3>
      <p class="muted">Isso não é receita nem despesa.</p>
      <label>De</label><select name="from">${model.wallets.map((item) => `<option value="${item.id}">${escapeHtml(item.name)}</option>`).join("")}</select>
      <label>Para</label><select name="to">${model.wallets.map((item) => `<option value="${item.id}">${escapeHtml(item.name)}</option>`).join("")}</select>
      <label>Valor</label><input name="valor" inputmode="decimal" required>
      <button class="primary" type="submit" style="width:100%;margin-top:12px">Transferir</button>
    </form>
    <form class="card" data-action="add-wallet">
      <label>Nova carteira</label><input name="nome" required>
      <button class="ghost" type="submit">Criar</button>
    </form>`;
}

function screenConfig() {
  const theme = document.documentElement.dataset.theme || "light";
  return `${top("Configurações")}
    <section class="card">
      <p>Tema ${theme === "dark" ? "escuro" : "claro"}</p>
      <button class="ghost" data-action="theme">Trocar tema</button>
      <p style="margin-top:12px">Gasto pequeno é até ${formatMoney(model.settings.smallExpenseCents || 4000)}.</p>
      <form data-action="threshold"><input name="valor" inputmode="decimal" value="${moneyInput(model.settings.smallExpenseCents)}"><button class="ghost" type="submit">Atualizar</button></form>
      <button class="ghost" data-action="demo" style="margin-top:12px">${space === "demo" ? "Voltar para os meus dados" : "Ver demonstração"}</button>
    </section>`;
}

function screenBackup() {
  const last = localStorage.getItem(`meu-saldo:backup:${space}`) || "ainda não feito";
  return `${top("Segurança dos meus dados")}
    <section class="card">
      <p>Os números ficam neste aparelho. O site não recebe seu saldo.</p>
      <p>Apagar os dados do navegador, perder ou trocar o celular pode apagar os lançamentos se não houver um arquivo de backup.</p>
      <p>Último backup: ${escapeHtml(last)}</p>
      <button class="primary" data-action="export">Exportar backup</button>
      <button class="ghost" data-action="csv">Exportar extrato em CSV</button>
      <form data-action="import" style="margin-top:12px"><label for="arquivo">Restaurar backup</label><input id="arquivo" name="arquivo" type="file" accept="application/json,.json" required><button class="danger" type="submit">Restaurar</button></form>
    </section>`;
}

function screenAjuda() {
  return `${top("Ajuda")}
    <section class="card help">
      <p><strong>Seu dinheiro, suas escolhas, seu futuro.</strong></p>
      <p>O número verde é o que você já tem. Previsão não é dinheiro na mão.</p>
      <p>Use Recebi quando o valor cair. Use Gastei quando sair.</p>
      <p>O vale-alimentação fica separado e não paga aluguel, luz, internet nem gasolina.</p>
      <p>Guardar na reserva não é gasto. Pagar dívida também não conta de novo como compra.</p>
      <p>No celular, adicione à tela inicial. Depois da primeira abertura, funciona sem internet.</p>
      <p>Faça backup de vez em quando. O aplicativo não guarda uma cópia em outro lugar.</p>
    </section>`;
}

function screenLancar() {
  return `${top("Lançar")}
    <div class="actions">
      <button class="big in" data-action="go" data-screen="receita">+ Recebi dinheiro</button>
      <button class="big out" data-action="go" data-screen="gasto">− Gastei dinheiro</button>
      <button class="big mid" data-action="go" data-screen="simular">Posso comprar?</button>
    </div>`;
}

function screenOnboard() {
  const draft = ui.draft;
  if (ui.step === 0) {
    return `<section class="card"><h2>Meu Saldo</h2><p>Seu dinheiro, suas escolhas, seu futuro.</p>
      <form data-action="onboard-name"><label for="nome">Como posso te chamar?</label><input id="nome" name="nome" required value="${escapeHtml(draft.nome || "")}"><button class="primary" type="submit" style="width:100%;margin-top:12px">Continuar</button></form></section>`;
  }
  if (ui.step === 1) {
    return `<section class="card"><h2>Isto ainda não é dinheiro recebido</h2>
      <p>A previsão soma R$ 3.280,00 de receitas e R$ 2.530,00 de despesas. O resultado previsto é R$ 750,00, se tudo acontecer.</p>
      <p>O vale salarial está em R$ 500,00 e o salário em R$ 400,00. O salário de R$ 400,00 já é o líquido, depois do vale?</p>
      <button class="primary" data-action="salary" data-net="sim">Sim, são dois recebimentos</button>
      <button class="ghost" data-action="salary" data-net="nao">Não, vou ajustar para não contar duas vezes</button>
      ${draft.adjust ? `<form data-action="salary-adjust"><label>Vale que cai na conta</label><input name="vale" inputmode="decimal" value="0"><label>Salário que cai depois</label><input name="salario" inputmode="decimal" value="400,00"><button class="primary" type="submit">Usar estes valores</button></form>` : ""}
    </section>`;
  }
  return `<section class="card"><h2>Quanto você tem hoje?</h2>
    <p>Informe o saldo real. Pode ser zero.</p>
    <form data-action="onboard-balance">
      <label>Dinheiro livre</label><input name="dinheiro" inputmode="decimal" value="0">
      <label>Vale-alimentação</label><input name="vale" inputmode="decimal" value="0">
      <button class="primary" type="submit" style="width:100%;margin-top:12px">Começar</button>
    </form></section>`;
}

const screens = {
  inicio: screenInicio,
  gasto: screenGasto,
  receita: screenReceita,
  extrato: screenExtrato,
  metas: screenMetas,
  mais: screenMais,
  orcamento: screenOrcamento,
  contas: screenContas,
  dividas: screenDividas,
  relatorios: screenRelatorios,
  miudos: screenMiudos,
  simular: screenSimular,
  carteiras: screenCarteiras,
  config: screenConfig,
  backup: screenBackup,
  ajuda: screenAjuda,
  lancar: screenLancar,
};

function draw() {
  const body = model.settings.onboarded ? (screens[ui.screen] || screenInicio)() : screenOnboard();
  const dialog = ui.confirm ? `<div class="dialog"><div class="card"><p>${escapeHtml(ui.confirm.text)}</p><button class="danger" data-action="confirm-yes">Confirmar</button> <button class="ghost" data-action="confirm-no">Voltar</button></div></div>` : "";
  const party = ui.party ? `<div class="dialog"><div class="card party"><strong>${escapeHtml(ui.party)}</strong><p>Continue no seu ritmo.</p><button class="primary" data-action="close-party">Continuar</button></div></div>` : "";
  const toast = ui.toast ? `<div class="toast">${escapeHtml(ui.toast)}</div>` : "";
  app.innerHTML = body + nav() + dialog + party + toast;
}

async function persist() {
  await saveModel(db, model);
  const fresh = achievementCandidates(model, today()).filter((id) => !model.achievements.some((item) => item.id === id));
  if (fresh.length) {
    const stamp = new Date().toISOString();
    model.achievements.push(...fresh.map((id) => ({ id, unlockedAt: stamp })));
    ui.party = ACHIEVEMENT_COPY[fresh[0]];
    await saveModel(db, model);
  }
  if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
}

function rememberDraft(form) {
  if (!form) return;
  const data = Object.fromEntries(new FormData(form).entries());
  ui.draft = { ...ui.draft, ...data };
}

async function saveExpense(form) {
  const data = Object.fromEntries(new FormData(form).entries());
  const amount = parseMoney(data.valor);
  const categoryId = ui.draft.categoryId || "cat-alimentacao";
  const method = ui.draft.method || "pix";
  const status = ui.draft.status || "done";
  if (!amount) return toast("Informe um valor maior que zero.");
  if (method === "vale" && !canUseVale(categoryId)) return toast("O vale-alimentação não paga esta conta.");
  const daily = dailyAllowance(model, today());
  const usesCash = method !== "vale" && method !== "credito" && status === "done";
  if (usesCash && amount > daily.recommended && !ui.draft.force) {
    rememberDraft(form);
    ui.confirm = {
      text: `Você pode gastar até ${formatMoney(daily.recommended)} hoje. Este lançamento passa disso. Pode lançar mesmo assim.`,
      run: async () => {
        ui.draft.force = true;
        await saveExpense(form);
      },
    };
    draw();
    return;
  }
  const stamp = new Date().toISOString();
  const base = {
    id: ui.draft.id || createId(),
    kind: "expense",
    amountCents: amount,
    date: data.data || today(),
    categoryId,
    method,
    status: method === "credito" ? "committed" : status,
    walletId: method === "vale" ? "wal-vale" : method === "credito" ? null : "wal-dinheiro",
    description: data.descricao || ui.draft.tag || "",
    tag: ui.draft.tag || "",
    createdAt: stamp,
    updatedAt: stamp,
  };
  if (ui.draft.id) {
    model.movements = model.movements.map((item) => item.id === ui.draft.id ? { ...item, ...base, id: item.id, createdAt: item.createdAt } : item);
  } else if (method === "credito" && Number(data.parcelas || 1) > 1) {
    const count = Math.min(24, Math.max(1, Number(data.parcelas)));
    model.movements.push(...buildInstallmentMovements({ ...base, groupId: createId(), description: data.descricao || "Compra parcelada" }, amount, count, base.date));
  } else {
    model.movements.push(base);
  }
  ui.draft = {};
  ui.screen = "inicio";
  ui.toast = "Lançamento guardado.";
  await persist();
  draw();
}

async function saveIncome(form) {
  const data = Object.fromEntries(new FormData(form).entries());
  const amount = parseMoney(data.valor);
  if (!amount) return toast("Informe o valor recebido.");
  const categoryId = ui.draft.categoryId || "cat-salario";
  const category = categoryOf(model, categoryId);
  const walletId = ui.draft.walletId || (category?.walletKind === "vale" ? "wal-vale" : "wal-dinheiro");
  const stamp = new Date().toISOString();
  const movement = {
    id: ui.draft.id || createId(),
    kind: "income",
    status: "done",
    amountCents: amount,
    date: data.data || today(),
    categoryId,
    walletId,
    description: data.descricao || category?.name || "Receita",
    createdAt: stamp,
    updatedAt: stamp,
  };
  if (ui.draft.id) model.movements = model.movements.map((item) => item.id === ui.draft.id ? { ...item, ...movement, createdAt: item.createdAt } : item);
  else model.movements.push(movement);
  ui.draft = {};
  ui.screen = "inicio";
  ui.toast = "Receita guardada. Agora ela entra no saldo.";
  await persist();
  draw();
}

function toast(text) {
  ui.toast = text;
  draw();
}

function download(filename, content, type) {
  const blob = new Blob([content], { type });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  URL.revokeObjectURL(link.href);
}

async function onClick(event) {
  const button = event.target.closest("[data-action]");
  if (!button || button.closest("form") && button.type === "submit") return;
  const action = button.dataset.action;
  if (action === "go") {
    ui.screen = button.dataset.screen;
    ui.draft = {};
    ui.toast = "";
    draw();
  } else if (action === "month") {
    ui.period = shiftPeriod(ui.period, Number(button.dataset.delta));
    draw();
  } else if (action === "pick" || action === "filter") {
    rememberDraft(button.closest("form"));
    const bag = action === "filter" ? ui.filter : ui.draft;
    bag[button.dataset.field] = button.dataset.value;
    draw();
  } else if (action === "shortcut") {
    rememberDraft(button.closest("form"));
    ui.draft.tag = button.dataset.tag;
    ui.draft.categoryId = button.dataset.category;
    draw();
  } else if (action === "edit") {
    const movement = model.movements.find((item) => item.id === button.dataset.id);
    if (!movement) return;
    ui.draft = {
      id: movement.id,
      valor: moneyInput(movement.amountCents),
      categoryId: movement.categoryId,
      method: movement.method,
      status: movement.status,
      date: movement.date,
      description: movement.description,
      tag: movement.tag,
      walletId: movement.walletId,
    };
    ui.screen = movement.kind === "income" ? "receita" : "gasto";
    draw();
  } else if (action === "ask-delete") {
    ui.confirm = { text: "Excluir este lançamento?", run: async () => removeMovement(button.dataset.id) };
    draw();
  } else if (action === "confirm-yes" && ui.confirm) {
    const run = ui.confirm.run;
    ui.confirm = null;
    await run();
  } else if (action === "confirm-no") {
    ui.confirm = null;
    ui.draft.force = false;
    draw();
  } else if (action === "close-party") {
    ui.party = "";
    draw();
  } else if (action === "pay-bill") {
    const result = payRecurring(model, button.dataset.id, today(), "pix", createId());
    if (result.error) return toast(result.error);
    model.movements.push(result.movement);
    ui.toast = "Conta marcada como paga.";
    await persist();
    draw();
  } else if (action === "pay-card") {
    const ids = [...app.querySelectorAll("input[name=parcela]:checked")].map((item) => item.value);
    const result = settleCommitments(model, ids, today(), createId());
    if (result.error) return toast(result.error);
    model.movements = model.movements.map((item) => result.settledIds.includes(item.id) ? { ...item, status: "settled", settledBy: result.movement.id } : item);
    model.movements.push(result.movement);
    ui.toast = "Fatura paga. A compra não foi contada de novo.";
    await persist();
    draw();
  } else if (action === "pay-debt") {
    const debt = model.debts.find((item) => item.id === button.dataset.id);
    const result = payDebt(model, debt.id, Math.min(debt.installmentCents, debt.balanceCents), today(), createId());
    if (result.error) return toast(result.error);
    model.movements.push(result.movement);
    model.debts = model.debts.map((item) => item.id === debt.id ? result.debt : item);
    ui.toast = "Pagamento da dívida registrado, sem contar como compra nova.";
    await persist();
    draw();
  } else if (action === "theme") {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    localStorage.setItem("meu-saldo:theme", next);
    draw();
  } else if (action === "demo") {
    space = space === "demo" ? "real" : "demo";
    localStorage.setItem("meu-saldo:space", space);
    await boot();
  } else if (action === "salary") {
    if (button.dataset.net === "sim") {
      ui.draft.salaryIsNet = true;
      ui.step = 2;
    } else ui.draft.adjust = true;
    draw();
  } else if (action === "export") {
    const date = today();
    const payload = exportPayload(model, space, new Date().toISOString());
    download(`meu-saldo-backup-${date}.json`, JSON.stringify(payload, null, 2), "application/json");
    localStorage.setItem(`meu-saldo:backup:${space}`, date);
    ui.toast = "Backup baixado neste aparelho.";
    draw();
  } else if (action === "csv") {
    const statement = statementLines(model, { scope: "all", walletId: "wal-dinheiro" });
    download(`meu-saldo-extrato-${today()}.csv`, statementCsv(statement.lines), "text/csv");
  } else if (action === "close-month") {
    const report = monthReport(model, ui.period, today());
    model.closes = model.closes.filter((item) => item.period !== ui.period);
    model.closes.push({
      id: createId(),
      period: ui.period,
      over: report.over.length,
      spent: report.spent,
      received: report.received,
      createdAt: new Date().toISOString(),
    });
    ui.toast = "Fechamento guardado. O saldo segue para o mês seguinte.";
    await persist();
    draw();
  } else if (action === "share") {
    const report = monthReport(model, ui.period, today());
    const text = `Meu Saldo · ${formatMonth(ui.period)}. Recebi ${formatMoney(report.received)}, gastei ${formatMoney(report.spent)} e o resultado foi ${formatMoney(report.received - report.spent)}.`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener");
  }
}

async function removeMovement(id) {
  const movement = model.movements.find((item) => item.id === id);
  if (!movement) return;
  if (movement.kind === "debt") {
    const debt = model.debts.find((item) => item.id === movement.debtId);
    if (debt) {
      debt.balanceCents += movement.amountCents;
      debt.remaining += 1;
    }
  }
  if (movement.kind === "reserve") {
    const goal = model.goals.find((item) => item.id === movement.goalId) || model.goals[0];
    if (goal) goal.savedCents = Math.max(0, goal.savedCents - movement.amountCents);
  }
  if (movement.kind === "settlement") {
    model.movements = model.movements.map((item) => movement.settles?.includes(item.id) ? { ...item, status: "committed", settledBy: null } : item);
  }
  model.movements = model.movements.filter((item) => item.id !== id);
  ui.draft = {};
  ui.screen = "extrato";
  ui.toast = "Lançamento excluído.";
  await persist();
  draw();
}

async function onSubmit(event) {
  const form = event.target;
  const action = form.dataset.action;
  if (!action) return;
  event.preventDefault();
  const data = Object.fromEntries(new FormData(form).entries());
  if (action === "save-expense") return saveExpense(form);
  if (action === "save-income") return saveIncome(form);
  if (action === "search") {
    ui.filter.query = data.query || "";
    draw();
  } else if (action === "deposit") {
    const amount = parseMoney(data.valor);
    if (!amount) return toast("Informe quanto vai guardar.");
    const stamp = new Date().toISOString();
    model.movements.push({
      id: createId(), kind: "reserve", status: "done", amountCents: amount, date: today(),
      fromWalletId: "wal-dinheiro", toWalletId: "wal-reserva", goalId: model.goals[0]?.id, description: "Reserva", createdAt: stamp, updatedAt: stamp,
    });
    if (model.goals[0]) model.goals[0].savedCents += amount;
    ui.toast = "Dinheiro separado na reserva.";
    await persist();
    draw();
  } else if (action === "new-goal") {
    const monthly = parseMoney(data.mensal);
    const target = parseMoney(data.alvo, { allowZero: true }) || 0;
    if (!monthly) return toast("Informe o valor mensal.");
    model.goals.unshift({ id: createId(), name: data.nome, monthlyCents: monthly, targetCents: target, savedCents: 0, kind: "livre" });
    await persist();
    draw();
  } else if (action === "save-budget") {
    for (const category of model.categories) {
      const value = parseMoney(data[category.id], { allowZero: true });
      if (value == null) continue;
      category.plannedCents = value;
      const recurring = model.recurring.find((item) => item.categoryId === category.id);
      if (recurring) recurring.amountCents = value;
    }
    ui.toast = "Previsões atualizadas. Nenhum lançamento foi criado.";
    await persist();
    draw();
  } else if (action === "add-category") {
    model.categories.push({
      id: createId(), name: data.nome, direction: ui.draft.direction || "out", plannedCents: 0, fixed: false, walletKind: "dinheiro",
    });
    ui.toast = "Categoria criada.";
    await persist();
    draw();
  } else if (action === "add-debt") {
    const original = parseMoney(data.original);
    const saldo = parseMoney(data.saldo);
    const parcela = parseMoney(data.parcela);
    if (!original || !saldo || !parcela) return toast("Preencha os valores da dívida.");
    model.debts.push({
      id: createId(), creditor: data.credor, originalCents: original, balanceCents: saldo, installmentCents: parcela,
      remaining: Number(data.restantes) || 1, dueDay: Number(data.dia) || 1, interestBps: Math.round(Number(String(data.juros || "0").replace(",", ".")) * 100) || 0,
    });
    await persist();
    draw();
  } else if (action === "transfer") {
    const amount = parseMoney(data.valor);
    if (!amount) return toast("Informe o valor.");
    if (data.from === data.to) return toast("Escolha carteiras diferentes.");
    const stamp = new Date().toISOString();
    const toReserve = data.to === "wal-reserva";
    model.movements.push({
      id: createId(), kind: toReserve ? "reserve" : "transfer", status: "done", amountCents: amount, date: today(),
      fromWalletId: data.from, toWalletId: data.to, goalId: toReserve ? model.goals[0]?.id : null, description: "Transferência", createdAt: stamp, updatedAt: stamp,
    });
    if (toReserve && model.goals[0]) model.goals[0].savedCents += amount;
    ui.toast = "Transferência feita. Não entrou como receita nem como gasto.";
    await persist();
    draw();
  } else if (action === "add-wallet") {
    model.wallets.push({ id: createId(), name: data.nome, kind: "custom", restricted: false });
    await persist();
    draw();
  } else if (action === "threshold") {
    const value = parseMoney(data.valor, { allowZero: true });
    if (value == null) return toast("Informe o valor.");
    model.settings.smallExpenseCents = value;
    await persist();
    draw();
  } else if (action === "simulate") {
    const amount = parseMoney(data.valor);
    if (!amount) return toast("Informe o valor da compra.");
    ui.sim = simulatePurchase(model, today(), {
      amountCents: amount,
      categoryId: ui.draft.categoryId || "cat-outros",
      method: ui.draft.method || "pix",
      installments: Number(data.parcelas) || 1,
    });
    draw();
  } else if (action === "onboard-name") {
    ui.draft.nome = data.nome;
    ui.step = 1;
    draw();
  } else if (action === "salary-adjust") {
    ui.draft.salaryIsNet = false;
    ui.draft.advanceCents = parseMoney(data.vale, { allowZero: true }) ?? 0;
    ui.draft.salaryCents = parseMoney(data.salario, { allowZero: true }) ?? 0;
    ui.step = 2;
    draw();
  } else if (action === "onboard-balance") {
    model = buildRealSeed({
      userName: ui.draft.nome,
      salaryIsNet: ui.draft.salaryIsNet !== false,
      salaryCents: ui.draft.salaryCents,
      advanceCents: ui.draft.advanceCents,
      cashCents: parseMoney(data.dinheiro, { allowZero: true }) ?? 0,
      valeCents: parseMoney(data.vale, { allowZero: true }) ?? 0,
      today: today(),
    });
    ui.screen = "inicio";
    await persist();
    draw();
  } else if (action === "import") {
    const file = form.arquivo.files?.[0];
    if (!file) return;
    let parsed;
    try {
      parsed = JSON.parse(await file.text());
    } catch {
      return toast("Não consegui ler este arquivo.");
    }
    const check = validateBackup(parsed);
    if (!check.ok) return toast(check.errors[0]);
    if (parsed.space && parsed.space !== space) return toast("Este backup é de outro ambiente. Abra a demonstração ou os seus dados antes de restaurar.");
    const safety = exportPayload(model, space, new Date().toISOString());
    download(`meu-saldo-seguranca-${today()}.json`, JSON.stringify(safety), "application/json");
    await saveSafety(db, safety);
    const restored = migrateBackup(parsed);
    model = { ...emptyModel(), ...restored, settings: { ...emptyModel().settings, ...restored.settings, onboarded: true } };
    await persist();
    ui.toast = "Backup restaurado. Uma cópia do que estava aqui foi baixada antes.";
    ui.screen = "inicio";
    draw();
  }
}

async function boot() {
  const theme = localStorage.getItem("meu-saldo:theme") || "light";
  document.documentElement.dataset.theme = theme;
  db = await openDatabase(space === "demo" ? "meu-saldo-demo" : "meu-saldo");
  const loaded = await loadModel(db);
  if (!loaded.settings) {
    model = space === "demo" ? buildDemo(today()) : emptyModel();
    if (space === "demo") await saveModel(db, model);
  } else {
    model = { ...emptyModel(), ...loaded, settings: { ...emptyModel().settings, ...loaded.settings } };
  }
  ui.period = periodOf(today());
  ui.screen = "inicio";
  draw();
}

document.addEventListener("click", (event) => {
  onClick(event).catch((error) => toast(error instanceof Error ? error.message : "Não consegui gravar."));
});
document.addEventListener("submit", (event) => {
  onSubmit(event).catch((error) => toast(error instanceof Error ? error.message : "Não consegui gravar."));
});
document.addEventListener("change", (event) => {
  if (event.target instanceof HTMLInputElement && event.target.type === "date") {
    ui.draft.date = event.target.value;
  }
});

if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(() => {});
boot().catch(() => {
  app.innerHTML = `<section class="card"><h2>Não consegui abrir os dados neste navegador.</h2><p>Use o Chrome ou o Safari atualizados. O Meu Saldo guarda tudo neste aparelho.</p></section>`;
});
