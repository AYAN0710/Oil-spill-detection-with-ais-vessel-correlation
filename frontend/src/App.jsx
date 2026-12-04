import React, { useState, useRef } from 'react';
import {
  Upload,
  FolderOpen,
  ArrowRight,
  CheckCircle2,
  AlertTriangle,
  Droplet,
  Crosshair,
  Download,
  RotateCcw,
  Satellite,
  Play,
  BarChart3,
  Ship,
  Info,
  Loader2
} from 'lucide-react';

const BACKEND_URLS = [
  "/api",
  "http://127.0.0.1:8001",
  "http://127.0.0.1:8000"
];

export default function App() {
  const [selectedFile, setSelectedFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [activeMaskTab, setActiveMaskTab] = useState('overlay');
  const fileInputRef = useRef(null);

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      setSelectedFile(file);
      setPreviewUrl(URL.createObjectURL(file));
      setResult(null);
      setError(null);
      runInference(file);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (file) {
      setSelectedFile(file);
      setPreviewUrl(URL.createObjectURL(file));
      setResult(null);
      setError(null);
      runInference(file);
    }
  };

  const loadSampleImage = async (path, filename) => {
    try {
      setLoading(true);
      setError(null);
      setResult(null);
      const res = await fetch(path);
      const blob = await res.blob();
      const file = new File([blob], filename, { type: 'image/jpeg' });
      setSelectedFile(file);
      setPreviewUrl(path);
      await runInference(file);
    } catch (err) {
      setError("Failed to load sample: " + err.message);
      setLoading(false);
    }
  };

  const runInference = async (fileToProcess = selectedFile) => {
    if (!fileToProcess) return;

    setLoading(true);
    setError(null);

    let lastError = null;
    let data = null;

    for (const baseUrl of BACKEND_URLS) {
      try {
        const formData = new FormData();
        formData.append("file", fileToProcess);

        const response = await fetch(`${baseUrl}/predict`, {
          method: "POST",
          body: formData,
        });

        if (response.ok) {
          data = await response.json();
          break;
        } else {
          const errBody = await response.json().catch(() => ({}));
          lastError = new Error(errBody.detail || `Server returned error (${response.status})`);
        }
      } catch (err) {
        lastError = err;
      }
    }

    if (data) {
      setResult(data);
    } else {
      setError(lastError?.message || "Failed to connect to FastAPI backend. Please ensure the backend is running on port 8001 or 8000.");
    }

    setLoading(false);
  };

  const downloadReport = () => {
    if (!result) return;
    const reportData = {
      title: "Sentinel-1 SAR Oil Spill Anomaly Report",
      generated_at: new Date().toISOString(),
      detection_summary: {
        filename: result.filename,
        oil_spill_detected: result.oil_spill_detected,
        total_anomalies: result.total_anomalies_detected,
        total_spill_area_pixels: result.total_spill_area_pixels,
        mean_anomaly_score: result.mean_anomaly_score,
        risk_level: result.risk_level,
        scene_coverage_percent: ((result.total_spill_area_pixels / (400 * 400)) * 100).toFixed(2) + "%"
      },
      detections: result.detections,
      ais_correlation: result.ais_correlation || null
    };
    const blob = new Blob([JSON.stringify(reportData, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `oil_spill_report_${result.filename.split('.')[0]}.json`;
    a.click();
  };

  const resetUpload = () => {
    setSelectedFile(null);
    setPreviewUrl(null);
    setResult(null);
    setError(null);
    setActiveMaskTab('overlay');
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  return (
    <div className="min-h-screen bg-[#0b0f14] text-slate-200 flex flex-col">
      {/* Top Bar */}
      <header className="w-full border-b border-[#232b36] bg-[#0f141b]">
        <div className="max-w-7xl mx-auto px-5 h-14 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded bg-[#18212d] border border-[#2a3544] flex items-center justify-center text-slate-200">
              <Satellite className="w-4 h-4" />
            </div>
            <div className="flex items-baseline gap-3">
              <h1 className="text-sm font-semibold text-slate-100 tracking-tight">
                Sentinel-1 SAR Oil Spill Detection
              </h1>
              <span className="hidden md:inline text-xs text-slate-500">
                Isolation Forest + AIS DBSCAN Correlation
              </span>
            </div>
          </div>

          <div className="hidden sm:flex items-center gap-4 text-xs font-mono text-slate-400">
            <span>C-Band 5.405 GHz</span>
            <span className="text-slate-600">|</span>
            <span>400 x 400 px (10 m/px)</span>
          </div>
        </div>
      </header>

      {/* Main Workspace */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-5 py-6 space-y-5">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* Left Column: Input Panel */}
          <section className="lg:col-span-5 panel p-5 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between pb-3 mb-4 border-b border-[#232b36]">
                <div>
                  <h2 className="text-sm font-semibold text-slate-100">
                    Input SAR Scene
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Upload a single-band grayscale Sentinel-1 chip
                  </p>
                </div>
                <span className="text-[11px] font-mono text-slate-500">
                  JPG / PNG / TIF
                </span>
              </div>

              {/* Dropzone */}
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={handleDrop}
                className="border border-dashed border-[#2f3b4a] hover:border-[#4b5c73] rounded-md p-5 text-center transition-colors bg-[#0d1218] flex flex-col items-center justify-center min-h-[220px]"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".jpg,.jpeg,.png,.tif,.tiff"
                  onChange={handleFileChange}
                  className="hidden"
                />

                {previewUrl ? (
                  <div className="space-y-3 py-1">
                    <div className="inline-block border border-[#2f3b4a] rounded overflow-hidden bg-black">
                      <img
                        src={previewUrl}
                        alt="Uploaded SAR Chip"
                        className="w-36 h-36 object-cover"
                      />
                    </div>

                    <div>
                      <p className="text-xs font-mono font-medium text-slate-200 truncate max-w-xs mx-auto">
                        {selectedFile?.name || "Uploaded Chip"}
                      </p>
                      <p className="text-[11px] text-slate-500 font-mono mt-0.5">
                        {selectedFile?.size ? `${(selectedFile.size / 1024).toFixed(1)} KB` : '400 x 400 px'}
                      </p>
                    </div>

                    <div className="flex items-center justify-center gap-3 pt-1">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="text-xs text-blue-400 hover:text-blue-300 font-medium cursor-pointer"
                      >
                        Replace file
                      </button>
                      <span className="text-slate-600 text-xs">/</span>
                      <button
                        type="button"
                        onClick={resetUpload}
                        className="text-xs text-slate-400 hover:text-rose-400 font-medium cursor-pointer"
                      >
                        Clear
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3 py-3">
                    <div className="w-10 h-10 mx-auto rounded bg-[#161e29] border border-[#263140] flex items-center justify-center text-slate-400">
                      <Upload className="w-4 h-4" />
                    </div>

                    <div>
                      <p className="text-xs font-medium text-slate-300">
                        Drop SAR image here or browse local files
                      </p>
                      <p className="text-[11px] text-slate-500 mt-1">
                        Expected format: 400x400 grayscale chip
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="px-4 py-1.5 rounded bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <FolderOpen className="w-3.5 h-3.5" />
                      <span>Select File</span>
                    </button>
                  </div>
                )}
              </div>

              {selectedFile && (
                <button
                  onClick={() => runInference()}
                  disabled={loading}
                  className={`w-full mt-3 py-2 px-4 rounded text-xs font-medium transition-colors flex items-center justify-center gap-2 ${
                    loading
                      ? 'bg-[#1c2430] text-slate-400 cursor-not-allowed border border-[#2a3442]'
                      : 'bg-[#2563eb] hover:bg-[#1d4ed8] text-white cursor-pointer'
                  }`}
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Processing SAR Scene...</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5" />
                      <span>Run Detection</span>
                    </>
                  )}
                </button>
              )}
            </div>

            {/* CSIRO Sample Chips */}
            <div className="mt-5 pt-4 border-t border-[#232b36] space-y-2">
              <span className="text-[11px] font-mono text-slate-400 uppercase tracking-wider block">
                CSIRO Reference Samples
              </span>

              <button
                type="button"
                onClick={() => loadSampleImage('/sample_oil_slick.jpg', 'sample_oil_slick.jpg')}
                className="w-full p-2.5 rounded bg-[#0d1218] border border-[#232b36] hover:border-[#3b4758] flex items-center justify-between cursor-pointer transition-colors text-left group"
              >
                <div className="flex items-center gap-3">
                  <img
                    src="/sample_oil_slick.jpg"
                    alt="Oil Slick Sample"
                    className="w-12 h-9 rounded-sm object-cover border border-[#2a3442]"
                  />
                  <div>
                    <div className="text-xs font-medium text-slate-200 group-hover:text-white">
                      Class 1 — Oil Slick Sample
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Mineral oil backscatter damping
                    </div>
                  </div>
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-slate-300" />
              </button>

              <button
                type="button"
                onClick={() => loadSampleImage('/sample_clean_sea.jpg', 'sample_clean_sea.jpg')}
                className="w-full p-2.5 rounded bg-[#0d1218] border border-[#232b36] hover:border-[#3b4758] flex items-center justify-between cursor-pointer transition-colors text-left group"
              >
                <div className="flex items-center gap-3">
                  <img
                    src="/sample_clean_sea.jpg"
                    alt="Clean Sea Sample"
                    className="w-12 h-9 rounded-sm object-cover border border-[#2a3442]"
                  />
                  <div>
                    <div className="text-xs font-medium text-slate-200 group-hover:text-white">
                      Class 0 — Clean Sea Sample
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Normal ocean / look-alike clutter
                    </div>
                  </div>
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-slate-300" />
              </button>
            </div>

            {error && (
              <div className="mt-4 p-3 rounded bg-rose-950/50 border border-rose-800/70 text-rose-200 text-xs">
                {error}
              </div>
            )}
          </section>

          {/* Right Column: Results & Analysis */}
          <section className="lg:col-span-7 panel p-5 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between pb-3 mb-4 border-b border-[#232b36]">
                <div className="flex items-center gap-2">
                  {result ? (
                    result.oil_spill_detected ? (
                      <AlertTriangle className="w-4 h-4 text-rose-400" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    )
                  ) : (
                    <Satellite className="w-4 h-4 text-slate-400" />
                  )}
                  <h2 className="text-sm font-semibold text-slate-100">
                    Detection Output
                  </h2>
                </div>

                <div className="text-xs font-mono text-slate-400 px-2.5 py-0.5 rounded bg-[#0d1218] border border-[#232b36]">
                  {result ? result.filename : "No scene loaded"}
                </div>
              </div>

              {/* Status Banner */}
              {result && (
                <div className={`mb-4 p-3.5 rounded border flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                  result.oil_spill_detected
                    ? 'bg-rose-950/30 border-rose-800/60'
                    : 'bg-emerald-950/30 border-emerald-800/60'
                }`}>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`text-xs font-semibold font-mono uppercase tracking-wide ${
                        result.oil_spill_detected ? 'text-rose-300' : 'text-emerald-300'
                      }`}>
                        {result.oil_spill_detected ? 'Oil Spill Detected' : 'No Oil Spill Detected'}
                      </span>
                      <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-[#0d1218] border border-[#232b36] text-slate-300">
                        {result.class_label || (result.oil_spill_detected ? 'Class 1' : 'Class 0')}
                      </span>
                    </div>
                    <p className="text-xs text-slate-300 mt-1">
                      {result.oil_spill_detected
                        ? `Scene classifier & Isolation Forest confirmed slick anomaly (${result.model_confidence}% confidence).`
                        : `Scene classified as clean sea / natural look-alike (${result.model_confidence}% confidence).`}
                    </p>
                  </div>

                  <span className={`text-[11px] font-mono font-semibold px-2.5 py-1 rounded self-start sm:self-center border ${
                    result.oil_spill_detected
                      ? 'bg-rose-900/40 text-rose-200 border-rose-700/60'
                      : 'bg-emerald-900/40 text-emerald-200 border-emerald-700/60'
                  }`}>
                    {result.risk_level}
                  </span>
                </div>
              )}

              {/* Layer Tabs */}
              {result && (
                <div className="mb-3.5 flex flex-wrap gap-1 border-b border-[#232b36] pb-2 text-xs">
                  <button
                    onClick={() => setActiveMaskTab('overlay')}
                    className={`px-3 py-1.5 rounded font-medium transition-colors cursor-pointer ${
                      activeMaskTab === 'overlay'
                        ? 'bg-[#2563eb] text-white'
                        : 'text-slate-400 hover:text-slate-200 hover:bg-[#18202b]'
                    }`}
                  >
                    Spill Overlay
                  </button>

                  <button
                    onClick={() => setActiveMaskTab('iso_mask')}
                    className={`px-3 py-1.5 rounded font-medium transition-colors cursor-pointer ${
                      activeMaskTab === 'iso_mask'
                        ? 'bg-[#2563eb] text-white'
                        : 'text-slate-400 hover:text-slate-200 hover:bg-[#18202b]'
                    }`}
                  >
                    Isolation Forest Mask
                  </button>

                  <button
                    onClick={() => setActiveMaskTab('thresh_mask')}
                    className={`px-3 py-1.5 rounded font-medium transition-colors cursor-pointer ${
                      activeMaskTab === 'thresh_mask'
                        ? 'bg-[#2563eb] text-white'
                        : 'text-slate-400 hover:text-slate-200 hover:bg-[#18202b]'
                    }`}
                  >
                    Threshold Mask
                  </button>

                  <button
                    onClick={() => setActiveMaskTab('raw')}
                    className={`px-3 py-1.5 rounded font-medium transition-colors cursor-pointer ${
                      activeMaskTab === 'raw'
                        ? 'bg-[#2563eb] text-white'
                        : 'text-slate-400 hover:text-slate-200 hover:bg-[#18202b]'
                    }`}
                  >
                    Raw SAR
                  </button>

                  <button
                    onClick={() => setActiveMaskTab('ais')}
                    className={`px-3 py-1.5 rounded font-medium transition-colors inline-flex items-center gap-1.5 cursor-pointer ${
                      activeMaskTab === 'ais'
                        ? 'bg-amber-600 text-white'
                        : 'text-amber-300 hover:text-amber-200 bg-amber-950/30 border border-amber-800/50'
                    }`}
                  >
                    <Ship className="w-3.5 h-3.5" />
                    <span>AIS Vessel Track</span>
                  </button>
                </div>
              )}

              {/* Image Viewport + Metrics */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch">
                {/* Viewport (7 cols) */}
                <div className="md:col-span-7 rounded bg-[#070a0e] border border-[#232b36] flex flex-col justify-between overflow-hidden min-h-[300px]">
                  <div className="flex-1 flex items-center justify-center relative">
                    {loading ? (
                      <div className="flex flex-col items-center gap-2.5 py-16 text-slate-400">
                        <Loader2 className="w-6 h-6 animate-spin text-blue-400" />
                        <span className="text-xs font-mono">Running inference...</span>
                      </div>
                    ) : result ? (
                      <>
                        {activeMaskTab === 'overlay' && (
                          <img
                            src={result.images.overlay_base64}
                            alt="Spill Overlay"
                            className="w-full h-full object-cover"
                          />
                        )}
                        {activeMaskTab === 'iso_mask' && (
                          <img
                            src={result.images.mask_base64}
                            alt="Isolation Forest Mask"
                            className="w-full h-full object-cover filter invert"
                          />
                        )}
                        {activeMaskTab === 'thresh_mask' && (
                          <img
                            src={result.images.thresh_base64}
                            alt="Baseline Threshold Mask"
                            className="w-full h-full object-cover filter invert"
                          />
                        )}
                        {activeMaskTab === 'raw' && (
                          <img
                            src={result.images.raw_base64}
                            alt="Raw Satellite Chip"
                            className="w-full h-full object-cover"
                          />
                        )}
                        {activeMaskTab === 'ais' && (
                          <div className="relative w-full h-full flex items-center justify-center">
                            <img
                              src={result.images.overlay_base64}
                              alt="AIS Satellite Overlay"
                              className="w-full h-full object-cover"
                            />
                            {result.ais_correlation && (
                              <svg viewBox="0 0 400 400" className="absolute inset-0 w-full h-full pointer-events-none">
                                {result.ais_correlation.all_vessels.map((v) => (
                                  <g key={v.id}>
                                    <polyline
                                      points={v.trajectory.map(p => `${p.x},${p.y}`).join(' ')}
                                      fill="none"
                                      stroke={v.is_suspect ? '#f43f5e' : '#38bdf8'}
                                      strokeWidth={v.is_suspect ? '2' : '1.5'}
                                      strokeDasharray={v.is_suspect ? 'none' : '4 4'}
                                      opacity="0.9"
                                    />
                                    <circle
                                      cx={v.x}
                                      cy={v.y}
                                      r={v.is_suspect ? 6.5 : 4.5}
                                      fill={v.is_suspect ? '#ef4444' : '#0ea5e9'}
                                      stroke="#ffffff"
                                      strokeWidth="1.5"
                                    />
                                    <text
                                      x={v.x + 8}
                                      y={v.y - 4}
                                      fill={v.is_suspect ? '#fecaca' : '#bae6fd'}
                                      fontSize="10"
                                      fontFamily="monospace"
                                      fontWeight="600"
                                    >
                                      {v.is_suspect ? `${v.name} [SUSPECT]` : v.name}
                                    </text>
                                  </g>
                                ))}
                              </svg>
                            )}
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="text-center p-8 text-slate-500 space-y-2">
                        <Satellite className="w-6 h-6 mx-auto text-slate-600" />
                        <p className="text-xs font-medium text-slate-300">
                          No SAR scene analyzed
                        </p>
                        <p className="text-[11px] text-slate-500 max-w-xs mx-auto">
                          Upload a Sentinel-1 chip or select a reference sample on the left.
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Viewport Legend Bar */}
                  {result && (
                    <div className="px-3 py-2 bg-[#0d1218] border-t border-[#232b36] flex items-center gap-2 text-[11px] font-mono text-slate-300">
                      {activeMaskTab === 'ais' && (
                        result.ais_correlation?.suspect_vessel ? (
                          <>
                            <span className="w-2 h-2 rounded-full bg-rose-500 inline-block" />
                            <span>DBSCAN Suspect: {result.ais_correlation.suspect_vessel.name}</span>
                          </>
                        ) : (
                          <>
                            <span className="w-2 h-2 rounded-full bg-sky-400 inline-block" />
                            <span>AIS Traffic: Normal Transit (No Correlated Spill)</span>
                          </>
                        )
                      )}
                      {activeMaskTab === 'overlay' && (
                        result.oil_spill_detected ? (
                          <>
                            <span className="w-2.5 h-2.5 rounded-sm bg-red-600 inline-block" />
                            <span>Detected Oil Spill Contour</span>
                          </>
                        ) : (
                          <>
                            <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500 inline-block" />
                            <span>Clean Ocean Background</span>
                          </>
                        )
                      )}
                      {activeMaskTab === 'iso_mask' && (
                        <>
                          <span className="w-2.5 h-2.5 rounded-sm bg-black border border-slate-400 inline-block" />
                          <span>Isolation Forest Anomaly Mask</span>
                        </>
                      )}
                      {activeMaskTab === 'thresh_mask' && (
                        <>
                          <span className="w-2.5 h-2.5 rounded-sm bg-black border border-slate-400 inline-block" />
                          <span>Low-Backscatter Threshold Candidates</span>
                        </>
                      )}
                      {activeMaskTab === 'raw' && (
                        <>
                          <span className="w-2.5 h-2.5 rounded-sm bg-slate-400 inline-block" />
                          <span>Raw C-Band Backscatter Intensity</span>
                        </>
                      )}
                    </div>
                  )}
                </div>

                {/* Metric Summary Cards (5 cols) */}
                <div className="md:col-span-5 flex flex-col justify-between gap-3">
                  {/* Anomaly Score */}
                  <div className="panel-inset p-3.5 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded bg-[#151d28] border border-[#243040] flex items-center justify-center text-slate-300">
                        <Droplet className="w-4 h-4" />
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-400 block font-mono uppercase">
                          IF Anomaly Score
                        </span>
                        {/* Primary: raw decision_function score (< 0 = anomaly, as per IsolationForest) */}
                        <span className={`text-xl font-semibold font-mono block leading-tight ${
                          result?.mean_raw_score < 0 ? 'text-rose-300' : 'text-emerald-300'
                        }`}>
                          {result ? (result.mean_raw_score !== undefined ? result.mean_raw_score.toFixed(4) : result.mean_anomaly_score.toFixed(2)) : "--"}
                        </span>
                        {/* Secondary: normalized 0–1 severity for reference */}
                        {result?.detections?.length > 0 && (
                          <span className="text-[10px] text-slate-400 font-mono block mt-0.5">
                            Normalized severity: {result.mean_anomaly_score.toFixed(2)} / 1.0
                          </span>
                        )}
                        {result && result.mean_raw_score !== undefined && (
                          <span className={`text-[10px] font-mono block ${result.mean_raw_score < 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
                            {result.mean_raw_score < 0 ? '< 0 → Anomaly (Oil Spill)' : '≥ 0 → Normal'}
                          </span>
                        )}
                      </div>
                    </div>

                    <span className={`px-2 py-0.5 rounded text-[11px] font-mono border ${
                      result
                        ? (result.risk_level === "High Risk"
                            ? "bg-rose-950/60 border-rose-800/70 text-rose-300"
                            : result.risk_level === "Moderate Risk"
                              ? "bg-amber-950/60 border-amber-800/70 text-amber-300"
                              : "bg-emerald-950/60 border-emerald-800/70 text-emerald-300")
                        : "bg-[#151c26] text-slate-500 border-[#232b36]"
                    }`}>
                      {result ? result.risk_level : "Pending"}
                    </span>
                  </div>

                  {/* Spill Area */}
                  <div className="panel-inset p-3.5 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded bg-[#151d28] border border-[#243040] flex items-center justify-center text-slate-300">
                        <Crosshair className="w-4 h-4" />
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-400 block font-mono uppercase">
                          Spill Area
                        </span>
                        <span className="text-base font-semibold text-slate-100 font-mono block">
                          {result ? (result.oil_spill_detected ? `${result.total_spill_area_pixels} px` : "0 px") : "--"}
                        </span>
                        <span className="text-[11px] text-slate-500 font-mono">
                          {result ? (result.oil_spill_detected ? `${result.total_anomalies_detected} region(s)` : "0 regions") : "Awaiting input"}
                        </span>
                      </div>
                    </div>

                    <div className="w-11 h-9 rounded-sm overflow-hidden border border-[#2a3442] bg-[#070a0e] flex items-center justify-center">
                      {result && result.oil_spill_detected ? (
                        <img src={result.images.overlay_base64} alt="Thumbnail" className="w-full h-full object-cover" />
                      ) : (
                        <span className="text-[10px] font-mono text-slate-500">
                          {result ? "Clean" : "--"}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Diagnosis */}
                  <div className="panel-inset p-3.5 space-y-1.5 flex-1">
                    <div className="flex items-center gap-1.5 text-slate-300 text-xs font-medium">
                      <Info className="w-3.5 h-3.5 text-slate-400" />
                      <span>Model Diagnosis</span>
                    </div>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      {result ? (
                        result.oil_spill_detected
                          ? `Class 1 (Oil Spill) inferred at ${result.model_confidence}% confidence. Capillary wave damping isolated against sea clutter.`
                          : `${result.class_label} inferred at ${result.model_confidence}% confidence. No mineral oil signature detected.`
                      ) : (
                        "Upload a Sentinel-1 SAR chip to compute backscatter anomaly score, area, and AIS vessel correlation."
                      )}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom Actions */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-5 pt-4 border-t border-[#232b36]">
              <button
                onClick={downloadReport}
                disabled={!result}
                className="py-2 px-4 rounded bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-xs font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export JSON Report</span>
              </button>

              <button
                onClick={resetUpload}
                disabled={!selectedFile && !result}
                className="py-2 px-4 rounded bg-[#18202b] hover:bg-[#202a38] border border-[#2a3442] text-slate-200 text-xs font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <RotateCcw className="w-3.5 h-3.5 text-slate-400" />
                <span>Reset Workspace</span>
              </button>
            </div>
          </section>
        </div>

        {/* Region Analysis Table */}
        {result && result.oil_spill_detected && result.detections && result.detections.length > 0 && (
          <section className="panel p-5 space-y-3">
            <div className="flex items-center justify-between border-b border-[#232b36] pb-3">
              <div className="flex items-center gap-2 text-slate-100 font-semibold text-sm">
                <BarChart3 className="w-4 h-4 text-slate-400" />
                <span>Detected Patch Feature Breakdown</span>
              </div>
              <span className="text-xs font-mono text-slate-400">
                13-D Feature Extraction
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left font-mono text-xs text-slate-300">
                <thead>
                  <tr className="border-b border-[#232b36] text-[11px] text-slate-400">
                    <th className="pb-2 font-medium">Patch ID</th>
                    <th className="pb-2 font-medium">Centroid (X, Y)</th>
                    <th className="pb-2 font-medium">Bounding Box</th>
                    <th className="pb-2 font-medium">Area</th>
                    <th className="pb-2 font-medium">Aspect Ratio</th>
                    <th className="pb-2 font-medium">Solidity</th>
                    <th className="pb-2 font-medium">Contrast</th>
                    <th className="pb-2 font-medium">Severity</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1c232d]">
                  {result.detections.map((d) => (
                    <tr key={d.patch_id} className="hover:bg-[#161c25]">
                      <td className="py-2.5 text-rose-400 font-semibold">#{d.patch_id}</td>
                      <td className="py-2.5">({d.pixel_centroid.x}, {d.pixel_centroid.y})</td>
                      <td className="py-2.5 text-slate-400">[{d.pixel_bbox.x}, {d.pixel_bbox.y}, {d.pixel_bbox.w}, {d.pixel_bbox.h}]</td>
                      <td className="py-2.5 text-slate-100 font-medium">{d.area_pixels} px</td>
                      <td className="py-2.5">{d.aspect_ratio}</td>
                      <td className="py-2.5">{d.solidity}</td>
                      <td className="py-2.5 text-amber-300">+{d.surrounding_contrast}</td>
                      <td className="py-2.5">
                        <span className="px-2 py-0.5 rounded bg-rose-950/60 text-rose-300 border border-rose-800/60 text-[11px]">
                          {result.risk_level}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* AIS Vessel Correlation Table */}
        {result && (activeMaskTab === 'ais' || result.oil_spill_detected) && result.ais_correlation && (
          <section className="panel p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-[#232b36] pb-3 gap-2">
              <div className="flex items-center gap-2 text-slate-100 font-semibold text-sm flex-wrap">
                <Ship className="w-4 h-4 text-slate-400" />
                <span>AIS Vessel Spatio-Temporal Correlation</span>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-[#18202b] text-slate-300 border border-[#2a3442]">
                  DBSCAN (eps=50, min_samples=2)
                </span>
              </div>
              <span className="text-xs font-mono text-slate-400">
                Slick Cluster: #{result.ais_correlation.slick_cluster_id}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left font-mono text-xs text-slate-300">
                <thead>
                  <tr className="border-b border-[#232b36] text-[11px] text-slate-400">
                    <th className="pb-2 font-medium">Vessel Name</th>
                    <th className="pb-2 font-medium">Type</th>
                    <th className="pb-2 font-medium">MMSI / Flag</th>
                    <th className="pb-2 font-medium">Speed</th>
                    <th className="pb-2 font-medium">Distance to Spill</th>
                    <th className="pb-2 font-medium">DBSCAN Cluster</th>
                    <th className="pb-2 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1c232d]">
                  {result.ais_correlation.all_vessels.map((v) => (
                    <tr key={v.id} className={v.is_suspect ? "bg-rose-950/20" : "hover:bg-[#161c25]"}>
                      <td className={`py-2.5 font-semibold ${v.is_suspect ? "text-rose-300" : "text-slate-200"}`}>
                        {v.name}
                      </td>
                      <td className="py-2.5">{v.vessel_type}</td>
                      <td className="py-2.5 text-slate-400">{v.mmsi} ({v.flag})</td>
                      <td className="py-2.5 text-slate-100">{v.speed_knots} kts</td>
                      <td className="py-2.5 text-amber-300">{v.distance_km} km ({v.distance_px} px)</td>
                      <td className="py-2.5">
                        <span className={`px-2 py-0.5 rounded text-[11px] font-mono ${
                          v.cluster_id === result.ais_correlation.slick_cluster_id && v.cluster_id !== -1
                            ? "bg-rose-950/60 text-rose-300 border border-rose-800/60 font-semibold"
                            : "bg-[#18202b] text-slate-400 border border-[#232b36]"
                        }`}>
                          {v.cluster_id === -1 ? "Noise (-1)" : `Cluster #${v.cluster_id}`}
                        </span>
                      </td>
                      <td className="py-2.5">
                        <span className={`px-2 py-0.5 rounded text-[11px] border ${
                          v.is_suspect
                            ? "bg-rose-950/60 text-rose-300 border-rose-800/60 font-semibold"
                            : "bg-emerald-950/50 text-emerald-300 border-emerald-800/50"
                        }`}>
                          {v.is_suspect ? "Primary Suspect" : "Clear"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </main>

      {/* Footer */}
      <footer className="w-full py-3.5 px-5 border-t border-[#232b36] bg-[#0f141b] text-center text-[11px] font-mono text-slate-500">
        INT396 Unsupervised Learning · Sentinel-1 SAR & AIS Correlation Workspace
      </footer>
    </div>
  );
}
