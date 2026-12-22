# People fixtures

- `group-low.jpg`: three copies of one person's head and shoulders standing in the lower half of an upright 300×400
  frame, a plain sky gradient above. `group-high.jpg`: the same three in the upper half, a plain light ground below.
  The person is the NASA portrait of astronaut Eileen Collins as shipped in scikit-image's sample data
  (`skimage/data/astronaut.png`, "No known copyright restrictions, released into the public domain"); the frames are
  composed and scaled for these tests.
- `yolox-reference.json`: outputs of the YOLOX-Nano ONNX model (`scripts/yolox-weights.py` names it) run with
  onnxruntime on the synthetic input it describes, at a few cells of each stride, to check the TypeScript forward pass.
