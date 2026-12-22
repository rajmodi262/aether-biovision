import numpy as np
import pytest
from engine.filters import OneEuroFilter, KeypointsFilterBank, SavitzkyGolayTrajectorySmoother


def test_one_euro_filter_removes_jitter():
    filt = OneEuroFilter(min_cutoff=1.0, beta=0.007)
    # Feed static signal with Gaussian noise
    base_val = 10.0
    filtered_vals = []
    np.random.seed(42)

    for i in range(50):
        t = i * 0.033
        noisy = base_val + np.random.normal(0, 0.5)
        out = filt.filter(noisy, t)
        filtered_vals.append(out)

    # Standard deviation of filtered values should be significantly lower than noisy signal
    std_noisy = 0.5
    std_filtered = np.std(filtered_vals[10:])
    assert std_filtered < std_noisy, f"Expected smoothing, got std {std_filtered} vs {std_noisy}"


def test_keypoints_filter_bank():
    bank = KeypointsFilterBank(num_keypoints=33, dims=3)
    kps = np.zeros((33, 3))
    out = bank.filter(kps, timestamp=0.0)
    assert out.shape == (33, 3)

    kps_next = np.ones((33, 3)) * 2.0
    out2 = bank.filter(kps_next, timestamp=0.033)
    assert out2.shape == (33, 3)
    # Smoothed value should be between 0 and 2
    assert 0.0 < out2[0, 0] < 2.0


def test_savitzky_golay_derivatives():
    smoother = SavitzkyGolayTrajectorySmoother(window_size=7, poly_order=2)
    # y = t^2 -> velocity dy/dt = 2t, acceleration = 2
    for i in range(15):
        t = i * 0.1
        val = t ** 2
        res = smoother.update(val, t)

    # By the 14th point, derivatives should approximate 2*t and 2
    assert abs(res["acceleration"] - 2.0) < 1.0
