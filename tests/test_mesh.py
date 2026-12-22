import numpy as np
import pytest
from engine.parametric_mesh import ParametricBodyModel


def test_parametric_body_model_init():
    model = ParametricBodyModel()
    assert len(model.template_vertices) > 0
    assert len(model.faces) > 0
    assert len(model.rest_joints) == 24


def test_forward_kinematics_and_fit():
    model = ParametricBodyModel()
    landmarks = {
        "left_hip": np.array([-0.1, 0.9, 0.0], dtype=np.float32),
        "right_hip": np.array([0.1, 0.9, 0.0], dtype=np.float32),
        "left_knee": np.array([-0.1, 0.5, 0.0], dtype=np.float32),
        "right_knee": np.array([0.1, 0.5, 0.0], dtype=np.float32),
    }
    res = model.fit_from_landmarks(landmarks)
    assert "joints" in res
    assert "vertices" in res
    assert "faces" in res
    assert len(res["vertices"]) == len(model.template_vertices)


def test_stress_heatmap_calculation():
    model = ParametricBodyModel()
    stress_dict = {
        "left_knee": 0.85,
        "spine1": 0.50
    }
    heat = model.calculate_vertex_stress_heatmap(stress_dict)
    assert len(heat) == len(model.template_vertices)
    assert np.max(heat) == pytest.approx(0.85, 0.01)
