import {
  addMonths,
  clampDay,
  daysInMonth,
  daysRemaining,
  lastDay,
  periodOf,
  splitISO,
} from "./money.js";
import { VALE_BLOCKED } from "./seed.js";

export function walletOf(state, id) {
  return state.wallets.find((item) => item.id === id) || null;
}

export function walletByKind(state, kind) {
  return state.wallets.find((item) => item.kind === kind) || null;
}

export function categoryOf(state, id) {
  return state.categories.find((item) => item.id === id) || null;
}

/** Efeito de um lançamento numa carteira. Previsto e a pagar não mexem no saldo. */
export function effectOnWallet(movement, walletId) {
  if (!movement || !walletId) return 0;
  if (movement.kind === "opening" && movement.walletId === walletId) return movement.amountCents;
  if (movement.kind === "income" && movement.status === "done" && movement.walletId === walletId) {
    return movement.amountCents;
  }
  if (movement.kind === "expense" && movement.status === "done" && movement.walletId === walletId) {
    return -movement.amountCents;
  }
  if ((movement.kind === "transfer" || movement.kind === "reserve") && movement.status !== "payable") {
    if (movement.fromWalletId === walletId) return -movement.amountCents;
    if (movement.toWalletId === walletId) return movement.amountCents;
  }
  if ((movement.kind === "settlement" || movement.kind === "debt") && movement.status === "done" && movement.walletId === walletId) {
    return -movement.amountCents;
  }
  return 0;
}

export function balanceUntil(movements, walletId, untilISO) {
  return movements
    .filter((item) => item.date <= untilISO)
    .reduce((sum, item) => sum + effectOnWallet(item, walletId), 0);
}

export function isConsumption(movement) {
  return movement.kind === "expense" && movement.status !== "void";
}

export function splitInstallments(totalCents, count) {
  const n = Math.max(1, count);
  const base = Math.floor(totalCents / n);
  let rest = totalCents - base * n;
  return Array.from({ length: n }, () => {
    const extra = rest > 0 ? 1 : 0;
    rest -= extra;
    return base + extra;
  });
}

export function periodBounds(period, today) {
  const start = `${period}-01`;
  const end = lastDay(period);
  const current = periodOf(today);
  if (period < current) return { start, end, until: end, when: "past" };
  if (period > current) return { start, end, until: start, when: "future" };
  return { start, end, until: today < end ? today : end, when: "current" };
}

export function movementsIn(state, period, today, { includeFutureInMonth = false } = {}) {
  const bounds = periodBounds(period, today);
  return state.movements.filter((item) => {
    if (item.date < bounds.start || item.date > bounds.end) return false;
    if (!includeFutureInMonth && bounds.when === "current" && item.date > today) return false;
    if (bounds.when === "future") return false;
    return true;
  });
}

export function forecasts(state, period) {
  const [year, month] = period.split("-").map(Number);
  return state.recurring
    .filter((item) => item.active && item.frequency === "monthly")
    .map((item) => {
      const date = clampDay(year, month, item.dueDay || 1);
      const paid = state.movements.find((movement) => movement.recurringId === item.id && movement.periodKey === period);
      return { recurring: item, date, periodKey: period, paid: Boolean(paid), movementId: paid?.id || null };
    });
}

export function categoryUsage(state, period, today) {
  const rows = movementsIn(state, period, today, { includeFutureInMonth: true })
    .filter((item) => item.kind === "expense" && item.categoryId && item.status !== "void");
  const usage = new Map();
  for (const item of rows) usage.set(item.categoryId, (usage.get(item.categoryId) || 0) + item.amountCents);
  return usage;
}

export function receivedByCategory(state, period, today) {
  const rows = movementsIn(state, period, today).filter((item) => item.kind === "income" && item.status === "done");
  const usage = new Map();
  for (const item of rows) {
    if (!item.categoryId) continue;
    usage.set(item.categoryId, (usage.get(item.categoryId) || 0) + item.amountCents);
  }
  return usage;
}

function toneFor(ratio, fixed, overCents) {
  if (fixed && overCents <= 0) return "fixa";
  if (ratio >= 1) return "estouro";
  if (ratio >= 0.8) return "laranja";
  if (ratio >= 0.6) return "amarelo";
  return "verde";
}

export function budgetBars(state, period, today) {
  const usage = categoryUsage(state, period, today);
  const bounds = periodBounds(period, today);
  const { day } = splitISO(bounds.when === "current" ? today : bounds.end);
  const totalDays = daysInMonth(...period.split("-").map(Number));
  return state.categories
    .filter((item) => item.direction === "out" && item.plannedCents > 0)
    .map((item) => {
      const spent = usage.get(item.id) || 0;
      const plan = item.plannedCents;
      const ratio = plan === 0 ? (spent > 0 ? 1 : 0) : spent / plan;
      const overCents = Math.max(0, spent - plan);
      const leftCents = Math.max(0, plan - spent);
      const early = !item.fixed && bounds.when === "current" && day / totalDays <= 0.4 && ratio >= 0.7 && ratio < 1;
      let message = "";
      if (item.fixed && overCents <= 0) {
        message = spent > 0 ? `${item.name} é conta fixa e está dentro do previsto.` : `${item.name} ainda não foi pago.`;
      } else if (overCents > 0) {
        message = `Cuidado! Você ultrapassou seu limite de ${item.name.toLowerCase()} em ${overCents} centavos. Evite novas despesas nesta categoria até o próximo mês.`;
      } else if (ratio >= 0.8) {
        message = `Atenção! Você já utilizou ${Math.round(ratio * 100)}% do seu orçamento de ${item.name.toLowerCase()}.`;
      } else if (early) {
        message = `No dia ${day} você já usou ${Math.round(ratio * 100)}% de ${item.name.toLowerCase()}. O mês ainda está no começo.`;
      } else if (leftCents > 0) {
        message = `Você ainda pode gastar com ${item.name.toLowerCase()} neste mês.`;
      }
      return {
        category: item,
        spent,
        plan,
        leftCents,
        overCents,
        ratio,
        tone: toneFor(ratio, item.fixed, overCents),
        early,
        message,
      };
    });
}

export function moneyMessage(bar) {
  if (bar.overCents > 0) {
    return `Cuidado! Você ultrapassou seu limite de ${bar.category.name.toLowerCase()}.`;
  }
  if (bar.ratio >= 0.8 && !bar.category.fixed) {
    return `Atenção! Você já utilizou ${Math.round(bar.ratio * 100)}% do seu orçamento de ${bar.category.name.toLowerCase()}.`;
  }
  if (bar.leftCents > 0 && !bar.category.fixed) {
    return `Você ainda pode gastar com ${bar.category.name.toLowerCase()} neste mês.`;
  }
  return bar.message;
}

function pendingBills(state, period, today) {
  const end = lastDay(period);
  return state.movements.filter((item) => {
    if (item.kind !== "expense") return false;
    if (item.status !== "payable" && item.status !== "committed") return false;
    if (item.date > end) return false;
    return true;
  });
}

function coveredByCategory(state, period, categoryId) {
  return state.movements.some((movement) => (
    movement.kind === "expense"
    && movement.categoryId === categoryId
    && periodOf(movement.date) === period
    && movement.status !== "void"
  ));
}

function unprovisionedEssentials(state, period) {
  return forecasts(state, period)
    .filter((item) => item.recurring.fixed && !item.paid && !coveredByCategory(state, period, item.recurring.categoryId))
    .reduce((sum, item) => sum + item.recurring.amountCents, 0);
}

function reservedThisMonth(state, period, today) {
  return movementsIn(state, period, today, { includeFutureInMonth: true })
    .filter((item) => item.kind === "reserve")
    .reduce((sum, item) => sum + item.amountCents, 0);
}

export function expectedCashIncome(state, period, today) {
  const received = receivedByCategory(state, period, today);
  return state.categories
    .filter((item) => item.direction === "in" && item.walletKind !== "vale")
    .reduce((sum, item) => sum + Math.max(0, item.plannedCents - (received.get(item.id) || 0)), 0);
}

export function dailyAllowance(state, today) {
  const period = periodOf(today);
  const cashWallet = walletByKind(state, "dinheiro");
  const cash = cashWallet ? balanceUntil(state.movements, cashWallet.id, today) : 0;
  const bills = pendingBills(state, period, today)
    .filter((item) => item.method !== "vale" && item.walletId !== "wal-vale")
    .reduce((sum, item) => sum + item.amountCents, 0);
  const essentials = unprovisionedEssentials(state, period);
  const goal = state.goals[0];
  const monthlyGoal = goal?.monthlyCents || state.settings.monthlyGoalCents || 0;
  const already = reservedThisMonth(state, period, today);
  const savingsLeft = Math.max(0, monthlyGoal - already);
  const reserved = bills + essentials + savingsLeft;
  const free = cash - reserved;
  const days = daysRemaining(today);
  const perDay = Math.floor(free / days);
  const estimateBase = free + expectedCashIncome(state, period, today);
  return {
    cash,
    bills,
    essentials,
    savingsLeft,
    reserved,
    free,
    days,
    recommended: perDay > 0 ? perDay : 0,
    deficit: free < 0 ? -free : 0,
    estimate: Math.floor(estimateBase / days),
    estimateFree: estimateBase,
  };
}

export function totals(state, period, today) {
  const rows = movementsIn(state, period, today);
  const received = rows.filter((item) => item.kind === "income" && item.status === "done").reduce((sum, item) => sum + item.amountCents, 0);
  const spent = rows.filter((item) => item.kind === "expense" && (item.status === "done" || item.status === "committed" || item.status === "settled")).reduce((sum, item) => sum + item.amountCents, 0);
  const plannedIn = state.categories.filter((item) => item.direction === "in").reduce((sum, item) => sum + item.plannedCents, 0);
  const plannedOut = state.categories.filter((item) => item.direction === "out").reduce((sum, item) => sum + item.plannedCents, 0);
  const unpaid = pendingBills(state, period, today).reduce((sum, item) => sum + item.amountCents, 0) + unprovisionedEssentials(state, period);
  const notReceived = expectedCashIncome(state, period, today) + Math.max(0, (state.categories.find((item) => item.id === "cat-vale-alimentacao")?.plannedCents || 0) - (receivedByCategory(state, period, today).get("cat-vale-alimentacao") || 0));
  return { received, spent, plannedIn, plannedOut, unpaid, notReceived, result: received - spent };
}

export function forecastBalance(state, today) {
  const daily = dailyAllowance(state, today);
  const endConservative = daily.cash - daily.bills - daily.essentials;
  return {
    conservative: endConservative,
    estimate: endConservative + expectedCashIncome(state, periodOf(today), today),
  };
}

export function statementLines(state, filter) {
  const walletId = filter.walletId || walletByKind(state, "dinheiro")?.id;
  const rows = state.movements
    .filter((item) => {
      if (filter.period && periodOf(item.date) !== filter.period && filter.scope === "month") return false;
      if (filter.day && item.date !== filter.day) return false;
      if (filter.weekStart && (item.date < filter.weekStart || item.date > filter.weekEnd)) return false;
      if (filter.categoryId && item.categoryId !== filter.categoryId) return false;
      if (filter.kind && item.kind !== filter.kind) return false;
      if (filter.method && item.method !== filter.method) return false;
      if (filter.query) {
        const hay = `${item.description || ""} ${item.tag || ""}`.toLowerCase();
        if (!hay.includes(filter.query.toLowerCase())) return false;
      }
      return effectOnWallet(item, walletId) !== 0 || filter.includePending;
    })
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));

  const start = filter.period && filter.scope !== "all" ? `${filter.period}-01` : (rows[0]?.date || "0000-01-01");
  let running = balanceUntil(state.movements, walletId, addDaysSafe(start, -1));
  const opening = running;
  const lines = [];
  for (const item of rows) {
    if (filter.period && filter.scope !== "all" && item.date < start) continue;
    const effect = effectOnWallet(item, walletId);
    if (effect === 0 && !filter.includePending) continue;
    running += effect;
    lines.push({
      movement: item,
      credit: effect > 0 ? effect : 0,
      debit: effect < 0 ? -effect : 0,
      balance: running,
    });
  }
  const credit = lines.reduce((sum, line) => sum + line.credit, 0);
  const debit = lines.reduce((sum, line) => sum + line.debit, 0);
  return { opening, lines, credit, debit, closing: opening + credit - debit, walletId };
}

function addDaysSafe(iso, count) {
  if (iso <= "0001-01-01") return "0000-01-01";
  const [year, month, day] = iso.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  date.setDate(date.getDate() + count);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function canUseVale(categoryId) {
  return !VALE_BLOCKED.has(categoryId);
}

export function buildInstallmentMovements(base, totalCents, count, startDate) {
  const parts = splitInstallments(totalCents, count);
  const groupId = base.groupId;
  return parts.map((amountCents, index) => ({
    ...base,
    id: `${base.id}-${index + 1}`,
    amountCents,
    date: addMonths(startDate, index),
    installmentIndex: index + 1,
    installmentCount: count,
    groupId,
    status: "committed",
    method: "credito",
    kind: "expense",
    description: count > 1 ? `${base.description || "Compra"} (${index + 1}/${count})` : base.description,
  }));
}

export function payRecurring(state, recurringId, date, method, id) {
  const recurring = state.recurring.find((item) => item.id === recurringId);
  if (!recurring) return { error: "Conta não encontrada." };
  const period = periodOf(date);
  if (state.movements.some((item) => item.recurringId === recurringId && item.periodKey === period)) {
    return { error: "Esta conta já foi paga neste mês." };
  }
  const stamp = new Date().toISOString();
  return {
    movement: {
      id,
      kind: "expense",
      status: "done",
      amountCents: recurring.amountCents,
      date,
      categoryId: recurring.categoryId,
      walletId: recurring.walletId || "wal-dinheiro",
      method: method || recurring.method || "pix",
      description: recurring.description,
      recurringId,
      periodKey: period,
      createdAt: stamp,
      updatedAt: stamp,
    },
  };
}

export function payDebt(state, debtId, amountCents, date, id) {
  const debt = state.debts.find((item) => item.id === debtId);
  if (!debt) return { error: "Dívida não encontrada." };
  if (amountCents <= 0) return { error: "Informe o valor do pagamento." };
  if (amountCents > debt.balanceCents) return { error: "O pagamento é maior que o saldo da dívida." };
  const stamp = new Date().toISOString();
  const movement = {
    id,
    kind: "debt",
    status: "done",
    amountCents,
    date,
    walletId: "wal-dinheiro",
    debtId,
    description: `Pagamento para ${debt.creditor}`,
    createdAt: stamp,
    updatedAt: stamp,
  };
  const next = {
    ...debt,
    balanceCents: debt.balanceCents - amountCents,
    remaining: Math.max(0, debt.remaining - (amountCents >= debt.installmentCents ? 1 : 0)),
  };
  return { movement, debt: next };
}

export function settleCommitments(state, ids, date, movementId) {
  const items = state.movements.filter((item) => ids.includes(item.id) && item.status === "committed");
  if (items.length === 0) return { error: "Nenhuma parcela em aberto." };
  if (items.some((item) => item.settledBy)) return { error: "Uma destas parcelas já foi paga." };
  const amountCents = items.reduce((sum, item) => sum + item.amountCents, 0);
  const stamp = new Date().toISOString();
  return {
    movement: {
      id: movementId,
      kind: "settlement",
      status: "done",
      amountCents,
      date,
      walletId: "wal-dinheiro",
      method: "pix",
      description: "Pagamento da fatura",
      settles: items.map((item) => item.id),
      createdAt: stamp,
      updatedAt: stamp,
    },
    settledIds: items.map((item) => item.id),
  };
}

export function simulatePurchase(state, today, input) {
  const count = Math.max(1, input.installments || 1);
  const parts = splitInstallments(input.amountCents, count);
  const first = input.method === "credito" ? parts[0] : input.amountCents;
  const cashWallet = walletByKind(state, "dinheiro");
  const cash = cashWallet ? balanceUntil(state.movements, cashWallet.id, today) : 0;
  const usesCash = input.method !== "credito" && input.method !== "vale";
  const nextCash = usesCash ? cash - input.amountCents : cash;
  const before = dailyAllowance(state, today);
  const category = categoryOf(state, input.categoryId);
  const spent = categoryUsage(state, periodOf(today), today).get(input.categoryId) || 0;
  const added = input.method === "credito" ? first : input.amountCents;
  const afterSpent = spent + added;
  const plan = category?.plannedCents || 0;
  const goalLeftBefore = before.savingsLeft;
  const dailyAfter = usesCash ? Math.floor((before.free - input.amountCents) / before.days) : Math.floor((before.free - (input.method === "credito" ? first : 0)) / before.days);
  const overCategory = plan > 0 && afterSpent > plan;
  const breaksGoal = usesCash && input.amountCents > Math.max(0, before.free - goalLeftBefore) && goalLeftBefore > 0;
  let grade = "cabe";
  if (nextCash < 0 || dailyAfter < 0 || overCategory) grade = "nao";
  else if ((plan > 0 && afterSpent / plan >= 0.8) || breaksGoal || (before.recommended > 0 && dailyAfter < before.recommended * 0.7)) grade = "atencao";
  return {
    amountCents: input.amountCents,
    first,
    count,
    nextCash,
    days: before.days,
    dailyBefore: before.recommended,
    dailyAfter: Math.max(0, dailyAfter),
    deficit: dailyAfter < 0 ? -Math.floor((usesCash ? before.free - input.amountCents : before.free - first) ) : 0,
    grade,
    overCategory,
    categoryName: category?.name || "esta categoria",
  };
}

export function dueAlerts(state, today) {
  const period = periodOf(today);
  const alerts = [];
  for (const item of forecasts(state, period)) {
    if (item.paid) continue;
    const { day } = splitISO(today);
    const due = splitISO(item.date).day;
    let when = "";
    if (due < day) when = "Conta em atraso";
    else if (due === day) when = "Vence hoje";
    else if (due === day + 1) when = "Vence amanhã";
    else if (due <= day + 3) when = "Vence em três dias";
    if (when) alerts.push({ when, name: item.recurring.description, date: item.date, recurringId: item.recurring.id, amountCents: item.recurring.amountCents });
  }
  return alerts;
}

export function advice(state, today) {
  const numbers = totals(state, periodOf(today), today);
  const daily = dailyAllowance(state, today);
  const bars = budgetBars(state, periodOf(today), today);
  const messages = [];
  if (numbers.received > 0 && numbers.spent > numbers.received) {
    messages.push({ tone: "critico", text: "Você está gastando mais do que recebe. Evite novas despesas não essenciais." });
  } else if (daily.deficit > 0 || daily.free < 0) {
    messages.push({
      tone: "atencao",
      text: numbers.spent > 0
        ? "Cuidado! Mantendo esse ritmo de gastos, você poderá terminar o mês sem dinheiro."
        : "O dinheiro que você tem hoje não cobre as contas que ainda vão vencer e a reserva. Evite um gasto novo até receber.",
    });
  } else if (numbers.spent > 0 && bars.every((item) => item.overCents === 0)) {
    messages.push({ tone: "positivo", text: "Parabéns! Você está mantendo seus gastos dentro do planejado." });
  }
  const unpaidRent = forecasts(state, periodOf(today)).find((item) => !item.paid && item.recurring.categoryId === "cat-aluguel");
  if (unpaidRent) {
    messages.push({ tone: "compromisso", text: "Você ainda precisa reservar o aluguel." });
  }
  const gas = bars.find((item) => item.category.id === "cat-gasolina");
  if (gas && gas.plan > gas.spent && gas.spent > 0 && splitISO(today).day >= 20) {
    messages.push({ tone: "economia", text: "Você conseguiu gastar menos com gasolina neste mês. Continue assim!" });
  }
  if (messages.length === 0) {
    messages.push({ tone: "neutro", text: "Registre o que entrar e o que sair. Assim o aplicativo consegue orientar o resto do mês." });
  }
  return messages.slice(0, 4);
}

export function health(state, today) {
  const tracked = state.movements.filter((item) => item.kind === "income" || item.kind === "expense");
  if (tracked.length < 3) {
    return {
      ready: false,
      text: "Registre mais alguns dias para ver este número. Deixar de anotar um gasto não melhora a nota.",
    };
  }
  const period = periodOf(today);
  const cash = balanceUntil(state.movements, walletByKind(state, "dinheiro")?.id, today);
  const bars = budgetBars(state, period, today);
  const over = bars.filter((item) => item.overCents > 0).length;
  const debt = state.debts.reduce((sum, item) => sum + item.installmentCents, 0);
  const income = Math.max(1, totals(state, period, today).received || totals(state, period, today).plannedIn);
  let score = 0;
  const parts = [];
  if (cash >= 0) {
    score += 25;
    parts.push("Saldo de dinheiro não está negativo.");
  } else parts.push("O dinheiro livre está negativo.");
  if (over === 0) {
    score += 25;
    parts.push("Nenhuma categoria passou do limite.");
  } else parts.push(`${over} categoria(s) passaram do limite.`);
  if (debt === 0 || debt / income <= 0.3) {
    score += 25;
    parts.push("As parcelas cabem em até 30% da renda considerada.");
  } else parts.push("As parcelas passam de 30% da renda considerada.");
  const reserved = reservedThisMonth(state, period, today);
  if (reserved > 0 || (state.goals[0] && state.goals[0].savedCents > 0)) {
    score += 25;
    parts.push("Há dinheiro separado na reserva.");
  } else parts.push("Ainda não houve reserva neste mês.");
  return { ready: true, score, parts };
}

export function smallExpenses(state, period, today, thresholdCents) {
  const rows = movementsIn(state, period, today, { includeFutureInMonth: true })
    .filter((item) => item.kind === "expense" && item.amountCents <= thresholdCents && item.status !== "void");
  const groups = new Map();
  for (const item of rows) {
    const key = item.tag || categoryOf(state, item.categoryId)?.name || "Outros";
    const current = groups.get(key) || { name: key, total: 0, count: 0 };
    current.total += item.amountCents;
    current.count += 1;
    groups.set(key, current);
  }
  const list = [...groups.values()].sort((a, b) => b.total - a.total);
  const total = list.reduce((sum, item) => sum + item.total, 0);
  const income = Math.max(0, totals(state, period, today).plannedIn);
  return { list, total, share: income > 0 ? total / income : 0, thresholdCents };
}

export function monthReport(state, period, today) {
  const numbers = totals(state, period, today);
  const bounds = periodBounds(period, today);
  const cashId = walletByKind(state, "dinheiro")?.id;
  const opening = cashId ? balanceUntil(state.movements, cashId, addDaysSafe(`${period}-01`, -1)) : 0;
  const closing = cashId ? balanceUntil(state.movements, cashId, bounds.end < today ? bounds.end : bounds.until) : 0;
  const bars = budgetBars(state, period, today).filter((item) => item.overCents > 0);
  const reserved = reservedThisMonth(state, period, today);
  const previous = shiftPeriodLocal(period, -1);
  const prev = totals(state, previous, lastDay(previous));
  const leaks = smallExpenses(state, period, bounds.when === "past" ? bounds.end : today, state.settings.smallExpenseCents || 4000);
  return {
    period,
    plannedIn: numbers.plannedIn,
    received: numbers.received,
    plannedOut: numbers.plannedOut,
    spent: numbers.spent,
    opening,
    closing,
    debts: state.debts.reduce((sum, item) => sum + item.balanceCents, 0),
    saved: reserved,
    over: bars.map((item) => ({ name: item.category.name, overCents: item.overCents })),
    opportunity: leaks.list[0] || null,
    previousSpent: prev.spent,
    previousReceived: prev.received,
  };
}

function shiftPeriodLocal(period, delta) {
  const [year, month] = period.split("-").map(Number);
  const base = year * 12 + (month - 1) + delta;
  const y = Math.floor(base / 12);
  const m = String((base % 12) + 1).padStart(2, "0");
  return `${y}-${m}`;
}

export function goalProjection(goal) {
  const monthly = goal.monthlyCents || 0;
  return [3, 6, 12].map((months) => ({ months, cents: monthly * months }));
}

export function lineSeries(state, period, today) {
  const cashId = walletByKind(state, "dinheiro")?.id;
  if (!cashId) return [];
  const bounds = periodBounds(period, today);
  const last = bounds.when === "future" ? bounds.start : (bounds.when === "past" ? bounds.end : today);
  const [year, month] = period.split("-").map(Number);
  const points = [];
  for (let day = 1; day <= splitISO(last).day; day += 1) {
    const iso = clampDay(year, month, day);
    points.push({ date: iso, balance: balanceUntil(state.movements, cashId, iso) });
  }
  return points;
}

export function achievementCandidates(state, today) {
  const days = new Set(state.movements.filter((item) => item.kind === "income" || item.kind === "expense").map((item) => item.date));
  const have = new Set(state.achievements.map((item) => item.id));
  const checks = [
    ["primeiro", state.movements.some((item) => item.kind === "income" || item.kind === "expense")],
    ["sete", days.size >= 7],
    ["reserva", (state.goals[0]?.savedCents || 0) >= (state.goals[0]?.monthlyCents || 30000)],
    ["mes", state.closes.some((item) => item.over === 0 && item.spent > 0)],
    ["divida", state.debts.some((item) => item.balanceCents === 0 && item.originalCents > 0)],
  ];
  return checks.filter(([id, ok]) => ok && !have.has(id)).map(([id]) => id);
}

export const ACHIEVEMENT_COPY = {
  primeiro: "Primeiro lançamento realizado.",
  sete: "Sete dias acompanhando suas finanças.",
  reserva: "Primeira meta de economia atingida.",
  mes: "Primeiro mês sem ultrapassar o orçamento.",
  divida: "Primeira dívida quitada.",
};

export function debtLoad(state, period, today) {
  const income = Math.max(0, totals(state, period, today).received || expectedCashIncome(state, period, today));
  const month = state.debts.reduce((sum, item) => sum + (item.balanceCents > 0 ? item.installmentCents : 0), 0);
  return { month, income, share: income > 0 ? month / income : 0 };
}

export function plannedResult(state) {
  const inn = state.categories.filter((item) => item.direction === "in").reduce((sum, item) => sum + item.plannedCents, 0);
  const out = state.categories.filter((item) => item.direction === "out").reduce((sum, item) => sum + item.plannedCents, 0);
  return { inn, out, result: inn - out };
}

export function applySettlement(state, settlement) {
  const next = state.movements.map((item) => (
    settlement.settles?.includes(item.id) ? { ...item, settledBy: settlement.id, status: "settled" } : item
  ));
  return [...next, settlement];
}
