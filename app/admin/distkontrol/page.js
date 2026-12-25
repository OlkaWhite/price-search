"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

const VAT = 1.2;
const DEFAULT_RUB_BYN_RATE = "0,0365";

/* =========================================================
   ПРАЙС DISTKONTROL
========================================================= */

const PRODUCT_GROUPS = [
  {
    id: "usb-2",
    title: "DistKontrolUSB 2.0",
    description: "Устройства серии DistKontrolUSB",
    products: [
      {
        id: "distkontrolusb-4",
        name: "DistKontrolUSB-4",
        recommendedRub: 45540,
        discount: 10,
        priceRub: 40986,
        isOption: false,
      },
       {
        id: "distkontrolusb-8",
        name: "DistKontrolUSB-8",
        recommendedRub: 79925,
        discount: 10,
        priceRub: 71933,
        isOption: false,
      },
       {
        id: "distkontrolusb-16",
        name: "DistKontrolUSB-16",
        recommendedRub: 128915,
        discount: 30,
        priceRub: 77349,
        isOption: false,
      },
      {
        id: "distkontrolusb-32",
        name: "DistKontrolUSB-32",
        recommendedRub: 154100,
        discount: 30,
        priceRub: 92460,
        isOption: false,
      },
      {
        id: "distkontrolusb-48",
        name: "DistKontrolUSB-48",
        recommendedRub: 191475,
        discount: 30,
        priceRub: 114885,
        isOption: false,
      },
      {
        id: "distkontrolusb-64",
        name: "DistKontrolUSB-64",
        recommendedRub: 228275,
        discount: 30,
        priceRub: 136965,
        isOption: false,
      },
    ],
  },

  {
    id: "usb-3",
    title: "DistKontrolUSB 3.0",
    description: "Устройства серии DistKontrolUSB 3.0",
    products: [
      {
        id: "distkontrolusb-4-3",
        name: "DistKontrolUSB-4 3.0",
        recommendedRub: 77950,
        discount: 10,
        priceRub: 70155,
        isOption: false,
      },
      {
        id: "distkontrolusb-8-3",
        name: "DistKontrolUSB-8 3.0",
        recommendedRub: 146300,
        discount: 10,
        priceRub: 131670,
        isOption: false,
      },
      {
        id: "distkontrolusb-16-3",
        name: "DistKontrolUSB-16 3.0",
        recommendedRub: 221760,
        discount: 30,
        priceRub: 155232,
        isOption: false,
      },
      {
        id: "distkontrolusb-24-3",
        name: "DistKontrolUSB-24 3.0",
        recommendedRub: 255360,
        discount: 30,
        priceRub: 178752,
        isOption: false,
      },
      {
        id: "distkontrolusb-32-3",
        name: "DistKontrolUSB-32 3.0",
        recommendedRub: 276200,
        discount: 30,
        priceRub: 193340,
        isOption: false,
      },
    ],
  },

  {
    id: "pdu",
    title: "DistkontrolPDU",
    description: "Устройства распределения питания",
    products: [
      {
        id: "distkontrolpdu-8-1u",
        name: "DistkontrolPDU-8 (1U)",
        recommendedRub: 66500,
        discount: 30,
        priceRub: 46550,
        isOption: false,
      },
      {
        id: "distkontrolpdu-8-0u",
        name: "DistkontrolPDU-8(0U)",
        recommendedRub: 82600,
        discount: 30,
        priceRub: 57820,
        isOption: false,
      },
      {
        id: "distkontrolpdu-16-0u",
        name: "DistkontrolPDU-16(0U)",
        recommendedRub: 123800,
        discount: 30,
        priceRub: 86660,
        isOption: false,
      },
      {
        id: "distkontrolpdu-24-0u-1",
        name: "DistkontrolPDU-24 (0U, 1Ф)",
        recommendedRub: 191100,
        discount: 30,
        priceRub: 133770,
        isOption: false,
      },
      {
        id: "distkontrolpdu-24-0u-3",
        name: "DistkontrolPDU-24 (0U, 3Ф)",
        recommendedRub: 198000,
        discount: 30,
        priceRub: 138600,
        isOption: false,
      },
    ],
  },

  {
    id: "hub",
    title: "DistKontrolHUB",
    description: "Концентраторы DistKontrolHUB",
    products: [
      {
        id: "distkontrolhub-16",
        name: "DistKontrolHUB-16",
        recommendedRub: 128915,
        discount: 30,
        priceRub: 90241,
        isOption: false,
      },
      {
        id: "distkontrolhub-32",
        name: "DistKontrolHUB-32",
        recommendedRub: 154100,
        discount: 30,
        priceRub: 107870,
        isOption: false,
      },
      {
        id: "distkontrolhub-48",
        name: "DistKontrolHUB-48",
        recommendedRub: 191475,
        discount: 30,
        priceRub: 134033,
        isOption: false,
      },
      {
        id: "distkontrolhub-64",
        name: "DistKontrolHUB-64",
        recommendedRub: 228275,
        discount: 30,
        priceRub: 159793,
        isOption: false,
      },
    ],
  },

  {
    id: "copy-2",
    title: "DistKontrolUSB Copy 2.0",
    description: "Устройства DistKontrolUSB Copy 2.0",
    products: [
      {
        id: "distkontrolusb-16-copy-2",
        name: "DistKontrolUSB-16 Copy 2.0",
        recommendedRub: 128915,
        discount: 30,
        priceRub: 90241,
        isOption: false,
      },
      {
        id: "distkontrolusb-32-copy-2",
        name: "DistKontrolUSB-32 Copy 2.0",
        recommendedRub: 154100,
        discount: 30,
        priceRub: 107870,
        isOption: false,
      },
      {
        id: "distkontrolusb-48-copy-2",
        name: "DistKontrolUSB-48 Copy 2.0",
        recommendedRub: 191475,
        discount: 30,
        priceRub: 134033,
        isOption: false,
      },
      {
        id: "distkontrolusb-64-copy-2",
        name: "DistKontrolUSB-64 Copy 2.0",
        recommendedRub: 228275,
        discount: 30,
        priceRub: 159793,
        isOption: false,
      },
    ],
  },

  {
    id: "copy-3",
    title: "DistKontrolUSB Copy 3.0",
    description: "Устройства DistKontrolUSB Copy 3.0",
    products: [
      {
        id: "distkontrolusb-8-copy-3",
        name: "DistKontrolUSB-8 Copy 3.0",
        recommendedRub: 146300,
        discount: 10,
        priceRub: 131670,
        isOption: false,
      },
      {
        id: "distkontrolusb-16-copy-3",
        name: "DistKontrolUSB-16 Copy 3.0",
        recommendedRub: 221700,
        discount: 30,
        priceRub: 155190,
        isOption: false,
      },
      {
        id: "distkontrolusb-24-copy-3",
        name: "DistKontrolUSB-24 Copy 3.0",
        recommendedRub: 225360,
        discount: 30,
        priceRub: 178752,
        isOption: false,
      },
      {
        id: "distkontrolusb-32-copy-3",
        name: "DistKontrolUSB-32 Copy 3.0",
        recommendedRub: 276200,
        discount: 30,
        priceRub: 193340,
        isOption: false,
      },
    ],
  },

  {
    id: "options",
    title: "Дополнительные опции",
    description: "Дополнительное оборудование и модули",
    products: [
      {
        id: "option-ethernet-1g",
        name: "Доп. Ethernet порт 1 Gb",
        recommendedRub: 22600,
        discount: 10,
        priceRub: 20340,
        isOption: true,
      },
      {
        id: "option-ethernet-10g",
        name: "Доп. Ethernet порт 10 Gb",
        recommendedRub: 47600,
        discount: 10,
        priceRub: 42840,
        isOption: true,
      },
      {
        id: "option-power",
        name: "Доп. блок питания",
        recommendedRub: 17100,
        discount: 10,
        priceRub: 15390,
        isOption: true,
      },
      {
        id: "option-protection",
        name: "Защитный модуль под пломбу",
        recommendedRub: 9850,
        discount: 10,
        priceRub: 8865,
        isOption: true,
      },
      {
        id: "option-protection-lock",
        name: "Защитный модуль с замком",
        recommendedRub: 12950,
        discount: 10,
        priceRub: 11655,
        isOption: true,
      },
    ],
  },
];

/* =========================================================
   HELPERS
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

function formatRub(value) {
  if (!Number.isFinite(value)) return "0";

  return new Intl.NumberFormat("ru-RU", {
    maximumFractionDigits: 0,
  }).format(value);
}

function formatRate(value) {
  if (!Number.isFinite(value)) return "—";

  return new Intl.NumberFormat("ru-RU", {
    minimumFractionDigits: 4,
    maximumFractionDigits: 4,
  }).format(value);
}

/* =========================================================
   PAGE
========================================================= */

export default function DistKontrolPage() {
  const [rubBynInput, setRubBynInput] =
    useState(DEFAULT_RUB_BYN_RATE);

  const [search, setSearch] =
    useState("");

  const [selected, setSelected] =
    useState([]);

  const [copied, setCopied] =
    useState(false);

  /* =========================================================
     КУРС ИЗ КАЛЬКУЛЯТОРА
  ========================================================= */

  function loadRateFromCalculator() {
    if (typeof window === "undefined") {
      return;
    }

    const savedRate =
      localStorage.getItem(
        "calculator_rub_byn_rate"
      );

    if (savedRate) {
      setRubBynInput(savedRate);
    } else {
      setRubBynInput(
        DEFAULT_RUB_BYN_RATE
      );
    }
  }

  useEffect(() => {
    loadRateFromCalculator();

    function handleFocus() {
      loadRateFromCalculator();
    }

    function handleStorage(event) {
      if (
        event.key ===
        "calculator_rub_byn_rate"
      ) {
        loadRateFromCalculator();
      }
    }

    window.addEventListener(
      "focus",
      handleFocus
    );

    window.addEventListener(
      "storage",
      handleStorage
    );

    return () => {
      window.removeEventListener(
        "focus",
        handleFocus
      );

      window.removeEventListener(
        "storage",
        handleStorage
      );
    };
  }, []);

  const rubBynRate =
    parseNumber(rubBynInput);

  /* =========================================================
     ПОИСК
  ========================================================= */

  const filteredGroups =
    useMemo(() => {
      const query =
        search
          .trim()
          .toLowerCase();

      if (!query) {
        return PRODUCT_GROUPS;
      }

      return PRODUCT_GROUPS
        .map((group) => ({
          ...group,

          products:
            group.products.filter(
              (product) =>
                product.name
                  .toLowerCase()
                  .includes(query)
            ),
        }))
        .filter(
          (group) =>
            group.products.length > 0
        );
    }, [search]);

  /* =========================================================
     ВЫБРАННЫЕ ПОЗИЦИИ
  ========================================================= */

  function addProduct(product) {
    setSelected((current) => {
      const existing =
        current.find(
          (item) =>
            item.id === product.id
        );

      if (existing) {
        return current.map(
          (item) =>
            item.id === product.id
              ? {
                  ...item,
                  qty: item.qty + 1,
                }
              : item
        );
      }

      return [
        ...current,
        {
          ...product,
          qty: 1,
          markup: "0",
        },
      ];
    });
  }

  function increaseQty(id) {
    setSelected((current) =>
      current.map((item) =>
        item.id === id
          ? {
              ...item,
              qty: item.qty + 1,
            }
          : item
      )
    );
  }

  function decreaseQty(id) {
    setSelected((current) =>
      current
        .map((item) =>
          item.id === id
            ? {
                ...item,
                qty: item.qty - 1,
              }
            : item
        )
        .filter(
          (item) =>
            item.qty > 0
        )
    );
  }

  function changeQty(id, value) {
    const parsed =
      parseInt(value, 10);

    if (
      !Number.isFinite(parsed) ||
      parsed < 1
    ) {
      return;
    }

    setSelected((current) =>
      current.map((item) =>
        item.id === id
          ? {
              ...item,
              qty: parsed,
            }
          : item
      )
    );
  }

  function changeMarkup(id, value) {
    const cleaned =
      String(value)
        .replace(",", ".")
        .replace(/[^\d.-]/g, "");

    setSelected((current) =>
      current.map((item) =>
        item.id === id
          ? {
              ...item,
              markup: cleaned,
            }
          : item
      )
    );
  }

  function removeProduct(id) {
    setSelected((current) =>
      current.filter(
        (item) =>
          item.id !== id
      )
    );
  }

  function clearConfiguration() {
    setSelected([]);
  }

  /* =========================================================
     ИТОГИ

     Сначала:
     RUB × курс = базовая цена без НДС

     Потом:
     + индивидуальная наценка

     Потом:
     + 20% НДС
  ========================================================= */

  const totals =
    useMemo(() => {
      let withoutVat = 0;
      let withVat = 0;
      let qty = 0;

      selected.forEach(
        (item) => {
          const lineRub =
            item.priceRub *
            item.qty;

          const baseWithoutVat =
            lineRub *
            rubBynRate;

          const markup =
            parseNumber(
              item.markup
            );

          const lineWithoutVat =
            baseWithoutVat *
            (1 + markup / 100);

          const lineWithVat =
            lineWithoutVat *
            VAT;

          withoutVat +=
            lineWithoutVat;

          withVat +=
            lineWithVat;

          qty += item.qty;
        }
      );

      return {
        withoutVat,
        withVat,
        qty,
      };
    }, [
      selected,
      rubBynRate,
    ]);

  /* =========================================================
     COPY

     Только:
     Наименование — количество
     +
     общий итог с НДС
  ========================================================= */

  async function copyConfiguration() {
    if (!selected.length) {
      return;
    }

    const lines =
      selected.map(
        (item) =>
          `${item.name} — ${item.qty} шт.`
      );

    const text = [
      ...lines,
      "",
      `Итого с НДС: ${formatMoney(
        totals.withVat
      )} BYN`,
    ].join("\n");

    try {
      await navigator.clipboard.writeText(
        text
      );

      setCopied(true);

      setTimeout(() => {
        setCopied(false);
      }, 1800);
    } catch (error) {
      console.error(
        "Ошибка копирования:",
        error
      );
    }
  }

  /* =========================================================
     UI
  ========================================================= */

  return (
    <div style={styles.page}>
      {/* HEADER */}

      <div style={styles.pageHeader}>
        <h1 style={styles.title}>
          DistKontrol
        </h1>

        <div style={styles.subtitle}>
          Прайс и конфигуратор оборудования
        </div>
      </div>

      {/* =====================================================
          КУРС + ПОИСК
      ===================================================== */}

      <section style={styles.topCard}>
        <div
          className="dist-top-grid"
          style={styles.topGrid}
        >
          <div
            style={
              styles.rateBlock
            }
          >
            <div>
              <div
                style={
                  styles.smallLabel
                }
              >
                Курс RUB → BYN
              </div>

              <div
                style={
                  styles.rateValue
                }
              >
                {formatRate(
                  rubBynRate
                )}
              </div>

              <div
                style={
                  styles.rateHint
                }
              >
                Берётся из калькулятора
              </div>
            </div>

            <div
              style={
                styles.rateActions
              }
            >
              <button
                type="button"
                onClick={
                  loadRateFromCalculator
                }
                style={
                  styles.secondaryButton
                }
              >
                Обновить курс
              </button>

              <Link
                href="/admin/calculator"
                style={
                  styles.calculatorLink
                }
              >
                Открыть калькулятор
              </Link>
            </div>
          </div>

          <div>
            <label
              style={
                styles.searchLabel
              }
            >
              Поиск по модели
            </label>

            <div
              style={
                styles.searchWrapper
              }
            >
              <input
                type="text"
                value={search}
                onChange={(e) =>
                  setSearch(
                    e.target.value
                  )
                }
                placeholder="Например: HUB-16, USB-32, Ethernet..."
                style={
                  styles.searchInput
                }
              />

              {search ? (
                <button
                  type="button"
                  onClick={() =>
                    setSearch("")
                  }
                  style={
                    styles.clearSearchButton
                  }
                >
                  ×
                </button>
              ) : null}
            </div>
          </div>
        </div>

        <div
          style={
            styles.formulaNote
          }
        >
          Базовая цена без НДС = RUB × курс.
          В выбранной конфигурации можно добавить
          индивидуальную наценку к каждой позиции.
        </div>
      </section>

      {/* =====================================================
          ПРАЙС
      ===================================================== */}

      <div>
        {filteredGroups.length ? (
          filteredGroups.map(
            (group) => (
              <PriceGroup
                key={group.id}
                group={group}
                rubBynRate={
                  rubBynRate
                }
                selected={
                  selected
                }
                onAdd={
                  addProduct
                }
              />
            )
          )
        ) : (
          <section
            style={
              styles.emptySearch
            }
          >
            <div
              style={
                styles.emptySearchTitle
              }
            >
              Ничего не найдено
            </div>

            <div
              style={
                styles.emptySearchText
              }
            >
              Попробуй изменить поисковый запрос.
            </div>
          </section>
        )}
      </div>

      {/* =====================================================
          ВЫБРАННАЯ КОНФИГУРАЦИЯ
      ===================================================== */}

      <section
        style={
          styles.configurationCard
        }
      >
        <div
          style={
            styles.configurationHeader
          }
        >
          <div>
            <div
              style={
                styles.configurationTitle
              }
            >
              Выбранная конфигурация
            </div>

            <div
              style={
                styles.configurationSubtitle
              }
            >
              {selected.length
                ? `${selected.length} поз. · ${totals.qty} шт.`
                : "Позиции ещё не выбраны"}
            </div>
          </div>

          {selected.length ? (
            <button
              type="button"
              onClick={
                clearConfiguration
              }
              style={
                styles.clearButton
              }
            >
              Очистить
            </button>
          ) : null}
        </div>

        {!selected.length ? (
          <div
            style={
              styles.emptyCart
            }
          >
            <div
              style={
                styles.emptyCartIcon
              }
            >
              +
            </div>

            <div
              style={
                styles.emptyCartTitle
              }
            >
              Добавь оборудование
            </div>

            <div
              style={
                styles.emptyCartText
              }
            >
              Выбирай оборудование и
              дополнительные опции из
              прайса выше.
            </div>
          </div>
        ) : (
          <>
            {/* TABLE HEADER */}

            <div
              className="config-header-row"
              style={
                styles.configHeaderRow
              }
            >
              <div>
                Наименование
              </div>

              <div
                style={{
                  textAlign:
                    "center",
                }}
              >
                Кол-во
              </div>

              <div
                style={{
                  textAlign:
                    "center",
                }}
              >
                Наценка
              </div>

              <div
                style={{
                  textAlign:
                    "right",
                }}
              >
                Без НДС
              </div>

              <div
                style={{
                  textAlign:
                    "right",
                }}
              >
                С НДС
              </div>

              <div />
            </div>

            {/* ROWS */}

            <div>
              {selected.map(
                (item) => {
                  const lineRub =
                    item.priceRub *
                    item.qty;

                  const baseWithoutVat =
                    lineRub *
                    rubBynRate;

                  const markup =
                    parseNumber(
                      item.markup
                    );

                  const lineWithoutVat =
                    baseWithoutVat *
                    (1 +
                      markup /
                        100);

                  const lineWithVat =
                    lineWithoutVat *
                    VAT;

                  return (
                    <div
                      key={
                        item.id
                      }
                      className="config-row"
                      style={
                        styles.configRow
                      }
                    >
                      {/* NAME */}

                      <div
                        style={{
                          minWidth:
                            0,
                        }}
                      >
                        <div
                          style={
                            styles.configName
                          }
                        >
                          {
                            item.name
                          }
                        </div>

                        {item.isOption ? (
                          <div
                            style={
                              styles.configType
                            }
                          >
                            Доп. опция
                          </div>
                        ) : null}
                      </div>

                      {/* QTY */}

                      <div
                        style={
                          styles.configQtyCell
                        }
                      >
                        <div
                          style={
                            styles.qtyControl
                          }
                        >
                          <button
                            type="button"
                            onClick={() =>
                              decreaseQty(
                                item.id
                              )
                            }
                            style={
                              styles.qtyButton
                            }
                          >
                            −
                          </button>

                          <input
                            type="number"
                            min="1"
                            value={
                              item.qty
                            }
                            onChange={(
                              e
                            ) =>
                              changeQty(
                                item.id,
                                e.target
                                  .value
                              )
                            }
                            style={
                              styles.qtyInput
                            }
                          />

                          <button
                            type="button"
                            onClick={() =>
                              increaseQty(
                                item.id
                              )
                            }
                            style={
                              styles.qtyButton
                            }
                          >
                            +
                          </button>
                        </div>
                      </div>

                      {/* MARKUP */}

                      <div
                        style={
                          styles.markupCell
                        }
                      >
                        <div
                          style={
                            styles.markupWrapper
                          }
                        >
                          <input
                            type="text"
                            inputMode="decimal"
                            value={
                              item.markup ??
                              "0"
                            }
                            onChange={(
                              e
                            ) =>
                              changeMarkup(
                                item.id,
                                e.target
                                  .value
                              )
                            }
                            style={
                              styles.markupInput
                            }
                            placeholder="0"
                          />

                          <div
                            style={
                              styles.markupSuffix
                            }
                          >
                            %
                          </div>
                        </div>
                      </div>

                      {/* WITHOUT VAT */}

                      <div
                        style={
                          styles.configWithoutVat
                        }
                      >
                        {formatMoney(
                          lineWithoutVat
                        )}{" "}
                        BYN
                      </div>

                      {/* WITH VAT */}

                      <div
                        style={
                          styles.configWithVat
                        }
                      >
                        {formatMoney(
                          lineWithVat
                        )}{" "}
                        BYN
                      </div>

                      {/* REMOVE */}

                      <div
                        style={
                          styles.removeCell
                        }
                      >
                        <button
                          type="button"
                          onClick={() =>
                            removeProduct(
                              item.id
                            )
                          }
                          title="Удалить"
                          style={
                            styles.removeButton
                          }
                        >
                          ×
                        </button>
                      </div>
                    </div>
                  );
                }
              )}
            </div>

            {/* SUMMARY */}

            <div
              className="bottom-summary"
              style={
                styles.bottomSummary
              }
            >
              <div
                className="bottom-totals"
                style={
                  styles.bottomTotals
                }
              >
                <div
                  style={
                    styles.totalWithoutVatBox
                  }
                >
                  <div
                    style={
                      styles.totalPriceLabel
                    }
                  >
                    Итого без НДС
                  </div>

                  <div
                    style={
                      styles.totalWithoutVat
                    }
                  >
                    {formatMoney(
                      totals.withoutVat
                    )}{" "}
                    BYN
                  </div>
                </div>

                <div
                  style={
                    styles.totalWithVatBox
                  }
                >
                  <div
                    style={
                      styles.totalPriceLabel
                    }
                  >
                    Итого с НДС
                  </div>

                  <div
                    style={
                      styles.totalWithVat
                    }
                  >
                    {formatMoney(
                      totals.withVat
                    )}{" "}
                    BYN
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={
                  copyConfiguration
                }
                style={
                  styles.copyConfigurationButton
                }
              >
                {copied
                  ? "Скопировано ✓"
                  : "Скопировать конфигурацию"}
              </button>
            </div>
          </>
        )}
      </section>

      {/* =====================================================
          ADAPTIVE
      ===================================================== */}

      <style jsx>{`
        @media (max-width: 1000px) {
          .dist-top-grid {
            grid-template-columns: 1fr !important;
          }

          .price-header {
            display: none !important;
          }

          .price-row {
            grid-template-columns:
              1fr 1fr !important;
            gap: 8px !important;
            padding: 12px !important;
          }

          .price-name {
            grid-column:
              1 / -1;
          }

          .desktop-secondary {
            display:
              none !important;
          }

          .add-cell {
            grid-column:
              1 / -1;
          }

          .config-header-row {
            display:
              none !important;
          }

          .config-row {
            grid-template-columns:
              1fr !important;
            gap: 10px !important;
          }

          .bottom-summary {
            flex-direction:
              column !important;
          }

          .bottom-totals {
            grid-template-columns:
              1fr !important;
          }
        }
      `}</style>
    </div>
  );
}

/* =========================================================
   PRICE GROUP
========================================================= */

function PriceGroup({
  group,
  rubBynRate,
  selected,
  onAdd,
}) {
  return (
    <section
      style={
        styles.groupCard
      }
    >
      <div
        style={
          styles.groupHeader
        }
      >
        <div>
          <div
            style={
              styles.groupTitle
            }
          >
            {group.title}
          </div>

          <div
            style={
              styles.groupDescription
            }
          >
            {group.description}
          </div>
        </div>

        <div
          style={
            styles.groupCount
          }
        >
          {group.products.length} поз.
        </div>
      </div>

      <div
        className="price-header"
        style={
          styles.priceHeader
        }
      >
        <div>
          Наименование
        </div>

        <div
          style={{
            textAlign:
              "right",
          }}
        >
          Рекоменд.
        </div>

        <div
          style={{
            textAlign:
              "center",
          }}
        >
          Скидка
        </div>

        <div
          style={{
            textAlign:
              "right",
          }}
        >
          Цена RUB
        </div>

        <div
          style={
            styles.withoutVatHeader
          }
        >
          Без НДС
        </div>

        <div
          style={
            styles.withVatHeader
          }
        >
          С НДС
        </div>

        <div />
      </div>

      <div>
        {group.products.map(
          (product) => {
            const priceWithoutVat =
              product.priceRub *
              rubBynRate;

            const priceWithVat =
              priceWithoutVat *
              VAT;

            const selectedItem =
              selected.find(
                (item) =>
                  item.id ===
                  product.id
              );

            return (
              <div
                key={product.id}
                className="price-row"
                style={{
                  ...styles.priceRow,

                  ...(product.isOption
                    ? styles.optionRow
                    : {}),
                }}
              >
                <div
                  className="price-name"
                >
                  <div
                    style={
                      styles.productName
                    }
                  >
                    {product.name}
                  </div>

                  {product.isOption ? (
                    <div
                      style={
                        styles.optionBadge
                      }
                    >
                      Доп. опция
                    </div>
                  ) : null}
                </div>

                <div
                  className="desktop-secondary"
                  style={
                    styles.recommendedCell
                  }
                >
                  {formatRub(
                    product.recommendedRub
                  )}
                </div>

                <div
                  className="desktop-secondary"
                  style={
                    styles.discountCell
                  }
                >
                  {product.discount !==
                  null
                    ? `${product.discount}%`
                    : "—"}
                </div>

                <div
                  style={
                    styles.rubPriceCell
                  }
                >
                  {formatRub(
                    product.priceRub
                  )}
                </div>

                <div
                  style={
                    styles.withoutVatPriceCell
                  }
                >
                  {formatMoney(
                    priceWithoutVat
                  )}
                </div>

                <div
                  style={
                    styles.withVatPriceCell
                  }
                >
                  {formatMoney(
                    priceWithVat
                  )}
                </div>

                <div
                  className="add-cell"
                  style={
                    styles.addCell
                  }
                >
                  <button
                    type="button"
                    onClick={() =>
                      onAdd(product)
                    }
                    style={{
                      ...styles.addButton,

                      ...(selectedItem
                        ? styles.addButtonSelected
                        : {}),
                    }}
                  >
                    {selectedItem
                      ? `Добавлено: ${selectedItem.qty}`
                      : "+ Добавить"}
                  </button>
                </div>
              </div>
            );
          }
        )}
      </div>
    </section>
  );
}

/* =========================================================
   STYLES
========================================================= */

const styles = {
  page: {
    width: "100%",
    maxWidth: 1500,
    paddingBottom: 50,
  },

  pageHeader: {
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

  /* TOP */

  topCard: {
    background: "var(--terminal-surface)",
    border:
      "1px solid var(--terminal-border)",
    borderRadius: 12,
    padding: 14,
    boxSizing:
      "border-box",
    marginBottom: 14,
  },

  topGrid: {
    display: "grid",
    gridTemplateColumns:
      "minmax(300px, 0.75fr) minmax(300px, 1.25fr)",
    gap: 14,
    alignItems: "end",
  },

  rateBlock: {
    display: "flex",
    alignItems: "center",
    justifyContent:
      "space-between",
    gap: 12,
    padding: 12,
    borderRadius: 9,
    border:
      "1px solid var(--terminal-border)",
    background: "var(--terminal-raised)",
  },

  smallLabel: {
    fontSize: 12,
    fontWeight: 700,
    color: "var(--terminal-muted)",
    textTransform:
      "uppercase",
    letterSpacing:
      "0.04em",
    marginBottom: 4,
  },

  rateValue: {
    fontSize: 23,
    lineHeight: 1.1,
    fontWeight: 800,
    color: "var(--terminal-text)",
  },

  rateHint: {
    fontSize: 12,
    color: "var(--terminal-muted)",
    marginTop: 4,
  },

  rateActions: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    flexWrap: "wrap",
    justifyContent:
      "flex-end",
  },

  secondaryButton: {
    height: 34,
    borderRadius: 7,
    border:
      "1px solid var(--terminal-border)",
    background: "var(--terminal-surface)",
    color: "var(--terminal-text)",
    padding: "0 10px",
    cursor: "pointer",
    fontSize: 12,
    fontWeight: 650,
    whiteSpace: "nowrap",
  },

  calculatorLink: {
    height: 34,
    display:
      "inline-flex",
    alignItems: "center",
    borderRadius: 7,
    background: "var(--terminal-accent)",
    color: "var(--terminal-accent-text)",
    padding: "0 10px",
    textDecoration: "none",
    boxSizing:
      "border-box",
    fontSize: 12,
    fontWeight: 650,
    whiteSpace: "nowrap",
  },

  searchLabel: {
    display: "block",
    fontSize: 12,
    fontWeight: 650,
    color: "var(--terminal-muted)",
    marginBottom: 5,
  },

  searchWrapper: {
    position: "relative",
  },

  searchInput: {
    width: "100%",
    height: 43,
    border:
      "1px solid var(--terminal-border)",
    borderRadius: 8,
    padding:
      "0 42px 0 12px",
    boxSizing:
      "border-box",
    fontSize: 14,
    outline: "none",
    background: "var(--terminal-surface)",
  },

  clearSearchButton: {
    position: "absolute",
    top: "50%",
    right: 8,
    transform:
      "translateY(-50%)",
    width: 28,
    height: 28,
    border: "none",
    borderRadius: 6,
    background: "var(--terminal-raised)",
    color: "var(--terminal-sub)",
    cursor: "pointer",
    fontSize: 18,
    lineHeight: 1,
  },

  formulaNote: {
    marginTop: 10,
    paddingTop: 9,
    borderTop:
      "1px solid var(--terminal-border)",
    fontSize: 12,
    color: "var(--terminal-muted)",
  },

  /* PRICE GROUP */

  groupCard: {
    background: "var(--terminal-surface)",
    border:
      "1px solid var(--terminal-border)",
    borderRadius: 12,
    overflow: "hidden",
    marginBottom: 12,
  },

  groupHeader: {
    minHeight: 58,
    padding:
      "12px 14px",
    display: "flex",
    alignItems: "center",
    justifyContent:
      "space-between",
    gap: 12,
    background: "var(--terminal-raised)",
    borderBottom:
      "1px solid var(--terminal-border)",
  },

  groupTitle: {
    fontSize: 16,
    fontWeight: 800,
    color: "var(--terminal-text)",
  },

  groupDescription: {
    marginTop: 2,
    fontSize: 12,
    color: "var(--terminal-muted)",
  },

  groupCount: {
    padding: "5px 8px",
    borderRadius: 20,
    background: "var(--terminal-border)",
    color: "var(--terminal-sub)",
    fontSize: 12,
    fontWeight: 700,
    whiteSpace: "nowrap",
  },

  priceHeader: {
    display: "grid",

    gridTemplateColumns:
      "minmax(210px, 1.5fr) 90px 60px 95px 110px 110px 100px",

    alignItems: "center",

    gap: 8,

    minHeight: 36,

    padding: "0 12px",

    boxSizing:
      "border-box",

    background: "var(--terminal-raised)",

    borderBottom:
      "1px solid var(--terminal-border)",

    fontSize: 12,

    fontWeight: 750,

    color: "var(--terminal-muted)",

    textTransform:
      "uppercase",
  },

  priceRow: {
    display: "grid",

    gridTemplateColumns:
      "minmax(210px, 1.5fr) 90px 60px 95px 110px 110px 100px",

    alignItems: "center",

    gap: 8,

    minHeight: 62,

    padding: "8px 12px",

    boxSizing:
      "border-box",

    borderBottom:
      "1px solid var(--terminal-border)",
  },

  withoutVatHeader: {
    textAlign: "right",
    color: "var(--terminal-info)",
    background: "var(--terminal-info-light)",
    padding: "7px 6px",
    borderRadius: 5,
  },

  withVatHeader: {
    textAlign: "right",
    color: "var(--terminal-green)",
    background: "var(--terminal-green-light)",
    padding: "7px 6px",
    borderRadius: 5,
  },

  optionRow: {
    background: "var(--terminal-surface)",
  },

  productName: {
    fontSize: 13,
    lineHeight: 1.35,
    fontWeight: 700,
    color: "var(--terminal-text)",
    wordBreak:
      "break-word",
  },

  optionBadge: {
    display:
      "inline-block",
    marginTop: 4,
    borderRadius: 4,
    padding: "2px 5px",
    background: "var(--terminal-info-light)",
    color: "var(--terminal-info)",
    fontSize: 12,
    fontWeight: 700,
  },

  recommendedCell: {
    textAlign: "right",
    fontSize: 12,
    color: "var(--terminal-muted)",
    textDecoration:
      "line-through",
  },

  discountCell: {
    textAlign: "center",
    fontSize: 12,
    fontWeight: 700,
    color: "var(--terminal-muted)",
  },

  rubPriceCell: {
    textAlign: "right",
    fontSize: 13,
    fontWeight: 800,
    color: "var(--terminal-text)",
  },

  withoutVatPriceCell: {
    textAlign: "right",
    fontSize: 13,
    fontWeight: 800,
    color: "var(--terminal-info)",
    background: "var(--terminal-info-light)",
    padding: "8px 7px",
    borderRadius: 6,
  },

  withVatPriceCell: {
    textAlign: "right",
    fontSize: 13,
    fontWeight: 800,
    color: "var(--terminal-green)",
    background: "var(--terminal-green-light)",
    padding: "8px 7px",
    borderRadius: 6,
  },

  addCell: {
    display: "flex",
    justifyContent:
      "flex-end",
  },

  addButton: {
    minWidth: 92,
    height: 32,
    border:
      "1px solid var(--terminal-border)",
    borderRadius: 7,
    background: "var(--terminal-surface)",
    color: "var(--terminal-text)",
    padding: "0 9px",
    cursor: "pointer",
    fontSize: 12,
    fontWeight: 700,
    whiteSpace: "nowrap",
  },

  addButtonSelected: {
    border:
      "1px solid var(--terminal-green-border)",
    background: "var(--terminal-green-light)",
    color: "var(--terminal-green)",
  },

  /* CONFIGURATION */

  configurationCard: {
    marginTop: 18,
    background: "var(--terminal-surface)",
    border:
      "1px solid var(--terminal-border)",
    borderRadius: 12,
    overflow: "hidden",
    boxShadow:
      "0 6px 22px rgba(0,0,0,0.04)",
  },

  configurationHeader: {
    display: "flex",
    justifyContent:
      "space-between",
    alignItems:
      "flex-start",
    gap: 10,
    padding: 14,
    borderBottom:
      "1px solid var(--terminal-border)",
    background: "var(--terminal-raised)",
  },

  configurationTitle: {
    fontSize: 16,
    fontWeight: 800,
    color: "var(--terminal-text)",
  },

  configurationSubtitle: {
    marginTop: 3,
    fontSize: 12,
    color: "var(--terminal-muted)",
  },

  clearButton: {
    border: "none",
    background:
      "transparent",
    padding: 0,
    color: "var(--terminal-muted)",
    fontSize: 12,
    cursor: "pointer",
    textDecoration:
      "underline",
  },

  emptyCart: {
    padding:
      "45px 25px",
    textAlign: "center",
  },

  emptyCartIcon: {
    width: 42,
    height: 42,
    margin:
      "0 auto 10px",
    borderRadius: "50%",
    background: "var(--terminal-raised)",
    display: "flex",
    alignItems: "center",
    justifyContent:
      "center",
    fontSize: 21,
    color: "var(--terminal-muted)",
  },

  emptyCartTitle: {
    fontSize: 13,
    fontWeight: 750,
    color: "var(--terminal-text)",
  },

  emptyCartText: {
    maxWidth: 230,
    margin:
      "5px auto 0",
    fontSize: 12,
    lineHeight: 1.5,
    color: "var(--terminal-muted)",
  },

  /* CONFIG TABLE */

  configHeaderRow: {
    display: "grid",

    gridTemplateColumns:
      "minmax(250px, 1fr) 140px 110px 170px 170px 40px",

    alignItems: "center",

    gap: 12,

    padding: "9px 14px",

    background: "var(--terminal-raised)",

    borderBottom:
      "1px solid var(--terminal-border)",

    fontSize: 12,

    fontWeight: 750,

    color: "var(--terminal-muted)",

    textTransform:
      "uppercase",
  },

  configRow: {
    display: "grid",

    gridTemplateColumns:
      "minmax(250px, 1fr) 140px 110px 170px 170px 40px",

    alignItems: "center",

    gap: 12,

    minHeight: 62,

    padding: "9px 14px",

    borderBottom:
      "1px solid var(--terminal-border)",
  },

  configName: {
    fontSize: 13,
    fontWeight: 750,
    color: "var(--terminal-text)",
  },

  configType: {
    marginTop: 3,
    fontSize: 12,
    color: "var(--terminal-muted)",
  },

  configQtyCell: {
    display: "flex",
    justifyContent:
      "center",
  },

  /* MARKUP */

  markupCell: {
    display: "flex",
    justifyContent:
      "center",
  },

  markupWrapper: {
    width: 84,
    height: 30,
    display: "flex",
    alignItems: "center",
    border:
      "1px solid var(--terminal-amber-border)",
    borderRadius: 7,
    overflow: "hidden",
    background: "var(--terminal-amber-light)",
  },

  markupInput: {
    width: "100%",
    height: 28,
    border: "none",
    outline: "none",
    background:
      "transparent",
    textAlign: "center",
    padding: "0 5px",
    boxSizing:
      "border-box",
    fontSize: 12,
    fontWeight: 800,
    color: "var(--terminal-amber)",
  },

  markupSuffix: {
    width: 27,
    height: 28,
    flexShrink: 0,
    display: "flex",
    alignItems: "center",
    justifyContent:
      "center",
    borderLeft:
      "1px solid var(--terminal-amber-border)",
    background: "var(--terminal-amber-light)",
    fontSize: 12,
    fontWeight: 800,
    color: "var(--terminal-amber)",
  },

  configWithoutVat: {
    textAlign: "right",
    fontSize: 13,
    fontWeight: 750,
    color: "var(--terminal-info)",
  },

  configWithVat: {
    textAlign: "right",
    fontSize: 13,
    fontWeight: 800,
    color: "var(--terminal-green)",
  },

  qtyControl: {
    display: "flex",
    alignItems: "center",
    height: 30,
    border:
      "1px solid var(--terminal-border)",
    borderRadius: 7,
    overflow: "hidden",
  },

  qtyButton: {
    width: 28,
    height: 28,
    border: "none",
    background: "var(--terminal-raised)",
    color: "var(--terminal-text)",
    cursor: "pointer",
    fontSize: 15,
  },

  qtyInput: {
    width: 42,
    height: 28,
    border: "none",
    borderLeft:
      "1px solid var(--terminal-border)",
    borderRight:
      "1px solid var(--terminal-border)",
    textAlign: "center",
    fontSize: 12,
    fontWeight: 700,
    outline: "none",
    boxSizing:
      "border-box",
  },

  removeCell: {
    display: "flex",
    justifyContent:
      "flex-end",
  },

  removeButton: {
    width: 25,
    height: 25,
    border: "none",
    borderRadius: 5,
    background: "var(--terminal-raised)",
    color: "var(--terminal-muted)",
    cursor: "pointer",
    fontSize: 15,
    lineHeight: 1,
  },

  /* SUMMARY */

  bottomSummary: {
    display: "flex",
    alignItems: "stretch",
    gap: 12,
    padding: 12,
    background: "var(--terminal-raised)",
  },

  bottomTotals: {
    display: "grid",
    gridTemplateColumns:
      "repeat(2, minmax(220px, 1fr))",
    gap: 8,
    flex: 1,
  },

  totalWithoutVatBox: {
    display: "flex",
    alignItems: "center",
    justifyContent:
      "space-between",
    gap: 10,
    padding: 10,
    borderRadius: 8,
    border:
      "1px solid var(--terminal-info-border)",
    background: "var(--terminal-info-light)",
  },

  totalWithVatBox: {
    display: "flex",
    alignItems: "center",
    justifyContent:
      "space-between",
    gap: 10,
    padding: 10,
    borderRadius: 8,
    border:
      "1px solid var(--terminal-green-border)",
    background: "var(--terminal-green-light)",
  },

  totalPriceLabel: {
    fontSize: 12,
    fontWeight: 800,
    color: "var(--terminal-text)",
  },

  totalWithoutVat: {
    fontSize: 17,
    fontWeight: 850,
    color: "var(--terminal-info)",
    textAlign: "right",
  },

  totalWithVat: {
    fontSize: 19,
    fontWeight: 850,
    color: "var(--terminal-green)",
    textAlign: "right",
  },

  copyConfigurationButton: {
    minWidth: 230,
    minHeight: 54,
    border: "none",
    borderRadius: 8,
    background: "var(--terminal-accent)",
    color: "var(--terminal-accent-text)",
    cursor: "pointer",
    padding: "0 18px",
    fontSize: 12,
    fontWeight: 700,
  },

  /* SEARCH EMPTY */

  emptySearch: {
    padding: 45,
    textAlign: "center",
    border:
      "1px solid var(--terminal-border)",
    borderRadius: 12,
    background: "var(--terminal-surface)",
  },

  emptySearchTitle: {
    fontSize: 15,
    fontWeight: 750,
    color: "var(--terminal-text)",
  },

  emptySearchText: {
    marginTop: 4,
    fontSize: 12,
    color: "var(--terminal-muted)",
  },
};
