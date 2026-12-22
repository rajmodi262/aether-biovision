"""
Gemini Multimodal Agentic Pipeline & Biomechanical Coaching Engine
Dispatches serialized biomechanical telemetry to Gemini Flash for elite coaching directives.
Features:
1. Online Gemini reasoning via google.genai Client.
2. Built-in Autonomous Biomechanical Expert Engine fallback for offline/instant execution.
3. Formats concise, tactical audio cues and WebGL overlay vectors.
"""

import os
import json
import logging
from typing import Dict, Any, Optional

logger = logging.getLogger("GeminiCoach")


class GeminiBiomechanicalCoach:
    """
    Multimodal AI Coaching Engine for Compound Lifts.
    """

    def __init__(self, api_key: Optional[str] = None):
        self.api_key = api_key or os.environ.get("GEMINI_API_KEY")
        self.client = None
        self._init_client()

    def set_api_key(self, api_key: str):
        self.api_key = api_key
        self._init_client()

    def _init_client(self):
        if not self.api_key:
            self.client = None
            return

        try:
            from google import genai
            self.client = genai.Client(api_key=self.api_key)
            logger.info("Initialized Gemini Client successfully.")
        except Exception as e:
            logger.warning(f"Failed to initialize google.genai Client: {e}")
            self.client = None

    def generate_coaching_directive(
        self,
        lift_type: str,
        telemetry: Dict[str, Any],
        safety_eval: Dict[str, Any]
    ) -> Dict[str, Any]:
        """
        Synthesizes real-time biomechanical feedback.
        Uses Gemini if online, else falls back to deterministic expert engine.
        """
        valgus = telemetry.get("valgus", {})
        lumbar = telemetry.get("lumbar", {})
        barbell = telemetry.get("barbell", {})
        rep = telemetry.get("rep", {})
        angles = telemetry.get("joint_angles", {})

        payload = {
            "lift_type": lift_type,
            "rep_state": rep.get("current_state", "SETUP"),
            "rep_count": rep.get("rep_count", 0),
            "knee_flexion_deg": round(float(telemetry.get("primary_knee_angle", 180.0)), 1),
            "hip_flexion_deg": round(float(angles.get("left_hip_angle", 180.0)), 1),
            "trunk_angle_deg": round(float(angles.get("trunk_angle", 0.0)), 1),
            "peak_knee_valgus_deg": round(float(valgus.get("max_valgus_deg", 0.0)), 1),
            "lumbar_flexion_deg": round(float(lumbar.get("lumbar_flexion_deg", 0.0)), 1),
            "bar_drift_horizontal_cm": round(float(barbell.get("bar_drift_horizontal_cm", 0.0)), 1),
            "form_quality_index": safety_eval.get("form_quality_index", 100),
            "active_violations": [v["code"] for v in safety_eval.get("violations", [])]
        }

        # If Gemini client is active, try calling the model
        if self.client:
            try:
                prompt = (
                    "You are an Elite Olympic Weightlifting Biomechanical Coach. Analyze this kinematic telemetry:\n"
                    f"{json.dumps(payload, indent=2)}\n\n"
                    "Respond with a strict JSON object with these keys:\n"
                    "1. 'audio_cue': A short, impactful, punchy 3-8 word spoken cue for the lifter (e.g. 'Drive knees out over toes!').\n"
                    "2. 'biomechanical_rationale': 1-2 sentence technical analysis.\n"
                    "3. 'overlay_highlight': which joint to highlight ('KNEES', 'LUMBAR', 'BAR_PATH', or 'NOMINAL').\n"
                    "Return ONLY valid JSON."
                )
                response = self.client.models.generate_content(
                    model="gemini-2.5-flash",
                    contents=prompt,
                )
                txt = response.text.strip()
                if "```json" in txt:
                    txt = txt.split("```json")[1].split("```")[0].strip()
                elif "```" in txt:
                    txt = txt.split("```")[1].split("```")[0].strip()
                parsed = json.loads(txt)
                parsed["mode"] = "GEMINI_ONLINE"
                return parsed
            except Exception as e:
                logger.warning(f"Gemini generation fallback triggered: {e}")

        # High-Speed Local Expert Engine Fallback
        return self._local_expert_synthesis(payload, safety_eval)

    def _local_expert_synthesis(
        self,
        payload: Dict[str, Any],
        safety_eval: Dict[str, Any]
    ) -> Dict[str, Any]:
        """
        Instant, deterministic biomechanical coaching synthesis.
        """
        violations = safety_eval.get("violations", [])
        state = payload["rep_state"]
        lift = payload["lift_type"]

        if not violations:
            if state == "CONCENTRIC":
                audio = "Explosive drive! Maintain vertical chest."
            elif state == "INFLECTION":
                audio = "Hit depth! Drive out of the hole."
            elif state == "LOCKOUT":
                audio = "Solid lockout! Reset your breath."
            else:
                audio = "Good setup. Keep core braced."

            return {
                "mode": "EXPERT_ENGINE",
                "audio_cue": audio,
                "biomechanical_rationale": "All kinematic chains nominal. Joint angles, bar path, and spinal lordosis within optimal parameters.",
                "overlay_highlight": "NOMINAL"
            }

        # Highest priority: Valgus Collapse
        valgus_v = next((v for v in violations if v["code"] == "DYNAMIC_KNEE_VALGUS"), None)
        if valgus_v:
            return {
                "mode": "EXPERT_ENGINE",
                "audio_cue": "Knees out! Spread the floor!",
                "biomechanical_rationale": f"Inward knee medial collapse measured at {payload['peak_knee_valgus_deg']}°. Engage gluteus medius to eliminate adduction collapse.",
                "overlay_highlight": "KNEES"
            }

        # Second priority: Lumbar Flexion
        lumbar_v = next((v for v in violations if v["code"] == "LUMBAR_SPINE_FLEXION"), None)
        if lumbar_v:
            return {
                "mode": "EXPERT_ENGINE",
                "audio_cue": "Chest up! Lock your lats!",
                "biomechanical_rationale": f"Lumbar flexion deflection of {payload['lumbar_flexion_deg']}° exceeds neutral lordotic margin. Brace abdominal wall into belt.",
                "overlay_highlight": "LUMBAR"
            }

        # Third priority: Depth Failure
        depth_v = next((v for v in violations if v["code"] == "INSUFFICIENT_DEPTH"), None)
        if depth_v:
            return {
                "mode": "EXPERT_ENGINE",
                "audio_cue": "Sink deeper! Break parallel!",
                "biomechanical_rationale": f"Squat inflection angle failed to break horizontal femur plane. Reach full depth before ascent.",
                "overlay_highlight": "KNEES"
            }

        # Fourth priority: Bar path drift
        bar_v = next((v for v in violations if v["code"] == "BAR_PATH_DEVIATION"), None)
        if bar_v:
            return {
                "mode": "EXPERT_ENGINE",
                "audio_cue": "Pull bar back over midfoot!",
                "biomechanical_rationale": f"Barbell has drifted {payload['bar_drift_horizontal_cm']} cm away from the mid-foot vertical center of gravity.",
                "overlay_highlight": "BAR_PATH"
            }

        return {
            "mode": "EXPERT_ENGINE",
            "audio_cue": "Stay balanced through midfoot.",
            "biomechanical_rationale": "Minor kinematic asymmetry detected. Focus on symmetrical concentric drive.",
            "overlay_highlight": "NOMINAL"
        }
