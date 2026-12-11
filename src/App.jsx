import { useEffect, useState } from "react";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { auth } from "./firebase";
import Login from "./Login";
import Register from "./Register";
import DiseaseDetector from "./components/DiseaseDetector";
import ScanHistory from "./components/ScanHistory";
import DiseaseLibrary from "./components/DiseaseLibrary";
import SmartFarmingTools from "./components/SmartFarmingTools";
import { fetchHealth } from "./services/api";
import "./App.css";

const features = [
  {
    icon: "🍃",
    title: "Plant Disease Detection",
    description:
      "Upload a leaf photo, select your crop, and run MobileNetV2 disease classification with confidence & uncertainty checks.",
    color: "mint",
    tab: "detector",
    badge: "AI Active",
  },
  {
    icon: "📋",
    title: "Diagnosis History",
    description:
      "Review all past leaf scans, confidence scores, and saved advisories stored in your Cloud Firestore account.",
    color: "purple",
    tab: "history",
    badge: "Firestore",
  },
  {
    icon: "📚",
    title: "15-Class Disease Library",
    description:
      "Explore symptoms, prevention, treatment options, and MobileNetV2 dataset evaluation metrics.",
    color: "green",
    tab: "library",
    badge: "15 Classes",
  },
  {
    icon: "🌱",
    title: "Crop Recommendation",
    description:
      "Match supported crops to your soil type, climate, season, and water availability.",
    color: "blue",
    tab: "tools",
    badge: "Ready",
  },
  {
    icon: "💧",
    title: "Irrigation & Fertilizer",
    description:
      "Get crop-specific watering and nutrient schedules designed to reduce fungal disease pressure.",
    color: "orange",
    tab: "tools",
    badge: "Ready",
  },
  {
    icon: "👨‍🌾",
    title: "Farmer Profile",
    description:
      "Manage your farm location, acreage, and primary crops securely in Cloud Firestore.",
    color: "yellow",
    tab: "tools",
    badge: "Firestore",
  },
];

function App() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showRegister, setShowRegister] = useState(false);
  const [activeTab, setActiveTab] = useState("detector");
  const [backendStatus, setBackendStatus] = useState({
    checked: false,
    online: false,
    modelLoaded: false,
    numClasses: 15,
    testAccuracy: null,
  });
  const [historyRefresh, setHistoryRefresh] = useState(0);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    fetchHealth()
      .then((data) => {
        setBackendStatus({
          checked: true,
          online: data?.status === "ok",
          modelLoaded: Boolean(data?.model_loaded),
          numClasses: data?.num_classes || 15,
          testAccuracy: data?.test_accuracy ?? null,
        });
      })
      .catch(() => {
        setBackendStatus({
          checked: true,
          online: false,
          modelLoaded: false,
          numClasses: 15,
          testAccuracy: null,
        });
      });
  }, [activeTab]);

  const handleLogout = async () => {
    try {
      await signOut(auth);
    } catch (error) {
      alert(error.message);
    }
  };

  const openTab = (tabId) => {
    setActiveTab(tabId);
    const el = document.getElementById("workspace-anchor");
    if (el) {
      el.scrollIntoView({ behavior: "smooth" });
    }
  };

  if (loading) {
    return (
      <div className="loading-screen">
        <div className="loading-icon">🌱</div>
        <h2>Loading LeafMedic...</h2>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="auth-page">
        <div className="auth-card">
          {showRegister ? <Register /> : <Login />}

          <button
            className="auth-switch"
            onClick={() => setShowRegister(!showRegister)}
          >
            {showRegister
              ? "Already have an account? Login"
              : "Don't have an account? Register"}
          </button>
        </div>
      </div>
    );
  }

  const displayName =
    user.displayName || user.email?.split("@")[0] || "Farmer";

  return (
    <div className="app">
      <header className="navbar">
        <a className="brand" href="#home">
          <span className="brand-icon">🌱</span>
          <span>
            Leaf<span className="brand-highlight">Medic</span>
          </span>
        </a>

        <nav className="nav-links">
          {[
            { id: "detector", label: "Detect Disease" },
            { id: "history", label: "Scan History" },
            { id: "library", label: "15-Class Library" },
            { id: "tools", label: "Farming Tools" },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              className={`nav-link nav-btn ${activeTab === item.id ? "active" : ""}`}
              onClick={() => openTab(item.id)}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="nav-user">
          <span
            className={`backend-pill ${
              backendStatus.online && backendStatus.modelLoaded
                ? "online"
                : backendStatus.online
                ? "warn"
                : "offline"
            }`}
            title="FastAPI + MobileNetV2 status"
          >
            <span className="pill-dot" />
            {backendStatus.online && backendStatus.modelLoaded
              ? `AI Ready (${backendStatus.numClasses} classes)`
              : backendStatus.online
              ? "Model Pending"
              : "API Offline"}
          </span>

          <div className="user-avatar">
            {displayName.charAt(0).toUpperCase()}
          </div>
          <span className="nav-user-name">{displayName}</span>
          <button className="logout-btn" onClick={handleLogout}>
            Logout ↗
          </button>
        </div>
      </header>

      <main>
        <section className="hero" id="home">
          <div className="hero-content">
            <span className="hero-tag">
              🌿 AI-BASED MULTI-PLANT DISEASE DETECTION & ADVISORY
            </span>

            <h1>
              Detect early.
              <br />
              <span>Protect every harvest.</span>
            </h1>

            <p className="hero-description">
              Welcome, {displayName}! Upload a leaf photograph for crop-conditioned MobileNetV2
              disease screening, uncertainty checks, and actionable symptom, treatment, and
              prevention advice.
            </p>

            <div className="hero-actions">
              <button
                type="button"
                className="hero-button"
                onClick={() => openTab("detector")}
              >
                Scan a Leaf Now <span>→</span>
              </button>
              <button
                type="button"
                className="hero-secondary-btn"
                onClick={() => openTab("library")}
              >
                Browse 15 Disease Classes
              </button>
            </div>

            <div className="hero-note">
              <span className="online-dot"></span>
              5 Crops · 15 Standardized Classes · MobileNetV2 + FastAPI + Firestore
              {backendStatus.testAccuracy != null
                ? ` · Test Acc ${(backendStatus.testAccuracy * 100).toFixed(1)}%`
                : ""}
            </div>
          </div>

          <div className="hero-visual">
            <div className="hero-circle">
              <span className="hero-emoji">🍃</span>
            </div>
            <div className="floating-card floating-card-top">
              <span>🔬</span>
              <div>
                <strong>MobileNetV2 Screening</strong>
                <small>Crop-conditioned confidence</small>
              </div>
            </div>
            <div className="floating-card floating-card-bottom">
              <span>💚</span>
              <div>
                <strong>Actionable Advisory</strong>
                <small>Symptoms, care & prevention</small>
              </div>
            </div>
          </div>
        </section>

        <div id="workspace-anchor" className="workspace-tabs-bar">
          {[
            { id: "detector", label: "🍃 Disease Detection & Advisory" },
            { id: "history", label: "📋 Diagnosis History" },
            { id: "library", label: "📚 15-Class Library & Metrics" },
            { id: "tools", label: "🌱 Crop, Care & Profile" },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={`workspace-tab-btn ${activeTab === tab.id ? "active" : ""}`}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {activeTab === "detector" && (
          <DiseaseDetector
            user={user}
            onScanSaved={() => setHistoryRefresh((n) => n + 1)}
          />
        )}
        {activeTab === "history" && (
          <ScanHistory user={user} refreshToken={historyRefresh} />
        )}
        {activeTab === "library" && <DiseaseLibrary />}
        {activeTab === "tools" && <SmartFarmingTools user={user} />}

        <section className="features-section" id="features">
          <div className="section-heading">
            <div>
              <span className="section-label">PLATFORM MODULES</span>
              <h2>Everything your farm needs</h2>
              <p>
                Click any module below to jump straight into the tool.
              </p>
            </div>
            <span className="feature-count">06 ACTIVE MODULES</span>
          </div>

          <div className="feature-grid">
            {features.map((feature, index) => (
              <article
                className="feature-card clickable"
                key={feature.title}
                onClick={() => openTab(feature.tab)}
              >
                <div className={`feature-icon ${feature.color}`}>
                  {feature.icon}
                </div>

                <span className="feature-number">0{index + 1}</span>

                <h3>{feature.title}</h3>
                <p>{feature.description}</p>

                <div className="feature-footer">
                  <span className="coming-soon active-badge">{feature.badge}</span>
                  <span className="feature-arrow">↗</span>
                </div>
              </article>
            ))}
          </div>
        </section>

        <section className="bottom-banner" id="about">
          <div className="banner-icon">🌍</div>
          <div>
            <h2>Preliminary Screening & Responsible Advisory</h2>
            <p>
              LeafMedic combines dataset quality validation, MobileNetV2 classification, crop
              conditioning, and uncertainty handling to assist farmers early—always verify
              critical chemical interventions with a local agricultural specialist.
            </p>
          </div>
        </section>
      </main>

      <footer className="footer">
        <a className="footer-brand" href="#home">
          🌱 LeafMedic
        </a>
        <span>AI-Based Multi-Plant Disease Detection & Advisory System</span>
        <span>© 2026 LeafMedic</span>
      </footer>
    </div>
  );
}

export default App;
