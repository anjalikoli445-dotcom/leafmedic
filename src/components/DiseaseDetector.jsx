import { useEffect, useRef, useState } from "react";
import { addDoc, collection, serverTimestamp } from "firebase/firestore";
import { db } from "../firebase";
import { fetchCrops, predictLeafDisease } from "../services/api";

async function createThumbnailDataUrl(file, maxDim = 180) {
  return new Promise((resolve) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const scale = Math.min(maxDim / img.width, maxDim / img.height, 1);
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL("image/jpeg", 0.72));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve("");
    };
    img.src = url;
  });
}

function DiseaseDetector({ user, onScanSaved }) {
  const [crops, setCrops] = useState([
    "Apple",
    "Corn (Maize)",
    "Grape",
    "Potato",
    "Tomato",
  ]);
  const [selectedCrop, setSelectedCrop] = useState("Auto");
  const [file, setFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const [saveState, setSaveState] = useState("idle"); // idle | saving | saved | error
  const [activeTab, setActiveTab] = useState("overview");
  const fileInputRef = useRef(null);

  useEffect(() => {
    fetchCrops()
      .then((data) => {
        if (Array.isArray(data?.crops) && data.crops.length > 0) {
          setCrops(data.crops.map((c) => c.crop));
        }
      })
      .catch(() => {
        // Fallback crop list stays active if backend is starting
      });
  }, []);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleFileSelect = (incoming) => {
    if (!incoming) return;
    if (!incoming.type.startsWith("image/")) {
      setError("Please select a valid image file (JPG, PNG, or WEBP).");
      return;
    }
    if (incoming.size > 15 * 1024 * 1024) {
      setError("Image size must be under 15 MB.");
      return;
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(incoming);
    setPreviewUrl(URL.createObjectURL(incoming));
    setResult(null);
    setError("");
    setSaveState("idle");
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) handleFileSelect(dropped);
  };

  const handleAnalyze = async () => {
    if (!file) {
      setError("Please upload a leaf photograph first.");
      return;
    }
    setAnalyzing(true);
    setError("");
    setSaveState("idle");
    try {
      const prediction = await predictLeafDisease(file, selectedCrop);
      setResult(prediction);
      setActiveTab("overview");

      // Automatically persist diagnosis summary to Firestore for the farmer
      if (user?.uid) {
        setSaveState("saving");
        try {
          const thumbnail = await createThumbnailDataUrl(file);
          await addDoc(collection(db, "scans"), {
            uid: user.uid,
            userEmail: user.email || "",
            fileName: file.name,
            selectedCrop: prediction.selected_crop,
            predictedClass: prediction.predicted_class,
            predictedCrop: prediction.predicted_crop,
            predictedDisease: prediction.predicted_disease,
            isHealthy: prediction.is_healthy,
            confidence: prediction.confidence,
            confidenceLevel: prediction.confidence_level,
            isUncertain: prediction.is_uncertain,
            severity: prediction.advisory?.severity || "",
            summary: prediction.advisory?.summary || "",
            advisory: prediction.advisory || null,
            thumbnail,
            createdAt: serverTimestamp(),
          });
          setSaveState("saved");
          if (onScanSaved) onScanSaved();
        } catch {
          setSaveState("error");
        }
      }
    } catch (err) {
      setError(
        err.message ||
          "Could not connect to the LeafMedic AI backend. Make sure FastAPI is running on port 8000."
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const handleReset = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(null);
    setPreviewUrl("");
    setResult(null);
    setError("");
    setSaveState("idle");
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const confidencePercent = result ? (result.confidence * 100).toFixed(1) : "0.0";

  return (
    <section className="workspace-panel" id="detector">
      <div className="panel-header">
        <div>
          <span className="section-label">MOBILENETV2 DIAGNOSTIC ENGINE</span>
          <h2>Plant Leaf Disease Detection & Advisory</h2>
          <p>
            Select your crop for crop-conditioned inference (or leave on Auto), upload a clear
            single-leaf photo, and receive preliminary disease identification with management guidance.
          </p>
        </div>
      </div>

      <div className="detector-grid">
        <div className="detector-input-card">
          <div className="form-group">
            <label htmlFor="crop-select">1. Select Crop (Crop-Conditioned Prediction)</label>
            <div className="crop-pills">
              <button
                type="button"
                className={`crop-pill ${selectedCrop === "Auto" ? "active" : ""}`}
                onClick={() => setSelectedCrop("Auto")}
              >
                Auto-Detect
              </button>
              {crops.map((crop) => (
                <button
                  key={crop}
                  type="button"
                  className={`crop-pill ${selectedCrop === crop ? "active" : ""}`}
                  onClick={() => setSelectedCrop(crop)}
                >
                  {crop}
                </button>
              ))}
            </div>
            <small className="helper-text">
              Selecting a specific crop constrains predictions to diseases known for that crop, reducing cross-crop false positives.
            </small>
          </div>

          <div className="form-group">
            <label>2. Upload Leaf Photograph</label>
            <div
              className={`upload-dropzone ${isDragging ? "dragging" : ""} ${previewUrl ? "has-image" : ""}`}
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              onClick={() => !previewUrl && fileInputRef.current?.click()}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(e) => handleFileSelect(e.target.files?.[0])}
              />
              {previewUrl ? (
                <div className="preview-wrapper">
                  <img src={previewUrl} alt="Uploaded leaf preview" className="leaf-preview-img" />
                  <div className="preview-meta">
                    <span>{file?.name}</span>
                    <div className="preview-actions">
                      <button
                        type="button"
                        className="secondary-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          fileInputRef.current?.click();
                        }}
                      >
                        Change Photo
                      </button>
                      <button
                        type="button"
                        className="ghost-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleReset();
                        }}
                      >
                        Clear
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="dropzone-placeholder">
                  <div className="dropzone-icon">🍃</div>
                  <strong>Drag & drop a leaf photo here</strong>
                  <span>or click to browse (JPG, PNG, WEBP up to 15 MB)</span>
                  <span className="photo-tip">
                    Tip: Center one affected leaf against a plain background in natural daylight.
                  </span>
                </div>
              )}
            </div>
          </div>

          {error && <div className="alert-box error">{error}</div>}

          <button
            type="button"
            className="primary-action-btn"
            disabled={!file || analyzing}
            onClick={handleAnalyze}
          >
            {analyzing ? "Analyzing Leaf with MobileNetV2..." : "Analyze Leaf & Get Advisory →"}
          </button>
        </div>

        <div className="detector-result-card">
          {!result ? (
            <div className="empty-result-state">
              <div className="empty-icon">🔬</div>
              <h3>Ready for Diagnosis</h3>
              <p>
                Upload a leaf photograph on the left to inspect image quality, view MobileNetV2
                disease probabilities, and unlock tailored symptoms, treatment, and prevention advice.
              </p>
              <ul className="checklist">
                <li>✓ Image resolution, exposure & blur inspection</li>
                <li>✓ Crop-conditioned MobileNetV2 classification</li>
                <li>✓ Confidence & uncertainty alert handling</li>
                <li>✓ Symptoms, organic/chemical options & prevention</li>
              </ul>
            </div>
          ) : (
            <div className="diagnosis-result">
              <div
                className={`result-banner ${
                  result.is_uncertain
                    ? "uncertain"
                    : result.is_healthy
                    ? "healthy"
                    : "diseased"
                }`}
              >
                <div>
                  <span className="result-badge">
                    {result.is_uncertain
                      ? "UNCERTAIN — VERIFY PHOTO"
                      : result.is_healthy
                      ? "HEALTHY LEAF"
                      : `DISEASE DETECTED · ${result.advisory.severity.toUpperCase()}`}
                  </span>
                  <h3>
                    {result.predicted_crop}: {result.predicted_disease}
                  </h3>
                  <p className="pathogen-line">
                    Pathogen: <strong>{result.advisory.pathogen}</strong>
                  </p>
                </div>
                <div className="confidence-box">
                  <span className="confidence-value">{confidencePercent}%</span>
                  <span className={`confidence-pill ${result.confidence_level}`}>
                    {result.confidence_level.toUpperCase()} CONFIDENCE
                  </span>
                </div>
              </div>

              {saveState === "saved" && (
                <div className="save-status saved">✓ Saved to your Firestore Diagnosis History</div>
              )}
              {saveState === "error" && (
                <div className="save-status warn">
                  Note: Prediction succeeded, but saving to Firestore was blocked by security rules.
                </div>
              )}

              {result.is_uncertain && (
                <div className="alert-box warning">
                  <strong>Uncertainty Notice:</strong> {result.uncertainty_reason} Please retake a
                  sharp, well-lit photo of a single leaf or verify with an agricultural specialist.
                </div>
              )}

              {result.crop_mismatch_warning && (
                <div className="alert-box info">
                  <strong>Crop Mismatch Check:</strong> {result.crop_mismatch_warning}
                </div>
              )}

              {result.image_quality?.warnings?.length > 0 && (
                <div className="alert-box warning">
                  <strong>Image Quality Warnings:</strong>
                  <ul>
                    {result.image_quality.warnings.map((w) => (
                      <li key={w}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="metrics-strip">
                <div className="metric-chip">
                  <span>Mode</span>
                  <strong>{result.crop_conditioned ? `Crop: ${result.selected_crop}` : "Auto (15 classes)"}</strong>
                </div>
                <div className="metric-chip">
                  <span>Resolution</span>
                  <strong>
                    {result.image_quality.width} × {result.image_quality.height}px
                  </strong>
                </div>
                <div className="metric-chip">
                  <span>Sharpness</span>
                  <strong>{result.image_quality.sharpness_score}</strong>
                </div>
                <div className="metric-chip">
                  <span>Brightness</span>
                  <strong>{result.image_quality.mean_brightness}</strong>
                </div>
              </div>

              <div className="candidates-box">
                <h4>Top Candidate Predictions</h4>
                <div className="candidate-list">
                  {result.top_predictions.map((cand) => {
                    const pct = Math.round(cand.confidence * 1000) / 10;
                    return (
                      <div className="candidate-row" key={cand.class_id}>
                        <div className="candidate-label">
                          <span>
                            {cand.crop} — {cand.disease}
                          </span>
                          <strong>{pct}%</strong>
                        </div>
                        <div className="progress-track">
                          <div
                            className={`progress-fill ${cand.is_healthy ? "healthy" : "disease"}`}
                            style={{ width: `${Math.max(pct, 2)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="advisory-section">
                <div className="advisory-tabs">
                  {[
                    { id: "overview", label: "Symptoms & Overview" },
                    { id: "actions", label: "Immediate & Treatment" },
                    { id: "prevention", label: "Prevention & Care" },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      className={`advisory-tab ${activeTab === tab.id ? "active" : ""}`}
                      onClick={() => setActiveTab(tab.id)}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {activeTab === "overview" && (
                  <div className="advisory-body">
                    <p className="advisory-summary">{result.advisory.summary}</p>
                    <h4>Visual Symptoms to Check</h4>
                    <ul className="advisory-list">
                      {result.advisory.symptoms.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {activeTab === "actions" && (
                  <div className="advisory-body">
                    <h4>Immediate Field Actions</h4>
                    <ul className="advisory-list">
                      {result.advisory.immediate_actions.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>

                    <div className="treatment-columns">
                      <div className="treatment-card organic">
                        <h5>🌿 Organic / Cultural Options</h5>
                        <ul>
                          {result.advisory.treatment_options.organic.map((item) => (
                            <li key={item}>{item}</li>
                          ))}
                        </ul>
                      </div>
                      <div className="treatment-card chemical">
                        <h5>🧪 Chemical / Conventional Guidance</h5>
                        <ul>
                          {result.advisory.treatment_options.chemical.map((item) => (
                            <li key={item}>{item}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </div>
                )}

                {activeTab === "prevention" && (
                  <div className="advisory-body">
                    <h4>Long-Term Prevention</h4>
                    <ul className="advisory-list">
                      {result.advisory.prevention.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                    <div className="care-grid">
                      <div className="care-box">
                        <h5>💧 Irrigation Advice</h5>
                        <p>{result.advisory.irrigation_advice}</p>
                      </div>
                      <div className="care-box">
                        <h5>🧪 Fertilizer Advice</h5>
                        <p>{result.advisory.fertilizer_advice}</p>
                      </div>
                    </div>
                  </div>
                )}

                <p className="disclaimer-note">ℹ️ {result.disclaimer}</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

export default DiseaseDetector;
