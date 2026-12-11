import { useCallback, useEffect, useState } from "react";
import { collection, deleteDoc, doc, getDocs, query, where } from "firebase/firestore";
import { db } from "../firebase";

function formatTimestamp(ts) {
  if (!ts) return "Just now";
  const date = ts.toDate ? ts.toDate() : new Date(ts);
  return date.toLocaleString();
}

function ScanHistory({ user, refreshToken }) {
  const [scans, setScans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedScan, setSelectedScan] = useState(null);

  const fetchUserScans = useCallback(async (uid) => {
    const q = query(collection(db, "scans"), where("uid", "==", uid));
    const snap = await getDocs(q);
    const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    list.sort((a, b) => {
      const ta = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0;
      const tb = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0;
      return tb - ta;
    });
    return list;
  }, []);

  useEffect(() => {
    if (!user?.uid) return;
    let active = true;
    fetchUserScans(user.uid)
      .then((list) => {
        if (!active) return;
        setScans(list);
        setError("");
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err.message ||
            "Could not load scan history from Firestore. Ensure Firestore rules permit authenticated reads."
        );
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user, refreshToken, fetchUserScans]);

  const loadScans = async () => {
    if (!user?.uid) return;
    setLoading(true);
    setError("");
    try {
      const list = await fetchUserScans(user.uid);
      setScans(list);
    } catch (err) {
      setError(
        err.message ||
          "Could not load scan history from Firestore. Ensure Firestore rules permit authenticated reads."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (scanId) => {
    try {
      await deleteDoc(doc(db, "scans", scanId));
      setScans((prev) => prev.filter((item) => item.id !== scanId));
      if (selectedScan?.id === scanId) setSelectedScan(null);
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <section className="workspace-panel" id="history">
      <div className="panel-header">
        <div>
          <span className="section-label">CLOUD FIRESTORE LOGBOOK</span>
          <h2>Your Leaf Diagnosis History</h2>
          <p>
            Every scan analyzed in LeafMedic is saved to your farmer account so you can track
            crop health over time.
          </p>
        </div>
        <button type="button" className="secondary-btn" onClick={loadScans}>
          Refresh History
        </button>
      </div>

      {error && <div className="alert-box warning">{error}</div>}

      {loading ? (
        <div className="panel-placeholder">Loading saved diagnoses...</div>
      ) : scans.length === 0 ? (
        <div className="panel-placeholder">
          No saved leaf scans yet. Analyze a leaf in the Disease Detection tab to record your first scan.
        </div>
      ) : (
        <div className="history-layout">
          <div className="history-grid">
            {scans.map((scan) => (
              <article
                key={scan.id}
                className={`history-card ${selectedScan?.id === scan.id ? "selected" : ""}`}
                onClick={() => setSelectedScan(scan)}
              >
                <div className="history-thumb-wrap">
                  {scan.thumbnail ? (
                    <img src={scan.thumbnail} alt={scan.predictedDisease} className="history-thumb" />
                  ) : (
                    <div className="history-thumb-fallback">🌿</div>
                  )}
                </div>
                <div className="history-card-body">
                  <div className="history-top-row">
                    <span
                      className={`status-pill ${
                        scan.isUncertain ? "uncertain" : scan.isHealthy ? "healthy" : "diseased"
                      }`}
                    >
                      {scan.isUncertain ? "Uncertain" : scan.isHealthy ? "Healthy" : "Disease"}
                    </span>
                    <span className="history-conf">
                      {((scan.confidence || 0) * 100).toFixed(1)}%
                    </span>
                  </div>
                  <h4>
                    {scan.predictedCrop}: {scan.predictedDisease}
                  </h4>
                  <small>{formatTimestamp(scan.createdAt)}</small>
                  <div className="history-actions">
                    <button
                      type="button"
                      className="link-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedScan(scan);
                      }}
                    >
                      View Advisory
                    </button>
                    <button
                      type="button"
                      className="link-btn danger"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDelete(scan.id);
                      }}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>

          {selectedScan && (
            <aside className="history-detail-card">
              <div className="detail-header">
                <div>
                  <span className="section-label">SAVED SCAN ADVISORY</span>
                  <h3>
                    {selectedScan.predictedCrop} — {selectedScan.predictedDisease}
                  </h3>
                  <small>{formatTimestamp(selectedScan.createdAt)}</small>
                </div>
                <button
                  type="button"
                  className="ghost-btn"
                  onClick={() => setSelectedScan(null)}
                >
                  Close ✕
                </button>
              </div>
              <p className="advisory-summary">{selectedScan.summary}</p>
              {selectedScan.advisory && (
                <>
                  <h4>Immediate Actions</h4>
                  <ul className="advisory-list">
                    {selectedScan.advisory.immediate_actions?.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                  <h4>Prevention</h4>
                  <ul className="advisory-list">
                    {selectedScan.advisory.prevention?.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                  <div className="care-grid">
                    <div className="care-box">
                      <h5>💧 Irrigation</h5>
                      <p>{selectedScan.advisory.irrigation_advice}</p>
                    </div>
                    <div className="care-box">
                      <h5>🧪 Fertilizer</h5>
                      <p>{selectedScan.advisory.fertilizer_advice}</p>
                    </div>
                  </div>
                </>
              )}
            </aside>
          )}
        </div>
      )}
    </section>
  );
}

export default ScanHistory;
