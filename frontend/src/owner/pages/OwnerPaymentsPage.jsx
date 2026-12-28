import { useState, useEffect, useMemo, useCallback, useRef, useDeferredValue } from "react";
import { useNavigate } from "react-router";
import { useOwner } from "../useOwner";
import { fetchTokenPaymentStatus } from "../../payments/razorpayApi";
import "./OwnerPaymentsPage.css";

function formatInr(amount) {
  const n = Number(amount);
  if (!Number.isFinite(n) || n <= 0) return "₹0";
  const isWhole = Math.abs(n - Math.round(n)) < 0.001;
  return `₹${n.toLocaleString("en-IN", {
    minimumFractionDigits: isWhole ? 0 : 2,
    maximumFractionDigits: isWhole ? 0 : 2,
  })}`;
}

function getTokenNumericId(tok) {
  const raw = tok?.id ?? tok?.token_id ?? tok?.rawToken?.token_id ?? tok?.rawToken?.id;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function getTokenFee(tok, servicePriceByShopAndName) {
  const candidates = [
    tok?.price,
    tok?.servicePrice,
    tok?.service_price,
    tok?.amount,
    tok?.rawToken?.service_price,
    tok?.rawToken?.price,
    tok?.rawToken?.combo_price,
    tok?.rawToken?.fee,
  ];
  for (const c of candidates) {
    const n = Number(c);
    if (Number.isFinite(n) && n > 0) return n;
  }
  const key = `${tok?.shopId ?? ""}::${String(tok?.service || tok?.serviceName || "").trim().toLowerCase()}`;
  const fromCatalog = servicePriceByShopAndName?.get(key);
  if (Number.isFinite(fromCatalog) && fromCatalog > 0) return fromCatalog;
  return 0;
}

function escapeCsvCell(val) {
  const str = String(val ?? "");
  if (/[",\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function OwnerPaymentsPage() {
  const navigate = useNavigate();
  const {
    shops,
    queueByShop,
    servicesByShop,
    fetchOwnerShops,
    fetchShopTokens,
    fetchShopServices,
  } = useOwner();

  const [selectedShopId, setSelectedShopId] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [datePreset, setDatePreset] = useState("all"); // "all" | "today" | "7d" | "month" | "custom"
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const deferredSearch = useDeferredValue(searchQuery);
  const [visibleLimit, setVisibleLimit] = useState(15);
  const [showScrollTop, setShowScrollTop] = useState(false);
  const PAGE_SIZE = 15;
  const scrollWrapRef = useRef(null);
  const [paymentMap, setPaymentMap] = useState({}); // { [tokenId]: { is_paid, payments: [] } }
  const [isLoadingTokens, setIsLoadingTokens] = useState(false);
  const [detailRow, setDetailRow] = useState(null);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const exportMenuRef = useRef(null);

  useEffect(() => {
    if (!exportMenuOpen) return undefined;
    const onOutside = (e) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target)) {
        setExportMenuOpen(false);
      }
    };
    const onEsc = (e) => {
      if (e.key === "Escape") setExportMenuOpen(false);
    };
    document.addEventListener("mousedown", onOutside);
    document.addEventListener("keydown", onEsc);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      document.removeEventListener("keydown", onEsc);
    };
  }, [exportMenuOpen]);

  const checkedIdsRef = useRef(new Set());
  const isSyncingRef = useRef(false);

  useEffect(() => {
    if (!shops || shops.length === 0) {
      fetchOwnerShops?.().catch(() => {});
    } else if (!selectedShopId) {
      const firstId = shops[0]?.id ?? shops[0]?.shop_id;
      if (firstId != null) {
        setSelectedShopId(String(firstId));
      }
    }
  }, [shops, selectedShopId, fetchOwnerShops]);

  // Reset pagination whenever filters change
  useEffect(() => {
    setVisibleLimit(PAGE_SIZE);
    if (scrollWrapRef.current) {
      scrollWrapRef.current.scrollTop = 0;
    }
    setShowScrollTop(false);
  }, [selectedShopId, statusFilter, datePreset, dateFrom, dateTo, searchQuery]);

  const targetShops = useMemo(() => {
    const list = Array.isArray(shops) ? shops : [];
    if (!selectedShopId) return list.slice(0, 1);
    if (selectedShopId === "all") return list;
    return list.filter((s) => String(s.id ?? s.shop_id) === String(selectedShopId));
  }, [shops, selectedShopId]);

  // Build quick lookup map of shop service prices as fallback when token lacks fee field
  const servicePriceByShopAndName = useMemo(() => {
    const map = new Map();
    Object.entries(servicesByShop || {}).forEach(([sid, list]) => {
      const arr = Array.isArray(list) ? list : list?.services || [];
      arr.forEach((srv) => {
        const name = String(srv?.name || srv?.service_name || "").trim().toLowerCase();
        const price = Number(srv?.price ?? srv?.service_price);
        if (name && Number.isFinite(price) && price > 0) {
          map.set(`${sid}::${name}`, price);
        }
      });
    });
    return map;
  }, [servicesByShop]);

  const loadAllTokens = useCallback(
    async ({ silent = false, includeServices = false } = {}) => {
      if (!fetchShopTokens || targetShops.length === 0) return;
      if (!silent) setIsLoadingTokens(true);
      try {
        await Promise.allSettled(
          targetShops.map((s) => {
            const sid = s.id ?? s.shop_id;
            const tasks = [fetchShopTokens(sid, { silent: true })];
            if (includeServices && fetchShopServices) {
              tasks.push(fetchShopServices(sid, { silent: true }));
            }
            return Promise.allSettled(tasks);
          })
        );
      } finally {
        if (!silent) setIsLoadingTokens(false);
      }
    },
    [fetchShopTokens, fetchShopServices, targetShops]
  );

  // Initial load (with service prices once) + lightweight silent token refresh every 20s
  useEffect(() => {
    loadAllTokens({ silent: false, includeServices: true });
    const interval = setInterval(() => {
      if (document.visibilityState === "visible") {
        loadAllTokens({ silent: true, includeServices: false });
      }
    }, 20000);
    return () => clearInterval(interval);
  }, [loadAllTokens]);

  // Flatten real tokens across selected shops
  const allRows = useMemo(() => {
    const rows = [];
    targetShops.forEach((shop) => {
      const sid = String(shop.id ?? shop.shop_id);
      const shopQueue = queueByShop?.[sid] || queueByShop?.[Number(sid)] || [];
      const tokensList = Array.isArray(shopQueue) ? shopQueue : shopQueue?.tokens || [];
      tokensList.forEach((tok) => {
        const tokenId = getTokenNumericId(tok);
        const payInfo = tokenId ? paymentMap[tokenId] : null;
        const paymentsList = Array.isArray(payInfo?.payments) ? payInfo.payments : [];
        const latestPaid =
          paymentsList.find((p) => {
            const st = String(p?.status || p?.payment_status || "").toUpperCase();
            return st === "PAID" || st === "CAPTURED" || st === "SUCCESS";
          }) || paymentsList[0] || null;
        const isPaid = Boolean(payInfo?.is_paid || tok?.is_paid || tok?.isPaid);
        const fee = getTokenFee({ ...tok, shopId: sid }, servicePriceByShopAndName);
        const advanceFromOrder = latestPaid
          ? latestPaid.amount_inr != null
            ? Number(latestPaid.amount_inr)
            : latestPaid.amount != null
            ? Number(latestPaid.amount) / 100
            : 0
          : 0;
        const advance20 = advanceFromOrder > 0 ? advanceFromOrder : fee > 0 ? Math.round(fee * 0.2 * 100) / 100 : 0;
        const paidAmountInr = isPaid ? advance20 : 0;
        const queueStatus = String(tok.status || "WAITING").toUpperCase();
        const isCancelledQueue = queueStatus.includes("CANCEL");
        const payStatus = isPaid ? "SUCCESS" : isCancelledQueue ? "CANCELLED" : "PENDING";

        rows.push({
          key: `${sid}-${tokenId ?? tok.tokenNumber ?? Math.random()}`,
          shopId: sid,
          shopName: shop.name || shop.shop_name || `Shop #${sid}`,
          tokenId,
          tokenNumber: tok.tokenNumber || tok.token_str || tok.token_number || (tokenId ? `#${tokenId}` : "—"),
          customerName: tok.customerName || tok.customer_name || tok.user_name || "Customer",
          customerPhone: tok.customerPhone || tok.customer_phone || tok.phone || "",
          serviceName: tok.service || tok.serviceName || tok.service_name || "General Service",
          counterName: tok.counter || tok.counter_name || "Any Counter",
          status: queueStatus,
          payStatus,
          createdAt: tok.createdAt || tok.created_at || tok.slotDate || tok.slot_date || "",
          fee,
          advance20,
          isPaid,
          isCancelled: isCancelledQueue && !isPaid,
          isPending: !isPaid && !isCancelledQueue,
          paidAmountInr,
          paymentChecked: Boolean(payInfo),
          payments: paymentsList,
          latestPayment: latestPaid,
          rawToken: tok,
        });
      });
    });

    rows.sort((a, b) => {
      const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      if (tb !== ta) return tb - ta;
      return (b.tokenId || 0) - (a.tokenId || 0);
    });

    return rows;
  }, [targetShops, queueByShop, paymentMap, servicePriceByShopAndName]);

  const dateFilteredRows = useMemo(() => {
    if (datePreset === "all") return allRows;
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const endOfToday = startOfToday + 24 * 60 * 60 * 1000 - 1;

    let minMs = null;
    let maxMs = null;
    if (datePreset === "today") {
      minMs = startOfToday;
      maxMs = endOfToday;
    } else if (datePreset === "7d") {
      minMs = startOfToday - 6 * 24 * 60 * 60 * 1000;
      maxMs = endOfToday;
    } else if (datePreset === "month") {
      minMs = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
      maxMs = endOfToday;
    } else if (datePreset === "custom") {
      if (dateFrom) {
        const d = new Date(`${dateFrom}T00:00:00`);
        if (!isNaN(d.getTime())) minMs = d.getTime();
      }
      if (dateTo) {
        const d = new Date(`${dateTo}T23:59:59.999`);
        if (!isNaN(d.getTime())) maxMs = d.getTime();
      }
    }

    return allRows.filter((row) => {
      if (!row.createdAt) return false;
      const ms = new Date(row.createdAt).getTime();
      if (!Number.isFinite(ms)) return false;
      if (minMs !== null && ms < minMs) return false;
      if (maxMs !== null && ms > maxMs) return false;
      return true;
    });
  }, [allRows, datePreset, dateFrom, dateTo]);

  const filteredRows = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    return dateFilteredRows.filter((row) => {
      if (statusFilter === "paid" && !row.isPaid) return false;
      if (statusFilter === "pending" && !row.isPending) return false;
      if (statusFilter === "cancelled" && !row.isCancelled) return false;
      if (statusFilter === "completed" && row.status !== "COMPLETED") return false;
      if (!q) return true;
      return (
        String(row.customerName).toLowerCase().includes(q) ||
        String(row.customerPhone).toLowerCase().includes(q) ||
        String(row.tokenNumber).toLowerCase().includes(q) ||
        String(row.serviceName).toLowerCase().includes(q) ||
        String(row.shopName).toLowerCase().includes(q) ||
        String(row.latestPayment?.razorpay_payment_id || "").toLowerCase().includes(q) ||
        String(row.latestPayment?.order_id || "").toLowerCase().includes(q)
      );
    });
  }, [dateFilteredRows, statusFilter, deferredSearch]);

  const paginatedRows = useMemo(() => {
    return filteredRows.slice(0, visibleLimit);
  }, [filteredRows, visibleLimit]);
  const hasMoreRows = paginatedRows.length < filteredRows.length;

  const handleTableScroll = useCallback(() => {
    const el = scrollWrapRef.current;
    if (!el) return;
    setShowScrollTop(el.scrollTop > 120);
    if (hasMoreRows && el.scrollTop + el.clientHeight >= el.scrollHeight - 80) {
      setVisibleLimit((prev) => Math.min(filteredRows.length, prev + PAGE_SIZE));
    }
  }, [hasMoreRows, filteredRows.length]);

  // Silently check payment status ONCE per token ID on the VISIBLE page only (scales cleanly!)
  useEffect(() => {
    if (isSyncingRef.current) return;
    const toCheck = paginatedRows
      .filter((r) => r.tokenId && !checkedIdsRef.current.has(r.tokenId))
      .map((r) => r.tokenId);
    if (toCheck.length === 0) return;

    toCheck.forEach((id) => checkedIdsRef.current.add(id));
    isSyncingRef.current = true;

    (async () => {
      try {
        const results = await Promise.allSettled(
          toCheck.map((id) => fetchTokenPaymentStatus(id).then((res) => ({ id, res })))
        );
        const updates = {};
        results.forEach((r) => {
          if (r.status === "fulfilled" && r.value) {
            updates[r.value.id] = r.value.res;
          }
        });
        if (Object.keys(updates).length > 0) {
          setPaymentMap((prev) => ({ ...prev, ...updates }));
        }
      } finally {
        isSyncingRef.current = false;
      }
    })();
  }, [paginatedRows]);

  const summary = useMemo(() => {
    let totalBookingValue = 0;
    let totalAdvanceCollected = 0;
    let totalCounterPending = 0;
    let paidCount = 0;
    let pendingCount = 0;
    let cancelledCount = 0;
    dateFilteredRows.forEach((r) => {
      if (!r.status.includes("CANCEL")) {
        totalBookingValue += r.fee;
      }
      if (r.isPaid) {
        paidCount += 1;
        totalAdvanceCollected += r.paidAmountInr;
        if (!r.status.includes("CANCEL") && r.status !== "COMPLETED") {
          totalCounterPending += Math.max(0, r.fee - r.paidAmountInr);
        }
      } else if (r.isCancelled) {
        cancelledCount += 1;
      } else {
        pendingCount += 1;
        totalCounterPending += r.fee;
      }
    });
    return {
      totalBookingValue,
      totalAdvanceCollected,
      totalCounterPending,
      paidCount,
      pendingCount,
      cancelledCount,
    };
  }, [dateFilteredRows]);

  const handleExportExcel = () => {
    setExportMenuOpen(false);
    const headers = [
      "Token",
      "Shop",
      "Customer",
      "Phone",
      "Service",
      "Queue Status",
      "Payment Status",
      "Service Fee (INR)",
      "Advance Amount (INR)",
      "Remaining at Counter (INR)",
      "Razorpay Payment ID",
      "Order ID",
      "Date",
    ];
    // UTF-8 BOM ensures Excel opens ₹ and characters cleanly with zero garbling
    const lines = [
      headers.join(","),
      ...filteredRows.map((r) =>
        [
          r.tokenNumber,
          r.shopName,
          r.customerName,
          r.customerPhone,
          r.serviceName,
          r.status,
          r.payStatus,
          r.fee,
          r.isPaid ? r.paidAmountInr : r.advance20,
          Math.max(0, r.fee - (r.isPaid ? r.paidAmountInr : 0)),
          r.latestPayment?.razorpay_payment_id || "",
          r.latestPayment?.order_id || "",
          r.createdAt || "",
        ]
          .map(escapeCsvCell)
          .join(",")
      ),
    ];
    const blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "application/vnd.ms-excel;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `queueless-payments-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportPdf = () => {
    setExportMenuOpen(false);
    const escapeHtml = (val) =>
      String(val ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");

    const dateLabel =
      datePreset === "today"
        ? "Today"
        : datePreset === "7d"
        ? "Last 7 Days"
        : datePreset === "month"
        ? "This Month"
        : datePreset === "custom"
        ? `${dateFrom || "Start"} to ${dateTo || "Now"}`
        : "All Dates";

    const rowsHtml = filteredRows
      .map(
        (r) => `
        <tr>
          <td><strong>${escapeHtml(r.tokenNumber)}</strong></td>
          <td>${escapeHtml(r.customerName)}${r.customerPhone ? `<br/><small>${escapeHtml(r.customerPhone)}</small>` : ""}</td>
          <td>${escapeHtml(r.shopName)}<br/><small>${escapeHtml(r.serviceName)}</small></td>
          <td>${escapeHtml(formatInr(r.fee))}</td>
          <td>${escapeHtml(formatInr(r.isPaid ? r.paidAmountInr : r.advance20))}</td>
          <td>${escapeHtml(formatInr(Math.max(0, r.fee - (r.isPaid ? r.paidAmountInr : 0))))}</td>
          <td><span class="badge ${r.isPaid ? "paid" : r.isCancelled ? "cancel" : "pend"}">${escapeHtml(r.payStatus)}</span></td>
          <td><small>${escapeHtml(r.latestPayment?.razorpay_payment_id || r.latestPayment?.order_id || "—")}</small></td>
          <td><small>${r.createdAt ? escapeHtml(new Date(r.createdAt).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })) : "—"}</small></td>
        </tr>`
      )
      .join("");

    const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>QueueLess Payment History</title>
  <style>
    body { font-family: Arial, Helvetica, sans-serif; padding: 24px; color: #0f172a; }
    h1 { margin: 0 0 4px; font-size: 20px; color: #1665d8; }
    .meta { font-size: 12px; color: #64748b; margin-bottom: 16px; }
    .kpis { display: flex; gap: 12px; margin-bottom: 18px; }
    .kpi { flex: 1; border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 12px; }
    .kpi span { display: block; font-size: 11px; color: #64748b; }
    .kpi strong { font-size: 16px; color: #0f172a; }
    table { width: 100%; border-collapse: collapse; font-size: 11.5px; }
    th, td { border: 1px solid #e2e8f0; padding: 7px 8px; text-align: left; vertical-align: top; }
    th { background: #f1f5f9; font-size: 11px; text-transform: uppercase; letter-spacing: 0.3px; }
    small { color: #64748b; }
    .badge { padding: 2px 6px; border-radius: 999px; font-size: 10px; font-weight: 700; }
    .badge.paid { background: #dcfce7; color: #15803d; }
    .badge.cancel { background: #fee2e2; color: #b91c1c; }
    .badge.pend { background: #fef3c7; color: #b45309; }
    @media print { body { padding: 8px; } }
  </style>
</head>
<body>
  <h1>QueueLess — Payment History Report</h1>
  <div class="meta">Filter: ${escapeHtml(dateLabel)} &nbsp;|&nbsp; Records: ${filteredRows.length} &nbsp;|&nbsp; Generated: ${escapeHtml(new Date().toLocaleString("en-IN"))}</div>
  <div class="kpis">
    <div class="kpi"><span>Advance Collected (Online)</span><strong>${escapeHtml(formatInr(summary.totalAdvanceCollected))}</strong></div>
    <div class="kpi"><span>Remaining at Counter</span><strong>${escapeHtml(formatInr(summary.totalCounterPending))}</strong></div>
    <div class="kpi"><span>Total Booking Value</span><strong>${escapeHtml(formatInr(summary.totalBookingValue))}</strong></div>
    <div class="kpi"><span>Success / Pending / Cancelled</span><strong>${summary.paidCount} / ${summary.pendingCount} / ${summary.cancelledCount}</strong></div>
  </div>
  <table>
    <thead>
      <tr>
        <th>Token</th><th>Customer</th><th>Shop &amp; Service</th><th>Total</th><th>Advance</th><th>Shop Bal.</th><th>Status</th><th>Ref ID</th><th>Date</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>
</body>
</html>`;

    const win = window.open("", "_blank", "width=1024,height=720");
    if (!win) return;
    win.document.open();
    win.document.write(html);
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 250);
  };

  return (
    <div className="adm-page-body">
      <div
        className="adm-page-header"
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          gap: "12px",
          flexWrap: "wrap",
        }}
      >
        <div>
          <h1 className="adm-page-title">Customer Payments</h1>
          <p className="adm-page-desc">
            Track live 20% online advances, remaining counter balances, and Razorpay receipts for your shops.
          </p>
        </div>

        <div style={{ display: "flex", gap: "10px", alignItems: "center", flexWrap: "wrap" }}>
          <span className="own-pay-live-dot">● Auto-updating live</span>
          <div ref={exportMenuRef} style={{ position: "relative" }}>
            <button
              type="button"
              className="adm-btn adm-btn-secondary"
              onClick={() => setExportMenuOpen((v) => !v)}
              disabled={filteredRows.length === 0}
              aria-expanded={exportMenuOpen}
            >
              Download ▾
            </button>
            {exportMenuOpen && (
              <div
                style={{
                  position: "absolute",
                  right: 0,
                  top: "calc(100% + 6px)",
                  minWidth: "165px",
                  background: "var(--adm-surface, #ffffff)",
                  border: "1px solid var(--adm-border, #e2e8f0)",
                  borderRadius: "10px",
                  boxShadow: "0 12px 28px rgba(15, 23, 42, 0.16)",
                  padding: "6px",
                  zIndex: 50,
                  display: "flex",
                  flexDirection: "column",
                  gap: "2px",
                }}
              >
                <button
                  type="button"
                  className="adm-btn adm-btn-sm adm-btn-secondary"
                  style={{ width: "100%", justifyContent: "flex-start", border: "none", textAlign: "left" }}
                  onClick={handleExportPdf}
                >
                  📄 Download PDF
                </button>
                <button
                  type="button"
                  className="adm-btn adm-btn-sm adm-btn-secondary"
                  style={{ width: "100%", justifyContent: "flex-start", border: "none", textAlign: "left" }}
                  onClick={handleExportExcel}
                >
                  📊 Download Excel
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Properly styled 4-column KPI Grid */}
      <div className="own-pay-kpi-grid">
        <div className="own-pay-kpi-card">
          <div className="own-pay-kpi-label">Advance Collected (Online)</div>
          <div className="own-pay-kpi-value green">{formatInr(summary.totalAdvanceCollected)}</div>
          <div className="own-pay-kpi-sub">
            {summary.paidCount} success payment{summary.paidCount === 1 ? "" : "s"}
          </div>
        </div>

        <div className="own-pay-kpi-card">
          <div className="own-pay-kpi-label">Remaining at Counter</div>
          <div className="own-pay-kpi-value amber">{formatInr(summary.totalCounterPending)}</div>
          <div className="own-pay-kpi-sub">Balance to collect at shop</div>
        </div>

        <div className="own-pay-kpi-card">
          <div className="own-pay-kpi-label">Total Booking Value</div>
          <div className="own-pay-kpi-value">{formatInr(summary.totalBookingValue)}</div>
          <div className="own-pay-kpi-sub">Excludes cancelled tokens</div>
        </div>

        <div className="own-pay-kpi-card">
          <div className="own-pay-kpi-label">Cancelled / Pending</div>
          <div className={`own-pay-kpi-value ${summary.cancelledCount > 0 ? "red" : ""}`}>
            {summary.cancelledCount} / {summary.pendingCount}
          </div>
          <div className="own-pay-kpi-sub">Cancelled vs pending payments</div>
        </div>
      </div>

      {/* Controls Toolbar */}
      <div className="adm-panel" style={{ marginBottom: "18px" }}>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: "12px",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
            <select
              className="adm-input"
              value={selectedShopId}
              onChange={(e) => setSelectedShopId(e.target.value)}
              style={{ width: "auto", minWidth: "180px" }}
              aria-label="Filter by shop"
            >
              <option value="all">All Shops ({shops?.length || 0})</option>
              {(shops || []).map((s) => (
                <option key={s.id ?? s.shop_id} value={String(s.id ?? s.shop_id)}>
                  {s.name || s.shop_name}
                </option>
              ))}
            </select>

            {[
              { id: "all", label: `All (${dateFilteredRows.length})` },
              { id: "paid", label: `Success (${summary.paidCount})` },
              { id: "pending", label: `Pending (${summary.pendingCount})` },
              { id: "cancelled", label: `Cancelled (${summary.cancelledCount})` },
              { id: "completed", label: "Completed" },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                className={`adm-btn adm-btn-sm ${
                  statusFilter === f.id ? "adm-btn-primary" : "adm-btn-secondary"
                }`}
                onClick={() => setStatusFilter(f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div
            style={{
              position: "relative",
              display: "flex",
              alignItems: "center",
              flex: "1 1 300px",
              minWidth: "240px",
              maxWidth: "420px",
            }}
          >
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="var(--adm-text-muted, #64748b)"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              style={{ position: "absolute", left: "12px", pointerEvents: "none" }}
            >
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input
              type="text"
              className="adm-input"
              placeholder="Search token, customer, service, or ID..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{
                width: "100%",
                paddingLeft: "36px",
                paddingRight: searchQuery ? "34px" : "12px",
              }}
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setSearchQuery("")}
                style={{
                  position: "absolute",
                  right: "8px",
                  width: "22px",
                  height: "22px",
                  borderRadius: "50%",
                  border: "none",
                  background: "var(--adm-surface-alt, #e2e8f0)",
                  color: "var(--adm-text-muted, #475569)",
                  fontSize: "12px",
                  lineHeight: 1,
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: "pointer",
                  padding: 0,
                }}
              >
                ✕
              </button>
            )}
          </div>
        </div>

        {/* Date Filter Row */}
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: "8px",
            alignItems: "center",
            marginTop: "12px",
            paddingTop: "12px",
            borderTop: "1px solid var(--adm-border, #e2e8f0)",
          }}
        >
          <span style={{ fontSize: "12.5px", fontWeight: 600, color: "var(--adm-text-muted)", marginRight: "4px" }}>
            Date:
          </span>
          {[
            { id: "all", label: "All Dates" },
            { id: "today", label: "Today" },
            { id: "7d", label: "Last 7 Days" },
            { id: "month", label: "This Month" },
            { id: "custom", label: "Custom Range" },
          ].map((dp) => (
            <button
              key={dp.id}
              type="button"
              className={`adm-btn adm-btn-sm ${
                datePreset === dp.id ? "adm-btn-primary" : "adm-btn-secondary"
              }`}
              onClick={() => {
                setDatePreset(dp.id);
                if (dp.id !== "custom") {
                  setDateFrom("");
                  setDateTo("");
                }
              }}
            >
              {dp.label}
            </button>
          ))}

          {datePreset === "custom" && (
            <div style={{ display: "inline-flex", alignItems: "center", gap: "8px", flexWrap: "wrap", marginLeft: "4px" }}>
              <input
                type="date"
                className="adm-input"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                style={{ width: "auto", padding: "5px 10px", fontSize: "12.5px" }}
                aria-label="From date"
              />
              <span style={{ fontSize: "12px", color: "var(--adm-text-muted)" }}>to</span>
              <input
                type="date"
                className="adm-input"
                value={dateTo}
                min={dateFrom || undefined}
                onChange={(e) => setDateTo(e.target.value)}
                style={{ width: "auto", padding: "5px 10px", fontSize: "12.5px" }}
                aria-label="To date"
              />
              {(dateFrom || dateTo) && (
                <button
                  type="button"
                  className="adm-btn adm-btn-sm adm-btn-secondary"
                  onClick={() => {
                    setDateFrom("");
                    setDateTo("");
                    setDatePreset("all");
                  }}
                >
                  Clear
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Payments Table (scrollable with hidden scrollbar + auto infinite pagination) */}
      <div className="adm-panel" style={{ padding: 0, overflow: "hidden" }}>
        <div
          className="own-pay-scroll-wrap"
          ref={scrollWrapRef}
          onScroll={handleTableScroll}
        >
          <table className="adm-table" style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr>
                <th>Token</th>
                <th>Customer</th>
                <th>Shop &amp; Service</th>
                <th>Fee Breakdown</th>
                <th>Payment</th>
                <th>Queue Status</th>
                <th style={{ textAlign: "right" }}>Controls</th>
              </tr>
            </thead>
            <tbody>
              {paginatedRows.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: "center", padding: "36px 16px", color: "var(--adm-text-muted)" }}>
                    {isLoadingTokens ? "Loading shop bookings & payments..." : "No matching payment records found."}
                  </td>
                </tr>
              ) : (
                paginatedRows.map((row) => (
                  <tr key={row.key}>
                    <td>
                      <div style={{ fontWeight: 700, color: "var(--adm-text)" }}>{row.tokenNumber}</div>
                      {row.createdAt && (
                        <div style={{ fontSize: "11.5px", color: "var(--adm-text-muted)" }}>
                          {new Date(row.createdAt).toLocaleString("en-IN", {
                            day: "2-digit",
                            month: "short",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </div>
                      )}
                    </td>

                    <td>
                      <div style={{ fontWeight: 600, color: "var(--adm-text)" }}>{row.customerName}</div>
                      {row.customerPhone && (
                        <div style={{ fontSize: "12px", color: "var(--adm-text-muted)" }}>{row.customerPhone}</div>
                      )}
                    </td>

                    <td>
                      <div style={{ fontWeight: 600, color: "var(--adm-text)" }}>{row.serviceName}</div>
                      <div style={{ fontSize: "12px", color: "var(--adm-text-muted)" }}>{row.shopName}</div>
                    </td>

                    <td>
                      <div style={{ fontSize: "12.5px", color: "var(--adm-text)" }}>
                        <strong>Total:</strong> {formatInr(row.fee)}
                      </div>
                      <div style={{ fontSize: "11.5px", color: "#4f46e5", fontWeight: 600 }}>
                        Advance: {formatInr(row.isPaid ? row.paidAmountInr : row.advance20)}
                      </div>
                    </td>

                    <td>
                      <span
                        className="adm-badge"
                        style={
                          row.isPaid
                            ? { background: "rgba(22, 163, 74, 0.14)", color: "#15803d", border: "1px solid rgba(22, 163, 74, 0.3)" }
                            : row.isCancelled
                            ? { background: "rgba(239, 68, 68, 0.14)", color: "#dc2626", border: "1px solid rgba(239, 68, 68, 0.3)" }
                            : { background: "rgba(245, 158, 11, 0.14)", color: "#b45309", border: "1px solid rgba(245, 158, 11, 0.3)" }
                        }
                      >
                        {row.isPaid ? "● SUCCESS" : row.isCancelled ? "● CANCELLED" : "● PENDING"}
                      </span>
                      {row.latestPayment?.razorpay_payment_id && (
                        <div style={{ fontSize: "11px", color: "var(--adm-text-muted)", marginTop: "3px" }}>
                          {row.latestPayment.razorpay_payment_id}
                        </div>
                      )}
                    </td>

                    <td>
                      <span className="adm-badge adm-badge-neutral">{row.status}</span>
                    </td>

                    <td style={{ textAlign: "right" }}>
                      <div style={{ display: "inline-flex", gap: "6px", flexWrap: "wrap", justifyContent: "flex-end" }}>
                        <button
                          type="button"
                          className="adm-btn adm-btn-sm adm-btn-secondary"
                          onClick={() => setDetailRow(row)}
                        >
                          Details
                        </button>
                        <button
                          type="button"
                          className="adm-btn adm-btn-sm adm-btn-primary"
                          onClick={() => navigate("/owner/queue")}
                        >
                          Manage
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Clean Scroll Pagination Footer */}
        {filteredRows.length > 0 && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "12px",
              flexWrap: "wrap",
              padding: "12px 18px",
              borderTop: "1px solid var(--adm-border, #e2e8f0)",
              fontSize: "13px",
              color: "var(--adm-text-muted)",
            }}
          >
            <span>
              Showing <strong>{paginatedRows.length}</strong> of{" "}
              <strong>{filteredRows.length}</strong> records
              {hasMoreRows ? " • Scroll down to load more" : " • All loaded"}
            </span>

            {showScrollTop && (
              <button
                type="button"
                className="adm-btn adm-btn-sm adm-btn-secondary"
                onClick={() => scrollWrapRef.current?.scrollTo({ top: 0, behavior: "smooth" })}
              >
                ↑ Top
              </button>
            )}
          </div>
        )}
      </div>

      {/* Payment Details Modal */}
      {detailRow && (
        <div
          className="adm-modal-backdrop"
          onClick={() => setDetailRow(null)}
          style={{ position: "fixed", inset: 0, zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: "16px", background: "rgba(15, 23, 42, 0.55)" }}
        >
          <div
            className="adm-card"
            onClick={(e) => e.stopPropagation()}
            style={{ width: "100%", maxWidth: "520px", padding: "22px", borderRadius: "16px" }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "14px" }}>
              <h3 style={{ margin: 0, fontSize: "17px", color: "var(--adm-text)" }}>
                Payment Details — {detailRow.tokenNumber}
              </h3>
              <button type="button" className="adm-btn adm-btn-sm adm-btn-secondary" onClick={() => setDetailRow(null)}>
                Close
              </button>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "8px", fontSize: "13px", marginBottom: "16px" }}>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "var(--adm-text-muted)" }}>Customer</span>
                <strong>{detailRow.customerName}</strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "var(--adm-text-muted)" }}>Shop / Service</span>
                <strong>{detailRow.shopName} · {detailRow.serviceName}</strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "var(--adm-text-muted)" }}>Total Service Fee</span>
                <strong>{formatInr(detailRow.fee)}</strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "var(--adm-text-muted)" }}>Online Advance ({detailRow.isPaid ? "Paid" : detailRow.payStatus})</span>
                <strong style={{ color: detailRow.isPaid ? "#16a34a" : undefined }}>
                  {formatInr(detailRow.isPaid ? detailRow.paidAmountInr : detailRow.advance20)}
                </strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "var(--adm-text-muted)" }}>Remaining at Shop</span>
                <strong>{formatInr(Math.max(0, detailRow.fee - detailRow.paidAmountInr))}</strong>
              </div>
            </div>

            <h4 style={{ margin: "0 0 8px", fontSize: "13.5px", color: "var(--adm-text)" }}>
              Razorpay Transactions ({detailRow.payments.length})
            </h4>

            {detailRow.payments.length === 0 ? (
              <div style={{ fontSize: "13px", color: "var(--adm-text-muted)", padding: "12px", borderRadius: "10px", border: "1px dashed var(--adm-border)" }}>
                No Razorpay payment transaction recorded for this token yet.
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: "8px", maxHeight: "220px", overflowY: "auto" }}>
                {detailRow.payments.map((p, idx) => (
                  <div
                    key={p.payment_id ?? p.id ?? p.order_id ?? idx}
                    style={{
                      padding: "10px 12px",
                      borderRadius: "10px",
                      border: "1px solid var(--adm-border)",
                      fontSize: "12px",
                      display: "flex",
                      flexDirection: "column",
                      gap: "3px",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 700 }}>
                      <span>{p.amount_inr != null ? formatInr(p.amount_inr) : formatInr((p.amount || 0) / 100)}</span>
                      <span>{String(p.status || p.payment_status || "PENDING").toUpperCase()}</span>
                    </div>
                    {p.razorpay_payment_id && <div>Payment ID: <code>{p.razorpay_payment_id}</code></div>}
                    {p.order_id && <div>Order ID: <code>{p.order_id}</code></div>}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
