/** Previsões iniciais. Não são lançamentos realizados. */

export const INCOME_SEED = [
  { id: "cat-comissao", name: "Comissão", plannedCents: 100_000, fixed: false, walletKind: "dinheiro", expectedDay: 30 },
  { id: "cat-vale-salario", name: "Vale salarial", plannedCents: 50_000, fixed: true, walletKind: "dinheiro", expectedDay: 20 },
  { id: "cat-extras", name: "Extras", plannedCents: 110_000, fixed: false, walletKind: "dinheiro", expectedDay: null },
  { id: "cat-vale-alimentacao", name: "Vale-alimentação", plannedCents: 28_000, fixed: true, walletKind: "vale", expectedDay: 1 },
  { id: "cat-salario", name: "Salário", plannedCents: 40_000, fixed: true, walletKind: "dinheiro", expectedDay: 5 },
  { id: "cat-outras-receitas", name: "Outras receitas", plannedCents: 0, fixed: false, walletKind: "dinheiro", expectedDay: null },
];

export const EXPENSE_SEED = [
  { id: "cat-aluguel", name: "Aluguel", plannedCents: 100_000, fixed: true, dueDay: 10 },
  { id: "cat-internet", name: "Internet", plannedCents: 11_000, fixed: true, dueDay: 15 },
  { id: "cat-energia", name: "Energia elétrica", plannedCents: 12_000, fixed: true, dueDay: 12 },
  { id: "cat-gasolina", name: "Gasolina", plannedCents: 30_000, fixed: false },
  { id: "cat-alimentacao", name: "Alimentação", plannedCents: 30_000, fixed: false },
  { id: "cat-outros", name: "Outros gastos", plannedCents: 30_000, fixed: false },
  { id: "cat-filha", name: "Despesas com filha", plannedCents: 20_000, fixed: false },
  { id: "cat-casa", name: "Gastos em casa", plannedCents: 20_000, fixed: false },
];

export const SHORTCUTS = [
  { tag: "Gasolina", categoryId: "cat-gasolina" },
  { tag: "Supermercado", categoryId: "cat-alimentacao" },
  { tag: "Padaria", categoryId: "cat-alimentacao" },
  { tag: "Lanches", categoryId: "cat-alimentacao" },
  { tag: "Farmácia", categoryId: "cat-outros" },
  { tag: "Delivery", categoryId: "cat-alimentacao" },
  { tag: "Compras pessoais", categoryId: "cat-outros" },
  { tag: "Despesas com filha", categoryId: "cat-filha" },
];

/** Vale-alimentação não paga conta de casa, energia, internet nem combustível. */
export const VALE_BLOCKED = new Set(["cat-aluguel", "cat-internet", "cat-energia", "cat-gasolina"]);

export const METHODS = [
  { id: "dinheiro", name: "Dinheiro" },
  { id: "pix", name: "PIX" },
  { id: "debito", name: "Cartão de débito" },
  { id: "credito", name: "Cartão de crédito" },
  { id: "vale", name: "Vale-alimentação" },
  { id: "outros", name: "Outros" },
];

export function plannedIncomeCents(incomes = INCOME_SEED) {
  return incomes.reduce((sum, item) => sum + item.plannedCents, 0);
}

export function plannedExpenseCents(expenses = EXPENSE_SEED) {
  return expenses.reduce((sum, item) => sum + item.plannedCents, 0);
}

export function emptyModel() {
  return {
    wallets: [],
    categories: [],
    recurring: [],
    movements: [],
    debts: [],
    goals: [],
    achievements: [],
    closes: [],
    settings: {
      userName: "",
      onboarded: false,
      salaryIsNet: true,
      smallExpenseCents: 4_000,
      monthlyGoalCents: 30_000,
    },
  };
}

export function walletIdFor(kind) {
  if (kind === "vale") return "wal-vale";
  if (kind === "reserva") return "wal-reserva";
  return "wal-dinheiro";
}

export function buildRealSeed({ userName, salaryIsNet, salaryCents, advanceCents, cashCents, valeCents, today }) {
  const model = emptyModel();
  model.settings.userName = userName.trim() || "você";
  model.settings.onboarded = true;
  model.settings.salaryIsNet = salaryIsNet;

  model.wallets = [
    { id: "wal-dinheiro", name: "Dinheiro disponível", kind: "dinheiro", restricted: false },
    { id: "wal-vale", name: "Vale-alimentação", kind: "vale", restricted: true },
    { id: "wal-reserva", name: "Reserva", kind: "reserva", restricted: true },
  ];

  const incomes = INCOME_SEED.map((item) => ({ ...item, direction: "in" }));
  if (!salaryIsNet) {
    const salary = incomes.find((item) => item.id === "cat-salario");
    const advance = incomes.find((item) => item.id === "cat-vale-salario");
    salary.plannedCents = salaryCents ?? salary.plannedCents;
    advance.plannedCents = advanceCents ?? 0;
  }
  const expenses = EXPENSE_SEED.map((item) => ({ ...item, direction: "out" }));
  model.categories = [...incomes, ...expenses];

  model.recurring = expenses.filter((item) => item.fixed).map((item) => ({
    id: `rec-${item.id}`,
    description: item.name,
    categoryId: item.id,
    amountCents: item.plannedCents,
    dueDay: item.dueDay,
    frequency: "monthly",
    fixed: true,
    active: true,
    walletId: "wal-dinheiro",
    method: "pix",
  }));

  model.goals = [{
    id: "goal-reserva",
    name: "Reserva de emergência",
    monthlyCents: 30_000,
    targetCents: 360_000,
    savedCents: 0,
    kind: "emergencia",
  }];

  const stamp = new Date().toISOString();
  if (cashCents > 0) {
    model.movements.push({
      id: "mov-abertura-dinheiro",
      kind: "opening",
      amountCents: cashCents,
      date: today,
      walletId: "wal-dinheiro",
      status: "done",
      description: "Saldo inicial",
      createdAt: stamp,
      updatedAt: stamp,
    });
  }
  if (valeCents > 0) {
    model.movements.push({
      id: "mov-abertura-vale",
      kind: "opening",
      amountCents: valeCents,
      date: today,
      walletId: "wal-vale",
      status: "done",
      description: "Saldo inicial do vale",
      createdAt: stamp,
      updatedAt: stamp,
    });
  }
  return model;
}

export function buildDemo(today) {
  const model = buildRealSeed({
    userName: "Demonstração",
    salaryIsNet: true,
    cashCents: 80_000,
    valeCents: 28_000,
    today: `${today.slice(0, 7)}-01`,
  });
  model.settings.demo = true;
  const period = today.slice(0, 7);
  const stamp = "2026-12-01T12:00:00.000Z";
  const add = (movement) => model.movements.push({ status: "done", createdAt: stamp, updatedAt: stamp, ...movement });

  add({
    id: "demo-salario",
    kind: "income",
    amountCents: 40_000,
    date: `${period}-05`,
    categoryId: "cat-salario",
    walletId: "wal-dinheiro",
    description: "Salário do exemplo",
  });
  add({
    id: "demo-padaria",
    kind: "expense",
    amountCents: 1_500,
    date: `${period}-02`,
    categoryId: "cat-alimentacao",
    walletId: "wal-dinheiro",
    method: "pix",
    tag: "Padaria",
    description: "Pão e café",
  });
  add({
    id: "demo-lanche",
    kind: "expense",
    amountCents: 2_200,
    date: `${period}-03`,
    categoryId: "cat-alimentacao",
    walletId: "wal-dinheiro",
    method: "pix",
    tag: "Lanches",
    description: "Lanche da tarde",
  });
  add({
    id: "demo-delivery",
    kind: "expense",
    amountCents: 3_500,
    date: `${period}-04`,
    categoryId: "cat-alimentacao",
    walletId: "wal-dinheiro",
    method: "pix",
    tag: "Delivery",
    description: "Jantar pedido",
  });
  add({
    id: "demo-mercado",
    kind: "expense",
    amountCents: 8_600,
    date: `${period}-02`,
    categoryId: "cat-alimentacao",
    walletId: "wal-vale",
    method: "vale",
    tag: "Supermercado",
    description: "Compras do mês no exemplo",
  });
  add({
    id: "demo-gasolina",
    kind: "expense",
    amountCents: 8_000,
    date: `${period}-03`,
    categoryId: "cat-gasolina",
    walletId: "wal-dinheiro",
    method: "debito",
    tag: "Gasolina",
    description: "Tanque do exemplo",
  });
  add({
    id: "demo-filha",
    kind: "expense",
    amountCents: 4_000,
    date: `${period}-04`,
    categoryId: "cat-filha",
    walletId: "wal-dinheiro",
    method: "pix",
    tag: "Despesas com filha",
    description: "Material escolar do exemplo",
  });
  add({
    id: "demo-reserva",
    kind: "reserve",
    amountCents: 10_000,
    date: `${period}-05`,
    fromWalletId: "wal-dinheiro",
    toWalletId: "wal-reserva",
    goalId: "goal-reserva",
    description: "Guardei para a reserva",
  });
  model.goals[0].savedCents = 10_000;
  model.debts.push({
    id: "demo-divida",
    creditor: "Loja do exemplo",
    originalCents: 30_000,
    balanceCents: 20_000,
    installmentCents: 10_000,
    remaining: 2,
    dueDay: 18,
    interestBps: 0,
    note: "Dívida fictícia para conhecer a tela.",
  });
  return model;
}
