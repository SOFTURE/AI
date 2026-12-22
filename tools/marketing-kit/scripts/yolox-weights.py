"""Writes models/yolox-nano-416.f16 and models/yolox-nano-416.json from YOLOX-Nano's ONNX model and prints their SHA-256.

The kit finds the people on a cover photo with YOLOX-Nano (src/og/people.ts), run in TypeScript. This script walks the
ONNX graph in node order and writes the network as a short list of operations (the JSON) and the weights of every Conv
(its weight then its bias; the export already folded the batch norms in) as little-endian float16, in the order the
operations name them:

- the eight Slice nodes and their Concat at the start are YOLOX's Focus (space to depth), written as one `focus`;
- a Conv followed by Sigmoid and Mul of the same tensor is a Conv with SiLU (`act: "silu"`);
- a Sigmoid on its own (the heads' objectness and classes) is `sigmoid`;
- Add, Concat (channels), MaxPool (stride 1, same size) and Resize (nearest, twice the size) keep their meaning;
- the three Concat outputs the final Reshape nodes read are the outputs, strides 8, 16 and 32.

Run it with the model named in PEOPLE_MODEL:

    pip install onnx numpy
    curl -sSfLO https://github.com/Megvii-BaseDetection/YOLOX/releases/download/0.1.1rc0/yolox_nano.onnx
    python3 scripts/yolox-weights.py yolox_nano.onnx models/yolox-nano-416

Expected: yolox_nano.onnx c789161ed43c8269fcd4e67c67eeeb4e80c622da2eb296a20bc6007bd18a0b7d,
models/yolox-nano-416.f16 ae3ec9f3edb0a80da3fd7b5bd0b81be4ec589f0784b3f6c0b664562556348004,
models/yolox-nano-416.json 5d18ddbd9fecb93fb4d4f7afbdfe2fe1a327126356a7aacab3afdc9044e018ff.
"""

import hashlib
import json
import sys

import numpy as np
import onnx
from onnx import helper, numpy_helper


def attribute(node, name, default=None):
    for item in node.attribute:
        if item.name == name:
            return helper.get_attribute_value(item)
    return default


def main(model_path: str, output_prefix: str) -> None:
    model = onnx.load(model_path)
    graph = model.graph
    values = {tensor.name: numpy_helper.to_array(tensor) for tensor in graph.initializer}
    nodes = list(graph.node)
    consumers = {}
    for node in nodes:
        for name in node.input:
            consumers.setdefault(name, []).append(node)
    ids = {}

    def tensor_id(name: str) -> int:
        if name not in ids:
            ids[name] = len(ids)
        return ids[name]

    tensor_id("images")
    ops = []
    parts = []
    offset = 0
    skip = set()
    focus = [node for node in nodes[:9]]
    if [node.op_type for node in focus] != ["Slice"] * 8 + ["Concat"]:
        raise SystemExit("the graph does not start with YOLOX's Focus")
    ops.append({"op": "focus", "in": tensor_id("images"), "out": tensor_id(focus[8].output[0])})
    skip.update(id(node) for node in focus)
    outputs = []
    for node in nodes:
        if id(node) in skip:
            continue
        kind = node.op_type
        if kind == "Conv":
            weight = values[node.input[1]]
            bias = values[node.input[2]] if len(node.input) > 2 else np.zeros(weight.shape[0], dtype=np.float32)
            out = node.output[0]
            act = None
            users = consumers.get(out, [])
            sigmoid = next((user for user in users if user.op_type == "Sigmoid"), None)
            mul = next((user for user in users if user.op_type == "Mul"), None)
            if sigmoid is not None and mul is not None and len(users) == 2 and sigmoid.output[0] in mul.input:
                act = "silu"
                skip.update([id(sigmoid), id(mul)])
                out = mul.output[0]
            pads = attribute(node, "pads", [0, 0, 0, 0])
            if attribute(node, "dilations", [1, 1]) != [1, 1] or pads[0] != pads[2] or pads[1] != pads[3] or pads[0] != pads[1]:
                raise SystemExit(f"unsupported Conv {node.name}")
            op = {
                "op": "conv",
                "in": tensor_id(node.input[0]),
                "out": tensor_id(out),
                "cout": int(weight.shape[0]),
                "cin": int(weight.shape[1]) * int(attribute(node, "group", 1)),
                "k": int(weight.shape[2]),
                "stride": int(attribute(node, "strides", [1, 1])[0]),
                "pad": int(pads[0]),
                "group": int(attribute(node, "group", 1)),
                "w": offset,
            }
            if act is not None:
                op["act"] = act
            ops.append(op)
            parts += [weight, bias]
            offset += weight.size + bias.size
        elif kind == "Sigmoid":
            ops.append({"op": "sigmoid", "in": tensor_id(node.input[0]), "out": tensor_id(node.output[0])})
        elif kind == "Add":
            ops.append({"op": "add", "in": [tensor_id(name) for name in node.input], "out": tensor_id(node.output[0])})
        elif kind == "Concat":
            if attribute(node, "axis") != 1:
                continue
            ops.append({"op": "concat", "in": [tensor_id(name) for name in node.input], "out": tensor_id(node.output[0])})
        elif kind == "MaxPool":
            size = attribute(node, "kernel_shape")[0]
            if attribute(node, "strides") != [1, 1] or attribute(node, "pads") != [size // 2] * 4:
                raise SystemExit(f"unsupported MaxPool {node.name}")
            ops.append({"op": "maxpool", "in": tensor_id(node.input[0]), "out": tensor_id(node.output[0]), "k": int(size)})
        elif kind == "Resize":
            if attribute(node, "mode") != b"nearest":
                raise SystemExit(f"unsupported Resize {node.name}")
            ops.append({"op": "upsample2", "in": tensor_id(node.input[0]), "out": tensor_id(node.output[0])})
        elif kind == "Reshape":
            outputs.append(tensor_id(node.input[0]))
        elif kind in ("Transpose", "Mul", "Slice"):
            continue
        else:
            raise SystemExit(f"unsupported node {kind} {node.name}")
    data = b"".join(part.astype("<f2").tobytes() for part in parts)
    with open(f"{output_prefix}.f16", "wb") as output:
        output.write(data)
    network = {"input": 416, "strides": [8, 16, 32], "outputs": outputs, "values": offset, "ops": ops}
    text = json.dumps(network, separators=(",", ":")) + "\n"
    with open(f"{output_prefix}.json", "w") as output:
        output.write(text)
    print(offset, "values", hashlib.sha256(data).hexdigest())
    print(len(ops), "operations", hashlib.sha256(text.encode()).hexdigest())


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
