"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "../../lib/supabaseClient";
import { useAuthState } from "../../components/AuthProvider";

const STATUS_LABELS = {
  new: "Новая",
  in_progress: "В работе",
  processed: "Обработана",
  canceled: "Отменена"
};

function normalizeOrders(ordersData) {
  return (ordersData || []).map((order) => ({
    ...order,
    order_items: (order.order_items || []).map((item) => ({
      ...item,
      order_qty: Number(item.order_qty) || 1,
      price_byn: Number(item.price_byn) || 0,
      requested_price_byn:
        item.requested_price_byn === null || item.requested_price_byn === undefined
          ? null
          : Number(item.requested_price_byn) || 0,
      request_price_mode: false
    }))
  }));
}

export default function AccountPage() {
  const router = useRouter();
  const { authReady, user } = useAuthState();

  const [profile, setProfile] = useState(null);
  const [orders, setOrders] = useState([]);
  const [originalOrders, setOriginalOrders] = useState([]);

  const [loading, setLoading] = useState(true);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingOrderId, setSavingOrderId] = useState(null);
  const [requestingInvoiceId, setRequestingInvoiceId] = useState(null);
  const [errorText, setErrorText] = useState("");
  const [message, setMessage] = useState("");

  const [profileEditMode, setProfileEditMode] = useState(false);
  const [editingOrderId, setEditingOrderId] = useState(null);

  const [companyName, setCompanyName] = useState("");
  const [contactName, setContactName] = useState("");
  const [phone, setPhone] = useState("");
  const [telegram, setTelegram] = useState("");
  const [unp, setUnp] = useState("");

  const [profileDraft, setProfileDraft] = useState({
    companyName: "",
    contactName: "",
    phone: "",
    telegram: "",
    unp: ""
  });

  useEffect(() => {
    if (!authReady) return;

    if (!user) {
      router.replace("/login");
    }
  }, [authReady, user, router]);

  useEffect(() => {
    let mounted = true;

    async function loadAccount() {
      if (!authReady || !user) return;

      setLoading(true);
      setErrorText("");
      setMessage("");

      try {
        const [profileRes, ordersRes] = await Promise.all([
          supabase
            .from("profiles")
            .select("id, email, company_name, contact_name, phone, telegram, unp, role")
            .eq("id", user.id)
            .maybeSingle(),

          supabase
            .from("orders")
            .select(`
              id,
              customer_name,
              customer_contact,
              customer_comment,
              status,
              manager_comment,
              invoice_url,
              invoice_requested,
              created_at,
              order_items (
                id,
                brand,
                pn,
                name,
                order_qty,
                stock_qty,
                display_price,
                price_byn,
                requested_price_byn
              )
            `)
            .eq("user_id", user.id)
            .order("created_at", { ascending: false })
        ]);

        if (!mounted) return;

        const { data: profileData, error: profileError } = profileRes;
        const { data: ordersData, error: ordersError } = ordersRes;

        if (profileError) throw profileError;
        if (ordersError) throw ordersError;

        const normalizedOrders = normalizeOrders(ordersData || []);

        setProfile(profileData || null);
        setOrders(normalizedOrders);
        setOriginalOrders(normalizedOrders);

        const nextCompany = profileData?.company_name || "";
        const nextContact = profileData?.contact_name || "";
        const nextPhone = profileData?.phone || "";
        const nextTelegram = profileData?.telegram || "";
        const nextUnp = profileData?.unp || "";

        setCompanyName(nextCompany);
        setContactName(nextContact);
        setPhone(nextPhone);
        setTelegram(nextTelegram);
        setUnp(nextUnp);

        setProfileDraft({
          companyName: nextCompany,
          contactName: nextContact,
          phone: nextPhone,
          telegram: nextTelegram,
          unp: nextUnp
        });
      } catch (err) {
        console.error("Account load error:", err);
        if (!mounted) return;
        setErrorText(err?.message || "Не удалось загрузить личный кабинет.");
      } finally {
        if (mounted) setLoading(false);
      }
    }

    loadAccount();

    return () => {
      mounted = false;
    };
  }, [authReady, user]);

  const ordersStats = useMemo(() => {
    const total = orders.length;
    const totalAmount = orders.reduce((sum, order) => sum + calcOrderTotal(order), 0);
    return { total, totalAmount };
  }, [orders]);

  function startProfileEdit() {
    setProfileDraft({
      companyName,
      contactName,
      phone,
      telegram,
      unp
    });
    setProfileEditMode(true);
  }

  function cancelProfileEdit() {
    setProfileDraft({
      companyName,
      contactName,
      phone,
      telegram,
      unp
    });
    setProfileEditMode(false);
  }

  async function handleSaveProfile(e) {
    e.preventDefault();

    if (!user) return;

    setSavingProfile(true);
    setErrorText("");
    setMessage("");

    try {
      const payload = {
        id: user.id,
        email: user.email || null,
        company_name: profileDraft.companyName.trim() || null,
        contact_name: profileDraft.contactName.trim() || null,
        phone: profileDraft.phone.trim() || null,
        telegram: profileDraft.telegram.trim() || null,
        unp: profileDraft.unp.trim() || null
      };

      const { error } = await supabase.from("profiles").upsert(payload);
      if (error) throw error;

      setCompanyName(profileDraft.companyName);
      setContactName(profileDraft.contactName);
      setPhone(profileDraft.phone);
      setTelegram(profileDraft.telegram);
      setUnp(profileDraft.unp);

      setProfile((prev) =>
        prev
          ? {
              ...prev,
              company_name: profileDraft.companyName.trim() || null,
              contact_name: profileDraft.contactName.trim() || null,
              phone: profileDraft.phone.trim() || null,
              telegram: profileDraft.telegram.trim() || null,
              unp: profileDraft.unp.trim() || null
            }
          : prev
      );

      setProfileEditMode(false);
      setMessage("Данные профиля сохранены.");
    } catch (err) {
      console.error("Profile save error:", err);
      setErrorText(err?.message || "Не удалось сохранить данные.");
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleLogout() {
    await supabase.auth.signOut();
    router.push("/");
    router.refresh();
  }

  function isOrderLocked(order) {
    return !!order.invoice_url && order.status === "processed";
  }

  function startOrderEdit(orderId) {
    setOrders((prev) =>
      prev.map((order) =>
        order.id !== orderId
          ? order
          : {
              ...order,
              order_items: (order.order_items || []).map((item) => ({
                ...item,
                order_qty: Number(item.order_qty) || 1,
                request_price_mode: item.requested_price_byn !== null
              }))
            }
      )
    );
    setEditingOrderId(orderId);
  }

  function cancelOrderEdit() {
    if (!editingOrderId) return;

    setOrders((prev) =>
      prev.map((order) => {
        if (order.id !== editingOrderId) return order;
        const originalOrder = originalOrders.find((x) => x.id === editingOrderId);
        return originalOrder ? { ...originalOrder } : order;
      })
    );

    setEditingOrderId(null);
  }

  function changeOrderComment(orderId, nextValue) {
    setOrders((prev) =>
      prev.map((order) =>
        order.id !== orderId
          ? order
          : {
              ...order,
              customer_comment: nextValue
            }
      )
    );
  }

  function removeItemFromOrder(orderId, itemId) {
    setOrders((prev) =>
      prev.map((order) =>
        order.id !== orderId
          ? order
          : {
              ...order,
              order_items: (order.order_items || []).filter((item) => item.id !== itemId)
            }
      )
    );
  }

  function toggleRequestPrice(orderId, itemId) {
    setOrders((prev) =>
      prev.map((order) =>
        order.id !== orderId
          ? order
          : {
              ...order,
              order_items: (order.order_items || []).map((item) =>
                item.id !== itemId
                  ? item
                  : {
                      ...item,
                      request_price_mode: !item.request_price_mode
                    }
              )
            }
      )
    );
  }

  function updateOrderItemField(orderId, itemId, field, value) {
    setOrders((prev) =>
      prev.map((order) =>
        order.id !== orderId
          ? order
          : {
              ...order,
              order_items: (order.order_items || []).map((item) => {
                if (item.id !== itemId) return item;

                if (field === "order_qty") {
                  return { ...item, order_qty: Math.max(1, Number(value) || 1) };
                }

                if (field === "requested_price_byn") {
                  return {
                    ...item,
                    requested_price_byn: value === "" ? null : Number(value) || 0
                  };
                }

                return { ...item, [field]: value };
              })
            }
      )
    );
  }

  async function handleSaveOrder(order) {
    try {
      setSavingOrderId(order.id);
      setErrorText("");
      setMessage("");

      const { error: orderUpdateError } = await supabase
        .from("orders")
        .update({
          customer_comment: order.customer_comment || null
        })
        .eq("id", order.id);

      if (orderUpdateError) throw orderUpdateError;

      const currentItems = order.order_items || [];

      const { data: dbItems, error: readError } = await supabase
        .from("order_items")
        .select("id")
        .eq("order_id", order.id);

      if (readError) throw readError;

      const dbIds = (dbItems || []).map((x) => x.id);
      const existingItems = currentItems.filter((item) => !item.isNew);
      const newItems = currentItems.filter((item) => item.isNew);

      const currentExistingIds = existingItems.map((x) => x.id);
      const idsToDelete = dbIds.filter((id) => !currentExistingIds.includes(id));

      for (const item of existingItems) {
        const { error: updateError } = await supabase
          .from("order_items")
          .update({
            order_qty: Number(item.order_qty) || 1,
            requested_price_byn:
              item.requested_price_byn === null || item.requested_price_byn === ""
                ? null
                : Number(item.requested_price_byn) || 0
          })
          .eq("id", item.id)
          .eq("order_id", order.id);

        if (updateError) throw updateError;
      }

      if (newItems.length > 0) {
        const insertPayload = newItems.map((item) => ({
          order_id: order.id,
          brand: item.brand || null,
          pn: item.pn || null,
          name: item.name || null,
          order_qty: Number(item.order_qty) || 1,
          stock_qty: item.stock_qty || null,
          price_byn: Number(item.price_byn) || 0,
          display_price:
            Number(item.price_byn) > 0
              ? `${Number(item.price_byn).toFixed(2)} BYN`
              : "По запросу",
          requested_price_byn:
            item.requested_price_byn === null || item.requested_price_byn === ""
              ? null
              : Number(item.requested_price_byn) || 0
        }));

        const { error: insertError } = await supabase
          .from("order_items")
          .insert(insertPayload);

        if (insertError) throw insertError;
      }

      if (idsToDelete.length > 0) {
        const { error: deleteError } = await supabase
          .from("order_items")
          .delete()
          .in("id", idsToDelete);

        if (deleteError) throw deleteError;
      }

      const refreshedOrders = orders.map((currentOrder) =>
        currentOrder.id === order.id
          ? {
              ...currentOrder,
              customer_comment: order.customer_comment || null,
              order_items: currentItems.map((item) => ({
                ...item,
                request_price_mode: false
              }))
            }
          : currentOrder
      );

      setOrders(refreshedOrders);
      setOriginalOrders(refreshedOrders);
      setEditingOrderId(null);
      setMessage(`Заявка #${order.id} сохранена.`);
    } catch (err) {
      console.error("Order save error:", err);
      setErrorText(err?.message || "Не удалось сохранить заявку.");
    } finally {
      setSavingOrderId(null);
    }
  }

  async function handleRequestInvoice(orderId) {
    try {
      setRequestingInvoiceId(orderId);
      setErrorText("");
      setMessage("");

      const { error } = await supabase
        .from("orders")
        .update({ invoice_requested: true })
        .eq("id", orderId);

      if (error) throw error;

      const nextOrders = orders.map((order) =>
        order.id === orderId ? { ...order, invoice_requested: true } : order
      );

      setOrders(nextOrders);
      setOriginalOrders(nextOrders);
      setMessage(`Запрос на счёт по заявке #${orderId} отправлен.`);
    } catch (err) {
      console.error("Invoice request error:", err);
      setErrorText(err?.message || "Не удалось запросить счёт.");
    } finally {
      setRequestingInvoiceId(null);
    }
  }

  if (!authReady || loading) {
    return (
      <div className="portal-secondary portal-account" style={pageWrapStyle}>
        <div style={pageInnerStyle}>
          <div style={{ display: "grid", gap: 16 }}>
            <div style={skeletonCardStyle} />
            <div style={skeletonCardStyle} />
            <div style={{ ...skeletonCardStyle, height: 220 }} />
          </div>
        </div>
      </div>
    );
  }

  if (!user) {
    return null;
  }

  return (
    <div className="portal-secondary portal-account" style={pageWrapStyle}>
      <div style={pageInnerStyle}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            gap: 16,
            alignItems: "center",
            flexWrap: "wrap",
            marginBottom: 20
          }}
        >
          <div>
            <h1 style={{ margin: 0, fontSize: 32 }}>Личный кабинет</h1>
            <p style={{ marginTop: 8, color: "var(--terminal-muted)" }}>
              Профиль компании и ваши заявки
            </p>
          </div>

          <button onClick={handleLogout} style={secondaryButtonStyle}>
            Выйти
          </button>
        </div>

        {message && (
          <div
            style={{
              marginBottom: 16,
              padding: 12,
              borderRadius: 10,
              border: "1px solid var(--terminal-green-border)",
              background: "var(--terminal-green-light)",
              color: "var(--terminal-green)"
            }}
          >
            {message}
          </div>
        )}

        {errorText && (
          <div
            style={{
              marginBottom: 16,
              padding: 12,
              borderRadius: 10,
              border: "1px solid var(--terminal-error-border)",
              background: "var(--terminal-error-light)",
              color: "var(--terminal-error)"
            }}
          >
            {errorText}
          </div>
        )}

        <div className="portal-account-top" style={topGridStyle}>
          <div style={cardStyle}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: 12,
                alignItems: "center",
                marginBottom: 18,
                flexWrap: "wrap"
              }}
            >
              <h2 style={{ margin: 0 }}>Профиль</h2>

              {!profileEditMode ? (
                <button onClick={startProfileEdit} style={secondaryButtonStyle}>
                  Редактировать
                </button>
              ) : null}
            </div>

            {!profileEditMode ? (
              <div style={{ display: "grid", gap: 14 }}>
                <InfoRow label="Компания" value={companyName || "—"} />
                <InfoRow label="Контактное лицо" value={contactName || "—"} />
              </div>
            ) : (
              <form onSubmit={handleSaveProfile} style={{ display: "grid", gap: 14 }}>
                <Field label="Email">
                  <input
                    value={profile?.email || user?.email || ""}
                    disabled
                    style={{ ...inputStyle, background: "var(--terminal-raised)", color: "var(--terminal-muted)" }}
                  />
                </Field>

                <Field label="Компания">
                  <input
                    value={profileDraft.companyName}
                    onChange={(e) =>
                      setProfileDraft((prev) => ({ ...prev, companyName: e.target.value }))
                    }
                    style={inputStyle}
                  />
                </Field>

                <Field label="Контактное лицо">
                  <input
                    value={profileDraft.contactName}
                    onChange={(e) =>
                      setProfileDraft((prev) => ({ ...prev, contactName: e.target.value }))
                    }
                    style={inputStyle}
                  />
                </Field>

                <Field label="УНП">
                  <input
                    value={profileDraft.unp}
                    onChange={(e) =>
                      setProfileDraft((prev) => ({ ...prev, unp: e.target.value }))
                    }
                    style={inputStyle}
                  />
                </Field>

                <Field label="Телефон">
                  <input
                    value={profileDraft.phone}
                    onChange={(e) =>
                      setProfileDraft((prev) => ({ ...prev, phone: e.target.value }))
                    }
                    style={inputStyle}
                  />
                </Field>

                <Field label="Telegram">
                  <input
                    value={profileDraft.telegram}
                    onChange={(e) =>
                      setProfileDraft((prev) => ({ ...prev, telegram: e.target.value }))
                    }
                    style={inputStyle}
                  />
                </Field>

                <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                  <button
                    type="submit"
                    disabled={savingProfile}
                    style={{
                      ...primaryButtonStyle,
                      background: savingProfile ? "var(--terminal-raised)" : "var(--terminal-accent)",
                      color: savingProfile ? "var(--terminal-text)" : "var(--terminal-accent-text)",
                      cursor: savingProfile ? "default" : "pointer"
                    }}
                  >
                    {savingProfile ? "Сохраняю..." : "Сохранить"}
                  </button>

                  <button
                    type="button"
                    onClick={cancelProfileEdit}
                    style={secondaryButtonStyle}
                  >
                    Отмена
                  </button>
                </div>
              </form>
            )}
          </div>

          <div style={cardStyle}>
            <h2 style={{ marginTop: 0, marginBottom: 16 }}>Сводка</h2>
            <InfoRow label="Всего заявок" value={orders.length} />
            <InfoRow
              label="Общая сумма заявок"
              value={`${ordersStats.totalAmount.toFixed(2)} BYN`}
            />
          </div>
        </div>

        <div style={{ marginTop: 24 }}>
          <div style={cardStyle}>
            <h2 style={{ marginTop: 0, marginBottom: 18 }}>Мои заявки</h2>

            {orders.length === 0 ? (
              <div style={{ color: "var(--terminal-muted)" }}>Заявок пока нет.</div>
            ) : (
              <div style={{ display: "grid", gap: 16 }}>
                {orders.map((order) => {
                  const isEditing = editingOrderId === order.id;
                  const hasInvoice = !!order.invoice_url;
                  const locked = isOrderLocked(order);

                  return (
                    <div
                      key={order.id}
                      style={{
                        border: "1px solid var(--terminal-border)",
                        borderRadius: 14,
                        padding: 16,
                        background: "var(--terminal-raised)"
                      }}
                    >
                      <div className="portal-responsive-grid"
                        style={{
                          display: "grid",
                          gridTemplateColumns: "minmax(320px, 1fr) minmax(240px, 380px) auto",
                          gap: 12,
                          alignItems: "start"
                        }}
                      >
                        <div style={{ fontWeight: 700, fontSize: 18 }}>
                          Заявка #{order.id} — {new Date(order.created_at).toLocaleString()}
                        </div>

                        {isEditing ? (
                          <textarea
                            value={order.customer_comment || ""}
                            onChange={(e) => changeOrderComment(order.id, e.target.value)}
                            placeholder="Комментарий к заявке"
                            rows={2}
                            style={{
                              width: "100%",
                              maxWidth: 380,
                              padding: "10px 12px",
                              border: "1px solid var(--terminal-border)",
                              borderRadius: 10,
                              fontSize: 14,
                              resize: "vertical",
                              boxSizing: "border-box"
                            }}
                          />
                        ) : (
                          <div style={{ maxWidth: 380 }}>
                            {order.customer_comment ? (
                              <InfoRow label="Комментарий к заявке" value={order.customer_comment} />
                            ) : (
                              <div style={{ fontSize: 13, color: "var(--terminal-muted)", paddingTop: 4 }}>
                                Без комментария
                              </div>
                            )}
                          </div>
                        )}

                        <div
                          style={{
                            display: "flex",
                            gap: 10,
                            alignItems: "center",
                            flexWrap: "wrap",
                            justifyContent: "flex-end"
                          }}
                        >
                          <StatusBadge status={order.status} />

                          {hasInvoice ? (
                            <a
                              href={order.invoice_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{
                                display: "inline-block",
                                padding: "10px 12px",
                                borderRadius: 10,
                                border: "1px solid var(--terminal-green-border)",
                                background: "var(--terminal-green-light)",
                                color: "var(--terminal-green)",
                                textDecoration: "none",
                                fontSize: 14
                              }}
                            >
                              Скачать счёт
                            </a>
                          ) : (
                            <button
                              onClick={() => handleRequestInvoice(order.id)}
                              disabled={requestingInvoiceId === order.id || order.invoice_requested}
                              style={{
                                ...secondaryButtonStyle,
                                border: order.invoice_requested ? "1px solid var(--terminal-border)" : "1px solid var(--terminal-border)",
                                background: order.invoice_requested ? "var(--terminal-raised)" : "var(--terminal-surface)",
                                color: "var(--terminal-text)",
                                cursor:
                                  requestingInvoiceId === order.id || order.invoice_requested
                                    ? "default"
                                    : "pointer"
                              }}
                            >
                              {order.invoice_requested
                                ? "Счёт запрошен"
                                : requestingInvoiceId === order.id
                                ? "Отправляю..."
                                : "Запросить счёт"}
                            </button>
                          )}
                        </div>
                      </div>

                      <div
                        style={{
                          marginTop: 12,
                          display: "flex",
                          justifyContent: "space-between",
                          gap: 12,
                          alignItems: "center",
                          flexWrap: "wrap"
                        }}
                      >
                        <div style={{ fontWeight: 700 }}>Позиции</div>

                        {isEditing ? (
                          <button
                            disabled
                            style={{
                              ...secondaryButtonStyle,
                              border: "1px solid var(--terminal-border)",
                              background: "var(--terminal-raised)",
                              color: "var(--terminal-muted)",
                              cursor: "not-allowed"
                            }}
                          >
                            Добавить позицию
                          </button>
                        ) : null}
                      </div>

                      <div style={{ marginTop: 12, display: "grid", gap: 8 }}>
                        {(order.order_items || []).map((item) => {
                          const itemTotal = calcItemTotal(item);
                          const unitPrice =
                            Number(item.price_byn) > 0
                              ? `${Number(item.price_byn).toFixed(2)} BYN`
                              : "По запросу";

                          return (
                            <div
                              key={item.id}
                              style={{
                                border: "1px solid var(--terminal-border)",
                                borderRadius: 12,
                                padding: 12,
                                background: "var(--terminal-surface)"
                              }}
                            >
                              {!isEditing ? (
                                <div className="portal-responsive-grid"
                                  style={{
                                    display: "grid",
                                    gridTemplateColumns: "120px 160px minmax(260px, 1fr) 120px 90px 140px 160px",
                                    gap: 12,
                                    alignItems: "start"
                                  }}
                                >
                                  <div style={cellStyle}>{item.brand || "—"}</div>
                                  <div style={cellStyle}>{item.pn || "—"}</div>
                                  <div style={cellStyle}>{item.name || "—"}</div>
                                  <div style={cellStyle}>Цена: {unitPrice}</div>
                                  <div style={cellStyle}>Шт: {item.order_qty || 0}</div>
                                  <div style={cellStyle}>Сумма: {itemTotal.toFixed(2)} BYN</div>
                                  <div style={cellStyle}>
                                    {item.requested_price_byn !== null &&
                                    item.requested_price_byn !== undefined
                                      ? `Цена клиента: ${Number(item.requested_price_byn).toFixed(2)} BYN`
                                      : "—"}
                                  </div>
                                </div>
                              ) : (
                                <div className="portal-responsive-grid"
                                  style={{
                                    display: "grid",
                                    gridTemplateColumns: "120px 160px minmax(220px, 1fr) 120px 120px 170px 140px",
                                    gap: 12,
                                    alignItems: "start"
                                  }}
                                >
                                  <div style={cellStyle}>{item.brand || "—"}</div>
                                  <div style={cellStyle}>{item.pn || "—"}</div>
                                  <div style={cellStyle}>{item.name || "—"}</div>
                                  <div style={cellStyle}>{unitPrice}</div>

                                  <div style={cellStyle}>
                                    <input
                                      type="number"
                                      min="1"
                                      value={item.order_qty}
                                      onChange={(e) =>
                                        updateOrderItemField(order.id, item.id, "order_qty", e.target.value)
                                      }
                                      style={cellInputStyle}
                                    />
                                  </div>

                                  <div>
                                    <button
                                      onClick={() => toggleRequestPrice(order.id, item.id)}
                                      style={secondaryButtonStyle}
                                    >
                                      {item.requested_price_byn !== null
                                        ? "Цена запрошена"
                                        : "Запросить цену"}
                                    </button>

                                    {(item.request_price_mode || item.requested_price_byn !== null) && (
                                      <input
                                        type="number"
                                        min="0"
                                        step="0.01"
                                        value={item.requested_price_byn ?? ""}
                                        onChange={(e) =>
                                          updateOrderItemField(
                                            order.id,
                                            item.id,
                                            "requested_price_byn",
                                            e.target.value
                                          )
                                        }
                                        placeholder="Ваша цена"
                                        style={{
                                          ...cellInputStyle,
                                          marginTop: 8
                                        }}
                                      />
                                    )}
                                  </div>

                                  <button
                                    onClick={() => removeItemFromOrder(order.id, item.id)}
                                    style={{
                                      padding: "8px 10px",
                                      borderRadius: 10,
                                      border: "1px solid var(--terminal-error-border)",
                                      background: "var(--terminal-surface)",
                                      color: "var(--terminal-error)",
                                      cursor: "pointer",
                                      fontSize: 13,
                                      width: "100%"
                                    }}
                                  >
                                    Удалить
                                  </button>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      {(order.order_items || []).length === 0 ? (
                        <div style={{ marginTop: 12, color: "var(--terminal-error)", fontSize: 14 }}>
                          В заявке не осталось позиций.
                        </div>
                      ) : null}

                      <div
                        style={{
                          marginTop: 14,
                          display: "flex",
                          justifyContent: "space-between",
                          gap: 12,
                          alignItems: "center",
                          flexWrap: "wrap"
                        }}
                      >
                        <div style={{ fontWeight: 700 }}>
                          Общая сумма: {calcOrderTotal(order).toFixed(2)} BYN
                        </div>

                        {!isEditing ? (
                          locked ? (
                            <button
                              disabled
                              style={{
                                ...secondaryButtonStyle,
                                border: "1px solid var(--terminal-border)",
                                background: "var(--terminal-raised)",
                                color: "var(--terminal-muted)",
                                cursor: "not-allowed"
                              }}
                            >
                              Редактирование недоступно
                            </button>
                          ) : (
                            <button
                              onClick={() => startOrderEdit(order.id)}
                              style={secondaryButtonStyle}
                            >
                              Редактировать
                            </button>
                          )
                        ) : (
                          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                            <button
                              onClick={() => handleSaveOrder(order)}
                              disabled={savingOrderId === order.id}
                              style={{
                                ...primaryButtonStyle,
                                background: savingOrderId === order.id ? "var(--terminal-raised)" : "var(--terminal-accent)",
                                color: savingOrderId === order.id ? "var(--terminal-text)" : "var(--terminal-accent-text)",
                                cursor: savingOrderId === order.id ? "default" : "pointer"
                              }}
                            >
                              {savingOrderId === order.id ? "Сохраняю..." : "Сохранить"}
                            </button>

                            <button onClick={cancelOrderEdit} style={secondaryButtonStyle}>
                              Отмена
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function calcItemTotal(item) {
  const price = Number(item.price_byn) || 0;
  const qty = Number(item.order_qty) || 0;
  return price * qty;
}

function calcOrderTotal(order) {
  return (order.order_items || []).reduce((sum, item) => {
    return sum + calcItemTotal(item);
  }, 0);
}

function StatusBadge({ status }) {
  const map = {
    new: { label: "Новая", bg: "var(--terminal-info-light)", color: "var(--terminal-info)" },
    in_progress: { label: "В работе", bg: "var(--terminal-amber-light)", color: "var(--terminal-amber)" },
    processed: { label: "Обработана", bg: "var(--terminal-green-light)", color: "var(--terminal-green)" },
    canceled: { label: "Отменена", bg: "var(--terminal-error-light)", color: "var(--terminal-error)" }
  };

  const item = map[status] || {
    label: STATUS_LABELS[status] || status,
    bg: "var(--terminal-raised)",
    color: "var(--terminal-sub)"
  };

  return (
    <span
      style={{
        display: "inline-block",
        padding: "6px 10px",
        borderRadius: 999,
        background: item.bg,
        color: item.color,
        fontSize: 12,
        fontWeight: 600,
        whiteSpace: "nowrap"
      }}
    >
      {item.label}
    </span>
  );
}

function Field({ label, children }) {
  return (
    <div>
      <div style={{ marginBottom: 8, fontSize: 13, color: "var(--terminal-muted)" }}>{label}</div>
      {children}
    </div>
  );
}

function InfoRow({ label, value }) {
  return (
    <div>
      <div style={{ fontSize: 12, color: "var(--terminal-muted)", marginBottom: 2 }}>{label}</div>
      <div
        style={{
          fontSize: 14,
          overflowWrap: "anywhere",
          wordBreak: "break-word"
        }}
      >
        {value}
      </div>
    </div>
  );
}

const pageWrapStyle = {
  width: "100%",
  padding: "24px 16px 60px",
  boxSizing: "border-box"
};

const pageInnerStyle = {
  width: "100%",
  maxWidth: 2240,
  margin: "0 auto"
};

const topGridStyle = {
  display: "grid",
  gridTemplateColumns: "minmax(420px, 1fr) minmax(280px, 420px)",
  gap: 24,
  alignItems: "start"
};

const cardStyle = {
  border: "1px solid var(--terminal-border)",
  borderRadius: 16,
  background: "var(--terminal-surface)",
  padding: 20,
  minWidth: 0
};

const skeletonCardStyle = {
  height: 120,
  borderRadius: 16,
  background: "var(--terminal-raised)",
  border: "1px solid var(--terminal-border)"
};

const inputStyle = {
  width: "100%",
  padding: "10px 12px",
  border: "1px solid var(--terminal-border)",
  borderRadius: 10,
  fontSize: 14,
  boxSizing: "border-box"
};

const cellInputStyle = {
  width: "100%",
  padding: "8px 10px",
  border: "1px solid var(--terminal-border)",
  borderRadius: 10,
  fontSize: 14,
  boxSizing: "border-box"
};

const primaryButtonStyle = {
  padding: "10px 14px",
  borderRadius: 10,
  border: "1px solid var(--terminal-border)",
  background: "var(--terminal-accent)",
  color: "var(--terminal-accent-text)",
  fontSize: 14,
  cursor: "pointer"
};

const secondaryButtonStyle = {
  padding: "10px 14px",
  borderRadius: 10,
  border: "1px solid var(--terminal-border)",
  background: "var(--terminal-surface)",
  color: "var(--terminal-text)",
  cursor: "pointer",
  fontSize: 14
};

const cellStyle = {
  fontSize: 14,
  lineHeight: 1.4,
  overflowWrap: "anywhere",
  wordBreak: "break-word"
};