import os
import numpy as np
from PIL import Image
import tensorflow as tf
import time


def softmax(x):
    e_x = np.exp(x - np.max(x))
    return e_x / e_x.sum()

def preprocess_image(image_path) :
    image_path = image_path
    image = Image.open(image_path).convert('RGB').resize((256, 256), Image.ANTIALIAS)
    image_data = np.array(image)
    image_data = image_data[16:240, 16:240, :].copy()
    image_data = image_data.transpose([2, 0, 1]) # C, H, W
    
    return image_data


with open("imagenet_classes.txt", "r") as f:
    categories = [s.strip() for s in f.readlines()]


interpreter = tf.lite.Interpreter('from_onnx_mobilenet_v2_quant_uint8.tflite')

interpreter.allocate_tensors()

img_path = "parrot.jpg"
data = preprocess_image(img_path)

input_details = interpreter.get_input_details()
output_details = interpreter.get_output_details()

params = input_details[0]['quantization_parameters']
scale = params['scales']
zero_point = params['zero_points']

mean = 128.0
std = 128.0
data = np.expand_dims(data, axis=0)

if abs(scale * std - 1) < 1e-5 and abs(mean - zero_point) < 1e-5:
    interpreter.set_tensor(input_details[0]['index'], data)
    print("No_Scaling")
else:
    normalized_input = (np.asarray(data) - mean) / (std * scale) + zero_point
    np.clip(normalized_input, 0, 255, out=normalized_input)
    interpreter.set_tensor(input_details[0]['index'], normalized_input.astype(np.uint8))
    print("Scaling")

start = time.perf_counter()
interpreter.invoke()
end = time.perf_counter()

inference_time = (end-start)*1000

output_data = interpreter.get_tensor(output_details[0]['index'])

scale, zero_point = output_details[0]['quantization']
output_data = scale * (output_data.astype(np.int64) - zero_point)
max_idx = np.argmax(output_data[0])
confidence = softmax(output_data[0])

print(f"{img_path}, {categories[max_idx]}, {confidence[max_idx]*100:.2f}, {inference_time:.4f}ms")
