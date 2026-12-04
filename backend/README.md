# 🛰️ Sentinel-1 SAR Oil Spill Detection - FastAPI Backend

A lightweight, high-performance REST API powered by **FastAPI** and an unsupervised **Isolation Forest** machine learning model for detecting oil spills in Sentinel-1 SAR satellite imagery.

---

## 📁 Folder Structure

```text
backend/
├── models/
│   ├── isolation_forest_model.joblib   # Trained Isolation Forest model
│   ├── feature_scaler.joblib          # Fitted StandardScaler
│   ├── pipeline_metadata.json         # Feature definitions & threshold configuration
│   └── sample_detection_payload.json  # Reference API response schema
├── predictor.py                        # Core inference & feature extraction engine
├── main.py                             # FastAPI application & endpoints
├── requirements.txt                    # Python dependencies
└── README.md                           # Documentation & quickstart
```

---

## 🚀 How to Run the Backend

### 1. Install Dependencies
```bash
pip install -r backend/requirements.txt
```

### 2. Start the Server
From the project root:
```bash
uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000
```
Or from inside the `backend` folder:
```bash
cd backend
uvicorn main:app --reload --host 127.0.0.1 --port 8000
```

The server will start at `http://127.0.0.1:8000`.

---

## 📚 Interactive API Documentation (Swagger UI)

FastAPI automatically generates interactive API documentation. Once the server is running, open your browser and navigate to:
- **Swagger UI:** `http://127.0.0.1:8000/docs`
- **ReDoc:** `http://127.0.0.1:8000/redoc`

---

## 📡 API Endpoints

### 1. Health Check
- **`GET /health`**
- **Response:**
  ```json
  {
    "status": "healthy",
    "model_loaded": true
  }
  ```

### 2. Model Metadata
- **`GET /model-info`**
- **Response:** Returns feature names, preprocessing parameters, and model configuration.

### 3. Oil Spill Detection (Inference)
- **`POST /predict`**
- **Input:** Multipart form upload (`file`: JPEG, PNG, or GeoTIFF)
- **Response:**
  ```json
  {
    "status": "success",
    "filename": "class_1_00001.jpg",
    "image_dimensions": {"height": 400, "width": 400},
    "oil_spill_detected": true,
    "total_anomalies_detected": 2,
    "total_spill_area_pixels": 5479,
    "mean_anomaly_score": -0.0621,
    "detections": [
      {
        "patch_id": 42,
        "georeferenced": false,
        "area_pixels": 3410,
        "anomaly_score": -0.0714,
        "pixel_centroid": {"x": 195.4, "y": 210.8},
        "pixel_bbox": {"x": 150, "y": 180, "w": 90, "h": 65},
        "aspect_ratio": 1.38,
        "solidity": 0.81,
        "surrounding_contrast": 18.4
      }
    ],
    "images": {
      "overlay_base64": "data:image/png;base64,iVBORw0KGgo...",
      "mask_base64": "data:image/png;base64,iVBORw0KGgo..."
    }
  }
  ```

---

## 💻 Frontend Integration Guide

### In React / Next.js:
```javascript
const formData = new FormData();
formData.append("file", selectedFile);

const response = await fetch("http://127.0.0.1:8000/predict", {
  method: "POST",
  body: formData,
});

const data = await response.json();
// Render highlighted image overlay
document.getElementById("result-img").src = data.images.overlay_base64;
```

### In Streamlit:
```python
import streamlit as st
import requests

uploaded_file = st.file_uploader("Upload SAR Chip", type=["jpg", "png", "tif"])
if uploaded_file:
    res = requests.post("http://127.0.0.1:8000/predict", files={"file": uploaded_file.getvalue()})
    data = res.json()
    st.image(data["images"]["overlay_base64"], caption="Detected Oil Spill Overlay")
```
