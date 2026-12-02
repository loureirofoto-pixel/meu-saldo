import { SCHEMA } from "./money.js";

const LISTS = ["wallets", "categories", "recurring", "movements", "debts", "goals", "achievements", "closes"];

export function exportPayload(model, space, exportedAt) {
  return {
    schema: SCHEMA,
    app: "meu-saldo",
    exportedAt,
    space,
    settings: { ...model.settings },
    wallets: model.wallets,
    categories: model.categories,
    recurring: model.recurring,
    movements: model.movements,
    debts: model.debts,
    goals: model.goals,
    achievements: model.achievements,
    closes: model.closes,
  };
}

function uniqueIds(list, label, errors) {
  const seen = new Set();
  for (const item of list) {
    if (!item || typeof item.id !== "string" || !item.id) {
      errors.push(`${label} tem um registro sem identificador.`);
      continue;
    }
    if (seen.has(item.id)) errors.push(`${label} repete o identificador ${item.id}.`);
    seen.add(item.id);
  }
}

function centsOk(value) {
  return Number.isInteger(value);
}

export function validateBackup(data) {
  const errors = [];
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return { ok: false, errors: ["O arquivo não é um backup do Meu Saldo."] };
  }
  if (data.app !== "meu-saldo") errors.push("O arquivo não é um backup do Meu Saldo.");
  if (data.schema !== SCHEMA) errors.push("A versão deste backup não é compatível com o aplicativo.");
  if (!data.settings || typeof data.settings !== "object") errors.push("Faltam as configurações.");
  for (const key of LISTS) {
    if (!Array.isArray(data[key])) errors.push(`Falta a lista ${key}.`);
    else uniqueIds(data[key], key, errors);
  }
  if (Array.isArray(data.movements)) {
    for (const item of data.movements) {
      if (!centsOk(item.amountCents) || item.amountCents < 0) errors.push("Há um lançamento com valor inválido.");
      if (typeof item.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(item.date)) errors.push("Há um lançamento com data inválida.");
    }
  }
  if (Array.isArray(data.wallets) && !data.wallets.some((item) => item.kind === "dinheiro")) {
    errors.push("O backup não tem a carteira de dinheiro.");
  }
  return { ok: errors.length === 0, errors };
}

export function migrateBackup(data) {
  if (!data || data.schema !== SCHEMA) {
    throw new Error("Não há migração para esta versão.");
  }
  return {
    settings: { ...data.settings },
    wallets: data.wallets.map((item) => ({ ...item })),
    categories: data.categories.map((item) => ({ ...item })),
    recurring: data.recurring.map((item) => ({ ...item })),
    movements: data.movements.map((item) => ({ ...item })),
    debts: data.debts.map((item) => ({ ...item })),
    goals: data.goals.map((item) => ({ ...item })),
    achievements: data.achievements.map((item) => ({ ...item })),
    closes: data.closes.map((item) => ({ ...item })),
  };
}

export function statementCsv(lines) {
  const header = "data;descricao;categoria;credito;debito;saldo";
  const body = lines.map((line) => {
    const item = line.movement;
    const cells = [
      item.date,
      (item.description || item.tag || item.kind).replaceAll(";", ","),
      item.categoryId || "",
      line.credit ? (line.credit / 100).toFixed(2).replace(".", ",") : "",
      line.debit ? (line.debit / 100).toFixed(2).replace(".", ",") : "",
      (line.balance / 100).toFixed(2).replace(".", ","),
    ];
    return cells.join(";");
  });
  return [header, ...body].join("\n");
}
