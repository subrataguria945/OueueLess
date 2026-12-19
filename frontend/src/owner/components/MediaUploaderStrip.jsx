import { useState, useRef } from "react";
import { uploadShopMediaViaSignature } from "../../shopUtils";

/**
 * Reusable Photo & Video uploader (uses POST /shops/{shop_id}/media/signature -> Cloudinary)
 * for both Simple Services (folder_suffix: "services") and Combo Packs (folder_suffix: "combos").
 */
export function MediaUploaderStrip({
  shopId = null,
  folderSuffix = "services",
  media = [],
  onChange,
  title = "Add Photo or Video (Optional)",
  subtitle = "Upload a photo or video, or paste a link.",
  compact = false,
}) {
  const fileInputRef = useRef(null);
  const [mediaTypeInput, setMediaTypeInput] = useState("IMAGE");
  const [mediaUrlInput, setMediaUrlInput] = useState("");
  const [mediaThumbInput, setMediaThumbInput] = useState("");
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");

  const handleFileSelect = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setUploadError("");
    setIsUploading(true);
    const uploaded = await uploadShopMediaViaSignature(shopId, file, { folderSuffix });
    setIsUploading(false);

    if (!uploaded?.ok) {
      setUploadError(uploaded?.error || "Could not upload media file.");
      return;
    }

    onChange([
      ...(Array.isArray(media) ? media : []),
      {
        mediaType: uploaded.mediaType,
        mediaUrl: uploaded.mediaUrl,
        thumbnailUrl: uploaded.thumbnailUrl || null,
        publicId: uploaded.publicId || null,
        pendingFile: uploaded.pendingFile || null,
        displayOrder: Array.isArray(media) ? media.length : 0,
      },
    ]);
  };

  const handleAddLink = () => {
    const cleanUrl = mediaUrlInput.trim();
    if (!cleanUrl) return;
    setUploadError("");
    onChange([
      ...(Array.isArray(media) ? media : []),
      {
        mediaType: mediaTypeInput,
        mediaUrl: cleanUrl,
        thumbnailUrl: mediaThumbInput.trim() || null,
        publicId: null,
        displayOrder: Array.isArray(media) ? media.length : 0,
      },
    ]);
    setMediaUrlInput("");
    setMediaThumbInput("");
  };

  const handleRemove = (idx) => {
    onChange(
      (Array.isArray(media) ? media : [])
        .filter((_, i) => i !== idx)
        .map((item, order) => ({ ...item, displayOrder: order }))
    );
  };

  return (
    <div className={compact ? "own-srv-media-box" : "own-combo-subbox"}>
      <div className="own-section-head">
        <div>
          <strong style={{ fontSize: compact ? "12.5px" : "13px", color: "var(--adm-text)" }}>
            {title}
          </strong>
          {subtitle && (
            <div style={{ fontSize: "11.5px", color: "var(--adm-text-muted)" }}>
              {subtitle}
            </div>
          )}
        </div>
        <button
          type="button"
          className="adm-btn adm-btn-sm adm-btn-secondary"
          disabled={isUploading}
          onClick={() => fileInputRef.current?.click()}
        >
          {isUploading ? "Uploading..." : "📷 Upload Photo / Video"}
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*,video/*"
          style={{ display: "none" }}
          onChange={handleFileSelect}
        />
      </div>

      {uploadError && (
        <div className="adm-alert adm-alert-danger" style={{ padding: "8px 10px", fontSize: "12px" }}>
          <span>⚠️ {uploadError}</span>
        </div>
      )}

      <div className="own-combo-media-add">
        <select
          className="adm-select"
          value={mediaTypeInput}
          onChange={(e) => setMediaTypeInput(e.target.value)}
        >
          <option value="IMAGE">Photo</option>
          <option value="VIDEO">Video</option>
        </select>
        <input
          type="text"
          className="adm-input"
          placeholder="Paste photo or video link"
          value={mediaUrlInput}
          onChange={(e) => setMediaUrlInput(e.target.value)}
        />
        <input
          type="text"
          className="adm-input"
          placeholder="Cover photo link (optional)"
          value={mediaThumbInput}
          onChange={(e) => setMediaThumbInput(e.target.value)}
        />
        <button
          type="button"
          className="adm-btn adm-btn-sm adm-btn-secondary"
          onClick={handleAddLink}
        >
          + Add
        </button>
      </div>

      {Array.isArray(media) && media.length > 0 && (
        <div className="own-combo-media-strip">
          {media.map((m, idx) => {
            const mType = m.mediaType || m.media_type || "IMAGE";
            const mUrl = m.mediaUrl || m.media_url || "";
            const mThumb = m.thumbnailUrl || m.thumbnail_url || null;
            return (
              <div key={`${mUrl.slice(0, 24)}-${idx}`} className="own-combo-media-card">
                <div className="own-combo-media-thumb">
                  {mType === "IMAGE" ? (
                    <img src={mThumb || mUrl} alt={`Media ${idx + 1}`} />
                  ) : (
                    <span>🎬 VIDEO</span>
                  )}
                </div>
                <div className="own-combo-media-meta">
                  <span className="adm-badge adm-badge-neutral">
                    #{idx + 1} • {mType === "VIDEO" ? "Video" : "Photo"}
                  </span>
                  <button
                    type="button"
                    className="adm-btn adm-btn-sm adm-btn-secondary"
                    style={{ color: "#dc2626", padding: "2px 8px" }}
                    onClick={() => handleRemove(idx)}
                  >
                    Remove
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
