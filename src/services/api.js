const API_BASE = import.meta.env.VITE_API_BASE_URL || "";

async function requestJson(url, options = {}) {
  const response = await fetch(`${API_BASE}${url}`, options);
  if (!response.ok) {
    let detail = `Request failed (${response.status})`;
    try {
      const err = await response.json();
      if (err?.detail) detail = err.detail;
    } catch {
      // ignore non-JSON errors
    }
    throw new Error(detail);
  }
  return response.json();
}

export function fetchHealth() {
  return requestJson("/api/health");
}

export function fetchCrops() {
  return requestJson("/api/crops");
}

export function fetchDiseases(crop = "") {
  const query = crop ? `?crop=${encodeURIComponent(crop)}` : "";
  return requestJson(`/api/diseases${query}`);
}

export function fetchModelMetrics() {
  return requestJson("/api/model-metrics");
}

export function predictLeafDisease(file, crop = "Auto") {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("crop", crop || "Auto");

  return requestJson("/api/predict", {
    method: "POST",
    body: formData,
  });
}

export function recommendCrop(payload) {
  return requestJson("/api/recommend-crop", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}
