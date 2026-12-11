import { useEffect, useState } from "react";
import { doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";
import { db } from "../firebase";
import { recommendCrop } from "../services/api";

const CARE_GUIDE = {
  Tomato: {
    irrigation:
      "Drip irrigate 20-25 mm every 2-3 days at the root zone in the early morning. Avoid overhead watering to limit Early and Late Blight spread.",
    fertilizer:
      "Basal compost + NPK 10-10-10 at transplant; shift to higher potassium and calcium nitrate during flowering and fruit set to prevent blossom-end rot.",
  },
  Potato: {
    irrigation:
      "Keep soil evenly moist during tuber initiation and bulking (25-35 mm/week). Stop overhead watering if cool, humid late-blight weather arrives.",
    fertilizer:
      "Apply balanced N-P-K at planting and side-dress nitrogen before hilling; avoid late nitrogen excess that promotes lush blight-prone canopies.",
  },
  "Corn (Maize)": {
    irrigation:
      "Critical moisture windows are tasseling, silking, and blister/milk stages (~30-40 mm/week). Water early in the day so whorl moisture evaporates.",
    fertilizer:
      "Apply starter phosphorus + nitrogen at planting, followed by nitrogen side-dressing at V6; maintain adequate potassium for stalk & rust resilience.",
  },
  Grape: {
    irrigation:
      "Use regulated deficit drip irrigation after berry set to keep canopy airy and minimize Black Rot humidity inside clusters.",
    fertilizer:
      "Moderate nitrogen only as indicated by shoot vigor; supplement zinc and boron pre-bloom if petiole tests show deficiency.",
  },
  Apple: {
    irrigation:
      "Under-tree micro-sprinkler or drip irrigation every 7-10 days during dry fruit sizing; keep orchard canopy dry.",
    fertilizer:
      "Early-spring balanced NPK plus foliar calcium sprays during fruit development; avoid late-summer nitrogen flushes.",
  },
};

function SmartFarmingTools({ user }) {
  const [soilType, setSoilType] = useState("Loamy");
  const [climate, setClimate] = useState("Moderate");
  const [season, setSeason] = useState("Summer");
  const [waterAvailability, setWaterAvailability] = useState("Moderate");
  const [recResult, setRecResult] = useState(null);
  const [recLoading, setRecLoading] = useState(false);

  const [selectedCareCrop, setSelectedCareCrop] = useState("Tomato");

  const [profile, setProfile] = useState({
    name: user?.displayName || "",
    location: "",
    farmSizeAcres: "",
    primaryCrop: "Tomato",
    soilType: "Loamy",
  });
  const [profileStatus, setProfileStatus] = useState("");

  useEffect(() => {
    if (!user?.uid) return;
    getDoc(doc(db, "users", user.uid))
      .then((snap) => {
        if (snap.exists()) {
          const data = snap.data();
          setProfile((prev) => ({
            ...prev,
            name: data.name || prev.name,
            location: data.location || "",
            farmSizeAcres: data.farmSizeAcres || "",
            primaryCrop: data.primaryCrop || "Tomato",
            soilType: data.soilType || "Loamy",
          }));
        }
      })
      .catch(() => {});
  }, [user]);

  const handleRecommend = async (e) => {
    e.preventDefault();
    setRecLoading(true);
    try {
      const res = await recommendCrop({
        soil_type: soilType,
        climate,
        season,
        water_availability: waterAvailability,
      });
      setRecResult(res);
    } catch {
      setRecResult(null);
    } finally {
      setRecLoading(false);
    }
  };

  const handleProfileSave = async (e) => {
    e.preventDefault();
    if (!user?.uid) return;
    setProfileStatus("Saving...");
    try {
      await setDoc(
        doc(db, "users", user.uid),
        {
          ...profile,
          email: user.email || "",
          uid: user.uid,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      setProfileStatus("Profile saved to Firestore ✓");
    } catch (err) {
      setProfileStatus(`Could not save: ${err.message}`);
    }
  };

  const care = CARE_GUIDE[selectedCareCrop];

  return (
    <section className="workspace-panel" id="tools">
      <div className="panel-header">
        <div>
          <span className="section-label">AGRONOMIC TOOLKIT & FARMER PROFILE</span>
          <h2>Crop Planning, Care Guidance & Profile</h2>
          <p>
            Match crops to your field conditions, review irrigation & fertilizer schedules, and keep
            your farmer profile up to date in Cloud Firestore.
          </p>
        </div>
      </div>

      <div className="tools-grid">
        <div className="tool-card">
          <h3>🌱 Crop Recommendation</h3>
          <form onSubmit={handleRecommend} className="tool-form">
            <label>
              Soil Type
              <select value={soilType} onChange={(e) => setSoilType(e.target.value)}>
                <option>Loamy</option>
                <option>Sandy Loam</option>
                <option>Clay Loam</option>
                <option>Well-Drained Loam</option>
              </select>
            </label>
            <label>
              Climate
              <select value={climate} onChange={(e) => setClimate(e.target.value)}>
                <option>Moderate</option>
                <option>Warm</option>
                <option>Cool</option>
                <option>Humid</option>
                <option>Temperate</option>
              </select>
            </label>
            <label>
              Season
              <select value={season} onChange={(e) => setSeason(e.target.value)}>
                <option>Summer</option>
                <option>Spring</option>
                <option>Rabi</option>
                <option>Kharif</option>
                <option>Winter</option>
              </select>
            </label>
            <label>
              Water Availability
              <select
                value={waterAvailability}
                onChange={(e) => setWaterAvailability(e.target.value)}
              >
                <option>Low</option>
                <option>Moderate</option>
                <option>High</option>
              </select>
            </label>
            <button type="submit" className="primary-action-btn" disabled={recLoading}>
              {recLoading ? "Evaluating..." : "Get Crop Recommendations"}
            </button>
          </form>

          {recResult && (
            <div className="rec-results">
              {recResult.recommended_crops.map((c) => (
                <div key={c.crop} className="rec-item">
                  <div className="rec-top">
                    <strong>{c.crop}</strong>
                    <span className="status-pill healthy">{c.suitability_score}% match</span>
                  </div>
                  <p>{c.management_tip}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="tool-card">
          <h3>💧 Irrigation & 🧪 Fertilizer Guide</h3>
          <div className="crop-pills">
            {Object.keys(CARE_GUIDE).map((crop) => (
              <button
                key={crop}
                type="button"
                className={`crop-pill ${selectedCareCrop === crop ? "active" : ""}`}
                onClick={() => setSelectedCareCrop(crop)}
              >
                {crop}
              </button>
            ))}
          </div>
          <div className="care-stack">
            <div className="care-box">
              <h5>💧 Water Management ({selectedCareCrop})</h5>
              <p>{care.irrigation}</p>
            </div>
            <div className="care-box">
              <h5>🧪 Nutrient Plan ({selectedCareCrop})</h5>
              <p>{care.fertilizer}</p>
            </div>
          </div>
        </div>

        <div className="tool-card">
          <h3>👨‍🌾 Farmer Profile (Firestore)</h3>
          <form onSubmit={handleProfileSave} className="tool-form">
            <label>
              Farmer Name
              <input
                type="text"
                value={profile.name}
                onChange={(e) => setProfile({ ...profile, name: e.target.value })}
                placeholder="Your full name"
              />
            </label>
            <label>
              Village / Region
              <input
                type="text"
                value={profile.location}
                onChange={(e) => setProfile({ ...profile, location: e.target.value })}
                placeholder="e.g., Nashik, Maharashtra"
              />
            </label>
            <label>
              Farm Area (Acres)
              <input
                type="text"
                value={profile.farmSizeAcres}
                onChange={(e) => setProfile({ ...profile, farmSizeAcres: e.target.value })}
                placeholder="e.g., 3.5"
              />
            </label>
            <label>
              Primary Crop
              <select
                value={profile.primaryCrop}
                onChange={(e) => setProfile({ ...profile, primaryCrop: e.target.value })}
              >
                <option>Tomato</option>
                <option>Potato</option>
                <option>Corn (Maize)</option>
                <option>Grape</option>
                <option>Apple</option>
              </select>
            </label>
            <button type="submit" className="primary-action-btn">
              Save Farmer Profile
            </button>
            {profileStatus && <div className="save-status saved">{profileStatus}</div>}
          </form>
        </div>
      </div>
    </section>
  );
}

export default SmartFarmingTools;
