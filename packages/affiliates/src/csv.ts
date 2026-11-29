/**
 * Leitor de CSV em streaming (RFC 4180): aspas, aspas duplicadas ("") e quebras de linha dentro de campos.
 * Recebe pedaços de texto e devolve um registro (array de campos) por vez, sem carregar o arquivo inteiro.
 */
export async function* parseCsv(chunks: AsyncIterable<string>, delimiter = ","): AsyncGenerator<string[]> {
  let field = "";
  let row: string[] = [];
  let inQuotes = false;
  let quotePending = false; // viu uma aspa dentro de campo entre aspas; decide no próximo caractere
  let first = true;

  for await (let chunk of chunks) {
    if (first) {
      chunk = chunk.replace(/^﻿/, ""); // BOM
      first = false;
    }
    for (let i = 0; i < chunk.length; i++) {
      const c = chunk[i]!;
      if (quotePending) {
        quotePending = false;
        if (c === '"') {
          field += '"';
          continue;
        }
        inQuotes = false; // era o fechamento; processa c normalmente abaixo
      }
      if (inQuotes) {
        if (c === '"') quotePending = true;
        else field += c;
        continue;
      }
      if (c === '"' && field === "") inQuotes = true;
      else if (c === delimiter) {
        row.push(field);
        field = "";
      } else if (c === "\n") {
        row.push(field.endsWith("\r") ? field.slice(0, -1) : field);
        field = "";
        if (row.length > 1 || row[0] !== "") yield row;
        row = [];
      } else field += c;
    }
  }
  if (quotePending) inQuotes = false;
  if (field !== "" || row.length) {
    row.push(field);
    yield row;
  }
}

/** Converte registros em objetos usando a primeira linha como cabeçalho. */
export async function* csvObjects(chunks: AsyncIterable<string>, delimiter = ","): AsyncGenerator<Record<string, string>> {
  let header: string[] | null = null;
  for await (const row of parseCsv(chunks, delimiter)) {
    if (!header) {
      header = row.map((h) => h.trim());
      continue;
    }
    const obj: Record<string, string> = {};
    for (let i = 0; i < header.length; i++) obj[header[i]!] = row[i] ?? "";
    yield obj;
  }
}
