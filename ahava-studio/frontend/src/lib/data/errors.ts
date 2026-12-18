export type PersistKind =
  "duplicate" | "forbidden" | "no-rows" | "in-use" | "invalid" | "network" | "stale" | "unknown";

export class PersistError extends Error {
  readonly kind: PersistKind;
  constructor(kind: PersistKind, message: string) {
    super(message);
    this.name = "PersistError";
    this.kind = kind;
  }
}

type DbError = { code?: string; message?: string };

const NO_ROWS =
  "Nada foi salvo. O registro não existe mais ou você não tem permissão para alterá-lo.";

/** Turns a Supabase error into a message the user can act on. Raw database text is never shown. */
export function toPersistError(error: DbError, duplicateMessage?: string): PersistError {
  switch (error.code) {
    case "23505":
      return new PersistError(
        "duplicate",
        duplicateMessage ?? "Já existe um registro com esses dados.",
      );
    case "42501":
      return new PersistError("forbidden", "Você não tem permissão para esta ação.");
    case "23503":
      return new PersistError(
        "in-use",
        "Não é possível excluir: há registros ligados a este item.",
      );
    case "23514":
    case "23502":
    case "22003":
    case "22P02":
      return new PersistError(
        "invalid",
        "O servidor recusou os dados informados. Confira os campos.",
      );
  }
  if (!error.code && /fetch|network/i.test(error.message ?? "")) {
    return new PersistError(
      "network",
      "Sem conexão com o servidor. Verifique a internet e tente novamente.",
    );
  }
  return new PersistError("unknown", "Não foi possível concluir. Tente novamente.");
}

/**
 * A write only counts as saved when the database returns the row it changed.
 * Row-level security hides rows instead of failing, so zero rows is a failure, not a success.
 */
export function requireRow<T>(
  result: { data: T[] | null; error: DbError | null },
  duplicateMessage?: string,
): T {
  if (result.error) throw toPersistError(result.error, duplicateMessage);
  const row = result.data?.[0];
  if (row === undefined) throw new PersistError("no-rows", NO_ROWS);
  return row;
}

export function errorText(error: unknown): string {
  return error instanceof PersistError
    ? error.message
    : "Não foi possível concluir. Tente novamente.";
}
