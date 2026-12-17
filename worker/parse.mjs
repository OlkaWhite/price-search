import Papa from "papaparse";
import * as XLSX from "xlsx";

// Based on the existing admin/uploads parser; CSV uses a string on Node.
export async function parseSourceFile(file, rule) {
  const ext = getFileExtension(file.name);

  if (ext === "csv") {
    const matrix = await parseCsvFile(await file.text());
    const parsed = matrixToObjects(matrix, rule);

    return {
      rows: parsed.rows,
      debug: {
        fileType: "csv",
        matrixRows: matrix.length,
        headerRowIndex: parsed.debug.headerRowIndex,
        dataStartIndex: parsed.debug.dataStartIndex,
        rawHeaderRow: parsed.debug.rawHeaderRow,
        normalizedHeaders: parsed.debug.normalizedHeaders
      }
    };
  }

  if (ext === "xlsx" || ext === "xls" || ext === "xlsm") {
    const arrayBuffer = await file.arrayBuffer();
    const workbook = XLSX.read(new Uint8Array(arrayBuffer), { type: "array" });

    const sheetNames = workbook.SheetNames || [];

    if (rule.sheet_name && !sheetNames.includes(rule.sheet_name)) {
      throw new Error(`Указанный лист не найден: ${rule.sheet_name}. Доступные: ${sheetNames.join(" | ")}`);
    }
    const sheetName = rule.sheet_name || sheetNames[0];

    if (!sheetName) {
      throw new Error(`В Excel-файле не найден лист. Листы: ${sheetNames.join(" | ")}`);
    }

    const sheet = workbook.Sheets[sheetName];
    const matrix = XLSX.utils.sheet_to_json(sheet, {
      header: 1,
      raw: true,
      defval: "",
      blankrows: true
    });

    if (!matrix.length) {
      throw new Error(
        `Excel прочитан, но лист пустой. Листы: ${sheetNames.join(" | ")}. Выбран лист: ${sheetName}`
      );
    }

    const parsed = matrixToObjects(matrix, rule);

    return {
      rows: parsed.rows,
      debug: {
        fileType: ext,
        sheetNames,
        sheetName,
        matrixRows: matrix.length,
        headerRowIndex: parsed.debug.headerRowIndex,
        dataStartIndex: parsed.debug.dataStartIndex,
        rawHeaderRow: parsed.debug.rawHeaderRow,
        normalizedHeaders: parsed.debug.normalizedHeaders,
        maxColumns: parsed.debug.maxColumns
      }
    };
  }

  throw new Error("Поддерживаются только csv, xls, xlsx, xlsm.");
}

function matrixToObjects(matrix, rule) {
  const headerRowIndex = Math.max(0, Number(rule.header_row || 1) - 1);
  const dataStartIndex = Math.max(0, Number(rule.data_start_row || 2) - 1);

  const rawHeaderRow = matrix[headerRowIndex] || [];
  const headers = rawHeaderRow.map((cell) => String(cell ?? "").trim());

  const maxColumns = matrix.reduce((max, row) => {
    const len = Array.isArray(row) ? row.length : 0;
    return Math.max(max, len);
  }, 0);

  const rows = [];

  for (let i = dataStartIndex; i < matrix.length; i += 1) {
    const row = Array.isArray(matrix[i]) ? matrix[i] : [];
    const obj = {};

    for (let col = 0; col < maxColumns; col += 1) {
      obj[`__col_${col + 1}`] = row[col] ?? "";
    }

    for (let col = 0; col < headers.length; col += 1) {
      const header = String(headers[col] ?? "").trim();
      if (header) {
        obj[header] = row[col] ?? "";
      }
    }

    rows.push(obj);
  }

  return {
    rows,
    debug: {
      headerRowIndex: headerRowIndex + 1,
      dataStartIndex: dataStartIndex + 1,
      rawHeaderRow,
      normalizedHeaders: headers,
      maxColumns
    }
  };
}

function buildAliasMap(aliases) {
  const map = {
    pn: [],
    name: [],
    qty: [],
    brand: [],
    price: []
  };

  for (const item of aliases || []) {
    const field = String(item.field_name || "").trim();
    const sourceHeader = String(item.source_header || "").trim();

    if (!field || !sourceHeader) continue;
    if (!map[field]) map[field] = [];
    map[field].push(sourceHeader);
  }

  return map;
}

function normalizeHeaderName(value) {
  return String(value ?? "")
    .replace(/\u00A0/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function findColumnName(sourceRows, explicitName, aliasList = []) {
  const firstRow = sourceRows?.[0] || {};
  const availableHeaders = Object.keys(firstRow);

  const normalizedMap = new Map();
  for (const header of availableHeaders) {
    normalizedMap.set(normalizeHeaderName(header), header);
  }

  if (explicitName) {
    const found = normalizedMap.get(normalizeHeaderName(explicitName));
    if (found) return found;
  }

  for (const alias of aliasList) {
    const found = normalizedMap.get(normalizeHeaderName(alias));
    if (found) return found;
  }

  return null;
}

function resolveColumnKey(sourceRows, explicitName, aliasList = [], columnIndex = null) {
  const indexNumber = Number(columnIndex);

  if (Number.isFinite(indexNumber) && indexNumber > 0) {
    const key = `__col_${indexNumber}`;
    return Object.prototype.hasOwnProperty.call(sourceRows?.[0] || {}, key) ? key : null;
  }

  return findColumnName(sourceRows, explicitName, aliasList);
}

export function normalizeRowsByRule(sourceRows, rule, aliases) {
  if (!Array.isArray(sourceRows) || sourceRows.length === 0) {
    return [];
  }

  const aliasMap = buildAliasMap(aliases);

  const pnKey = resolveColumnKey(
    sourceRows,
    rule.pn_column,
    aliasMap.pn,
    rule.pn_column_index
  );

  const nameKey = resolveColumnKey(
    sourceRows,
    rule.name_column,
    aliasMap.name,
    rule.name_column_index
  );

  const qtyKey = resolveColumnKey(
    sourceRows,
    rule.qty_column,
    aliasMap.qty,
    rule.qty_column_index
  );

  const brandKey = resolveColumnKey(
    sourceRows,
    rule.brand_column,
    aliasMap.brand,
    rule.brand_column_index
  );

  const priceUsdKey = resolveColumnKey(
    sourceRows,
    rule.price_usd_column || (rule.price_currency === "usd" ? rule.price_column : null),
    [],
    null
  );

  const priceRubKey = resolveColumnKey(
    sourceRows,
    rule.price_rub_column || (rule.price_currency === "rub" ? rule.price_column : null),
    [],
    null
  );

  const availableHeaders = Object.keys(sourceRows?.[0] || {});

  if (!pnKey) {
    throw new Error(
      `Не найдена колонка артикула (pn). Ищу: "${rule.pn_column || ""}". Доступные заголовки: ${availableHeaders.join(" | ")}`
    );
  }

  if (!nameKey) {
    throw new Error(
      `Не найдена колонка наименования (name). Ищу: "${rule.name_column || ""}". Доступные заголовки: ${availableHeaders.join(" | ")}`
    );
  }

  if (!priceUsdKey && !priceRubKey) {
    throw new Error(
      `Не найдены колонки цены. Ищу USD: "${rule.price_usd_column || ""}", RUB: "${rule.price_rub_column || ""}". Доступные заголовки: ${availableHeaders.join(" | ")}`
    );
  }

  const skipQtyValues = Array.isArray(rule.skip_qty_values)
    ? rule.skip_qty_values.map((x) => String(x || "").trim().toLowerCase()).filter(Boolean)
    : [];

  return sourceRows
    .map((row) => {
      const pn = cleanValue(row[pnKey], rule.trim_values);
      const name = cleanValue(row[nameKey], rule.trim_values);
      const rawQty = qtyKey ? cleanValue(row[qtyKey], rule.trim_values) : "";

      let brand = "";
      if (rule.brand_mode === "fixed") {
        brand = cleanValue(rule.brand_fixed, true);
      } else if (rule.brand_mode === "column") {
        brand = brandKey ? cleanValue(row[brandKey], rule.trim_values) : "";
      }

      const qty =
        rule.qty_mode === "fixed"
          ? cleanValue(rule.qty_fixed, true)
          : normalizeQtyValue(rawQty, rule);

      const priceUsd = priceUsdKey
        ? normalizePriceValue(row[priceUsdKey], rule.trim_values, rule.replace_comma_in_price)
        : "";

      const priceRub = priceRubKey
        ? normalizePriceValue(row[priceRubKey], rule.trim_values, rule.replace_comma_in_price)
        : "";

      return {
        brand,
        pn,
        name,
        qty,
        price_rub: priceRub,
        price_usd: priceUsd
      };
    })
    .filter((row) => {
      if (rule.skip_empty_pn && !row.pn) {
        return false;
      }

      if (rule.skip_empty_qty && !String(row.qty || "").trim()) {
        return false;
      }

      if (rule.skip_empty_price) {
        const hasRub = String(row.price_rub || "").trim();
        const hasUsd = String(row.price_usd || "").trim();

        if (!hasRub && !hasUsd) {
          return false;
        }
      }

      const qtyLower = String(row.qty || "").trim().toLowerCase();
      if (skipQtyValues.includes(qtyLower)) {
        return false;
      }

      return true;
    });
}

function cleanValue(value, trim = true) {
  const s = String(value ?? "");
  return trim ? s.trim() : s;
}

function normalizeQtyValue(value, rule = {}) {
  let s = String(value ?? "").trim();

  if (!s) return "";

  const moreMatch = s.match(/^больше\s+(.+)$/i);
  if (moreMatch) {
    return `>${String(moreMatch[1] || "").trim()}`;
  }

  if (rule.qty_trim_zero_decimals) {
    const normalized = s.replace(",", ".");
    const num = Number(normalized);

    if (!Number.isNaN(num) && Number.isInteger(num)) {
      return String(num);
    }
  }

  return s;
}

function normalizePriceValue(value, trim = true, replaceComma = true) {
  if (value === null || value === undefined) return "";

  let s = String(value);

  if (trim) {
    s = s.trim();
  }

  if (!s) return "";

  s = s.replace(/\u00A0/g, "").replace(/\s+/g, "");
  s = s.replace(/\$/g, "").replace(/₽/g, "");

  if (s.includes(".") && s.includes(",")) {
    if (s.lastIndexOf(",") > s.lastIndexOf(".")) {
      s = s.replace(/\./g, "");
      s = s.replace(",", ".");
    } else {
      s = s.replace(/,/g, "");
    }
    return s;
  }

  if (replaceComma && s.includes(",")) {
    s = s.replace(",", ".");
    return s;
  }

  return s;
}

function getFileExtension(fileName = "") {
  const parts = String(fileName).toLowerCase().split(".");
  return parts.length > 1 ? parts.pop() : "";
}

function parseCsvFile(file) {
  return new Promise((resolve, reject) => {
    Papa.parse(file, {
      header: false,
      skipEmptyLines: false,
      worker: false,
      complete: (results) => {
        if (results.errors?.length) {
          reject(new Error(results.errors[0].message || "Ошибка чтения CSV."));
          return;
        }

        resolve(results.data || []);
      },
      error: (error) => {
        reject(error);
      }
    });
  });
}

