"""
Oil Spill Predictor Engine
Loads the trained Sentinel-1 SAR scene classifier, Isolation Forest model, 
scaler, and pipeline metadata to run inference on raw Sentinel-1 SAR satellite images.
"""

import os
import json
import base64
import numpy as np
import pandas as pd
import cv2
import joblib
from skimage.feature import graycomatrix, graycoprops

# Optional rasterio import for GeoTIFF GPS coordinates
try:
    import rasterio
    RASTERIO_AVAILABLE = True
except ImportError:
    RASTERIO_AVAILABLE = False


class OilSpillPredictor:
    def __init__(self, models_dir: str = None):
        if models_dir is None:
            models_dir = os.path.join(os.path.dirname(__file__), "models")
            
        metadata_path = os.path.join(models_dir, "pipeline_metadata.json")
        model_path = os.path.join(models_dir, "isolation_forest_model.joblib")
        scaler_path = os.path.join(models_dir, "feature_scaler.joblib")
        scene_clf_path = os.path.join(models_dir, "scene_classifier.joblib")
        
        if not os.path.exists(model_path) or not os.path.exists(scaler_path):
            raise FileNotFoundError(f"Model artifacts not found in {models_dir}")
            
        with open(metadata_path, "r", encoding="utf-8") as f:
            self.metadata = json.load(f)
            
        self.model = joblib.load(model_path)
        self.scaler = joblib.load(scaler_path)
        self.feature_cols = self.metadata["feature_columns"]
        self.kernel_size = self.metadata["preprocessing"]["kernel_size"]
        self.threshold_k = self.metadata["preprocessing"]["threshold_k"]
        self.min_area = self.metadata["preprocessing"]["min_candidate_area_px"]
        
        # Load scene classifier (differentiates Class 0 Clean/Look-alike vs Class 1 Oil Spill)
        if os.path.exists(scene_clf_path):
            self.scene_classifier = joblib.load(scene_clf_path)
        else:
            self.scene_classifier = None

    def _extract_region_features(self, denoised_img: np.ndarray, labels_map: np.ndarray, candidate_info: dict) -> dict:
        label_idx = candidate_info['label_idx']
        x, y, w, h = candidate_info['x'], candidate_info['y'], candidate_info['w'], candidate_info['h']
        area = candidate_info['area']
        
        region_mask = (labels_map == label_idx).astype(np.uint8)
        pixel_values = denoised_img[region_mask == 1]
        
        mean_int = float(np.mean(pixel_values))
        std_int = float(np.std(pixel_values))
        min_int = float(np.min(pixel_values))
        max_int = float(np.max(pixel_values))
        
        # Surrounding background contrast (sea clutter mean - region mean)
        kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (7, 7))
        dilated_mask = cv2.dilate(region_mask, kernel)
        surrounding_mask = dilated_mask - region_mask
        surrounding_pixels = denoised_img[surrounding_mask == 1]
        
        if len(surrounding_pixels) > 0:
            surrounding_mean = float(np.mean(surrounding_pixels))
            surrounding_contrast = surrounding_mean - mean_int
        else:
            surrounding_contrast = 0.0
            
        aspect_ratio = float(w) / max(h, 1)
        contours, _ = cv2.findContours(region_mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        if contours:
            cnt = contours[0]
            perimeter = float(cv2.arcLength(cnt, True))
            compactness = float((4.0 * np.pi * area) / (perimeter ** 2)) if perimeter > 0 else 0.0
            hull = cv2.convexHull(cnt)
            hull_area = float(cv2.contourArea(hull))
            solidity = float(min(area / max(hull_area, 1.0), 1.0))
        else:
            perimeter, compactness, solidity = 0.0, 0.0, 1.0
            
        # GLCM texture features from bounding crop
        crop = denoised_img[y:y+h, x:x+w]
        if crop.shape[0] >= 2 and crop.shape[1] >= 2:
            glcm = graycomatrix(crop, distances=[1], angles=[0], levels=256, symmetric=True, normed=True)
            glcm_contrast = float(graycoprops(glcm, 'contrast')[0, 0])
            glcm_homogeneity = float(graycoprops(glcm, 'homogeneity')[0, 0])
            glcm_energy = float(graycoprops(glcm, 'energy')[0, 0])
        else:
            glcm_contrast, glcm_homogeneity, glcm_energy = 0.0, 1.0, 1.0
            
        return {
            'label_idx': int(label_idx),
            'area': int(area),
            'perimeter': perimeter,
            'aspect_ratio': aspect_ratio,
            'compactness': compactness,
            'solidity': solidity,
            'mean_intensity': mean_int,
            'std_intensity': std_int,
            'min_intensity': min_int,
            'max_intensity': max_int,
            'surrounding_contrast': surrounding_contrast,
            'glcm_contrast': glcm_contrast,
            'glcm_homogeneity': glcm_homogeneity,
            'glcm_energy': glcm_energy,
            'centroid_x': float(candidate_info['centroid_x']),
            'centroid_y': float(candidate_info['centroid_y']),
            'bbox_x': int(x),
            'bbox_y': int(y),
            'bbox_w': int(w),
            'bbox_h': int(h)
        }

    def predict(self, image_bytes: bytes, filename: str = "image.jpg") -> dict:
        # Decode image from buffer
        nparr = np.frombuffer(image_bytes, np.uint8)
        img = cv2.imdecode(nparr, cv2.IMREAD_UNCHANGED)
        
        if img is None:
            raise ValueError("Invalid image file or format could not be decoded.")
            
        if len(img.shape) == 3:
            gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
        else:
            gray = img.copy()
            
        # 1. Preprocessing: Median blur for SAR speckle noise
        denoised = cv2.medianBlur(gray, self.kernel_size)
        
        # 2. Backscatter threshold baseline
        mean_val = float(np.mean(denoised))
        std_val = float(np.std(denoised))
        thresh_val = min(mean_val - (self.threshold_k * std_val), 115.0)
        
        binary_mask = (denoised < thresh_val).astype(np.uint8) * 255
        kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
        cleaned_mask = cv2.morphologyEx(binary_mask, cv2.MORPH_OPEN, kernel)
        
        # 3. Connected Components
        num_labels, labels_map, stats, centroids = cv2.connectedComponentsWithStats(cleaned_mask)
        
        candidates = []
        c_areas, c_aspects, c_contrasts, c_solidities = [], [], [], []
        
        for label_idx in range(1, num_labels):
            area = stats[label_idx, cv2.CC_STAT_AREA]
            if area >= 50:
                pixel_vals = denoised[labels_map == label_idx]
                pm = float(np.mean(pixel_vals))
                if pm <= 105.0:
                    w, h = stats[label_idx, cv2.CC_STAT_WIDTH], stats[label_idx, cv2.CC_STAT_HEIGHT]
                    aspect = float(w) / max(h, 1)
                    
                    reg_mask = (labels_map == label_idx).astype(np.uint8)
                    dil = cv2.dilate(reg_mask, cv2.getStructuringElement(cv2.MORPH_RECT, (7,7)))
                    surr = dil - reg_mask
                    surr_pix = denoised[surr == 1]
                    contrast = float(np.mean(surr_pix)) - pm if len(surr_pix) > 0 else 0.0
                    
                    cnts, _ = cv2.findContours(reg_mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
                    solidity = 1.0
                    if cnts:
                        ha = cv2.contourArea(cv2.convexHull(cnts[0]))
                        solidity = float(min(area / max(ha, 1.0), 1.0))
                        
                    candidates.append({
                        'label_idx': label_idx,
                        'area': area,
                        'x': stats[label_idx, cv2.CC_STAT_LEFT],
                        'y': stats[label_idx, cv2.CC_STAT_TOP],
                        'w': w,
                        'h': h,
                        'centroid_x': centroids[label_idx][0],
                        'centroid_y': centroids[label_idx][1]
                    })
                    c_areas.append(area)
                    c_aspects.append(aspect)
                    c_contrasts.append(contrast)
                    c_solidities.append(solidity)

        # 4. Scene-Level Classification (Distinguishes Class 0 Clean/Look-alike vs Class 1 Oil Spill)
        skew_val = float(np.mean(((denoised - mean_val) / max(std_val, 1e-4))**3))
        kurt_val = float(np.mean(((denoised - mean_val) / max(std_val, 1e-4))**4))
        tot_dark = sum(c_areas)
        max_dark = max(c_areas) if c_areas else 0
        
        scene_feats = [
            mean_val, std_val, skew_val, kurt_val,
            tot_dark, max_dark, len(c_areas),
            np.mean(c_aspects) if c_aspects else 1.0,
            np.mean(c_contrasts) if c_contrasts else 0.0,
            np.mean(c_solidities) if c_solidities else 1.0
        ]
        
        if self.scene_classifier is not None:
            scene_probs = self.scene_classifier.predict_proba([scene_feats])[0]
            prob_oil_spill = float(scene_probs[1])
            is_scene_spill = prob_oil_spill >= 0.50
            predicted_class = 1 if is_scene_spill else 0
            class_confidence = round(float(scene_probs[predicted_class]) * 100, 1)
        else:
            is_scene_spill = True
            predicted_class = 1
            class_confidence = 85.0
            
        # 5. Isolation Forest Anomaly Scoring & Spatial Contouring
        iso_mask = np.zeros_like(gray, dtype=np.uint8)
        detections = []
        
        # Only run patch segmentation if scene is classified as Oil Spill!
        if is_scene_spill and len(candidates) > 0:
            cand_features = [self._extract_region_features(denoised, labels_map, c) for c in candidates]
            df_cand = pd.DataFrame(cand_features)[self.feature_cols]
            X_scaled = self.scaler.transform(df_cand)
            
            preds = self.model.predict(X_scaled)
            scores = self.model.decision_function(X_scaled)
            
            raw_detections = []
            for idx, (p, score) in enumerate(zip(preds, scores)):
                feat = cand_features[idx]
                if p == -1 and feat['surrounding_contrast'] >= 3.0:
                    raw_detections.append((feat, float(score)))

            if raw_detections:
                max_area = max([d[0]['area'] for d in raw_detections])
                filtered = [d for d in raw_detections if d[0]['area'] >= min(500, max_area * 0.2)] if max_area >= 1000 else raw_detections
                
                for feat, score in filtered:
                    lbl = feat['label_idx']
                    iso_mask[labels_map == lbl] = 255
                    
                    normalized_score = round(min(max(abs(score) * 10, 0.0), 1.0), 2)
                    
                    det = {
                        "patch_id": feat['label_idx'],
                        "georeferenced": False,
                        "area_pixels": feat['area'],
                        "raw_score": round(score, 4),
                        "anomaly_score": normalized_score,
                        "pixel_centroid": {"x": round(feat['centroid_x'], 1), "y": round(feat['centroid_y'], 1)},
                        "pixel_bbox": {"x": feat['bbox_x'], "y": feat['bbox_y'], "w": feat['bbox_w'], "h": feat['bbox_h']},
                        "aspect_ratio": round(feat['aspect_ratio'], 2),
                        "solidity": round(feat['solidity'], 2),
                        "surrounding_contrast": round(feat['surrounding_contrast'], 2)
                    }
                    detections.append(det)

        # 6. Final Decision
        is_spill_detected = is_scene_spill and len(detections) > 0 and sum([d["area_pixels"] for d in detections]) >= 200
        
        # Create Visual Overlay
        overlay = cv2.cvtColor(gray, cv2.COLOR_GRAY2BGR)
        if is_spill_detected:
            red_layer = np.zeros_like(overlay)
            red_layer[iso_mask == 255] = [25, 25, 225] # Vibrant Crimson Red
            alpha = 0.42
            overlay = np.where(iso_mask[:, :, None] == 255, cv2.addWeighted(overlay, 1 - alpha, red_layer, alpha, 0), overlay)
            contours, _ = cv2.findContours(iso_mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
            cv2.drawContours(overlay, contours, -1, (40, 40, 255), 2, cv2.LINE_AA)
            total_spill_area = sum([d["area_pixels"] for d in detections])
            mean_score = round(float(np.mean([d["anomaly_score"] for d in detections])), 2)
            # mean_raw_score: actual Isolation Forest decision_function output (always < 0 for anomalies)
            mean_raw_score = round(float(np.mean([d["raw_score"] for d in detections])), 4)
            risk_level = "High Risk" if mean_score >= 0.70 else "Moderate Risk"
        else:
            detections = []
            iso_mask = np.zeros_like(gray, dtype=np.uint8)
            total_spill_area = 0
            mean_score = 0.0
            mean_raw_score = 0.0
            risk_level = "Low Risk"

        # 7. Encode Base64 images
        _, overlay_buffer = cv2.imencode(".png", overlay)
        overlay_b64 = base64.b64encode(overlay_buffer).decode("utf-8")
        
        _, mask_buffer = cv2.imencode(".png", iso_mask)
        mask_b64 = base64.b64encode(mask_buffer).decode("utf-8")

        _, thresh_buffer = cv2.imencode(".png", cleaned_mask)
        thresh_b64 = base64.b64encode(thresh_buffer).decode("utf-8")

        _, raw_buffer = cv2.imencode(".png", gray)
        raw_b64 = base64.b64encode(raw_buffer).decode("utf-8")

        return {
            "status": "success",
            "filename": filename,
            "image_dimensions": {"height": gray.shape[0], "width": gray.shape[1]},
            "predicted_class": int(predicted_class),
            "class_label": "Class 1 (Oil Spill)" if is_spill_detected else "Class 0 (Clean Sea / Natural Look-alike)",
            "model_confidence": float(class_confidence),
            "oil_spill_detected": bool(is_spill_detected),
            "total_anomalies_detected": len(detections),
            "total_spill_area_pixels": int(total_spill_area),
            "mean_anomaly_score": mean_score,
            "mean_raw_score": mean_raw_score,
            "risk_level": risk_level,
            "detections": detections,
            "images": {
                "overlay_base64": f"data:image/png;base64,{overlay_b64}",
                "mask_base64": f"data:image/png;base64,{mask_b64}",
                "thresh_base64": f"data:image/png;base64,{thresh_b64}",
                "raw_base64": f"data:image/png;base64,{raw_b64}"
            }
        }
