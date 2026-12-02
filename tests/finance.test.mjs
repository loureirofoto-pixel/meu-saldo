import assert from "node:assert/strict";
import test from "node:test";
import { exportPayload, migrateBackup, validateBackup } from "../js/backup.js";
import {
  balanceUntil,
  budgetBars,
  dailyAllowance,
  effectOnWallet,
  payDebt,
  payRecurring,
  plannedResult,
  settleCommitments,
  simulatePurchase,
  splitInstallments,
  statementLines,
  totals,
} from "../js/finance.js";
import { daysRemaining, parseMoney } from "../js/money.js";
import { buildRealSeed, plannedExpenseCents, plannedIncomeCents } from "../js/seed.js";

function base() {
  return buildRealSeed({
    userName: "Ana",
    salaryIsNet: true,
    cashCents: 0,
    valeCents: 0,
    today: "2026-12-01",
  });
}

function move(partial) {
  return {
    status: "done",
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    description: "",
    ...partial,
  };
}

test("previsões iniciais somam e não são lançamentos", () => {
  assert.equal(plannedIncomeCents(), 328_000);
  assert.equal(plannedExpenseCents(), 253_000);
  assert.equal(plannedIncomeCents() - plannedExpenseCents(), 75_000);
  const state = base();
  const plan = plannedResult(state);
  assert.equal(plan.inn, 328_000);
  assert.equal(plan.out, 253_000);
  assert.equal(plan.result, 75_000);
  assert.equal(totals(state, "2026-12", "2026-12-02").received, 0);
  assert.equal(totals(state, "2026-12", "2026-12-02").spent, 0);
  assert.equal(balanceUntil(state.movements, "wal-dinheiro", "2026-12-02"), 0);
});

test("receita e despesa atualizam o saldo e a exclusão desfaz", () => {
  const state = base();
  state.movements.push(move({
    id: "r1", kind: "income", amountCents: 40_000, date: "2026-12-05",
    categoryId: "cat-salario", walletId: "wal-dinheiro",
  }));
  state.movements.push(move({
    id: "d1", kind: "expense", amountCents: 8_000, date: "2026-12-06",
    categoryId: "cat-gasolina", walletId: "wal-dinheiro", method: "pix",
  }));
  assert.equal(balanceUntil(state.movements, "wal-dinheiro", "2026-12-06"), 32_000);
  assert.equal(totals(state, "2026-12", "2026-12-06").received, 40_000);
  assert.equal(totals(state, "2026-12", "2026-12-06").spent, 8_000);
  const edited = state.movements.map((item) => item.id === "d1" ? { ...item, amountCents: 10_000 } : item);
  assert.equal(balanceUntil(edited, "wal-dinheiro", "2026-12-06"), 30_000);
  const removed = edited.filter((item) => item.id !== "d1");
  assert.equal(balanceUntil(removed, "wal-dinheiro", "2026-12-06"), 40_000);
});

test("orçamento estourado e conta fixa não assustam no começo do mês", () => {
  const state = base();
  state.movements.push(move({
    id: "g", kind: "expense", amountCents: 36_000, date: "2026-12-05",
    categoryId: "cat-gasolina", walletId: "wal-dinheiro",
  }));
  state.movements.push(move({
    id: "a", kind: "expense", amountCents: 100_000, date: "2026-12-02",
    categoryId: "cat-aluguel", walletId: "wal-dinheiro", recurringId: "rec-cat-aluguel", periodKey: "2026-12",
  }));
  const bars = budgetBars(state, "2026-12", "2026-12-05");
  const gas = bars.find((item) => item.category.id === "cat-gasolina");
  const rent = bars.find((item) => item.category.id === "cat-aluguel");
  assert.equal(gas.tone, "estouro");
  assert.equal(gas.overCents, 6_000);
  assert.equal(rent.tone, "fixa");
  assert.equal(rent.early, false);
});

test("limite do dia reserva contas, meta e não usa receita futura", () => {
  const state = base();
  state.movements.push(move({
    id: "ab", kind: "opening", amountCents: 200_000, date: "2026-12-01", walletId: "wal-dinheiro",
  }));
  const day = dailyAllowance(state, "2026-12-02");
  assert.ok(day.essentials >= 123_000);
  assert.equal(day.savingsLeft, 30_000);
  assert.equal(day.recommended, Math.floor((day.cash - day.reserved) / day.days) > 0 ? Math.floor((day.cash - day.reserved) / day.days) : 0);
  assert.ok(day.estimateFree > day.free);
  const tight = base();
  tight.movements.push(move({
    id: "pouco", kind: "opening", amountCents: 10_000, date: "2026-12-01", walletId: "wal-dinheiro",
  }));
  const short = dailyAllowance(tight, "2026-12-02");
  assert.equal(short.recommended, 0);
  assert.ok(short.deficit > 0);
  assert.equal(daysRemaining("2026-12-31"), 1);
  const last = dailyAllowance(state, "2026-12-31");
  assert.equal(last.days, 1);
});

test("saldo passa para o mês seguinte, inclusive negativo", () => {
  const state = base();
  state.movements.push(move({
    id: "n", kind: "expense", amountCents: 5_000, date: "2026-11-20",
    categoryId: "cat-outros", walletId: "wal-dinheiro",
  }));
  const november = statementLines(state, { period: "2026-11", scope: "month" });
  assert.equal(november.closing, -5_000);
  const december = statementLines(state, { period: "2026-12", scope: "month" });
  assert.equal(december.opening, -5_000);
  assert.equal(balanceUntil(state.movements, "wal-dinheiro", "2026-12-15"), -5_000);
});

test("vale-alimentação não vira dinheiro livre", () => {
  const state = base();
  state.movements.push(move({
    id: "v", kind: "income", amountCents: 28_000, date: "2026-12-01",
    categoryId: "cat-vale-alimentacao", walletId: "wal-vale",
  }));
  state.movements.push(move({
    id: "m", kind: "expense", amountCents: 8_000, date: "2026-12-02",
    categoryId: "cat-alimentacao", walletId: "wal-vale", method: "vale",
  }));
  assert.equal(balanceUntil(state.movements, "wal-dinheiro", "2026-12-02"), 0);
  assert.equal(balanceUntil(state.movements, "wal-vale", "2026-12-02"), 20_000);
  assert.equal(effectOnWallet(state.movements[1], "wal-dinheiro"), 0);
});

test("parcela de cartão não duplica despesa quando a fatura é paga", () => {
  const state = base();
  const parts = splitInstallments(10_000, 3);
  assert.deepEqual(parts, [3334, 3333, 3333]);
  state.movements.push(move({
    id: "c1", kind: "expense", status: "committed", amountCents: 3334, date: "2026-12-02",
    categoryId: "cat-outros", method: "credito", groupId: "g", installmentIndex: 1, installmentCount: 3,
  }));
  assert.equal(balanceUntil(state.movements, "wal-dinheiro", "2026-12-02"), 0);
  assert.equal(totals(state, "2026-12", "2026-12-02").spent, 3334);
  const settlement = settleCommitments(state, ["c1"], "2026-12-20", "fat");
  state.movements = state.movements.map((item) => (
    item.id === "c1" ? { ...item, status: "settled", settledBy: "fat" } : item
  ));
  state.movements.push(settlement.movement);
  assert.equal(balanceUntil(state.movements, "wal-dinheiro", "2026-12-20"), -3334);
  assert.equal(totals(state, "2026-12", "2026-12-20").spent, 3334);
});

test("conta recorrente não pode ser paga duas vezes no mês", () => {
  const state = base();
  const first = payRecurring(state, "rec-cat-aluguel", "2026-12-10", "pix", "p1");
  assert.equal(first.error, undefined);
  state.movements.push(first.movement);
  const second = payRecurring(state, "rec-cat-aluguel", "2026-12-11", "pix", "p2");
  assert.match(second.error, /já foi paga/);
});

test("pagamento de dívida não entra como gasto de consumo", () => {
  const state = base();
  state.debts.push({
    id: "div", creditor: "Loja", originalCents: 20_000, balanceCents: 20_000,
    installmentCents: 10_000, remaining: 2, dueDay: 10, interestBps: 0,
  });
  const paid = payDebt(state, "div", 10_000, "2026-12-10", "pg");
  state.movements.push(paid.movement);
  state.debts[0] = paid.debt;
  assert.equal(state.debts[0].balanceCents, 10_000);
  assert.equal(totals(state, "2026-12", "2026-12-10").spent, 0);
  assert.equal(balanceUntil(state.movements, "wal-dinheiro", "2026-12-10"), -10_000);
});

test("backup recusa arquivo inválido e a migração preserva lançamentos", () => {
  const state = base();
  state.movements.push(move({
    id: "r", kind: "income", amountCents: 100, date: "2026-12-01", walletId: "wal-dinheiro", categoryId: "cat-extras",
  }));
  const payload = exportPayload(state, "real", "2026-12-02T12:00:00.000Z");
  assert.equal(validateBackup(payload).ok, true);
  const migrated = migrateBackup(payload);
  assert.equal(migrated.movements.length, state.movements.length);
  assert.equal(validateBackup({ schema: 1 }).ok, false);
  assert.equal(validateBackup({ app: "outro", schema: 1 }).ok, false);
  const duplicated = exportPayload(state, "real", "2026-12-02T12:00:00.000Z");
  duplicated.movements.push({ ...duplicated.movements[0] });
  assert.equal(validateBackup(duplicated).ok, false);
});

test("simulação não recomenda compra que deixa o dinheiro negativo", () => {
  const tight = base();
  tight.movements.push(move({
    id: "ab", kind: "opening", amountCents: 5_000, date: "2026-12-01", walletId: "wal-dinheiro",
  }));
  const bad = simulatePurchase(tight, "2026-12-02", {
    amountCents: 15_000, categoryId: "cat-outros", method: "pix", installments: 1,
  });
  assert.equal(bad.grade, "nao");
  assert.equal(bad.nextCash, -10_000);

  const wide = base();
  wide.movements.push(move({
    id: "ab2", kind: "opening", amountCents: 500_000, date: "2026-12-01", walletId: "wal-dinheiro",
  }));
  const small = simulatePurchase(wide, "2026-12-02", {
    amountCents: 100, categoryId: "cat-outros", method: "pix", installments: 1,
  });
  assert.notEqual(small.grade, "nao");
});

test("leitura de valor brasileiro", () => {
  assert.equal(parseMoney("18,50"), 1850);
  assert.equal(parseMoney("R$ 1.234,56"), 123456);
  assert.equal(parseMoney("0", { allowZero: true }), 0);
  assert.equal(parseMoney("0"), null);
  assert.equal(parseMoney("abc"), null);
  assert.equal(daysRemaining("2026-12-31"), 1);
});
