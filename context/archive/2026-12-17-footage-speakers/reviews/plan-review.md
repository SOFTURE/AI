# Plan review: footage-speakers

Verdict: approve. The port keeps the worker image free of a native runtime; the ONNX equality test guards the port and
the filterbank test guards the input. The unsure band keeps a caller from labelling a voice on a weak match. No
findings.
