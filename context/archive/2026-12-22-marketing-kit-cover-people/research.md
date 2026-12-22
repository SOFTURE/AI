# Research: marketing-kit-cover-people

- Detector options: a person detector with a permissive licence and a small graph. YOLOX-Nano (Megvii, Apache 2.0,
  0.9 M parameters, 416×416, release asset `yolox_nano.onnx`) uses only Conv (batch norms already folded), SiLU
  (Sigmoid and Mul), Concat, Add, MaxPool (SPP, stride 1), nearest Resize ×2 and the Focus slices: a short
  interpreter covers it. Ultralytics' YOLO models are AGPL, ruled out. Face-only detectors (BlazeFace, UltraFace)
  miss bodies, which are what the text lands on.
- Measured: the TypeScript forward pass gives the ONNX model's outputs within float16 error (reference
  `tests/fixtures/people/yolox-reference.json` from onnxruntime); about 1.3 s per photo on one core; three people found
  at scores 0.69 to 0.83 on the composite fixture, none on a plain sky.
- Pre-processing as YOLOX's demo: letterbox to the top left, pad 114, BGR 0-255, no normalisation (0.1.1+).
- Decoding: raw offsets per cell (`(t + grid) * stride`, `exp(t) * stride`), objectness and classes already
  sigmoids in the export; score = objectness × person.
- A bundled app (an esbuild bundle in a worker thread) cannot find `models/` next to the kit's source, so the folder
  can be named (`peopleModelsDir`).
