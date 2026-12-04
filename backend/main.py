"""
FastAPI Backend for Unsupervised Sentinel-1 SAR Oil Spill Detection
Provides REST API endpoints for image inference and model metadata.
"""

import os
from fastapi import FastAPI, File, UploadFile, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from backend.predictor import OilSpillPredictor
from backend.ais_tracker import AISTracker

# Initialize FastAPI app
app = FastAPI(
    title="Sentinel-1 SAR Oil Spill Detection API",
    description="Unsupervised Machine Learning API using Isolation Forest for detecting oil spills in SAR satellite imagery.",
    version="1.0.0"
)

# Enable CORS for Frontend communication (React, Vue, Streamlit, HTML/JS)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Initialize AIS Tracker module (Unsupervised DBSCAN)
ais_tracker = AISTracker(eps=50, min_samples=2)

# Load predictor engine on startup
MODELS_DIR = os.path.join(os.path.dirname(__file__), "models")
try:
    predictor = OilSpillPredictor(MODELS_DIR)
    print("✅ Predictor initialized with trained Isolation Forest model!")
except Exception as e:
    print(f"⚠️ Error loading model: {e}")
    predictor = None


@app.get("/")
def root():
    return {
        "message": "Sentinel-1 SAR Oil Spill Detection API is running.",
        "status": "healthy",
        "docs_url": "/docs",
        "endpoints": {
            "health": "/health",
            "model_info": "/model-info",
            "predict": "POST /predict"
        }
    }


@app.get("/health")
def health_check():
    return {
        "status": "healthy",
        "model_loaded": predictor is not None
    }


@app.get("/model-info")
def get_model_info():
    if predictor is None:
        raise HTTPException(status_code=503, detail="Predictor model is not loaded.")
    return predictor.metadata


@app.get("/ais/correlate")
def get_ais_correlation(slick_x: float = 200.0, slick_y: float = 200.0):
    """
    Correlates AIS vessel positions with the oil slick centroid
    using Unsupervised DBSCAN Spatial Clustering.
    """
    return ais_tracker.correlate_with_spill(slick_x, slick_y)


@app.post("/predict")
async def predict_oil_spill(file: UploadFile = File(...)):
    """
    Accepts an uploaded SAR satellite image (JPG, PNG, TIF)
    and returns detected oil spill anomalies, bounding boxes, and base64 overlay images.
    """
    if predictor is None:
        raise HTTPException(status_code=503, detail="Model is not initialized.")
        
    # Validate file extension
    valid_extensions = ('.jpg', '.jpeg', '.png', '.tif', '.tiff')
    if not file.filename.lower().endswith(valid_extensions):
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file format '{file.filename}'. Please upload a valid image ({', '.join(valid_extensions)})."
        )
        
    try:
        # Read file contents
        contents = await file.read()
        
        # Run inference
        result = predictor.predict(contents, filename=file.filename)
        
        # Always run Unsupervised DBSCAN AIS vessel correlation for the SAR scene
        if result.get("oil_spill_detected") and len(result.get("detections", [])) > 0:
            centroid = result["detections"][0]["pixel_centroid"]
            result["ais_correlation"] = ais_tracker.correlate_with_spill(centroid["x"], centroid["y"])
        else:
            # Clean sea: Ships are still tracked in the scene, but no vessel is attributed to a spill
            clean_ais = ais_tracker.correlate_with_spill(200.0, 200.0)
            clean_ais["suspect_vessel"] = None
            clean_ais["suspect_vessel_found"] = False
            clean_ais["slick_cluster_id"] = -1
            for v in clean_ais["all_vessels"]:
                v["is_suspect"] = False
                v["cluster_id"] = -1
                v["correlation_status"] = "Normal Marine Traffic (Clean Sea)"
                v["correlation_confidence"] = "0%"
            result["ais_correlation"] = clean_ais
            
        return JSONResponse(content=result)
        
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Inference failed: {str(e)}")


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("backend.main:app", host="127.0.0.1", port=8000, reload=True)
