import { useEffect, useMemo, useState } from "react";
import { fetchDiseases, fetchModelMetrics } from "../services/api";

function DiseaseLibrary() {
  const [diseases, setDiseases] = useState([]);
  const [metrics, setMetrics] = useState(null);
  const [cropFilter, setCropFilter] = useState("All");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([fetchDiseases(), fetchModelMetrics()])
      .then(([diseaseRes, metricRes]) => {
        setDiseases(diseaseRes.diseases || []);
        setMetrics(metricRes);
        if (diseaseRes.diseases?.length > 0) {
          setSelected(diseaseRes.diseases[0]);
        }
      })
      .catch((err) => {
        setError(err.message || "Unable to load disease library from backend.");
      })
      .finally(() => setLoading(false));
  }, []);

  const cropOptions = useMemo(() => {
    const unique = Array.from(new Set(diseases.map((d) => d.crop)));
    return ["All", ...unique.sort()];
  }, [diseases]);

  const filtered = useMemo(() => {
    return diseases.filter((d) => {
      const matchCrop = cropFilter === "All" || d.crop === cropFilter;
      const q = search.trim().toLowerCase();
      const matchSearch =
        !q ||
        d.disease.toLowerCase().includes(q) ||
        d.crop.toLowerCase().includes(q) ||
        d.pathogen.toLowerCase().includes(q);
      return matchCrop && matchSearch;
    });
  }, [diseases, cropFilter, search]);

  const modelMeta = metrics?.model_metadata;
  const datasetReport = metrics?.dataset_report;

  return (
    <section className="workspace-panel" id="library">
      <div className="panel-header">
        <div>
          <span className="section-label">15-CLASS KNOWLEDGE BASE & MODEL AUDIT</span>
          <h2>Supported Crops, Diseases & Dataset Metrics</h2>
          <p>
            Explore all 15 standardized crop-disease classes, review symptoms and management guides,
            and inspect dataset quality validation & MobileNetV2 evaluation metrics.
          </p>
        </div>
      </div>

      {error && <div className="alert-box warning">{error}</div>}

      {modelMeta && (
        <div className="model-audit-grid">
          <div className="audit-stat-card">
            <span>Architecture</span>
            <strong>MobileNetV2</strong>
            <small>{modelMeta.num_classes || 15} standardized classes</small>
          </div>
          <div className="audit-stat-card">
            <span>Test Accuracy</span>
            <strong>
              {modelMeta.test_accuracy != null
                ? `${(modelMeta.test_accuracy * 100).toFixed(1)}%`
                : "Pending"}
            </strong>
            <small>
              Macro F1:{" "}
              {modelMeta.macro_f1 != null ? `${(modelMeta.macro_f1 * 100).toFixed(1)}%` : "—"}
            </small>
          </div>
          <div className="audit-stat-card">
            <span>Dataset Splits</span>
            <strong>{datasetReport?.total_valid_images || "—"} images</strong>
            <small>
              Train {modelMeta.dataset_splits?.train ?? 0} · Val{" "}
              {modelMeta.dataset_splits?.val ?? 0} · Test {modelMeta.dataset_splits?.test ?? 0}
            </small>
          </div>
          <div className="audit-stat-card">
            <span>Quality & Dedup</span>
            <strong>
              {datasetReport
                ? Object.values(datasetReport.rejections || {}).reduce((a, b) => a + b, 0)
                : 0}{" "}
              filtered
            </strong>
            <small>Blur, exposure, resolution & perceptual dHash checks</small>
          </div>
        </div>
      )}

      <div className="library-controls">
        <div className="crop-pills">
          {cropOptions.map((c) => (
            <button
              key={c}
              type="button"
              className={`crop-pill ${cropFilter === c ? "active" : ""}`}
              onClick={() => setCropFilter(c)}
            >
              {c}
            </button>
          ))}
        </div>
        <input
          type="search"
          className="search-input"
          placeholder="Search disease, crop, or pathogen..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {loading ? (
        <div className="panel-placeholder">Loading 15-class disease knowledge base...</div>
      ) : (
        <div className="library-layout">
          <div className="library-list">
            {filtered.map((item) => (
              <button
                key={item.class_id}
                type="button"
                className={`library-item ${selected?.class_id === item.class_id ? "active" : ""}`}
                onClick={() => setSelected(item)}
              >
                <div>
                  <span className="lib-crop">{item.crop}</span>
                  <strong>{item.disease}</strong>
                </div>
                <span className={`status-pill ${item.is_healthy ? "healthy" : "diseased"}`}>
                  {item.is_healthy ? "Healthy" : item.severity}
                </span>
              </button>
            ))}
          </div>

          {selected && (
            <div className="library-detail">
              <div className="detail-header">
                <div>
                  <span className="section-label">{selected.crop.toUpperCase()}</span>
                  <h3>{selected.disease}</h3>
                  <p className="pathogen-line">
                    Pathogen: <strong>{selected.pathogen}</strong> · Severity: {selected.severity}
                  </p>
                </div>
              </div>
              <p className="advisory-summary">{selected.summary}</p>
              <h4>Symptoms</h4>
              <ul className="advisory-list">
                {selected.symptoms.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ul>
              <h4>Immediate Actions</h4>
              <ul className="advisory-list">
                {selected.immediate_actions.map((a) => (
                  <li key={a}>{a}</li>
                ))}
              </ul>
              <h4>Prevention</h4>
              <ul className="advisory-list">
                {selected.prevention.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
              <div className="care-grid">
                <div className="care-box">
                  <h5>💧 Irrigation Guidance</h5>
                  <p>{selected.irrigation_advice}</p>
                </div>
                <div className="care-box">
                  <h5>🧪 Fertilizer Guidance</h5>
                  <p>{selected.fertilizer_advice}</p>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

export default DiseaseLibrary;
