"""
FastAPI Server & WebSocket Streaming Engine
Provides:
1. Low-latency WebSocket (/ws/stream) for real-time 3D mesh & kinematic streaming.
2. REST endpoints for benchmark simulation, video uploads, and Gemini configuration.
3. CORS middleware and connection lifecycle management.
"""

import asyncio
import base64
import json
import logging
import time
from typing import Dict, Any

import cv2
import numpy as np
from fastapi import FastAPI, WebSocket, WebSocketDisconnect, UploadFile, File, Form
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from .dual_pathway import DualPathwayCoordinator
from .benchmark_data import generate_benchmark_lift, get_benchmark_metadata

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("BiomechServer")

app = FastAPI(
    title="Parametric 3D HMR Biomechanical Engine",
    description="Dual-Pathway 3D Mesh Recovery & Kinematic Calculus API for Compound Lifts",
    version="1.0.0"
)

# Enable CORS for frontend development
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Shared coordinator instance
coordinator = DualPathwayCoordinator(lift_type="Barbell_Squat")


class GeminiConfigRequest(BaseModel):
    api_key: str


class LiftConfigRequest(BaseModel):
    lift_type: str


@app.get("/api/health")
async def health_check():
    return {
        "status": "healthy",
        "engine": "Parametric 3D HMR Biomechanical Engine",
        "lift_type": coordinator.lift_type,
        "gemini_active": coordinator.gemini_coach.client is not None,
        "mediapipe_active": coordinator.mp_pose is not None
    }


@app.post("/api/config/lift")
async def set_lift(config: LiftConfigRequest):
    coordinator.set_lift_type(config.lift_type)
    return {"status": "success", "lift_type": config.lift_type}


@app.post("/api/config/gemini")
async def configure_gemini(config: GeminiConfigRequest):
    coordinator.gemini_coach.set_api_key(config.api_key)
    return {
        "status": "success",
        "gemini_active": coordinator.gemini_coach.client is not None
    }


@app.get("/api/benchmark/{lift_id}")
async def get_benchmark_simulation(lift_id: str):
    """
    Returns pre-computed benchmark frames and keyframe bookmarks for instant browser rendering.
    """
    frames = generate_benchmark_lift(lift_id=lift_id, fps=30, duration_sec=4.0)
    meta = get_benchmark_metadata(lift_id=lift_id)
    return {
        "lift_id": lift_id,
        "total_frames": len(frames),
        "fps": 30,
        "metadata": meta,
        "frames": frames
    }


@app.websocket("/ws/stream")
async def websocket_stream(websocket: WebSocket):
    await websocket.accept()
    logger.info("Client connected to /ws/stream")

    try:
        while True:
            raw_text = await websocket.receive_text()
            try:
                msg = json.loads(raw_text)
            except Exception:
                continue

            msg_type = msg.get("type", "")

            # 1. Incoming Landmark Frame (from Client MediaPipe or synthetic benchmark)
            if msg_type == "FRAME_LANDMARKS":
                raw_joints = msg.get("joints", {})
                timestamp = float(msg.get("timestamp", time.time()))

                # Convert lists back to np.ndarray
                joints_dict = {
                    k: np.array(v, dtype=np.float32)
                    for k, v in raw_joints.items()
                }

                # Run full dual-pathway pipeline
                result = coordinator.process_raw_landmarks(joints_dict, timestamp)
                result["type"] = "TELEMETRY_UPDATE"
                await websocket.send_text(json.dumps(result))

            # 2. Incoming RGB Frame (Base64 JPEG/PNG from webcam)
            elif msg_type == "FRAME_RGB":
                img_b64 = msg.get("image", "")
                timestamp = float(msg.get("timestamp", time.time()))
                if "," in img_b64:
                    img_b64 = img_b64.split(",")[1]

                img_bytes = base64.b64decode(img_b64)
                np_arr = np.frombuffer(img_bytes, np.uint8)
                img_cv2 = cv2.imdecode(np_arr, cv2.IMREAD_COLOR)

                if img_cv2 is not None:
                    # Convert BGR to RGB
                    img_rgb = cv2.cvtColor(img_cv2, cv2.COLOR_BGR2RGB)
                    result = coordinator.process_rgb_image(img_rgb, timestamp)
                    if result:
                        result["type"] = "TELEMETRY_UPDATE"
                        await websocket.send_text(json.dumps(result))

            # 3. Stream Synthetic Benchmark on server side
            elif msg_type == "RUN_BENCHMARK":
                lift_id = msg.get("lift_id", "valgus_squat")
                speed = float(msg.get("speed", 1.0))
                frames = generate_benchmark_lift(lift_id=lift_id, fps=30, duration_sec=4.0)

                delay = (1.0 / 30.0) / speed
                for f in frames:
                    joints_dict = {
                        k: np.array(v, dtype=np.float32)
                        for k, v in f["joints"].items()
                    }
                    result = coordinator.process_raw_landmarks(joints_dict, f["timestamp"])
                    result["type"] = "TELEMETRY_UPDATE"
                    result["benchmark_progress"] = f["frame_idx"] / len(frames)
                    await websocket.send_text(json.dumps(result))
                    await asyncio.sleep(delay)

            # 4. Configuration updates
            elif msg_type == "SET_LIFT":
                new_lift = msg.get("lift_type", "Barbell_Squat")
                coordinator.set_lift_type(new_lift)
                await websocket.send_text(json.dumps({
                    "type": "CONFIG_UPDATE",
                    "lift_type": new_lift
                }))

            elif msg_type == "SET_GEMINI_KEY":
                key = msg.get("api_key", "")
                coordinator.gemini_coach.set_api_key(key)
                await websocket.send_text(json.dumps({
                    "type": "CONFIG_UPDATE",
                    "gemini_active": coordinator.gemini_coach.client is not None
                }))

    except WebSocketDisconnect:
        logger.info("Client disconnected from /ws/stream")
    except Exception as e:
        logger.error(f"WebSocket error: {e}")


def main():
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)


if __name__ == "__main__":
    main()
