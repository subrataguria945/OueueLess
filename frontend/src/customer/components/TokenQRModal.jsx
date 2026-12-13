import { useCustomer } from "../CustomerContext";
import { TokenQrCode } from "./TokenQrCode";

export function TokenQRModal() {
  const { qrModalOpen, setQrModalOpen, selectedTokenForQr, customerProfile } = useCustomer();

  if (!qrModalOpen || !selectedTokenForQr) return null;

  return (
    <div className="cst-modal-backdrop" onClick={() => setQrModalOpen(false)}>
      <div className="cst-modal-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="cst-modal-header">
          <h3 className="cst-modal-title">Digital Queue Token Pass</h3>
          <button
            type="button"
            className="cst-modal-close-btn"
            onClick={() => setQrModalOpen(false)}
          >
            ✕
          </button>
        </div>

        <div className="cst-modal-body">
          <div className="cst-qr-pass-container">
            {/* Token Number */}
            <h1 className="cst-qr-token-number">{selectedTokenForQr.tokenNumber}</h1>
            <h4 className="cst-qr-shop-name">{selectedTokenForQr.shopName}</h4>

            {/* Real Scannable QR Code */}
            <div className="cst-qr-box">
              <TokenQrCode token={selectedTokenForQr} customer={customerProfile} />
            </div>

            {/* Token Meta Grid */}
            <div
              style={{
                width: "100%",
                background: "var(--cst-surface-subtle)",
                borderRadius: "var(--cst-radius)",
                padding: "12px",
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: "8px",
                textAlign: "left",
                fontSize: "12.5px",
                marginBottom: "14px",
              }}
            >
              <div>
                <span style={{ color: "var(--cst-text-muted)" }}>Your Token:</span>
                <div style={{ fontWeight: 800, color: "var(--cst-primary)" }}>
                  {selectedTokenForQr.tokenNumber}
                </div>
              </div>
              <div>
                <span style={{ color: "var(--cst-text-muted)" }}>Now Serving:</span>
                <div style={{ fontWeight: 700, color: "var(--cst-text)" }}>
                  {selectedTokenForQr.currentServing || "--"}
                </div>
              </div>
              <div>
                <span style={{ color: "var(--cst-text-muted)" }}>People Ahead:</span>
                <div style={{ fontWeight: 800, color: "var(--cst-primary)" }}>
                  {selectedTokenForQr.peopleAhead ?? 0} ahead
                </div>
              </div>
              <div>
                <span style={{ color: "var(--cst-text-muted)" }}>Est. Turn:</span>
                <div style={{ fontWeight: 700, color: "var(--cst-green-text)" }}>
                  {selectedTokenForQr.estWait && selectedTokenForQr.estWait !== "--"
                    ? selectedTokenForQr.estWait
                    : selectedTokenForQr.estWaitMins
                    ? `~${selectedTokenForQr.estWaitMins} mins`
                    : "--"}
                </div>
              </div>
              <div>
                <span style={{ color: "var(--cst-text-muted)" }}>Service:</span>
                <div style={{ fontWeight: 700, color: "var(--cst-text)" }}>
                  {selectedTokenForQr.service || "Standard Service"}
                </div>
              </div>
              <div>
                <span style={{ color: "var(--cst-text-muted)" }}>Status:</span>
                <div style={{ fontWeight: 700, color: "var(--cst-primary)" }}>
                  {selectedTokenForQr.status}
                </div>
              </div>
            </div>

            <p className="cst-qr-instructions">
              Please present this QR code or token number when your turn is called at the service counter.
            </p>
          </div>
        </div>

        <div className="cst-modal-footer">
          <button
            type="button"
            className="cst-btn-modal-cancel"
            onClick={() => window.print()}
          >
            🖨️ Print Pass
          </button>
          <button
            type="button"
            className="cst-btn-modal-submit"
            onClick={() => setQrModalOpen(false)}
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

