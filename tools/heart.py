"""Generate a shard of independent 24 kHz American English clips."""
import json
import sys
from pathlib import Path

import lameenc
import numpy as np
import onnxruntime as ort
from kokoro_onnx import Kokoro

options = ort.SessionOptions()
options.intra_op_num_threads = 2
options.inter_op_num_threads = 1
session = ort.InferenceSession("kokoro-v1.0.onnx", sess_options=options, providers=["CPUExecutionProvider"])
model = Kokoro.from_session(session, "voices-v1.0.bin")
voice = model.get_voice_style("af_heart")

def render(text):
    phonemes = model.tokenizer.phonemize(text, lang="en-us")
    if not phonemes:
        raise ValueError("Empty phonemes")
    wave, rate = model.create(phonemes + ".", voice, speed=1.0, lang="en-us", is_phonemes=True, trim=False)
    peak = np.max(np.abs(wave))
    if not np.isfinite(peak) or peak < .005:
        raise ValueError("Silent clip")
    keep = np.flatnonzero(abs(wave) > peak * .003)
    wave = wave[max(0,keep[0]-1200):keep[-1]+2400]
    wave *= min(.84/peak, .105/np.sqrt(np.mean(wave**2)))
    pcm = (np.pad(wave,(500,1100)) * 32767).astype("<i2")
    encoder = lameenc.Encoder()
    encoder.set_bit_rate(96)
    encoder.set_in_sample_rate(rate)
    encoder.set_channels(1)
    encoder.set_quality(2)
    return encoder.encode(pcm.tobytes()) + encoder.flush()

if __name__ == "__main__":
    items = json.loads(Path(sys.argv[1]).read_text())
    for i, (key, text) in enumerate(items):
        output = Path("clips") / key[:2] / (key + ".mp3")
        output.parent.mkdir(parents=True, exist_ok=True)
        if not output.exists():
            output.write_bytes(render(text))
        if i % 100 == 0 or i+1 == len(items):
            print(f"Clips: {i+1}/{len(items)}", flush=True)
