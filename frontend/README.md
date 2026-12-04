# 🌊 SlickScan SAR - React + Vite Frontend

A modern, minimal, and high-performance web interface for **Unsupervised Oil Spill Detection** in Sentinel-1 SAR satellite imagery. Built with **React**, **Vite**, and **Tailwind CSS-inspired glassmorphism**.

---

## ✨ Design & Features

- **Floating Top-Middle Navbar:** Centered, sleek, frosted-glass navbar with **strictly no circular boxes**. Features crisp rectangular tabs and live backend status indicator.
- **Fluid Oil Slick Animated Gradient:** Continuous, viscous, moving background gradient simulating the iridescence and dark petroleum sheen of crude oil floating on ocean water.
- **Aerial Oil Spill Visuals:** Incorporates authentic aerial oil slick photography with dark ocean backdrops.
- **Live FastAPI Integration:** Connects directly to `http://127.0.0.1:8000/predict`.
- **Instant Sample Testing:** Quick 1-click test buttons for verified **Class 1 (Oil Slick)** and **Class 0 (Clean Sea)** imagery.
- **Inspection Studio:** Toggle between **Highlight Overlay** (red spill mask with yellow bounding boxes), **Binary Segmentation Mask**, and **Raw SAR Image**.
- **Patch Breakdown Table:** Detailed physical metrics for each detected anomaly (Centroid coordinates, Area, Aspect Ratio, and Surrounding Sea Contrast).

---

## 🚀 How to Run the Frontend

### 1. Ensure Dependencies are Installed
```bash
cd frontend
npm install
```

### 2. Start the Development Server
```bash
npm run dev
```

Open your browser at:
👉 **`http://localhost:5173`**

---

## 🔗 Connecting to the Backend

Make sure the FastAPI backend is running before analyzing images:
```bash
# In a separate terminal from project root:
uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000
```

The frontend navbar will automatically display a green **`API LIVE`** badge when connected.
