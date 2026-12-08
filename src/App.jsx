
import { useEffect, useState } from "react";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { auth } from "./firebase";
import Login from "./Login";
import Register from "./Register";
import "./App.css";

const features = [
  {
    icon: "🌱",
    title: "Crop Recommendation",
    description:
      "Discover crops that suit your soil, climate, and farming conditions.",
    color: "green",
  },
  {
    icon: "🍃",
    title: "Plant Disease Detection",
    description:
      "Identify possible plant diseases using a photo of your crop.",
    color: "mint",
  },
  {
    icon: "💧",
    title: "Irrigation Advice",
    description:
      "Get smart guidance to help manage water for your crops.",
    color: "blue",
  },
  {
    icon: "🧪",
    title: "Fertilizer Advice",
    description:
      "Explore fertilizer guidance for healthier crop growth.",
    color: "orange",
  },
  {
    icon: "🌦️",
    title: "Weather Updates",
    description:
      "Stay informed about weather conditions that affect your farm.",
    color: "purple",
  },
  {
    icon: "👨‍🌾",
    title: "Farmer Profile",
    description:
      "Manage your personal information and farming details.",
    color: "yellow",
  },
];

function App() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showRegister, setShowRegister] = useState(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  const handleLogout = async () => {
    try {
      await signOut(auth);
    } catch (error) {
      alert(error.message);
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
          <span>Leaf<span className="brand-highlight">Medic</span></span>
        </a>

        <nav className="nav-links">
          <a href="#home" className="nav-link active">Home</a>
          <a href="#features" className="nav-link">Services</a>
          <a href="#about" className="nav-link">About</a>
        </nav>

        <div className="nav-user">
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
              🌿 YOUR SMART FARMING COMPANION
            </span>

            <h1>
              Grow smarter.
              <br />
              <span>Harvest better.</span>
            </h1>

            <p className="hero-description">
              Welcome to LeafMedic, {displayName}! Get helpful farming
              insights, explore crop care tools, and take the next step
              toward a healthier harvest.
            </p>

            <a href="#features" className="hero-button">
              Explore Services <span>→</span>
            </a>

            <div className="hero-note">
              <span className="online-dot"></span>
              Your farming journey starts here
            </div>
          </div>

          <div className="hero-visual">
            <div className="hero-circle">
              <span className="hero-emoji">🌾</span>
            </div>
            <div className="floating-card floating-card-top">
              <span>🌱</span>
              <div>
                <strong>Smart Farming</strong>
                <small>Better decisions, healthier crops</small>
              </div>
            </div>
            <div className="floating-card floating-card-bottom">
              <span>💚</span>
              <div>
                <strong>Farm with confidence</strong>
                <small>Your digital farming companion</small>
              </div>
            </div>
          </div>
        </section>

        <section className="features-section" id="features">
          <div className="section-heading">
            <div>
              <span className="section-label">WHAT WE OFFER</span>
              <h2>Everything your farm needs</h2>
              <p>
                Explore tools designed to support your everyday farming
                decisions.
              </p>
            </div>
            <span className="feature-count">06 SERVICES</span>
          </div>

          <div className="feature-grid">
            {features.map((feature, index) => (
              <article className="feature-card" key={feature.title}>
                <div className={`feature-icon ${feature.color}`}>
                  {feature.icon}
                </div>

                <span className="feature-number">
                  0{index + 1}
                </span>

                <h3>{feature.title}</h3>
                <p>{feature.description}</p>

                <div className="feature-footer">
                  <span className="coming-soon">
                    Coming soon
                  </span>
                  <span className="feature-arrow">↗</span>
                </div>
              </article>
            ))}
          </div>
        </section>

        <section className="bottom-banner" id="about">
          <div className="banner-icon">🌍</div>
          <div>
            <h2>Growing a greener tomorrow</h2>
            <p>
              Making smart farming information more accessible to farmers.
            </p>
          </div>
        </section>
      </main>

      <footer className="footer">
        <a className="footer-brand" href="#home">🌱 LeafMedic</a>
        <span>Made for farmers, with care 💚</span>
        <span>© 2026 LeafMedic</span>
      </footer>
    </div>
  );
}

export default App;