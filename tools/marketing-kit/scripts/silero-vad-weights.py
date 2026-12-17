"""Writes models/silero-vad-16k.f32 from Silero VAD's ONNX model and prints its SHA-256.

The kit runs Silero VAD's 16 kHz network in TypeScript (src/footage/speech-activity.ts). This script extracts that
network's float32 tensors from the ONNX model's 16 kHz branch, one after another in the order the TypeScript reads
them. Run it with the model of the release named in SPEECH_ACTIVITY_MODEL:

    pip install onnx numpy
    curl -sSfLO https://raw.githubusercontent.com/snakers4/silero-vad/446da2ad95fc90d67a3b12e12ea3f5410b9b3ec4/src/silero_vad/data/silero_vad.onnx
    python3 scripts/silero-vad-weights.py silero_vad.onnx models/silero-vad-16k.f32

Expected: silero_vad.onnx f6f4407b41e05e277e7f5cfd9b9ae957b1dfe763c6076a934734c0b448e09b31,
models/silero-vad-16k.f32 215c9574948dc2f76aa2bcf4abf1a75f3d41e12fb9ffda61a43aaea22508aa36.
"""

import hashlib
import sys

import numpy as np
import onnx
from onnx import numpy_helper

ORDER = (
    ["stft.forward_basis_buffer"]
    + [f"encoder.{index}.reparam_conv.{part}" for index in range(4) for part in ("weight", "bias")]
    + ["decoder.rnn.weight_ih", "decoder.rnn.weight_hh", "decoder.rnn.bias_ih", "decoder.rnn.bias_hh", "decoder.decoder.2.weight", "decoder.decoder.2.bias"]
)


def main(model_path: str, output_path: str) -> None:
    model = onnx.load(model_path)
    branch_node = next(node for node in model.graph.node if node.op_type == "If")
    branch = next(attribute.g for attribute in branch_node.attribute if attribute.name == "then_branch")
    tensors = {tensor.name.split("/", 1)[1]: numpy_helper.to_array(tensor) for tensor in branch.initializer if tensor.name.startswith("16k/")}
    data = b"".join(tensors[name].astype("<f4").tobytes() for name in ORDER)
    with open(output_path, "wb") as output:
        output.write(data)
    print(len(data) // 4, "floats", hashlib.sha256(data).hexdigest())


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
