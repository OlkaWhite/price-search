"use client";

import { useEffect, useMemo, useState } from "react";

const VAT = 1.2;

/* =========================================================
   ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ
========================================================= */

function parseNumber(value) {
  if (value === null || value === undefined) return 0;

  const cleaned = String(value)
    .replace(/\s/g, "")
    .replace(",", ".")
    .replace(/[^\d.-]/g, "");

  const number = Number(cleaned);

  return Number.isFinite(number) ? number : 0;
}

function formatMoney(value) {
  if (!Number.isFinite(value)) return "0,00";

  return new Intl.NumberFormat("ru-RU", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

function formatRate(value, digits = 4) {
  if (!Number.isFinite(value)) return "—";

  return new Intl.NumberFormat("ru-RU", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
}

/* =========================================================
   ГЛАВНАЯ СТРАНИЦА
========================================================= */

export default function CalculatorPage() {
  /* Курс USD → RUB */
  const [usdRubRate, setUsdRubRate] = useState(null);
  const [usdRubDate, setUsdRubDate] = useState("");
  const [rateLoading, setRateLoading] = useState(true);
  const [rateError, setRateError] = useState("");

  /* Курс RUB → BYN */
  const [rubBynInput, setRubBynInput] = useState("0,0365");

  /* Ввод цен */
  const [usdPriceInput, setUsdPriceInput] = useState("");
  const [rubPriceInput, setRubPriceInput] = useState("");
  const [zeroPriceInput, setZeroPriceInput] = useState("");
  const [invoiceInput, setInvoiceInput] = useState("");

  /* Скопировано в блоке счёта */
  const [copied, setCopied] = useState(false);

  /* =========================================================
     ЗАГРУЖАЕМ СОХРАНЕННЫЙ RUB → BYN
  ========================================================= */

  useEffect(() => {
    const savedRate = localStorage.getItem(
      "calculator_rub_byn_rate"
    );

    if (savedRate) {
      setRubBynInput(savedRate);
    }
  }, []);

  /* =========================================================
     КУРС USD → RUB
  ========================================================= */

  async function loadUsdRubRate() {
    try {
      setRateLoading(true);
      setRateError("");

      const response = await fetch("/api/admin/cbr-rate", {
        cache: "no-store",
      });

      if (!response.ok) {
        throw new Error("Не удалось получить курс ЦБ РФ");
      }

      const data = await response.json();

      if (!data?.rate) {
        throw new Error("Курс USD не получен");
      }

      setUsdRubRate(Number(data.rate));
      setUsdRubDate(data.date || "");
    } catch (error) {
      console.error(error);

      setRateError("Не удалось получить курс");
    } finally {
      setRateLoading(false);
    }
  }

  useEffect(() => {
    loadUsdRubRate();
  }, []);

  /* =========================================================
     ПАРСИНГ
  ========================================================= */

  const rubBynRate = parseNumber(rubBynInput);
  const usdPrice = parseNumber(usdPriceInput);
  const rubPrice = parseNumber(rubPriceInput);
  const zeroPrice = parseNumber(zeroPriceInput);
  const invoicePrice = parseNumber(invoiceInput);

  /* =========================================================
     RUB
  ========================================================= */

  const rubCalculation = useMemo(() => {
    if (!rubBynRate || !rubPrice) {
      return {
        baseWithVat: 0,
        baseWithoutVat: 0,

        tenWithVat: 0,
        tenWithoutVat: 0,

        thirteenWithVat: 0,
        thirteenWithoutVat: 0,

        twentyThreeWithVat: 0,
        twentyThreeWithoutVat: 0,
      };
    }

    const baseWithVat =
      rubPrice * rubBynRate * VAT;

    const baseWithoutVat =
      baseWithVat / VAT;

    const tenWithVat =
      (baseWithoutVat / 1.089) * VAT;

    const tenWithoutVat =
      tenWithVat / 1.22;

    const thirteenWithVat =
      (baseWithoutVat / 1.06) * VAT;

    const thirteenWithoutVat =
      thirteenWithVat / 1.22;

    const twentyThreeWithVat =
      baseWithoutVat * 1.03 * VAT;

    const twentyThreeWithoutVat =
      twentyThreeWithVat / VAT;

    return {
      baseWithVat,
      baseWithoutVat,

      tenWithVat,
      tenWithoutVat,

      thirteenWithVat,
      thirteenWithoutVat,

      twentyThreeWithVat,
      twentyThreeWithoutVat,
    };
  }, [rubPrice, rubBynRate]);

  /* =========================================================
     USD
  ========================================================= */

  const usdCalculation = useMemo(() => {
    if (
      !usdRubRate ||
      !rubBynRate ||
      !usdPrice
    ) {
      return {
        rubWithoutVat: 0,

        baseWithVat: 0,
        baseWithoutVat: 0,

        zeroWithVat: 0,
        zeroWithoutVat: 0,

        threeWithVat: 0,
        threeWithoutVat: 0,

        sixWithVat: 0,
        sixWithoutVat: 0,
      };
    }

    const rubWithoutVat =
      usdPrice * usdRubRate;

    const baseWithVat =
      usdPrice *
      usdRubRate *
      rubBynRate *
      VAT;

    const baseWithoutVat =
      baseWithVat / VAT;

    const zeroWithVat =
      usdPrice *
      usdRubRate *
      rubBynRate *
      VAT;

    const zeroWithoutVat =
      zeroWithVat / 1.22;

    const threeWithVat =
      baseWithoutVat * 1.03 * VAT;

    const threeWithoutVat =
      threeWithVat / VAT;

    const sixWithVat =
      baseWithoutVat * 1.06 * VAT;

    const sixWithoutVat =
      sixWithVat / VAT;

    return {
      rubWithoutVat,

      baseWithVat,
      baseWithoutVat,

      zeroWithVat,
      zeroWithoutVat,

      threeWithVat,
      threeWithoutVat,

      sixWithVat,
      sixWithoutVat,
    };
  }, [
    usdPrice,
    usdRubRate,
    rubBynRate,
  ]);

  /* =========================================================
     ЦЕНА В 0
  ========================================================= */

  const zeroCalculation = useMemo(() => {
    if (!rubBynRate || !zeroPrice) {
      return {
        baseWithVat: 0,
        baseWithoutVat: 0,

        tenWithVat: 0,
        tenWithoutVat: 0,

        thirteenWithVat: 0,
        thirteenWithoutVat: 0,

        fifteenWithVat: 0,
        fifteenWithoutVat: 0,
      };
    }

    const baseWithoutVat =
      zeroPrice * rubBynRate;

    const baseWithVat =
      baseWithoutVat * VAT;

    const tenWithoutVat =
      baseWithoutVat * 1.1;

    const tenWithVat =
      tenWithoutVat * VAT;

    const thirteenWithoutVat =
      baseWithoutVat * 1.13;

    const thirteenWithVat =
      thirteenWithoutVat * VAT;

    const fifteenWithoutVat =
      baseWithoutVat * 1.15;

    const fifteenWithVat =
      fifteenWithoutVat * VAT;

    return {
      baseWithVat,
      baseWithoutVat,

      tenWithVat,
      tenWithoutVat,

      thirteenWithVat,
      thirteenWithoutVat,

      fifteenWithVat,
      fifteenWithoutVat,
    };
  }, [
    zeroPrice,
    rubBynRate,
  ]);

  /* =========================================================
     СЧЁТ / BITRIX
  ========================================================= */

  const invoiceWithoutVat =
    invoicePrice > 0
      ? invoicePrice / VAT
      : 0;

  /* =========================================================
     СОХРАНИТЬ КУРС
  ========================================================= */

  function saveRubBynRate() {
    localStorage.setItem(
      "calculator_rub_byn_rate",
      rubBynInput
    );

    alert("Курс RUB → BYN сохранён");
  }

  /* =========================================================
     КОПИРОВАТЬ ДЛЯ BITRIX
  ========================================================= */

  async function copyInvoicePrice() {
    if (!invoiceWithoutVat) return;

    const value = invoiceWithoutVat
      .toFixed(2)
      .replace(".", ",");

    try {
      await navigator.clipboard.writeText(value);

      setCopied(true);

      setTimeout(() => {
        setCopied(false);
      }, 1500);
    } catch (error) {
      console.error(error);
    }
  }

  /* =========================================================
     UI
  ========================================================= */

  return (
    <div style={styles.page}>
      {/* HEADER */}

      <div style={styles.pageHeader}>
        <div>
          <h1 style={styles.title}>
            Калькулятор
          </h1>

          <div style={styles.subtitle}>
            Расчёт закупочной и конечной стоимости
          </div>
        </div>
      </div>

      {/* =====================================================
          КУРСЫ
      ===================================================== */}

      <section
        style={{
          ...styles.card,
          marginBottom: 12,
        }}
      >
        <div style={styles.sectionTitle}>
          Курсы валют
        </div>

        <div style={styles.ratesGrid}>
          {/* USD → RUB */}

          <div style={styles.rateBox}>
            <div style={styles.inputLabel}>
              USD → RUB
            </div>

            <div style={styles.rateRow}>
              <div style={styles.rateValue}>
                {rateLoading
                  ? "..."
                  : usdRubRate
                    ? formatRate(usdRubRate, 4)
                    : "—"}
              </div>

              <button
                type="button"
                onClick={loadUsdRubRate}
                style={styles.smallRefreshButton}
              >
                Обновить
              </button>
            </div>

            <div style={styles.rateMeta}>
              {rateError ? (
                <span
                  style={{
                    color: "var(--terminal-error)",
                  }}
                >
                  {rateError}
                </span>
              ) : (
                <>
                  ЦБ России
                  {usdRubDate
                    ? ` · ${usdRubDate}`
                    : ""}
                </>
              )}
            </div>
          </div>

          {/* RUB → BYN */}

          <div style={styles.rateBox}>
            <label style={styles.inputLabel}>
              RUB → BYN
            </label>

            <div style={styles.rateEditRow}>
              <input
                type="text"
                inputMode="decimal"
                value={rubBynInput}
                onChange={(e) =>
                  setRubBynInput(e.target.value)
                }
                style={styles.rateInput}
                placeholder="0,0365"
              />

              <button
                type="button"
                onClick={saveRubBynRate}
                style={styles.primaryButton}
              >
                Сохранить
              </button>
            </div>

            <div style={styles.rateMeta}>
              Устанавливается вручную
            </div>
          </div>
        </div>
      </section>

      {/* =====================================================
          СЕТКА 2 × 2
      ===================================================== */}

      <div
        className="calculator-grid"
        style={styles.calculatorsGrid}
      >
        {/* RUB */}

        <CalculatorCard
          title="Цена в российских рублях"
          inputLabel="Цена поставщика"
          inputValue={rubPriceInput}
          onInputChange={setRubPriceInput}
          suffix="RUB"
          rows={[
            {
              label: "Базовая",
              withVat:
                rubCalculation.baseWithVat,
              withoutVat:
                rubCalculation.baseWithoutVat,
            },
            {
              label: "Без НДС + 10%",
              withVat:
                rubCalculation.tenWithVat,
              withoutVat:
                rubCalculation.tenWithoutVat,
            },
            {
              label: "Без НДС +13%",
              withVat:
                rubCalculation.thirteenWithVat,
              withoutVat:
                rubCalculation.thirteenWithoutVat,
            },
            {
              label: "23%",
              withVat:
                rubCalculation.twentyThreeWithVat,
              withoutVat:
                rubCalculation.twentyThreeWithoutVat,
            },
          ]}
        />

        {/* USD */}

        <CalculatorCard
          title="Цена в долларах USD"
          inputLabel="Цена поставщика"
          inputValue={usdPriceInput}
          onInputChange={setUsdPriceInput}
          suffix="USD"
          extra={
            usdPrice > 0 &&
            usdRubRate ? (
              <>
                <div style={styles.inputLabel}>
                  Цена в RUB
                </div>

                <div style={styles.conversionInfo}>
                  {formatMoney(
                    usdCalculation.rubWithoutVat
                  )}{" "}
                  RUB
                </div>
              </>
            ) : null
          }
          rows={[
            {
              label: "Базовая",
              withVat:
                usdCalculation.baseWithVat,
              withoutVat:
                usdCalculation.baseWithoutVat,
            },
            {
              label: "0%",
              withVat:
                usdCalculation.zeroWithVat,
              withoutVat:
                usdCalculation.zeroWithoutVat,
            },
            {
              label: "3%",
              withVat:
                usdCalculation.threeWithVat,
              withoutVat:
                usdCalculation.threeWithoutVat,
            },
            {
              label: "6%",
              withVat:
                usdCalculation.sixWithVat,
              withoutVat:
                usdCalculation.sixWithoutVat,
            },
          ]}
        />

        {/* ЦЕНА В 0 */}

        <CalculatorCard
          title="Цена с нулевым НДС (прямой контракт)"
          inputLabel="Исходная цена"
          inputValue={zeroPriceInput}
          onInputChange={setZeroPriceInput}
          suffix=""
          rows={[
            {
              label: "Базовая",
              withVat:
                zeroCalculation.baseWithVat,
              withoutVat:
                zeroCalculation.baseWithoutVat,
            },
            {
              label: "10%",
              withVat:
                zeroCalculation.tenWithVat,
              withoutVat:
                zeroCalculation.tenWithoutVat,
            },
            {
              label: "13%",
              withVat:
                zeroCalculation.thirteenWithVat,
              withoutVat:
                zeroCalculation.thirteenWithoutVat,
            },
            {
              label: "15%",
              withVat:
                zeroCalculation.fifteenWithVat,
              withoutVat:
                zeroCalculation.fifteenWithoutVat,
            },
          ]}
        />

        {/* СЧЁТ */}

        <section style={styles.card}>
          <div style={styles.sectionTitle}>
            Счёт
          </div>

          <div style={styles.invoiceCompact}>
            <div>
              <label style={styles.inputLabel}>
                Цена с НДС, BYN
              </label>

              <input
                type="text"
                inputMode="decimal"
                value={invoiceInput}
                onChange={(e) =>
                  setInvoiceInput(e.target.value)
                }
                style={styles.largeInput}
                placeholder="0,00"
              />
            </div>

            <div>
              <div style={styles.inputLabel}>
                Цена без НДС для Bitrix
              </div>

              <div style={styles.bitrixBox}>
                <div style={styles.bitrixValue}>
                  {formatMoney(
                    invoiceWithoutVat
                  )}
                </div>

                <div style={styles.bitrixCurrency}>
                  BYN
                </div>

                <button
                  type="button"
                  onClick={copyInvoicePrice}
                  disabled={!invoiceWithoutVat}
                  style={{
                    ...styles.copyButton,
                    opacity:
                      invoiceWithoutVat
                        ? 1
                        : 0.45,
                  }}
                >
                  {copied
                    ? "Скопировано ✓"
                    : "Скопировать"}
                </button>
              </div>
            </div>

            <div style={styles.invoiceHint}>
              Вводишь итоговую цену счёта с НДС —
              получаешь цену без НДС для Bitrix.
            </div>
          </div>
        </section>
      </div>

      {/* АДАПТИВ */}

      <style jsx>{`
        @media (max-width: 1100px) {
          .calculator-grid {
            grid-template-columns: 1fr !important;
          }
        }
      `}</style>
    </div>
  );
}

/* =========================================================
   КАРТОЧКА РАСЧЁТА
========================================================= */

function CalculatorCard({
  title,
  inputLabel,
  inputValue,
  onInputChange,
  suffix,
  rows,
  extra,
}) {
  const [copiedRow, setCopiedRow] = useState(null);

  async function copyWithoutVat(value, rowKey) {
    if (!Number.isFinite(value) || value === 0) {
      return;
    }

    const text = value
      .toFixed(2)
      .replace(".", ",");

    try {
      await navigator.clipboard.writeText(text);

      setCopiedRow(rowKey);

      setTimeout(() => {
        setCopiedRow(null);
      }, 1500);
    } catch (error) {
      console.error(
        "Ошибка копирования:",
        error
      );
    }
  }

  return (
    <section style={styles.card}>
      <div style={styles.sectionTitle}>
        {title}
      </div>

      <div style={styles.inputArea}>
        <div style={{ minWidth: 0 }}>
          <label style={styles.inputLabel}>
            {inputLabel}
          </label>

          <div style={styles.inputWithSuffix}>
            <input
              type="text"
              inputMode="decimal"
              value={inputValue}
              onChange={(e) =>
                onInputChange(e.target.value)
              }
              style={styles.largeInput}
              placeholder="0,00"
            />

            {suffix ? (
              <div style={styles.inputSuffix}>
                {suffix}
              </div>
            ) : null}
          </div>
        </div>

        {extra ? (
          <div style={styles.extraBlock}>
            {extra}
          </div>
        ) : null}
      </div>

      <div style={styles.resultTable}>
        {/* HEADER */}

        <div style={styles.tableHeaderRow}>
          <div style={styles.tableHeaderLabel} />

          <div style={styles.withoutVatHeader}>
            Без НДС
          </div>

          <div style={styles.withVatHeader}>
            С НДС
          </div>
        </div>

        {/* ROWS */}

        {rows.map((row, index) => {
          const isBase =
            row.label === "Базовая";

          const rowKey =
            `${title}-${row.label}-${index}`;

          const isCopied =
            copiedRow === rowKey;

          return (
            <div
              key={rowKey}
              style={{
                ...styles.tableRow,
                ...(isBase
                  ? styles.baseRow
                  : {}),
              }}
            >
              <div
                style={{
                  ...styles.rowLabel,
                  ...(isBase
                    ? styles.baseRowLabel
                    : {}),
                }}
              >
                {row.label}
              </div>

              {/* БЕЗ НДС — КОПИРУЕТСЯ */}

              <div
                onClick={() =>
                  copyWithoutVat(
                    row.withoutVat,
                    rowKey
                  )
                }
                title="Нажмите, чтобы скопировать"
                style={{
                  ...styles.withoutVatCell,
                  ...styles.copyableCell,
                  ...(isBase
                    ? styles.baseRowValue
                    : {}),
                }}
              >
                <span>
                  {formatMoney(
                    row.withoutVat
                  )}
                </span>

                {isCopied ? (
                  <span
                    style={styles.copiedTooltip}
                  >
                    Скопировано ✓
                  </span>
                ) : null}
              </div>

              {/* С НДС */}

              <div
                style={{
                  ...styles.withVatCell,
                  ...(isBase
                    ? styles.baseRowValue
                    : {}),
                }}
              >
                {formatMoney(row.withVat)}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/* =========================================================
   СТИЛИ
========================================================= */

const styles = {
  page: {
    width: "100%",
    maxWidth: 1180,
    paddingBottom: 40,
  },

  pageHeader: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 14,
  },

  title: {
    fontSize: 27,
    lineHeight: 1.2,
    margin: 0,
    fontWeight: 800,
    color: "var(--terminal-text)",
  },

  subtitle: {
    fontSize: 13,
    color: "var(--terminal-muted)",
    marginTop: 4,
  },

  /* ОБЩАЯ КАРТОЧКА */

  card: {
    background: "var(--terminal-surface)",
    border: "1px solid var(--terminal-border)",
    borderRadius: 12,
    padding: 14,
    boxSizing: "border-box",
  },

  sectionTitle: {
    fontSize: 16,
    fontWeight: 750,
    marginBottom: 12,
    color: "var(--terminal-text)",
  },

  /* КУРСЫ */

  ratesGrid: {
    display: "grid",
    gridTemplateColumns:
      "repeat(2, minmax(0, 1fr))",
    gap: 12,
  },

  rateBox: {
    padding: 12,
    border: "1px solid var(--terminal-border)",
    borderRadius: 9,
    background: "var(--terminal-raised)",
  },

  inputLabel: {
    display: "block",
    fontSize: 12,
    fontWeight: 600,
    color: "var(--terminal-muted)",
    marginBottom: 5,
  },

  rateRow: {
    display: "flex",
    alignItems: "center",
    gap: 10,
  },

  rateValue: {
    fontSize: 22,
    fontWeight: 800,
    color: "var(--terminal-text)",
    lineHeight: 1.15,
    flex: 1,
  },

  rateEditRow: {
    display: "flex",
    alignItems: "center",
    gap: 8,
  },

  rateInput: {
    width: "100%",
    height: 38,
    padding: "0 11px",
    border: "1px solid var(--terminal-border)",
    borderRadius: 7,
    fontSize: 16,
    fontWeight: 700,
    outline: "none",
    boxSizing: "border-box",
    background: "var(--terminal-surface)",
  },

  rateMeta: {
    minHeight: 15,
    marginTop: 5,
    fontSize: 12,
    color: "var(--terminal-muted)",
  },

  primaryButton: {
    height: 38,
    border: "none",
    borderRadius: 7,
    background: "var(--terminal-accent)",
    color: "var(--terminal-accent-text)",
    padding: "0 13px",
    cursor: "pointer",
    fontSize: 12,
    fontWeight: 600,
    whiteSpace: "nowrap",
  },

  smallRefreshButton: {
    border: "1px solid var(--terminal-border)",
    borderRadius: 7,
    background: "var(--terminal-surface)",
    color: "var(--terminal-text)",
    padding: "6px 10px",
    cursor: "pointer",
    fontSize: 12,
    fontWeight: 600,
  },

  /* GRID */

  calculatorsGrid: {
    display: "grid",
    gridTemplateColumns:
      "repeat(2, minmax(0, 1fr))",
    gap: 12,
    alignItems: "stretch",
  },

  /* INPUT */

  inputArea: {
    display: "grid",
    gridTemplateColumns:
      "minmax(0, 1fr) minmax(0, 1fr)",
    alignItems: "end",
    gap: 9,
    marginBottom: 12,
  },

  inputWithSuffix: {
    display: "flex",
    alignItems: "center",
    gap: 5,
  },

  largeInput: {
    width: "100%",
    height: 38,
    border: "1px solid var(--terminal-border)",
    borderRadius: 7,
    padding: "0 11px",
    boxSizing: "border-box",
    fontSize: 16,
    fontWeight: 700,
    outline: "none",
    background: "var(--terminal-surface)",
    minWidth: 0,
  },

  inputSuffix: {
    minWidth: 34,
    fontSize: 12,
    fontWeight: 700,
    color: "var(--terminal-muted)",
  },

  extraBlock: {
    minWidth: 0,
  },

  conversionInfo: {
    minHeight: 38,
    display: "flex",
    alignItems: "center",
    padding: "0 10px",
    borderRadius: 7,
    background: "var(--terminal-raised)",
    border: "1px solid var(--terminal-border)",
    fontSize: 15,
    fontWeight: 700,
    boxSizing: "border-box",
    whiteSpace: "nowrap",
  },

  /* TABLE */

  resultTable: {
    overflow: "hidden",
    border: "1px solid var(--terminal-border)",
    borderRadius: 9,
  },

  tableHeaderRow: {
    display: "grid",
    gridTemplateColumns:
      "120px 1fr 1fr",
  },

  tableHeaderLabel: {
    background: "var(--terminal-raised)",
    padding: 7,
  },

  withoutVatHeader: {
    padding: 7,
    textAlign: "center",
    background: "var(--terminal-info-light)",
    fontSize: 12,
    fontWeight: 700,
    borderLeft: "1px solid var(--terminal-border)",
  },

  withVatHeader: {
    padding: 7,
    textAlign: "center",
    background: "var(--terminal-green-light)",
    fontSize: 12,
    fontWeight: 700,
    borderLeft: "1px solid var(--terminal-border)",
  },

  tableRow: {
    display: "grid",
    gridTemplateColumns:
      "120px 1fr 1fr",
    borderTop: "1px solid var(--terminal-border)",
  },

  rowLabel: {
    padding: "8px 10px",
    fontSize: 13,
    fontWeight: 700,
    background: "var(--terminal-raised)",
  },

  withoutVatCell: {
    padding: "8px 10px",
    textAlign: "right",
    fontSize: 14,
    fontWeight: 750,
    background: "var(--terminal-info-light)",
    borderLeft: "1px solid var(--terminal-border)",
  },

  withVatCell: {
    padding: "8px 10px",
    textAlign: "right",
    fontSize: 14,
    fontWeight: 750,
    background: "var(--terminal-green-light)",
    borderLeft: "1px solid var(--terminal-border)",
  },

  copyableCell: {
    position: "relative",
    cursor: "pointer",
    userSelect: "none",
  },

  copiedTooltip: {
    position: "absolute",
    right: 6,
    top: "50%",
    transform: "translateY(-50%)",
    background: "var(--terminal-raised)",
    color: "var(--terminal-text)",
    fontSize: 12,
    fontWeight: 600,
    padding: "4px 6px",
    borderRadius: 5,
    whiteSpace: "nowrap",
    zIndex: 5,
    boxShadow: "0 2px 8px rgba(0,0,0,0.15)",
  },

  /* СЧЁТ */

  invoiceCompact: {
    display: "grid",
    gridTemplateColumns: "1fr",
    gap: 12,
  },

  bitrixBox: {
    minHeight: 42,
    border: "1px solid var(--terminal-green-border)",
    borderRadius: 8,
    background: "var(--terminal-green-light)",
    padding: "5px 7px 5px 11px",
    boxSizing: "border-box",
    display: "flex",
    alignItems: "center",
    gap: 6,
  },

  bitrixValue: {
    fontSize: 19,
    fontWeight: 800,
    flex: 1,
  },

  bitrixCurrency: {
    fontSize: 12,
    fontWeight: 700,
    color: "var(--terminal-muted)",
  },

  copyButton: {
    border: "1px solid var(--terminal-border)",
    background: "var(--terminal-surface)",
    borderRadius: 6,
    padding: "6px 8px",
    cursor: "pointer",
    fontSize: 12,
    whiteSpace: "nowrap",
  },

  invoiceHint: {
    fontSize: 12,
    lineHeight: 1.4,
    color: "var(--terminal-muted)",
  },

  /* БАЗОВАЯ СТРОКА */

  baseRow: {
    background: "var(--terminal-amber-light)",
  },

  baseRowLabel: {
    background: "var(--terminal-amber-light)",
    color: "var(--terminal-amber)",
    fontWeight: 800,
  },

  baseRowValue: {
    background: "var(--terminal-amber-light)",
    color: "var(--terminal-amber)",
    fontWeight: 800,
  },
};
