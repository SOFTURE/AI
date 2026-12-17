"""Writes models/campplus-voxceleb-16k.f16 from 3D-Speaker's CAM++ ONNX model and prints its SHA-256.

The kit runs CAM++ (speaker embeddings) in TypeScript (src/footage/speaker-embedding.ts). This script walks the ONNX
graph in node order and writes, for every Conv, its weight then its bias (zeros when the export folded none in), and for
every BatchNormalization its folded scale then shift (scale = gamma / sqrt(var + eps), shift = beta - mean * scale), as
little-endian float16, in the order the TypeScript reads them. Run it with the model named in SPEAKER_EMBEDDING_MODEL:

    pip install onnx numpy
    curl -sSfLO https://github.com/k2-fsa/sherpa-onnx/releases/download/speaker-recongition-models/3dspeaker_speech_campplus_sv_en_voxceleb_16k.onnx
    python3 scripts/campplus-weights.py 3dspeaker_speech_campplus_sv_en_voxceleb_16k.onnx models/campplus-voxceleb-16k.f16

Expected: 3dspeaker_speech_campplus_sv_en_voxceleb_16k.onnx 98daf9bcf1c8abf3db374fec4c27a5eda7c58705bb3f180d057b085a72a88bb5,
models/campplus-voxceleb-16k.f16 e38fbae7e958001d2f1d0c64a6da644b74115d4717955696f045c8fb49d22b2d.
"""

import hashlib
import sys

import numpy as np
import onnx
from onnx import numpy_helper


def main(model_path: str, output_path: str) -> None:
    model = onnx.load(model_path)
    values = {tensor.name: numpy_helper.to_array(tensor) for tensor in model.graph.initializer}
    for node in model.graph.node:
        if node.op_type == "Constant":
            values[node.output[0]] = numpy_helper.to_array(node.attribute[0].t)
    parts = []
    for node in model.graph.node:
        if node.op_type == "Conv":
            weight = values[node.input[1]]
            bias = values[node.input[2]] if len(node.input) > 2 else np.zeros(weight.shape[0], dtype=np.float32)
            parts += [weight, bias]
        elif node.op_type == "BatchNormalization":
            epsilon = next(attribute.f for attribute in node.attribute if attribute.name == "epsilon")
            gamma, beta, mean, var = (values[name] for name in node.input[1:5])
            scale = gamma / np.sqrt(var + epsilon)
            parts += [scale, beta - mean * scale]
    data = b"".join(part.astype("<f2").tobytes() for part in parts)
    with open(output_path, "wb") as output:
        output.write(data)
    print(len(data) // 2, "values", hashlib.sha256(data).hexdigest())


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
